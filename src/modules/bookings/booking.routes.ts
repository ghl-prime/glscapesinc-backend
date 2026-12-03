import { Router } from 'express';
import { z } from 'zod';

import { endpoint } from '@/core/http/endpoint.js';
import { inboxAdminRouter } from '@/core/inbox-controller.js';
import { formsLimiter } from '@/core/middleware/rate-limit.js';
import { requestMeta } from '@/core/submissions.js';

import { bookingSchemas } from './booking.schema.js';
import { bookingService } from './booking.service.js';

/** POST /api/v1/bookings — Book Now appointment request (rate limited). */
export const bookingPublicRoutes = Router().post(
  '/',
  formsLimiter,
  endpoint(bookingSchemas.submit, async ({ body, req }) => ({
    status: 201,
    message: 'Thank you - your booking request has been sent. We will confirm your appointment shortly.',
    data: await bookingService.submit(body, requestMeta(req)),
  })),
);

/** /api/v1/admin/bookings — admin and above (personal data). Statuses: new, confirmed, completed, cancelled, spam. */
export const bookingAdminRoutes = Router()
  .get(
    '/upcoming',
    endpoint({ query: z.object({}) }, async () => ({ data: await bookingService.upcoming() })),
  )
  .patch(
    '/:id/schedule',
    endpoint(bookingSchemas.schedule, async ({ params, body }) => ({
      message: 'Saved',
      data: await bookingService.schedule(params.id, body),
    })),
  )
  .use(
    inboxAdminRouter(
      bookingService.inbox,
      'bookings',
      { serviceType: z.string().trim().max(120).optional() },
      bookingSchemas.inbox as never,
    ),
  );
