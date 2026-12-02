import { parseHTML } from 'linkedom';
import { validCoordinates } from '../src/storage';
import { parsePrice } from '../src/services/listingText';
import type { ListingPreview } from '../src/services/types';
import { ApiError, isRecord, limitedText, providerFetch } from './http';

const MAX_IMAGES = 12;

const isWgGesuchtHost = (host: string) => host === 'wg-gesucht.de' || host === 'www.wg-gesucht.de';
const isFlatsForFriendzHost = (host: string) =>
  host === 'flatsforfriendz.com' || host === 'www.flatsforfriendz.com';

export function validateListingUrl(raw: unknown): URL {
  if (typeof raw !== 'string' || raw.length > 2000)
    throw new ApiError(400, 'INVALID_URL', 'Paste a valid listing link.');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, 'INVALID_URL', 'Paste a complete listing link.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port)
    throw new ApiError(
      400,
      'INVALID_URL',
      'Use an http or https listing link without credentials or a custom port.',
    );
  const host = url.hostname.toLowerCase();
  if (isFlatsForFriendzHost(host)) {
    if (url.protocol !== 'https:')
      throw new ApiError(
        400,
        'INVALID_URL',
        'Use an https flatsforfriendz link without credentials or a custom port.',
      );
    if (!/^\/(?:[a-z]{2}\/)?listing\/offer\/[a-f0-9-]{36}\/?$/i.test(url.pathname))
      throw new ApiError(
        422,
        'UNSUPPORTED_SITE',
        'Use a flatsforfriendz or WG-Gesucht listing link, or paste the listing text below.',
      );
  } else if (isWgGesuchtHost(host)) {
    const isOfferPath =
      /^\/(?:[a-z]{2}\/)?(?:[^/]+\.)?\d+\.html$/i.test(url.pathname) &&
      !/\.\d+\.\d+\.html$/i.test(url.pathname);
    if (!isOfferPath)
      throw new ApiError(
        422,
        'UNSUPPORTED_SITE',
        'Use an individual WG-Gesucht listing link (ending in .<id>.html), or paste the listing text below.',
      );
    url.protocol = 'https:';
  } else {
    throw new ApiError(
      422,
      'UNSUPPORTED_SITE',
      'Use a flatsforfriendz or WG-Gesucht listing link, or paste the listing text below.',
    );
  }
  url.search = '';
  url.hash = '';
  return url;
}

function collectJsonLdNodes(document: any): Record<string, any>[] {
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
  return nodes;
}

const typeIs = (node: Record<string, any>, name: string) => [node['@type']].flat().includes(name);

function normalizeImageUrl(candidate: unknown, baseUrl: string): string | undefined {
  if (typeof candidate !== 'string') return undefined;
  const trimmed = candidate.trim();
  if (!trimmed || /^(?:data|blob|javascript):/i.test(trimmed)) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed, baseUrl);
  } catch {
    return undefined;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return undefined;
  const path = parsed.pathname.toLowerCase();
  if (
    /\.svg$/i.test(path) ||
    /(?:^|[/._-])(logo|icon|favicon|avatar|no_avatar|profile_pic|user_image|sprite|pixel|badge|placeholder|1x1)(?:[/._-]|$)/i.test(
      path,
    )
  )
    return undefined;
  return parsed.href;
}

function collectJsonLdImages(value: unknown, out: string[], depth = 0) {
  if (depth > 5 || !value) return;
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLdImages(item, out, depth + 1);
    return;
  }
  if (isRecord(value)) {
    if (typeof value.contentUrl === 'string') out.push(value.contentUrl);
    if (typeof value.url === 'string') out.push(value.url);
    if (typeof value.thumbnailUrl === 'string') out.push(value.thumbnailUrl);
    if (value.image) collectJsonLdImages(value.image, out, depth + 1);
    if (value.photo) collectJsonLdImages(value.photo, out, depth + 1);
    if (value.photos) collectJsonLdImages(value.photos, out, depth + 1);
  }
}

