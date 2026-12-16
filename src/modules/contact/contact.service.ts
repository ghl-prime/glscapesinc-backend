import { env } from '@/config/env.js';
import { createInboxService, triageColumns } from '@/core/inbox-service.js';
import type { RequestMeta } from '@/core/submissions.js';
import { contactPayload } from '@/modules/integrations/lead-payloads.js';
import { queueCrmSync } from '@/services/ghl/index.js';
import { deliverLead, sendCustomerConfirmation, teamRecipients } from '@/services/leads.js';
import { sendMail } from '@/services/mail/mailer.js';
import { renderEmail } from '@/services/mail/templates.js';

import { Contact } from './contact.model.js';
import type { ContactSubmission } from './contact.schema.js';

const fullName = (contact: { firstName: string; lastName?: string | null }) =>
  [contact.firstName, contact.lastName].filter(Boolean).join(' ');

const notify = async (contact: {
  firstName: string;
  lastName?: string | null;
  email: string;
  phone: string;
  address?: string | null;
  budget?: string | null;
  urgency?: string | null;
  message: string;
}) => {
  const recipients = await teamRecipients(env.NOTIFY_EMAIL);
  if (!recipients) return;
  const { html, text } = renderEmail({
    heading: 'New contact form message',
    rows: [
      ['Name', fullName(contact)],
      ['Email', contact.email],
      ['Phone', contact.phone],
      ['Address', contact.address || '(none)'],
      ['Estimated budget', contact.budget || '(none)'],
      ['How soon', contact.urgency || '(none)'],
      ['Message', contact.message || '(none)'],
    ],
  });
  await sendMail({
    to: recipients.to,
    ...(recipients.cc.length ? { cc: recipients.cc } : {}),
    subject: `Contact form: ${fullName(contact)}`,
    text,
    html,
    replyTo: contact.email,
  });
};

/**
 * Stores the message first, then forwards it (GoHighLevel contact, CRM webhook, email). None can fail the request.
 * `crm: false` when POST /forms already syncs this lead to GoHighLevel.
 */
const submit = async (input: ContactSubmission, meta: RequestMeta, options: { crm?: boolean } = {}) => {
  const { website, pageUrl, ...fields } = input;
  // Honeypot filled: keep the message for review as spam (no webhook or email) instead of losing it.
  if (website) {
    const spam = await Contact.create({ ...fields, ...meta, pageUrl: pageUrl ?? meta.pageUrl, status: 'spam' });
    return { id: String(spam._id) };
  }
  const contact = await Contact.create({ ...fields, ...meta, pageUrl: pageUrl ?? meta.pageUrl });
  if (options.crm !== false) {
    queueCrmSync(
      {
        formKey: 'contact-us',
        formName: 'Contact Us',
        submissionId: String(contact._id),
        submittedAt: contact.createdAt,
        firstName: contact.firstName,
        lastName: contact.lastName,
        email: contact.email,
        phone: contact.phone,
        address: contact.address,
        details: {
          budget: contact.budget,
          timeline: contact.urgency,
          message: contact.message,
          smsConsent: fields.smsConsent ? 'Yes' : undefined,
        },
        answers: [
          { label: 'First Name', value: contact.firstName },
          { label: 'Last Name', value: contact.lastName ?? '' },
          { label: 'Email', value: contact.email },
          { label: 'Phone', value: contact.phone },
          { label: 'Address', value: contact.address ?? '' },
          { label: 'Estimated budget', value: contact.budget ?? '' },
          { label: 'How soon do you need this service?', value: contact.urgency ?? '' },
          { label: 'Comments', value: contact.message ?? '' },
        ],
        meta: { ...meta, pageUrl: contact.pageUrl },
        attribution: fields.attribution,
      },
      (crm) => Contact.updateOne({ _id: contact._id }, { $set: { crm } }),
    );
  }
  const [webhook] = await Promise.all([
    deliverLead({
      formKey: 'contact-us',
      formName: 'Contact Us',
      leadName: fullName(contact),
      envUrl: env.CONTACT_WEBHOOK_URL,
      payload: contactPayload(contact),
    }),
    notify(contact),
    sendCustomerConfirmation({ email: contact.email, name: contact.firstName }),
  ]);
  if (webhook.status !== 'skipped') await Contact.updateOne({ _id: contact._id }, { $set: { webhook } });
  return { id: String(contact._id) };
};

export const contactService = {
  submit,
  inbox: createInboxService(Contact, {
    label: 'Message',
    searchFields: ['firstName', 'lastName', 'email', 'phone', 'address', 'message'],
    csvColumns: [
      { header: 'First name', value: (row) => row.firstName },
      { header: 'Last name', value: (row) => row.lastName },
      { header: 'Email', value: (row) => row.email },
      { header: 'Phone', value: (row) => row.phone },
      { header: 'Address', value: (row) => row.address },
      { header: 'Estimated budget', value: (row) => row.budget },
      { header: 'How soon', value: (row) => row.urgency },
      { header: 'Message', value: (row) => row.message },
      ...triageColumns,
    ],
  }),
};
