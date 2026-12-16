import { z } from 'zod';

import { attributionField, honeypot, optionalText, phoneNumber } from '@/core/submissions.js';

/**
 * The website "Contact Us" form (`contact.json` form key `contact-us`): First Name, Last Name, Email, Phone, Address,
 * Estimated budget, "How soon do you need this service?" and Comments. `comments` is stored as `message`.
 * Honeypot field: `website`.
 */
export const contactSchemas = {
  submit: {
    body: z
      .object({
        firstName: z.string().trim().min(1, 'This field is required.').max(80),
        lastName: optionalText(80),
        email: z.email('Please enter a valid email address.').trim().toLowerCase().max(254),
        phone: phoneNumber,
        address: optionalText(300),
        budget: optionalText(120),
        urgency: optionalText(120),
        comments: optionalText(5000),
        message: optionalText(5000),
        smsConsent: z.boolean().optional(),
        pageUrl: optionalText(500),
        ...attributionField,
        ...honeypot,
      })
      .transform(({ comments, message, ...rest }) => ({
        ...rest,
        lastName: rest.lastName ?? '',
        message: message ?? comments ?? '',
      })),
  },
};

export type ContactSubmission = z.infer<typeof contactSchemas.submit.body>;
