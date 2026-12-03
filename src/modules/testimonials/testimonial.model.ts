import { type InferSchemaType, Schema, model } from 'mongoose';

const testimonialSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    initial: { type: String, trim: true },
    timeAgo: { type: String, trim: true },
    reviewedAt: { type: Date },
    dateLabel: { type: String, trim: true },
    text: { type: String, trim: true, default: '' },
    rating: { type: Number, min: 1, max: 5, default: 5 },
    /** Reviewer photo path (optional). */
    avatarUrl: { type: String, trim: true },
    source: { type: String, enum: ['google', 'manual'], default: 'manual' },
    sourceUrl: { type: String, trim: true },
    order: { type: Number, default: 0, index: true },
    isPublished: { type: Boolean, default: true, index: true },
    /** Stable id for idempotent seeding. */
    key: { type: String, unique: true, sparse: true },
  },
  { timestamps: true, versionKey: false },
);

export type TestimonialRecord = InferSchemaType<typeof testimonialSchema>;
export const Testimonial = model('Testimonial', testimonialSchema);
