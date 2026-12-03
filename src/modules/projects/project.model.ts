import { type InferSchemaType, Schema, model } from 'mongoose';

import { imageAssetSchema } from '@/core/db/shared-schemas.js';

const { Mixed } = Schema.Types;

const videoSchema = new Schema(
  {
    src: { type: String, trim: true },
    poster: { type: String, trim: true },
    youtubeId: { type: String, trim: true },
    title: { type: String, trim: true },
  },
  { _id: false },
);

/**
 * A customer project page (`/<slug>/`, e.g. "Ashley Reese's Backyard Transformation"). `sections` keeps the page
 * body exactly as `content/projects.json` stores it (text / compare / heading / cards / carousel / videos / reviews /
 * columns blocks, grouped in rows); `images` and `videos` are the flattened media of the page and `categories` the
 * service types it belongs to, for filtering.
 */
const projectSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    path: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    breadcrumb: { type: String, trim: true },
    summary: { type: String, trim: true, default: '' },
    coverImage: { type: imageAssetSchema },
    categories: { type: [String], default: [], index: true },
    images: { type: [imageAssetSchema], default: [] },
    videos: { type: [videoSchema], default: [] },
    sections: { type: Mixed, default: [] },
    /** Position in the Projects listing (cards). */
    order: { type: Number, default: 0, index: true },
    isPublished: { type: Boolean, default: true, index: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

export type ProjectRecord = InferSchemaType<typeof projectSchema>;
export const Project = model('Project', projectSchema);
