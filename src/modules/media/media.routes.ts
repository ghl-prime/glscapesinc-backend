import { Router } from 'express';

import { env } from '@/config/env.js';
import { requireRole } from '@/core/middleware/auth.js';
import { mediaUpload } from '@/core/middleware/upload.js';

import { mediaController } from './media.controller.js';

/**
 * /api/v1/admin/media — editor and above. Upload with multipart/form-data: `files` (1..UPLOAD_MAX_BATCH) plus optional
 * `folder`, `alt`, `format` (webp|jpeg|png|avif|original), `quality`, `maxDimension`. GET/PUT /settings (admin+): where
 * new uploads are stored (`{ storageProvider: 'local' | 'ghl' }`).
 */
export const mediaAdminRoutes = Router()
  .get('/settings', requireRole('admin'), mediaController.getSettings)
  .put('/settings', requireRole('admin'), mediaController.updateSettings)
  .get('/', mediaController.list)
  .post('/', mediaUpload.array('files', env.UPLOAD_MAX_BATCH), mediaController.upload)
  .post('/folders', mediaController.createFolder)
  .patch('/folders', mediaController.moveFolder)
  .post('/bulk-move', mediaController.bulkMove)
  .post('/bulk-delete', mediaController.bulkRemove)
  .delete('/folders', requireRole('admin'), mediaController.deleteFolder)
  .get('/:id/usage', mediaController.usage)
  .patch('/:id', mediaController.update)
  .delete('/:id', mediaController.remove);
