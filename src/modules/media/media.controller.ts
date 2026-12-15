import type { Request } from 'express';

import { endpoint } from '@/core/http/endpoint.js';
import { currentUserId } from '@/core/middleware/auth.js';

import { mediaSettingsBody, mediaSettingsService } from './media-settings.js';
import { mediaSchemas } from './media.schema.js';
import { mediaUsage } from './media.usage.js';
import { type IncomingFile, mediaService } from './media.service.js';

/** Files multer put on the request (`file` or `files` field). */
export const filesOf = (req: Request): IncomingFile[] => {
  const { files, file } = req;
  if (Array.isArray(files)) return files;
  if (files) return Object.values(files).flat();
  return file ? [file] : [];
};

export const mediaController = {
  getSettings: endpoint({}, async () => ({ data: await mediaSettingsService.get() })),
  updateSettings: endpoint({ body: mediaSettingsBody }, async ({ body, req }) => ({
    message: 'Media settings saved',
    data: await mediaSettingsService.update(body, currentUserId(req)),
  })),
  list: endpoint(mediaSchemas.list, async ({ query }) => mediaService.list(query)),
  upload: endpoint(mediaSchemas.upload, async ({ body, req }) => ({
    status: 201,
    message: 'Uploaded',
    data: await mediaService.uploadMany(filesOf(req), currentUserId(req), body),
  })),
  update: endpoint(mediaSchemas.update, async ({ params, body, req }) => ({
    message: 'File updated',
    data: await mediaService.update(params.id, body, currentUserId(req)),
  })),
  usage: endpoint(mediaSchemas.byId, async ({ params }) => ({ data: await mediaUsage(params.id) })),
  remove: endpoint(mediaSchemas.remove, async ({ params, query }) => {
    await mediaService.remove(params.id, query.force === 'true');
    return { message: 'File deleted', data: null };
  }),
  bulkMove: endpoint(mediaSchemas.bulkMove, async ({ body, req }) => ({
    message: 'Files moved',
    data: await mediaService.bulkMove(body.ids, body.folder, currentUserId(req)),
  })),
  bulkRemove: endpoint(mediaSchemas.bulkRemove, async ({ body }) => ({
    message: 'Files deleted',
    data: await mediaService.bulkRemove(body.ids, body.force ?? false),
  })),
  moveFolder: endpoint(mediaSchemas.moveFolder, async ({ body, req }) => ({
    message: 'Folder moved',
    data: await mediaService.moveFolder(body.from, body.to, currentUserId(req)),
  })),
  createFolder: endpoint(mediaSchemas.createFolder, async ({ body, req }) => ({
    status: 201,
    message: 'Folder created',
    data: await mediaService.createFolder(body.path, currentUserId(req)),
  })),
  deleteFolder: endpoint(mediaSchemas.deleteFolder, async ({ query }) => ({
    message: 'Folder deleted',
    data: await mediaService.deleteFolder(query.path, query.deleteFiles === 'true'),
  })),
};
