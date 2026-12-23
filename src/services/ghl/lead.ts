import { env } from '@/config/env.js';
import type { Attribution, RequestMeta } from '@/core/submissions.js';
import {
  type Channel,
  browserFamily,
  classifySource,
  deviceType,
  hostOf,
  osFamily,
} from '@/modules/analytics/analytics.classify.js';

import { type LeadFieldKey, normaliseName } from './custom-fields.js';

/**
 * One website lead in CRM terms, whatever form it came from. Pure helpers only (no I/O), so the mapping from website
 * answers to GoHighLevel contact fields is unit-tested directly.
 */
export type LeadDetailKey =
  | 'serviceType'
  | 'locationType'
  | 'contactMethod'
  | 'budget'
  | 'timeline'
  | 'message'
  | 'smsConsent'
  | 'attachmentUrl'
  | 'position'
  | 'experience'
  | 'cvUrl'
  | 'preferredDate'
  | 'preferredTime';

export interface CrmLead {
  formKey: string;
  formName: string;
  /** Mongo id of the stored submission (links the CRM contact back to the dashboard record). */
  submissionId?: string;
  submittedAt?: Date;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  details: Partial<Record<LeadDetailKey, string | null | undefined>>;
  /** Every question and answer as the visitor saw it. */
  answers: { label: string; value: string }[];
  meta: RequestMeta;
  attribution?: Attribution | null;
  /** Extra tags for this lead (form / service tags are added automatically). */
  tags?: string[];
}

// ------------------------------------------------------------------------------------------- Answers

type AnswerTarget = 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone' | 'address' | LeadDetailKey;

/** Website field ids (normalised) and what they mean. Unknown fields still reach the CRM in "Website Form Answers". */
const ANSWER_KEYS: Record<string, AnswerTarget> = {
  firstname: 'firstName',
  fname: 'firstName',
  lastname: 'lastName',
  lname: 'lastName',
  name: 'fullName',
  fullname: 'fullName',
  email: 'email',
  emailaddress: 'email',
  phone: 'phone',
  phonenumber: 'phone',
  mobile: 'phone',
  address: 'address',
  streetaddress: 'address',
  project: 'serviceType',
  projecttype: 'serviceType',
  service: 'serviceType',
  servicetype: 'serviceType',
  location: 'locationType',
  locationtype: 'locationType',
  propertytype: 'locationType',
  contactmethod: 'contactMethod',
  budget: 'budget',
  estimatedbudget: 'budget',
  urgency: 'timeline',
  timeline: 'timeline',
  comments: 'message',
  message: 'message',
  details: 'message',
  smsconsent: 'smsConsent',
  consent: 'smsConsent',
  position: 'position',
  role: 'position',
  experience: 'experience',
  cvurl: 'cvUrl',
  preferreddate: 'preferredDate',
  date: 'preferredDate',
  preferredtime: 'preferredTime',
  time: 'preferredTime',
};

const YES = /^(yes|true|on|1|y|agree|agreed|checked)$/i;

/** Splits "Jane van Dyke" into first and last name. */
export const splitName = (full?: string | null): { firstName?: string; lastName?: string } => {
  const [first, ...rest] = (full ?? '').trim().split(/\s+/).filter(Boolean);
  return { firstName: first, lastName: rest.join(' ') || undefined };
};

/** Builds a lead from the `{ key, label, value }` answers posted to POST /forms. */
export const leadFromAnswers = (input: {
  formKey: string;
  formName: string;
  answers: { key: string; label: string; value: string }[];
  submissionId?: string;
  submittedAt?: Date;
  attachmentUrl?: string;
  meta: RequestMeta;
  attribution?: Attribution | null;
}): CrmLead => {
  const picked: Partial<Record<AnswerTarget, string>> = {};
  for (const answer of input.answers) {
    const target = ANSWER_KEYS[normaliseName(answer.key)];
    const value = answer.value.trim();
    if (target && value && !picked[target]) picked[target] = value;
  }
  const fromFull = splitName(picked.fullName);
  return {
    formKey: input.formKey,
    formName: input.formName,
    submissionId: input.submissionId,
    submittedAt: input.submittedAt,
    firstName: picked.firstName ?? fromFull.firstName,
    lastName: picked.lastName ?? fromFull.lastName,
    email: picked.email,
    phone: picked.phone,
    address: picked.address,
    details: {
      serviceType: picked.serviceType,
      locationType: picked.locationType,
      contactMethod: picked.contactMethod,
      budget: picked.budget,
      timeline: picked.timeline,
      message: picked.message,
      smsConsent: picked.smsConsent === undefined ? undefined : YES.test(picked.smsConsent) ? 'Yes' : 'No',
      attachmentUrl: input.attachmentUrl,
      position: picked.position,
      experience: picked.experience,
      cvUrl: picked.cvUrl,
      preferredDate: picked.preferredDate,
      preferredTime: picked.preferredTime,
    },
    answers: input.answers.map(({ label, value }) => ({ label, value })),
    meta: input.meta,
    attribution: input.attribution,
  };
};

