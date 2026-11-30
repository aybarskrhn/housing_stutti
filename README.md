# zimmer.

A map-first shortlist for finding a WG room in Stuttgart. Explore fictional rooms now, then bring in your own listings when you find them.

## Run locally

Use Node.js 24 and npm. From this directory:

```sh
npm ci
npm run dev
```

Open the local address printed in the terminal (normally http://127.0.0.1:5173).

```sh
npm run build       # TypeScript checks and production build in dist/
npm run preview     # Serve the production build locally
npm test            # Domain and persistence tests
npm run test:e2e    # Desktop and mobile browser flows
npm run dev:api     # Optional local routing/listing backend on port 8787
npm run check:api   # Build the Cloudflare Worker without publishing
```

Browser tests use installed Microsoft Edge on Windows. On other platforms, install Playwright Chromium with `npx playwright install chromium` first. Set `PLAYWRIGHT_CHANNEL` to override the browser channel. Tests block community map tile requests and verify that the rest of the app works when map imagery is unavailable. The live app loads tiles normally.

## Explore the layout

- Click a rent pin or room card to see household information, costs, availability, notes, and distances.
- Save favorites, search room descriptions, filter by budget/size/household, and sort the shortlist.
- Select up to three rooms, then use **Compare** to view them side by side. Comparison selections remain available when filtering the list.
- Use **Add room** or **Edit room** to enter a listing manually. Choose coordinates directly on the map or enter decimal latitude and longitude. Map picking returns you to the form for review before saving.
- Change **Your place to be** to your office, campus, or another destination. Stuttgart Hbf remains a separate fixed landmark.
- Toggle **Groceries** to see illustrative Lidl, Aldi, and REWE locations. Room details show the nearest store of each available chain.
- On smaller screens, switch between **Map** and **Rooms**. The comparison table scrolls horizontally.
- In room details or comparison, choose **Walking** or **Public transport**, a destination, and (for transit) a departure or arrival time. Calculate real routes when the backend is configured, or open directions in Google Maps immediately without an API key.
- In **Add room → Start from a listing**, read a public flatsforfriendz offer or paste listing text. Review the prefilled form, confirm monthly total rent, and choose a map location before saving. WG-Gesucht supports pasted text and source links; automatic fetching is deliberately disabled.

All eight seeded rooms are fictional. Their coordinates and the sample supermarket points illustrate the layout; they are not verified rental offers or store locations. Demo labels remain visible on room details and sample grocery distances. Household descriptions are explicit sample data, never inferred from names or images.

Distances on room cards and in the original comparison table use the Haversine formula and are explicitly labeled straight-line estimates. The separate journey planner uses openrouteservice pedestrian routes (when `ORS_API_KEY` is configured) or Transitous public transport connections (or MobiData BW TRIAS if `TRIAS_REQUESTOR_REF` is configured). It never substitutes straight-line distances for travel times. Transit date/time inputs use Europe/Berlin regardless of the visitor’s device timezone. Google Maps links open separately; select your requested time there.

Monthly total rent is displayed as supplied; base rent, utilities, and deposit are separate optional fields and are not added again. Missing optional information is shown as “Not provided.”

## Your data

The app stores a versioned dataset in `localStorage` under `zimmer-stuttgart:v1`. Your shortlist stays in the current browser and origin. Changing the hostname or port gives you a different storage area. No accounts, analytics, or synchronization are included. Map tiles and optional web fonts require an internet connection; the shortlist and straight-line calculations work without those assets.

The optional backend receives only the data needed for an explicit request: route coordinates/time or a listing URL. It forwards those to the relevant provider and does not store a shared shortlist or log request bodies. Pasted-text extraction runs entirely in the browser. Journey results are cached temporarily in the open browser tab (walking: 15 minutes; transit: 30 seconds), not in exported datasets.

Use **My data → Export JSON** to back up your rooms, favorites, reference, and supermarket records. **Import JSON** validates the entire file before asking you to replace the current dataset. Unsupported versions, duplicate IDs, invalid coordinates/costs/dates, and non-web source URLs are rejected without changing your rooms. Imports are limited to 5 MB.

The demo is seeded only when no saved dataset exists; an intentionally empty import stays empty. If saved data cannot be read, the app shows a temporary demo and preserves the original storage value. Import a valid backup to resume saving. If storage is full or unavailable, changes remain in the open tab and the app prompts you to export them.

### Import format

The exported JSON is the source of truth for the current format. This minimal example is a complete importable dataset:

```json
{
  "version": 1,
  "reference": {
    "name": "Stuttgart Hbf",
    "lat": 48.7841,
    "lng": 9.1816
  },
  "listings": [
    {
      "id": "my-first-room",
      "title": "Room from my shortlist",
      "neighborhood": "Stuttgart-West",
      "location": { "lat": 48.7707, "lng": 9.1548 },
      "rent": 590,
      "size": 20,
      "composition": "Not provided",
      "favorite": false,
      "demo": true
    }
  ],
  "groceryStores": []
}
```

Use `demo: false` for real listings. Required listing fields are shown above. A neighborhood may be an empty string when unknown. Optional listing fields are `address`, `baseRent`, `utilities`, `deposit`, `flatmates`, `atmosphere`, `availableFrom` (YYYY-MM-DD), `notes`, and `sourceUrl` (http/https). Omit unknown optional fields rather than using `null`.

`composition` accepts `Mixed`, `Women`, `Men`, or `Not provided`. Grocery records have `id`, `name`, `chain` (`Lidl`, `Aldi`, or `REWE`), `lat`, `lng`, and `demo`. Empty listing and grocery arrays are supported. IDs must be unique within their respective arrays. Coordinates must be finite and in their valid geographic ranges; rent and size must be positive; optional costs must be non-negative.

## Development

React, TypeScript, Vite, and Leaflet provide the interface and map. The code separates typed data, geographical calculations and filtering, validated persistence, map integration, forms, and presentation components. Demo data lives in `src/data.ts`; record types live in `src/types.ts`. The Cloudflare Worker in `server/` isolates private provider credentials and imports only supported, user-supplied public listing URLs. Tests cover domain calculations, import boundaries, storage failures, provider adapters, and complete desktop/mobile user flows.

Map data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Keep attribution visible and follow the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/). The app only requests normal visible map tiles; it does not prefetch areas or implement offline tile downloads. Assess a dedicated tile provider before offering the app to a large public audience.

## Publish and connect services

The GitHub Actions workflow supports [aybarskrhn/housing_stutti](https://github.com/aybarskrhn/housing_stutti), repository subpaths, account Pages sites, and custom domains. It validates tests and builds before deployment; no live deployment or provider account is implied by these files. Follow [the deployment guide](docs/DEPLOYMENT.md) to enable Pages and connect the optional API.

Without backend configuration, manual entry, pasted-text imports, maps, comparisons, JSON backups, and Google Maps directions links all work. Real in-app walking/transit results require the corresponding provider credentials. Public flatsforfriendz URL previews require the backend but no listing-site login; they fall back to text/manual entry when a page is unavailable or incomplete.
