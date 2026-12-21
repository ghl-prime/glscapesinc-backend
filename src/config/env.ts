import { z } from 'zod';

import { loadEnvFile } from './load-env-file.js';

loadEnvFile();

/**
 * Every environment variable the API reads, validated once at start-up. A missing or malformed value stops the
 * process with a readable list instead of failing later at request time. `.env` is loaded with Node's
 * built-in process.loadEnvFile() (see load-env-file.ts), so there is no dotenv dependency.
 */

const bool = z
  .enum(['true', 'false', '1', '0', 'yes', 'no'])
  .transform((value) => ['true', '1', 'yes'].includes(value));
const csv = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );
const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));
const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value.replace(/\/+$/, '') : undefined))
  .pipe(z.url().optional());

/**
 * File types a visitor may attach to a public form (`FORM_UPLOAD_ALLOWED_TYPES` picks from these by extension). Each
 * extension lists the MIME types browsers send for it; an upload must match both.
 */
export const FORM_ATTACHMENT_TYPES = {
  pdf: ['application/pdf'],
  doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  odt: ['application/vnd.oasis.opendocument.text'],
  rtf: ['application/rtf', 'text/rtf'],
  txt: ['text/plain'],
  jpg: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  jpeg: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  png: ['image/png'],
  webp: ['image/webp'],
  gif: ['image/gif'],
  heic: ['image/heic'],
  heif: ['image/heif'],
} as const satisfies Record<string, readonly string[]>;
export type FormAttachmentExtension = keyof typeof FORM_ATTACHMENT_TYPES;
const FORM_ATTACHMENT_EXTENSIONS = Object.keys(FORM_ATTACHMENT_TYPES) as [
  FormAttachmentExtension,
  ...FormAttachmentExtension[],
];

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5002),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Number of reverse proxies in front of the app (for req.ip / rate limiting). 0 = none. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  // --- Database
  DATABASE_URI: z
    .string()
    .min(1, 'DATABASE_URI is required (mongodb:// or mongodb+srv:// connection string)'),
  DB_NAME: optionalString,
  /** Public DNS servers used only when the system resolver cannot resolve the SRV record of a mongodb+srv:// URI. */
  DNS_FALLBACK_SERVERS: optionalString,

  // --- Auth
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  COOKIE_DOMAIN: optionalString,
  /** `none` is needed when the admin dashboard and the API live on different sites (requires HTTPS). */
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_SECURE: bool.optional(),

  // --- HTTP
  CORS_ORIGINS: csv,
  PUBLIC_API_URL: optionalUrl,
  /** Admin dashboard origin, used for password-reset links. */
  ADMIN_URL: optionalUrl,
  /** Public website origin. */
  FRONTEND_URL: optionalUrl,
  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_FORMS_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_API_MAX: z.coerce.number().int().positive().default(600),
  JSON_BODY_LIMIT: z.string().default('2mb'),

  // --- Uploads / media
  STORAGE_DRIVER: z.enum(['local']).default('local'),
  /** GoHighLevel media storage (selectable in Dashboard -> Media settings): private integration token + location. */
  GHL_PRT: optionalString,
  GHL_LOCATION_ID: optionalString,
  /** Optional GHL media folder id for uploads; without it files go to the media library root. */
  GHL_MEDIA_FOLDER_ID: optionalString,
  /**
   * GoHighLevel CRM: every website form creates or updates a contact (matched by email, then phone) through the API,
   * with its custom fields (services/ghl). On by default when GHL_PRT and GHL_LOCATION_ID are set.
   */
  GHL_CRM_SYNC: bool.default(true),
  /** Tags added to every synced contact (comma-separated). Form and service tags are added on top. */
  GHL_CONTACT_TAGS: z
    .string()
    .default('website_new_lead')
    .transform((value) =>
      value
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  /** Contact "Source" set when the website creates a contact (an existing contact keeps its original source). */
  GHL_CONTACT_SOURCE: z.string().trim().default('GLScapes Website'),
  /** Create the website's custom fields in GHL when they are missing (needs the locations/customFields.write scope). */
  GHL_CREATE_CUSTOM_FIELDS: bool.default(true),
  /** Contact custom-field folder the website's new fields are created in (created when missing). */
  GHL_CUSTOM_FIELD_FOLDER: z.string().trim().default('Website Lead Info'),
  /**
   * When a returning contact submits a form again, take that form's tag off and add it back, so a "Contact Tag added"
   * workflow starts again for the repeat submission. Off: the tag is only added, and starts nothing the second time.
   */
  GHL_RETRIGGER_FORM_TAG: bool.default(true),
  UPLOAD_DIR: z.string().default('uploads'),
  /**
   * The frontend's `public/` folder. When it exists, new media-library uploads are written to `<dir>/images/uploads/`
   * and served by the website itself as `/images/uploads/<file>` (same place as the imported site photos).
   * Default: the sibling `glscapesinc-frontend/public` folder. Relative paths resolve from the backend folder.
   * `FRONTEND_PUBLIC_DIR` is accepted as another name for it.
   */
  SITE_PUBLIC_DIR: optionalString,
  /**
   * Web path (and folder inside SITE_PUBLIC_DIR) for new media-library uploads: `/images/uploads` writes to
   * `public/images/uploads/<file>` and stores `/images/uploads/<file>`. It cannot be `/uploads`, which is the API's
   * own upload route and would be served from PUBLIC_API_URL instead of the website.
   */
  UPLOADS_URL_PREFIX: z
    .string()
    .trim()
    .default('/images/uploads')
    .transform((value) => `/${value.replace(/^\/+|\/+$/g, '')}`)
    .refine((value) => /^\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(value), {
      error: 'UPLOADS_URL_PREFIX must be a path such as /images/uploads (letters, digits, - and _ only)',
    })
    .refine((value) => value !== '/uploads' && !value.startsWith('/uploads/'), {
      error: 'UPLOADS_URL_PREFIX cannot be /uploads (reserved for the API); use e.g. /images/uploads',
    }),
  /** `MAX_UPLOAD_SIZE_MB` is accepted as another name for it. */
  UPLOAD_MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  /** Videos are larger than images and documents, so they get their own limit. */
  UPLOAD_MAX_VIDEO_SIZE_MB: z.coerce.number().positive().default(100),
  UPLOAD_MAX_BATCH: z.coerce.number().int().positive().default(10),
  IMAGE_MAX_DIMENSION: z.coerce.number().int().min(200).max(6000).default(1600),
  IMAGE_WEBP_QUALITY: z.coerce.number().int().min(1).max(100).default(82),
  /** Single optional file on public forms (POST /forms, /career-enquiries), stored under UPLOAD_DIR/forms. */
  FORM_UPLOAD_MAX_FILE_SIZE_MB: z.coerce.number().positive().max(50).default(4),
  /** Comma-separated extensions, each one of FORM_ATTACHMENT_TYPES. */
  FORM_UPLOAD_ALLOWED_TYPES: z
    .string()
    .default('pdf,doc,docx,jpg,jpeg,png,webp')
    .transform((value) =>
      value
        .split(',')
        .map((item) => item.trim().toLowerCase().replace(/^\./, ''))
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(FORM_ATTACHMENT_EXTENSIONS)).min(1)),

  // --- Email (no-op when MAIL_PROVIDER=none or unconfigured)
  MAIL_PROVIDER: z.enum(['none', 'smtp', 'gmail', 'sendgrid']).default('none'),
  MAIL_FROM: optionalString,
  MAIL_FROM_NAME: z.string().default('GLScapes Inc.'),
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: bool.optional(),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  SENDGRID_API_KEY: optionalString,
  /** Who is notified of contact-form messages and other website forms. */
  NOTIFY_EMAIL: optionalString,
  CAREERS_NOTIFY_EMAIL: optionalString,
  /** Estimate requests and Book Now requests; fall back to NOTIFY_EMAIL. */
  ESTIMATE_NOTIFY_EMAIL: optionalString,
  BOOKING_NOTIFY_EMAIL: optionalString,

  // --- Outgoing webhooks (CRM), optional
  /**
   * Master switch for the per-form / shared / env lead webhooks. Off by default: leads reach GoHighLevel through the
   * API (services/ghl). The webhook settings are kept; set true to send webhooks again.
   */
  LEAD_WEBHOOKS_ENABLED: bool.default(false),
  CONTACT_WEBHOOK_URL: optionalUrl,
  CAREER_WEBHOOK_URL: optionalUrl,
  ESTIMATE_WEBHOOK_URL: optionalUrl,
  BOOKING_WEBHOOK_URL: optionalUrl,
  FORMS_DEFAULT_WEBHOOK_URL: optionalUrl,

  // --- Frontend on-demand revalidation (Next.js), optional
  FRONTEND_REVALIDATE_URL: optionalUrl,
  FRONTEND_REVALIDATE_SECRET: optionalString,

  // --- Cookieless visitor analytics (src/modules/analytics)
  ANALYTICS_ENABLED: bool.default(true),
  /** Shared secret the website's proxy sends (x-analytics-secret) when it reports crawler hits. */
  ANALYTICS_INGEST_SECRET: optionalString,
  /** Raw events and crawler hits expire after this many days (TTL index). */
  ANALYTICS_RETENTION_DAYS: z.coerce.number().int().min(30).max(1000).default(400),
  /** Extra hosts of the website (comma-separated) treated as internal referrers; FRONTEND_URL is always included. */
  ANALYTICS_SITE_HOSTS: csv,
  /** Per-IP limit for POST /analytics/collect within RATE_LIMIT_WINDOW_MINUTES. */
  RATE_LIMIT_ANALYTICS_MAX: z.coerce.number().int().positive().default(300),

  /** 32 random bytes, base64: reserved for encrypting third-party credentials saved from the dashboard. */
  SETTINGS_ENCRYPTION_KEY: optionalString,
});

export type Env = z.infer<typeof envSchema>;

// Empty values (`KEY=` in .env) count as unset, so defaults and optionals apply.
const definedEnv: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined && value.trim() !== ''),
);

// Alternative names (as used by our other projects); the primary name wins when both are set.
const ALIASES: ReadonlyArray<[alias: string, name: string]> = [
  ['FRONTEND_PUBLIC_DIR', 'SITE_PUBLIC_DIR'],
  ['MAX_UPLOAD_SIZE_MB', 'UPLOAD_MAX_FILE_SIZE_MB'],
];
for (const [alias, name] of ALIASES) {
  if (definedEnv[name] === undefined && definedEnv[alias] !== undefined) definedEnv[name] = definedEnv[alias];
}
const parsed = envSchema.safeParse(definedEnv);
if (!parsed.success) {
  const lines = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
  console.error(`Invalid environment configuration:\n${lines.join('\n')}\nSee .env.example.`);
  process.exit(1);
}

export const env: Readonly<Env> = Object.freeze(parsed.data);
export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
