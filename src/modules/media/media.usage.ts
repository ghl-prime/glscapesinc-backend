import { AppError } from '@/core/http/app-error.js';
import { escapeRegex } from '@/core/utils/text.js';
import { Blog } from '@/modules/blog/blog.model.js';
import { GalleryItem } from '@/modules/gallery/gallery.model.js';
import { PageSeo } from '@/modules/page-seo/page-seo.model.js';
import { Page } from '@/modules/pages/page.model.js';
import { Project } from '@/modules/projects/project.model.js';
import { Service } from '@/modules/services/service.model.js';
import { SiteSettings } from '@/modules/settings/settings.model.js';
import { Testimonial } from '@/modules/testimonials/testimonial.model.js';

import { Upload } from './media.model.js';

export interface MediaReference {
  type: 'service' | 'project' | 'blog' | 'testimonial' | 'gallery' | 'seo' | 'page' | 'settings';
  id: string;
  title: string;
  /** Admin dashboard path that edits the referencing record. */
  path: string;
  field: string;
}

/**
 * Where a library file is used. Content stores either the host-relative path (`/uploads/<file>`) or the absolute URL,
 * so records are matched on the unique stored filename. Services, projects and pages keep their bodies as JSON, so
 * those are matched on the serialised document.
 */
export const mediaUsage = async (id: string) => {
  const upload = await Upload.findById(id).lean();
  if (!upload) throw AppError.notFound('File');
  // Files imported from the website (or a CDN) are matched on their path; uploaded files on their unique filename.
  const needle =
    upload.storageDriver === 'site'
      ? new RegExp(`${escapeRegex(upload.url)}(?![\\w.-])`)
      : new RegExp(String.raw`/uploads/(?:[^\s"'<>]*/)?${escapeRegex(upload.filename)}(?![\w.-])`);
  const refs: MediaReference[] = [];
  const mentions = (value: unknown) => needle.test(JSON.stringify(value ?? ''));

  const [services, projects, posts, testimonials, gallery, seo, pages, settings] = await Promise.all([
    Service.find().select('title hero sections gallery').lean(),
    Project.find().select('title coverImage images videos sections').lean(),
    Blog.find({
      $or: [{ 'featuredImage.path': needle }, { contentHtml: needle }, { 'blocks.src': needle }],
    })
      .select('title featuredImage')
      .lean(),
    Testimonial.find({ avatarUrl: needle }).select('name').lean(),
    GalleryItem.find({ $or: [{ src: needle }, { afterSrc: needle }, { poster: needle }, { upload: upload._id }] })
      .select('album alt')
      .lean(),
    PageSeo.find({ $or: [{ 'openGraph.image': needle }, { 'twitter.image': needle }] })
      .select('path')
      .lean(),
    Page.find().select('slug title sections').lean(),
    SiteSettings.findOne({ key: 'site' }).select('defaultOgImage googleReviews').lean(),
  ]);

  for (const row of services) {
    if (mentions([row.hero, row.sections, row.gallery])) {
      refs.push({
        type: 'service',
        id: String(row._id),
        title: row.title,
        path: `/dashboard/services/${String(row._id)}`,
        field: 'Service page content',
      });
    }
  }
  for (const row of projects) {
    if (mentions([row.coverImage, row.images, row.videos, row.sections])) {
      refs.push({
        type: 'project',
        id: String(row._id),
        title: row.title,
        path: `/dashboard/projects/${String(row._id)}`,
        field: needle.test(row.coverImage?.src ?? '') ? 'Cover image' : 'Project media',
      });
    }
  }
  for (const post of posts) {
    refs.push({
      type: 'blog',
      id: String(post._id),
      title: post.title,
      path: `/dashboard/blog/${String(post._id)}`,
      field: needle.test(post.featuredImage?.path ?? '') ? 'Featured image' : 'Post body',
    });
  }
  for (const row of testimonials) {
    refs.push({
      type: 'testimonial',
      id: String(row._id),
      title: row.name,
      path: '/dashboard/testimonials',
      field: 'Avatar',
    });
  }
  for (const item of gallery) {
    refs.push({
      type: 'gallery',
      id: String(item._id),
      title: item.alt || item.album,
      path: '/dashboard/gallery',
      field: 'Gallery item',
    });
  }
  for (const row of seo) {
    refs.push({
      type: 'seo',
      id: String(row._id),
      title: row.path,
      path: `/dashboard/seo/${String(row._id)}`,
      field: 'Social image',
    });
  }
  for (const page of pages) {
    if (mentions(page.sections)) {
      refs.push({
        type: 'page',
        id: String(page._id),
        title: page.title,
        path: `/dashboard/pages/${page.slug}`,
        field: 'Page content',
      });
    }
  }
  if (
    settings &&
    (needle.test(settings.defaultOgImage?.src ?? '') ||
      needle.test(settings.googleReviews?.avatar?.src ?? ''))
  ) {
    refs.push({
      type: 'settings',
      id: String(settings._id),
      title: 'Site settings',
      path: '/dashboard/settings',
      field: 'Default social image / reviews avatar',
    });
  }
  return { total: refs.length, references: refs };
};
