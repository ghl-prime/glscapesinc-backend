/**
 * Builds `seed/data/*.json` from the GLScapes frontend content files. Run once after the content changes:
 *
 *   npm run seed:extract            (reads ../frontend-glscapes/{content,seo}, writes seed/data)
 *   FRONTEND_DIR=/path/to/frontend-glscapes npm run seed:extract
 *
 * - `page-seo.json`      seo/pages.json as is (220 routes: jsonLd, robots, openGraph, twitter, ...)
 * - `pages.json`         content/pages/*.json (one page per file; service pages excluded), photo gallery, projects
 *                        and blog-index intros. Section values keep the content-file shape the components render.
 * - `services.json`      the 10 service-*.json pages: <x>Hero -> hero, <x>Faq -> faq, <x>Gallery -> gallery, rest -> sections
 * - `projects.json`      content/projects.json (21 projects) + flattened images/videos, cover image, inferred categories
 * - `blog-posts.json`    content/posts.json (139 posts, blocks incl. toc / cta / accordion) ; `blog-authors.json` (9 authors)
 * - `gallery.json`       photo-gallery.json before/after pairs, one album per tab
 * - `testimonials.json`  Google reviews ; `redirects.json` seo/redirects.json ; `site-settings.json` / `navigation.json` from site.json
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const frontend = path.resolve(process.env.FRONTEND_DIR ?? path.join(root, '..', 'frontend-glscapes'));
const out = path.join(root, 'seed', 'data');
mkdirSync(out, { recursive: true });

const read = (...parts) => JSON.parse(readFileSync(path.join(frontend, ...parts), 'utf8'));
const write = (name, data) => {
  writeFileSync(path.join(out, name), `${JSON.stringify(data)}\n`);
  console.log(`  ${name.padEnd(22)} ${Array.isArray(data) ? data.length : 1} record(s)`);
};
const slugOf = (value) =>
  value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// ----------------------------------------------------------------------------------------- assets
const manifest = read('content', 'assets.json');
const UPLOADS = 'https://glscapesinc.com/wp-content/uploads/';
const SIZE_SUFFIX = /-\d{2,4}x\d{2,4}(?=\.[a-z0-9]+$)/i;
/** Display-ready image reference: the local /images path of the imported asset, else the live WordPress URL. */
const imageRef = (input) => {
  if (!input) return undefined;
  if (input.startsWith('/')) return input;
  const url = (input.startsWith('http') ? input : `${UPLOADS}${input}`).replace('//www.', '//');
  const hit = manifest.assets[url] ?? manifest.assets[url.replace(SIZE_SUFFIX, '')];
  return hit?.src ?? url;
};
const videoRef = (input) => {
  const url = input.startsWith('http') ? input : `${UPLOADS}${input}`;
  return manifest.videos?.[url]?.src ?? url;
};
const stripHtml = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// ------------------------------------------------------------------------------------------- SEO
const seoPages = read('seo', 'pages.json');
/** A few alt texts on the live site hold a whole paragraph; keep them readable. */
const shortAlt = (text) => (typeof text === 'string' && text.length > 300 ? `${text.slice(0, 297)}...` : text);
write(
  'page-seo.json',
  seoPages.map((page) =>
    page.openGraph?.imageAlt ? { ...page, openGraph: { ...page.openGraph, imageAlt: shortAlt(page.openGraph.imageAlt) } } : page,
  ),
);

// ------------------------------------------------------------------------------------ site + nav
const site = read('content', 'pages', 'site.json');
const estimate = read('content', 'pages', 'estimate.json').estimateContent;
const reviews = read('content', 'pages', 'google-reviews.json');
const cfg = site.siteConfig;
write('site-settings.json', [
  {
    key: 'site',
    name: cfg.name,
    legalName: cfg.legalName,
    tagline: cfg.tagline,
    url: cfg.url,
    locale: 'en_US',
    description: seoPages.find((p) => p.type === 'home')?.description ?? undefined,
    phone: cfg.phone,
    email: cfg.email,
    address: cfg.address,
    licenseNumber: 'LIC #980793',
    serviceAreas: ['Peninsula', 'San Francisco', 'South Bay'],
    socials: cfg.socials,
    financing: estimate.financing,
    googleReviews: {
      rating: reviews.googleReviewsSummary.rating,
      count: reviews.googleReviewsSummary.count,
      url: reviews.googleReviewsSummary.reviewUrl,
      name: reviews.googleReviewsSummary.businessName,
    },
    footer: site.footerContent,
  },
]);
const f = site.footerContent;
write('navigation.json', [
  { key: 'header', label: 'Main navigation', items: site.mainNav },
  {
    key: 'footer',
    label: 'Footer',
    columns: [
      { title: 'Useful Links', items: f.usefulLinks },
      { title: 'What We Do', items: f.whatWeDo },
      { title: 'Legal', items: f.legal },
    ],
    extras: { cta: f.cta, about: f.about, copyright: f.copyright, copyrightHref: f.copyrightHref },
  },
]);

