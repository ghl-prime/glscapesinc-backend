import type { FilterQuery } from 'mongoose';

import { env } from '@/config/env.js';
import { AppError } from '@/core/http/app-error.js';
import { logger } from '@/core/logger.js';
import { type RequestMeta, dateRange } from '@/core/submissions.js';
import { type CsvColumn, toCsv } from '@/core/utils/csv.js';
import { containsRegex, pageMeta } from '@/core/utils/text.js';
import { deliverLead } from '@/services/leads.js';
import { sendMail } from '@/services/mail/mailer.js';
import { renderEmail } from '@/services/mail/templates.js';

import { NewsletterSubscriber, type NewsletterRecord } from './newsletter.model.js';
import type { NewsletterExportQuery, NewsletterListQuery, NewsletterSubscribe } from './newsletter.schema.js';

const FORM_KEY = 'newsletter';
const FORM_NAME = 'Newsletter sign-up';

const siteUrl = () => (env.FRONTEND_URL ?? 'https://glscapesinc.com').replace(/\/$/, '');
const unsubscribeUrl = (token: string) => `${siteUrl()}/newsletter/unsubscribe/?token=${token}`;

/** Fire-and-forget: a mail or webhook problem never fails the sign-up. */
const welcome = async (subscriber: { _id: unknown; email: string; token: string }) => {
  try {
    const { html, text } = renderEmail({
      heading: 'Thanks for subscribing',
      paragraphs: [
        'You are on the GLScapes Inc. list. We will send landscaping tips, seasonal advice and project stories, and never spam.',
      ],
      button: { label: 'Visit our website', url: siteUrl() },
      notes: [`Changed your mind? Unsubscribe any time: ${unsubscribeUrl(subscriber.token)}`],
    });
    await sendMail({ to: subscriber.email, subject: 'Welcome to the GLScapes newsletter', html, text });
    await NewsletterSubscriber.updateOne({ _id: subscriber._id }, { $set: { welcomeSentAt: new Date() } });
  } catch (error) {
    logger.warn({ err: error }, 'Could not send the newsletter welcome e-mail');
  }
};

const webhook = (subscriber: { email: string; pageUrl?: string | null }, resubscribed: boolean) =>
  deliverLead({
    formKey: FORM_KEY,
    formName: FORM_NAME,
    leadName: subscriber.email,
    payload: {
      Email: subscriber.email,
      Status: resubscribed ? 'Re-subscribed' : 'Subscribed',
      form_id: FORM_KEY,
      form_name: FORM_NAME,
      'Page URL': subscriber.pageUrl ?? '',
      Date: new Date().toISOString(),
      'Powered by': 'GLScapes Inc. website',
    },
  }).catch((error: unknown) => logger.warn({ err: error }, 'Newsletter webhook failed'));

/**
 * Adds an address. Always answers the same way (so nobody can probe which addresses are subscribed): a new address is
 * saved and welcomed, an unsubscribed one is switched back on, a repeat sign-up only bumps the counter.
 */
const subscribe = async (input: NewsletterSubscribe, meta: RequestMeta) => {
  const { website, pageUrl, attribution, source, email } = input;
  // Honeypot filled: answer normally but store nothing.
  if (website) return { subscribed: true };
  const existing = await NewsletterSubscriber.findOne({ email });
  if (existing) {
    const resubscribe = existing.status === 'unsubscribed';
    existing.signups += 1;
    if (resubscribe) {
      existing.status = 'subscribed';
      existing.subscribedAt = new Date();
      existing.set('unsubscribedAt', undefined);
    }
    await existing.save();
    if (resubscribe) {
      void welcome(existing);
      void webhook(existing, true);
    }
    return { subscribed: true };
  }
  const subscriber = await NewsletterSubscriber.create({
    email,
    source: source ?? 'footer',
    ...meta,
    pageUrl: pageUrl ?? meta.pageUrl,
    ...(attribution ? { attribution } : {}),
  });
  void welcome(subscriber);
  void webhook(subscriber, false);
  return { subscribed: true };
};