function bestSrcsetUrl(srcset: string | null, baseUrl: string): string | undefined {
  if (!srcset) return undefined;
  let bestUrl: string | undefined;
  let bestScore = -1;
  for (const part of srcset.split(',')) {
    const match = /^\s*(\S+)(?:\s+(\d+(?:\.\d+)?)(w|x))?\s*$/i.exec(part);
    if (!match) continue;
    const normalized = normalizeImageUrl(match[1], baseUrl);
    if (!normalized) continue;
    const rawScore = match[2] ? Number(match[2]) : 1;
    const score = match[3]?.toLowerCase() === 'x' ? rawScore * 1000 : rawScore;
    if (score > bestScore) {
      bestScore = score;
      bestUrl = normalized;
    }
  }
  return bestUrl;
}

const IMAGE_ATTRS = [
  'data-large',
  'data-full',
  'data-original',
  'data-zoom-image',
  'data-src',
  'data-lazy-src',
  'data-lazy',
  'data-default',
  'data-url',
  'data-image',
  'src',
  'href',
];

function extractElementImage(el: any, sourceUrl: string): string | undefined {
  for (const attr of IMAGE_ATTRS) {
    const value = el.getAttribute(attr);
    const normalized = value ? normalizeImageUrl(value, sourceUrl) : undefined;
    if (normalized) return normalized;
  }
  for (const attr of ['data-srcset', 'srcset']) {
    const fromSrcset = bestSrcsetUrl(el.getAttribute(attr), sourceUrl);
    if (fromSrcset) return fromSrcset;
  }
  return undefined;
}

