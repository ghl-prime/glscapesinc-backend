import { z } from 'zod';

import { attributionField, honeypot, inboxSchemasFor, optionalText, phoneNumber } from '@/core/submissions.js';
import { idParams } from '@/core/validation/common.js';

export const ESTIMATE_STATUSES = ['new', 'contacted', 'quoted', 'won', 'lost', 'spam'] as const;

/** multipart/form-data sends booleans as strings. */
const flag = z.preprocess(
  (value) =>
    typeof value === 'string' ? ['true', 'on', '1', 'yes'].includes(value.trim().toLowerCase()) : value,
  z.boolean(),
);

const formKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/)
  .max(80);

/**
 * Estimate request body. Accepts the field names the website forms use (`location`, `project`, `comments`, `consent`)
 * as aliases of `locationType`, `serviceType`, `message`, `smsConsent`; a single `name` is split into first/last.
 * Optional file: multipart with the file in `attachment`. Honeypot field: `website`.
 */
export const estimateSubmission = z
  .object({
    firstName: optionalText(80),
    lastName: optionalText(80),
    name: optionalText(160),
    email: z.email('Please enter a valid email address.').trim().toLowerCase().max(254),
    phone: phoneNumber,
    address: optionalText(300),
    locationType: optionalText(60),
    location: optionalText(60),
    contactMethod: optionalText(60),
    serviceType: optionalText(120),
    project: optionalText(120),
    budget: optionalText(120),
    message: optionalText(5000),
    comments: optionalText(5000),
    smsConsent: flag.optional(),
    consent: flag.optional(),
    formKey: formKey.optional(),
    formName: optionalText(200),
    pageUrl: optionalText(500),
    ...attributionField,
    ...honeypot,
  })
  .transform((raw, ctx) => {
    const [first, ...rest] = (raw.name ?? '').split(/\s+/).filter(Boolean);
    const firstName = raw.firstName ?? first;
    if (!firstName) {
      ctx.addIssue({ code: 'custom', path: ['firstName'], message: 'Please enter your name.' });
      return z.NEVER;
    }
    return {
      firstName,
      lastName: raw.lastName ?? (rest.join(' ') || ''),
      email: raw.email,
      phone: raw.phone,
      address: raw.address ?? '',
      locationType: raw.locationType ?? raw.location ?? '',
      contactMethod: raw.contactMethod ?? '',
      serviceType: raw.serviceType ?? raw.project ?? '',
      budget: raw.budget ?? '',
      message: raw.message ?? raw.comments ?? '',
      smsConsent: raw.smsConsent ?? raw.consent ?? false,
      formKey: raw.formKey ?? 'get-a-estimate',
      formName: raw.formName ?? '',
      pageUrl: raw.pageUrl,
      attribution: raw.attribution,
      website: raw.website,
    };
  });
export type EstimateSubmission = z.infer<typeof estimateSubmission>;

const inbox = inboxSchemasFor(ESTIMATE_STATUSES);

export const estimateSchemas = {
  submit: { body: estimateSubmission },
  /** Same list/export/bulk/update shapes as the other inboxes, with the estimate workflow statuses. */
  inbox,
  /** Quote details an admin records while working an estimate. */
  quote: {
    params: idParams,
    body: z
      .object({
        quoteAmount: z.number().min(0).max(100_000_000).nullable(),
        followUpAt: z.coerce.date().nullable(),
      })
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
};
