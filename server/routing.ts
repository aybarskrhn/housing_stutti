import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { validCoordinates } from '../src/storage';
import type { Journey, JourneyLeg, RouteRequest } from '../src/services/types';
import { ApiError, isRecord, limitedText, providerFetch } from './http';

export type RoutingEnv = {
  ORS_API_KEY?: string;
  TRANSIT_ENDPOINT?: string;
  TRIAS_REQUESTOR_REF?: string;
  TRIAS_ENDPOINT?: string;
};
const list = (value: any): any[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
const text = (value: any): string =>
  typeof value === 'string' ? value : isRecord(value) ? text(value.Text ?? value['#text']) : '';
const iso = (value: any): string | undefined =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
  Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : undefined;
const number = (value: unknown) =>
  (typeof value === 'string' && value.trim() !== '') || typeof value === 'number'
    ? Number(value)
    : NaN;
const xmlEscape = (value: string) =>
  value.replace(
    /[<>&"']/g,
    (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]!,
  );

export function validateRouteRequest(value: unknown): RouteRequest {
  if (
    !isRecord(value) ||
    !validCoordinates(value.origin) ||
    !validCoordinates(value.destination) ||
    !['walking', 'transit'].includes(value.mode)
  )
    throw new ApiError(
      400,
      'INVALID_ROUTE',
      'Choose valid origin and destination coordinates and a walking or transit mode.',
    );
  if (
    value.time !== undefined &&
    (!isRecord(value.time) ||
      !['depart', 'arrive'].includes(value.time.kind) ||
      !iso(value.time.at))
  )
    throw new ApiError(400, 'INVALID_TIME', 'Choose a valid departure or arrival time.');
  return {
    origin: { lat: value.origin.lat, lng: value.origin.lng },
    destination: { lat: value.destination.lat, lng: value.destination.lng },
    mode: value.mode,
    ...(value.time ? { time: { kind: value.time.kind, at: iso(value.time.at)! } } : {}),
  };
}

export function parseWalking(data: unknown): Journey {
  const feature = isRecord(data) ? data.features?.[0] : undefined;
  const summary = feature?.properties?.summary;
  if (
    !summary ||
    !Number.isFinite(summary.duration) ||
    summary.duration < 0 ||
    !Number.isFinite(summary.distance) ||
    summary.distance < 0
  )
    throw new ApiError(
      404,
      'NO_ROUTE',
      'No walking route was found for these locations. Try a nearby street or Google Maps.',
    );
  const geometry =
    feature.geometry?.type === 'LineString'
      ? feature.geometry.coordinates?.map((point: number[]) => ({ lng: point[0], lat: point[1] }))
      : undefined;
  return {
    mode: 'walking',
    durationSeconds: summary.duration,
    distanceMeters: summary.distance,
    legs: [{ mode: 'walk', label: 'Walk to your destination', durationSeconds: summary.duration }],
    geometry:
      Array.isArray(geometry) && geometry.length >= 2 && geometry.every(validCoordinates)
        ? geometry
        : undefined,
    provider: 'openrouteservice',
    attribution: '© openrouteservice.org by HeiGIT · Map data © OpenStreetMap contributors',
    fetchedAt: new Date().toISOString(),
    warnings: list(feature.properties.warnings)
      .map((item) => text(item.message))
      .filter(Boolean),
  };
}

export function triasRequest(query: RouteRequest, key: string, now = new Date()): string {
  const point = (name: string, coords: RouteRequest['origin'], at?: string) =>
    `<${name}><LocationRef><GeoPosition><Longitude>${coords.lng}</Longitude><Latitude>${coords.lat}</Latitude></GeoPosition><LocationName><Text>${name}</Text></LocationName></LocationRef>${at ? `<DepArrTime>${xmlEscape(at)}</DepArrTime>` : ''}</${name}>`;
  return `<?xml version="1.0" encoding="UTF-8"?><Trias version="1.2" xmlns="http://www.vdv.de/trias" xmlns:siri="http://www.siri.org.uk/siri"><ServiceRequest><siri:RequestTimestamp>${now.toISOString()}</siri:RequestTimestamp><siri:RequestorRef>${xmlEscape(key)}</siri:RequestorRef><RequestPayload><TripRequest>${point('Origin', query.origin, query.time?.kind === 'arrive' ? undefined : (query.time?.at ?? now.toISOString()))}${point('Destination', query.destination, query.time?.kind === 'arrive' ? query.time.at : undefined)}<Params><NumberOfResults>3</NumberOfResults><IncludeTrackSections>true</IncludeTrackSections><IncludeLegProjection>true</IncludeLegProjection><IncludeIntermediateStops>false</IncludeIntermediateStops></Params></TripRequest></RequestPayload></ServiceRequest></Trias>`;
}

export function durationSeconds(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);
  return match && match.slice(1).some(Boolean)
    ? Number(match[1] || 0) * 86400 +
        Number(match[2] || 0) * 3600 +
        Number(match[3] || 0) * 60 +
        Number(match[4] || 0)
    : undefined;
}

export function parseTransit(xml: string, query: RouteRequest): Journey {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true)
    throw new ApiError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      'The transit provider returned an unreadable response.',
    );
  const parsed = new XMLParser({
    removeNSPrefix: true,
    ignoreAttributes: true,
    parseTagValue: false,
    processEntities: false,
  }).parse(xml);
  const service = parsed.Trias?.ServiceDelivery;
  if (service?.Status === 'false')
    throw new ApiError(
      502,
      'TRANSIT_UNAVAILABLE',
      'The transit provider could not process this request. Check the service credentials or try later.',
    );
  const delivery = service?.DeliveryPayload?.TripResponse;
  const trips = list(delivery?.TripResult)
    .map((item) => item.Trip)
    .filter(
      (trip) =>
        isRecord(trip) &&
        trip.Cancelled !== 'true' &&
        Number.isFinite(Date.parse(trip.StartTime)) &&
        Number.isFinite(Date.parse(trip.EndTime)),
    );
  // Apply the requested time to the candidate trips as well as to the provider request.
  const at = query.time ? Date.parse(query.time.at) : undefined;
  const eligible = trips.filter(
    (trip) =>
      !list(trip.TripLeg).some(
        (leg) => leg.TimedLeg?.Cancelled === 'true' || leg.TimedLeg?.Service?.Cancelled === 'true',
      ) &&
      (at === undefined ||
        (query.time?.kind === 'arrive'
          ? Date.parse(trip.EndTime) <= at
          : Date.parse(trip.StartTime) >= at)),
  );
  eligible.sort((a, b) =>
    query.time?.kind === 'arrive'
      ? Date.parse(b.StartTime) - Date.parse(a.StartTime)
      : Date.parse(a.StartTime) - Date.parse(b.StartTime),
  );
  const trip = eligible[0];
  if (!trip)
    throw new ApiError(
      404,
      'NO_ROUTE',
      'No public transport connection was found for this time. Try a different time or a nearby location.',
    );
  const legs: JourneyLeg[] = [];
  const geometry: { lat: number; lng: number }[] = [];
  for (const leg of list(trip.TripLeg)) {
    const timed = leg.TimedLeg;
    if (timed?.Service?.Cancelled === 'true' || timed?.Cancelled === 'true')
      throw new ApiError(
        404,
        'NO_ROUTE',
        'This transit connection has been cancelled. Try another departure time.',
      );
    const walking = leg.InterchangeLeg ?? leg.ContinuousLeg;
    if (timed) {
      const departure = iso(
        timed.LegBoard?.ServiceDeparture?.EstimatedTime ??
          timed.LegBoard?.ServiceDeparture?.TimetabledTime,
      );
      const arrival = iso(
        timed.LegAlight?.ServiceArrival?.EstimatedTime ??
          timed.LegAlight?.ServiceArrival?.TimetabledTime,
      );
      const line =
        text(timed.Service?.PublishedLineName) ||
        text(timed.Service?.Mode?.PtMode) ||
        'Public transport';
      const destination = text(timed.Service?.DestinationText);
      legs.push({
        mode: 'transit',
        label: `${line}${destination ? ` → ${destination}` : ''}`,
        line,
        from: text(timed.LegBoard?.StopPointName),
        to: text(timed.LegAlight?.StopPointName),
        departure,
        arrival,
        durationSeconds:
          departure && arrival
            ? Math.max(0, (Date.parse(arrival) - Date.parse(departure)) / 1000)
            : undefined,
      });
    } else if (walking) {
      legs.push({
        mode: 'walk',
        label: 'Walk / transfer',
        durationSeconds: durationSeconds(walking.Duration),
        from: text(walking.LegStart?.LocationName),
        to: text(walking.LegEnd?.LocationName),
      });
    }
    const projection = (timed ?? walking)?.LegProjection ?? leg.LegProjection;
    for (const position of list(projection?.Position)) {
      const point = position.GeoPosition ?? position;
      const coords = { lat: number(point.Latitude), lng: number(point.Longitude) };
      if (validCoordinates(coords)) geometry.push(coords);
    }
  }
  const elapsed = (Date.parse(trip.EndTime) - Date.parse(trip.StartTime)) / 1000;
  if (elapsed < 0 || !legs.length)
    throw new ApiError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      'The transit provider returned an incomplete connection.',
    );
  return {
    mode: 'transit',
    durationSeconds: elapsed,
    departure: iso(trip.StartTime),
    arrival: iso(trip.EndTime),
    transfers: Math.max(0, legs.filter((leg) => leg.mode === 'transit').length - 1),
    legs,
    geometry: geometry.length >= 2 ? geometry : undefined,
    provider: 'MobiData BW · TRIAS',
    attribution: 'Journey information: MobiData BW / EFA-BW and participating transport operators',
    fetchedAt: new Date().toISOString(),
    warnings: [
      'Times include the returned walking and transfer sections. Delays are included only where supplied by the operator.',
    ],
  };
}