function collectEmbeddedJsonImages(
  value: unknown,
  out: string[],
  inImageContext = false,
  depth = 0,
) {
  if (depth > 8 || !value) return;
  if (typeof value === 'string') {
    if (
      inImageContext &&
      (/^(?:https?:)?\/\//i.test(value) || value.startsWith('/')) &&
      /\.(?:jpe?g|png|webp|avif)(?:\?|$)|\/_next\/image|\/media\/up\//i.test(value)
    ) {
      out.push(value);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectEmbeddedJsonImages(item, out, inImageContext, depth + 1);
    return;
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (/(?:avatar|logo|icon|favicon|profile|author|user)/i.test(key)) continue;
      const nextContext =
        inImageContext ||
        /^(?:image|images|photo|photos|gallery|pictures|media|thumbnail|thumbnails|cover|hero|large|medium|original)$/i.test(
          key,
        );
      collectEmbeddedJsonImages(child, out, nextContext, depth + 1);
    }
  }
}

export function extractImages(
  document: any,
  nodes: Record<string, any>[],
  sourceUrl: string,
): string[] {
  const candidates: string[] = [];

  for (const node of nodes) {
    if (typeIs(node, 'ImageObject')) {
      collectJsonLdImages(node, candidates);
      continue;
    }
    if (
      [
        'RealEstateListing',
        'Room',
        'Apartment',
        'House',
        'Residence',
        'Accommodation',
        'Offer',
      ].some((type) => typeIs(node, type))
    ) {
      if (node.image) collectJsonLdImages(node.image, candidates);
      if (node.photo) collectJsonLdImages(node.photo, candidates);
      if (node.photos) collectJsonLdImages(node.photos, candidates);
      if (node.thumbnailUrl) collectJsonLdImages(node.thumbnailUrl, candidates);
    }
  }

  for (const selector of [
    'meta[property="og:image"]',
    'meta[property="og:image:secure_url"]',
    'meta[property="og:image:url"]',
    'meta[name="twitter:image"]',
    'meta[name="twitter:image:src"]',
    'meta[itemprop="image"]',
  ]) {
    for (const el of document.querySelectorAll(selector)) {
      const content = el.getAttribute('content');
      if (content) candidates.push(content);
    }
  }
  for (const el of document.querySelectorAll('link[rel="image_src"]')) {
    const href = el.getAttribute('href');
    if (href) candidates.push(href);
  }

  const domSelectors = [
    '#sliderTop img',
    '#sliderTop a[href]',
    '.sp-slide img',
    '.sp-slide a[href]',
    '.sp-thumbnail',
    '.gallery img',
    'a[href*="/media/up/"]',
    'img[src*="/media/up/"]',
    'img[data-src*="/media/up/"]',
    'img[data-large]',
    'img.img-responsive',
    '[class*="gallery" i] img',
    '[class*="carousel" i] img',
    '[class*="slider" i] img',
    '[class*="photo" i] img',
    '[class*="image" i] img',
    '[class*="listing" i] img',
    '[class*="offer" i] img',
    'picture source',
    'main img',
    'article img',
    '#__next img',
    'img[itemprop="image"]',
  ];
  for (const selector of domSelectors) {
    for (const el of document.querySelectorAll(selector)) {
      const extracted = extractElementImage(el, sourceUrl);
      if (extracted) candidates.push(extracted);
    }
  }

  for (const el of document.querySelectorAll(
    '#sliderTop [style*="background-image"], .sp-slide [style*="background-image"], [class*="gallery" i] [style*="background-image"], [class*="slider" i] [style*="background-image"], [class*="photo" i] [style*="background-image"]',
  )) {
    const style = el.getAttribute('style') ?? '';
    const bgMatch = /background-image\s*:\s*url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i.exec(style);
    if (bgMatch?.[1]) candidates.push(bgMatch[1]);
  }

  for (const script of document.querySelectorAll(
    'script#__NEXT_DATA__, script[type="application/json"]',
  )) {
    try {
      collectEmbeddedJsonImages(JSON.parse(script.textContent || ''), candidates);
    } catch {
      /* Ignore invalid embedded JSON */
    }
  }

  for (const script of document.querySelectorAll(
    'script:not([type]), script[type*="javascript"]',
  )) {
    const body = script.textContent || '';
    if (!body.includes('/media/up/')) continue;
    for (const match of body.matchAll(
      /(?:https?:)?\/\/[^"'\s\\]+\/media\/up\/[^"'\s\\]+\.(?:jpe?g|png|webp|avif)|\/media\/up\/[^"'\s\\]+\.(?:jpe?g|png|webp|avif)/gi,
    )) {
      candidates.push(match[0]);
    }
  }

  const unique: string[] = [];
  const seen = new Set<string>();
  const pushNormalized = (rawCandidate: string) => {
    const normalized = normalizeImageUrl(rawCandidate, sourceUrl);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    unique.push(normalized);
  };

  for (const candidate of candidates) {
    pushNormalized(candidate);
    if (unique.length >= MAX_IMAGES) return unique;
  }

  if (unique.length === 0) {
    for (const img of document.querySelectorAll('img')) {
      if (img.closest('header, nav, footer')) continue;
      const w = Number(img.getAttribute('width'));
      const h = Number(img.getAttribute('height'));
      if ((Number.isFinite(w) && w > 0 && w <= 48) || (Number.isFinite(h) && h > 0 && h <= 48))
        continue;
      const extracted = extractElementImage(img, sourceUrl);
      if (extracted) pushNormalized(extracted);
      if (unique.length >= MAX_IMAGES) break;
    }
  }

  return unique;
}

const coordinate = (value: unknown) =>
  typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : NaN;

const cleanText = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

function parseGermanOrIsoDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(raw);
  if (isoMatch) {
    const iso = isoMatch[1];
    if (Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso)
      return iso;
  }
  const deMatch = /\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/.exec(raw);
  if (deMatch) {
    const day = deMatch[1].padStart(2, '0');
    const month = deMatch[2].padStart(2, '0');
    const year = deMatch[3];
    const iso = `${year}-${month}-${day}`;
    if (Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso)
      return iso;
  }
  return undefined;
}

