import { env } from '@/config/env.js';
import {
  type IncomingAttachment,
  attachmentLink,
  attachmentSummary,
  removeAttachment,
  storeAttachment,
} from '@/core/attachments.js';
import { attachmentColumn, createInboxService, triageColumns } from '@/core/inbox-service.js';
import type { RequestMeta } from '@/core/submissions.js';
import { careerPayload } from '@/modules/integrations/lead-payloads.js';
import { queueCrmSync, splitName } from '@/services/ghl/index.js';
import { deliverLead, sendCustomerConfirmation, teamRecipients } from '@/services/leads.js';
import { sendMail } from '@/services/mail/mailer.js';
import { renderEmail } from '@/services/mail/templates.js';

import { CareerEnquiry } from './career-enquiry.model.js';
import type { CareerEnquirySubmission } from './career-enquiry.schema.js';

/** `file` is the optional multipart `attachment` (CV); it is written only after the body passed validation. */
const submit = async (input: CareerEnquirySubmission, meta: RequestMeta, file?: IncomingAttachment) => {
  const { website, terms, pageUrl, attribution, ...fields } = input;
  if (website) {
    const spam = await CareerEnquiry.create({
      ...fields,
      agreedToTerms: terms,
      ...meta,
      pageUrl: pageUrl ?? meta.pageUrl,
      status: 'spam',
    });
    return { id: String(spam._id) };
  }
  const attachment = file ? await storeAttachment(file) : undefined;
  let enquiry;
  try {
    enquiry = await CareerEnquiry.create({
      ...fields,
      agreedToTerms: terms,
      ...meta,
      pageUrl: pageUrl ?? meta.pageUrl,
      ...(attribution ? { attribution } : {}),
      ...(attachment ? { attachment } : {}),
    });
  } catch (error) {
    await removeAttachment(attachment);
    throw error;
  }

  const attachmentUrl = attachment ? attachmentLink(attachment) : undefined;
  queueCrmSync(
    {
      formKey: 'career',
      formName: 'Career application',
      submissionId: String(enquiry._id),
      submittedAt: enquiry.createdAt,
      ...splitName(enquiry.fullName),
      email: enquiry.email,
      phone: enquiry.phone,
      details: {
        position: enquiry.position,
        experience: enquiry.experience,
        message: enquiry.message,
        cvUrl: enquiry.cvUrl ?? attachmentUrl,
        attachmentUrl,
      },
      answers: [
        { label: 'Full name', value: enquiry.fullName },
        { label: 'Email', value: enquiry.email },
        { label: 'Phone', value: enquiry.phone },
        { label: 'Role', value: enquiry.position ?? '' },
        { label: 'Experience', value: enquiry.experience ?? '' },
        { label: 'Message', value: enquiry.message ?? '' },
        { label: 'CV link', value: enquiry.cvUrl ?? '' },
        { label: 'Agreed to terms', value: 'Yes' },
      ],
      meta: { ...meta, pageUrl: enquiry.pageUrl },
      attribution,
      tags: [],
    },
    (crm) => CareerEnquiry.updateOne({ _id: enquiry._id }, { $set: { crm } }),
  );

  const email = async () => {
    const recipients = await teamRecipients(env.CAREERS_NOTIFY_EMAIL ?? env.NOTIFY_EMAIL);
    if (!recipients) return;
    const { html, text } = renderEmail({
      heading: 'New career enquiry',
      rows: [
        ['Name', enquiry.fullName],
        ['Email', enquiry.email],
        ['Phone', enquiry.phone],
        ['Position', enquiry.position || '(not given)'],
        ['Experience', enquiry.experience || '(not given)'],
        ['Message', enquiry.message || '(none)'],
        ['CV link', enquiry.cvUrl ?? '(none)'],
        ['Attachment', attachmentSummary(attachment)],
      ],
    });
    await sendMail({
      to: recipients.to,
      ...(recipients.cc.length ? { cc: recipients.cc } : {}),
      subject: `Career enquiry — ${enquiry.fullName}`,
      text,
      html,
      replyTo: enquiry.email,
    });
  };

  const [webhook] = await Promise.all([
    deliverLead({
      formKey: 'career',
      formName: 'Career application',
      leadName: enquiry.fullName,
      envUrl: env.CAREER_WEBHOOK_URL,
      payload: careerPayload({
        ...fields,
        ...(attachment ? { attachmentUrl: attachmentLink(attachment), attachmentName: attachment.name } : {}),
        createdAt: enquiry.createdAt,
      }),
    }),
    email(),
    sendCustomerConfirmation({ email: enquiry.email, name: enquiry.fullName }),
  ]);
  if (webhook.status !== 'skipped')
    await CareerEnquiry.updateOne({ _id: enquiry._id }, { $set: { webhook } });
  return { id: String(enquiry._id) };
};

export const careerEnquiryService = {
  submit,
  inbox: createInboxService(CareerEnquiry, {
    label: 'Career enquiry',
    searchFields: ['fullName', 'email', 'phone', 'position', 'message'],
    csvColumns: [
      { header: 'Full name', value: (row) => row.fullName },
      { header: 'Email', value: (row) => row.email },
      { header: 'Phone', value: (row) => row.phone },
      { header: 'Position', value: (row) => row.position },
      { header: 'Experience', value: (row) => row.experience },
      { header: 'Message', value: (row) => row.message },
      { header: 'CV', value: (row) => row.cvUrl },
      attachmentColumn,
      ...triageColumns,
    ],
  }),
};
