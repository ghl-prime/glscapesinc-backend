/**
 * The JSON each website form sends to the CRM webhook. One builder per lead type, used by the services that deliver the
 * lead AND by the dashboard (sample payloads), so what the dashboard shows is exactly what is sent.
 */
const SOURCE = 'GLScapes website';
const joinName = (first?: string | null, last?: string | null) => [first, last].filter(Boolean).join(' ');
const day = (value?: Date | string | null) => (value ? new Date(value).toISOString().slice(0, 10) : undefined);

export interface ContactLead {
  firstName: string;
  lastName?: string | null;
  email: string;
  phone: string;
  address?: string | null;
  budget?: string | null;
  urgency?: string | null;
  message?: string | null;
  pageUrl?: string | null;
  createdAt?: Date | string | null;
}
export const contactPayload = (c: ContactLead) => ({
  name: joinName(c.firstName, c.lastName),
  email: c.email,
  phone: c.phone,
  address: c.address,
  budget: c.budget,
  urgency: c.urgency,
  message: c.message,
  pageUrl: c.pageUrl,
  createdAt: c.createdAt,
  source: SOURCE,
});

export interface EstimateLead {
  firstName: string;
  lastName?: string | null;
  email: string;
  phone: string;
  address?: string | null;
  locationType?: string | null;
  contactMethod?: string | null;
  serviceType?: string | null;
  budget?: string | null;
  message?: string | null;
  formName?: string | null;
  attachmentUrl?: string | null;
  pageUrl?: string | null;
  createdAt?: Date | string | null;
}
export const estimatePayload = (e: EstimateLead) => ({
  name: joinName(e.firstName, e.lastName),
  email: e.email,
  phone: e.phone,
  address: e.address,
  locationType: e.locationType,
  contactMethod: e.contactMethod,
  serviceType: e.serviceType,
  budget: e.budget,
  message: e.message,
  form: e.formName,
  attachment: e.attachmentUrl,
  pageUrl: e.pageUrl,
  createdAt: e.createdAt,
  source: SOURCE,
});

export interface BookingLead {
  name: string;
  email: string;
  phone: string;
  address?: string | null;
  serviceType?: string | null;
  preferredDate?: Date | string | null;
  preferredTime?: string | null;
  message?: string | null;
  pageUrl?: string | null;
  createdAt?: Date | string | null;
}
export const bookingPayload = (b: BookingLead) => ({
  name: b.name,
  email: b.email,
  phone: b.phone,
  address: b.address,
  serviceType: b.serviceType,
  preferredDate: day(b.preferredDate),
  preferredTime: b.preferredTime,
  message: b.message,
  pageUrl: b.pageUrl,
  createdAt: b.createdAt,
  source: SOURCE,
});

export interface CareerLead {
  fullName: string;
  email: string;
  phone: string;
  position?: string | null;
  experience?: string | null;
  message?: string | null;
  cvUrl?: string | null;
  pageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  createdAt?: Date | string | null;
}
export const careerPayload = (c: CareerLead) => ({
  fullName: c.fullName,
  email: c.email,
  phone: c.phone,
  position: c.position,
  experience: c.experience,
  message: c.message,
  cvUrl: c.cvUrl,
  pageUrl: c.pageUrl,
  ...(c.attachmentUrl ? { attachmentUrl: c.attachmentUrl, attachmentName: c.attachmentName } : {}),
  createdAt: c.createdAt,
  source: 'GLScapes Inc. website',
});
