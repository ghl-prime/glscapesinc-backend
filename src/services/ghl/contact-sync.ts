import { env } from '@/config/env.js';
import { logger } from '@/core/logger.js';

import { GhlError, ghl, ghlCrmEnabled, locationId } from './client.js';
import {
  type FieldMap,
  type LeadFieldKey,
  coerceValue,
  fieldDef,
  getFieldMap,
  resetFieldMap,
} from './custom-fields.js';
import {
  type CrmLead,
  FORM_TAGS,
  leadFieldValues,
  leadNote,
  leadTags,
  splitAddress,
  toE164,
} from './lead.js';
import { onlyExistingTags } from './tags.js';

/**
 * Website lead -> GoHighLevel contact, straight through the API (no webhook):
 *   1. look the person up by email, then by phone (GET /contacts/search/duplicate);
 *   2. found: update the contact (PUT /contacts/:id) - new answers win, empty answers never blank a CRM field, and the
 *      email / phone that matched are never swapped for different ones; not found: create it (POST /contacts/);
 *   3. add tags (POST /contacts/:id/tags, so existing tags stay) and a note with the full submission.
 * Custom fields are matched to the location's existing fields first and created only when missing (custom-fields.ts).
 */
export interface CrmSyncResult {
  status: 'created' | 'updated' | 'failed' | 'skipped';
  contactId?: string;
  matchedBy?: 'email' | 'phone' | 'duplicate-rule';
  fieldsSet?: number;
  warnings?: string[];
  error?: string;
  syncedAt: Date;
}

