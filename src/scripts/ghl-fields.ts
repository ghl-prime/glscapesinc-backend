/**
 * GoHighLevel custom fields used by the website lead sync.
 *
 *   npm run ghl:fields            report: which website fields match an existing CRM field, which are missing
 *   npm run ghl:fields -- --create also create the missing ones (the server does this on its own at the first lead)
 *
 * Needs GHL_PRT (scopes: contacts.readonly/write, locations/customFields.readonly/write) and GHL_LOCATION_ID.
 */
import { env } from '@/config/env.js';
import { type FieldMap, LEAD_FIELDS, syncCustomFields } from '@/services/ghl/custom-fields.js';

const create = process.argv.includes('--create');

// process.exitCode (not process.exit) lets open fetch sockets close first; exiting mid-close crashes libuv on Windows.
const main = async () => {
  if (!env.GHL_PRT || !env.GHL_LOCATION_ID) {
    console.error('GHL_PRT and GHL_LOCATION_ID must be set in .env');
    process.exitCode = 1;
    return;
  }
  const map = await syncCustomFields({ create });
  if (!map.available) {
    console.error(`Could not read the CRM custom fields.\n${map.reason ?? ''}`);
    process.exitCode = 1;
    return;
  }
  report(map);
};

const report = (map: FieldMap) => {
  const rows = LEAD_FIELDS.map((def) => {
    const field = map.fields[def.key];
    return {
      website: def.name,
      crmField: field ? field.name : '-',
      fieldKey: field?.fieldKey ?? '-',
      type: field?.dataType ?? def.dataType,
      status: field ? (field.created ? 'created' : 'existing') : create ? 'NOT CREATED' : 'missing',
    };
  });
  console.table(rows);

  const missing = rows.filter((row) => row.status !== 'existing' && row.status !== 'created').length;
  if (map.reason) console.warn(map.reason);
  console.log(
    missing
      ? `${missing} field(s) have no CRM field yet.${create ? '' : ' Run with --create to add them.'}`
      : 'Every website field has a CRM field.',
  );
};

await main();
