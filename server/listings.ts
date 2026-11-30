import { parseHTML } from 'linkedom';
import { validCoordinates } from '../src/storage';
import { parsePrice } from '../src/services/listingText';
import type { ListingPreview } from '../src/services/types';
import { ApiError, isRecord, limitedText, providerFetch } from './http';

export function validateListingUrl(raw: unknown): URL {
  if (typeof raw !== 'string' || raw.length > 2000)
    throw new ApiError(400, 'INVALID_URL', 'Paste a valid listing link.');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, 'INVALID_URL', 'Paste a complete https listing link.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw new ApiError(
      400,
      'INVALID_URL',
      'Use an https listing link without credentials or a custom port.',
    );
  const host = url.hostname.toLowerCase();
  if (host === 'wg-gesucht.de' || host === 'www.wg-gesucht.de')
    throw new ApiError(
      422,
      'MANUAL_IMPORT',
      'WG-Gesucht automatic imports are not enabled. Keep the link and paste the listing text below, or enter its details manually.',
    );
  if (
    !['flatsforfriendz.com', 'www.flatsforfriendz.com'].includes(host) ||
    !/^\/(?:[a-z]{2}\/)?listing\/offer\/[a-f0-9-]{36}\/?$/i.test(url.pathname)
  )
    throw new ApiError(
      422,
      'UNSUPPORTED_SITE',
      'Use a flatsforfriendz offer link, or paste the listing text below.',
    );
  url.search = '';
  url.hash = '';
  return url;
}

export function parseListingHtml(html: string, sourceUrl: string): ListingPreview {
  const { document } = parseHTML(html);
  const nodes: Record<string, any>[] = [];
  function collect(value: unknown, depth = 0) {
    if (depth > 10) return;
    if (Array.isArray(value)) {
      value.forEach((item) => collect(item, depth + 1));
      return;
    }
    if (!isRecord(value)) return;
    nodes.push(value);
    for (const child of Object.values(value))
      if (typeof child === 'object') collect(child, depth + 1);
  }
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      collect(JSON.parse(script.textContent || ''));
    } catch {
      /* Other, broken metadata must not become executable code. */
    }
  }
  const typeIs = (node: Record<string, any>, name: string) => [node['@type']].flat().includes(name);
  const listing = nodes.find((node) => typeIs(node, 'RealEstateListing'));
  if (!listing)
    throw new ApiError(
      422,
      'NO_LISTING_DATA',
      'This page does not expose readable listing details. It may have expired or require login. Paste its text below instead.',
    );
  const entity = isRecord(listing.mainEntity)
    ? listing.mainEntity
    : nodes.find((node) => ['Room', 'Apartment', 'House'].some((type) => typeIs(node, type)));
  const offers = Array.isArray(listing.offers) ? listing.offers[0] : listing.offers;
  const priceSpec = offers?.priceSpecification;
  const monthly = priceSpec?.unitCode === 'MON';
  const currency = offers?.priceCurrency ?? priceSpec?.priceCurrency;
  const price = parsePrice(String(offers?.price ?? priceSpec?.price ?? ''));
  const floor = entity?.floorSize;
  const roomSize =
    entity && typeIs(entity, 'Room') && (floor?.unitCode === 'MTK' || floor?.unitText === 'm²')
      ? parsePrice(String(floor.value))
      : undefined;
  const addr = entity?.address;
  const address = [addr?.streetAddress, addr?.postalCode, addr?.addressLocality]
    .filter((value) => typeof value === 'string')
    .join(', ');
  const coordinate = (value: unknown) =>
    typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
      ? Number(value)
      : NaN;
  const geo = { lat: coordinate(entity?.geo?.latitude), lng: coordinate(entity?.geo?.longitude) };
  const name = typeof listing.name === 'string' ? listing.name.slice(0, 150) : undefined;
  const warnings = [
    'Review the price as total monthly rent and confirm all details before saving.',
    'The public page may omit the exact address and location. Pick the room on the map; household composition is not inferred.',
  ];
  if (!monthly || currency !== 'EUR')
    warnings.push(
      'A monthly EUR rent was not explicit in the metadata; enter the total rent manually.',
    );
  if (!roomSize) warnings.push('The room’s own area was not explicit; enter room size manually.');
  const date =
    typeof offers?.availabilityStarts === 'string'
      ? offers.availabilityStarts.slice(0, 10)
      : undefined;
  return {
    provider: 'flatsforfriendz',
    fields: {
      ...(name ? { title: name } : {}),
      ...(address ? { address: `${address} · confirm location` } : {}),
      ...(monthly && currency === 'EUR' && price && price > 0 ? { rent: price } : {}),
      ...(roomSize ? { size: roomSize } : {}),
      ...(validCoordinates(geo) ? { location: geo } : {}),
      ...(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { availableFrom: date } : {}),
      ...(typeof listing.description === 'string'
        ? { notes: listing.description.slice(0, 20000) }
        : {}),
      sourceUrl,
    },
    warnings,
  };
}

export async function importListing(
  raw: unknown,
  fetcher: typeof fetch = fetch,
): Promise<ListingPreview> {
  let url = validateListingUrl(raw);
  for (let hop = 0; hop < 3; hop++) {
    const response = await providerFetch(
      url.href,
      {
        headers: {
          Accept: 'text/html',
          'User-Agent': 'ZimmerStuttgart/1.0 (user-requested listing preview)',
        },
      },
      fetcher,
    );
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('Location');
      if (!location) break;
      url = validateListingUrl(new URL(location, url).href);
      continue;
    }
    if (!response.ok)
      throw new ApiError(
        422,
        'LISTING_UNAVAILABLE',
        'The listing could not be read publicly. It may have expired or require login. Paste the listing text below instead.',
      );
    if (!response.headers.get('Content-Type')?.includes('text/html'))
      throw new ApiError(
        422,
        'INVALID_LISTING',
        'The link did not return a listing page. Paste its text instead.',
      );
    return parseListingHtml(await limitedText(response, 2 * 1024 * 1024), url.href);
  }
  throw new ApiError(
    422,
    'LISTING_REDIRECT',
    'The listing redirected too many times. Paste its text instead.',
  );
}