function inferStuttgartNeighborhood(text: string): string | undefined {
  const match =
    /\b(Stuttgart-(?:West|Süd|Sued|Mitte|Nord|Ost)|Bad Cannstatt|Feuerbach|Vaihingen|Degerloch|Möhringen|Botnang|Zuffenhausen|Sillenbuch|Wangen|Hedelfingen|Untertürkheim|Obertürkheim|Weilimdorf|Stammheim|Münster|Birkach|Plieningen|Mühlhausen|Heslach|Killesberg)\b/i.exec(
      text,
    );
  return match?.[1];
}

function parseFlatsForFriendzHtml(
  document: any,
  nodes: Record<string, any>[],
  sourceUrl: string,
): ListingPreview {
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
  const hasStreet = typeof addr?.streetAddress === 'string' && addr.streetAddress.trim().length > 0;
  const address = [addr?.streetAddress, addr?.postalCode, addr?.addressLocality]
    .filter((value) => typeof value === 'string' && value.trim() !== '')
    .join(', ');
  const geo = { lat: coordinate(entity?.geo?.latitude), lng: coordinate(entity?.geo?.longitude) };
  const name = typeof listing.name === 'string' ? listing.name.slice(0, 150) : undefined;
  const images = extractImages(document, nodes, sourceUrl);
  const warnings = [
    'Review the price as total monthly rent and confirm all details before saving.',
    'The public page may omit the exact address and location. Enter the house address or pick the room on the map; household composition is not inferred.',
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
      ...(address ? { address: hasStreet ? address : `${address} · confirm location` } : {}),
      ...(monthly && currency === 'EUR' && price && price > 0 ? { rent: price } : {}),
      ...(roomSize ? { size: roomSize } : {}),
      ...(validCoordinates(geo) ? { location: geo } : {}),
      ...(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { availableFrom: date } : {}),
      ...(typeof listing.description === 'string'
        ? { notes: listing.description.slice(0, 20000) }
        : {}),
      ...(images.length ? { images } : {}),
      sourceUrl,
    },
    warnings,
  };
}

