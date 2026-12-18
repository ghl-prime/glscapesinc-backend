import { Router } from 'express';

import { endpoint } from '@/core/http/endpoint.js';
import { formsLimiter } from '@/core/middleware/rate-limit.js';
import { requestMeta } from '@/core/submissions.js';
import { sendCsv } from '@/core/utils/csv.js';

import { newsletterSchemas } from './newsletter.schema.js';
import { newsletterService } from './newsletter.service.js';

/** POST /api/v1/newsletter and POST /api/v1/newsletter/unsubscribe: the website footer form and the e-mail link (rate limited). */
export const newsletterPublicRoutes = Router()
  .post(
    '/',
    formsLimiter,
    endpoint(newsletterSchemas.subscribe, async ({ body, req }) => ({
      status: 201,
      message: 'Thank you for subscribing.',
      data: await newsletterService.subscribe(body, requestMeta(req)),
    })),
  )
  .post(
    '/unsubscribe',
    formsLimiter,
    endpoint(newsletterSchemas.unsubscribe, async ({ body }) => ({
      message: 'You have been unsubscribed.',
      data: await newsletterService.unsubscribe(body.token),
    })),
  );

/** /api/v1/admin/newsletter: admin and above (personal data). */
export const newsletterAdminRoutes = Router()
  .get(
    '/',
    endpoint(newsletterSchemas.list, async ({ query }) => newsletterService.list(query)),
  )
  .get(
    '/stats',
    endpoint({}, async () => ({ data: await newsletterService.stats() })),
  )
  .get(
    '/export.csv',
    endpoint(newsletterSchemas.export, async ({ query, res }) => {
      sendCsv(res, `newsletter-${new Date().toISOString().slice(0, 10)}.csv`, await newsletterService.exportCsv(query));
      return undefined;
    }),
  )
  .patch(
    '/bulk',
    endpoint(newsletterSchemas.bulkUpdate, async ({ body }) => ({
      message: 'Saved',
      data: await newsletterService.bulkUpdate(body.ids, body.status),
    })),
  )
  .post(
    '/bulk-delete',
    endpoint(newsletterSchemas.bulkDelete, async ({ body }) => ({
      message: 'Deleted',
      data: await newsletterService.bulkRemove(body.ids),
    })),
  )
  .patch(
    '/:id',
    endpoint(newsletterSchemas.update, async ({ params, body }) => ({
      message: 'Saved',
      data: await newsletterService.update(params.id, body),
    })),
  )
  .delete(
    '/:id',
    endpoint(newsletterSchemas.byId, async ({ params }) => {
      await newsletterService.remove(params.id);
      return { message: 'Deleted', data: null };
    }),
  );
