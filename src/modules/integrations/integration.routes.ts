import { Router } from 'express';

import { integrationController } from './integration.controller.js';

/** /api/v1/admin/integrations — admin and super_admin (mounted behind the `admin` role). */
export const integrationAdminRoutes = Router()
  .get('/', integrationController.get)
  .put('/mail', integrationController.saveMail)
  .put('/leads', integrationController.saveLeads)
  .put('/customer-email', integrationController.saveCustomerEmail)
  .put('/webhook', integrationController.saveWebhook)
  .post('/mail/test', integrationController.testMail)
  .post('/customer-email/test', integrationController.testCustomerEmail)
  .post('/webhook/test', integrationController.testWebhook)
  .get('/forms', integrationController.forms)
  .put('/forms/:key', integrationController.saveForm)
  .post('/forms/:key/test', integrationController.testForm)
  .get('/webhook-logs', integrationController.webhookLogs);