// ------------------------------------------------------------------------------------------- Contact basics

/** "(415) 555-0123" -> "+14155550123". US numbers without a country code get +1; anything too short is dropped. */
export const toE164 = (raw?: string | null): string | undefined => {
  const text = (raw ?? '').trim();
  const digits = text.replace(/\D/g, '');
  if (text.startsWith('+')) return digits.length >= 8 ? `+${digits}` : undefined;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return digits.length >= 8 ? `+${digits}` : undefined;
};

export interface AddressParts {
  address1?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

const US_STATES: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
};
/** Lowercased state name or code -> two-letter code. Longest names first so "West Virginia" wins over "Virginia". */
const STATE_LOOKUP = Object.entries(US_STATES)
  .flatMap(([code, name]) => [
    [name.toLowerCase(), code],
    [code.toLowerCase(), code],
  ])
  .sort((a, b) => (b[0] ?? '').length - (a[0] ?? '').length) as [string, string][];

const COUNTRY = /(?:^|[\s,]+)(?:u\.?s\.?a\.?|u\.?s\.?|united states(?: of america)?)\.?$/i;
const ZIP = /(?:^|[\s,]+)(\d{5})(?:-\d{4})?$/;
/** A street line ends with a suffix (and maybe a unit): "123 Main St", "45 Oak Ave Apt 2". */
const STREET_END =
  /^(\d+[a-z]?\s+.*?\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pl|place|ter|terrace|cir|circle|hwy|highway|pkwy|parkway|sq|square|trl|trail|loop|row|aly|alley)\.?(?:\s+(?:apt|unit|suite|ste|#)\.?\s*[\w-]+)?)\s+(.+)$/i;

/** Takes a state (name or code) off the end of `text`, if there is one. */
const takeState = (text: string): { rest: string; state?: string } => {
  const lower = text.toLowerCase();
  for (const [key, code] of STATE_LOOKUP) {
    if (lower === key) return { rest: '', state: code };
    if (lower.endsWith(key)) {
      const before = text.slice(0, text.length - key.length);
      // Only a whole word: "Daly City CA" yes, "Glendale" (ends in "le") no.
      if (/[\s,]$/.test(before)) return { rest: before.replace(/[\s,.]+$/, ''), state: code };
    }
  }
  return { rest: text };
};

/**
 * One free-text address box -> the CRM's street / city / state / ZIP fields. Handles what people actually type:
 * "123 Main St, Daly City, CA 94015", "123 Main St Daly City CA 94015", "San Jose, California", "Daly City 94015",
 * "94015". Only the parts it finds are returned, so a partial address never blanks a part the contact already has;
 * text it cannot read stays whole in address1.
 */
export const splitAddress = (raw?: string | null): AddressParts | undefined => {
  const text = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!text) return undefined;

  let rest = text.replace(/[\s,.]+$/, '');
  let foundCountry = false;
  if (COUNTRY.test(rest)) {
    rest = rest.replace(COUNTRY, '').trim();
    foundCountry = true;
  }
  let postalCode: string | undefined;
  const zip = ZIP.exec(rest);
  if (zip?.[1]) {
    postalCode = zip[1];
    rest = rest.slice(0, zip.index).trim();
  }
  const taken = takeState(rest.replace(/[\s,]+$/, ''));
  const state = taken.state;
  rest = taken.rest.trim();

  const us = state || postalCode || foundCountry ? { country: 'US' } : {};
  const extra = { ...(state ? { state } : {}), ...(postalCode ? { postalCode } : {}), ...us };
  if (!rest) return extra;

  const parts = rest
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  // Commas: the last part is the city, everything before it the street.
  if (parts.length >= 2 && (state || postalCode)) {
    return { address1: parts.slice(0, -1).join(', '), city: parts.at(-1), ...extra };
  }
  const single = parts.join(', ');
  // No commas: split after the street suffix ("123 Main St Daly City").
  const street = state || postalCode ? STREET_END.exec(single) : null;
  if (street?.[1] && street[2]) return { address1: street[1], city: street[2], ...extra };
  // No house number with a state or ZIP: it is a city ("San Jose, CA").
  if ((state || postalCode) && !/\d/.test(single)) return { city: single, ...extra };
  return { address1: single, ...extra };
};

// ------------------------------------------------------------------------------------------- Source

/** Hosts of the website itself: a self-referral is not a traffic source. */
const siteHosts = [
  ...new Set(
    [
      env.FRONTEND_URL,
      ...env.CORS_ORIGINS,
      ...env.ANALYTICS_SITE_HOSTS.map((h) => (h.includes('://') ? h : `https://${h}`)),
    ]
      .map((url) => hostOf(url))
      .filter((host): host is string => Boolean(host)),
  ),
];

const CHANNEL_LABEL: Record<Channel, string> = {
  direct: 'Direct',
  internal: 'Direct',
  search: 'Organic Search',
  social: 'Social',
  ai: 'AI Assistant',
  email: 'Email',
  campaign: 'Campaign',
  referral: 'Referral',
};
const PAID_MEDIUM = /^(cpc|ppc|paid|paid[-_ ]?(search|social)|display|cpm|cpv|retargeting|banner)$/i;

/**
 * Human lead source and channel: ad click ids first (Google / Microsoft / Facebook), then UTM tags, then the referrer
 * of the visit (search engine, social network, AI assistant, other site), else Direct.
 */
export const describeSource = (
  attribution?: Attribution | null,
  hosts: readonly string[] = siteHosts,
): { leadSource: string; channel: string } => {
  const a: Attribution = attribution ?? {};
  if (a.gclid || a.gbraid || a.wbraid) return { leadSource: 'Google Ads', channel: 'Paid Search' };
  if (a.msclkid) return { leadSource: 'Microsoft Ads', channel: 'Paid Search' };
  if (a.utmSource) {
    const leadSource = [a.utmSource, a.utmMedium].filter(Boolean).join(' / ');
    if (PAID_MEDIUM.test(a.utmMedium ?? '')) {
      // Which kind of network the paid click came from (the medium alone would only say "campaign").
      const network = classifySource({ utmSource: a.utmSource, siteHosts: hosts }).channel;
      return {
        leadSource,
        channel: network === 'social' ? 'Paid Social' : network === 'search' ? 'Paid Search' : 'Paid',
      };
    }
    const info = classifySource({
      referrer: a.referrer,
      utmSource: a.utmSource,
      utmMedium: a.utmMedium,
      siteHosts: hosts,
    });
    return { leadSource, channel: CHANNEL_LABEL[info.channel] };
  }
  if (a.fbclid) return { leadSource: 'Facebook', channel: 'Social' };
  const info = classifySource({ referrer: a.referrer, siteHosts: hosts });
  const label = CHANNEL_LABEL[info.channel];
  return { leadSource: info.name ? `${label} - ${info.name}` : label, channel: label };
};

export const describeDevice = (userAgent?: string | null): string | undefined => {
  if (!userAgent) return undefined;
  const type = deviceType(null, userAgent);
  return [type.charAt(0).toUpperCase() + type.slice(1), browserFamily(userAgent), osFamily(userAgent)].join(
    ' · ',
  );
};

// ------------------------------------------------------------------------------------------- CRM values

const clean = (value?: string | null) => (value ?? '').trim() || undefined;

const answersText = (lead: CrmLead) =>
  lead.answers
    .filter((answer) => answer.value.trim())
    .map((answer) => `${answer.label}: ${answer.value.trim()}`)
    .join('\n');

/** Value for each of our custom fields (empty ones are left out, so an update never blanks a CRM field). */
export const leadFieldValues = (lead: CrmLead): Partial<Record<LeadFieldKey, string>> => {
  const a: Attribution = lead.attribution ?? {};
  const { leadSource, channel } = describeSource(a);
  const values: Partial<Record<LeadFieldKey, string | undefined>> = {
    leadSource,
    trafficChannel: channel,
    formName: lead.formName,
    pageUrl: clean(lead.meta.pageUrl),
    landingPage: clean(a.landingPage),
    referrer: clean(a.referrer),
    utmSource: clean(a.utmSource),
    utmMedium: clean(a.utmMedium),
    utmCampaign: clean(a.utmCampaign),
    utmTerm: clean(a.utmTerm),
    utmContent: clean(a.utmContent),
    gclid: clean(a.gclid ?? a.gbraid ?? a.wbraid),
    fbclid: clean(a.fbclid),
    ipAddress: clean(lead.meta.ip),
    userAgent: clean(lead.meta.userAgent),
    device: describeDevice(lead.meta.userAgent),
    submissionId: lead.submissionId,
    submittedAt: (lead.submittedAt ?? new Date()).toISOString().slice(0, 10),
    formAnswers: clean(answersText(lead)),
  };
  for (const [key, value] of Object.entries(lead.details)) values[key as LeadDetailKey] = clean(value);
  values.leadSourceOption = leadSourceOption(a);
  values.projectStatus = 'New Lead';
  // The message also goes to the field the old GHL form of the same kind wrote to.
  const formMessageKey = MESSAGE_FIELD_BY_FORM[lead.formKey];
  if (formMessageKey) values[formMessageKey] = values.message;
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value));
};

