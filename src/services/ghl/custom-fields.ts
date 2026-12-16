import { env } from '@/config/env.js';
import { logger } from '@/core/logger.js';

import { GhlError, ghl, locationId } from './client.js';

/**
 * The contact custom fields the website fills in GoHighLevel. Before anything is created, the location's existing
 * contact fields are read and matched: first by exact field key (the fields the old GHL website forms used, e.g.
 * `contact.what_type_of_project_is_this`), then by name or alias. Only fields with no match are created, and fields
 * marked `create: false` are filled only when they already exist. Values are coerced to the real field type (dropdown
 * options, dates, numbers); a value a field cannot take is skipped rather than failing the sync.
 */
export type LeadFieldKey =
  | 'leadSourceOption'
  | 'leadSource'
  | 'trafficChannel'
  | 'formName'
  | 'pageUrl'
  | 'landingPage'
  | 'referrer'
  | 'utmSource'
  | 'utmMedium'
  | 'utmCampaign'
  | 'utmTerm'
  | 'utmContent'
  | 'gclid'
  | 'fbclid'
  | 'ipAddress'
  | 'userAgent'
  | 'device'
  | 'submissionId'
  | 'submittedAt'
  | 'projectStatus'
  | 'serviceType'
  | 'locationType'
  | 'contactMethod'
  | 'budget'
  | 'timeline'
  | 'message'
  | 'contactComments'
  | 'estimateComments'
  | 'careerMessage'
  | 'smsConsent'
  | 'attachmentUrl'
  | 'position'
  | 'experience'
  | 'cvUrl'
  | 'preferredDate'
  | 'preferredTime'
  | 'formAnswers';

type CreatableType = 'TEXT' | 'LARGE_TEXT' | 'DATE';

export interface LeadFieldDef {
  key: LeadFieldKey;
  /** Name shown in GHL (and the name a missing field is created with). */
  name: string;
  dataType: CreatableType;
  /** Exact GHL field keys to use when they exist (checked before any name). */
  fieldKeys?: string[];
  /** Other names an existing CRM field may have for the same thing. */
  aliases?: string[];
  /** false: fill the field only if it already exists in the CRM, never create it. */
  create?: boolean;
  /** Set on new contacts only; an existing contact keeps its value (e.g. its original lead source). */
  createOnly?: boolean;
}

