import { endpoint } from '@/core/http/endpoint.js';
import { currentUserId } from '@/core/middleware/auth.js';

import { projectSchemas } from './project.schema.js';
import { projectService } from './project.service.js';

export const projectController = {
  listPublic: endpoint(projectSchemas.publicList, async ({ query }) => projectService.listPublic(query)),
  categories: endpoint({}, async () => ({ data: await projectService.categories() })),
  getPublic: endpoint(projectSchemas.publicBySlug, async ({ params }) => ({
    data: await projectService.getPublicBySlug(params.slug),
  })),

  listAdmin: endpoint(projectSchemas.adminList, async ({ query }) => projectService.listAdmin(query)),
  get: endpoint(projectSchemas.byId, async ({ params }) => ({ data: await projectService.getById(params.id) })),
  create: endpoint(projectSchemas.create, async ({ body, req }) => ({
    status: 201,
    message: 'Project created',
    data: await projectService.create(body, currentUserId(req)),
  })),
  update: endpoint(projectSchemas.update, async ({ params, body, req }) => ({
    message: 'Project saved',
    data: await projectService.update(params.id, body, currentUserId(req)),
  })),
  reorder: endpoint(projectSchemas.reorder, async ({ body }) => ({
    message: 'Order saved',
    data: await projectService.reorder(body.ids),
  })),
  remove: endpoint(projectSchemas.byId, async ({ params }) => {
    await projectService.remove(params.id);
    return { message: 'Project deleted', data: null };
  }),
};
