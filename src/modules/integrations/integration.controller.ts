import { z } from 'zod';

import { endpoint } from '@/core/http/endpoint.js';
import { currentUserId } from '@/core/middleware/auth.js';
import { customerEmailPreview } from '@/services/leads.js';
import { mailStatus, sendMailStrict } from '@/services/mail/mailer.js';
import { renderEmail } from '@/services/mail/templates.js';
import { postWebhook } from '@/services/webhook.js';

import { formHubService } from './form-hub.service.js';
import { integrationSchemas } from './integration.schema.js';
import { getConfig, integrationService } from './integration.service.js';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const integrationController = {
  get: endpoint({}, async () => ({
    data: { ...(await integrationService.view()), mailStatus: await mailStatus() },
  })),

  saveMail: endpoint(integrationSchemas.mail, async ({ body, req }) => {
    const { pass, sendgridKey, ...rest } = body;
    const set: Record<string, unknown> = { ...rest };
    if (pass) set.passEnc = integrationService.encryptSecret(pass);
    if (sendgridKey) set.sendgridKeyEnc = integrationService.encryptSecret(sendgridKey);
    if (body.provider === 'none') {
      set.passEnc = '';
      set.sendgridKeyEnc = '';
    }
    const data = await integrationService.save('mail', set, currentUserId(req));
    return { message: 'Mail server saved', data: { ...data, mailStatus: await mailStatus() } };
  }),

  saveLeads: endpoint(integrationSchemas.leads, async ({ body, req }) => ({
    message: 'Lead alerts saved',
    data: await integrationService.save('leads', body, currentUserId(req)),
  })),

  saveCustomerEmail: endpoint(integrationSchemas.customerEmail, async ({ body, req }) => ({
    message: 'Customer email saved',
    data: await integrationService.save('customerEmail', body, currentUserId(req)),
  })),

  saveWebhook: endpoint(integrationSchemas.webhook, async ({ body, req }) => {
    const set: Record<string, unknown> = { enabled: body.enabled, url: body.url };
    if (body.secret) set.secretEnc = integrationService.encryptSecret(body.secret);
    if (body.secret === null) set.secretEnc = '';
    return {
      message: 'CRM webhook saved',
      data: await integrationService.save('webhook', set, currentUserId(req)),
    };
  }),

  testMail: endpoint(integrationSchemas.test, async ({ body }) => {
    const { html, text } = renderEmail({
      heading: 'Your mail server works',
      paragraphs: ['This is a test email from the GLScapes Inc. dashboard. If you can read it, emails are being delivered.'],
    });
    try {
      const sent = await sendMailStrict({ to: body.to, subject: 'Test email from GLScapes Inc.', text, html });
      return { message: `Test email sent to ${body.to}`, data: { ok: true, ...sent } };
    } catch (error) {
      return { status: 200, message: 'The test email could not be sent', data: { ok: false, error: errorText(error) } };
    }
  }),

  testCustomerEmail: endpoint(integrationSchemas.test, async ({ body }) => {
    const { customerEmail } = await getConfig();
    const { subject, html, text } = customerEmailPreview(customerEmail, {
      name: 'Alex',
      phone: '(415) 000-0000',
      company: 'GLScapes Inc.',
    });
    try {
      await sendMailStrict({ to: body.to, subject: `[Test] ${subject}`, text, html });
      return { message: `Test email sent to ${body.to}`, data: { ok: true } };
    } catch (error) {
      return { message: 'The test email could not be sent', data: { ok: false, error: errorText(error) } };
    }
  }),

  forms: endpoint({}, async () => ({ data: await formHubService.list() })),

  saveForm: endpoint(integrationSchemas.form, async ({ params, body }) => ({
    message: 'Form webhook saved',
    data: await formHubService.update(params.key, body),
  })),

  testForm: endpoint(integrationSchemas.formKey, async ({ params }) => {
    const result = await formHubService.test(params.key);
    return { message: result.ok ? 'Test lead delivered' : 'The test lead was not delivered', data: result };
  }),

  webhookLogs: endpoint(integrationSchemas.logs, async ({ query }) => ({ data: await formHubService.logs(query) })),

  testWebhook: endpoint({ body: z.object({}).strict().optional() }, async () => {
    const { webhook } = await getConfig();
    if (!webhook.url) return { message: 'Save a webhook URL first', data: { ok: false, error: 'No webhook URL is saved.' } };
    const result = await postWebhook(
      webhook.url,
      {
        name: 'Test Lead',
        email: 'test@example.com',
        phone: '(415) 000-0000',
        message: 'This is a test lead sent from the GLScapes Inc. dashboard.',
        source: 'GLScapes dashboard test',
        createdAt: new Date().toISOString(),
      },
      webhook.secret || undefined,
    );
    return {
      message: result.status === 'sent' ? 'Test lead delivered' : 'The test lead was not delivered',
      data: { ok: result.status === 'sent', statusCode: result.statusCode, error: result.error },
    };
  }),
};