function parseWgGesuchtHtml(
  document: any,
  nodes: Record<string, any>[],
  sourceUrl: string,
): ListingPreview {
  const listing = nodes.find((node) =>
    ['RealEstateListing', 'Apartment', 'Room', 'House', 'Residence', 'Accommodation'].some((type) =>
      typeIs(node, type),
    ),
  );
  const entity = isRecord(listing?.mainEntity)
    ? listing.mainEntity
    : (nodes.find((node) => ['Room', 'Apartment', 'House'].some((type) => typeIs(node, type))) ??
      listing);
  const offers = Array.isArray(listing?.offers) ? listing.offers[0] : listing?.offers;
  const priceSpec = offers?.priceSpecification;

  const domTitle = cleanText(
    document.querySelector('#sliderTopTitle, .headline-detailed-view-title, h1')?.textContent,
  );
  const metaTitle = cleanText(
    document
      .querySelector('meta[property="og:title"], meta[name="twitter:title"]')
      ?.getAttribute('content')
      ?.replace(/\s*[|:-]\s*WG-Gesucht(?:\.de)?$/i, ''),
  );
  const rawTitle =
    domTitle || (typeof listing?.name === 'string' ? cleanText(listing.name) : '') || metaTitle;
  const title = rawTitle ? rawTitle.slice(0, 150) : undefined;

  let rent: number | undefined;
  let baseRent: number | undefined;
  let utilities: number | undefined;
  let deposit: number | undefined;
  let size: number | undefined;
  let availableFrom: string | undefined = parseGermanOrIsoDate(
    typeof offers?.availabilityStarts === 'string' ? offers.availabilityStarts : undefined,
  );

  // Extract from JSON-LD offers/entity if present
  const ldPrice = parsePrice(String(offers?.price ?? priceSpec?.price ?? ''));
  const ldCurrency = offers?.priceCurrency ?? priceSpec?.priceCurrency;
  if (ldPrice && ldPrice > 0 && (!ldCurrency || ldCurrency === 'EUR')) rent = ldPrice;

  const ldFloor = entity?.floorSize;
  if (
    entity &&
    typeIs(entity, 'Room') &&
    (ldFloor?.unitCode === 'MTK' || ldFloor?.unitText === 'm²')
  ) {
    const parsedSize = parsePrice(String(ldFloor.value));
    if (parsedSize && parsedSize > 0) size = parsedSize;
  }

  // Extract from WG-Gesucht key fact blocks and rows
  const factPairs: { label: string; value: string }[] = [];
  for (const valEl of document.querySelectorAll('.key_fact_value')) {
    const parent = valEl.parentElement;
    const labelEl =
      parent?.querySelector('.key_fact_label') ??
      valEl.nextElementSibling ??
      valEl.previousElementSibling;
    const label = cleanText(labelEl?.textContent);
    const value = cleanText(valEl.textContent);
    if (label && value) factPairs.push({ label, value });
  }
  for (const row of document.querySelectorAll('tr, .row')) {
    const cells = row.querySelectorAll('th, td, [class*="col-"]');
    if (cells.length >= 2) {
      const label = cleanText(cells[0]?.textContent);
      const value = cleanText(cells[1]?.textContent);
      if (label && value && label.length < 60 && value.length < 80)
        factPairs.push({ label, value });
    }
  }

  for (const { label, value } of factPairs) {
    if (!rent && /gesamtmiete|warmmiete|total rent/i.test(label)) {
      const parsed = parsePrice(value);
      if (parsed && parsed > 0) rent = parsed;
    } else if (!baseRent && /kaltmiete|base rent/i.test(label)) {
      const parsed = parsePrice(value);
      if (parsed !== undefined) baseRent = parsed;
    } else if (!utilities && /nebenkosten|utilities/i.test(label)) {
      const parsed = parsePrice(value);
      if (parsed !== undefined) utilities = parsed;
    } else if (!deposit && /kaution|deposit/i.test(label)) {
      const parsed = parsePrice(value);
      if (parsed !== undefined) deposit = parsed;
    } else if (!size && /zimmergr[oößs]+e|room size/i.test(label)) {
      const parsed = parsePrice(value);
      if (parsed && parsed > 0) size = parsed;
    } else if (!availableFrom && /frei ab|available from/i.test(label)) {
      availableFrom = parseGermanOrIsoDate(value);
    }
  }

  const bodyText = cleanText(document.body?.textContent);
  if (!rent) {
    const m = /(?:gesamtmiete|warmmiete)\s*[:=]?\s*([\d.,]+)\s*€/i.exec(bodyText);
    const parsed = m ? parsePrice(m[1]) : undefined;
    if (parsed && parsed > 0) rent = parsed;
  }
  if (!baseRent) {
    const m = /kaltmiete\s*[:=]?\s*([\d.,]+)\s*€/i.exec(bodyText);
    const parsed = m ? parsePrice(m[1]) : undefined;
    if (parsed !== undefined) baseRent = parsed;
  }
  if (!utilities) {
    const m = /nebenkosten\s*[:=]?\s*([\d.,]+)\s*€/i.exec(bodyText);
    const parsed = m ? parsePrice(m[1]) : undefined;
    if (parsed !== undefined) utilities = parsed;
  }
  if (!deposit) {
    const m = /kaution\s*[:=]?\s*([\d.,]+)\s*€/i.exec(bodyText);
    const parsed = m ? parsePrice(m[1]) : undefined;
    if (parsed !== undefined) deposit = parsed;
  }
  if (!size) {
    const m = /zimmergr[oößs]+e\s*[:=]?\s*([\d.,]+)\s*(?:m²|m2|sqm)/i.exec(bodyText);
    const parsed = m ? parsePrice(m[1]) : undefined;
    if (parsed && parsed > 0) size = parsed;
  }
  if (!availableFrom) {
    const m =
      /(?:frei ab|available from)\s*[:=]?\s*(\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2})/i.exec(
        bodyText,
      );
    if (m) availableFrom = parseGermanOrIsoDate(m[1]);
  }

  // Address & neighborhood extraction
  const addrNode = document.querySelector('#adresse, [data-testid="address"], a[href="#map"]');
  const domAddress = cleanText(addrNode?.textContent)
    .replace(/\s*karte ansehen\s*$/i, '')
    .trim();
  const ldAddr = entity?.address ?? listing?.address;
  const ldStreet = typeof ldAddr?.streetAddress === 'string' ? cleanText(ldAddr.streetAddress) : '';
  const ldAddress = [ldStreet, ldAddr?.postalCode, ldAddr?.addressLocality]
    .filter((value) => typeof value === 'string' && value.trim() !== '')
    .join(', ');
  const address = domAddress || ldAddress || undefined;
  const neighborhood = inferStuttgartNeighborhood(
    `${address ?? ''} ${title ?? ''} ${cleanText(document.querySelector('.breadcrumb')?.textContent)}`,
  );

  // Coordinates from JSON-LD or data attributes
  const mapEl = document.querySelector('[data-lat][data-lng], [data-latitude][data-longitude]');
  const geo = {
    lat: coordinate(
      entity?.geo?.latitude ??
        listing?.geo?.latitude ??
        mapEl?.getAttribute('data-lat') ??
        mapEl?.getAttribute('data-latitude'),
    ),
    lng: coordinate(
      entity?.geo?.longitude ??
        listing?.geo?.longitude ??
        mapEl?.getAttribute('data-lng') ??
        mapEl?.getAttribute('data-longitude'),
    ),
  };

  // Notes from .freitext blocks or description
  const freitextParts: string[] = [];
  for (const el of document.querySelectorAll('.freitext, [id^="freitext_"]')) {
    const chunk = cleanText(el.textContent);
    if (chunk && !freitextParts.includes(chunk)) freitextParts.push(chunk);
  }
  const metaDesc = cleanText(
    document.querySelector('meta[property="og:description"]')?.getAttribute('content'),
  );
  const notes =
    (
      freitextParts.join('\n\n') ||
      (typeof listing?.description === 'string' ? cleanText(listing.description) : '') ||
      metaDesc
    ).slice(0, 20000) || undefined;

  const images = extractImages(document, nodes, sourceUrl);

  if (!title && !rent && !size)
    throw new ApiError(
      422,
      'NO_LISTING_DATA',
      'This WG-Gesucht page did not expose readable listing details. It may require login or bot verification. Paste its text below instead.',
    );

  const warnings = [
    'Review the extracted WG-Gesucht details before saving, especially total monthly rent.',
  ];
  if (!validCoordinates(geo))
    warnings.push(
      address
        ? 'Exact coordinates were not listed; saving will locate the house address on the map automatically.'
        : 'Exact coordinates were not listed. Enter the house address or pick the spot on the map.',
    );
  if (!rent) warnings.push('Total monthly rent was not explicit; enter it manually.');
  if (!size) warnings.push('Room size was not explicit; enter it manually.');

  return {
    provider: 'wg-gesucht',
    fields: {
      ...(title ? { title } : {}),
      ...(neighborhood ? { neighborhood } : {}),
      ...(address ? { address } : {}),
      ...(rent ? { rent } : {}),
      ...(baseRent !== undefined ? { baseRent } : {}),
      ...(utilities !== undefined ? { utilities } : {}),
      ...(deposit !== undefined ? { deposit } : {}),
      ...(size ? { size } : {}),
      ...(validCoordinates(geo) ? { location: geo } : {}),
      ...(availableFrom ? { availableFrom } : {}),
      ...(notes ? { notes } : {}),
      ...(images.length ? { images } : {}),
      sourceUrl,
    },
    warnings,
  };
}

export function parseListingHtml(html: string, sourceUrl: string): ListingPreview {
  const { document } = parseHTML(html);
  const nodes = collectJsonLdNodes(document);
  let host = '';
  try {
    host = new URL(sourceUrl).hostname.toLowerCase();
  } catch {
    host = '';
  }
  if (isWgGesuchtHost(host)) return parseWgGesuchtHtml(document, nodes, sourceUrl);
  return parseFlatsForFriendzHtml(document, nodes, sourceUrl);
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
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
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
