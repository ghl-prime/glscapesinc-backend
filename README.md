# GLScapes backend API

Express 5 + TypeScript (strict) + MongoDB (Mongoose 8) API for the GLScapes Inc. website (landscaping, Daly City CA) and
its future admin dashboard. Node >= 20.12, ESM, zod 4 validation, pino logging, vitest. Port **5002**, database
**`glscapes`**. See [docs/DIFFERENCES.md](docs/DIFFERENCES.md) for how it differs from the LLC and JoinUniversity backends.

```bash
cp .env.example .env     # fill in DATABASE_URI, JWT secrets, SEED_ADMIN_*
npm install
npm run seed             # validate + upsert all site content and the first super_admin (idempotent)
npm run dev              # http://localhost:5002/api/v1/health
npm test                 # vitest (no database needed)
npm run typecheck && npm run lint && npm run build
```

## Content model (matches `frontend-glscapes/content` and `seo`)

| Collection | Source | Notes |
| --- | --- | --- |
| `pageseos` | `seo/pages.json` (220) | one row per path (`/pavers-service/`): robots, openGraph, twitter, jsonLd array, canonical (nullable), breadcrumbs, sitemap |
| `pages` | `content/pages/*.json`, photo-gallery/projects/blog-index intros | `sections` keyed by the frontend export name (`homeHero`, `aboutHero`, ...) |
| `services` | `content/pages/service-*.json` (10) | `hero`, `sections[{key,data}]`, `faq{eyebrow,title,items[]}`, `gallery`, `order`, `isPublished` |
| `projects` | `content/projects.json` (21) | cover image, flattened `images`/`videos`, inferred `categories`, original `sections` blocks |
| `blogs`, `blogauthors` | `posts.json` (139), `authors.json` (9) | `blocks` (html / image / toc / cta / accordion), `contentHtml`, `css`, author `{name,slug}`, categories |
| `galleryitems` | `photo-gallery.json` | before/after pairs, one album per tab (Turf, Pavers, ...) |
| `testimonials` | `google-reviews.json` | Google reviews; rating summary lives in site settings |
| `redirects` | `seo/redirects.json` | 301/302/307/308 plus 404/410 "gone" rules |
| `sitesettings`, `navigations` | `content/pages/site.json` | phone, email, address, socials, footer; `header` and `footer` menus (dropdown `children`) |
| `estimates`, `bookings` | forms: Get a Estimate, Home, service heroes; Book Now | status workflows (below) |
| `contacts`, `careerenquiries`, `formsubmissions` | Contact Us, Career, every form | raw answers of every form are kept in `formsubmissions` |

Image fields derived by the seed (`coverImage`, `images`, gallery `src`) hold display-ready `/images/...` paths (or the live
WordPress URL); `pages`, `services` and project `sections` keep the exact content-file shape, so the frontend components
can read the API or the JSON file interchangeably.

## Roles and auth

`editor` < `admin` < `super_admin`. Editors manage content (services, projects, blog, pages, SEO, redirects, navigation,
gallery, testimonials, media, analytics view). Admins also read customer data (estimates, bookings, contacts, career
enquiries, form submissions), site settings and users; deleting content needs admin. Cookies: `gls_access` (15 min) and
`gls_refresh` (7 days), httpOnly; `POST /api/v1/auth/login | refresh | logout | forgot-password | reset-password`, `GET /auth/me`.

## Public API (`/api/v1`, GET responses carry `Cache-Control: public, max-age=60, stale-while-revalidate=300`)

