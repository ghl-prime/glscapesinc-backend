import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { env } from '@/config/env.js';

/**
 * Pluggable file storage: local disk (`local`) and the GoHighLevel media library (`ghl`). Media uploads use the driver
 * picked in Dashboard -> Media settings (see media-settings.ts); form attachments always stay local (`storage`).
 * Records keep the driver name and its key, so files stored by different drivers coexist and are deleted by the driver
 * that stored them (`driverFor`).
 */
export interface StoredObject {
  /** Driver-specific id used to delete the object later. */
  key: string;
  /** Host-relative (`/uploads/...`) for local files, absolute for CDN-backed drivers. */
  url: string;
}

export type StorageDriverName = 'local' | 'ghl' | 'site';

export interface StorageDriver {
  readonly name: StorageDriverName;
  /**
   * `dir` (optional) is a sub-directory such as `forms` (lowercase letters, digits, `-`, `_`, nested with `/`). Without
   * it the file is written flat, as media uploads are.
   */
  put(input: { buffer: Buffer; filename: string; mimetype: string; dir?: string }): Promise<StoredObject>;
  /** `key` as returned by put(): `name.ext` or `dir/name.ext`. */
  remove(key: string): Promise<void>;
}

export const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);

const SAFE_DIR = /^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/;
const SAFE_SEGMENT = /^[\w-][\w.-]{0,199}$/;

/** Validated `[dir/]name` key with POSIX separators; throws on anything that could leave UPLOAD_DIR. */
const safeKey = (filename: string, dir?: string): string => {
  if (dir !== undefined && dir !== '' && !SAFE_DIR.test(dir))
    throw new Error(`Invalid storage directory "${dir}"`);
  const name = path.basename(filename);
  if (!SAFE_SEGMENT.test(name) || name.includes('..'))
    throw new Error(`Invalid storage filename "${filename}"`);
  return dir ? `${dir}/${name}` : name;
};

/** Absolute path for a stored key, guaranteed to stay inside UPLOAD_DIR. */
const resolveKey = (key: string): string => {
  const parts = key.split(/[\\/]+/).filter(Boolean);
  if (!parts.length || parts.some((part) => !SAFE_SEGMENT.test(part) || part.includes('..'))) {
    throw new Error(`Invalid storage key "${key}"`);
  }
  const target = path.resolve(uploadRoot, ...parts);
  if (!target.startsWith(uploadRoot + path.sep)) throw new Error(`Invalid storage key "${key}"`);
  return target;
};

/**
 * Unguessable generated name: `<timestamp>-<random hex>.<ext>`. The extension is reduced to lowercase letters/digits
 * (max 8), so nothing from the visitor's original filename reaches the disk.
 */
export const generatedFilename = (extension: string): string => {
  const ext = extension
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);
  return `${Date.now()}-${randomBytes(12).toString('hex')}${ext ? `.${ext}` : ''}`;
};

/**
 * Media files are written flat into UPLOAD_DIR with generated names (folders are metadata only, as in the source);
 * form attachments go to a sub-directory (`dir: 'forms'` → UPLOAD_DIR/forms/<name>, URL /uploads/forms/<name>).
 */
const localDriver = (): StorageDriver => ({
  name: 'local',
  async put({ buffer, filename, dir }) {
    const key = safeKey(filename, dir);
    const target = resolveKey(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, buffer, { flag: 'wx' });
    return { key, url: `/uploads/${key}` };
  },
  async remove(key) {
    await rm(resolveKey(key), { force: true });
  },
});

const GHL_API = 'https://services.leadconnectorhq.com';
const GHL_VERSION = '2021-07-28';

/** True when GHL_PRT and GHL_LOCATION_ID are set, i.e. the `ghl` driver can be selected. */
export const ghlConfigured = (): boolean => Boolean(env.GHL_PRT && env.GHL_LOCATION_ID);

