import { validCoordinates } from '../src/storage';
import type { GeocodeResult } from '../src/services/types';
import { ApiError, isRecord, limitedText, providerFetch } from './http';

const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';

export function validateGeocodeRequest(payload: unknown): string {
  if (!isRecord(payload) || typeof payload.address !== 'string')
    throw new ApiError(400, 'INVALID_ADDRESS', 'Enter a street address to locate.');
  const address = payload.address.replace(/\s+/g, ' ').trim();
  if (address.length < 3 || address.length > 300 || address.includes('· confirm location'))
    throw new ApiError(
      400,
      'INVALID_ADDRESS',
      'Enter a complete street address (for example, Rotebühlstraße 80, Stuttgart).',
    );
  return address;
}

export function normalizeGeocodeQuery(address: string): string {
  if (/stuttgart/i.test(address) || /\b\d{5}\b/.test(address) || address.includes(','))
    return address;
  return `${address}, Stuttgart`;
}

export async function geocodeAddress(
  address: string,
  fetcher: typeof fetch = fetch,
): Promise<GeocodeResult> {
  const url = new URL(NOMINATIM_ENDPOINT);
  url.searchParams.set('q', normalizeGeocodeQuery(address));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('countrycodes', 'de');
  url.searchParams.set('viewbox', '9.00,48.92,9.38,48.66');

  const response = await providerFetch(
    url.href,
    {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'de,en',
        'User-Agent': 'ZimmerStuttgart/1.0 (user-requested address lookup)',
      },
    },
    fetcher,
  );
  if (response.status === 429)
    throw new ApiError(
      429,
      'GEOCODER_RATE_LIMITED',
      'Address lookup is temporarily busy. Try again in a moment, or pick a spot on the map.',
    );
  if (!response.ok)
    throw new ApiError(
      502,
      'GEOCODER_UNAVAILABLE',
      'Address lookup could not be reached. Pick a spot on the map or try again later.',
    );
  let results: unknown;
  try {
    results = JSON.parse(await limitedText(response, 256 * 1024));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, 'GEOCODER_UNAVAILABLE', 'Address lookup returned unreadable data.');
  }
  const first = Array.isArray(results) ? results[0] : undefined;
  const lat = isRecord(first) ? Number(first.lat) : NaN;
  const lng = isRecord(first) ? Number(first.lon) : NaN;
  const location = { lat, lng };
  if (!validCoordinates(location))
    throw new ApiError(
      422,
      'ADDRESS_NOT_FOUND',
      'Could not find coordinates for that address. Try including street, house number, and city, or pick a spot on the map.',
    );
  const displayName =
    isRecord(first) && typeof first.display_name === 'string'
      ? first.display_name.slice(0, 200)
      : undefined;
  return { location, ...(displayName ? { displayName } : {}) };
}
