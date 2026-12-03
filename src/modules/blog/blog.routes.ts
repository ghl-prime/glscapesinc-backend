import { Router } from 'express';

import { requireRole } from '@/core/middleware/auth.js';

import { blogController } from './blog.controller.js';

/** /api/v1/blog?page=&limit=&category=&author=&search= — published posts, categories, authors. */
export const blogPublicRoutes = Router()
  .get('/', blogController.listPublic)
  .get('/categories', blogController.categories)
  .get('/authors', blogController.listAuthors)
  .get('/authors/:slug', blogController.getAuthor)
  .get('/:slug', blogController.getPublic);

/** /api/v1/admin/blog — editor and above; deleting needs admin. Fixed paths come before /:id. */
export const blogAdminRoutes = Router()
  .get('/', blogController.listAdmin)
  .post('/', blogController.create)
  .get('/meta', blogController.meta)
  .get('/authors', blogController.listAuthorsAdmin)
  .post('/authors', blogController.createAuthor)
  .patch('/authors/:id', blogController.updateAuthor)
  .delete('/authors/:id', requireRole('admin'), blogController.removeAuthor)
  .get('/:id', blogController.get)
  .patch('/:id', blogController.update)
  .delete('/:id', requireRole('admin'), blogController.remove);
