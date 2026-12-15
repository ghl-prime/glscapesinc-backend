/**
 * Lists the website's own photos and videos in the admin Media Library, organised by folder. Nothing is copied,
 * moved or deleted: each record only references the file (`storageDriver: 'site'`), so removing a record in the
 * dashboard never removes the file from the website.
 *
 *   npm run media:import                   upsert every photo (public/images/**) and video (content/ghl-videos.json)
 *   npm run media:import -- --dry-run      print what would be written
 *   FRONTEND_DIR=/path/to/frontend npm run media:import
 *
 * Folders mirror the website's folders (`blog`, `gallery/decking`, `projects/ben`, ...). Safe to run repeatedly:
 * records are matched on their URL.
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import mongoose from 'mongoose';
import sharp from 'sharp';

import { loadEnvFile } from '@/config/load-env-file.js';
import { ensureSrvResolution } from '@/config/srv-dns.js';
import { Folder, Upload } from '@/modules/media/media.model.js';

loadEnvFile();

const frontend = path.resolve(process.env.FRONTEND_DIR ?? path.join(process.cwd(), '..', 'glscapesinc-frontend'));
const imagesDir = path.join(frontend, 'public', 'images');
const dryRun = process.argv.includes('--dry-run');
const log = (message: string) => process.stdout.write(`${message}\n`);

const MIME: Record<string, string> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

interface Entry {
  filename: string;
  originalName: string;
  url: string;
  mimetype: string;
  size: number;
  width?: number;
  height?: number;
  poster?: string;
  folder: string;
}

const folderName = (value: string) =>
  value
    .toLowerCase()
    .split('/')
    .map((part) => part.replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
    .join('/');

async function* walk(dir: string): AsyncGenerator<string> {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) yield* walk(full);
    else yield full;
  }
}

const readImages = async (): Promise<Entry[]> => {
  const entries: Entry[] = [];
  for await (const file of walk(imagesDir)) {
    const ext = path.extname(file).toLowerCase();
    const mimetype = MIME[ext];
    if (!mimetype) continue;
    const relative = path.relative(imagesDir, file).split(path.sep).join('/');
    const info = await stat(file);
    let dims: { width?: number; height?: number } = {};
    if (ext !== '.svg') {
      try {
        const meta = await sharp(file).metadata();
        dims = { width: meta.width, height: meta.height };
      } catch {
        dims = {};
      }
    }
    entries.push({
      filename: path.basename(file),
      originalName: path.basename(file),
      url: `/images/${relative}`,
      mimetype,
      size: info.size,
      ...dims,
      folder: folderName(path.dirname(relative) === '.' ? '' : path.dirname(relative)),
    });
  }
  return entries;
};

const remoteSize = async (url: string): Promise<number> => {
  try {
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
    return Number(response.headers.get('content-length')) || 0;
  } catch {
    return 0;
  }
};

const readVideos = async (): Promise<Entry[]> => {
  const videos = JSON.parse(await readFile(path.join(frontend, 'content', 'ghl-videos.json'), 'utf8')) as Record<
    string,
    string
  >;
  const posters = JSON.parse(await readFile(path.join(frontend, 'content', 'video-posters.json'), 'utf8')) as Record<
    string,
    string
  >;
  const rows = Object.entries(videos);
  const entries: Entry[] = [];
  for (let i = 0; i < rows.length; i += 12) {
    const batch = rows.slice(i, i + 12);
    const sizes = await Promise.all(batch.map(([, url]) => remoteSize(url)));
    batch.forEach(([local, url], index) => {
      const parts = local.replace(/^\/videos\/?/, '').split('/');
      parts.pop();
      entries.push({
        filename: path.basename(new URL(url).pathname),
        originalName: path.basename(local),
        url,
        mimetype: 'video/mp4',
        size: sizes[index] ?? 0,
        poster: posters[url] ?? '',
        folder: folderName(parts.join('/')),
      });
    });
  }
  return entries;
};

const main = async () => {
  const images = await readImages();
  const videos = await readVideos();
  const all = [...images, ...videos];
  const folders = new Set<string>();
  for (const entry of all) {
    const parts = entry.folder.split('/').filter(Boolean);
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join('/')));
  }
  log(`Found ${images.length} photos, ${videos.length} videos, ${folders.size} folders (${frontend})`);
  if (dryRun) {
    log('Dry run: nothing written.');
    return;
  }
  const uri = process.env.DATABASE_URI;
  if (!uri) throw new Error('DATABASE_URI is required');
  await ensureSrvResolution(uri, process.env.DNS_FALLBACK_SERVERS);
  await mongoose.connect(uri, {
    ...(process.env.DB_NAME ? { dbName: process.env.DB_NAME } : {}),
    serverSelectionTimeoutMS: 15_000,
  });
  try {
    await Folder.bulkWrite(
      [...folders].map((p) => ({
        updateOne: {
          filter: { path: p },
          update: { $setOnInsert: { path: p, name: p.split('/').pop() ?? p, parent: p.split('/').slice(0, -1).join('/') } },
          upsert: true,
        },
      })),
    );
    const result = await Upload.bulkWrite(
      all.map((entry) => ({
        updateOne: {
          filter: { url: entry.url },
          // Re-runs refresh the facts about the file but keep the folder and alt text an admin may have changed.
          update: {
            $set: {
              filename: entry.filename,
              originalName: entry.originalName,
              mimetype: entry.mimetype,
              size: entry.size,
              ...(entry.width ? { width: entry.width, height: entry.height } : {}),
              ...(entry.poster ? { poster: entry.poster } : {}),
              storageDriver: 'site',
              storageKey: '',
            },
            $setOnInsert: { folder: entry.folder, alt: '' },
          },
          upsert: true,
        },
      })),
    );
    log(`Library: ${result.upsertedCount} added, ${result.modifiedCount} refreshed, total ${await Upload.countDocuments()}`);
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error: unknown) => {
  log(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
