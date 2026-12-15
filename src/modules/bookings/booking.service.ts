import { env } from '@/config/env.js';
import { AppError } from '@/core/http/app-error.js';
import { createInboxService, triageColumns } from '@/core/inbox-service.js';
import type { RequestMeta } from '@/core/submissions.js';
import { leadWebhook, sendCustomerConfirmation, teamRecipients } from '@/services/leads.js';
import { sendMail } from '@/services/mail/mailer.js';
import { renderEmail } from '@/services/mail/templates.js';
import { postWebhook } from '@/services/webhook.js';

import { Booking } from './booking.model.js';
import type { BookingSubmission } from './booking.schema.js';

const day = (date: Date) => date.toISOString().slice(0, 10);

const notify = async (booking: {
  name: string;
  email: string;
  phone: string;
  address?: string | null;
  serviceType?: string | null;
  preferredDate: Date;
  preferredTime?: string | null;
  message?: string | null;
}) => {
  const recipients = await teamRecipients(env.BOOKING_NOTIFY_EMAIL ?? env.NOTIFY_EMAIL);
  if (!recipients) return;
  const { html, text } = renderEmail({
    heading: 'New booking request',
    rows: [
      ['Name', booking.name],
      ['Email', booking.email],
      ['Phone', booking.phone],
      ['Address', booking.address || '(none)'],
      ['Service', booking.serviceType || '(none)'],
      ['Preferred date', day(booking.preferredDate)],
      ['Preferred time', booking.preferredTime || '(any)'],
      ['Message', booking.message || '(none)'],
    ],
  });
  await sendMail({
    to: recipients.to,
    ...(recipients.cc.length ? { cc: recipients.cc } : {}),
    subject: `Booking request: ${booking.name} on ${day(booking.preferredDate)}`,
    text,
    html,
    replyTo: booking.email,
  });
};

/** Stores the request first (honeypot hits are kept as spam), then forwards it; neither hook can fail the request. */
const submit = async (input: BookingSubmission, meta: RequestMeta) => {
  const { website, pageUrl, ...fields } = input;
  if (website) {
    const spam = await Booking.create({ ...fields, ...meta, pageUrl: pageUrl ?? meta.pageUrl, status: 'spam' });
    return { id: String(spam._id) };
  }
  const booking = await Booking.create({ ...fields, ...meta, pageUrl: pageUrl ?? meta.pageUrl });
  const hook = await leadWebhook(env.BOOKING_WEBHOOK_URL);
  const [webhook] = await Promise.all([
    postWebhook(hook.url, {
      name: booking.name,
      email: booking.email,
      phone: booking.phone,
      address: booking.address,
      serviceType: booking.serviceType,
      preferredDate: day(booking.preferredDate),
      preferredTime: booking.preferredTime,
      message: booking.message,
      pageUrl: booking.pageUrl,
      createdAt: booking.createdAt,
      source: 'GLScapes website',
    }, hook.secret),
    notify(booking),
    sendCustomerConfirmation({ email: booking.email, name: booking.name }),
  ]);
  if (webhook.status !== 'skipped') await Booking.updateOne({ _id: booking._id }, { $set: { webhook } });
  return { id: String(booking._id) };
};

const schedule = async (
  id: string,
  input: { preferredDate?: Date; preferredTime?: string; confirmedAt?: Date | null },
) => {
  const { confirmedAt, ...rest } = input;
  const row = await Booking.findByIdAndUpdate(
    id,
    {
      $set: { ...rest, ...(confirmedAt ? { confirmedAt } : {}) },
      ...(confirmedAt === null ? { $unset: { confirmedAt: '' } } : {}),
    },
    { new: true, runValidators: true },
  ).lean();
  if (!row) throw AppError.notFound('Booking');
  return row;
};

/** Upcoming (today or later) appointments that are not cancelled, soonest first. */
const upcoming = (limit = 50) =>
  Booking.find({ preferredDate: { $gte: new Date(day(new Date())) }, status: { $in: ['new', 'confirmed'] } })
    .sort({ preferredDate: 1, preferredTime: 1 })
    .limit(limit)
    .lean();

export const bookingService = {
  submit,
  schedule,
  upcoming,
  inbox: createInboxService(Booking, {
    label: 'Booking',
    filterFields: ['serviceType'],
    searchFields: ['name', 'email', 'phone', 'address', 'serviceType', 'message'],
    csvColumns: [
      { header: 'Name', value: (row) => row.name },
      { header: 'Email', value: (row) => row.email },
      { header: 'Phone', value: (row) => row.phone },
      { header: 'Address', value: (row) => row.address },
      { header: 'Service', value: (row) => row.serviceType },
      { header: 'Preferred date', value: (row) => row.preferredDate },
      { header: 'Preferred time', value: (row) => row.preferredTime },
      { header: 'Confirmed at', value: (row) => row.confirmedAt },
      { header: 'Message', value: (row) => row.message },
      ...triageColumns,
    ],
  }),
};
