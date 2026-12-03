import { z } from 'zod';

import {
  idParams,
  imageAsset,
  mediaRef,
  objectId,
  pagination,
  queryBool,
  searchTerm,
  slug,
  slugParams,
  trailingSitePath,
} from '@/core/validation/common.js';

export const PROJECT_CATEGORIES = [
  'landscaping',
  'turf',
  'artificial-turf',
  'pavers',
  'hardscape',
  'fencing',
  'decking',
  'concrete',
  'youth-projects',
  'commercial',
] as const;

const category = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** Project media may use a WordPress-style relative path or a URL, like the content files do. */
const mediaImage = z.object({ src: mediaRef, alt: z.string().trim().max(300).default('') });

export const projectFields = z.object({
  slug,
  path: trailingSitePath.optional(),
  title: z.string().trim().min(1).max(300),
  breadcrumb: z.string().trim().max(300).optional(),
  summary: z.string().trim().max(1000).optional(),
  coverImage: imageAsset.or(mediaImage).nullable().optional(),
  categories: z.array(category).max(10).optional(),
  images: z.array(mediaImage).max(300).optional(),
  videos: z
    .array(
      z.object({
        src: mediaRef.optional(),
        poster: mediaRef.optional(),
        youtubeId: z
          .string()
          .regex(/^[\w-]{6,20}$/)
          .optional(),
        title: z.string().trim().max(200).optional(),
      }),
    )
    .max(50)
    .optional(),
  sections: z.array(z.unknown()).max(100).optional(),
  order: z.number().int().min(0).optional(),
  isPublished: z.boolean().optional(),
});
export type ProjectInput = z.infer<typeof projectFields>;

export const projectSchemas = {
  publicList: {
    query: pagination(24, 100).extend({ category: category.optional(), search: searchTerm }),
  },
  publicBySlug: { params: slugParams },
  adminList: {
    query: pagination(50, 200).extend({
      search: searchTerm,
      category: category.optional(),
      published: queryBool.optional(),
    }),
  },
  byId: { params: idParams },
  create: { body: projectFields.strict() },
  update: {
    params: idParams,
    body: projectFields
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
  reorder: { body: z.object({ ids: z.array(objectId).min(1).max(200) }) },
};
