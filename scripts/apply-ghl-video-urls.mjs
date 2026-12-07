#!/usr/bin/env node
/**
 * Replaces local `/videos/...` paths with their GoHighLevel URLs (manifest written by upload-videos-to-ghl.mjs) in the
 * frontend asset map, the home hero, the backend seed data and — with --db — the `projects` collection.
 *
 *   node scripts/apply-ghl-video-urls.mjs [--db] [--manifest ../frontend-glscapes/content/ghl-videos.json]
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const manifest = JSON.parse(await readFile(path.resolve(arg('manifest', '../frontend-glscapes/content/ghl-videos.json')), 'utf8'));
// Longest first so `/videos/a-1.mov` is not clobbered by `/videos/a.mov`; match only whole quoted paths.
const keys = Object.keys(manifest).sort((a, b) => b.length - a.length);
const swap = (text) => {
  let count = 0;
  for (const key of keys) {
    for (const quote of ['"', "'"]) {
      const needle = `${quote}${key}${quote}`;
      const parts = text.split(needle);
      if (parts.length > 1) {
        count += parts.length - 1;
        text = parts.join(`${quote}${manifest[key]}${quote}`);
      }
    }
  }
  return { text, count };
};

const FILES = [
  '../frontend-glscapes/content/assets.json',
  '../frontend-glscapes/src/components/pages/home/hero-section.tsx',
  'seed/data/projects.json',
];
for (const file of FILES) {
  const full = path.resolve(file);
  const { text, count } = swap(await readFile(full, 'utf8'));
  if (count) await writeFile(full, text);
  console.log(`${file}: ${count} replaced`);
}

if (process.argv.includes('--db')) {
  const env = Object.fromEntries(
    (await readFile('.env', 'utf8'))
      .split(/\r?\n/)
      .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^(['"])(.*)\1$/, '$2')]),
  );
  // Same fallback as src/config/srv-dns.ts: some local resolvers refuse SRV lookups for Atlas.
  if (env.DATABASE_URI?.startsWith('mongodb+srv://')) {
    const dns = await import('node:dns');
    await dns.promises.resolveSrv(`_mongodb._tcp.${new URL(env.DATABASE_URI).hostname}`).catch(() => dns.setServers(['8.8.8.8', '1.1.1.1']));
  }
  const { default: mongoose } = await import('mongoose');
  await mongoose.connect(env.DATABASE_URI, env.DB_NAME ? { dbName: env.DB_NAME } : {});
  const deep = (value) => {
    if (typeof value === 'string') return manifest[value] ?? value;
    if (Array.isArray(value)) return value.map(deep);
    if (value && typeof value === 'object' && !(value instanceof mongoose.Types.ObjectId) && !(value instanceof Date)) {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deep(v)]));
    }
    return value;
  };
  for (const name of ['projects', 'pages']) {
    const collection = mongoose.connection.db.collection(name);
    let changed = 0;
    for await (const doc of collection.find({})) {
      const next = deep(doc);
      if (JSON.stringify(next) !== JSON.stringify(doc)) {
        await collection.replaceOne({ _id: doc._id }, next);
        changed++;
      }
    }
    console.log(`db.${name}: ${changed} documents updated`);
  }
  await mongoose.disconnect();
}
