import { Router } from 'express';

import { requireRole } from '@/core/middleware/auth.js';

import { serviceController } from './service.controller.js';

/** /api/v1/services — published service pages. */
export const servicePublicRoutes = Router()
  .get('/', serviceController.listPublic)
  .get('/:slug', serviceController.getPublic);

/** /api/v1/admin/services — editor and above; deleting needs admin. */
export const serviceAdminRoutes = Router()
  .get('/', serviceController.listAdmin)
  .post('/', serviceController.create)
  .patch('/reorder', serviceController.reorder)
  .get('/:id', serviceController.get)
  .patch('/:id', serviceController.update)
  .delete('/:id', requireRole('admin'), serviceController.remove);
