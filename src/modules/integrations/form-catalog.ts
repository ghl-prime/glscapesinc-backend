import {
  bookingPayload,
  careerPayload,
  contactPayload,
  estimatePayload,
} from './lead-payloads.js';

export interface FormDef {
  key: string;
  name: string;
  /** Where visitors see it. */
  page: string;
  /** Dashboard screen the submissions land in. */
  inbox: string;
  /** Environment variable that can supply a webhook for this form. */
  envKey?: 'CONTACT_WEBHOOK_URL' | 'ESTIMATE_WEBHOOK_URL' | 'BOOKING_WEBHOOK_URL' | 'CAREER_WEBHOOK_URL';
  /** Fields the visitor fills in. */
  fields: { name: string; required: boolean }[];
  /** Managed outside the website (e.g. the GoHighLevel calendar): no website form, no webhook from here. */
  external?: boolean;
  sample: () => Record<string, unknown>;
}

const now = () => new Date();
const base = { email: 'jane@example.com', phone: '(415) 555-0123', pageUrl: 'https://glscapesinc.com/' };

const estimateSample = (formName: string, pageUrl: string, serviceType: string) => () =>
  estimatePayload({
    ...base,
    firstName: 'Jane',
    lastName: 'Smith',
    address: '123 Main St, Daly City, CA 94015',
    locationType: 'Residential',
    contactMethod: 'Phone',
    serviceType,
    budget: null,
    message: 'I would like a quote for my backyard.',
    formName,
    pageUrl,
    createdAt: now(),
  });

const estimateFields = (names: string[], required: string[]) =>
  names.map((name) => ({ name, required: required.includes(name) }));

/** Every public website form. Keys match the `formKey` the site posts. */
export const FORM_CATALOG: FormDef[] = [
  {
    key: 'home-estimate',
    name: 'Home page estimate card',
    page: '/ (home hero)',
    inbox: 'Estimates',
    envKey: 'ESTIMATE_WEBHOOK_URL',
    fields: estimateFields(['Name', 'Phone', 'Email', 'Message'], ['Name', 'Phone', 'Email', 'Message']),
    sample: estimateSample('Home estimate', 'https://glscapesinc.com/', 'Landscaping'),
  },
  {
    key: 'service-estimate',
    name: 'Service page estimate card',
    page: 'Every service page hero',
    inbox: 'Estimates',
    envKey: 'ESTIMATE_WEBHOOK_URL',
    fields: estimateFields(['Name', 'Phone', 'Email', 'Message'], ['Name', 'Phone', 'Email', 'Message']),
    sample: estimateSample('Pavers service estimate', 'https://glscapesinc.com/pavers-service/', 'Pavers'),
  },
  {
    key: 'get-a-estimate',
    name: 'Free estimate page',
    page: '/get-a-estimate/',
    inbox: 'Estimates',
    envKey: 'ESTIMATE_WEBHOOK_URL',
    fields: estimateFields(
      ['First name', 'Last name', 'Email', 'Phone', 'Address', 'Location type', 'Contact method', 'Project', 'Comments', 'Consent'],
      ['Email', 'Phone', 'Address', 'Location type', 'Contact method', 'Project', 'Consent'],
    ),
    sample: estimateSample('Get a Estimate', 'https://glscapesinc.com/get-a-estimate/', 'Artificial turf'),
  },
  {
    key: 'contact-us',
    name: 'Contact form',
    page: '/contact-us/ and the FAQ page',
    inbox: 'Messages',
    envKey: 'CONTACT_WEBHOOK_URL',
    fields: estimateFields(
      ['First name', 'Last name', 'Email', 'Phone', 'Address', 'Estimated budget', 'Urgency', 'Comments'],
      ['First name', 'Last name', 'Email', 'Phone', 'Address', 'Estimated budget', 'Urgency'],
    ),
    sample: () =>
      contactPayload({
        ...base,
        firstName: 'Jane',
        lastName: 'Smith',
        address: '123 Main St, Daly City, CA 94015',
        budget: '$2,000 – $3,500',
        urgency: 'Within 1 week',
        message: 'Please call me about a new lawn.',
        pageUrl: 'https://glscapesinc.com/contact-us/',
        createdAt: now(),
      }),
  },
  {
    key: 'newsletter',
    name: 'Newsletter sign-up (footer)',
    page: 'Every page (footer)',
    inbox: 'Form submissions',
    fields: estimateFields(['Email'], ['Email']),
    sample: () => ({
      Email: base.email,
      form_id: 'newsletter',
      form_name: 'Newsletter sign-up',
      'Page URL': base.pageUrl,
      Date: now().toISOString(),
      'Powered by': 'GLScapes Inc. website',
    }),
  },
  {
    key: 'career',
    name: 'Career application',
    page: '/career/',
    inbox: 'Messages (Career)',
    envKey: 'CAREER_WEBHOOK_URL',
    fields: estimateFields(
      ['Full name', 'Phone', 'Email', 'Role', 'CV file', 'Additional message', 'Consent'],
      ['Full name', 'Phone', 'Email', 'Consent'],
    ),
    sample: () =>
      careerPayload({
        ...base,
        fullName: 'Jane Smith',
        position: 'Landscape maintenance',
        message: 'I have five years of experience.',
        attachmentUrl: 'https://glscapesinc.com/uploads/forms/jane-smith-cv.pdf',
        attachmentName: 'jane-smith-cv.pdf',
        pageUrl: 'https://glscapesinc.com/career/',
        createdAt: now(),
      }),
  },
  {
    key: 'booking',
    name: 'Booking request',
    page: '/book-now/ (GoHighLevel calendar)',
    inbox: 'Bookings',
    envKey: 'BOOKING_WEBHOOK_URL',
    external: true,
    fields: estimateFields(['Name', 'Email', 'Phone', 'Date', 'Time'], ['Name', 'Email', 'Phone']),
    sample: () =>
      bookingPayload({
        ...base,
        name: 'Jane Smith',
        address: '123 Main St, Daly City, CA 94015',
        serviceType: 'Landscaping',
        preferredDate: now(),
        preferredTime: '10:00 AM',
        message: 'Morning visits work best.',
        pageUrl: 'https://glscapesinc.com/book-now/',
        createdAt: now(),
      }),
  },
];

export const findForm = (key: string) => FORM_CATALOG.find((form) => form.key === key);
