import { describe, expect, it, vi } from 'vitest';
import { handleRequest } from './index';
import { geocodeAddress, normalizeGeocodeQuery, validateGeocodeRequest } from './geocode';
import { importListing, parseListingHtml, validateListingUrl } from './listings';
import {
  decodePolyline,
  durationSeconds,
  parseTransit,
  parseTransitous,
  routeJourney,
  transitousUrl,
  triasRequest,
  validateRouteRequest,
} from './routing';
import { listingHtml, transitXml, transitousJson, walkingJson, wgGesuchtHtml } from './fixtures';
import type { RouteRequest } from '../src/services/types';

const sourceUrl = 'https://flatsforfriendz.com/listing/offer/00000000-0000-4000-8000-000000000001';
const route: RouteRequest = {
  origin: { lat: 48.77, lng: 9.16 },
  destination: { lat: 48.7841, lng: 9.1816 },
  mode: 'walking',
};
const req = (path: string, value: unknown, origin = 'https://aybarskrhn.github.io') =>
  new Request(`https://api.example${path}`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
const env = { ALLOWED_ORIGINS: 'https://aybarskrhn.github.io' };

describe('listing boundary', () => {
  it('extracts monthly EUR room facts and images from the verified flatsforfriendz JSON-LD shape', () => {
    const result = parseListingHtml(listingHtml, sourceUrl);
    expect(result.fields).toMatchObject({
      title: 'A fictional room in Stuttgart',
      rent: 580,
      size: 19,
      availableFrom: '2027-01-01',
      images: [
        'https://assets.flatsforfriendz.com/rooms/room-hero.jpg',
        'https://assets.flatsforfriendz.com/rooms/room-kitchen.jpg',
      ],
      sourceUrl,
    });
    expect(result.fields).not.toHaveProperty('location');
    expect(result.fields).not.toHaveProperty('composition');
    expect(result.warnings.join(' ')).toContain('map');
  });
  it('extracts WG-Gesucht facts, address, and deduplicated house images while filtering avatars/SVGs', () => {
    const wgUrl = 'https://www.wg-gesucht.de/wg-zimmer-in-Stuttgart-West.1234567.html';
    const result = parseListingHtml(wgGesuchtHtml, wgUrl);
    expect(result.provider).toBe('wg-gesucht');
    expect(result.fields).toMatchObject({
      title: 'Bright room in Stuttgart-West',
      neighborhood: 'Stuttgart-West',
      address: 'Rotebühlstraße 80, 70178 Stuttgart (Stuttgart-West)',
      rent: 620,
      baseRent: 510,
      utilities: 110,
      deposit: 1000,
      size: 21,
      availableFrom: '2027-02-01',
      sourceUrl: wgUrl,
      images: [
        'https://img.wg-gesucht.de/media/up/2027/01/room-main.sized.jpg',
        'https://img.wg-gesucht.de/media/up/2027/01/room-main.large.jpg',
        'https://www.wg-gesucht.de/media/up/2027/01/kitchen.sized.jpg',
      ],
    });
    expect(result.fields.notes).toContain('Sunny 21 sqm room');
    expect(result.fields).not.toHaveProperty('location');
    expect(result.fields).not.toHaveProperty('composition');
  });
  it('extracts lazy-loaded, srcset, background-image, and __NEXT_DATA__ images without placeholder short-circuiting', () => {
    const wgUrl = 'https://www.wg-gesucht.de/wg-zimmer-in-Stuttgart-West.7654321.html';
    const lazyHtml = `<html><head></head><body>
      <h1 id="sliderTopTitle">Lazy gallery room</h1>
      <div id="sliderTop">
        <div class="sp-slide" style="background-image: url('https://img.wg-gesucht.de/media/up/2027/01/bg-slide.jpg')">
          <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" data-original="https://img.wg-gesucht.de/media/up/2027/01/room-original.jpg" />
        </div>
        <picture>
          <source srcset="/media/up/2027/01/room-small.jpg 400w, /media/up/2027/01/room-hd.jpg 1200w" />
          <img src="/img/placeholder.png" />
        </picture>
      </div>
      <script>var photos = ["https://img.wg-gesucht.de/media/up/2027/01/from-script.webp"];</script>
      <div><span class="key_fact_value">600€</span><span class="key_fact_label">Gesamtmiete</span></div>
      <div><span class="key_fact_value">18m²</span><span class="key_fact_label">Zimmergröße</span></div>
    </body></html>`;
    const wgResult = parseListingHtml(lazyHtml, wgUrl);
    expect(wgResult.fields.images).toEqual([
      'https://img.wg-gesucht.de/media/up/2027/01/room-original.jpg',
      'https://www.wg-gesucht.de/media/up/2027/01/room-hd.jpg',
      'https://img.wg-gesucht.de/media/up/2027/01/bg-slide.jpg',
      'https://img.wg-gesucht.de/media/up/2027/01/from-script.webp',
    ]);

    const nextHtml = `<html><head>
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"RealEstateListing","name":"Next room","offers":{"price":550,"priceCurrency":"EUR","priceSpecification":{"unitCode":"MON"}},"mainEntity":{"@type":"Room","floorSize":{"value":16,"unitCode":"MTK"}}}</script>
      <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"offer":{"images":["https://assets.flatsforfriendz.com/rooms/next-1.jpg","https://assets.flatsforfriendz.com/rooms/next-2.webp"],"owner":{"avatar":"https://assets.flatsforfriendz.com/users/me.jpg"}}}}}</script>
    </head><body></body></html>`;
    const ffResult = parseListingHtml(nextHtml, sourceUrl);
    expect(ffResult.fields.images).toEqual([
      'https://assets.flatsforfriendz.com/rooms/next-1.jpg',
      'https://assets.flatsforfriendz.com/rooms/next-2.webp',
    ]);
  });
  it('does not mistake whole-flat size or non-monthly/non-EUR prices for room facts', () => {
    const result = parseListingHtml(
      listingHtml.replace('"@type":"Room"', '"@type":"Apartment"').replace('"MON"', '"DAY"'),
      sourceUrl,
    );
    expect(result.fields.rent).toBeUndefined();
    expect(result.fields.size).toBeUndefined();
  });
  it('supports http/https wg-gesucht offer links and rejects arbitrary destinations, credentials, and non-listing paths', () => {
    expect(
      validateListingUrl('http://wg-gesucht.de/wg-zimmer-in-Stuttgart-West.1234567.html').href,
    ).toBe('https://wg-gesucht.de/wg-zimmer-in-Stuttgart-West.1234567.html');
    expect(validateListingUrl('https://www.wg-gesucht.de/en/1234567.html?utm=1#top').href).toBe(
      'https://www.wg-gesucht.de/en/1234567.html',
    );
    for (const url of [
      'http://127.0.0.1/',
      'https://flatsforfriendz.com.attacker.test/listing/offer/test',
      'https://user:pass@flatsforfriendz.com/',
      'https://flatsforfriendz.com:8080/',
      'https://flatsforfriendz.com/en/explore',
      'http://wg-gesucht.de/',
      'https://www.wg-gesucht.de/room.html',
      'https://www.wg-gesucht.de/wg-zimmer-in-Stuttgart.124.0.1.0.html',
      'file:///etc/passwd',
    ])
      expect(() => validateListingUrl(url)).toThrow();
  });
  it('validates every redirect before following it', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/private' } }),
    );
    await expect(importListing(sourceUrl, fetcher)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('offers text import for expired or unreadable pages, without executing scripts', async () => {
    expect(() =>
      parseListingHtml('<script>throw new Error("must never run")</script>', sourceUrl),
    ).toThrow('does not expose');
    await expect(
      importListing(
        sourceUrl,
        vi.fn(async () => new Response('', { status: 403 })),
      ),
    ).rejects.toThrow('publicly');
  });
});

describe('routing providers', () => {
  it('uses longitude/latitude for ORS and normalizes pedestrian route geometry', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(walkingJson));
    const result = await routeJourney(route, { ORS_API_KEY: 'test-secret' }, fetcher);
    expect(fetcher.mock.calls[0][0]).toBe(
      'https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson',
    );
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string).coordinates[0]).toEqual([
      9.16, 48.77,
    ]);
    expect(result.durationSeconds).toBe(840);
    expect(result.geometry?.[0]).toEqual({ lat: 48.77, lng: 9.16 });
    expect(JSON.stringify(result)).not.toContain('test-secret');
  });
  it('queries Transitous without a key, decodes leg geometry, and handles arrive/direct routes', async () => {
    const url = transitousUrl({
      ...route,
      mode: 'transit',
      time: { kind: 'arrive', at: '2027-01-12T08:30:00Z' },
    });
    expect(url).toContain('fromPlace=48.77%2C9.16');
    expect(url).toContain('toPlace=48.7841%2C9.1816');
    expect(url).toContain('arriveBy=true');
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(transitousJson));
    const result = await routeJourney({ ...route, mode: 'transit' }, {}, fetcher);
    expect((fetcher.mock.calls[0][1]?.headers as Record<string, string>)['User-Agent']).toContain(
      'ZimmerStuttgart',
    );
    expect(result.provider).toBe('Transitous · MOTIS');
    expect(result.durationSeconds).toBe(1260);
    expect(result.transfers).toBe(0);
    expect(result.legs.map((leg) => leg.mode)).toEqual(['walk', 'transit', 'walk']);
    expect(result.legs[1].line).toBe('U1');
    expect(result.legs[0].from).toBeUndefined();
    expect(result.legs[0].to).toBe('Marienplatz');
    expect(result.geometry?.length).toBeGreaterThanOrEqual(2);
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC', 5)).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
    ]);
    expect(() =>
      parseTransitous(
        {
          itineraries: [
            {
              ...transitousJson.itineraries[0],
              legs: [{ ...transitousJson.itineraries[0].legs[0], cancelled: true }],
            },
          ],
        },
        { ...route, mode: 'transit' },
      ),
    ).toThrow('No public');
    const direct = parseTransitous(
      { itineraries: [], direct: [transitousJson.itineraries[0]] },
      { ...route, mode: 'transit' },
    );
    expect(direct.durationSeconds).toBe(1260);
  });
  it('constructs TRIAS departure/arrival queries with escaped credentials', () => {
    const xml = triasRequest(
      { ...route, mode: 'transit', time: { kind: 'arrive', at: '2027-01-12T08:00:00Z' } },
      'test&key',
    );
    expect(xml).toContain('test&amp;key');
    expect(xml).toMatch(/<Destination>[\s\S]*<DepArrTime>2027-01-12T08:00:00Z/);
    expect(xml.match(/<DepArrTime>/g)).toHaveLength(1);
  });
  it('parses namespaced transit legs, walking, transfers, and supplied realtime timestamps', () => {
    const result = parseTransit(transitXml, { ...route, mode: 'transit' });
    expect(result.durationSeconds).toBe(22 * 60);
    expect(result.transfers).toBe(0);
    expect(result.legs.map((leg) => leg.mode)).toEqual(['walk', 'transit', 'walk']);
    expect(result.legs[1].departure).toBe('2027-01-12T08:05:00.000Z');
    expect(result.legs[1].line).toBe('U9');
    expect(result.geometry).toBeUndefined();
    expect(durationSeconds('P1DT2H3M4S')).toBe(93784);
  });
  it('rejects invalid coordinates/timestamps, absent routes, cancelled trips, and XML entities', () => {
    expect(() => validateRouteRequest({ ...route, origin: { lat: 91, lng: 9 } })).toThrow();
    expect(() => validateRouteRequest({ ...route, time: { kind: 'depart', at: '12' } })).toThrow();
    expect(() => parseTransit('<Trias/>', { ...route, mode: 'transit' })).toThrow('No public');
    expect(() =>
      parseTransit(
        transitXml.replace('<trias:Trip>', '<trias:Trip><trias:Cancelled>true</trias:Cancelled>'),
        { ...route, mode: 'transit' },
      ),
    ).toThrow();
    expect(() =>
      parseTransit('<!DOCTYPE x [<!ENTITY x SYSTEM "file:///x">]><Trias/>', route),
    ).toThrow('unreadable');
  });
  it('honors arrival deadlines and reports provider limits and missing credentials clearly', async () => {
    expect(() =>
      parseTransit(transitXml, {
        ...route,
        mode: 'transit',
        time: { kind: 'arrive', at: '2027-01-12T08:10:00Z' },
      }),
    ).toThrow('No public');
    const fetcher = vi.fn(async () => new Response('', { status: 429 }));
    await expect(routeJourney(route, {}, fetcher)).rejects.toThrow('not connected');
    expect(fetcher).not.toHaveBeenCalled();
    await expect(routeJourney(route, { ORS_API_KEY: 'key' }, fetcher)).rejects.toThrow('busy');
  });
});

