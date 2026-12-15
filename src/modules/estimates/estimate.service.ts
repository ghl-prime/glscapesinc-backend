import { env } from '@/config/env.js';
import {
  type IncomingAttachment,
  attachmentLink,
  attachmentSummary,
  removeAttachment,
  storeAttachment,
  withAttachmentUrl,
} from '@/core/attachments.js';
import { AppError } from '@/core/http/app-error.js';
import { attachmentColumn, createInboxService, triageColumns } from '@/core/inbox-service.js';
import type { RequestMeta } from '@/core/submissions.js';
import { leadWebhook, sendCustomerConfirmation, teamRecipients } from '@/services/leads.js';
import { sendMail } from '@/services/mail/mailer.js';
import { renderEmail } from '@/services/mail/templates.js';
import { postWebhook } from '@/services/webhook.js';

import { Estimate } from './estimate.model.js';
import { type EstimateSubmission, estimateSubmission } from './estimate.schema.js';

const fullName = (row: { firstName: string; lastName?: string | null }) =>
  [row.firstName, row.lastName].filter(Boolean).join(' ');

/** Website form keys whose submissions are also recorded as estimate requests. */
export const ESTIMATE_FORM_KEYS = new Set(['get-a-estimate', 'home-estimate', 'service-estimate']);

/**
 * Maps the `{ name | key, label, value }` answers the website posts to /forms onto an estimate submission.
 * Returns undefined when the answers do not validate (the raw submission is still kept in form-submissions).
 */
export const estimateFromAnswers = (
  answers: { key: string; value: string }[],
  form: { formKey: string; formName: string; pageUrl?: string },
): EstimateSubmission | undefined => {
  const values = Object.fromEntries(answers.map((answer) => [answer.key, answer.value]));
  const parsed = estimateSubmission.safeParse({ ...values, ...form });
  return parsed.success ? parsed.data : undefined;
};

const notify = async (estimate: {
  firstName: string;
  lastName?: string | null;
  email: string;
  phone: string;
  address?: string | null;
  locationType?: string | null;
  contactMethod?: string | null;
  serviceType?: string | null;
  budget?: string | null;
  message?: string | null;
  formName?: string | null;
  attachment?: { url?: string; name?: string } | null;
}) => {
  const recipients = await teamRecipients(env.ESTIMATE_NOTIFY_EMAIL ?? env.NOTIFY_EMAIL);
  if (!recipients) return;
  const { html, text } = renderEmail({
    heading: 'New estimate request',
    rows: [
      ['Name', fullName(estimate)],
      ['Email', estimate.email],
      ['Phone', estimate.phone],
      ['Address', estimate.address || '(none)'],
      ['Location type', estimate.locationType || '(none)'],
      ['Preferred contact', estimate.contactMethod || '(none)'],
      ['Project type', estimate.serviceType || '(none)'],
      ['Budget', estimate.budget || '(none)'],
      ['Message', estimate.message || '(none)'],
      ['Form', estimate.formName || '(none)'],
      ['Attachment', attachmentSummary(estimate.attachment)],
    ],
  });
  await sendMail({
    to: recipients.to,
    ...(recipients.cc.length ? { cc: recipients.cc } : {}),
    subject: `Estimate request: ${fullName(estimate)}${estimate.serviceType ? ` (${estimate.serviceType})` : ''}`,
    text,
    html,
    replyTo: estimate.email,
  });
};

/** Stores the request first (honeypot hits are kept as spam), then forwards it; neither hook can fail the request. */
const submit = async (input: EstimateSubmission, meta: RequestMeta, file?: IncomingAttachment) => {
  const { website, pageUrl, ...fields } = input;
  if (website) {
    const spam = await Estimate.create({ ...fields, ...meta, pageUrl: pageUrl ?? meta.pageUrl, status: 'spam' });
    return { id: String(spam._id) };
  }
  const attachment = file ? await storeAttachment(file) : undefined;
  let estimate;
  try {
    estimate = await Estimate.create({
      ...fields,
      ...meta,
      pageUrl: pageUrl ?? meta.pageUrl,
      ...(attachment ? { attachment } : {}),
    });
  } catch (error) {
    await removeAttachment(attachment);
    throw error;
  }
  const hook = await leadWebhook(env.ESTIMATE_WEBHOOK_URL);
  const [webhook] = await Promise.all([
    postWebhook(hook.url, {
      name: fullName(estimate),
      email: estimate.email,
      phone: estimate.phone,
      address: estimate.address,
      locationType: estimate.locationType,
      contactMethod: estimate.contactMethod,
      serviceType: estimate.serviceType,
      budget: estimate.budget,
      message: estimate.message,
      form: estimate.formName,
      attachment: attachmentLink(attachment),
      pageUrl: estimate.pageUrl,
      createdAt: estimate.createdAt,
      source: 'GLScapes website',
    }, hook.secret),
    notify({ ...estimate.toObject(), attachment }),
    sendCustomerConfirmation({ email: estimate.email, name: fullName(estimate) }),
  ]);
  if (webhook.status !== 'skipped') await Estimate.updateOne({ _id: estimate._id }, { $set: { webhook } });
  return { id: String(estimate._id) };
};

const setQuote = async (id: string, input: { quoteAmount?: number | null; followUpAt?: Date | null }) => {
  const set = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null));
  const unset = Object.fromEntries(Object.entries(input).filter(([, v]) => v === null).map(([k]) => [k, '']));
  const row = await Estimate.findByIdAndUpdate(
    id,
    { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { new: true, runValidators: true },
  ).lean();
  if (!row) throw AppError.notFound('Estimate');
  return withAttachmentUrl(row);
};

/** Counts per workflow status (dashboard pipeline). */
const pipeline = async () => {
  const rows = await Estimate.aggregate<{ _id: string; count: number }>([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((row) => [row._id, row.count]));
};

export const estimateService = {
  submit,
  setQuote,
  pipeline,
  inbox: createInboxService(Estimate, {
    label: 'Estimate request',
    filterFields: ['serviceType'],
    searchFields: ['firstName', 'lastName', 'email', 'phone', 'address', 'serviceType', 'message'],
    csvColumns: [
      { header: 'First name', value: (row) => row.firstName },
      { header: 'Last name', value: (row) => row.lastName },
      { header: 'Email', value: (row) => row.email },
      { header: 'Phone', value: (row) => row.phone },
      { header: 'Address', value: (row) => row.address },
      { header: 'Location type', value: (row) => row.locationType },
      { header: 'Preferred contact', value: (row) => row.contactMethod },
      { header: 'Project type', value: (row) => row.serviceType },
      { header: 'Budget', value: (row) => row.budget },
      { header: 'Message', value: (row) => row.message },
      { header: 'Quote amount', value: (row) => row.quoteAmount },
      { header: 'Follow-up', value: (row) => row.followUpAt },
      attachmentColumn,
      ...triageColumns,
    ],
  }),
};
