import { env } from '@/config/env.js';

import { decryptSecret, encryptSecret } from './integration.crypto.js';
import { Integration } from './integration.model.js';

const KEY = 'integrations';
const CACHE_MS = 30_000;

export interface MailConfig {
  provider: 'none' | 'smtp' | 'gmail' | 'sendgrid';
  host: string;
  port: number;
  secure: boolean;
  allowSelfSigned: boolean;
  user: string;
  pass: string;
  sendgridKey: string;
  fromEmail: string;
  fromName: string;
}

export interface IntegrationConfig {
  mail: MailConfig;
  leads: { teamEnabled: boolean; customerEnabled: boolean; to: string[]; cc: string[] };
  customerEmail: { subject: string; heading: string; message: string };
  webhook: { enabled: boolean; url: string; secret: string };
}

let cache: { at: number; value: IntegrationConfig } | undefined;

const load = async (): Promise<IntegrationConfig> => {
  const doc = await Integration.findOne({ key: KEY }).lean();
  return {
    mail: {
      provider: doc?.mail?.provider ?? 'none',
      host: doc?.mail?.host ?? '',
      port: doc?.mail?.port ?? 587,
      secure: doc?.mail?.secure ?? false,
      allowSelfSigned: doc?.mail?.allowSelfSigned ?? false,
      user: doc?.mail?.user ?? '',
      pass: decryptSecret(doc?.mail?.passEnc),
      sendgridKey: decryptSecret(doc?.mail?.sendgridKeyEnc),
      fromEmail: doc?.mail?.fromEmail ?? '',
      fromName: doc?.mail?.fromName ?? '',
    },
    leads: {
      teamEnabled: doc?.leads?.teamEnabled ?? true,
      customerEnabled: doc?.leads?.customerEnabled ?? false,
      to: doc?.leads?.to ?? [],
      cc: doc?.leads?.cc ?? [],
    },
    customerEmail: {
      subject: doc?.customerEmail?.subject || 'We received your request',
      heading: doc?.customerEmail?.heading || 'Thanks, {{name}}!',
      message:
        doc?.customerEmail?.message ||
        'We received your request and a member of our team will contact you shortly. If it is urgent, call us at {{phone}}.',
    },
    webhook: {
      enabled: doc?.webhook?.enabled ?? false,
      url: doc?.webhook?.url ?? '',
      secret: decryptSecret(doc?.webhook?.secretEnc),
    },
  };
};

/** Resolved settings with decrypted secrets (server use only), cached for 30 s. */
export const getConfig = async (): Promise<IntegrationConfig> => {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = await load();
  cache = { at: Date.now(), value };
  return value;
};

const forget = () => {
  cache = undefined;
};

/** What the dashboard sees: secrets are never returned, only whether they are set. */
const view = async () => {
  const config = await load();
  const doc = await Integration.findOne({ key: KEY }).select('updatedAt').lean();
  return {
    mail: {
      provider: config.mail.provider,
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      allowSelfSigned: config.mail.allowSelfSigned,
      user: config.mail.user,
      hasPass: Boolean(config.mail.pass),
      hasSendgridKey: Boolean(config.mail.sendgridKey),
      fromEmail: config.mail.fromEmail,
      fromName: config.mail.fromName,
      /** True when the environment variables provide a working server (used while nothing is saved here). */
      envConfigured: env.MAIL_PROVIDER !== 'none',
    },
    leads: {
      ...config.leads,
      envRecipients: [env.NOTIFY_EMAIL, env.ESTIMATE_NOTIFY_EMAIL, env.BOOKING_NOTIFY_EMAIL, env.CAREERS_NOTIFY_EMAIL]
        .filter((value): value is string => Boolean(value))
        .filter((value, index, all) => all.indexOf(value) === index),
    },
    customerEmail: config.customerEmail,
    webhook: {
      enabled: config.webhook.enabled,
      url: config.webhook.url,
      hasSecret: Boolean(config.webhook.secret),
      envUrls: [
        env.CONTACT_WEBHOOK_URL,
        env.ESTIMATE_WEBHOOK_URL,
        env.BOOKING_WEBHOOK_URL,
        env.CAREER_WEBHOOK_URL,
      ].some(Boolean),
    },
    updatedAt: doc?.updatedAt ?? null,
  };
};

type Section = 'mail' | 'leads' | 'customerEmail' | 'webhook';

const save = async (section: Section, set: Record<string, unknown>, userId: string) => {
  const prefixed = Object.fromEntries(Object.entries(set).map(([k, v]) => [`${section}.${k}`, v]));
  await Integration.updateOne(
    { key: KEY },
    { $set: { ...prefixed, updatedBy: userId }, $setOnInsert: { key: KEY } },
    { upsert: true },
  );
  forget();
  return view();
};

export const integrationService = {
  view,
  save,
  forget,
  encryptSecret,
};