// ------------------------------------------------------------------------------------------ pages
const PAGE_META = {
  home: ['Home', '/'],
  'about-us': ['About Us', '/about-us/'],
  contact: ['Contact Us', '/contact-us/'],
  career: ['Career', '/career/'],
  estimate: ['Get a Estimate', '/get-a-estimate/'],
  'book-now': ['Book Now', '/book-now/'],
  legal: ['Legal, FAQ and Prices', '*'],
  services: ['Services', '/services/'],
};
const pages = Object.entries(PAGE_META).map(([slug, [title, pagePath]]) => ({
  slug,
  title,
  path: pagePath,
  sections: read('content', 'pages', `${slug}.json`),
}));
const gallerySource = read('content', 'photo-gallery.json');
pages.push({
  slug: 'photo-gallery',
  title: 'Photo Gallery',
  path: '/photo-gallery/',
  sections: { photoGalleryIntro: gallerySource.intro },
});
const projectsSource = read('content', 'projects.json');
pages.push({
  slug: 'projects',
  title: 'Projects',
  path: '/projects/',
  sections: { projectsList: { subtitle: projectsSource.list.subtitle } },
});
const blogIndex = read('content', 'blog-index.json');
pages.push({
  slug: 'blog-index',
  title: 'Blog',
  path: '/blogs/',
  sections: { blogSidebar: blogIndex.sidebar, blogPaging: { postsPerPage: blogIndex.pages[0]?.cards.length ?? 3 } },
});
write('pages.json', pages);

// -------------------------------------------------------------------------------------- services
const SERVICES = [
  ['landscaping', '/landscaping-service/', 'Landscaping'],
  ['turf', '/turf-sod-service/', 'Turf & Sod'],
  ['pavers', '/pavers-service/', 'Pavers'],
  ['hardscape', '/hardscape-services/', 'Hardscaping'],
  ['fencing', '/fencing-service/', 'Fencing'],
  ['decking', '/decking-service/', 'Decking'],
  ['commercial', '/commercial-landscape-maintenance/', 'Commercial Landscape Maintenance'],
  ['youth', '/youth-projects-service/', 'Youth & Community Projects'],
  ['artificial-turf', '/artificial-turf-service/', 'Artificial Turf'],
  ['concrete', '/concrete-pavers-installation-services/', 'Concrete & Pavers Installation'],
];
const serviceCards = read('content', 'pages', 'services.json').serviceCards;
const services = SERVICES.map(([name, servicePath, title], index) => {
  const content = read('content', 'pages', `service-${name}.json`);
  const sections = [];
  let hero = {};
  let faq = { items: [] };
  let gallery = null;
  for (const [key, data] of Object.entries(content)) {
    if (key.endsWith('Hero')) hero = data;
    else if (key.endsWith('Faq')) {
      faq = { eyebrow: data.eyebrow, title: data.title, ...(data.intro ? { intro: data.intro } : {}), items: data.items };
    } else if (key.endsWith('Gallery')) gallery = data;
    else sections.push({ key, data });
  }
  const card = serviceCards.find((c) => c.href === servicePath);
  const intro = Array.isArray(hero.intro) ? hero.intro[0] : hero.intro;
  return {
    slug: servicePath.replaceAll('/', ''),
    path: servicePath,
    source: `service-${name}`,
    title,
    summary: card?.text ?? (typeof intro === 'string' ? intro : ''),
    ...(card?.icon ? { icon: card.icon } : {}),
    hero,
    sections,
    faq,
    gallery,
    order: index + 1,
    isPublished: true,
  };
});
write('services.json', services);

// -------------------------------------------------------------------------------------- projects
const CATEGORY_RULES = [
  ['artificial-turf', /artificial/],
  ['turf', /\bturf|\bsod\b|grass|lawn/],
  ['pavers', /paver|patio|driveway|walkway/],
  ['hardscape', /hardscape|retaining/],
  ['fencing', /fenc/],
  ['decking', /deck/],
  ['concrete', /concrete/],
  ['youth-projects', /school|playground|youth|footsteps/],
  ['commercial', /commercial|business/],
  ['landscaping', /landscap|garden|backyard|yard|plant|transformation/],
];
const categoriesOf = (text) => CATEGORY_RULES.filter(([, rule]) => rule.test(text)).map(([name]) => name);

