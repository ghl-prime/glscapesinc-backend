import { env } from '@/config/env.js';
import {
  type Attachment,
  type IncomingAttachment,
  attachmentLink,
  attachmentSummary,
  removeAttachment,
  storeAttachment,
} from '@/core/attachments.js';
import { AppError } from '@/core/http/app-error.js';
import { logger } from '@/core/logger.js';
import { contactSchemas } from '@/modules/contact/contact.schema.js';
import { contactService } from '@/modules/contact/contact.service.js';
import { ESTIMATE_FORM_KEYS, estimateFromAnswers, estimateService } from '@/modules/estimates/estimate.service.js';
import { type InboxRow, attachmentColumn, createInboxService, triageColumns } from '@/core/inbox-service.js';
import type { RequestMeta } from '@/core/submissions.js';
import { leadFromAnswers, queueCrmSync } from '@/services/ghl/index.js';
import { deliverLead, teamRecipients } from '@/services/leads.js';
import { sendMail } from '@/services/mail/mailer.js';
import { renderEmail } from '@/services/mail/templates.js';

import { FormSetting, FormSubmission } from './form-submission.model.js';
import type { FormSettingInput, FormSubmissionInput } from './form-submission.schema.js';

interface Answer {
  key: string;
  label: string;
  value: string;
}

/** Settings row for a form, created with defaults the first time the form is submitted. */
const settingFor = (formKey: string, formName: string) =>
  FormSetting.findOneAndUpdate(
    { formKey },
    {
      $set: { formName },
      $setOnInsert: { webhookUrl: env.FORMS_DEFAULT_WEBHOOK_URL ?? '', webhookEnabled: true },
    },
    { upsert: true, new: true },
  ).lean();

/** Webhook body: { "Question label": value, ... } plus request details (Elementor-style, as in the source). */
const webhookBody = (submission: {
  formKey: string;
  formName: string;
  fields: Answer[];
  pageUrl?: string;
  createdAt?: Date;
  attachment?: Partial<Attachment> | null;
}) => ({
  ...Object.fromEntries(submission.fields.map((f) => [f.label, f.value])),
  ...(submission.attachment?.url
    ? {
        Attachment: attachmentLink(submission.attachment),
        'Attachment name': submission.attachment.name ?? '',
      }
    : {}),
  form_id: submission.formKey,
  form_name: submission.formName,
  'Page URL': submission.pageUrl ?? '',
  Date: (submission.createdAt ?? new Date()).toISOString(),
  'Powered by': 'GLScapes Inc. website',
});

const deliver = async (submissionId: string) => {
  const submission = await FormSubmission.findById(submissionId);
  if (!submission) throw AppError.notFound('Submission');
  const setting = await settingFor(submission.formKey, submission.formName);
  const webhook = await deliverLead({
    formKey: submission.formKey,
    formName: submission.formName,
    payload: webhookBody(submission),
  });
  submission.set({ webhook });
  await submission.save();
  return { submission, setting, webhook };
};

/**
 * Records estimate and contact forms in their typed inboxes too. Returns true when a typed record was created (that
 * path sends its own e-mail and webhook, so the generic e-mail is skipped). The CRM contact is synced once, from the
 * generic submission (it has every answer), so the typed path is told not to sync. Never throws.
 */
const mirror = async (
  form: { formKey: string; formName: string; fields: Answer[]; pageUrl?: string },
  meta: RequestMeta,
): Promise<boolean> => {
  try {
    if (ESTIMATE_FORM_KEYS.has(form.formKey)) {
      const estimate = estimateFromAnswers(form.fields, form);
      if (!estimate) return false;
      await estimateService.submit(estimate, meta, undefined, form.formKey, { crm: false });
      return true;
    }
    if (form.formKey === 'contact-us') {
      const values = Object.fromEntries(form.fields.map((f) => [f.key, f.value]));
      const parsed = contactSchemas.submit.body.safeParse({ ...values, pageUrl: form.pageUrl });
      if (!parsed.success) return false;
      await contactService.submit(parsed.data, meta, { crm: false });
      return true;
    }
  } catch (error) {
    logger.warn({ err: error, formKey: form.formKey }, 'Could not mirror form submission');
  }
  return false;
};

