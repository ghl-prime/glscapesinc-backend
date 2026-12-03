import { type InferSchemaType, Schema, model } from 'mongoose';

import { triageFieldsFor } from '@/core/submissions.js';

import { BOOKING_STATUSES } from './booking.schema.js';

/**
 * "Book Now" appointment requests (free consultation). The live Book Now page embeds a LeadConnector calendar; this
 * collection stores requests sent through the API instead (own form, phone-in entries, calendar webhooks).
 * `status`: new -> confirmed -> completed, or cancelled (spam = honeypot hits).
 */
const bookingSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, trim: true, default: '' },
    serviceType: { type: String, trim: true, default: '', index: true },
    /** Preferred day (stored at 00:00 UTC) and a free-text time slot such as "10:00 AM" or "Afternoon". */
    preferredDate: { type: Date, required: true, index: true },
    preferredTime: { type: String, trim: true, default: '' },
    message: { type: String, trim: true, default: '' },
    smsConsent: { type: Boolean, default: false },
    /** Date and time the team agreed with the customer. */
    confirmedAt: { type: Date },
    ...triageFieldsFor(BOOKING_STATUSES),
  },
  { timestamps: true, versionKey: false },
);
bookingSchema.index({ createdAt: -1 });

export type BookingRecord = InferSchemaType<typeof bookingSchema>;
export const Booking = model('Booking', bookingSchema);