export const LEAD_FIELDS: readonly LeadFieldDef[] = [
  // Where the lead came from
  {
    key: 'leadSourceOption',
    name: 'Lead Source',
    dataType: 'TEXT',
    fieldKeys: ['contact.lead_source'],
    create: false,
    createOnly: true,
  },
  { key: 'leadSource', name: 'Lead Source Detail', dataType: 'TEXT', aliases: ['Website Lead Source'] },
  {
    key: 'trafficChannel',
    name: 'Traffic Channel',
    dataType: 'TEXT',
    aliases: ['Lead Channel', 'Marketing Channel'],
  },
  {
    key: 'formName',
    name: 'Website Form',
    dataType: 'TEXT',
    aliases: ['Form Name', 'Lead Form', 'Website Form Name'],
  },
  {
    key: 'pageUrl',
    name: 'Page URL',
    dataType: 'TEXT',
    fieldKeys: ['contact.page_link'],
    aliases: ['Page Link', 'Submission Page', 'Form Page URL', 'Conversion Page'],
  },
  { key: 'landingPage', name: 'Landing Page URL', dataType: 'TEXT', aliases: ['Landing Page', 'First Page'] },
  {
    key: 'referrer',
    name: 'Referrer URL',
    dataType: 'TEXT',
    aliases: ['Referrer', 'Referring URL', 'Referral URL'],
  },
  { key: 'utmSource', name: 'UTM Source', dataType: 'TEXT' },
  { key: 'utmMedium', name: 'UTM Medium', dataType: 'TEXT' },
  { key: 'utmCampaign', name: 'UTM Campaign', dataType: 'TEXT' },
  { key: 'utmTerm', name: 'UTM Term', dataType: 'TEXT', aliases: ['UTM Keyword'] },
  { key: 'utmContent', name: 'UTM Content', dataType: 'TEXT' },
  // GHL has a built-in GCLID (contact.gclid): never create our own; fill it only when the CRM exposes it as a field.
  {
    key: 'gclid',
    name: 'GCLID',
    dataType: 'TEXT',
    fieldKeys: ['contact.gclid', 'contact.google_click_id_gclid'],
    aliases: ['Google Click ID'],
    create: false,
  },
  { key: 'fbclid', name: 'FBCLID', dataType: 'TEXT', aliases: ['Facebook Click ID'] },
  { key: 'ipAddress', name: 'IP Address', dataType: 'TEXT', aliases: ['IP'] },
  { key: 'userAgent', name: 'User Agent', dataType: 'LARGE_TEXT', aliases: ['Browser User Agent'] },
  { key: 'device', name: 'Device', dataType: 'TEXT', aliases: ['Device Type', 'Device Browser'] },
  { key: 'submissionId', name: 'Website Submission ID', dataType: 'TEXT', aliases: ['Submission ID'] },
  {
    key: 'submittedAt',
    name: 'Last Website Submission',
    dataType: 'DATE',
    aliases: ['Last Form Submission', 'Last Form Submission Date', 'Submission Date'],
  },
  {
    key: 'projectStatus',
    name: 'Project Status',
    dataType: 'TEXT',
    fieldKeys: ['contact.project_status'],
    create: false,
    createOnly: true,
  },
  // What the visitor asked for: the fields of the old GHL website forms (same dropdown options as the website)
  {
    key: 'serviceType',
    name: 'Service Type',
    dataType: 'TEXT',
    fieldKeys: ['contact.what_type_of_project_is_this'],
    aliases: ['What type of project is this?', 'Type of Project', 'Service Needed', 'Required Service'],
  },
  {
    key: 'locationType',
    name: 'Location Type',
    dataType: 'TEXT',
    fieldKeys: ['contact.what_type_of_location'],
    aliases: ['What type of location?', 'Property Type', 'Type of Location'],
  },
  {
    key: 'contactMethod',
    name: 'Preferred Contact Method',
    dataType: 'TEXT',
    fieldKeys: ['contact.how_can_we_contact_you'],
    aliases: ['How can we contact you?', 'Contact Method', 'Preferred Method of Contact'],
  },
  {
    key: 'budget',
    name: 'Estimated Budget',
    dataType: 'TEXT',
    fieldKeys: ['contact.could_you_please_select_your_estimated_budget'],
    aliases: ['Could you please select your estimated budget?', 'Budget', 'Project Budget'],
  },
  {
    key: 'timeline',
    name: 'Project Timeline',
    dataType: 'TEXT',
    fieldKeys: ['contact.how_soon_do_you_need_this_service'],
    aliases: ['How soon do you need this service?', 'Urgency', 'Timeline'],
  },
  // The visitor's message: the generic "Message" field, plus the field the old form of the same kind used
  {
    key: 'message',
    name: 'Message',
    dataType: 'LARGE_TEXT',
    fieldKeys: ['contact.message'],
    aliases: ['Project Details'],
  },
  {
    key: 'contactComments',
    name: 'Comments',
    dataType: 'LARGE_TEXT',
    fieldKeys: ['contact.comments'],
    create: false,
  },
  {
    key: 'estimateComments',
    name: 'Comments (estimate)',
    dataType: 'LARGE_TEXT',
    fieldKeys: ['contact.comments_estimate'],
    create: false,
  },
  {
    key: 'careerMessage',
    name: 'Additional message',
    dataType: 'LARGE_TEXT',
    fieldKeys: ['contact.additional_message'],
    create: false,
  },
  {
    key: 'smsConsent',
    name: 'SMS Consent',
    dataType: 'TEXT',
    aliases: ['SMS Opt In', 'SMS Opt-In'],
  },
  {
    key: 'attachmentUrl',
    name: 'Attachment URL',
    dataType: 'TEXT',
    aliases: ['Attachment', 'Uploaded File'],
  },
  // Career applications
  {
    key: 'position',
    name: 'Position Applied For',
    dataType: 'TEXT',
    fieldKeys: ['contact.select_your_role'],
    aliases: ['Select your Role', 'Position', 'Job Position'],
  },
  {
    key: 'experience',
    name: 'Work Experience',
    dataType: 'LARGE_TEXT',
    aliases: ['Experience', 'Years of Experience'],
  },
  // "Update your CV" in the CRM is a file-upload field, which an API value cannot fill: the CV link gets its own field.
  { key: 'cvUrl', name: 'Resume URL', dataType: 'TEXT', aliases: ['CV URL', 'Resume Link'] },
  // Booking requests
  {
    key: 'preferredDate',
    name: 'Preferred Date',
    dataType: 'DATE',
    aliases: ['Appointment Date', 'Requested Date'],
  },
  {
    key: 'preferredTime',
    name: 'Preferred Time',
    dataType: 'TEXT',
    aliases: ['Appointment Time', 'Requested Time'],
  },
  // Everything the visitor typed, including fields added to a form later
  {
    key: 'formAnswers',
    name: 'Website Form Answers',
    dataType: 'LARGE_TEXT',
    aliases: ['Form Answers', 'Form Submission'],
  },
];

export const fieldDef = (key: LeadFieldKey) => LEAD_FIELDS.find((def) => def.key === key);

