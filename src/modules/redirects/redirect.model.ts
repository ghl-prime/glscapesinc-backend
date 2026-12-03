import { type InferSchemaType, Schema, model } from 'mongoose';

import { REDIRECT_STATUSES } from './redirect.schema.js';

/**
 * A managed redirect or "gone" rule (from `seo/redirects.json`). `status` 301/302/307/308 redirect `from` to `to`;
 * 404/410 mark a retired path (no `to`). Paths are stored with a trailing slash, like the frontend routes.
 */
const redirectSchema = new Schema(
  {
    from: { type: String, required: true, unique: true, trim: true },
    to: { type: String, trim: true, default: null },
    status: { type: Number, enum: REDIRECT_STATUSES, default: 301 },
    /** Where the rule came from (`live site (WordPress)`, `manual`). */
    source: { type: String, trim: true, default: 'manual' },
    note: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true, index: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

export type RedirectRecord = InferSchemaType<typeof redirectSchema>;
export const Redirect = model('Redirect', redirectSchema);