const MESSAGE_FIELD_BY_FORM: Record<string, LeadFieldKey> = {
  'contact-us': 'contactComments',
  'get-a-estimate': 'estimateComments',
  'home-estimate': 'estimateComments',
  'service-estimate': 'estimateComments',
  career: 'careerMessage',
};

/**
 * Value for the CRM's "Lead Source" dropdown (Website | Google | Facebook | Instagram | Referral | ...): the ad network or
 * search engine / social site the visitor came from when there is one, else "Website".
 */
export const leadSourceOption = (
  attribution?: Attribution | null,
  hosts: readonly string[] = siteHosts,
): string => {
  const a: Attribution = attribution ?? {};
  if (a.gclid || a.gbraid || a.wbraid) return 'Google';
  if (a.fbclid) return 'Facebook';
  const named = `${a.utmSource ?? ''} ${classifySource({ referrer: a.referrer, utmSource: a.utmSource, siteHosts: hosts }).name ?? ''}`;
  if (/instagram|\big\b/i.test(named)) return 'Instagram';
  if (/facebook|\bfb\b|\bmeta\b/i.test(named)) return 'Facebook';
  if (/google/i.test(named)) return 'Google';
  const channel = classifySource({ referrer: a.referrer, siteHosts: hosts }).channel;
  return channel === 'referral' && !a.utmSource ? 'Referral' : 'Website';
};

