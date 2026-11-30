import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { validCoordinates } from '../src/storage';
import type { Journey, JourneyLeg, RouteRequest } from '../src/services/types';
import { ApiError, isRecord, limitedText, providerFetch } from './http';

export type RoutingEnv = {
  ORS_API_KEY?: string;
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

export async function routeJourney(
  query: RouteRequest,
  env: RoutingEnv,
  fetcher: typeof fetch = fetch,
): Promise<Journey> {
  let response: Response;
  if (query.mode === 'walking') {
    if (!env.ORS_API_KEY)
      throw new ApiError(
        503,
        'NOT_CONFIGURED',
        'Walking routes are not connected yet. Open this trip in Google Maps, or ask the site owner to configure openrouteservice.',
      );
    response = await providerFetch(
      'https://api.openrouteservice.org/v2/directions/foot-walking/geojson',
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
  } else {
    if (!env.TRIAS_REQUESTOR_REF)
      throw new ApiError(
        503,
        'NOT_CONFIGURED',
        'Public transport is not connected yet. Open this trip in Google Maps, or ask the site owner to configure MobiData BW.',
      );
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
  if (query.mode === 'transit') return parseTransit(body, query);
  try {
    return parseWalking(JSON.parse(body));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      502,
      'INVALID_PROVIDER_RESPONSE',
      'The walking provider returned an unreadable response.',
    );
  }
}
