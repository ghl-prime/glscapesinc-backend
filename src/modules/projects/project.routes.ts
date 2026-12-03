import { Router } from 'express';

import { requireRole } from '@/core/middleware/auth.js';

import { projectController } from './project.controller.js';

/** /api/v1/projects?category=pavers&page=1 — published customer projects. */
export const projectPublicRoutes = Router()
  .get('/', projectController.listPublic)
  .get('/categories', projectController.categories)
  .get('/:slug', projectController.getPublic);

/** /api/v1/admin/projects — editor and above; deleting needs admin. */
export const projectAdminRoutes = Router()
  .get('/', projectController.listAdmin)
  .post('/', projectController.create)
  .patch('/reorder', projectController.reorder)
  .get('/:id', projectController.get)
  .patch('/:id', projectController.update)
  .delete('/:id', requireRole('admin'), projectController.remove);
