import { type InferSchemaType, Schema, model } from 'mongoose';

import { BLOG_STATUSES } from './blog.schema.js';

const { Mixed } = Schema.Types;

const postImageSchema = new Schema(
  {
    path: { type: String, trim: true },
    width: Number,
    height: Number,
    alt: { type: String, trim: true, default: '' },
  },
  { _id: false },
);

/**
 * Blog post, shaped like `content/posts.json` so the frontend can read the API or the JSON file interchangeably.
 * The body is `blocks` (html / image / toc / cta / accordion blocks in display order); `contentHtml` is the same body
 * as one HTML string (kept for the plain "single" layout and for search). Model name `Blog` (collection `blogs`).
 */
const blogSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    /** Route on the site: posts live at the root (`/<slug>/`). */
    path: { type: String, trim: true },
    layout: { type: String, enum: ['single', 'builder'], default: 'single' },
    elementorId: { type: String, trim: true },
    css: { type: String, default: '' },
    title: { type: String, required: true, trim: true },
    excerpt: { type: String, default: '' },
    publishedAt: { type: Date, default: null },
    modifiedAt: { type: Date, default: null },
    author: {
      type: new Schema({ name: { type: String, trim: true }, slug: { type: String, trim: true } }, { _id: false }),
      default: () => ({ name: 'Glscapes Team', slug: 'octopi' }),
    },
    categories: { type: [String], default: [], index: true },
    featuredImage: { type: postImageSchema },
    readingTime: { type: Number, default: 1 },
    contentHtml: { type: String, default: '' },
    blocks: { type: [Mixed], default: [] },
    images: { type: [Mixed], default: [] },
    /** Per-post SEO overrides; the full row lives in page-seo (by path). */
    seo: { type: Mixed, default: {} },
    status: { type: String, enum: BLOG_STATUSES, default: 'draft', index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

blogSchema.index({ status: 1, publishedAt: -1 });
blogSchema.index({ 'author.slug': 1 });

export type BlogRecord = InferSchemaType<typeof blogSchema>;
export const Blog = model('Blog', blogSchema);

/** Blog authors (9 on the live site). Collection `blogauthors`; post counts are computed from the posts. */
const blogAuthorSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    /** Author archive route (`/author/<slug>/`). */
    path: { type: String, trim: true },
    bio: { type: String, default: '' },
    avatar: { type: new Schema({ src: String, alt: String }, { _id: false }) },
    pageCount: { type: Number, default: 1 },
    isPublished: { type: Boolean, default: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

export type BlogAuthorRecord = InferSchemaType<typeof blogAuthorSchema>;
export const BlogAuthor = model('BlogAuthor', blogAuthorSchema);
