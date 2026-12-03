import { plainText, readingMinutesOf, sanitizeRichText } from '@/core/utils/sanitize-html.js';
import { slugify } from '@/core/utils/text.js';

import type { BlogInput } from './blog.schema.js';

type Block = Record<string, unknown> & { type: string };

export interface TocItem {
  level: number;
  text: string;
  id: string;
}

/** h2/h3 headings of the HTML blocks, with the ids the headings already carry (or a slug of the text). */
export const tocItemsOf = (html: string): TocItem[] => {
  const items: TocItem[] = [];
  for (const match of html.matchAll(/<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/gi)) {
    const text = plainText(match[3] ?? '');
    if (!text) continue;
    const id = /\bid="([^"]+)"/i.exec(match[2] ?? '')?.[1] ?? slugify(text);
    items.push({ level: Number(match[1]), text, id });
  }
  return items;
};

const htmlOfBlocks = (blocks: Block[]): string =>
  blocks
    .map((block) => {
      if (block.type === 'html' && typeof block.html === 'string') return block.html;
      if (block.type === 'image' && typeof block.src === 'string') {
        const alt = typeof block.alt === 'string' ? block.alt : '';
        return `<img src="${block.src.replace(/"/g, '&quot;')}" alt="${alt.replace(/"/g, '&quot;')}">`;
      }
      return '';
    })
    .join('');

/** Sanitises html blocks and accordion bodies (admin input); trusted imports skip this. */
const cleanBlocks = (blocks: Block[], sanitize: boolean): Block[] =>
  blocks.map((block) => {
    if (!sanitize) return block;
    if (block.type === 'html' && typeof block.html === 'string') {
      return { ...block, html: sanitizeRichText(block.html) };
    }
    if (block.type === 'accordion' && Array.isArray(block.items)) {
      return {
        ...block,
        items: block.items.map((item: unknown) =>
          item && typeof item === 'object' && typeof (item as { html?: unknown }).html === 'string'
            ? { ...item, html: sanitizeRichText((item as { html: string }).html) }
            : item,
        ),
      };
    }
    return block;
  });

/**
 * Normalises a post before saving: sanitised HTML, `contentHtml` kept in step with `blocks`, an empty table-of-contents
 * block filled from the headings, reading time, excerpt fallback, path, first publish date and `modifiedAt`.
 * `sanitize: false` is for the trusted seed import (the original WordPress/Elementor markup is kept as is).
 */
export const prepareBlogPost = <T extends Partial<BlogInput>>(
  input: T,
  existing?: { status?: string | null; publishedAt?: Date | null },
  options: { sanitize?: boolean } = {},
) => {
  const sanitize = options.sanitize ?? true;
  const next: T & Partial<BlogInput> = { ...input };

  if (input.blocks) {
    let blocks = cleanBlocks(input.blocks as Block[], sanitize);
    const headings = tocItemsOf(htmlOfBlocks(blocks));
    blocks = blocks.map((block) =>
      block.type === 'toc' && (!Array.isArray(block.items) || block.items.length === 0)
        ? { ...block, items: headings }
        : block,
    );
    next.blocks = blocks as T['blocks'];
    if (input.contentHtml === undefined) next.contentHtml = htmlOfBlocks(blocks) as T['contentHtml'];
  } else if (typeof input.contentHtml === 'string' && sanitize) {
    next.contentHtml = sanitizeRichText(input.contentHtml) as T['contentHtml'];
  }

  if (typeof next.contentHtml === 'string') {
    if (input.readingTime === undefined) next.readingTime = readingMinutesOf(next.contentHtml);
    if (!input.excerpt && !existing) {
      const text = plainText(next.contentHtml);
      next.excerpt = (text.length > 220 ? `${text.slice(0, 217).trimEnd()}…` : text) as T['excerpt'];
    }
  }
  if (input.slug && !input.path) next.path = `/${input.slug}/` as T['path'];
  const publishing =
    input.status === 'published' && (existing?.status !== 'published' || !existing.publishedAt);
  if (publishing && !input.publishedAt) {
    next.publishedAt = (existing?.publishedAt ?? new Date()) as T['publishedAt'];
  }
  if (sanitize) next.modifiedAt = new Date() as T['modifiedAt'];
  return next;
};