describe('HTTP API', () => {
  it('serves allowed-origin requests and denies other origins before contacting a provider', async () => {
    const fetcher = vi.fn(async () => Response.json(walkingJson));
    const ok = await handleRequest(
      req('/api/route', route),
      { ...env, ORS_API_KEY: 'key' },
      fetcher,
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://aybarskrhn.github.io');
    const denied = await handleRequest(
      req('/api/route', route, 'https://other.example'),
      env,
      fetcher,
    );
    expect(denied.status).toBe(403);
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('enforces method, payload size, request limits, and provider setup without exposing secrets', async () => {
    expect((await handleRequest(new Request('https://api.example/api/route'), env)).status).toBe(
      405,
    );
    expect(
      (await handleRequest(req('/api/listing-preview', { url: 'x'.repeat(20000) }), env)).status,
    ).toBe(413);
    const limited = await handleRequest(req('/api/route', route), {
      ...env,
      API_RATE_LIMIT: { limit: async () => ({ success: false }) },
    });
    expect(limited.status).toBe(429);
    const missing = await handleRequest(req('/api/route', route), env);
    expect(missing.status).toBe(503);
    const health = await handleRequest(new Request('https://api.example/api/health'), {
      ...env,
      ORS_API_KEY: 'never expose this',
    });
    expect(await health.json()).toMatchObject({
      walking: true,
      transit: true,
      transitProvider: 'transitous',
      listingPreview: ['flatsforfriendz', 'wg-gesucht'],
      geocode: true,
    });
  });
});

describe('address geocoding', () => {
  it('validates addresses, defaults bare street queries to Stuttgart, and returns coordinates', async () => {
    expect(() => validateGeocodeRequest({ address: 'ab' })).toThrow();
    expect(() =>
      validateGeocodeRequest({ address: '70176, Stuttgart · confirm location' }),
    ).toThrow();
    expect(normalizeGeocodeQuery('Rotebühlstraße 80')).toBe('Rotebühlstraße 80, Stuttgart');
    expect(normalizeGeocodeQuery('Königstraße 10, Esslingen')).toBe('Königstraße 10, Esslingen');

    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json([
        { lat: '48.7745', lon: '9.1672', display_name: 'Rotebühlstraße 80, Stuttgart' },
      ]),
    );
    const response = await handleRequest(
      req('/api/geocode', { address: 'Rotebühlstraße 80' }),
      env,
      fetcher,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      location: { lat: 48.7745, lng: 9.1672 },
      displayName: 'Rotebühlstraße 80, Stuttgart',
    });
    expect(fetcher.mock.calls[0][0]).toContain('nominatim.openstreetmap.org');
  });

  it('reports missing addresses and rate limits cleanly', async () => {
    await expect(
      geocodeAddress(
        'Nowhere 999',
        vi.fn(async () => Response.json([])),
      ),
    ).rejects.toThrow('Could not find coordinates');
    await expect(
      geocodeAddress(
        'Rotebühlstraße 80',
        vi.fn(async () => new Response('', { status: 429 })),
      ),
    ).rejects.toThrow('busy');
  });
});
