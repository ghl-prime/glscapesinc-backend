/**
 * Site paths are stored the way the GLScapes frontend routes them: a leading slash and a trailing slash
 * (`/pavers-service/`), except the home page (`/`). Query strings and hashes are dropped.
 */
export const normalizeSitePath = (value: string): string => {
  const clean = (value.split(/[?#]/)[0] ?? '').trim().replace(/\/{2,}/g, '/');
  const withLeading = clean.startsWith('/') ? clean : `/${clean}`;
  return withLeading === '/' ? '/' : `${withLeading.replace(/\/+$/, '')}/`;
};
