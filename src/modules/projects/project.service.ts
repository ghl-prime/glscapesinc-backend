import type { FilterQuery } from 'mongoose';

import { AppError } from '@/core/http/app-error.js';
import { containsRegex, pageMeta } from '@/core/utils/text.js';
import { revalidateFrontend } from '@/services/revalidate.js';

import { Project, type ProjectRecord } from './project.model.js';
import type { ProjectInput } from './project.schema.js';

const LIST_FIELDS = 'slug path title breadcrumb summary coverImage categories order';

const revalidate = (paths: string[]) => {
  revalidateFrontend({ paths: ['/projects/', ...paths], tags: ['projects'] });
};

const withPath = <T extends { slug?: string; path?: string }>(input: T) =>
  input.slug && !input.path ? { ...input, path: `/${input.slug}/` } : input;

const buildFilter = (query: { search?: string; category?: string; published?: boolean }) =>
  ({
    ...(query.published === undefined ? {} : { isPublished: query.published }),
    ...(query.category ? { categories: query.category } : {}),
    ...(query.search
      ? { $or: [{ title: containsRegex(query.search) }, { summary: containsRegex(query.search) }] }
      : {}),
  }) as FilterQuery<ProjectRecord>;

const listPublic = async (query: { page: number; limit: number; category?: string; search?: string }) => {
  const filter = buildFilter({ ...query, published: true });
  const [data, total] = await Promise.all([
    Project.find(filter)
      .select(LIST_FIELDS)
      .sort({ order: 1, title: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Project.countDocuments(filter),
  ]);
  return { data, meta: pageMeta(query.page, query.limit, total) };
};

const getPublicBySlug = async (slug: string) => {
  const doc = await Project.findOne({ slug, isPublished: true }).select('-updatedBy -isPublished').lean();
  if (!doc) throw AppError.notFound('Project');
  return doc;
};

/** Categories of published projects with counts (filter chips). */
const categories = () =>
  Project.aggregate<{ category: string; count: number }>([
    { $match: { isPublished: true } },
    { $unwind: '$categories' },
    { $group: { _id: '$categories', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $project: { _id: 0, category: '$_id', count: 1 } },
  ]);

const listAdmin = async (query: {
  page: number;
  limit: number;
  search?: string;
  category?: string;
  published?: boolean;
}) => {
  const filter = buildFilter(query);
  const [data, total] = await Promise.all([
    Project.find(filter)
      .select(`${LIST_FIELDS} isPublished updatedAt`)
      .sort({ order: 1, title: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Project.countDocuments(filter),
  ]);
  return { data, meta: pageMeta(query.page, query.limit, total) };
};

const getById = async (id: string) => {
  const doc = await Project.findById(id).lean();
  if (!doc) throw AppError.notFound('Project');
  return doc;
};

const create = async (input: ProjectInput, userId: string) => {
  if (await Project.exists({ slug: input.slug })) {
    throw AppError.conflict(`Project "${input.slug}" already exists`);
  }
  const last = await Project.findOne().sort({ order: -1 }).select('order').lean();
  const doc = await Project.create({
    ...withPath(input),
    order: input.order ?? (last?.order ?? 0) + 1,
    updatedBy: userId,
  });
  revalidate([doc.path]);
  return doc.toObject();
};

const update = async (id: string, input: Partial<ProjectInput>, userId: string) => {
  const doc = await Project.findById(id);
  if (!doc) throw AppError.notFound('Project');
  if (input.slug && input.slug !== doc.slug && (await Project.exists({ slug: input.slug }))) {
    throw AppError.conflict(`Project "${input.slug}" already exists`);
  }
  const previous = doc.path;
  doc.set({ ...(input.slug && !input.path ? withPath(input) : input), updatedBy: userId });
  await doc.save();
  revalidate([previous, doc.path]);
  return doc.toObject();
};

const reorder = async (ids: string[]) => {
  await Project.bulkWrite(
    ids.map((id, index) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: index + 1 } } } })),
  );
  revalidate([]);
  return { reordered: ids.length };
};

const remove = async (id: string) => {
  const doc = await Project.findByIdAndDelete(id);
  if (!doc) throw AppError.notFound('Project');
  revalidate([doc.path]);
};

export const projectService = {
  listPublic,
  getPublicBySlug,
  categories,
  listAdmin,
  getById,
  create,
  update,
  reorder,
  remove,
};
