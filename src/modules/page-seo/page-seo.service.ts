import type { FilterQuery } from 'mongoose';

import { AppError } from '@/core/http/app-error.js';
import { containsRegex, pageMeta } from '@/core/utils/text.js';
import { Blog } from '@/modules/blog/blog.model.js';
import { Project } from '@/modules/projects/project.model.js';
import { Service } from '@/modules/services/service.model.js';
import { revalidateFrontend } from '@/services/revalidate.js';

import { PageSeo, type PageSeoRecord } from './page-seo.model.js';
import { type PageSeoInput, SEO_TYPES, type SeoType } from './page-seo.schema.js';

const SITE_NAME = 'Glscapes Inc';
const PUBLIC_FIELDS = '-updatedBy -createdAt -isActive';

const revalidate = (path: string) => {
  revalidateFrontend({ paths: [path], tags: [`seo:${path}`] });
};

const derived = (path: string, type: SeoType, title: string, description?: string | null, image?: string) => ({
  path,
  type,
  title: `${title} | ${SITE_NAME}`,
  description: description ?? null,
  keywords: null,
  canonical: null,
  robots: { raw: null, index: true, follow: true, directives: [] as string[] },
  openGraph: {
    type: type === 'post' ? 'article' : 'website',
    title,
    description: description ?? undefined,
    image,
  },
  jsonLd: [] as Record<string, unknown>[],
  derived: true,
});

/**
 * SEO for one route. Without an explicit row, a service, project or blog post gets sensible metadata derived from
 * the document itself, so new content has metadata before an editor visits the SEO screen.
 */
const getByPath = async (path: string) => {
  const row = await PageSeo.findOne({ path, isActive: true }).select(PUBLIC_FIELDS).lean();
  if (row) return row;
  const slug = /^\/([a-z0-9-]+)\/$/.exec(path)?.[1];
  if (slug) {
    const service = await Service.findOne({ slug, isPublished: true }).select('title summary').lean();
    if (service) return derived(path, 'service', service.title, service.summary);
    const project = await Project.findOne({ slug, isPublished: true })
      .select('title summary coverImage')
      .lean();
    if (project) return derived(path, 'project', project.title, project.summary, project.coverImage?.src ?? undefined);
    const post = await Blog.findOne({ slug, status: 'published' })
      .select('title excerpt featuredImage')
      .lean();
    if (post) return derived(path, 'post', post.title, post.excerpt, post.featuredImage?.path ?? undefined);
  }
  throw AppError.notFound('SEO entry');
};

interface SitemapEntry {
  path: string;
  lastModified: Date;
  changeFrequency: string;
  priority: number;
}

/** Everything the frontend's sitemap.ts needs: indexable rows plus any published content lacking a row. */
const sitemap = async (): Promise<SitemapEntry[]> => {
  const [rows, all, services, projects, posts] = await Promise.all([
    PageSeo.find({ isActive: true, 'sitemap.include': { $ne: false }, 'robots.index': { $ne: false } })
      .select('path sitemap updatedAt')
      .lean(),
    PageSeo.find().select('path').lean(),
    Service.find({ isPublished: true }).select('slug path updatedAt').lean(),
    Project.find({ isPublished: true }).select('slug path updatedAt').lean(),
    Blog.find({ status: 'published', publishedAt: { $lte: new Date() } })
      .select('slug path updatedAt')
      .lean(),
  ]);
  const entries = new Map<string, SitemapEntry>();
  for (const row of rows) {
    entries.set(row.path, {
      path: row.path,
      lastModified: row.sitemap?.lastmod ? new Date(row.sitemap.lastmod) : row.updatedAt,
      changeFrequency: row.sitemap?.changefreq ?? 'monthly',
      priority: row.sitemap?.priority ?? (row.path === '/' ? 1 : 0.5),
    });
  }
  const known = new Set(all.map((row) => row.path));
  const add = (docs: { slug: string; path?: string | null; updatedAt: Date }[], priority: number) => {
    for (const doc of docs) {
      const path = doc.path || `/${doc.slug}/`;
      if (known.has(path) || entries.has(path)) continue;
      entries.set(path, { path, lastModified: doc.updatedAt, changeFrequency: 'monthly', priority });
    }
  };
  add(services, 0.8);
  add(projects, 0.6);
  add(posts, 0.5);
  return [...entries.values()].sort((a, b) => b.priority - a.priority || a.path.localeCompare(b.path));
};

const listAdmin = async (query: {
  page: number;
  limit: number;
  search?: string;
  isActive?: boolean;
  type?: SeoType;
  indexable?: boolean;
}) => {
  const filter: FilterQuery<PageSeoRecord> = {
    ...(query.type ? { type: query.type } : {}),
    ...(query.indexable === undefined ? {} : { 'robots.index': query.indexable }),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? { $or: [{ path: containsRegex(query.search) }, { title: containsRegex(query.search) }] }
      : {}),
  };
  const [data, total, grouped] = await Promise.all([
    PageSeo.find(filter)
      .select('-jsonLd -breadcrumbs -icons -extra')
      .sort({ path: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    PageSeo.countDocuments(filter),
    PageSeo.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
  ]);
  const types = Object.fromEntries(
    SEO_TYPES.map((type) => [type, grouped.find((group) => group._id === type)?.count ?? 0]),
  );
  return { data, meta: { ...pageMeta(query.page, query.limit, total), types } };
};

const getById = async (id: string) => {
  const row = await PageSeo.findById(id).lean();
  if (!row) throw AppError.notFound('SEO entry');
  return row;
};

const create = async (input: PageSeoInput, userId: string) => {
  if (await PageSeo.exists({ path: input.path })) {
    throw AppError.conflict(`SEO for ${input.path} already exists`);
  }
  const row = await PageSeo.create({ ...input, updatedBy: userId });
  revalidate(row.path);
  return row.toObject();
};

const update = async (id: string, input: Partial<PageSeoInput>, userId: string) => {
  const row = await PageSeo.findById(id);
  if (!row) throw AppError.notFound('SEO entry');
  const previousPath = row.path;
  row.set({ ...input, updatedBy: userId });
  await row.save();
  revalidate(previousPath);
  if (row.path !== previousPath) revalidate(row.path);
  return row.toObject();
};

const remove = async (id: string) => {
  const row = await PageSeo.findByIdAndDelete(id);
  if (!row) throw AppError.notFound('SEO entry');
  revalidate(row.path);
};

const triggerRevalidate = async (id: string) => {
  const row = await PageSeo.findById(id).select('path').lean();
  if (!row) throw AppError.notFound('SEO entry');
  revalidate(row.path);
  return { path: row.path };
};

export const pageSeoService = {
  getByPath,
  sitemap,
  listAdmin,
  getById,
  create,
  update,
  remove,
  triggerRevalidate,
};
