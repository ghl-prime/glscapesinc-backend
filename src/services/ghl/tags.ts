import { logger } from '@/core/logger.js';

import { ghl, locationId } from './client.js';

/**
 * The location's existing tags (GET /locations/:id/tags), cached 10 minutes. The website only ever applies tags from
 * this list, so a lead can never create a new tag in the CRM.
 */
const CACHE_MS = 10 * 60_000;
let cached: { at: number; tags: Promise<Map<string, string> | null> } | null = null;

const key = (tag: string) => tag.trim().toLowerCase();

const load = async (): Promise<Map<string, string> | null> => {
  try {
    const { tags = [] } = await ghl<{ tags?: { name: string }[] }>('GET', `/locations/${locationId()}/tags`);
    return new Map(tags.map((tag) => [key(tag.name), tag.name]));
  } catch (error) {
    logger.warn({ err: error }, 'Could not read the GoHighLevel tags; no tags will be added');
    return null;
  }
};

/** Existing CRM tags by lower-case name, or null when they cannot be read. */
const existingTags = async () => {
  if (!cached || Date.now() - cached.at > CACHE_MS) cached = { at: Date.now(), tags: load() };
  const tags = await cached.tags;
  if (!tags) cached = null; // retry on the next lead
  return tags;
};

export const resetTagCache = () => {
  cached = null;
};

/**
 * Splits wanted tags into those the CRM already has (returned with the CRM's own spelling) and the rest, which are
 * dropped. When the CRM's tags cannot be read, every tag is dropped rather than risk creating one.
 */
export const onlyExistingTags = async (wanted: string[]): Promise<{ tags: string[]; dropped: string[] }> => {
  if (!wanted.length) return { tags: [], dropped: [] };
  const existing = await existingTags();
  if (!existing) return { tags: [], dropped: wanted };
  const tags: string[] = [];
  const dropped: string[] = [];
  for (const tag of wanted) {
    const match = existing.get(key(tag));
    if (match) tags.push(match);
    else dropped.push(tag);
  }
  return { tags, dropped };
};