export function decodePolyline(encoded: string, precision = 7): { lat: number; lng: number }[] {
  if (!encoded || !Number.isInteger(precision) || precision < 1 || precision > 8) return [];
  const factor = 10 ** precision;
  const coords: { lat: number; lng: number }[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      if (index >= encoded.length) return [];
      byte = encoded.charCodeAt(index++) - 63;
      if (byte < 0) return [];
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0;
    shift = 0;
    do {
      if (index >= encoded.length) return [];
      byte = encoded.charCodeAt(index++) - 63;
      if (byte < 0) return [];
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    const point = { lat: lat / factor, lng: lng / factor };
    if (validCoordinates(point)) coords.push(point);
  }
  return coords;
}

export function transitousUrl(
  query: RouteRequest,
  endpoint = 'https://api.transitous.org/api/v1/plan',
  now = new Date(),
): string {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    fromPlace: `${query.origin.lat},${query.origin.lng}`,
    toPlace: `${query.destination.lat},${query.destination.lng}`,
    time: query.time?.at ?? now.toISOString(),
    arriveBy: query.time?.kind === 'arrive' ? 'true' : 'false',
  }).toString();
  return url.href;
}

function selectTransitousItinerary(
  candidates: unknown,
  query: RouteRequest,
): Record<string, any> | undefined {
  const at = query.time ? Date.parse(query.time.at) : undefined;
  const eligible = list(candidates).filter((item) => {
    if (!isRecord(item) || !iso(item.startTime) || !iso(item.endTime)) return false;
    const legs = list(item.legs);
    if (!legs.length || legs.some((leg) => !isRecord(leg) || leg.cancelled === true)) return false;
    if (at === undefined) return true;
    return query.time?.kind === 'arrive'
      ? Date.parse(item.endTime) <= at
      : Date.parse(item.startTime) >= at;
  });
  eligible.sort((a, b) =>
    query.time?.kind === 'arrive'
      ? Date.parse(b.startTime) - Date.parse(a.startTime)
      : Date.parse(a.endTime) - Date.parse(b.endTime) ||
        Date.parse(a.startTime) - Date.parse(b.startTime),
  );
  return eligible[0];
}

