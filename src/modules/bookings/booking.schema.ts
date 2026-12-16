import { z } from 'zod';

import { attributionField, honeypot, inboxSchemasFor, optionalText, phoneNumber } from '@/core/submissions.js';
import { idParams } from '@/core/validation/common.js';

export const BOOKING_STATUSES = ['new', 'confirmed', 'completed', 'cancelled', 'spam'] as const;

const flag = z.preprocess(
  (value) =>
    typeof value === 'string' ? ['true', 'on', '1', 'yes'].includes(value.trim().toLowerCase()) : value,
  z.boolean(),
);

const today = () => new Date(new Date().toISOString().slice(0, 10));

/** Book Now request: name, contact details, project type, preferred date (not in the past) and time. */
export const bookingSubmission = z
  .object({
    name: z.string().trim().min(1, 'Please enter your name.').max(160),
    email: z.email('Please enter a valid email address.').trim().toLowerCase().max(254),
    phone: phoneNumber,
    address: optionalText(300),
    serviceType: optionalText(120),
    preferredDate: z.coerce.date({ error: 'Please choose a date.' }),
    preferredTime: optionalText(60),
    message: optionalText(3000),
    smsConsent: flag.optional(),
    pageUrl: optionalText(500),
    ...attributionField,
    ...honeypot,
  })
  .refine((v) => v.preferredDate >= today(), {
    path: ['preferredDate'],
    message: 'Please choose today or a later date.',
  })
  .transform((v) => ({
    ...v,
    preferredDate: new Date(v.preferredDate.toISOString().slice(0, 10)),
    address: v.address ?? '',
    serviceType: v.serviceType ?? '',
    preferredTime: v.preferredTime ?? '',
    message: v.message ?? '',
    smsConsent: v.smsConsent ?? false,
  }));
export type BookingSubmission = z.infer<typeof bookingSubmission>;

export const bookingSchemas = {
  submit: { body: bookingSubmission },
  inbox: inboxSchemasFor(BOOKING_STATUSES),
  /** Appointment details an admin sets when confirming. */
  schedule: {
    params: idParams,
    body: z
      .object({
        preferredDate: z.coerce.date(),
        preferredTime: z.string().trim().max(60),
        confirmedAt: z.coerce.date().nullable(),
      })
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
};
