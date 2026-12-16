import { z } from 'zod';

import { attributionField, honeypot, jsonField, optionalText } from '@/core/submissions.js';
import { idParams } from '@/core/validation/common.js';

const formKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, 'formKey looks like get-a-estimate or contact-us')
  .max(80);

/**
 * Every website form is posted here as { formKey, formName, fields: [{ name, label, value }] } (frontend lib/forms.ts):
 * `contact-us`, `get-a-estimate`, `home-estimate`, `service-estimate` and anything added later. The raw answers are
 * stored as an ordered list (so no form is ever lost); estimate and contact forms are also recorded in their own
 * inboxes. Per-form settings: webhook and notification e-mail.
 *
 * Sent as JSON, or as multipart/form-data with an optional file in `attachment`; in multipart, `fields` is a
 * JSON-encoded string (or bracket notation `fields[0][key]=...`).
 */
export const formSubmissionSchemas = {
  /** Extra list/export filter: only the submissions of one form. */
  filterShape: { formKey: formKey.optional() },
  submit: {
    body: z.object({
      formKey,
      formName: z.string().trim().min(1).max(200),
      fields: jsonField(
        z
          .array(
            z
              .object({
              key: z.string().trim().min(1).max(80).optional(),
              /** The website's forms send the field id as `name`. */
              name: z.string().trim().min(1).max(80).optional(),
              label: z.string().trim().min(1).max(300),
              value: z.union([z.string().max(10_000), z.number(), z.boolean()]).transform(String),
              type: z.string().trim().max(30).optional(),
            })
              .refine((a) => Boolean(a.key ?? a.name), { message: 'Each field needs a key or name' })
              .transform(({ key, name, ...rest }) => ({ ...rest, key: (key ?? name) as string })),
          )
          .min(1)
          .max(100),
      ),
      pageUrl: optionalText(500),
      ...attributionField,
      ...honeypot,
    }),
  },
  byId: { params: idParams },
  settingByKey: { params: z.object({ formKey }) },
  updateSetting: {
    params: z.object({ formKey }),
    body: z
      .object({
        formName: z.string().trim().min(1).max(200),
        webhookUrl: z.union([z.url(), z.literal('')]),
        webhookEnabled: z.boolean(),
        notifyEmail: z.union([z.email(), z.literal('')]),
      })
      .partial()
      .strict(),
  },
};

export type FormSubmissionInput = z.infer<typeof formSubmissionSchemas.submit.body>;
export type FormSettingInput = z.infer<typeof formSubmissionSchemas.updateSetting.body>;
