import type { Model } from 'mongoose';

import { Blog } from '@/modules/blog/blog.model.js';
import { Booking } from '@/modules/bookings/booking.model.js';
import { Estimate } from '@/modules/estimates/estimate.model.js';
import { ESTIMATE_FORM_KEYS } from '@/modules/estimates/estimate.service.js';
import { Project } from '@/modules/projects/project.model.js';
import { Redirect } from '@/modules/redirects/redirect.model.js';
import { Service } from '@/modules/services/service.model.js';
import { CareerEnquiry } from '@/modules/career-enquiries/career-enquiry.model.js';
import { Contact } from '@/modules/contact/contact.model.js';
import { FormSubmission } from '@/modules/form-submissions/form-submission.model.js';
import { GalleryItem } from '@/modules/gallery/gallery.model.js';
import { Upload } from '@/modules/media/media.model.js';
import { PageSeo } from '@/modules/page-seo/page-seo.model.js';
import { Page } from '@/modules/pages/page.model.js';
import { Testimonial } from '@/modules/testimonials/testimonial.model.js';
import { User } from '@/modules/users/user.model.js';

/** Counts for the dashboard overview and the sidebar badges. */
interface InboxCounts {
  total: number;
  new: number;
  unread: number;
}

/**
 * Website forms that are also stored as an estimate or a contact message (form-submission mirror). Their raw copies are
 * left out of the lead counts and the recent list, so each lead counts once.
 */
const MIRRORED_FORM_KEYS = [...ESTIMATE_FORM_KEYS, 'contact-us'];
const unmirroredForms = { formKey: { $nin: MIRRORED_FORM_KEYS } };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- counting works on any Mongoose model
const inboxCounts = async (model: Model<any>, filter: Record<string, unknown> = {}): Promise<InboxCounts> => {
  const [total, newCount, unread] = await Promise.all([
    Object.keys(filter).length ? model.countDocuments(filter) : model.estimatedDocumentCount(),
    model.countDocuments({ ...filter, status: 'new' }),
    model.countDocuments({ ...filter, isRead: false }),
  ]);
  return { total, new: newCount, unread };
};

const publishedSplit = async (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- counting works on any Mongoose model
  model: Model<any>,
  publishedFilter: Record<string, unknown>,
) => {
  const [total, published] = await Promise.all([
    model.estimatedDocumentCount(),
    model.countDocuments(publishedFilter),
  ]);
  return { total, published, draft: total - published };
};

const content = async () => {
  const [services, projects, blogPosts, seoEntries, redirects, pages, testimonials, gallery, media, bytes] =
    await Promise.all([
    publishedSplit(Service, { isPublished: true }),
    publishedSplit(Project, { isPublished: true }),
    publishedSplit(Blog, { status: 'published' }),
    PageSeo.estimatedDocumentCount(),
    Redirect.estimatedDocumentCount(),
    Page.estimatedDocumentCount(),
    publishedSplit(Testimonial, { isPublished: true }),
    GalleryItem.estimatedDocumentCount(),
    Upload.estimatedDocumentCount(),
    Upload.aggregate<{ bytes: number }>([{ $group: { _id: null, bytes: { $sum: '$size' } } }]),
  ]);
  return {
    services,
    projects,
    blogPosts,
    seoEntries,
    redirects,
    pages,
    testimonials,
    gallery,
    media: { total: media, bytes: bytes[0]?.bytes ?? 0 },
  };
};

type RecentKind = 'form' | 'contact' | 'career' | 'estimate' | 'booking';

interface RecentRow {
  kind: RecentKind;
  id: string;
  title: string;
  subtitle: string;
  formKey?: string;
  status: string;
  isRead: boolean;
  createdAt: Date;
}

const RECENT_LIMIT = 8;

/** Estimate requests per workflow status (new, contacted, quoted, won, lost). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- counting works on any Mongoose model
const statusCounts = async (model: Model<any>, match: Record<string, unknown> = {}): Promise<Record<string, number>> => {
  const rows = await model.aggregate<{ _id: string; count: number }>([
    { $match: match },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((row) => [row._id, row.count]));
};

const estimatePipeline = () => statusCounts(Estimate);
const bookingPipeline = () => statusCounts(Booking);

/** Contact messages, other form submissions and career enquiries share the status list (new, in_progress, closed, spam). */
const messagePipeline = async (): Promise<Record<string, number>> => {
  const parts = await Promise.all([statusCounts(Contact), statusCounts(FormSubmission, unmirroredForms), statusCounts(CareerEnquiry)]);
  const totals: Record<string, number> = {};
  for (const part of parts) for (const [status, count] of Object.entries(part)) totals[status] = (totals[status] ?? 0) + count;
  return totals;
};

