import { env } from '@/config/env.js';
import { escapeHtml } from '@/core/utils/text.js';
import { FormSetting } from '@/modules/form-submissions/form-submission.model.js';
import { getConfig } from '@/modules/integrations/integration.service.js';
import { WebhookLog } from '@/modules/integrations/webhook-log.model.js';
import { SiteSettings } from '@/modules/settings/settings.model.js';

import { isMailConfigured, sendMail } from './mail/mailer.js';
import { type WebhookDelivery, postWebhook } from './webhook.js';
import { renderEmail } from './mail/templates.js';

/**
 * Shared lead rules for every website form (contact, estimate, booking, career): who gets the team email, the optional
 * customer confirmation and the CRM webhook all come from Settings -> Leads. The environment variables stay as the fallback.
 */
const split = (value?: string) =>
  (value ?? '')
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);

/** Recipients for a team notification, or `null` when team emails are switched off or nobody is set up. */
export const teamRecipients = async (
  envFallback?: string,
): Promise<{ to: string[]; cc: string[] } | null> => {
  const { leads } = await getConfig();
  if (!leads.teamEnabled) return null;
  const to = leads.to.length ? leads.to : split(envFallback ?? env.NOTIFY_EMAIL);
  return to.length ? { to, cc: leads.cc } : null;
};

export type WebhookRoute = 'form' | 'shared' | 'env';

/**
 * Where a lead goes, most specific first: the form's own webhook (Settings -> CRM webhook -> Forms), then the shared
 * Settings webhook, then the form's environment variable. A form whose own webhook is switched off sends nothing.
 */
export const resolveWebhook = async (
  formKey?: string,
  envUrl?: string,
): Promise<{ url?: string; secret?: string; route?: WebhookRoute }> => {
  if (formKey) {
    const own = await FormSetting.findOne({ formKey }).select('webhookUrl webhookEnabled').lean();
    if (own?.webhookUrl) return own.webhookEnabled ? { url: own.webhookUrl, route: 'form' } : {};
  }
  const { webhook } = await getConfig();
  if (webhook.url)
    return webhook.enabled ? { url: webhook.url, secret: webhook.secret || undefined, route: 'shared' } : {};
  return envUrl ? { url: envUrl, route: 'env' } : {};
};

/** Kept for callers that do not know their form key. */
export const leadWebhook = async (
  envUrl?: string,
  formKey?: string,
): Promise<{ url?: string; secret?: string }> => {
  const { url, secret } = await resolveWebhook(formKey, envUrl);
  return { url, secret };
};

const hostOf = (url?: string) => {
  try {
    return url ? new URL(url).host : '';
  } catch {
    return '';
  }
};

/** Sends a lead to its CRM webhook and records the attempt (payload included) for the dashboard. Never throws. */
export const deliverLead = async (input: {
  formKey: string;
  formName: string;
  leadName?: string;
  envUrl?: string;
  payload: unknown;
}): Promise<WebhookDelivery> => {
  // Webhooks are paused (LEAD_WEBHOOKS_ENABLED=false): leads go to the CRM through the API instead.
  if (!env.LEAD_WEBHOOKS_ENABLED) return { status: 'skipped' };
  const hook = await resolveWebhook(input.formKey, input.envUrl);
  const delivery = await postWebhook(hook.url, input.payload, hook.secret);
  if (delivery.status !== 'skipped') {
    await WebhookLog.create({
      formKey: input.formKey,
      formName: input.formName,
      leadName: input.leadName ?? '',
      route: hook.route ?? 'shared',
      host: hostOf(hook.url),
      status: delivery.status,
      statusCode: delivery.statusCode,
      error: delivery.error ?? '',
      payload: input.payload,
    }).catch(() => undefined);
  }
  return delivery;
};

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? '');

export const customerEmailPreview = (
  template: { subject: string; heading: string; message: string },
  values: Record<string, string>,
) => {
  const paragraphs = fill(template.message, values)
    .split(/\n{2,}|\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const { html, text } = renderEmail({ heading: fill(template.heading, values), paragraphs });
  return { subject: fill(template.subject, values), html, text };
};

/** "We received your request" email to the person who filled in the form (only when switched on). */
export const sendCustomerConfirmation = async (lead: { email?: string | null; name?: string | null }) => {
  const config = await getConfig();
  if (!config.leads.customerEnabled || !lead.email || !(await isMailConfigured())) return;
  const site = await SiteSettings.findOne({ key: 'site' }).select('name phone').lean();
  const values = {
    name: (lead.name ?? '').trim().split(/\s+/)[0] || 'there',
    phone: site?.phone?.display ?? '',
    company: site?.name ?? env.MAIL_FROM_NAME,
  };
  const { subject, html, text } = customerEmailPreview(config.customerEmail, values);
  await sendMail({ to: lead.email, subject, html: html || escapeHtml(text), text });
};
