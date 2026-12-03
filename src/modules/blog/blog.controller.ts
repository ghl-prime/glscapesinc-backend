import { endpoint } from '@/core/http/endpoint.js';
import { currentUserId } from '@/core/middleware/auth.js';

import { blogSchemas } from './blog.schema.js';
import { blogService } from './blog.service.js';

export const blogController = {
  listPublic: endpoint(blogSchemas.publicList, async ({ query }) => blogService.listPublic(query)),
  categories: endpoint({}, async () => ({ data: await blogService.categories() })),
  listAuthors: endpoint({}, async () => ({ data: await blogService.listAuthors() })),
  getAuthor: endpoint(blogSchemas.publicAuthor, async ({ params, query }) =>
    blogService.getAuthor(params.slug, query),
  ),
  getPublic: endpoint(blogSchemas.publicBySlug, async ({ params }) => ({
    data: await blogService.getPublicBySlug(params.slug),
  })),

  listAdmin: endpoint(blogSchemas.adminList, async ({ query }) => blogService.listAdmin(query)),
  meta: endpoint({}, async () => ({ data: await blogService.adminMeta() })),
  get: endpoint(blogSchemas.byId, async ({ params }) => ({ data: await blogService.getById(params.id) })),
  create: endpoint(blogSchemas.create, async ({ body, req }) => ({
    status: 201,
    message: 'Post created',
    data: await blogService.create(body, currentUserId(req)),
  })),
  update: endpoint(blogSchemas.update, async ({ params, body, req }) => ({
    message: 'Post saved',
    data: await blogService.update(params.id, body, currentUserId(req)),
  })),
  remove: endpoint(blogSchemas.byId, async ({ params }) => {
    await blogService.remove(params.id);
    return { message: 'Post deleted', data: null };
  }),

  listAuthorsAdmin: endpoint({}, async () => ({ data: await blogService.listAuthorsAdmin() })),
  createAuthor: endpoint(blogSchemas.authorCreate, async ({ body, req }) => ({
    status: 201,
    message: 'Author created',
    data: await blogService.createAuthor(body, currentUserId(req)),
  })),
  updateAuthor: endpoint(blogSchemas.authorUpdate, async ({ params, body, req }) => ({
    message: 'Author saved',
    data: await blogService.updateAuthor(params.id, body, currentUserId(req)),
  })),
  removeAuthor: endpoint(blogSchemas.byId, async ({ params }) => {
    await blogService.removeAuthor(params.id);
    return { message: 'Author deleted', data: null };
  }),
};
