import { type InferSchemaType, Schema, model } from 'mongoose';

import { imageAssetSchema } from '@/core/db/shared-schemas.js';

const phoneSchema = new Schema({ display: String, href: String }, { _id: false });
const linkSchema = new Schema({ label: String, href: String, icon: String }, { _id: false });

/**
 * Site-wide settings (`content/pages/site.json` -> `siteConfig` and `footerContent`): company name, phone, e-mail,
 * address, social profiles, footer copy and links. One document with key `site`.
 */
const siteSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'site' },
    name: { type: String, required: true, trim: true },
    legalName: String,
    tagline: String,
    title: String,
    description: String,
    url: String,
    locale: String,
    phone: { type: phoneSchema },
    phones: { type: [phoneSchema], default: [] },
    email: String,
    address: String,
    /** Contractor licence line, e.g. "LIC #980793". */
    licenseNumber: String,
    serviceAreas: { type: [String], default: [] },
    /** `[{ label: 'Facebook', href, icon: 'facebook' }]`, in footer order. */
    socials: { type: [linkSchema], default: [] },
    financing: { type: new Schema({ label: String, href: String }, { _id: false }) },
    googleReviews: {
      type: new Schema(
        { rating: Number, count: Number, url: String, name: String, avatar: { type: imageAssetSchema } },
        { _id: false },
      ),
    },
    businessHours: { type: [String], default: [] },
    defaultOgImage: { type: imageAssetSchema },
    themeColor: String,
    /** Footer block: { cta, about, usefulLinks, whatWeDo, legal, copyright, copyrightHref }. */
    footer: { type: Schema.Types.Mixed, default: {} },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

export type SiteSettingsRecord = InferSchemaType<typeof siteSettingsSchema>;
export const SiteSettings = model('SiteSettings', siteSettingsSchema);