const unsubscribe = async (token: string) => {
  const subscriber = await NewsletterSubscriber.findOne({ token });
  if (!subscriber) throw AppError.notFound('Subscription');
  if (subscriber.status !== 'unsubscribed') {
    subscriber.status = 'unsubscribed';
    subscriber.unsubscribedAt = new Date();
    await subscriber.save();
  }
  return { unsubscribed: true };
};

const filterFor = (query: { status?: string; search?: string }): FilterQuery<NewsletterRecord> => ({
  ...(query.status ? { status: query.status } : {}),
  ...(query.search ? { email: containsRegex(query.search) } : {}),
});

const list = async (query: NewsletterListQuery) => {
  const filter = filterFor(query);
  const [data, total, subscribed, unsubscribed] = await Promise.all([
    NewsletterSubscriber.find(filter)
      .select('-token -userAgent')
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    NewsletterSubscriber.countDocuments(filter),
    NewsletterSubscriber.countDocuments({ status: 'subscribed' }),
    NewsletterSubscriber.countDocuments({ status: 'unsubscribed' }),
  ]);
  return { data, meta: { ...pageMeta(query.page, query.limit, total), subscribed, unsubscribed } };
};

/** Totals and the last 30 days, for the dashboard header. */
const stats = async () => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [total, subscribed, unsubscribed, last30, daily] = await Promise.all([
    NewsletterSubscriber.countDocuments(),
    NewsletterSubscriber.countDocuments({ status: 'subscribed' }),
    NewsletterSubscriber.countDocuments({ status: 'unsubscribed' }),
    NewsletterSubscriber.countDocuments({ createdAt: { $gte: since } }),
    NewsletterSubscriber.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  return { total, subscribed, unsubscribed, last30, daily: daily.map((row) => ({ date: row._id, count: row.count })) };
};

type Row = NewsletterRecord & { _id: unknown };
const csvColumns: CsvColumn<Row>[] = [
  { header: 'Email', value: (row) => row.email },
  { header: 'Status', value: (row) => row.status },
  { header: 'Subscribed', value: (row) => row.subscribedAt },
  { header: 'Unsubscribed', value: (row) => row.unsubscribedAt },
  { header: 'Sign-ups', value: (row) => row.signups },
  { header: 'Source', value: (row) => row.source },
  { header: 'Page URL', value: (row) => row.pageUrl },
  { header: 'Notes', value: (row) => row.adminNotes },
];

const exportCsv = async (query: NewsletterExportQuery) => {
  const rows = (await NewsletterSubscriber.find({ ...filterFor(query), ...dateRange(query) })
    .sort({ createdAt: -1 })
    .limit(50_000)
    .lean()) as unknown as Row[];
  return toCsv(rows, csvColumns);
};

const update = async (id: string, input: { status?: 'subscribed' | 'unsubscribed'; adminNotes?: string }) => {
  const set: Record<string, unknown> = { ...input };
  if (input.status === 'unsubscribed') set.unsubscribedAt = new Date();
  if (input.status === 'subscribed') set.subscribedAt = new Date();
  const row = await NewsletterSubscriber.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true })
    .select('-token -userAgent')
    .lean();
  if (!row) throw AppError.notFound('Subscriber');
  return row;
};

const bulkUpdate = async (ids: string[], status: 'subscribed' | 'unsubscribed') => {
  const result = await NewsletterSubscriber.updateMany(
    { _id: { $in: ids } },
    { $set: status === 'unsubscribed' ? { status, unsubscribedAt: new Date() } : { status, subscribedAt: new Date() } },
  );
  return { matched: result.matchedCount, modified: result.modifiedCount };
};

const remove = async (id: string) => {
  const row = await NewsletterSubscriber.findByIdAndDelete(id).lean();
  if (!row) throw AppError.notFound('Subscriber');
};

const bulkRemove = async (ids: string[]) => {
  const result = await NewsletterSubscriber.deleteMany({ _id: { $in: ids } });
  return { deleted: result.deletedCount };
};

export const newsletterService = { subscribe, unsubscribe, list, stats, exportCsv, update, bulkUpdate, remove, bulkRemove };
