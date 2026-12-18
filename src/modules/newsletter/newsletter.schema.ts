import { z } from 'zod';

import { attributionField, honeypot, optionalText } from '@/core/submissions.js';
import { idParams, objectId, pagination, searchTerm } from '@/core/validation/common.js';

import { NEWSLETTER_STATUSES } from './newsletter.model.js';

const status = z.enum(NEWSLETTER_STATUSES);

export const newsletterSchemas = {
  /** POST /newsletter - honeypot field: `website`. */
  subscribe: {
    body: z.object({
      email: z.email('Please enter a valid email address.').trim().toLowerCase().max(254),
      source: optionalText(60),
      pageUrl: optionalText(500),
      ...attributionField,
      ...honeypot,
    }),
  },
  /** POST /newsletter/unsubscribe - the token from the e-mail link. */
  unsubscribe: { body: z.object({ token: z.string().trim().regex(/^[a-f0-9]{48}$/, 'This link is not valid.') }) },
  list: { query: pagination(25, 100).extend({ status: status.optional(), search: searchTerm }) },
  export: {
    query: z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      status: status.optional(),
    }),
  },
  update: {
    params: idParams,
    body: z
      .object({ status, adminNotes: z.string().trim().max(5000) })
      .partial()
      .strict()
      .refine((value) => Object.keys(value).length > 0, 'Nothing to update'),
  },
  byId: { params: idParams },
  bulkUpdate: {
    body: z.object({ ids: z.array(objectId).min(1).max(200), status }),
  },
  bulkDelete: { body: z.object({ ids: z.array(objectId).min(1).max(200) }) },
};

export type NewsletterSubscribe = z.infer<typeof newsletterSchemas.subscribe.body>;
export type NewsletterListQuery = z.infer<typeof newsletterSchemas.list.query>;
export type NewsletterExportQuery = z.infer<typeof newsletterSchemas.export.query>;