interface GhlCustomField {
  id: string;
  name: string;
  fieldKey?: string;
  dataType?: string;
  model?: string;
  picklistOptions?: string[];
}

export interface ResolvedField {
  id: string;
  fieldKey: string;
  name: string;
  dataType: string;
  options: string[];
  /** Created by the website (true) or matched to a field that already existed (false). */
  created: boolean;
}

export interface FieldMap {
  /** False when the custom fields could not be read (usually a missing token scope). */
  available: boolean;
  reason?: string;
  fields: Partial<Record<LeadFieldKey, ResolvedField>>;
  /** Our fields that have no CRM field (not found and not created). */
  missing: LeadFieldKey[];
}

/** "contact.project_type", "Project Type", "project-type" all become "projecttype". */
export const normaliseName = (value: string) =>
  value
    .toLowerCase()
    .replace(/^contact\./, '')
    .replace(/[^a-z0-9]/g, '');

const resolved = (field: GhlCustomField, created: boolean): ResolvedField => ({
  id: field.id,
  fieldKey: field.fieldKey ?? '',
  name: field.name,
  dataType: (field.dataType ?? 'TEXT').toUpperCase(),
  options: field.picklistOptions ?? [],
  created,
});

/** Pairs our definitions with existing CRM fields. A CRM field is used for at most one definition. */
export const matchFields = (
  defs: readonly LeadFieldDef[],
  existing: readonly GhlCustomField[],
): { fields: Partial<Record<LeadFieldKey, ResolvedField>>; unmatched: LeadFieldDef[] } => {
  const used = new Set<string>();
  const fields: Partial<Record<LeadFieldKey, ResolvedField>> = {};
  const unmatched: LeadFieldDef[] = [];
  const index = existing
    .filter((field) => !field.model || field.model === 'contact')
    .map((field) => ({
      field,
      keys: new Set([normaliseName(field.name), normaliseName(field.fieldKey ?? '')]),
    }));
  const take = (def: LeadFieldDef, hit: GhlCustomField | undefined) => {
    if (!hit) return false;
    used.add(hit.id);
    fields[def.key] = resolved(hit, false);
    return true;
  };
  // Pass 1, every definition: exact field keys, so a name match can never take a field another definition names.
  for (const def of defs) {
    for (const fieldKey of def.fieldKeys ?? []) {
      if (
        take(
          def,
          index.find((entry) => !used.has(entry.field.id) && entry.field.fieldKey === fieldKey)?.field,
        )
      )
        break;
    }
  }
  // Pass 2: names and aliases. Our own name (also what we would create) wins over an alias.
  for (const def of defs) {
    if (fields[def.key]) continue;
    const candidates = [def.name, ...(def.aliases ?? [])].map(normaliseName);
    let matched = false;
    for (const candidate of candidates) {
      matched = take(
        def,
        index.find((entry) => !used.has(entry.field.id) && entry.keys.has(candidate))?.field,
      );
      if (matched) break;
    }
    if (!matched) unmatched.push(def);
  }
  return { fields, unmatched };
};

const listContactFields = async () =>
  (
    await ghl<{ customFields?: GhlCustomField[] }>(
      'GET',
      `/locations/${locationId()}/customFields?model=contact`,
    )
  ).customFields ?? [];

/** "Lead Source Detail" -> "contact.lead_source_detail" (GHL's own key format). */
export const fieldKeyFor = (name: string) =>
  `contact.${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')}`;

/**
 * Id of the contact custom-field folder the website's fields are created in (GHL_CUSTOM_FIELD_FOLDER, default
 * "Website Lead Info"), created when missing. Undefined when folders are off or unavailable: fields then go to the
 * default group.
 */
const fieldFolderId = async (): Promise<string | undefined> => {
  const name = env.GHL_CUSTOM_FIELD_FOLDER;
  if (!name) return undefined;
  try {
    const { folders = [] } = await ghl<{ folders?: { id: string; name: string }[] }>(
      'GET',
      `/custom-fields/object-key/contact?locationId=${locationId()}`,
    );
    const found = folders.find((folder) => normaliseName(folder.name) === normaliseName(name));
    if (found) return found.id;
    const created = await ghl<{ folder?: { id?: string } }>('POST', '/custom-fields/folder', {
      objectKey: 'contact',
      name,
      locationId: locationId(),
    });
    if (created.folder?.id) logger.info({ folder: name }, 'Created GoHighLevel custom field folder');
    return created.folder?.id;
  } catch (error) {
    logger.warn(
      { err: error, folder: name },
      'GoHighLevel custom field folder unavailable; using the default group',
    );
    return undefined;
  }
};

