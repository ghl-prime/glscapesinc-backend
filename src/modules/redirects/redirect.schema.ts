import { z } from 'zod';

import { href, idParams, pagination, searchTerm, trailingSitePath } from '@/core/validation/common.js';

export const REDIRECT_STATUSES = [301, 302, 307, 308, 404, 410] as const;

const statusCode = z
  .number()
  .refine((n) => (REDIRECT_STATUSES as readonly number[]).includes(n), 'Use 301, 302, 307, 308, 404 or 410');

const baseFields = z.object({
  from: trailingSitePath,
  to: href.nullable().optional(),
  status: statusCode.optional(),
  source: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional(),
});

/** `to` is a site path or an absolute URL; it is required for 3xx rules and ignored for 404/410. */
export const redirectFields = baseFields
  .refine((v) => (v.status ?? 301) >= 400 || Boolean(v.to), {
    path: ['to'],
    message: 'A redirect needs a destination',
  })
  .refine((v) => !v.to || v.to !== v.from, { path: ['to'], message: 'A redirect cannot point to itself' });
export type RedirectInput = z.infer<typeof redirectFields>;

export const redirectSchemas = {
  /** Frontend / proxy: resolve one path. */
  resolve: { query: z.object({ path: trailingSitePath }) },
  adminList: { query: pagination(100, 500).extend({ search: searchTerm }) },
  byId: { params: idParams },
  create: { body: redirectFields },
  update: {
    params: idParams,
    body: baseFields
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
};
