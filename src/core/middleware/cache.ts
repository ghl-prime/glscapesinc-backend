import type { RequestHandler } from 'express';

/**
 * Cache headers for the public read API (published content only). Safe for CDNs and the Next.js fetch cache; the
 * frontend's on-demand revalidation (services/revalidate.ts) drops its own copy after admin edits.
 */
export const publicCache =
  (maxAgeSeconds = 60, staleWhileRevalidateSeconds = 300): RequestHandler =>
  (req, res, next) => {
    if (req.method === 'GET') {
      res.setHeader(
        'Cache-Control',
        `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`,
      );
    }
    next();
  };
