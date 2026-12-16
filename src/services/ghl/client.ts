import { env } from '@/config/env.js';

/**
 * Minimal JSON client for the GoHighLevel v2 API (private integration token, one location). Used by the CRM contact
 * sync; the media storage driver keeps its own multipart client in services/storage.
 */
export const GHL_API = 'https://services.leadconnectorhq.com';
export const GHL_VERSION = '2021-07-28';

/** True when the token and location are set and the sync is not switched off. */
export const ghlCrmEnabled = (): boolean => Boolean(env.GHL_CRM_SYNC && env.GHL_PRT && env.GHL_LOCATION_ID);

export const locationId = (): string => env.GHL_LOCATION_ID ?? '';

export class GhlError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
    this.name = 'GhlError';
  }

  /** The private integration token lacks the scope this endpoint needs. */
  get missingScope(): boolean {
    return this.status === 401 && /scope/i.test(this.message);
  }
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const messageOf = (body: unknown, fallback: string): string => {
  if (body && typeof body === 'object' && 'message' in body) {
    const { message } = body;
    if (Array.isArray(message)) return message.join('; ');
    if (typeof message === 'string') return message;
  }
  return fallback;
};

/** One API call. Retries once on rate limits and server errors; throws GhlError on any non-2xx answer. */
export const ghl = async <T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  attempt = 0,
): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${GHL_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${env.GHL_PRT}`,
        Version: GHL_VERSION,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (attempt === 0) {
      await sleep(800);
      return ghl<T>(method, path, body, 1);
    }
    throw new GhlError(error instanceof Error ? error.message : String(error), 0, null);
  }

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? (JSON.parse(text) as unknown) : null;
  } catch {
    parsed = text;
  }
  if (response.ok) return parsed as T;

  if (attempt === 0 && RETRYABLE.has(response.status)) {
    const retryAfter = Number(response.headers.get('retry-after'));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 10) * 1000 : 1000);
    return ghl<T>(method, path, body, 1);
  }
  const bare = path.split('?')[0] ?? path;
  const route = `${method} ${locationId() ? bare.replace(locationId(), ':locationId') : bare}`;
  throw new GhlError(
    `GoHighLevel ${route} failed (${response.status}): ${messageOf(parsed, text.slice(0, 200))}`,
    response.status,
    parsed,
  );
};
