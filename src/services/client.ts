import { validCoordinates } from '../storage';
import type { GeocodeResult, Journey, ListingPreview, RouteRequest } from './types';

class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly fallbackEligible: boolean,
  ) {
    super(message);
  }
}

function apiBase() {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  if (import.meta.env.DEV) return '';
  throw new ApiClientError(
    'The online service is not connected yet. Use Google Maps for journeys, or paste listing text below.',
    true,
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
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError(
      'The online service could not be reached. Use Google Maps for journeys, or paste listing text instead.',
      true,
    );
  }
  const result = await response.json().catch(() => undefined);
  if (!response.ok) {
    const hasStructuredError = Boolean(result?.error?.code);
    throw new ApiClientError(
      result?.error?.message ||
        'The service could not complete this request. Please try again later.',
      !hasStructuredError && response.status >= 500,
    );
  }
  return result as T;
}

async function photonGeocode(address: string, signal?: AbortSignal): Promise<GeocodeResult> {
  const query =
    /stuttgart/i.test(address) || /\b\d{5}\b/.test(address) || address.includes(',')
      ? address
      : `${address}, Stuttgart`;
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '1');
  url.searchParams.set('lat', '48.78');
  url.searchParams.set('lon', '9.18');
  const response = await fetch(url.href, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error('Could not look up that address right now. Pick a spot on the map instead.');
  const payload = await response.json().catch(() => undefined);
  const feature = Array.isArray(payload?.features) ? payload.features[0] : undefined;
  const coords = feature?.geometry?.coordinates;
  const location = Array.isArray(coords)
    ? { lat: Number(coords[1]), lng: Number(coords[0]) }
    : undefined;
  if (!validCoordinates(location))
    throw new Error(
      'Could not find coordinates for that address. Try including street, house number, and city, or pick a spot on the map.',
    );
  const props = feature?.properties;
  const displayName = [props?.street, props?.housenumber, props?.postcode, props?.city]
    .filter((item) => typeof item === 'string' && item.trim() !== '')
    .join(' ');
  return { location, ...(displayName ? { displayName } : {}) };
}

export async function requestGeocode(
  address: string,
  signal?: AbortSignal,
): Promise<GeocodeResult> {
  try {
    return await apiRequest<GeocodeResult>('geocode', { address }, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof ApiClientError && error.fallbackEligible) {
      return await photonGeocode(address, signal);
    }
    throw error;
  }
}

export const requestJourney = (query: RouteRequest, signal?: AbortSignal) =>
  apiRequest<Journey>('route', query, signal);
export const requestListing = (url: string, signal?: AbortSignal) =>
  apiRequest<ListingPreview>('listing-preview', { url }, signal);