const ghlRequest = async <T>(method: string, url: string, body?: FormData): Promise<T> => {
  const response = await fetch(`${GHL_API}${url}`, {
    method,
    headers: { Authorization: `Bearer ${env.GHL_PRT}`, Version: GHL_VERSION, Accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(
      `GoHighLevel ${method} ${url.split('?')[0]} failed: ${response.status} ${text.slice(0, 200)}`,
    );
  return (text ? JSON.parse(text) : {}) as T;
};

/**
 * GoHighLevel media library (POST /medias/upload-file). The key is the GHL file id, the URL the public
 * files.leadconnectorhq.com link. `dir` is ignored: GHL folders are ids, set with GHL_MEDIA_FOLDER_ID.
 */
const ghlDriver = (): StorageDriver => ({
  name: 'ghl',
  async put({ buffer, filename, mimetype }) {
    if (!ghlConfigured()) throw new Error('GoHighLevel storage is not configured (GHL_PRT, GHL_LOCATION_ID)');
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mimetype }), path.basename(filename));
    form.append('name', path.basename(filename));
    form.append('hosted', 'false');
    if (env.GHL_MEDIA_FOLDER_ID) form.append('parentId', env.GHL_MEDIA_FOLDER_ID);
    const result = await ghlRequest<{ fileId?: string; url?: string }>('POST', '/medias/upload-file', form);
    if (!result.fileId || !result.url) throw new Error('GoHighLevel upload returned no file id/url');
    return { key: result.fileId, url: result.url };
  },
  async remove(key) {
    if (!/^[a-f0-9]{24}$/i.test(key)) throw new Error(`Invalid GoHighLevel file id "${key}"`);
    const query = new URLSearchParams({ altType: 'location', altId: env.GHL_LOCATION_ID ?? '' });
    await ghlRequest('DELETE', `/medias/${key}?${query.toString()}`);
  },
});

/**
 * Files that already live in the website's own `public/` folder or on a CDN (imported into the library as records).
 * The library only references them: removing a record never deletes the file itself.
 */
/** Website `public/` folder, or null when it is not on this machine. */
const sitePublicRoot = (): string | null => {
  const dir = path.resolve(env.SITE_PUBLIC_DIR ?? path.join(process.cwd(), '..', 'glscapesinc-frontend', 'public'));
  return existsSync(dir) ? dir : null;
};

/** True when new uploads can be written into the frontend's public folder. */
export const siteWritable = (): boolean => sitePublicRoot() !== null;

/** Folder inside `public/` for new uploads, from UPLOADS_URL_PREFIX (default `images/uploads`). */
const SITE_UPLOAD_DIR = env.UPLOADS_URL_PREFIX.replace(/^\//, '');

/**
 * The website's own `public/` folder. New uploads are written to `public/<UPLOADS_URL_PREFIX>/<name>` and served by
 * the frontend as `<UPLOADS_URL_PREFIX>/<name>`. Imported site photos are only referenced: removing a record deletes
 * a file only when it lives in the uploads folder.
 */
const siteDriver = (): StorageDriver => ({
  name: 'site',
  async put({ buffer, filename }) {
    const root = sitePublicRoot();
    if (!root) throw new Error('The frontend public folder was not found (set SITE_PUBLIC_DIR or FRONTEND_PUBLIC_DIR)');
    const key = safeKey(filename);
    const dir = path.resolve(root, ...SITE_UPLOAD_DIR.split('/'));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, key), buffer, { flag: 'wx' });
    return { key: `${SITE_UPLOAD_DIR}/${key}`, url: `/${SITE_UPLOAD_DIR}/${key}` };
  },
  async remove(key) {
    const root = sitePublicRoot();
    if (!root || !key.startsWith(`${SITE_UPLOAD_DIR}/`)) return;
    const name = key.slice(SITE_UPLOAD_DIR.length + 1);
    if (!SAFE_SEGMENT.test(name) || name.includes('..')) return;
    await rm(path.resolve(root, ...SITE_UPLOAD_DIR.split('/'), name), { force: true });
  },
});

const drivers: Record<StorageDriverName, StorageDriver> = {
  local: localDriver(),
  ghl: ghlDriver(),
  site: siteDriver(),
};

/** Driver by name; unknown/legacy names fall back to local. */
export const driverFor = (name?: string | null): StorageDriver =>
  drivers[(name ?? 'local') as StorageDriverName] ?? drivers.local;

/** Default (local) storage: form attachments and anything not routed through Media settings. */
export const storage = driverFor(env.STORAGE_DRIVER);

/**
 * Stored URLs are host-relative so one record works locally and in production; this prefixes PUBLIC_API_URL for
 * `/uploads/...` paths. Absolute URLs and the frontend's own `/images/...` paths are returned unchanged.
 */
export const publicUrl = (stored: string): string => {
  if (!stored || /^https?:\/\//i.test(stored) || !stored.startsWith('/uploads/')) return stored;
  return `${env.PUBLIC_API_URL ?? ''}${stored}`;
};

/** Inverse of `publicUrl`: drops the `PUBLIC_API_URL` prefix again so records keep host-relative `/uploads/...`. */
export const storedUrl = (url: string): string => {
  const prefix = env.PUBLIC_API_URL ?? '';
  return prefix && url.startsWith(`${prefix}/uploads/`) ? url.slice(prefix.length) : url;
};
