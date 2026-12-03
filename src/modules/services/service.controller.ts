import { endpoint } from '@/core/http/endpoint.js';
import { currentUserId } from '@/core/middleware/auth.js';

import { serviceSchemas } from './service.schema.js';
import { serviceService } from './service.service.js';

export const serviceController = {
  listPublic: endpoint(serviceSchemas.publicList, async () => ({ data: await serviceService.listPublic() })),
  getPublic: endpoint(serviceSchemas.publicBySlug, async ({ params }) => ({
    data: await serviceService.getPublicBySlug(params.slug),
  })),

  listAdmin: endpoint(serviceSchemas.adminList, async ({ query }) => serviceService.listAdmin(query)),
  get: endpoint(serviceSchemas.byId, async ({ params }) => ({ data: await serviceService.getById(params.id) })),
  create: endpoint(serviceSchemas.create, async ({ body, req }) => ({
    status: 201,
    message: 'Service created',
    data: await serviceService.create(body, currentUserId(req)),
  })),
  update: endpoint(serviceSchemas.update, async ({ params, body, req }) => ({
    message: 'Service saved',
    data: await serviceService.update(params.id, body, currentUserId(req)),
  })),
  reorder: endpoint(serviceSchemas.reorder, async ({ body }) => ({
    message: 'Order saved',
    data: await serviceService.reorder(body.ids),
  })),
  remove: endpoint(serviceSchemas.byId, async ({ params }) => {
    await serviceService.remove(params.id);
    return { message: 'Service deleted', data: null };
  }),
};
