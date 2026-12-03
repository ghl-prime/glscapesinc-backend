import { z } from 'zod';

import {
  idParams,
  jsonObject,
  objectId,
  pagination,
  queryBool,
  searchTerm,
  slug,
  slugParams,
  trailingSitePath,
} from '@/core/validation/common.js';

const faqItem = z.object({
  question: z.string().trim().min(1).max(500),
  /** One paragraph, or several (the content files use arrays of paragraphs). */
  answer: z.union([z.string().max(10_000), z.array(z.string().max(10_000)).max(30)]),
});

/** Service page document (see service.model.ts). `path` defaults to `/<slug>/`. */
export const serviceFields = z.object({
  slug,
  path: trailingSitePath.optional(),
  source: z.string().trim().max(80).optional(),
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().max(1000).optional(),
  icon: z.string().trim().max(300).optional(),
  hero: jsonObject.optional(),
  sections: z
    .array(z.object({ key: z.string().trim().min(1).max(80), data: z.unknown() }))
    .max(60)
    .optional(),
  faq: z
    .object({
      eyebrow: z.string().trim().max(120).optional(),
      title: z.string().trim().max(300).optional(),
      intro: z.array(z.string().max(2000)).max(10).optional(),
      items: z.array(faqItem).max(60),
    })
    .optional(),
  gallery: jsonObject.nullable().optional(),
  order: z.number().int().min(0).optional(),
  isPublished: z.boolean().optional(),
});
export type ServiceInput = z.infer<typeof serviceFields>;

export const serviceSchemas = {
  publicList: { query: z.object({}) },
  publicBySlug: { params: slugParams },
  adminList: {
    query: pagination(50, 200).extend({ search: searchTerm, published: queryBool.optional() }),
  },
  byId: { params: idParams },
  create: { body: serviceFields.strict() },
  update: {
    params: idParams,
    body: serviceFields
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
  reorder: { body: z.object({ ids: z.array(objectId).min(1).max(100) }) },
};
