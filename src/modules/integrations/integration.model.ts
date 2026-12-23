import { type InferSchemaType, Schema, model } from 'mongoose';

/**
 * Dashboard-managed integrations (Settings -> Leads / Email): outgoing mail server, who is emailed about new leads, the
 * customer confirmation email and the CRM webhook. One document with key `integrations`. Secrets are stored encrypted.
 * Anything left empty falls back to the environment variables (MAIL_*, SMTP_*, NOTIFY_EMAIL, *_WEBHOOK_URL).
 */
const integrationSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'integrations' },
    mail: {
      provider: { type: String, enum: ['none', 'smtp', 'gmail', 'sendgrid'], default: 'none' },
      host: { type: String, default: '' },
      port: { type: Number, default: 587 },
      secure: { type: Boolean, default: false },
      /** Skip the TLS certificate check (only for an SMTP server with a self-signed certificate). */
      allowSelfSigned: { type: Boolean, default: false },
      user: { type: String, default: '' },
      passEnc: { type: String, default: '' },
      sendgridKeyEnc: { type: String, default: '' },
      fromEmail: { type: String, default: '' },
      fromName: { type: String, default: '' },
    },
    leads: {
      teamEnabled: { type: Boolean, default: true },
      customerEnabled: { type: Boolean, default: false },
      to: { type: [String], default: [] },
      cc: { type: [String], default: [] },
    },
    customerEmail: {
      subject: { type: String, default: 'We received your request' },
      heading: { type: String, default: 'Thanks, {{name}}!' },
      message: {
        type: String,
        default:
          'We received your request and a member of our team will contact you shortly. If it is urgent, call us at {{phone}}.',
      },
    },
    webhook: {
      enabled: { type: Boolean, default: false },
      url: { type: String, default: '' },
      secretEnc: { type: String, default: '' },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false, minimize: false },
);

export type IntegrationRecord = InferSchemaType<typeof integrationSchema>;
export const Integration = model('Integration', integrationSchema);