interface GhlContact {
  id: string;
  email?: string | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

type CustomFieldInput = { id: string; key?: string; field_value: string | string[] };

const findDuplicate = async (query: { email: string } | { number: string }): Promise<GhlContact | null> => {
  const params = new URLSearchParams({ locationId: locationId(), ...query });
  return (
    (await ghl<{ contact?: GhlContact | null }>('GET', `/contacts/search/duplicate?${params.toString()}`))
      .contact ?? null
  );
};

/** Email first (the stronger identifier), then phone. */
export const findExistingContact = async (
  email?: string,
  phone?: string,
): Promise<{ contact: GhlContact; matchedBy: 'email' | 'phone' } | null> => {
  if (email) {
    const contact = await findDuplicate({ email });
    if (contact) return { contact, matchedBy: 'email' };
  }
  if (phone) {
    const contact = await findDuplicate({ number: phone });
    if (contact) return { contact, matchedBy: 'phone' };
  }
  return null;
};

/** Our values as GHL customFields entries; values a field cannot hold are skipped. */
export const customFieldInputs = (
  map: FieldMap,
  values: Partial<Record<LeadFieldKey, string>>,
  mode: 'create' | 'update' = 'create',
): CustomFieldInput[] =>
  Object.entries(values).flatMap(([key, value]) => {
    const field = map.fields[key as LeadFieldKey];
    if (!field || !value) return [];
    // e.g. "Lead Source" and "Project Status": an existing contact keeps the value it already has.
    if (mode === 'update' && fieldDef(key as LeadFieldKey)?.createOnly) return [];
    const fieldValue = coerceValue(field, value);
    return fieldValue === undefined
      ? []
      : [{ id: field.id, ...(field.fieldKey ? { key: field.fieldKey } : {}), field_value: fieldValue }];
  });

const withoutEmpty = <T extends Record<string, unknown>>(record: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  ) as Partial<T>;

const sameDigits = (a?: string | null, b?: string | null) => {
  const left = (a ?? '').replace(/\D/g, '').slice(-10);
  return left !== '' && left === (b ?? '').replace(/\D/g, '').slice(-10);
};

/** Name and address: written on create and update (a blank answer leaves the CRM value alone). */
const profileFields = (lead: CrmLead) =>
  withoutEmpty({
    firstName: lead.firstName?.trim(),
    lastName: lead.lastName?.trim(),
    ...(splitAddress(lead.address) ?? {}),
  });

/** A 400/422 that names custom fields: retry once without them (e.g. a field was deleted in GHL since it was read). */
const customFieldRejected = (error: unknown) =>
  error instanceof GhlError &&
  (error.status === 400 || error.status === 422) &&
  /custom/i.test(error.message);

const duplicateContactId = (error: unknown): string | undefined => {
  if (!(error instanceof GhlError) || error.status !== 400) return undefined;
  const meta = (error.body as { meta?: { contactId?: unknown } } | null)?.meta;
  return typeof meta?.contactId === 'string' ? meta.contactId : undefined;
};

const sendWithFields = async (
  send: (body: Record<string, unknown>) => Promise<{ contact?: { id?: string } }>,
  body: Record<string, unknown>,
  customFields: CustomFieldInput[],
  warnings: string[],
) => {
  try {
    return await send(customFields.length ? { ...body, customFields } : body);
  } catch (error) {
    if (!customFields.length || !customFieldRejected(error)) throw error;
    resetFieldMap();
    warnings.push(`Custom fields were rejected and left out: ${(error as Error).message}`);
    return send(body);
  }
};

const updateContact = (
  id: string,
  body: Record<string, unknown>,
  customFields: CustomFieldInput[],
  warnings: string[],
) => sendWithFields((payload) => ghl('PUT', `/contacts/${id}`, payload), body, customFields, warnings);

/**
 * GHL's "Contact Tag added" trigger fires only when a contact gets a tag it did not have. A returning lead already has
 * its form's tag ("get an estimation form", ...), so re-adding it alone would start no workflow. Taking that one tag
 * off first makes the add that follows a real "tag added", and the form's workflow runs on every submission.
 * Other tags (e.g. website_new_lead) are left alone. Set GHL_RETRIGGER_FORM_TAG=false to turn this off.
 */
const retriggerFormTag = async (contactId: string, formKey: string, tags: string[], warnings: string[]) => {
  const formTag = FORM_TAGS[formKey]?.toLowerCase();
  const crmSpelling = formTag && tags.find((tag) => tag.toLowerCase() === formTag);
  if (!env.GHL_RETRIGGER_FORM_TAG || !crmSpelling) return;
  await ghl('DELETE', `/contacts/${contactId}/tags`, { tags: [crmSpelling] }).catch((error: unknown) =>
    warnings.push(
      `Form tag not re-added, workflows may not start again: ${error instanceof Error ? error.message : String(error)}`,
    ),
  );
};

/** Creates or updates the CRM contact for one lead. Never throws: failures come back as `status: 'failed'`. */
export const syncLeadToGhl = async (lead: CrmLead): Promise<CrmSyncResult> => {
  const syncedAt = new Date();
  if (!ghlCrmEnabled()) return { status: 'skipped', syncedAt };
  const email = lead.email?.trim().toLowerCase() || undefined;
  const phone = toE164(lead.phone);
  if (!email && !phone)
    return { status: 'skipped', error: 'No email or phone to match a contact on', syncedAt };

  const warnings: string[] = [];
  try {
    const [fieldMap, existing] = await Promise.all([getFieldMap(), findExistingContact(email, phone)]);
    if (fieldMap.reason) warnings.push(fieldMap.reason);
    const values = leadFieldValues(lead);
    const customFields = customFieldInputs(fieldMap, values);
    const updateFields = customFieldInputs(fieldMap, values, 'update');
    // Only tags that already exist in the CRM (e.g. "contact us form", "website_new_lead"); never a new one.
    const { tags, dropped } = await onlyExistingTags(leadTags(lead));
    if (dropped.length) warnings.push(`Tags not in the CRM, not added: ${dropped.join(', ')}`);
    const noteExtra: string[] = [];

    let contactId: string;
    let status: CrmSyncResult['status'];
    let matchedBy: CrmSyncResult['matchedBy'];

    if (existing) {
      const current = existing.contact;
      const body: Record<string, unknown> = { ...profileFields(lead) };
      // Identifiers fill gaps only; a different one is recorded in the note instead of overwriting the contact's.
      if (email && !current.email) body.email = email;
      else if (email && current.email?.toLowerCase() !== email)
        noteExtra.push(`Email given on this form: ${email}`);
      if (phone && !current.phone) body.phone = phone;
      else if (phone && !sameDigits(current.phone, phone))
        noteExtra.push(`Phone given on this form: ${phone}`);
      await updateContact(current.id, body, updateFields, warnings);
      contactId = current.id;
      status = 'updated';
      matchedBy = existing.matchedBy;
    } else {
      const body = withoutEmpty({
        locationId: locationId(),
        ...profileFields(lead),
        email,
        phone,
        source: env.GHL_CONTACT_SOURCE,
        tags,
      });
      try {
        const created = await sendWithFields(
          (payload) => ghl('POST', '/contacts/', payload),
          body,
          customFields,
          warnings,
        );
        if (!created.contact?.id) throw new Error('GoHighLevel created a contact but returned no id');
        contactId = created.contact.id;
        status = 'created';
      } catch (error) {
        // The location's duplicate rules found a match the search did not (e.g. a phone stored another way).
        const duplicate = duplicateContactId(error);
        if (!duplicate) throw error;
        const {
          locationId: _location,
          tags: _tags,
          source: _source,
          email: _email,
          phone: _phone,
          ...update
        } = body;
        await updateContact(duplicate, update, updateFields, warnings);
        contactId = duplicate;
        status = 'updated';
        matchedBy = 'duplicate-rule';
      }
    }

    await ghl('POST', `/contacts/${contactId}/notes`, { body: leadNote(lead, noteExtra) }).catch(
      (error: unknown) =>
        warnings.push(`Note not added: ${error instanceof Error ? error.message : String(error)}`),
    );
    // Tags are added (not replaced) so the contact keeps the ones it already had. They go last, after the fields and
    // the note, so a workflow they start reads this submission's answers.
    if (status === 'updated' && tags.length) {
      await retriggerFormTag(contactId, lead.formKey, tags, warnings);
      await ghl('POST', `/contacts/${contactId}/tags`, { tags }).catch((error: unknown) =>
        warnings.push(`Tags not added: ${error instanceof Error ? error.message : String(error)}`),
      );
    }

    logger.info(
      { formKey: lead.formKey, contactId, status, matchedBy, customFields: customFields.length },
      'Lead synced to GoHighLevel',
    );
    return {
      status,
      contactId,
      ...(matchedBy ? { matchedBy } : {}),
      fieldsSet: status === 'created' ? customFields.length : updateFields.length,
      ...(warnings.length ? { warnings } : {}),
      syncedAt,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn({ err: error, formKey: lead.formKey }, 'GoHighLevel lead sync failed');
    return {
      status: 'failed',
      error: message.slice(0, 500),
      ...(warnings.length ? { warnings } : {}),
      syncedAt,
    };
  }
};
