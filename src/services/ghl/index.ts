import { logger } from '@/core/logger.js';

import { ghlCrmEnabled } from './client.js';
import { type CrmSyncResult, syncLeadToGhl } from './contact-sync.js';
import type { CrmLead } from './lead.js';

export { ghlCrmEnabled } from './client.js';
export { type CrmSyncResult, syncLeadToGhl } from './contact-sync.js';
export { type CrmLead, leadFromAnswers, splitName } from './lead.js';

/**
 * Sends a lead to GoHighLevel after the response has gone out (the visitor never waits on the CRM), then stores the
 * outcome on the submission with `record` (e.g. `crm` on the inbox document). Does nothing when the sync is off.
 */
export const queueCrmSync = (lead: CrmLead, record: (result: CrmSyncResult) => Promise<unknown>): void => {
  if (!ghlCrmEnabled()) return;
  void syncLeadToGhl(lead)
    .then(record)
    .catch((error: unknown) => {
      logger.warn({ err: error, formKey: lead.formKey }, 'Could not record the CRM sync result');
    });
};