/** `file` is the optional multipart `attachment`; it is written only after the body passed validation. */
const submit = async (input: FormSubmissionInput, meta: RequestMeta, file?: IncomingAttachment) => {
  const { website, pageUrl, attribution, ...fields } = input;
  if (website) {
    const spam = await FormSubmission.create({ ...fields, ...meta, pageUrl: pageUrl ?? meta.pageUrl, status: 'spam' });
    return { id: String(spam._id) };
  }
  const attachment = file ? await storeAttachment(file) : undefined;
  let submission;
  try {
    submission = await FormSubmission.create({
      ...fields,
      ...meta,
      pageUrl: pageUrl ?? meta.pageUrl,
      ...(attribution ? { attribution } : {}),
      ...(attachment ? { attachment } : {}),
    });
  } catch (error) {
    await removeAttachment(attachment);
    throw error;
  }
  const submissionId = submission._id;
  queueCrmSync(
    leadFromAnswers({
      formKey: submission.formKey,
      formName: submission.formName,
      answers: submission.fields,
      submissionId: String(submissionId),
      submittedAt: submission.createdAt,
      attachmentUrl: attachment ? attachmentLink(attachment) : undefined,
      meta: { ...meta, pageUrl: submission.pageUrl },
      attribution,
    }),
    (crm) => FormSubmission.updateOne({ _id: submissionId }, { $set: { crm } }),
  );
  const { setting } = await deliver(String(submissionId));
  const mirrored = await mirror(
    { formKey: submission.formKey, formName: submission.formName, fields: submission.fields, pageUrl: submission.pageUrl },
    meta,
  );

  const team = setting.notifyEmail ? null : mirrored ? null : await teamRecipients(env.NOTIFY_EMAIL);
  const to = setting.notifyEmail || team?.to;
  if (to) {
    const { html, text } = renderEmail({
      heading: `New submission: ${submission.formName}`,
      rows: [
        ...submission.fields.map((f): [string, string] => [f.label, f.value || '(empty)']),
        ...(attachment ? [['Attachment', attachmentSummary(attachment)] as [string, string]] : []),
      ],
    });
    await sendMail({
      to,
      ...(team?.cc.length ? { cc: team.cc } : {}),
      subject: `Website form: ${submission.formName}`,
      text,
      html,
    });
  }
  return { id: String(submission._id) };
};

const resend = async (id: string) => (await deliver(id)).webhook;

const listSettings = () => FormSetting.find().sort({ formName: 1 }).lean();

const updateSetting = async (formKey: string, input: FormSettingInput) =>
  FormSetting.findOneAndUpdate(
    { formKey },
    { $set: input, $setOnInsert: { formKey, ...(input.formName ? {} : { formName: formKey }) } },
    { upsert: true, new: true, runValidators: true },
  ).lean();

/** One row per form: counts from the submissions, merged with the form's settings (webhook, notification email). */
const listForms = async () => {
  const [groups, settings] = await Promise.all([
    FormSubmission.aggregate<{
      _id: string;
      formName: string;
      total: number;
      newCount: number;
      unread: number;
      lastAt: Date;
    }>([
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$formKey',
          formName: { $first: '$formName' },
          total: { $sum: 1 },
          newCount: { $sum: { $cond: [{ $eq: ['$status', 'new'] }, 1, 0] } },
          unread: { $sum: { $cond: [{ $eq: ['$isRead', false] }, 1, 0] } },
          lastAt: { $max: '$createdAt' },
        },
      },
    ]),
    FormSetting.find().lean(),
  ]);
  const settingByKey = new Map(settings.map((s) => [s.formKey, s]));
  const rows = groups.map((group) => {
    const setting = settingByKey.get(group._id);
    return {
      formKey: group._id,
      formName: setting?.formName || group.formName,
      total: group.total,
      new: group.newCount,
      unread: group.unread,
      lastAt: group.lastAt,
      webhookUrl: setting?.webhookUrl ?? '',
      webhookEnabled: setting?.webhookEnabled ?? true,
      notifyEmail: setting?.notifyEmail ?? '',
    };
  });
  // Forms that have settings but no submissions yet still get a row.
  for (const setting of settings) {
    if (groups.some((g) => g._id === setting.formKey)) continue;
    rows.push({
      formKey: setting.formKey,
      formName: setting.formName,
      total: 0,
      new: 0,
      unread: 0,
      lastAt: undefined as unknown as Date,
      webhookUrl: setting.webhookUrl ?? '',
      webhookEnabled: setting.webhookEnabled,
      notifyEmail: setting.notifyEmail ?? '',
    });
  }
  return rows.sort((a, b) => b.new - a.new || a.formName.localeCompare(b.formName));
};

const answersOf = (row: InboxRow) => (Array.isArray(row.fields) ? (row.fields as Answer[]) : []);

export const formSubmissionService = {
  submit,
  resend,
  listForms,
  listSettings,
  updateSetting,
  inbox: createInboxService(FormSubmission, {
    label: 'Submission',
    filterFields: ['formKey'],
    searchFields: ['formKey', 'formName', 'fields.value'],
    csvColumns: [
      { header: 'Form', value: (row) => row.formName },
      { header: 'Form key', value: (row) => row.formKey },
      {
        header: 'Answers',
        value: (row) =>
          answersOf(row)
            .map((f) => `${f.label}: ${f.value}`)
            .join('\n'),
      },
      attachmentColumn,
      ...triageColumns,
    ],
  }),
};