const tagText = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);

/**
 * The tag each website form's leads get in GHL: the same name as the form's tab in the dashboard's Leads screen
 * (Estimate form / Service form / Contact form / Booking form / Career form; the home page's estimate form gets
 * its own "home estimate form" tag), so the CRM and the dashboard group leads
 * the same way. GHL stores tags in lower case. Only tags that already exist in the CRM are applied (contact-sync.ts).
 */
export const FORM_TAGS: Record<string, string> = {
  'get-a-estimate': 'estimate form',
  'home-estimate': 'home estimate form',
  'service-estimate': 'service form',
  'contact-us': 'contact form',
  booking: 'booking form',
  career: 'career form',
};

/**
 * Configured base tags (default `website_new_lead`), the form's CRM tag and the lead's own tags; lower case, no
 * duplicates. The sync then drops any tag the CRM does not already have (contact-sync.ts), so no new tag is created.
 */
export const leadTags = (lead: CrmLead): string[] => {
  const formTag = FORM_TAGS[lead.formKey];
  return [
    ...new Set(
      [...env.GHL_CONTACT_TAGS, ...(formTag ? [formTag] : []), ...(lead.tags ?? [])]
        .map(tagText)
        .filter(Boolean),
    ),
  ];
};

/** Plain-text contact note: the whole submission, so every lead keeps its own history in the CRM. */
export const leadNote = (lead: CrmLead, extra: string[] = []): string => {
  const values = leadFieldValues(lead);
  const section = (title: string, rows: [string, string | undefined][]) => {
    const lines = rows.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
    return lines.length ? `${title}\n${lines.join('\n')}` : '';
  };
  return [
    `New website submission: ${lead.formName}`,
    `Submitted: ${(lead.submittedAt ?? new Date()).toISOString()}`,
    section('Answers', [
      ...lead.answers.map((answer): [string, string] => [answer.label, answer.value.trim()]),
      ['Attachment', clean(lead.details.attachmentUrl)],
    ]),
    section('Source', [
      ['Lead source', values.leadSource],
      ['Channel', values.trafficChannel],
      ['Page', values.pageUrl],
      ['Landing page', values.landingPage],
      ['Referrer', values.referrer],
      ['UTM source', values.utmSource],
      ['UTM medium', values.utmMedium],
      ['UTM campaign', values.utmCampaign],
      ['UTM term', values.utmTerm],
      ['UTM content', values.utmContent],
      ['GCLID', values.gclid],
      ['FBCLID', values.fbclid],
      ['MSCLKID', clean(lead.attribution?.msclkid)],
    ]),
    section('Visitor', [
      ['IP address', values.ipAddress],
      ['Device', values.device],
      ['User agent', values.userAgent],
      ['Submission ID', values.submissionId],
    ]),
    ...extra,
  ]
    .filter(Boolean)
    .join('\n\n');
};
