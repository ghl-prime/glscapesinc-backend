import { z } from 'zod';

const emailAddress = z.email('Enter a valid email address').trim().toLowerCase().max(254);
const emailList = z.array(emailAddress).max(10);
const url = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === '' || /^https?:\/\//i.test(value), 'Enter a full address starting with https://');

export const integrationSchemas = {
  mail: {
    body: z
      .object({
        provider: z.enum(['none', 'smtp', 'gmail', 'sendgrid']),
        host: z.string().trim().max(200),
        port: z.number().int().min(1).max(65535),
        secure: z.boolean(),
        /** Missing keeps the saved value. */
        allowSelfSigned: z.boolean().optional(),
        user: z.string().trim().max(254),
        /** Empty / missing keeps the saved password. */
        pass: z.string().max(500).optional(),
        sendgridKey: z.string().max(500).optional(),
        fromEmail: z.union([emailAddress, z.literal('')]),
        fromName: z.string().trim().max(120),
      })
      .strict(),
  },
  leads: {
    body: z
      .object({
        teamEnabled: z.boolean(),
        customerEnabled: z.boolean(),
        to: emailList,
        cc: emailList,
      })
      .strict(),
  },
  customerEmail: {
    body: z
      .object({
        subject: z.string().trim().min(1, 'Enter a subject').max(200),
        heading: z.string().trim().min(1, 'Enter a heading').max(200),
        message: z.string().trim().min(1, 'Enter a message').max(3000),
      })
      .strict(),
  },
  webhook: {
    body: z
      .object({
        enabled: z.boolean(),
        url,
        /** Empty / missing keeps the saved secret; `null` removes it. */
        secret: z.string().max(300).nullable().optional(),
      })
      .strict(),
  },
  test: { body: z.object({ to: emailAddress }).strict() },
  formKey: { params: z.object({ key: z.string().trim().min(1).max(60) }) },
  form: {
    params: z.object({ key: z.string().trim().min(1).max(60) }),
    body: z.object({ webhookUrl: url, webhookEnabled: z.boolean() }).strict(),
  },
  logs: {
    query: z.object({
      formKey: z.string().trim().max(60).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(30),
    }),
  },
};
