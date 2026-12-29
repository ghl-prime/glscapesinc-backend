import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createApp } from '@/app.js';
import { normalizeSitePath } from '@/core/utils/site-path.js';
import { trailingSitePath } from '@/core/validation/common.js';
import { prepareBlogPost, tocItemsOf } from '@/modules/blog/blog.content.js';
import { authorFields, blogFields } from '@/modules/blog/blog.schema.js';
import { bookingSubmission } from '@/modules/bookings/booking.schema.js';
import { contactSchemas } from '@/modules/contact/contact.schema.js';
import { estimateFromAnswers } from '@/modules/estimates/estimate.service.js';
import { estimateSubmission } from '@/modules/estimates/estimate.schema.js';
import { galleryFields } from '@/modules/gallery/gallery.schema.js';
import { pageSeoFields } from '@/modules/page-seo/page-seo.schema.js';
import { projectFields } from '@/modules/projects/project.schema.js';
import { redirectFields } from '@/modules/redirects/redirect.schema.js';
import { serviceFields } from '@/modules/services/service.schema.js';
import { customCodeSchemas } from '@/modules/settings/settings.schema.js';

const seed = (name: string): unknown[] =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../seed/data', name), 'utf8')) as unknown[];

describe('site paths', () => {
  it('keeps the GLScapes trailing-slash form', () => {
    expect(normalizeSitePath('pavers-service')).toBe('/pavers-service/');
    expect(normalizeSitePath('/blogs/page/2?x=1')).toBe('/blogs/page/2/');
    expect(normalizeSitePath('/')).toBe('/');
    expect(trailingSitePath.parse('/get-a-estimate')).toBe('/get-a-estimate/');
  });
});

describe('HTTP smoke', () => {
  it('serves health, a JSON 404 and validates form bodies before touching the database', async () => {
    const server = createApp().listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
      expect((await fetch(`${base}/health`)).status).toBe(200);
      expect((await fetch(`${base}/nope`)).status).toBe(404);
      const estimate = await fetch(`${base}/estimates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'not-an-email' }),
      });
      expect(estimate.status).toBe(400);
      const booking = await fetch(`${base}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(booking.status).toBe(400);
      expect((await fetch(`${base}/admin/estimates`)).status).toBe(401);
      // dashboard endpoints (stats, bulk, CSV export, analytics report) all require a session
      for (const route of ['/admin/stats', '/admin/estimates/export.csv', '/admin/bookings/upcoming', '/admin/analytics/report']) {
        expect((await fetch(`${base}${route}`)).status).toBe(401);
      }
      const bulk = await fetch(`${base}/admin/estimates/bulk`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(bulk.status).toBe(401);
      // custom code (scripts on every public page) is admin-only
      expect((await fetch(`${base}/admin/settings/custom-code`)).status).toBe(401);
      const customCode = await fetch(`${base}/admin/settings/custom-code`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snippets: [] }),
      });
      expect(customCode.status).toBe(401);
    } finally {
      server.close();
    }
  });
});

describe('estimates', () => {
  it('maps the website form fields (aliases, single name, SMS consent)', () => {
    const parsed = estimateSubmission.parse({
      name: 'Jane Q Customer',
      email: 'Jane@Example.com',
      phone: '(415) 555-0100',
      project: 'Pavers',
      location: 'Residence',
      comments: 'Backyard patio',
      consent: 'Yes',
    });
    expect(parsed).toMatchObject({
      firstName: 'Jane',
      lastName: 'Q Customer',
      email: 'jane@example.com',
      serviceType: 'Pavers',
      locationType: 'Residence',
      message: 'Backyard patio',
      smsConsent: true,
      formKey: 'get-a-estimate',
    });
  });

  it('rebuilds an estimate from the { key, value } answers the generic /forms endpoint stores', () => {
    const estimate = estimateFromAnswers(
      [
        { key: 'firstName', value: 'Sam' },
        { key: 'lastName', value: 'Lee' },
        { key: 'email', value: 'sam@example.com' },
        { key: 'phone', value: '4155550101' },
        { key: 'project', value: 'Turf and Sod' },
        { key: 'smsConsent', value: 'Yes' },
      ],
      { formKey: 'home-estimate', formName: 'New Form' },
    );
    expect(estimate).toMatchObject({ firstName: 'Sam', serviceType: 'Turf and Sod', formKey: 'home-estimate' });
    expect(estimateFromAnswers([{ key: 'email', value: 'x@y.com' }], { formKey: 'get-a-estimate', formName: '' })).toBe(
      undefined,
    );
  });
});

