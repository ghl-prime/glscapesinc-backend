import type { FilterQuery } from 'mongoose';

import { AppError } from '@/core/http/app-error.js';
import { containsRegex, pageMeta, slugify } from '@/core/utils/text.js';
import { revalidateFrontend } from '@/services/revalidate.js';

import { prepareBlogPost } from './blog.content.js';
import { Blog, BlogAuthor, type BlogRecord } from './blog.model.js';
import type { AuthorInput, BlogInput } from './blog.schema.js';

/** Listing fields (no body, no css). */
const LIST_FIELDS =
  'slug path title excerpt publishedAt modifiedAt author categories featuredImage readingTime updatedAt';
const ADMIN_LIST_FIELDS = `${LIST_FIELDS} status createdAt`;
const PUBLIC_EXCLUDE = '-createdBy -updatedBy -status';

/** Posts live at the site root (`/<slug>/`), so these names must not be used as post slugs. */
const RESERVED_SLUGS = new Set([
  'blogs',
  'blog',
  'author',
  'authors',
  'category',
  'categories',
  'page',
  'services',
  'projects',
  'contact-us',
  'about-us',
  'career',
  'book-now',
  'get-a-estimate',
  'photo-gallery',
  'privacy-policy',
  'terms-and-conditions',
  'sms-policy',
  'frequently-asked-questions',
]);

const assertUsableSlug = (slug: string) => {
  if (!slug) throw AppError.badRequest('The post needs a slug');
  if (/^\d+$/.test(slug)) throw AppError.badRequest('A slug cannot be only numbers');
  if (RESERVED_SLUGS.has(slug)) throw AppError.badRequest(`"${slug}" is reserved; choose another slug`);
};