const recent = async (): Promise<RecentRow[]> => {
  const [forms, contacts, careers, estimates, bookings] = await Promise.all([
    FormSubmission.find(unmirroredForms)
      .sort({ createdAt: -1 })
      .limit(RECENT_LIMIT)
      .select('formKey formName fields status isRead createdAt')
      .lean(),
    Contact.find()
      .sort({ createdAt: -1 })
      .limit(RECENT_LIMIT)
      .select('firstName lastName email urgency status isRead createdAt')
      .lean(),
    CareerEnquiry.find()
      .sort({ createdAt: -1 })
      .limit(RECENT_LIMIT)
      .select('fullName email position status isRead createdAt')
      .lean(),
    Estimate.find()
      .sort({ createdAt: -1 })
      .limit(RECENT_LIMIT)
      .select('firstName lastName serviceType formKey status isRead createdAt')
      .lean(),
    Booking.find()
      .sort({ createdAt: -1 })
      .limit(RECENT_LIMIT)
      .select('name serviceType preferredDate status isRead createdAt')
      .lean(),
  ]);
  const rows: RecentRow[] = [
    ...forms.map((row): RecentRow => ({
      kind: 'form',
      id: String(row._id),
      title: row.fields.find((f) => /name/i.test(f.key))?.value || row.formName,
      subtitle: row.formName,
      formKey: row.formKey,
      status: row.status,
      isRead: row.isRead,
      createdAt: row.createdAt,
    })),
    ...contacts.map((row): RecentRow => ({
      kind: 'contact',
      id: String(row._id),
      title: [row.firstName, row.lastName].filter(Boolean).join(' '),
      subtitle: row.urgency || 'Contact message',
      status: row.status,
      isRead: row.isRead,
      createdAt: row.createdAt,
    })),
    ...careers.map((row): RecentRow => ({
      kind: 'career',
      id: String(row._id),
      title: row.fullName,
      subtitle: row.position || 'Career enquiry',
      status: row.status,
      isRead: row.isRead,
      createdAt: row.createdAt,
    })),
    ...estimates.map((row): RecentRow => ({
      kind: 'estimate',
      id: String(row._id),
      title: [row.firstName, row.lastName].filter(Boolean).join(' '),
      subtitle: row.serviceType || 'Estimate request',
      formKey: row.formKey,
      status: row.status,
      isRead: row.isRead,
      createdAt: row.createdAt,
    })),
    ...bookings.map((row): RecentRow => ({
      kind: 'booking',
      id: String(row._id),
      title: row.name,
      subtitle: `Booking ${row.preferredDate.toISOString().slice(0, 10)}${row.serviceType ? ` - ${row.serviceType}` : ''}`,
      status: row.status,
      isRead: row.isRead,
      createdAt: row.createdAt,
    })),
  ];
  return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, RECENT_LIMIT);
};

/**
 * Overview numbers. Content counts are for every editor; inbox counts and recent submissions contain personal data,
 * so they are only included for `admin` and above (the inboxes themselves are admin-only).
 */
const overview = async (includeInboxes: boolean, includeUsers: boolean) => {
  const [contentStats, inboxes, users] = await Promise.all([
    content(),
    includeInboxes
      ? Promise.all([
          inboxCounts(FormSubmission, unmirroredForms),
          inboxCounts(Contact),
          inboxCounts(CareerEnquiry),
          inboxCounts(Estimate),
          inboxCounts(Booking),
          recent(),
          estimatePipeline(),
          bookingPipeline(),
          messagePipeline(),
        ])
      : null,
    includeUsers ? User.countDocuments({ isActive: true }) : null,
  ]);
  return {
    content: contentStats,
    inbox: inboxes
      ? {
          forms: inboxes[0],
          contacts: inboxes[1],
          careerEnquiries: inboxes[2],
          estimates: inboxes[3],
          bookings: inboxes[4],
          estimatePipeline: inboxes[6],
          bookingPipeline: inboxes[7],
          messagePipeline: inboxes[8],
          recent: inboxes[5],
        }
      : null,
    users,
  };
};

export const statsService = { overview };
