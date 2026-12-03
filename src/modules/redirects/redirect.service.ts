import { AppError } from '@/core/http/app-error.js';
import { containsRegex, pageMeta } from '@/core/utils/text.js';
import { revalidateFrontend } from '@/services/revalidate.js';

import { Redirect } from './redirect.model.js';
import type { RedirectInput } from './redirect.schema.js';

const PUBLIC_FIELDS = '-_id from to status';

const revalidate = () => {
  revalidateFrontend({ tags: ['redirects'] });
};

/** Every active rule, for the frontend's next.config / proxy to load once and cache. */
const listPublic = () => Redirect.find({ isActive: true }).select(PUBLIC_FIELDS).sort({ from: 1 }).lean();

const resolve = async (path: string) => {
  const rule = await Redirect.findOne({ from: path, isActive: true }).select(PUBLIC_FIELDS).lean();
  if (!rule) throw AppError.notFound('Redirect');
  return rule;
};

const listAdmin = async (query: { page: number; limit: number; search?: string }) => {
  const filter = query.search
    ? { $or: [{ from: containsRegex(query.search) }, { to: containsRegex(query.search) }] }
    : {};
  const [data, total] = await Promise.all([
    Redirect.find(filter)
      .sort({ from: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Redirect.countDocuments(filter),
  ]);
  return { data, meta: pageMeta(query.page, query.limit, total) };
};

const create = async (input: RedirectInput, userId: string) => {
  if (await Redirect.exists({ from: input.from })) throw AppError.conflict(`A rule for ${input.from} exists`);
  const rule = await Redirect.create({
    ...input,
    ...((input.status ?? 301) >= 400 ? { to: null } : {}),
    updatedBy: userId,
  });
  revalidate();
  return rule.toObject();
};

const update = async (id: string, input: Partial<RedirectInput>, userId: string) => {
  const rule = await Redirect.findById(id);
  if (!rule) throw AppError.notFound('Redirect');
  rule.set({ ...input, updatedBy: userId });
  if (rule.status < 400 && !rule.to) throw AppError.badRequest('A redirect needs a destination');
  if (rule.status >= 400) rule.to = null;
  if (rule.to === rule.from) throw AppError.badRequest('A redirect cannot point to itself');
  await rule.save();
  revalidate();
  return rule.toObject();
};

const remove = async (id: string) => {
  const rule = await Redirect.findByIdAndDelete(id);
  if (!rule) throw AppError.notFound('Redirect');
  revalidate();
};

export const redirectService = { listPublic, resolve, listAdmin, create, update, remove };
