import type { FilterQuery } from 'mongoose';

import { AppError } from '@/core/http/app-error.js';
import { containsRegex, pageMeta } from '@/core/utils/text.js';
import { revalidateFrontend } from '@/services/revalidate.js';

import { Service, type ServiceRecord } from './service.model.js';
import type { ServiceInput } from './service.schema.js';

const revalidate = (paths: string[]) => {
  revalidateFrontend({ paths: ['/', '/services/', ...paths], tags: ['services'] });
};

const withPath = <T extends { slug?: string; path?: string }>(input: T) =>
  input.slug && !input.path ? { ...input, path: `/${input.slug}/` } : input;

const listPublic = () =>
  Service.find({ isPublished: true })
    .select('slug path title summary icon order hero.title hero.intro')
    .sort({ order: 1, title: 1 })
    .lean();

const getPublicBySlug = async (slug: string) => {
  const doc = await Service.findOne({ slug, isPublished: true }).select('-updatedBy -isPublished').lean();
  if (!doc) throw AppError.notFound('Service');
  return doc;
};

const listAdmin = async (query: { page: number; limit: number; search?: string; published?: boolean }) => {
  const filter: FilterQuery<ServiceRecord> = {
    ...(query.published === undefined ? {} : { isPublished: query.published }),
    ...(query.search ? { $or: [{ title: containsRegex(query.search) }, { slug: containsRegex(query.search) }] } : {}),
  };
  const [data, total] = await Promise.all([
    Service.find(filter)
      .select('slug path title summary order isPublished updatedAt hero.image')
      .sort({ order: 1, title: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Service.countDocuments(filter),
  ]);
  return { data, meta: pageMeta(query.page, query.limit, total) };
};

const getById = async (id: string) => {
  const doc = await Service.findById(id).lean();
  if (!doc) throw AppError.notFound('Service');
  return doc;
};

const create = async (input: ServiceInput, userId: string) => {
  if (await Service.exists({ slug: input.slug })) throw AppError.conflict(`Service "${input.slug}" already exists`);
  const last = await Service.findOne().sort({ order: -1 }).select('order').lean();
  const doc = await Service.create({
    ...withPath(input),
    order: input.order ?? (last?.order ?? 0) + 1,
    updatedBy: userId,
  });
  revalidate([doc.path]);
  return doc.toObject();
};

const update = async (id: string, input: Partial<ServiceInput>, userId: string) => {
  const doc = await Service.findById(id);
  if (!doc) throw AppError.notFound('Service');
  if (input.slug && input.slug !== doc.slug && (await Service.exists({ slug: input.slug }))) {
    throw AppError.conflict(`Service "${input.slug}" already exists`);
  }
  const previous = doc.path;
  doc.set({ ...(input.slug && !input.path ? withPath(input) : input), updatedBy: userId });
  await doc.save();
  revalidate([previous, doc.path]);
  return doc.toObject();
};

const reorder = async (ids: string[]) => {
  await Service.bulkWrite(
    ids.map((id, index) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: index + 1 } } } })),
  );
  revalidate([]);
  return { reordered: ids.length };
};

const remove = async (id: string) => {
  const doc = await Service.findByIdAndDelete(id);
  if (!doc) throw AppError.notFound('Service');
  revalidate([doc.path]);
};

export const serviceService = { listPublic, getPublicBySlug, listAdmin, getById, create, update, reorder, remove };
