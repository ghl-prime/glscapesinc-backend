import { Router } from 'express';
import { z } from 'zod';

import { endpoint } from '@/core/http/endpoint.js';
import { currentUserId, requireRole } from '@/core/middleware/auth.js';

import { redirectSchemas } from './redirect.schema.js';
import { redirectService } from './redirect.service.js';

/** /api/v1/redirects (all active rules) and /api/v1/redirects/resolve?path=/pavers/ (one rule, 404 if none). */
export const redirectPublicRoutes = Router()
  .get(
    '/',
    endpoint({ query: z.object({}) }, async () => ({ data: await redirectService.listPublic() })),
  )
  .get(
    '/resolve',
    endpoint(redirectSchemas.resolve, async ({ query }) => ({ data: await redirectService.resolve(query.path) })),
  );

/** /api/v1/admin/redirects — editor and above; deleting needs admin. */
export const redirectAdminRoutes = Router()
  .get(
    '/',
    endpoint(redirectSchemas.adminList, async ({ query }) => redirectService.listAdmin(query)),
  )
  .post(
    '/',
    endpoint(redirectSchemas.create, async ({ body, req }) => ({
      status: 201,
      message: 'Redirect created',
      data: await redirectService.create(body, currentUserId(req)),
    })),
  )
  .patch(
    '/:id',
    endpoint(redirectSchemas.update, async ({ params, body, req }) => ({
      message: 'Redirect saved',
      data: await redirectService.update(params.id, body, currentUserId(req)),
    })),
  )
  .delete(
    '/:id',
    requireRole('admin'),
    endpoint(redirectSchemas.byId, async ({ params }) => {
      await redirectService.remove(params.id);
      return { message: 'Redirect deleted', data: null };
    }),
  );