describe('bookings and contact', () => {
  it('requires a future date', () => {
    const base = { name: 'A B', email: 'a@b.co', phone: '4155550102' };
    expect(bookingSubmission.safeParse({ ...base, preferredDate: '2001-01-01' }).success).toBe(false);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect(bookingSubmission.parse({ ...base, preferredDate: tomorrow }).preferredDate).toBeInstanceOf(Date);
  });

  it('accepts the Contact Us form and keeps the honeypot field', () => {
    const parsed = contactSchemas.submit.body.parse({
      firstName: 'Ana',
      email: 'ana@example.com',
      phone: '4155550103',
      budget: '$1,000 - $5,000',
      urgency: 'This month',
      comments: 'Hello',
      website: 'http://spam.example',
    });
    expect(parsed).toMatchObject({ message: 'Hello', lastName: '', website: 'http://spam.example' });
  });
});

describe('custom code', () => {
  const body = customCodeSchemas.replace.body;
  const gtm = {
    name: 'Search Console',
    placement: 'head',
    code: '<meta name="google-site-verification" content="abc" />',
    enabled: true,
  };

  it('accepts snippets for the three placements', () => {
    const parsed = body.parse({
      snippets: [gtm, { ...gtm, id: 'a1', placement: 'body-start' }, { ...gtm, placement: 'body-end', enabled: false }],
    });
    expect(parsed.snippets).toHaveLength(3);
    expect(parsed.snippets[0]?.code).toBe(gtm.code);
  });

  it('enforces the limits, the placement list and unique ids', () => {
    expect(body.safeParse({ snippets: Array.from({ length: 31 }, () => gtm) }).success).toBe(false);
    expect(body.safeParse({ snippets: [{ ...gtm, code: 'x'.repeat(20_001) }] }).success).toBe(false);
    expect(body.safeParse({ snippets: [{ ...gtm, code: 'x'.repeat(20_000) }] }).success).toBe(true);
    expect(body.safeParse({ snippets: [{ ...gtm, name: 'n'.repeat(121) }] }).success).toBe(false);
    expect(body.safeParse({ snippets: [{ ...gtm, name: '  ' }] }).success).toBe(false);
    expect(body.safeParse({ snippets: [{ ...gtm, code: '   ' }] }).success).toBe(false);
    expect(body.safeParse({ snippets: [{ ...gtm, placement: 'footer' }] }).success).toBe(false);
    expect(body.safeParse({ snippets: [{ ...gtm, extra: 1 }] }).success).toBe(false);
    expect(body.safeParse({ snippets: [{ ...gtm, id: 'x' }, { ...gtm, id: 'x' }] }).success).toBe(false);
  });
});

describe('redirects', () => {
  it('needs a destination for 3xx and none for gone rules', () => {
    expect(redirectFields.safeParse({ from: '/old', status: 301 }).success).toBe(false);
    expect(redirectFields.safeParse({ from: '/old', to: '/new/', status: 301 }).success).toBe(true);
    expect(redirectFields.safeParse({ from: '/gone', status: 410 }).success).toBe(true);
    expect(redirectFields.safeParse({ from: '/same', to: '/same/' }).success).toBe(false);
  });
});

describe('blog content', () => {
  it('fills an empty table of contents from the headings and builds contentHtml from blocks', () => {
    const html = '<h2 id="intro">Intro</h2><p>x</p><h3>Deep dive</h3>';
    expect(tocItemsOf(html)).toEqual([
      { level: 2, text: 'Intro', id: 'intro' },
      { level: 3, text: 'Deep dive', id: 'deep-dive' },
    ]);
    const post = prepareBlogPost({
      slug: 'my-post',
      blocks: [{ type: 'toc', title: 'Contents', items: [] }, { type: 'html', html }],
      status: 'published',
    });
    expect(post.path).toBe('/my-post/');
    expect(post.contentHtml).toContain('Deep dive');
    expect((post.blocks?.[0] as { items: unknown[] }).items).toHaveLength(2);
    expect(post.publishedAt).toBeInstanceOf(Date);
  });
});

describe('seed data matches the module schemas', () => {
  it.each([
    ['services.json', serviceFields, 10],
    ['projects.json', projectFields, 21],
    ['blog-authors.json', authorFields, 9],
    ['blog-posts.json', blogFields, 139],
    ['page-seo.json', pageSeoFields, 220],
  ] as const)('%s', (file, schema, minimum) => {
    const rows = seed(file);
    expect(rows.length).toBeGreaterThanOrEqual(minimum);
    for (const row of rows) {
      expect(schema.strict().safeParse(row).success).toBe(true);
    }
  });

  it('gallery rows are before/after pairs with a seed key', () => {
    const rows = seed('gallery.json');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(galleryFields.extend({ key: z.string() }).strict().safeParse(row).success).toBe(true);
      expect((row as { type: string }).type).toBe('before-after');
    }
  });

  it('page-seo rows keep jsonLd arrays, noindex flags and null canonicals', () => {
    const rows = pageSeoFields.array().parse(seed('page-seo.json'));
    expect(rows.some((row) => (row.jsonLd?.length ?? 0) > 0)).toBe(true);
    expect(rows.some((row) => row.robots?.index === false)).toBe(true);
    expect(rows.some((row) => row.canonical === null)).toBe(true);
  });
});
