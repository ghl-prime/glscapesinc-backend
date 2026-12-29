import { Router } from 'express';

import { requireRole } from '@/core/middleware/auth.js';

import { settingsController } from './settings.controller.js';

/**
 * /api/v1/settings — public site settings (header/footer/contact details) and, under /custom-code, the enabled custom
 * code snippets (placement + code only) the website renders on every public page.
 */
export const settingsPublicRoutes = Router()
  .get('/', settingsController.getPublic)
  .get('/custom-code', settingsController.getCustomCodePublic);

/** /api/v1/admin/settings — admin and above. */
export const settingsAdminRoutes = Router()
  .use(requireRole('admin'))
  .get('/', settingsController.getAdmin)
  .put('/', settingsController.replace)
  .patch('/', settingsController.patch)
  .get('/custom-code', settingsController.getCustomCode)
  .put('/custom-code', settingsController.saveCustomCode);
