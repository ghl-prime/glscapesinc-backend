import { type InferSchemaType, Schema, model } from 'mongoose';

import { attachmentField } from '@/core/attachments.js';
import { triageFieldsFor } from '@/core/submissions.js';

import { ESTIMATE_STATUSES } from './estimate.schema.js';

/**
 * Free-estimate requests: the Get-a-Estimate page, the Home "Get Your Free Estimate Today" form and the estimate box
 * in every service hero. Field set = the real forms (first/last name, email, phone, address, "What type of
 * location?" Business/Residence, "How can we contact you?" Email/Phone, "What type of project?", comments, SMS consent).
 * `status` is the sales workflow: new -> contacted -> quoted -> won / lost (spam = honeypot hits).
 */
const estimateSchema = new Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, trim: true, default: '' },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, trim: true, default: '' },
    locationType: { type: String, trim: true, default: '' },
    contactMethod: { type: String, trim: true, default: '' },
    serviceType: { type: String, trim: true, default: '', index: true },
    budget: { type: String, trim: true, default: '' },
    message: { type: String, trim: true, default: '' },
    smsConsent: { type: Boolean, default: false },
    /** Which form sent it (`get-a-estimate`, `home-estimate`, `service-estimate`) and its display name. */
    formKey: { type: String, trim: true, default: 'get-a-estimate' },
    formName: { type: String, trim: true, default: '' },
    /** Optional photo / plan the visitor attached (see core/attachments.ts). */
    attachment: attachmentField,
    quoteAmount: { type: Number, min: 0 },
    followUpAt: { type: Date },
    ...triageFieldsFor(ESTIMATE_STATUSES),
  },
  { timestamps: true, versionKey: false },
);
estimateSchema.index({ createdAt: -1 });

export type EstimateRecord = InferSchemaType<typeof estimateSchema>;
export const Estimate = model('Estimate', estimateSchema);
