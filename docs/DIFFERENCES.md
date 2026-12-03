# How this backend differs from LLC and JoinUniversity

1. **Same skeleton** (config/env, endpoint envelope, auth + roles, media, inbox helpers, analytics, revalidate/webhook/mail hooks); everything domain-specific was redesigned around the GLScapes content files.
2. **Removed**: courses, course categories, programme/team models, the AI-visibility tracker (+ connections, scheduler, provider keys, `BUSINESS_*`, `VISIBILITY_*`, `AIBLOGWRITE_*` env) and the AIBlogWrite sync in the blog.
3. **Identity**: cookies `gls_access` / `gls_refresh`, issuer `glscapes-backend`, port 5002, database `glscapes`, GLScapes e-mail branding.
4. **SEO**: `pageseos` stores `seo/pages.json` 1:1 (path with trailing slash, `jsonLd[]`, `robots`, `openGraph`, `twitter`, nullable `canonical`, breadcrumbs, sitemap); no `locale`, no per-field metaTitle model; content without a row gets derived metadata.
5. **New content modules**: `services` (hero / sections / faq / gallery), `projects` (media + categories), `redirects` (301/302 + 404/410), plus `site-settings` fields for licence, service areas, social link list and footer.
6. **Blog**: post shape of `posts.json` (blocks incl. `toc`/`cta`/`accordion`, `css`, author object), root-level post URLs (`/<slug>/`), `blogauthors` collection, categories and author archives, reserved-slug guard for site routes.
7. **New customer modules**: `estimates` (new/contacted/quoted/won/lost, quote amount, follow-up, pipeline counts) and `bookings` (preferred date/time, confirm/schedule); inbox helpers now accept per-module status lists.
8. **Forms**: the frontend posts everything to `POST /forms` with `name` (not `key`) per field; this API accepts both, keeps the raw answers and mirrors estimate / contact forms into their typed inboxes. Contact form fields are GLScapes' (first/last name, address, budget, urgency).
9. **Gallery** holds before/after pairs per tab; testimonials are Google reviews with the rating summary in site settings; navigation items support dropdown `children`.
10. **Public API** adds `Cache-Control` on GET content routes, trailing-slash paths everywhere, and a seed that builds from `frontend-glscapes` (`seed:extract`) and writes with bulk upserts. Tests use zod/unit/HTTP smoke tests without a database (LLC has no in-memory Mongo either).
