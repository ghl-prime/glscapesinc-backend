import { env } from '@/config/env.js';
import { escapeHtml } from '@/core/utils/text.js';
import { getConfig } from '@/modules/integrations/integration.service.js';
import { SiteSettings } from '@/modules/settings/settings.model.js';

import { isMailConfigured, sendMail } from './mail/mailer.js';
import { renderEmail } from './mail/templates.js';

/**
 * Shared lead rules for every website form (contact, estimate, booking, career): who gets the team email, the optional
 * customer confirmation and the CRM webhook all come from Settings -> Leads. The environment variables stay as the fallback.
 */
const split = (value?: string) =>
  (value ?? '')
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);

/** Recipients for a team notification, or `null` when team emails are switched off or nobody is set up. */
export const teamRecipients = async (envFallback?: string): Promise<{ to: string[]; cc: string[] } | null> => {
  const { leads } = await getConfig();
  if (!leads.teamEnabled) return null;
  const to = leads.to.length ? leads.to : split(envFallback ?? env.NOTIFY_EMAIL);
  return to.length ? { to, cc: leads.cc } : null;
};

/** The webhook for a lead: Settings -> CRM webhook when it has a URL, otherwise the form's environment variable. */
export const leadWebhook = async (envUrl?: string): Promise<{ url?: string; secret?: string }> => {
  const { webhook } = await getConfig();
  if (webhook.url) return webhook.enabled ? { url: webhook.url, secret: webhook.secret || undefined } : {};
  return { url: envUrl };
};

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? '');

export const customerEmailPreview = (
  template: { subject: string; heading: string; message: string },
  values: Record<string, string>,
) => {
  const paragraphs = fill(template.message, values)
    .split(/\n{2,}|\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const { html, text } = renderEmail({ heading: fill(template.heading, values), paragraphs });
  return { subject: fill(template.subject, values), html, text };
};

/** "We received your request" email to the person who filled in the form (only when switched on). */
export const sendCustomerConfirmation = async (lead: { email?: string | null; name?: string | null }) => {
  const config = await getConfig();
  if (!config.leads.customerEnabled || !lead.email || !(await isMailConfigured())) return;
  const site = await SiteSettings.findOne({ key: 'site' }).select('name phone').lean();
  const values = {
    name: (lead.name ?? '').trim().split(/\s+/)[0] || 'there',
    phone: site?.phone?.display ?? '',
    company: site?.name ?? env.MAIL_FROM_NAME,
  };
  const { subject, html, text } = customerEmailPreview(config.customerEmail, values);
  await sendMail({ to: lead.email, subject, html: html || escapeHtml(text), text });
};
