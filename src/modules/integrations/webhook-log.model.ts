import { type InferSchemaType, Schema, model } from 'mongoose';

/** One CRM webhook delivery: what was sent, where, and how it went. Kept 30 days. */
const webhookLogSchema = new Schema(
  {
    formKey: { type: String, required: true, index: true },
    formName: { type: String, default: '' },
    leadName: { type: String, default: '' },
    /** `form` = this form's own webhook, `shared` = Settings -> CRM webhook, `env` = server variable. */
    route: { type: String, enum: ['form', 'shared', 'env', 'test'], default: 'shared' },
    host: { type: String, default: '' },
    status: { type: String, enum: ['sent', 'failed'], required: true },
    statusCode: Number,
    error: { type: String, default: '' },
    isTest: { type: Boolean, default: false },
    payload: { type: Schema.Types.Mixed },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 },
  },
  { versionKey: false },
);
webhookLogSchema.index({ formKey: 1, createdAt: -1 });

export type WebhookLogRecord = InferSchemaType<typeof webhookLogSchema>;
export const WebhookLog = model('WebhookLog', webhookLogSchema);
