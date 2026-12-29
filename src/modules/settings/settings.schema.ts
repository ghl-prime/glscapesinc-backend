import { z } from 'zod';

import { href, imageAsset, jsonObject } from '@/core/validation/common.js';

/**
 * Site-wide settings: the frontend's `siteConfig` and `footerContent` (content/pages/site.json) plus business hours and
 * the default Open Graph image. One document with key `site`. Mail is configured by environment variables only.
 */
const phone = z.object({ display: z.string().trim().min(1).max(40), href });
const link = z.object({
  label: z.string().trim().min(1).max(80),
  href,
  icon: z.string().trim().max(40).optional(),
});

export const siteSettingsFields = z.object({
  name: z.string().trim().min(1).max(120),
  legalName: z.string().trim().max(160).optional(),
  tagline: z.string().trim().max(200).optional(),
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(500).optional(),
  url: z.url().optional(),
  locale: z.string().trim().max(10).optional(),
  phone: phone.optional(),
  phones: z.array(phone).max(10).optional(),
  email: z.email().optional(),
  address: z.string().trim().max(300).optional(),
  licenseNumber: z.string().trim().max(60).optional(),
  serviceAreas: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  socials: z.array(link).max(20).optional(),
  financing: z.object({ label: z.string().trim().max(200), href }).optional(),
  googleReviews: z
    .object({
      rating: z.number().min(0).max(5),
      count: z.number().int().min(0),
      url: z.url(),
      name: z.string().trim().max(120).optional(),
      avatar: imageAsset.optional(),
    })
    .optional(),
  businessHours: z.array(z.string().trim().max(120)).max(10).optional(),
  defaultOgImage: imageAsset.optional(),
  themeColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  footer: jsonObject.optional(),
});
export type SiteSettingsInput = z.infer<typeof siteSettingsFields>;

/** Custom code snippets (Settings -> Website -> Custom code), saved as one list. */
export const CUSTOM_CODE_PLACEMENTS = ['head', 'body-start', 'body-end'] as const;
export const CUSTOM_CODE_LIMITS = { snippets: 30, code: 20_000, name: 120 } as const;

export const customCodeSnippet = z
  .object({
    /** Missing on a new snippet: the server assigns one. */
    id: z
      .string()
      .trim()
      .regex(/^[\w-]{1,64}$/, 'Invalid id')
      .optional(),
    name: z.string().trim().min(1, 'Enter a name').max(CUSTOM_CODE_LIMITS.name),
    placement: z.enum(CUSTOM_CODE_PLACEMENTS),
    code: z
      .string()
      .max(CUSTOM_CODE_LIMITS.code, `Code can be at most ${CUSTOM_CODE_LIMITS.code} characters`)
      .refine((value) => value.trim().length > 0, 'Paste the code'),
    enabled: z.boolean(),
  })
  .strict();
export type CustomCodeInput = z.infer<typeof customCodeSnippet>;

export const customCodeSchemas = {
  replace: {
    body: z
      .object({
        snippets: z
          .array(customCodeSnippet)
          .max(CUSTOM_CODE_LIMITS.snippets, `At most ${CUSTOM_CODE_LIMITS.snippets} snippets`)
          .refine((list) => {
            const ids = list.map((item) => item.id).filter(Boolean);
            return new Set(ids).size === ids.length;
          }, 'Snippet ids must be unique'),
      })
      .strict(),
  },
};

export const settingsSchemas = {
  replace: { body: siteSettingsFields.strict() },
  patch: {
    body: siteSettingsFields
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0, 'Nothing to update'),
  },
};
