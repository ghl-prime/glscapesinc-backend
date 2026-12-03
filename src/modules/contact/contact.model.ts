import { type InferSchemaType, Schema, model } from 'mongoose';

import { submissionTriageFields } from '@/core/submissions.js';

/**
 * "Contact Us" form messages (frontend `contact-us` form): first/last name, email, phone, address, estimated budget,
 * urgency ("How soon do you need this service?") and a comment. Collection `contacts`.
 */
const contactSchema = new Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, trim: true, default: '' },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, trim: true, default: '' },
    budget: { type: String, trim: true, default: '' },
    urgency: { type: String, trim: true, default: '' },
    message: { type: String, trim: true, default: '' },
    smsConsent: { type: Boolean, default: false },
    ...submissionTriageFields,
  },
  { timestamps: true, versionKey: false },
);
contactSchema.index({ createdAt: -1 });

export type ContactRecord = InferSchemaType<typeof contactSchema>;
export const Contact = model('Contact', contactSchema);
