import { randomUUID } from 'node:crypto';

import { AppError } from '@/core/http/app-error.js';
import { revalidateFrontend } from '@/services/revalidate.js';

import { SiteSettings } from './settings.model.js';
import type { CustomCodeInput, SiteSettingsInput } from './settings.schema.js';

const KEY = 'site';
/** Custom code has its own endpoints: the public one serves only the enabled snippets. */
const PUBLIC_FIELDS = '-_id -key -updatedBy -createdAt -customCode';
const ADMIN_FIELDS = '-customCode';

const revalidate = () => {
  revalidateFrontend({ paths: ['/'], tags: ['settings', 'layout'] });
};

const get = async (forAdmin = false) => {
  const settings = await SiteSettings.findOne({ key: KEY })
    .select(forAdmin ? ADMIN_FIELDS : PUBLIC_FIELDS)
    .lean({ flattenMaps: true });
  if (!settings) throw AppError.notFound('Site settings');
  return settings;
};

/** Full replace (PUT). The custom code snippets are kept: they are saved through their own endpoint. */
const replace = async (input: SiteSettingsInput, userId: string) => {
  const existing = await SiteSettings.findOne({ key: KEY }).select('customCode').lean();
  const settings = await SiteSettings.findOneAndReplace(
    { key: KEY },
    { ...input, customCode: existing?.customCode ?? [], key: KEY, updatedBy: userId },
    { upsert: true, new: true, runValidators: true },
  )
    .select(ADMIN_FIELDS)
    .lean({ flattenMaps: true });
  revalidate();
  return settings;
};

/** Partial update (PATCH). */
const patch = async (input: Partial<SiteSettingsInput>, userId: string) => {
  const settings = await SiteSettings.findOneAndUpdate(
    { key: KEY },
    { $set: { ...input, updatedBy: userId } },
    { new: true, runValidators: true },
  )
    .select(ADMIN_FIELDS)
    .lean({ flattenMaps: true });
  if (!settings) throw AppError.notFound('Site settings');
  revalidate();
  return settings;
};

/* ------------------------------------------------------------ custom code */

export interface CustomCodeSnippet {
  id: string;
  name: string;
  placement: 'head' | 'body-start' | 'body-end';
  code: string;
  enabled: boolean;
}

const customCodeOf = (doc: { customCode?: unknown } | null): CustomCodeSnippet[] =>
  Array.isArray(doc?.customCode) ? (doc.customCode as CustomCodeSnippet[]) : [];

/** Every snippet, enabled or not (dashboard). */
const getCustomCode = async (): Promise<CustomCodeSnippet[]> =>
  customCodeOf(await SiteSettings.findOne({ key: KEY }).select('customCode').lean());

/** What the website renders: enabled snippets only, placement and code only. No settings yet means no snippets. */
const getPublicCustomCode = async (): Promise<Pick<CustomCodeSnippet, 'placement' | 'code'>[]> =>
  (await getCustomCode()).filter((item) => item.enabled).map(({ placement, code }) => ({ placement, code }));

/** Replaces the whole list (the dashboard saves it in one go) and refreshes every public page. */
const saveCustomCode = async (snippets: CustomCodeInput[], userId: string): Promise<CustomCodeSnippet[]> => {
  const customCode = snippets.map((item) => ({ ...item, id: item.id ?? randomUUID() }));
  const settings = await SiteSettings.findOneAndUpdate(
    { key: KEY },
    { $set: { customCode, updatedBy: userId } },
    { new: true, runValidators: true },
  )
    .select('customCode')
    .lean();
  if (!settings) throw AppError.notFound('Site settings');
  revalidateFrontend({ paths: ['/'], tags: ['custom-code'] });
  return customCodeOf(settings);
};

export const settingsService = { get, replace, patch, getCustomCode, getPublicCustomCode, saveCustomCode };
