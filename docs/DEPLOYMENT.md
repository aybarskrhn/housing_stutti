# Publishing zimmer.

The intended repository is [aybarskrhn/housing_stutti](https://github.com/aybarskrhn/housing_stutti). Its standard project Pages address will be [aybarskrhn.github.io/housing_stutti/](https://aybarskrhn.github.io/housing_stutti/) once published.

## GitHub Pages

1. Push this project to the repository’s default branch (`main` or `master`). Do not commit `.env`, `server/.dev.vars`, API keys, or personal shortlist exports.
2. In the GitHub repository, open **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. Run **Test and deploy GitHub Pages** from the Actions tab, or push a change to the default branch. The workflow checks formatting, runs unit/API and browser tests, builds the UI and Worker, and publishes only `dist/` to Pages.
4. Open the URL reported by the deployment job. It derives Vite’s base path from GitHub Pages configuration, so assets work under `/housing_stutti/` and under a custom domain.

Pull requests run the checks without publishing. To change to an unusual default branch name, update the workflow’s push branch list. Only the repository’s actual default branch is deployed.

The site works immediately with manual room entry, source links, pasted-text extraction, map locations, local saving, comparisons, and Google Maps directions buttons. Each visitor’s shortlist remains in their own browser. Provider-backed features are connected separately below.

GitHub Pages is static hosting; it cannot execute the Worker. See [GitHub’s hosting description](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) and [Vite’s Pages deployment guidance](https://vite.dev/guide/static-deploy.html).

## Optional API: Cloudflare Worker

The Worker provides these endpoints:

| Endpoint                    | Purpose                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| `GET /api/health`           | Reports which routing providers are configured; never returns keys                                 |
| `POST /api/route`           | Accepts origin/destination coordinates, walking/transit mode, optional departure/arrival timestamp |
| `POST /api/listing-preview` | Reads supported public flatsforfriendz offers and returns draft fields and warnings                |

Create a Cloudflare account if you do not have one. From this project:

```sh
npx wrangler login
npm run check:api
npm run deploy:api
```

Authentication and account creation are steps for the account owner. Deployment creates the `zimmer-stuttgart-api` Worker and its `workers.dev` address. Review Cloudflare’s current plan and limits before deploying. There is no database binding.

The `ALLOWED_ORIGINS` setting already includes `https://aybarskrhn.github.io` and local development. Update it in `server/wrangler.jsonc` if you use another account/domain; specify origins, not repository paths. A binding applies an approximate shared limit of 30 requests per minute per API endpoint per Cloudflare location. CORS controls browser access; it does not authenticate callers or impose a hard global cost cap. Provider quotas should also be configured in their dashboards before broad public use. See [Cloudflare’s rate-limit documentation](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

After deploying the API, add a GitHub **repository variable** under **Settings → Secrets and variables → Actions → Variables**:

```text
VITE_API_BASE_URL=https://zimmer-stuttgart-api.YOUR-SUBDOMAIN.workers.dev
```

This URL is public configuration. Trigger a Pages rebuild to include it in the frontend. Never place private credentials in `VITE_` variables, because Vite embeds those into browser JavaScript.

### Walking: openrouteservice

Obtain a key from [openrouteservice](https://openrouteservice.org/). Add it as a Worker secret:

```sh
npx wrangler secret put ORS_API_KEY --config server/wrangler.jsonc
```

Paste the key at Wrangler’s prompt. The Worker calls HeiGIT’s `openrouteservice/v2/directions/foot-walking/geojson` endpoint with longitude/latitude pairs, returns duration and actual pedestrian distance, and draws supplied route geometry. Requests time out rather than leaving the interface waiting indefinitely. Provider attribution remains visible with results.

### Transit: Transitous (default) / optional MobiData BW TRIAS

By default, public transport queries use [Transitous](https://transitous.org/) (`https://api.transitous.org/api/v1/plan`), which requires no API key and covers Stuttgart / VVS connections, walking/transfer legs, line names, supplied realtime timestamps, and decoded route geometry. Respect Transitous’s non-commercial usage terms, `User-Agent` identification, and rate limits (`TRANSIT_ENDPOINT` can be overridden in `server/wrangler.jsonc`).

If you later obtain a TRIAS 1.2 `RequestorRef` from [MobiData BW](https://mobidata-bw.de/pages/trias-api), setting `TRIAS_REQUESTOR_REF` switches transit routing to TRIAS:

```sh
npx wrangler secret put TRIAS_REQUESTOR_REF --config server/wrangler.jsonc
```

The default TRIAS endpoint is `https://efa-bw.de/trias`; change `TRIAS_ENDPOINT` if the provider assigns a different HTTPS endpoint.

Times entered in the UI refer to Stuttgart (Europe/Berlin). Invalid spring DST times are rejected; the repeated autumn hour uses its earlier occurrence. Transit results depend on the requested date and the operator data available at query time. Missing services, expired credentials, rate limits, and absent connections are shown as errors with an external Google Maps option.

The adapters can be tested with fixtures before obtaining keys. A live end-to-end routing check still requires valid credentials; fixture tests do not establish live service availability.

### Listing previews

Public flatsforfriendz offer URLs shaped like `/listing/offer/<uuid>` are supported. The importer was checked against a public offer’s `RealEstateListing` JSON-LD structure. It extracts title, explicitly monthly EUR price, explicit room area, availability, address text, and description where present. It does not import photos or infer household composition. An apartment’s total floor area is not treated as a room’s size.

Every preview opens as an editable draft. Users confirm total monthly rent and place the map pin when exact coordinates are unavailable. Pages requiring login, expired listings, missing metadata, oversized content, unsupported domains, and unsafe redirects return a useful fallback. Only HTTPS offer URLs on the explicit host allowlist are fetched; redirects are checked before being followed, responses are bounded, and page scripts are never executed.

Automatic WG-Gesucht fetching is disabled: its [terms §7.12](https://www.wg-gesucht.de/agb.html) require prior consent for reproducing offers. Users can preserve a source link and enter their own notes or paste listing text for local field extraction. Expanding automated import support requires checking each site’s access and reuse conditions; the existence of public metadata alone is not blanket permission to republish listings.

## Local API development

Copy `server/.dev.vars.example` to `server/.dev.vars` and fill in any provider credentials you have. The file is ignored by Git. Start these in separate terminals:

```sh
npm run dev:api
npm run dev
```

Vite proxies `/api` to the local Worker on port 8787. Neither provider key is needed for public flatsforfriendz previews. Without routing keys, the API reports the missing integration explicitly and Google Maps links remain available.

For a frontend pointing at an already deployed Worker, copy `.env.example` to `.env.local`, set `VITE_API_BASE_URL`, and restart Vite. Add the development origin to the Worker’s allowlist if necessary.

## Verification

```sh
npm run format:check
npm test
npm run test:e2e
npm run build
npm run check:api
```

Browser tests intercept provider requests and community map tiles. A separate live preview smoke check can use a public supported listing via the local API; no imported data is saved until a user submits the room form. The Worker disables built-in request observability and returns `Cache-Control: no-store`; it does not persist room descriptions, route requests, or credentials in browser exports.