export function parseTransitous(data: unknown, query: RouteRequest): Journey {
  if (!isRecord(data))
    throw new ApiError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      'The transit provider returned an unreadable response.',
    );
  const itinerary =
    selectTransitousItinerary(data.itineraries, query) ??
    selectTransitousItinerary(data.direct, query);
  if (!itinerary)
    throw new ApiError(
      404,
      'NO_ROUTE',
      'No public transport connection was found for this time. Try a different time or a nearby location.',
    );
  const stopName = (place: unknown): string | undefined => {
    const name = isRecord(place) && typeof place.name === 'string' ? place.name.trim() : '';
    return name && name !== 'START' && name !== 'END' ? name : undefined;
  };
  const legs: JourneyLeg[] = [];
  const geometry: { lat: number; lng: number }[] = [];
  for (const leg of list(itinerary.legs)) {
    const legMode = typeof leg.mode === 'string' ? leg.mode.toUpperCase() : '';
    const legStart = iso(leg.startTime);
    const legEnd = iso(leg.endTime);
    const legDuration =
      typeof leg.duration === 'number' && Number.isFinite(leg.duration) && leg.duration >= 0
        ? leg.duration
        : legStart && legEnd
          ? Math.max(0, (Date.parse(legEnd) - Date.parse(legStart)) / 1000)
          : undefined;
    const from = stopName(leg.from);
    const to = stopName(leg.to);
    if (legMode === 'WALK' || legMode === 'BIKE') {
      legs.push({
        mode: 'walk',
        label: 'Walk / transfer',
        durationSeconds: legDuration,
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      });
    } else {
      const line =
        (typeof leg.routeShortName === 'string' && leg.routeShortName.trim()) ||
        (typeof leg.mode === 'string' && leg.mode.trim()) ||
        'Public transport';
      const destination = typeof leg.headsign === 'string' ? leg.headsign.trim() : '';
      legs.push({
        mode: 'transit',
        label: `${line}${destination ? ` → ${destination}` : ''}`,
        line,
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(legStart ? { departure: legStart } : {}),
        ...(legEnd ? { arrival: legEnd } : {}),
        ...(legDuration !== undefined ? { durationSeconds: legDuration } : {}),
      });
    }
    if (isRecord(leg.legGeometry) && typeof leg.legGeometry.points === 'string') {
      const precision =
        typeof leg.legGeometry.precision === 'number' ? leg.legGeometry.precision : 7;
      geometry.push(...decodePolyline(leg.legGeometry.points, precision));
    }
  }
  const elapsed =
    typeof itinerary.duration === 'number' &&
    Number.isFinite(itinerary.duration) &&
    itinerary.duration >= 0
      ? itinerary.duration
      : (Date.parse(itinerary.endTime) - Date.parse(itinerary.startTime)) / 1000;
  if (elapsed < 0 || !legs.length)
    throw new ApiError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      'The transit provider returned an incomplete connection.',
    );
  return {
    mode: 'transit',
    durationSeconds: elapsed,
    departure: iso(itinerary.startTime),
    arrival: iso(itinerary.endTime),
    transfers: Math.max(0, legs.filter((leg) => leg.mode === 'transit').length - 1),
    legs,
    geometry: geometry.length >= 2 ? geometry : undefined,
    provider: 'Transitous · MOTIS',
    attribution:
      'Journey information: Transitous (transitous.org/sources) · Map data © OpenStreetMap contributors',
    fetchedAt: new Date().toISOString(),
    warnings: [
      'Times include walking and transfer sections. Live delays are included only where supplied by the operator.',
    ],
  };
}

