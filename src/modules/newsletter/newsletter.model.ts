import { randomBytes } from 'node:crypto';

import { type InferSchemaType, Schema, model } from 'mongoose';

export const NEWSLETTER_STATUSES = ['subscribed', 'unsubscribed'] as const;

/**
 * Newsletter subscribers (footer "Newsletter" form). One document per e-mail address; a returning visitor who had
 * unsubscribed is switched back to `subscribed`. `token` is the unguessable key in the unsubscribe link.
 */
const newsletterSchema = new Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    status: { type: String, enum: NEWSLETTER_STATUSES, default: 'subscribed', index: true },
    source: { type: String, default: 'footer' },
    token: { type: String, required: true, unique: true, default: () => randomBytes(24).toString('hex') },
    subscribedAt: { type: Date, default: Date.now },
    unsubscribedAt: { type: Date },
    /** How many times the address signed up (a repeat sign-up does not create a second record). */
    signups: { type: Number, default: 1 },
    adminNotes: { type: String, default: '' },
    pageUrl: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    ip: { type: String, default: '' },
    attribution: { type: Schema.Types.Mixed },
    welcomeSentAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);
newsletterSchema.index({ createdAt: -1 });

export type NewsletterRecord = InferSchemaType<typeof newsletterSchema>;
export const NewsletterSubscriber = model('NewsletterSubscriber', newsletterSchema);
