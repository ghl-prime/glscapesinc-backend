import { z } from 'zod';

import {
  idParams,
  nullableText,
  pagination,
  queryBool,
  searchTerm,
  trailingSitePath,
} from '@/core/validation/common.js';

export const SEO_TYPES = [
  'home',
  'page',
  'post',
  'service',
  'project',
  'author',
  'blog-index',
  'legal',
] as const;
export type SeoType = (typeof SEO_TYPES)[number];

const robots = z.object({
  raw: nullableText(300),
  index: z.boolean().optional(),
  follow: z.boolean().optional(),
  directives: z.array(z.string().trim().max(100)).max(20).optional(),
});

const openGraph = z.object({
  locale: nullableText(20),
  type: nullableText(40),
  title: nullableText(300),
  description: nullableText(600),
  url: nullableText(500),
  siteName: nullableText(120),
  image: nullableText(1000),
  imageWidth: z.number().nullable().optional(),
  imageHeight: z.number().nullable().optional(),
  imageAlt: nullableText(300),
  imageType: nullableText(60),
  updatedTime: nullableText(60),
});

const twitter = z.object({
  card: nullableText(40),
  title: nullableText(300),
  description: nullableText(600),
  image: nullableText(1000),
  label1: nullableText(120),
  data1: nullableText(300),
  label2: nullableText(120),
  data2: nullableText(300),
});

/**
 * SEO per route; the shape of `frontend-glscapes/seo/pages.json`. `path` is the site path with trailing slash
 * (`/pavers-service/`). `title` is the full <title>. `canonical: null` means "use the page URL".
 */
export const pageSeoFields = z.object({
  path: trailingSitePath,
  url: nullableText(500),
  type: z.enum(SEO_TYPES).optional(),
  title: z.string().trim().min(1).max(300),
  description: nullableText(800),
  keywords: z
    .union([z.string().max(1000), z.array(z.string().max(100)).max(50)])
    .nullable()
    .optional(),
  canonical: nullableText(500),
  robots: robots.optional(),
  openGraph: openGraph.optional(),
  twitter: twitter.optional(),
  alternates: z.array(z.record(z.string(), z.unknown())).max(30).optional(),
  icons: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  themeColor: z.string().max(20).nullable().optional(),
  /** Extra JSON-LD objects; each becomes its own <script type="application/ld+json">. */
  jsonLd: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
  breadcrumbs: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  h1: nullableText(400),
  dates: z.record(z.string(), z.unknown()).optional(),
  author: nullableText(120),
  sitemap: z
    .object({
      include: z.boolean().optional(),
      priority: z.number().min(0).max(1).nullable().optional(),
      changefreq: nullableText(20),
      lastmod: nullableText(60),
    })
    .optional(),
  sourceUrl: nullableText(500),
  capturedAt: nullableText(60),
  extra: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional(),
});
export type PageSeoInput = z.infer<typeof pageSeoFields>;

export const pageSeoSchemas = {
  byPath: { query: z.object({ path: trailingSitePath }) },
  adminList: {
    query: pagination(100, 500).extend({
      search: searchTerm,
      isActive: queryBool.optional(),
      type: z.enum(SEO_TYPES).optional(),
      /** Rows that are (true) / are not (false) indexable by search engines. */
      indexable: queryBool.optional(),
    }),
  },
  byId: { params: idParams },
  create: { body: pageSeoFields.strict() },
  update: {
    params: idParams,
    body: pageSeoFields
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
};
