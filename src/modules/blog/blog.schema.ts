import { z } from 'zod';

import {
  idParams,
  imageAsset,
  mediaRef,
  pagination,
  searchTerm,
  slug,
  slugParams,
  trailingSitePath,
} from '@/core/validation/common.js';

export const BLOG_STATUSES = ['draft', 'published'] as const;
export const BLOCK_TYPES = ['html', 'image', 'toc', 'cta', 'accordion'] as const;

/**
 * A body block. Known types are `html` ({ html }), `image` ({ src, width, height, alt }), `toc` ({ title, items:
 * [{ level, text, id }] }), `cta` ({ heading, text, label, href }) and `accordion` ({ items: [{ title, html }] }); extra
 * keys (widget ids, variants) are kept untouched because the frontend renders them.
 */
export const blogBlock = z.looseObject({ type: z.enum(BLOCK_TYPES) });

const postImage = z.object({
  path: mediaRef,
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  alt: z.string().trim().max(300).default(''),
});

/** Author slugs come from WordPress usernames and may contain underscores (`glscapesinc_s16txj`). */
const authorSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, 'Use lowercase letters, numbers, hyphens or underscores')
  .max(120);

const author = z.object({ name: z.string().trim().min(1).max(120).optional(), slug: authorSlug });

/** Blog post; same keys as `content/posts.json` plus `status`. */
export const blogFields = z.object({
  slug,
  path: trailingSitePath.optional(),
  layout: z.enum(['single', 'builder']).optional(),
  elementorId: z.string().trim().max(40).nullable().optional(),
  css: z.string().max(200_000).optional(),
  title: z.string().trim().min(1).max(300),
  excerpt: z.string().trim().max(1000).optional(),
  /** ISO date; set automatically the first time a post is published. */
  publishedAt: z.coerce.date().nullable().optional(),
  modifiedAt: z.coerce.date().nullable().optional(),
  author: author.optional(),
  categories: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  featuredImage: postImage.nullable().optional(),
  readingTime: z.number().int().min(1).max(600).optional(),
  contentHtml: z.string().max(800_000).optional(),
  blocks: z.array(blogBlock).max(200).optional(),
  images: z.array(z.record(z.string(), z.unknown())).max(300).optional(),
  seo: z.record(z.string(), z.unknown()).optional(),
  status: z.enum(BLOG_STATUSES).optional(),
});
export type BlogInput = z.infer<typeof blogFields>;

export const authorFields = z.object({
  slug: authorSlug,
  name: z.string().trim().min(1).max(120),
  path: trailingSitePath.optional(),
  bio: z.string().trim().max(2000).optional(),
  avatar: imageAsset.optional(),
  pageCount: z.number().int().min(1).optional(),
  isPublished: z.boolean().optional(),
});
export type AuthorInput = z.infer<typeof authorFields>;

export const blogSchemas = {
  publicList: {
    query: pagination(12, 100).extend({
      search: searchTerm,
      category: z.string().trim().max(120).optional(),
      author: z.string().trim().toLowerCase().max(120).optional(),
    }),
  },
  publicBySlug: { params: slugParams },
  publicAuthor: { params: slugParams, query: pagination(12, 100) },
  adminList: {
    query: pagination(25, 100).extend({
      search: searchTerm,
      status: z.enum(BLOG_STATUSES).optional(),
      category: z.string().trim().max(120).optional(),
      author: z.string().trim().toLowerCase().max(120).optional(),
      sort: z.enum(['updated', '-updated', 'title', '-title', 'published', '-published']).default('-updated'),
    }),
  },
  byId: { params: idParams },
  create: { body: blogFields.extend({ slug: slug.optional() }).strict() },
  update: {
    params: idParams,
    body: blogFields
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
  authorCreate: { body: authorFields.strict() },
  authorUpdate: {
    params: idParams,
    body: authorFields
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
};