export async function routeJourney(
  query: RouteRequest,
  env: RoutingEnv,
  fetcher: typeof fetch = fetch,
): Promise<Journey> {
  let response: Response;
  let transitProvider: 'trias' | 'transitous' | undefined;
  if (query.mode === 'walking') {
    if (!env.ORS_API_KEY)
      throw new ApiError(
        503,
        'NOT_CONFIGURED',
        'Walking routes are not connected yet. Open this trip in Google Maps, or ask the site owner to configure openrouteservice.',
      );
    response = await providerFetch(
      'https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson',
      {
        method: 'POST',
        headers: { Authorization: env.ORS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          coordinates: [
            [query.origin.lng, query.origin.lat],
            [query.destination.lng, query.destination.lat],
          ],
          instructions: false,
        }),
      },
      fetcher,
    );
  } else if (env.TRIAS_REQUESTOR_REF) {
    transitProvider = 'trias';
    const endpoint = env.TRIAS_ENDPOINT || 'https://efa-bw.de/trias';
    if (!endpoint.startsWith('https://'))
      throw new ApiError(503, 'NOT_CONFIGURED', 'The transit provider endpoint must use HTTPS.');
    response = await providerFetch(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
        body: triasRequest(query, env.TRIAS_REQUESTOR_REF),
      },
      fetcher,
    );
  } else {
    transitProvider = 'transitous';
    const endpoint = env.TRANSIT_ENDPOINT || 'https://api.transitous.org/api/v1/plan';
    if (!endpoint.startsWith('https://'))
      throw new ApiError(503, 'NOT_CONFIGURED', 'The transit provider endpoint must use HTTPS.');
    response = await providerFetch(
      transitousUrl(query, endpoint),
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ZimmerStuttgart/1.0 (+https://github.com/aybarskrhn/housing_stutti)',
        },
      },
      fetcher,
    );
  }
  if (response.status === 429)
    throw new ApiError(
      429,
      'PROVIDER_LIMIT',
      'The routing provider is busy. Please wait a minute and try again.',
    );
  if (!response.ok)
    throw new ApiError(
      502,
      'PROVIDER_ERROR',
      response.status === 401 || response.status === 403
        ? 'The routing provider rejected the service credentials. You can still open this trip in Google Maps.'
        : 'The routing provider could not find or calculate this journey. Try another time or location.',
    );
  const body = await limitedText(response, 2 * 1024 * 1024);
  if (transitProvider === 'trias') return parseTransit(body, query);
  try {
    const parsed = JSON.parse(body);
    return transitProvider === 'transitous' ? parseTransitous(parsed, query) : parseWalking(parsed);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      query.mode === 'transit'
        ? 'The transit provider returned an unreadable response.'
        : 'The walking provider returned an unreadable response.',
    );
  }
}