const uniqueSlug = async (base: string, exceptId?: string): Promise<string> => {
  let root = slugify(base) || 'post';
  if (/^\d+$/.test(root) || RESERVED_SLUGS.has(root)) root = `post-${root}`;
  for (let n = 1; n < 500; n += 1) {
    const candidate = n === 1 ? root : `${root}-${n}`;
    const taken = await Blog.exists({ slug: candidate, ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
    if (!taken) return candidate;
  }
  return `${root}-${Date.now()}`;
};

const revalidate = (slugs: string[]) => {
  revalidateFrontend({
    paths: ['/', '/blogs/', ...slugs.map((s) => `/${s}/`)],
    tags: ['blog'],
  });
};

const publishedFilter = (): FilterQuery<BlogRecord> => ({
  status: 'published',
  publishedAt: { $lte: new Date() },
});

/** Fills `author.name` from the authors collection when only the slug was sent. */
const resolveAuthor = async (author?: { slug: string; name?: string }) => {
  if (!author) return undefined;
  const row = await BlogAuthor.findOne({ slug: author.slug }).select('name').lean();
  if (!row && !author.name) throw AppError.badRequest(`Unknown author "${author.slug}"`);
  return { slug: author.slug, name: author.name ?? row?.name };
};

// ------------------------------------------------------------------------------------------- public

const listPublic = async (query: {
  page: number;
  limit: number;
  search?: string;
  category?: string;
  author?: string;
}) => {
  const filter: FilterQuery<BlogRecord> = {
    ...publishedFilter(),
    ...(query.category ? { categories: query.category } : {}),
    ...(query.author ? { 'author.slug': query.author } : {}),
    ...(query.search
      ? { $or: [{ title: containsRegex(query.search) }, { excerpt: containsRegex(query.search) }] }
      : {}),
  };
  const [data, total] = await Promise.all([
    Blog.find(filter)
      .select(LIST_FIELDS)
      .sort({ publishedAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Blog.countDocuments(filter),
  ]);
  return { data, meta: pageMeta(query.page, query.limit, total) };
};

const getPublicBySlug = async (slug: string) => {
  const post = await Blog.findOne({ slug, ...publishedFilter() })
    .select(PUBLIC_EXCLUDE)
    .lean();
  if (!post) throw AppError.notFound('Post');
  return post;
};

/** Categories of published posts with counts. */
const categories = () =>
  Blog.aggregate<{ name: string; slug: string; count: number }>([
    { $match: publishedFilter() },
    { $unwind: '$categories' },
    { $group: { _id: '$categories', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $project: { _id: 0, name: '$_id', count: 1 } },
  ]).then((rows) => rows.map((row) => ({ ...row, slug: slugify(row.name) })));

const postCounts = async () => {
  const rows = await Blog.aggregate<{ _id: string; count: number }>([
    { $match: publishedFilter() },
    { $group: { _id: '$author.slug', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id, row.count]));
};

const listAuthors = async () => {
  const [authors, counts] = await Promise.all([
    BlogAuthor.find({ isPublished: true }).select('-updatedBy -createdAt').sort({ name: 1 }).lean(),
    postCounts(),
  ]);
  return authors.map((author) => ({ ...author, postCount: counts.get(author.slug) ?? 0 }));
};

const getAuthor = async (slug: string, query: { page: number; limit: number }) => {
  const author = await BlogAuthor.findOne({ slug, isPublished: true }).select('-updatedBy -createdAt').lean();
  if (!author) throw AppError.notFound('Author');
  const posts = await listPublic({ ...query, author: slug });
  return { data: { author, posts: posts.data }, meta: posts.meta };
};

// -------------------------------------------------------------------------------------------- admin

const ADMIN_SORTS: Record<string, Record<string, 1 | -1>> = {
  updated: { updatedAt: 1, _id: 1 },
  '-updated': { updatedAt: -1, _id: -1 },
  title: { title: 1, _id: 1 },
  '-title': { title: -1, _id: 1 },
  published: { publishedAt: 1, _id: 1 },
  '-published': { publishedAt: -1, _id: -1 },
};

const listAdmin = async (query: {
  page: number;
  limit: number;
  search?: string;
  status?: BlogRecord['status'];
  category?: string;
  author?: string;
  sort: string;
}) => {
  const filter: FilterQuery<BlogRecord> = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.category ? { categories: query.category } : {}),
    ...(query.author ? { 'author.slug': query.author } : {}),
    ...(query.search ? { title: containsRegex(query.search) } : {}),
  };
  const [data, total, counts] = await Promise.all([
    Blog.find(filter)
      .select(ADMIN_LIST_FIELDS)
      .sort(ADMIN_SORTS[query.sort] ?? ADMIN_SORTS['-updated'])
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Blog.countDocuments(filter),
    Blog.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  const totals = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  return { data, meta: { ...pageMeta(query.page, query.limit, total), totals } };
};

/** Suggestions for the editor and filters: existing categories and authors. */
const adminMeta = async () => {
  const [categoryRows, authors] = await Promise.all([
    Blog.aggregate<{ _id: string; count: number }>([
      { $unwind: '$categories' },
      { $group: { _id: '$categories', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
    ]),
    BlogAuthor.find().select('slug name').sort({ name: 1 }).lean(),
  ]);
  return { categories: categoryRows.map((row) => ({ name: row._id, count: row.count })), authors };
};

const getById = async (id: string) => {
  const post = await Blog.findById(id).lean();
  if (!post) throw AppError.notFound('Post');
  return post;
};

const create = async (input: Omit<BlogInput, 'slug'> & { slug?: string }, userId: string) => {
  const slug = input.slug ?? (await uniqueSlug(input.title));
  assertUsableSlug(slug);
  if (await Blog.exists({ slug })) throw AppError.conflict(`Another post already uses /${slug}/`);
  const author = (await resolveAuthor(input.author)) ?? undefined;
  const post = await Blog.create({
    ...prepareBlogPost({ ...input, slug, ...(author ? { author } : {}) }),
    createdBy: userId,
    updatedBy: userId,
  });
  revalidate([post.slug]);
  return post.toObject();
};

const update = async (id: string, input: Partial<BlogInput>, userId: string) => {
  const post = await Blog.findById(id);
  if (!post) throw AppError.notFound('Post');
  if (input.slug !== undefined) {
    assertUsableSlug(input.slug);
    if (await Blog.exists({ slug: input.slug, _id: { $ne: post._id } })) {
      throw AppError.conflict(`Another post already uses /${input.slug}/`);
    }
  }
  const author = await resolveAuthor(input.author);
  const previousSlug = post.slug;
  post.set({
    ...prepareBlogPost({ ...input, ...(author ? { author } : {}) }, post),
    updatedBy: userId,
  });
  await post.save();
  revalidate([previousSlug, post.slug]);
  return post.toObject();
};

const remove = async (id: string) => {
  const post = await Blog.findByIdAndDelete(id);
  if (!post) throw AppError.notFound('Post');
  revalidate([post.slug]);
};

// -------------------------------------------------------------------------------------------- authors (admin)

const listAuthorsAdmin = async () => {
  const [authors, counts] = await Promise.all([BlogAuthor.find().sort({ name: 1 }).lean(), postCounts()]);
  return authors.map((author) => ({ ...author, postCount: counts.get(author.slug) ?? 0 }));
};

const createAuthor = async (input: AuthorInput, userId: string) => {
  if (await BlogAuthor.exists({ slug: input.slug })) throw AppError.conflict(`Author "${input.slug}" exists`);
  const author = await BlogAuthor.create({
    ...input,
    path: input.path ?? `/author/${input.slug}/`,
    updatedBy: userId,
  });
  revalidate([]);
  return author.toObject();
};

const updateAuthor = async (id: string, input: Partial<AuthorInput>, userId: string) => {
  const author = await BlogAuthor.findByIdAndUpdate(
    id,
    { $set: { ...input, updatedBy: userId } },
    { new: true, runValidators: true },
  ).lean();
  if (!author) throw AppError.notFound('Author');
  revalidate([]);
  return author;
};

const removeAuthor = async (id: string) => {
  const author = await BlogAuthor.findById(id);
  if (!author) throw AppError.notFound('Author');
  if (await Blog.exists({ 'author.slug': author.slug })) {
    throw AppError.conflict('This author still has posts; reassign them first');
  }
  await author.deleteOne();
  revalidate([]);
};

export const blogService = {
  listPublic,
  getPublicBySlug,
  categories,
  listAuthors,
  getAuthor,
  listAdmin,
  adminMeta,
  getById,
  create,
  update,
  remove,
  uniqueSlug,
  listAuthorsAdmin,
  createAuthor,
  updateAuthor,
  removeAuthor,
};