| Endpoint | Purpose |
| --- | --- |
| `GET /health`, `/health/ready` | liveness / database readiness |
| `GET /settings` (alias `/site-settings`) | site settings + footer |
| `GET /navigation`, `/navigation/:key` | `header`, `footer` menus |
| `GET /pages/:slug` | page sections (`home`, `about-us`, `contact`, `career`, `estimate`, `book-now`, `legal`, `services`, `photo-gallery`, `projects`, `blog-index`) |
| `GET /seo?path=/pavers-service/` , `/seo/sitemap` | SEO row for a path (derived for content without a row); sitemap entries |
| `GET /redirects`, `/redirects/resolve?path=` | active redirect / gone rules |
| `GET /services`, `/services/:slug` | published service pages |
| `GET /projects?category=&page=&limit=`, `/projects/categories`, `/projects/:slug` | customer projects |
| `GET /blog?page=&limit=&category=&author=&search=`, `/blog/categories`, `/blog/authors`, `/blog/authors/:slug`, `/blog/:slug` | published posts (envelope `meta`: page, limit, total, totalPages) |
| `GET /testimonials`, `GET /gallery?album=` | reviews, before/after gallery |
| `POST /estimates` | estimate request (JSON or multipart with optional `attachment`) |
| `POST /bookings` | Book Now request (`preferredDate`, `preferredTime`) |
| `POST /contact`, `POST /career-enquiries` | Contact Us, career enquiry (optional CV) |
| `POST /forms` | generic: `{ formKey, formName, fields: [{ name, label, value }] }` as sent by the frontend; `get-a-estimate`, `home-estimate`, `service-estimate` also create an estimate and `contact-us` a contact message |
| `POST /analytics/collect`, `/analytics/crawler` | cookieless pageview / engagement beacons (unique visitor per page per day) |

Honeypot: every public form accepts an optional `website` field; if filled the record is kept with `status: "spam"`
and no e-mail or webhook is sent. Envelope: `{ success, message, data, meta }`; errors `{ success: false, error: { code } }`.

## Admin API (`/api/v1/admin`, cookie auth)

`/stats` (overview + estimate pipeline), `/analytics`, `/services`, `/projects`, `/blog` (+ `/blog/authors`, `/blog/meta`),
`/pages`, `/seo`, `/redirects`, `/navigation`, `/testimonials`, `/gallery`, `/media` (upload, usage), `/settings`,
`/users`; inboxes (admin+) `/estimates` (+ `/pipeline`, `/:id/quote`), `/bookings` (+ `/upcoming`, `/:id/schedule`),
`/contacts`, `/career-enquiries`, `/form-submissions` - each with list, `export.csv`, bulk update/delete, `GET/PATCH/DELETE /:id`.

- Estimate status: `new -> contacted -> quoted -> won | lost` (+ `spam`), `quoteAmount`, `followUpAt`, `adminNotes`.
- Booking status: `new -> confirmed -> completed | cancelled` (+ `spam`), `confirmedAt`.

## Hooks

- E-mail: set `MAIL_PROVIDER` (`smtp` | `gmail` | `sendgrid`), `MAIL_FROM`, and `NOTIFY_EMAIL` (or `ESTIMATE_NOTIFY_EMAIL`,
  `BOOKING_NOTIFY_EMAIL`, `CAREERS_NOTIFY_EMAIL`). `none` disables mail.
- Webhooks (CRM): `CONTACT_WEBHOOK_URL`, `ESTIMATE_WEBHOOK_URL`, `BOOKING_WEBHOOK_URL`, `CAREER_WEBHOOK_URL`, `FORMS_DEFAULT_WEBHOOK_URL`.
- Revalidation: content edits POST `{ paths, tags }` to `FRONTEND_REVALIDATE_URL` with header `x-revalidate-secret: FRONTEND_REVALIDATE_SECRET`.

## Environment

All names are in [.env.example](.env.example) (validated in `src/config/env.ts`). Required: `DATABASE_URI`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`. Used here: `DB_NAME=glscapes`, `PORT=5002`, `CORS_ORIGINS` (includes
`http://localhost:3040`), `FRONTEND_URL`, `PUBLIC_API_URL`, `COOKIE_*`, `MAIL_*`, `NOTIFY_EMAIL`, `*_WEBHOOK_URL`,
`FRONTEND_REVALIDATE_*`, `ANALYTICS_INGEST_SECRET`, `ANALYTICS_SITE_HOSTS`, `SETTINGS_ENCRYPTION_KEY`, `SEED_ADMIN_*`.

## Seed

`npm run seed:extract` rebuilds `seed/data/*.json` from `../frontend-glscapes/{content,seo}` (already generated and committed);
`npm run seed:validate` checks them against the zod schemas; `npm run seed` upserts everything in bulk (natural keys:
slug / path / key / from), so it is safe to repeat; `-- --reset` wipes the seeded collections first (never users or
inboxes); `-- --insert-only` keeps admin edits; `-- --only=services,blog-posts` limits the run. The first `super_admin`
comes from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` and is never overwritten.
