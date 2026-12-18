import { Router } from 'express';

import { publicCache } from '@/core/middleware/cache.js';
import { requireAuth, requireRole } from '@/core/middleware/auth.js';
import { analyticsAdminRoutes, analyticsPublicRoutes } from '@/modules/analytics/analytics.routes.js';
import { authRoutes } from '@/modules/auth/auth.routes.js';
import { blogAdminRoutes, blogPublicRoutes } from '@/modules/blog/blog.routes.js';
import { bookingAdminRoutes, bookingPublicRoutes } from '@/modules/bookings/booking.routes.js';
import {
  careerEnquiryAdminRoutes,
  careerEnquiryPublicRoutes,
} from '@/modules/career-enquiries/career-enquiry.routes.js';
import { contactAdminRoutes, contactPublicRoutes } from '@/modules/contact/contact.routes.js';
import { newsletterAdminRoutes, newsletterPublicRoutes } from '@/modules/newsletter/newsletter.routes.js';
import { estimateAdminRoutes, estimatePublicRoutes } from '@/modules/estimates/estimate.routes.js';
import {
  formSubmissionAdminRoutes,
  formSubmissionPublicRoutes,
} from '@/modules/form-submissions/form-submission.routes.js';
import { galleryAdminRoutes, galleryPublicRoutes } from '@/modules/gallery/gallery.routes.js';
import { healthRoutes } from '@/modules/health/health.routes.js';
import { mediaAdminRoutes } from '@/modules/media/media.routes.js';
import { navigationAdminRoutes, navigationPublicRoutes } from '@/modules/navigation/navigation.routes.js';
import { pageSeoAdminRoutes, pageSeoPublicRoutes } from '@/modules/page-seo/page-seo.routes.js';
import { pageAdminRoutes, pagePublicRoutes } from '@/modules/pages/page.routes.js';
import { projectAdminRoutes, projectPublicRoutes } from '@/modules/projects/project.routes.js';
import { redirectAdminRoutes, redirectPublicRoutes } from '@/modules/redirects/redirect.routes.js';
import { serviceAdminRoutes, servicePublicRoutes } from '@/modules/services/service.routes.js';
import { settingsAdminRoutes, settingsPublicRoutes } from '@/modules/settings/settings.routes.js';
import { statsAdminRoutes } from '@/modules/stats/stats.routes.js';
import {
  testimonialAdminRoutes,
  testimonialPublicRoutes,
} from '@/modules/testimonials/testimonial.routes.js';
import { integrationAdminRoutes } from '@/modules/integrations/integration.routes.js';
import { userAdminRoutes } from '@/modules/users/user.routes.js';

/**
 * Public website API (read-only, published content only, with Cache-Control headers; plus form submissions) and the
 * admin API under /admin. Every /admin route requires a signed-in user; content routes need `editor`,
 * inboxes/settings/users need `admin` (see each mount).
 */
const editor = requireRole('editor');
const admin = requireRole('admin');
const cached = publicCache();

const adminApi = Router()
  .use(requireAuth)
  // Content (editor+)
  .use('/stats', editor, statsAdminRoutes)
  .use('/analytics', editor, analyticsAdminRoutes)
  .use('/services', editor, serviceAdminRoutes)
  .use('/projects', editor, projectAdminRoutes)
  .use('/blog', editor, blogAdminRoutes)
  .use('/pages', editor, pageAdminRoutes)
  .use('/seo', editor, pageSeoAdminRoutes)
  .use('/redirects', editor, redirectAdminRoutes)
  .use('/navigation', editor, navigationAdminRoutes)
  .use('/testimonials', editor, testimonialAdminRoutes)
  .use('/gallery', editor, galleryAdminRoutes)
  .use('/media', editor, mediaAdminRoutes)
  // Customer requests (personal data), settings, accounts (admin+)
  .use('/integrations', admin, integrationAdminRoutes)
  .use('/estimates', admin, estimateAdminRoutes)
  .use('/bookings', admin, bookingAdminRoutes)
  .use('/contacts', admin, contactAdminRoutes)
  .use('/newsletter', admin, newsletterAdminRoutes)
  .use('/career-enquiries', admin, careerEnquiryAdminRoutes)
  .use('/form-submissions', admin, formSubmissionAdminRoutes)
  .use('/settings', settingsAdminRoutes)
  .use('/users', userAdminRoutes);

export const apiV1 = Router()
  .use('/health', healthRoutes)
  .use('/auth', authRoutes)
  // Public website API (GET responses are cacheable)
  .use('/settings', cached, settingsPublicRoutes)
  .use('/site-settings', cached, settingsPublicRoutes)
  .use('/navigation', cached, navigationPublicRoutes)
  .use('/pages', cached, pagePublicRoutes)
  .use('/seo', cached, pageSeoPublicRoutes)
  .use('/redirects', cached, redirectPublicRoutes)
  .use('/services', cached, servicePublicRoutes)
  .use('/projects', cached, projectPublicRoutes)
  .use('/blog', cached, blogPublicRoutes)
  .use('/testimonials', cached, testimonialPublicRoutes)
  .use('/gallery', cached, galleryPublicRoutes)
  // Public forms
  .use('/estimates', estimatePublicRoutes)
  .use('/bookings', bookingPublicRoutes)
  .use('/contact', contactPublicRoutes)
  .use('/newsletter', newsletterPublicRoutes)
  .use('/career-enquiries', careerEnquiryPublicRoutes)
  .use('/forms', formSubmissionPublicRoutes)
  .use('/analytics', analyticsPublicRoutes)
  // Admin dashboard API
  .use('/admin', adminApi);