const projects = projectsSource.projects.map((project) => {
  const images = new Map();
  const videos = [];
  const html = [];
  const addImage = (node) => {
    const src = imageRef(node.path);
    if (src && !images.has(src)) images.set(src, { src, alt: node.alt ?? '' });
  };
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (node.type === 'text' && typeof node.html === 'string') html.push(stripHtml(node.html));
    if (node.type === 'videos') {
      for (const video of node.videos) videos.push({ src: videoRef(video.path) });
    } else if (typeof node.path === 'string' && /\.(jpe?g|png|webp|gif|avif)$/i.test(node.path)) addImage(node);
    for (const value of Object.values(node)) if (value && typeof value === 'object') walk(value);
  };
  walk(project.sections);
  const cardIndex = projectsSource.list.cards.findIndex((c) => c.href === project.path);
  const card = projectsSource.list.cards[cardIndex];
  // Projects without a card on the live /projects/ page get no cover image, so they stay out of the listing.
  const cover = card ? imageRef(card.image) : undefined;
  const head = categoriesOf(`${project.slug} ${project.title}`.toLowerCase());
  return {
    slug: project.slug,
    path: project.path,
    title: project.title,
    breadcrumb: project.breadcrumb,
    summary: (html[0] ?? '').slice(0, 400),
    ...(cover ? { coverImage: { src: cover, alt: project.title } } : {}),
    categories: head.length ? head : categoriesOf(html.join(' ').toLowerCase()).slice(0, 3),
    images: [...images.values()],
    videos,
    sections: project.sections,
    order: cardIndex >= 0 ? cardIndex + 1 : projectsSource.list.cards.length + 1,
    isPublished: true,
  };
});
write('projects.json', projects);

// ------------------------------------------------------------------------------------------ blog
const authors = read('content', 'authors.json');
write(
  'blog-authors.json',
  authors.map(({ slug, name, path: authorPath, pageCount }) => ({ slug, name, path: authorPath, pageCount })),
);
const cardDates = new Map(
  blogIndex.pages.flatMap((page) => page.cards).map((card) => [card.slug, `${card.date} ${card.time ?? '12:00 am'} UTC`]),
);
/** Posts without a publish date in posts.json take the date shown on the live archive card (never "now"). */
const posts = read('content', 'posts.json').map((post) => {
  const stamp = cardDates.get(post.slug);
  const parsed = !post.publishedAt && stamp ? new Date(stamp) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? { ...post, publishedAt: parsed.toISOString() } : post;
});
write(
  'blog-posts.json',
  posts.map((post) => ({
    ...post,
    ...(post.featuredImage ? { featuredImage: { ...post.featuredImage, alt: shortAlt(post.featuredImage.alt) } } : {}),
    status: 'published',
  })),
);

// --------------------------------------------------------------------------------------- gallery
const galleryItems = [];
for (const tab of gallerySource.tabs) {
  const album = slugOf(tab.label);
  tab.pairs.forEach((pair, index) => {
    galleryItems.push({
      key: `${album}-${String(index + 1).padStart(2, '0')}`,
      album,
      albumLabel: tab.label,
      type: 'before-after',
      src: imageRef(pair.before.path),
      alt: pair.before.alt || `${tab.label} project ${index + 1} before`,
      afterSrc: imageRef(pair.after.path),
      afterAlt: pair.after.alt || `${tab.label} project ${index + 1} after`,
      order: index + 1,
      isPublished: true,
    });
  });
}
write('gallery.json', galleryItems);

// ---------------------------------------------------------------------------------- testimonials
write(
  'testimonials.json',
  reviews.googleReviews.map((review, index) => {
    const time = Date.parse(`${review.date} UTC`);
    return {
      key: `google-review-${String(index + 1).padStart(3, '0')}`,
      name: review.name,
      initial: review.name.charAt(0).toUpperCase(),
      dateLabel: review.date,
      ...(Number.isNaN(time) ? {} : { reviewedAt: new Date(time).toISOString() }),
      text: review.text ?? '',
      rating: 5,
      source: 'google',
      sourceUrl: reviews.googleReviewsSummary.reviewUrl,
      order: index + 1,
      isPublished: true,
    };
  }),
);

// ------------------------------------------------------------------------------------- redirects
const redirectsSource = read('seo', 'redirects.json');
write('redirects.json', [
  // `/book-now` -> `/book-now/` is the trailing-slash rule the frontend applies to every route; not a stored rule.
  ...redirectsSource.redirects
    .filter((r) => r.from.replace(/\/+$/, '') !== r.to.replace(/\/+$/, ''))
    .map((r) => ({
    from: r.from,
    to: r.to,
    status: r.status,
    source: r.source,
  })),
  ...redirectsSource.gone.map((g) => ({
    from: g.path,
    status: g.status,
    source: 'live site (WordPress)',
    note: g.note,
  })),
]);
