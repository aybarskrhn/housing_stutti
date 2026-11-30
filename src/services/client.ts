import type { Journey, ListingPreview, RouteRequest } from './types';

function apiBase() {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  if (import.meta.env.DEV) return '';
  throw new Error(
    'The online service is not connected yet. Use Google Maps for journeys, or paste listing text below.',
  );
}

export async function apiRequest<T>(
  path: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    const base = apiBase();
    response = await fetch(`${base}/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(25000)])
        : AbortSignal.timeout(25000),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof Error && error.message.startsWith('The online service')) throw error;
    throw new Error(
      'The online service could not be reached. Use Google Maps for journeys, or paste listing text instead.',
    );
  }
  const result = await response.json().catch(() => undefined);
  if (!response.ok)
    throw new Error(
      result?.error?.message ||
        'The service could not complete this request. Please try again later.',
    );
  return result as T;
}

export const requestJourney = (query: RouteRequest, signal?: AbortSignal) =>
  apiRequest<Journey>('route', query, signal);
export const requestListing = (url: string, signal?: AbortSignal) =>
  apiRequest<ListingPreview>('listing-preview', { url }, signal);
