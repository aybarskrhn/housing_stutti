import { ApiError, isRecord, limitedText } from './http';
import { geocodeAddress, validateGeocodeRequest } from './geocode';
import { importListing } from './listings';
import { routeJourney, validateRouteRequest, type RoutingEnv } from './routing';

export type Env = RoutingEnv & {
  ALLOWED_ORIGINS?: string;
  API_RATE_LIMIT?: { limit: (options: { key: string }) => Promise<{ success: boolean }> };
};

export async function handleRequest(
  request: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const origin = request.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const cors: Record<string, string> = {
    Vary: 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (origin && allowed.includes(origin)) cors['Access-Control-Allow-Origin'] = origin;
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
  if (origin && !allowed.includes(origin))
    return json(
      {
        error: {
          code: 'ORIGIN_DENIED',
          message: 'This site is not configured to use the service.',
        },
      },
      403,
    );
  if (request.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
      },
    });
  const path = new URL(request.url).pathname;
  if (path === '/api/health' && request.method === 'GET')
    return json({
      ok: true,
      walking: Boolean(env.ORS_API_KEY),
      transit: true,
      transitProvider: env.TRIAS_REQUESTOR_REF ? 'trias' : 'transitous',
      listingPreview: ['flatsforfriendz', 'wg-gesucht'],
      geocode: true,
    });
  if (!['/api/route', '/api/listing-preview', '/api/geocode'].includes(path))
    return json({ error: { code: 'NOT_FOUND', message: 'Unknown endpoint.' } }, 404);
  if (request.method !== 'POST')
    return json(
      { error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST for this endpoint.' } },
      405,
    );
  try {
    if (env.API_RATE_LIMIT && !(await env.API_RATE_LIMIT.limit({ key: path })).success)
      throw new ApiError(
        429,
        'RATE_LIMITED',
        'The service is busy. Please wait a minute before trying again.',
      );
    if (!request.headers.get('Content-Type')?.includes('application/json'))
      throw new ApiError(415, 'INVALID_CONTENT_TYPE', 'Send JSON to this endpoint.');
    let payload: unknown;
    try {
      payload = JSON.parse(await limitedText(request, 16384));
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(400, 'INVALID_JSON', 'The request is not valid JSON.');
    }
    if (path === '/api/route')
      return json(await routeJourney(validateRouteRequest(payload), env, fetcher));
    if (path === '/api/geocode')
      return json(await geocodeAddress(validateGeocodeRequest(payload), fetcher));
    if (!isRecord(payload)) throw new ApiError(400, 'INVALID_JSON', 'Provide a listing URL.');
    return json(await importListing(payload.url, fetcher));
  } catch (error) {
    const failure =
      error instanceof ApiError
        ? error
        : new ApiError(
            502,
            'SERVICE_ERROR',
            'The service could not complete this request. Try again later.',
          );
    return json({ error: { code: failure.code, message: failure.message } }, failure.status);
  }
}

export default { fetch: (request: Request, env: Env) => handleRequest(request, env) };
