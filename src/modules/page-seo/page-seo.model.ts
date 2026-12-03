import { type InferSchemaType, Schema, model } from 'mongoose';

import { SEO_TYPES } from './page-seo.schema.js';

const { Mixed } = Schema.Types;

const robotsSchema = new Schema(
  {
    raw: { type: String, default: null },
    index: { type: Boolean, default: true },
    follow: { type: Boolean, default: true },
    directives: { type: [String], default: [] },
  },
  { _id: false },
);

const openGraphSchema = new Schema(
  {
    locale: String,
    type: String,
    title: String,
    description: String,
    url: String,
    siteName: String,
    image: String,
    imageWidth: Number,
    imageHeight: Number,
    imageAlt: String,
    imageType: String,
    updatedTime: String,
  },
  { _id: false },
);

const twitterSchema = new Schema(
  {
    card: String,
    title: String,
    description: String,
    image: String,
    label1: String,
    data1: String,
    label2: String,
    data2: String,
  },
  { _id: false },
);

/**
 * Collection `pageseos`, one row per site path. Field names and shapes follow `frontend-glscapes/seo/pages.json`
 * (path, url, type, title, description, keywords, canonical, robots, openGraph, twitter, alternates, icons,
 * themeColor, jsonLd, breadcrumbs, h1, dates, author, sitemap, sourceUrl, capturedAt, extra) so the file imports
 * 1:1 and the frontend can swap its JSON loader for the API.
 */
const pageSeoSchema = new Schema(
  {
    path: { type: String, required: true, unique: true, trim: true },
    url: { type: String, trim: true },
    type: { type: String, enum: SEO_TYPES, default: 'page', index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: null },
    keywords: { type: Mixed, default: null },
    /** `null` = no explicit canonical (the frontend falls back to the page URL). */
    canonical: { type: String, default: null },
    robots: { type: robotsSchema, default: () => ({}) },
    openGraph: { type: openGraphSchema, default: () => ({}) },
    twitter: { type: twitterSchema, default: () => ({}) },
    alternates: { type: [Mixed], default: [] },
    icons: { type: [Mixed], default: [] },
    themeColor: { type: Mixed, default: null },
    /** Each entry is one JSON-LD object (rendered as its own <script type="application/ld+json">). */
    jsonLd: { type: [Mixed], default: [] },
    breadcrumbs: { type: [Mixed], default: [] },
    h1: { type: String, default: null },
    dates: { type: Mixed, default: {} },
    author: { type: String, default: null },
    sitemap: {
      type: new Schema(
        {
          include: { type: Boolean, default: true },
          priority: { type: Number, default: null },
          changefreq: { type: String, default: null },
          lastmod: { type: String, default: null },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    sourceUrl: { type: String, default: null },
    capturedAt: { type: String, default: null },
    extra: { type: Mixed, default: {} },
    isActive: { type: Boolean, default: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

pageSeoSchema.index({ 'sitemap.include': 1, isActive: 1 });

export type PageSeoRecord = InferSchemaType<typeof pageSeoSchema>;
export const PageSeo = model('PageSeo', pageSeoSchema);