/** Creates a contact field in the website's folder (custom fields API v2), falling back to the plain location API. */
const createField = async (
  def: LeadFieldDef,
  folderId: string | undefined,
): Promise<GhlCustomField | undefined> => {
  if (folderId) {
    try {
      const { field } = await ghl<{ field?: GhlCustomField }>('POST', '/custom-fields/', {
        locationId: locationId(),
        name: def.name,
        dataType: def.dataType,
        objectKey: 'contact',
        fieldKey: fieldKeyFor(def.name),
        parentId: folderId,
        showInForms: true,
      });
      if (field?.id) return field;
    } catch (error) {
      if (error instanceof GhlError && error.missingScope) throw error;
      logger.warn(
        { err: error, field: def.name },
        'Could not create the field in its folder; trying the default group',
      );
    }
  }
  return (
    await ghl<{ customField?: GhlCustomField }>('POST', `/locations/${locationId()}/customFields`, {
      name: def.name,
      dataType: def.dataType,
      model: 'contact',
    })
  ).customField;
};

/** Reads the CRM fields, creates the missing ones (when allowed) and returns the mapping. Never throws. */
export const syncCustomFields = async (options: { create?: boolean } = {}): Promise<FieldMap> => {
  const create = options.create ?? env.GHL_CREATE_CUSTOM_FIELDS;
  let existing: GhlCustomField[];
  try {
    existing = await listContactFields();
  } catch (error) {
    const reason =
      error instanceof GhlError && error.missingScope
        ? 'The GHL private integration token cannot read custom fields: add the scopes locations/customFields.readonly and locations/customFields.write.'
        : error instanceof Error
          ? error.message
          : String(error);
    return { available: false, reason, fields: {}, missing: LEAD_FIELDS.map((def) => def.key) };
  }

  const { fields, unmatched } = matchFields(LEAD_FIELDS, existing);
  const missing: LeadFieldKey[] = [];
  let createBlocked: string | undefined;
  let folder: Promise<string | undefined> | undefined;
  for (const def of unmatched) {
    if (!create || createBlocked || def.create === false) {
      missing.push(def.key);
      continue;
    }
    try {
      folder ??= fieldFolderId();
      const field = await createField(def, await folder);
      if (field?.id) {
        fields[def.key] = resolved({ dataType: def.dataType, ...field }, true);
        logger.info({ field: def.name, fieldKey: field.fieldKey }, 'Created GoHighLevel custom field');
      } else missing.push(def.key);
    } catch (error) {
      missing.push(def.key);
      if (error instanceof GhlError && error.missingScope) {
        createBlocked =
          'The GHL token cannot create custom fields: add the scope locations/customFields.write.';
      } else logger.warn({ err: error, field: def.name }, 'Could not create GoHighLevel custom field');
    }
  }
  return { available: true, ...(createBlocked ? { reason: createBlocked } : {}), fields, missing };
};

// ------------------------------------------------------------------------------------------- Cache

const CACHE_MS = 10 * 60_000;
let cached: { at: number; map: Promise<FieldMap> } | null = null;
let lastWarned = '';

/** Field mapping for the contact sync, refreshed every 10 minutes (one request in flight at a time). */
export const getFieldMap = async (): Promise<FieldMap> => {
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    cached = { at: Date.now(), map: syncCustomFields() };
  }
  const map = await cached.map;
  if (map.reason && map.reason !== lastWarned) {
    lastWarned = map.reason;
    logger.warn({ reason: map.reason, missing: map.missing }, 'GoHighLevel custom fields are incomplete');
  }
  return map;
};

/** Forget the cached mapping (e.g. after a field was deleted in GHL). */
export const resetFieldMap = () => {
  cached = null;
};

// ------------------------------------------------------------------------------------------- Values

const isoDay = (value: string): string | undefined => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
};

/** The value in the shape the field takes, or undefined when the field cannot hold it. */
export const coerceValue = (
  field: Pick<ResolvedField, 'dataType' | 'options'>,
  raw: string,
): string | string[] | undefined => {
  const value = raw.trim();
  if (!value) return undefined;
  const option = () => field.options.find((item) => normaliseName(item) === normaliseName(value));
  switch (field.dataType) {
    case 'TEXT':
    case 'LARGE_TEXT':
    case 'PHONE':
    case 'EMAIL':
      return value;
    case 'DATE':
      return isoDay(value);
    case 'NUMERICAL':
    case 'FLOAT':
    case 'MONETORY': {
      const plain = value.replace(/[$,\s]/g, '');
      return /^-?\d+(\.\d+)?$/.test(plain) ? plain : undefined;
    }
    case 'SINGLE_OPTIONS':
    case 'RADIO':
      return option();
    case 'MULTIPLE_OPTIONS':
    case 'CHECKBOX': {
      const hit = option();
      return hit ? [hit] : undefined;
    }
    default:
      // FILE_UPLOAD, SIGNATURE, TEXTBOX_LIST, ...: not something a website answer can fill.
      return undefined;
  }
};
