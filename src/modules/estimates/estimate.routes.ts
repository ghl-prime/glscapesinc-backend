import { Router } from 'express';

import { endpoint } from '@/core/http/endpoint.js';
import { inboxAdminRouter } from '@/core/inbox-controller.js';
import { formsLimiter } from '@/core/middleware/rate-limit.js';
import { formAttachmentUpload } from '@/core/middleware/upload.js';
import { requestMeta } from '@/core/submissions.js';
import { z } from 'zod';

import { estimateSchemas } from './estimate.schema.js';
import { estimateService } from './estimate.service.js';

/**
 * POST /api/v1/estimates — free-estimate request (rate limited). JSON, or multipart/form-data with an optional file
 * in `attachment` (the limiter runs before the upload is read).
 */
export const estimatePublicRoutes = Router().post(
  '/',
  formsLimiter,
  formAttachmentUpload,
  endpoint(estimateSchemas.submit, async ({ body, req }) => ({
    status: 201,
    message: 'Thank you - your estimate request has been sent. We will contact you shortly.',
    data: await estimateService.submit(body, requestMeta(req), req.file),
  })),
);

/** /api/v1/admin/estimates — admin and above (personal data). Statuses: new, contacted, quoted, won, lost, spam. */
export const estimateAdminRoutes = Router()
  .get(
    '/pipeline',
    endpoint({ query: z.object({}) }, async () => ({ data: await estimateService.pipeline() })),
  )
  .patch(
    '/:id/quote',
    endpoint(estimateSchemas.quote, async ({ params, body }) => ({
      message: 'Saved',
      data: await estimateService.setQuote(params.id, body),
    })),
  )
  .use(
    inboxAdminRouter(
      estimateService.inbox,
      'estimate-requests',
      {
        serviceType: z.string().trim().max(120).optional(),
        // One form key, or several separated by commas (the dashboard's Estimate form tab lists two).
        formKey: z.string().trim().max(300).optional(),
      },
      estimateSchemas.inbox as never,
    ),
  );
