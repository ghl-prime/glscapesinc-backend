#!/usr/bin/env node
/**
 * One-off: uploads every file under the frontend's public/videos to the GoHighLevel media library and writes a
 * manifest of `/videos/...` -> GHL URL. Re-running skips files already in the manifest, so an interrupted run resumes.
 *
 *   node scripts/upload-videos-to-ghl.mjs [--dir ../frontend-glscapes/public/videos]
 *                                         [--manifest ../frontend-glscapes/content/ghl-videos.json]
 *
 * Needs GHL_PRT (private integration token) and GHL_LOCATION_ID in .env. GHL_VIDEO_FOLDER_ID is optional; without it
 * the files go into (or create) the media folder "GLScapes Website Videos".
 */
import { openAsBlob } from 'node:fs';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const API = 'https://services.leadconnectorhq.com';
const FOLDER_NAME = 'GLScapes Website Videos';
const CONCURRENCY = 3;
const MIME = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.m4v': 'video/x-m4v' };

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};

const loadEnv = async () => {
  const text = await readFile(path.resolve('.env'), 'utf8').catch(() => '');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
};

await loadEnv();
const { GHL_PRT: token, GHL_LOCATION_ID: locationId } = process.env;
if (!token || !locationId) {
  console.error('GHL_PRT and GHL_LOCATION_ID must be set in .env');
  process.exit(1);
}
const headers = { Authorization: `Bearer ${token}`, Version: '2021-07-28', Accept: 'application/json' };

const videoDir = path.resolve(arg('dir', '../frontend-glscapes/public/videos'));
const manifestPath = path.resolve(arg('manifest', '../frontend-glscapes/content/ghl-videos.json'));

const ghl = async (method, url, body, extraHeaders = {}) => {
  const res = await fetch(`${API}${url}`, { method, headers: { ...headers, ...extraHeaders }, body });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
};

const findOrCreateFolder = async () => {
  if (process.env.GHL_VIDEO_FOLDER_ID) return process.env.GHL_VIDEO_FOLDER_ID;
  const q = new URLSearchParams({ altId: locationId, altType: 'location', type: 'folder', query: FOLDER_NAME });
  const { files = [] } = await ghl('GET', `/medias/files?${q}&sortBy=createdAt&sortOrder=asc`);
  const existing = files.find((f) => f.type === 'folder' && f.name === FOLDER_NAME && !f.deleted);
  if (existing) return existing._id;
  const created = await ghl(
    'POST',
    '/medias/folder',
    JSON.stringify({ altId: locationId, altType: 'location', name: FOLDER_NAME }),
    { 'Content-Type': 'application/json' },
  );
  return created._id;
};

const walk = async (dir) => {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (MIME[path.extname(entry.name).toLowerCase()]) out.push(full);
  }
  return out;
};

const manifest = JSON.parse(await readFile(manifestPath, 'utf8').catch(() => '{}'));
let writing = Promise.resolve();
const saveManifest = () => {
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  writing = writing.then(() => writeFile(manifestPath, `${JSON.stringify(sorted, null, 2)}\n`));
  return writing;
};

const folderId = await findOrCreateFolder();
const files = await walk(videoDir);
const publicPath = (file) => `/videos/${path.relative(videoDir, file).split(path.sep).join('/')}`;
const todo = files.filter((file) => !manifest[publicPath(file)]);
console.log(`${files.length} videos, ${files.length - todo.length} already uploaded, ${todo.length} to go`);

const upload = async (file) => {
  const key = publicPath(file);
  const name = key.slice('/videos/'.length).replaceAll('/', '__');
  for (let attempt = 1; ; attempt++) {
    try {
      const form = new FormData();
      const type = MIME[path.extname(file).toLowerCase()];
      form.append('file', await openAsBlob(file, { type }), path.basename(file));
      form.append('name', name);
      form.append('parentId', folderId);
      form.append('hosted', 'false');
      const result = await ghl('POST', '/medias/upload-file', form);
      if (!result.url) throw new Error(`no url in response: ${JSON.stringify(result).slice(0, 200)}`);
      manifest[key] = result.url;
      await saveManifest();
      return;
    } catch (error) {
      if (attempt >= 4) throw error;
      console.warn(`retry ${attempt} ${key}: ${error.message}`);
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
};

let done = 0;
const failed = [];
const queue = [...todo];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const mb = ((await stat(file)).size / 1048576).toFixed(1);
      try {
        await upload(file);
        console.log(`[${++done}/${todo.length}] ${publicPath(file)} (${mb} MB)`);
      } catch (error) {
        failed.push(publicPath(file));
        console.error(`FAILED ${publicPath(file)}: ${error.message}`);
      }
    }
  }),
);
await writing;
console.log(`Done. ${Object.keys(manifest).length}/${files.length} in manifest: ${manifestPath}`);
if (failed.length) {
  console.error(`${failed.length} failed - re-run to retry:\n${failed.join('\n')}`);
  process.exit(1);
}
