import { env } from '@/config/env.js';
import { AppError } from '@/core/http/app-error.js';
import { FormSetting } from '@/modules/form-submissions/form-submission.model.js';
import { resolveWebhook } from '@/services/leads.js';
import { postWebhook } from '@/services/webhook.js';

import { FORM_CATALOG, findForm } from './form-catalog.js';
import { WebhookLog } from './webhook-log.model.js';

const hostOf = (url?: string) => {
  try {
    return url ? new URL(url).host : '';
  } catch {
    return '';
  }
};

/** One row per website form: its own webhook, where its leads really go, and recent delivery results. */
const list = async () => {
  const [settings, stats, lastLogs, shared] = await Promise.all([
    FormSetting.find().lean(),
    WebhookLog.aggregate<{ _id: { k: string; s: string }; n: number }>([
      { $match: { isTest: false, createdAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } } },
      { $group: { _id: { k: '$formKey', s: '$status' }, n: { $sum: 1 } } },
    ]),
    Promise.all(
      FORM_CATALOG.map((form) =>
        WebhookLog.findOne({ formKey: form.key, isTest: false })
          .sort({ createdAt: -1 })
          .select('-payload')
          .lean(),
      ),
    ),
    resolveWebhook(),
  ]);
  return Promise.all(
    FORM_CATALOG.map(async (form, index) => {
      const setting = settings.find((item) => item.formKey === form.key);
      const envUrl = form.envKey ? env[form.envKey] : undefined;
      const route = await resolveWebhook(form.key, envUrl);
      const own = setting?.webhookUrl ?? '';
      const last = lastLogs[index];
      const count = (status: string) =>
        stats.find((row) => row._id.k === form.key && row._id.s === status)?.n ?? 0;
      return {
        key: form.key,
        name: form.name,
        page: form.page,
        inbox: form.inbox,
        external: Boolean(form.external),
        fields: form.fields,
        webhookUrl: own,
        webhookEnabled: setting?.webhookEnabled ?? true,
        /** Where leads from this form go right now. */
        effective:
          route.url && env.LEAD_WEBHOOKS_ENABLED
            ? { route: route.route, host: hostOf(route.url) }
            : { route: own || !env.LEAD_WEBHOOKS_ENABLED ? ('off' as const) : ('none' as const), host: '' },
        /** False while LEAD_WEBHOOKS_ENABLED is off: no form sends a webhook, whatever its settings say. */
        webhooksEnabled: env.LEAD_WEBHOOKS_ENABLED,
        sharedHost: hostOf(shared.url),
        sample: JSON.parse(JSON.stringify(form.sample())) as Record<string, unknown>,
        sent30d: count('sent'),
        failed30d: count('failed'),
        last: last
          ? {
              at: last.createdAt,
              status: last.status,
              statusCode: last.statusCode,
              error: last.error,
              leadName: last.leadName,
            }
          : null,
      };
    }),
  );
};

const update = async (key: string, input: { webhookUrl: string; webhookEnabled: boolean }) => {
  const form = findForm(key);
  if (!form) throw AppError.notFound('Form');
  await FormSetting.findOneAndUpdate(
    { formKey: key },
    { $set: { ...input, formName: form.name }, $setOnInsert: { formKey: key } },
    { upsert: true, new: true, runValidators: true },
  );
  return (await list()).find((row) => row.key === key);
};

/** Sends this form's sample payload (marked `test: true`) to the webhook it would really use. */
const test = async (key: string) => {
  const form = findForm(key);
  if (!form) throw AppError.notFound('Form');
  if (!env.LEAD_WEBHOOKS_ENABLED)
    return {
      ok: false,
      error:
        'Webhooks are paused (LEAD_WEBHOOKS_ENABLED=false): leads go to GoHighLevel through the API instead.',
    };
  const hook = await resolveWebhook(key, form.envKey ? env[form.envKey] : undefined);
  if (!hook.url)
    return { ok: false, error: 'No webhook is set for this form, so there is nowhere to send the test.' };
  const payload = { ...JSON.parse(JSON.stringify(form.sample())), test: true };
  const delivery = await postWebhook(hook.url, payload, hook.secret);
  await WebhookLog.create({
    formKey: key,
    formName: form.name,
    leadName: 'Test lead',
    route: hook.route ?? 'shared',
    host: hostOf(hook.url),
    status: delivery.status === 'sent' ? 'sent' : 'failed',
    statusCode: delivery.statusCode,
    error: delivery.error ?? '',
    isTest: true,
    payload,
  });
  return { ok: delivery.status === 'sent', statusCode: delivery.statusCode, error: delivery.error };
};

const logs = (query: { formKey?: string; limit: number }) =>
  WebhookLog.find(query.formKey ? { formKey: query.formKey } : {})
    .sort({ createdAt: -1 })
    .limit(query.limit)
    .lean();

export const formHubService = { list, update, test, logs };
