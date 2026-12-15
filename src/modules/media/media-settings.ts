import { type InferSchemaType, Schema, model } from 'mongoose';
import { z } from 'zod';

import { AppError } from '@/core/http/app-error.js';
import { type StorageDriver, driverFor, ghlConfigured, siteWritable } from '@/services/storage/storage.js';

/**
 * Media settings (Dashboard -> Media settings): where new media-library uploads (images, PDFs, Word files) are stored —
 * `local` (UPLOAD_DIR on this server) or `ghl` (GoHighLevel media library). One document with key `media`. Existing
 * files keep the driver they were stored with.
 */
export const STORAGE_PROVIDERS = ['local', 'ghl'] as const;
export type StorageProvider = (typeof STORAGE_PROVIDERS)[number];

const mediaSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'media' },
    storageProvider: { type: String, enum: STORAGE_PROVIDERS, default: 'local' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, collection: 'mediasettings' },
);

export type MediaSettingsRecord = InferSchemaType<typeof mediaSettingsSchema>;
const MediaSettings = model('MediaSettings', mediaSettingsSchema);

export const mediaSettingsBody = z.object({ storageProvider: z.enum(STORAGE_PROVIDERS) }).strict();

const KEY = 'media';
let cached: { provider: StorageProvider; at: number } | undefined;
const CACHE_MS = 30_000;

const view = (provider: StorageProvider, updatedAt?: Date | null) => ({
  storageProvider: provider,
  updatedAt: updatedAt ?? null,
  providers: [
    { value: 'local', label: 'Local server storage', available: true },
    { value: 'ghl', label: 'GoHighLevel media storage (cloud)', available: ghlConfigured() },
  ],
});

const get = async () => {
  const doc = await MediaSettings.findOne({ key: KEY }).lean();
  const provider = doc?.storageProvider ?? 'local';
  return view(provider, doc?.updatedAt);
};

const update = async (input: z.infer<typeof mediaSettingsBody>, userId: string) => {
  if (input.storageProvider === 'ghl' && !ghlConfigured()) {
    throw AppError.badRequest(
      'GoHighLevel storage is not configured on the server (GHL_PRT, GHL_LOCATION_ID)',
    );
  }
  const doc = await MediaSettings.findOneAndUpdate(
    { key: KEY },
    { $set: { storageProvider: input.storageProvider, updatedBy: userId }, $setOnInsert: { key: KEY } },
    { upsert: true, new: true, runValidators: true },
  ).lean();
  cached = { provider: input.storageProvider, at: Date.now() };
  return view(input.storageProvider, doc?.updatedAt);
};

/** Driver for new media uploads (cached briefly). Falls back to local if GHL is selected but no longer configured. */
const activeDriver = async (): Promise<StorageDriver> => {
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    const doc = await MediaSettings.findOne({ key: KEY }).select('storageProvider').lean();
    cached = { provider: doc?.storageProvider ?? 'local', at: Date.now() };
  }
  if (cached.provider === 'ghl' && ghlConfigured()) return driverFor('ghl');
  // Default: write into the website's public folder when it is on this machine, else the backend /uploads folder.
  return driverFor(siteWritable() ? 'site' : 'local');
};

export const mediaSettingsService = { get, update, activeDriver };
