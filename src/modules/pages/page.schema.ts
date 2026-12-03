import { z } from 'zod';

import { jsonObject, slug } from '@/core/validation/common.js';

export const PAGE_STATUSES = ['draft', 'published'] as const;

/**
 * Marketing page content (`content/pages/*.json`, one document per file). `sections` is keyed by the content export
 * name (home -> `homeHero`, `homeStats`; about-us -> `aboutHero`; contact -> `contactContent`), each value being exactly
 * the object the frontend component renders. Service pages live in the `services` collection, the blog index and the
 * Projects / Photo Gallery intros are pages too (`blog-index`, `projects`, `photo-gallery`).
 */
export const pageFields = z.object({
  slug,
  title: z.string().trim().min(1).max(200),
  /** Route the page renders at (informational; `*` for shared blocks). */
  path: z.string().trim().max(300).optional(),
  sections: jsonObject,
  status: z.enum(PAGE_STATUSES).optional(),
});
export type PageInput = z.infer<typeof pageFields>;

const sectionKey = z
  .string()
  .trim()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/, 'Section keys are identifiers such as homeAbout');

export const pageSchemas = {
  bySlug: { params: z.object({ slug }) },
  upsert: { params: z.object({ slug }), body: pageFields.omit({ slug: true }).strict() },
  updateSection: {
    params: z.object({ slug, key: sectionKey }),
    body: z.object({ value: z.unknown().refine((v) => v !== undefined, 'value is required') }),
  },
  removeSection: { params: z.object({ slug, key: sectionKey }) },
};
