# Madrid Rain

A dependency-free rainfall calendar for Madrid. Plain HTML/CSS/JavaScript, served by a small Node.js backend. No API key, account, database, install step or build step.

## Run locally

Requires **Node.js 22 or newer**:

```sh
npm start
```

Open **http://localhost:3000**. To use another port: `PORT=3001 npm start`. For automatic backend reloads: `npm run dev`. Stop with Ctrl+C. The server binds only to `127.0.0.1`; it is not a public deployment.

## How the count works

- Source: [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api), model `era5`, daily `rain_sum`, millimetres, `Europe/Madrid`.
- Requested location: central Madrid, **40.4168, -3.7038**. The provider returns the corresponding model grid cell. This is reanalysis, not station-certified observations or all neighbourhoods.
- Rain excludes snowfall. A day counts when `rain_sum >= 0.1 mm`; the interface can use `>= 1 mm` instead. Totals always include all available rain.
- ERA5 has a documented five-day delay. The app uses a conservative six-day buffer and never requests today or forecasts. January's first days may have no current-year records yet.
- Missing values stay missing. They do not inflate the count of dry days. Monthly totals use only available records; `*` marks incomplete months. No data is shown as `—`, not zero.
- Daily calendars show a fixed amount scale, independent of the threshold. Rain below the selected threshold gets an inset white outline. Ties for wettest day use the earliest date.
- The backend caches each year/cutoff for one hour in memory, retains at most 16 entries, coalesces identical in-flight requests and permits at most four upstream requests at once. Restarts clear the cache. On provider failure it can return the cached copy for the same interval, explicitly marked stale. Refresh the page to check again after the cache expires.
- Year changes are serialized, retaining only the latest choice instead of flooding the provider. Server request timeout: 15 seconds; browser timeout: 20 seconds. Provider outages and invalid payloads return an error, never invented weather.

## Local API

`GET /api/rain?year=2025` accepts years from 1940 through the current year in Madrid. The response includes `year`, `today`, `through`, `fetchedAt`, `stale`, `sourceUrl`, and `days: [{ date, rain }]`. `rain` may be null. `through` is the requested archive boundary, not a guarantee that every day has data. HTTP 400 means an invalid year; 502/503 means temporary service failure. The API is GET-only; static assets also accept HEAD. Only explicitly listed public assets are served.

## Source and usage

Attribution is displayed in the app: Open-Meteo, Copernicus / ECMWF ERA5, CC BY 4.0. The [free API](https://open-meteo.com/en/pricing) is for non-commercial use and has usage limits. Review the provider's terms and choose the appropriate plan before any commercial/public deployment. No API credentials are stored or required for this local version.

## Files

- `server.mjs`: local HTTP server, upstream request, validation, caching.
- `public/index.html`: semantic page and content.
- `public/styles.css`: responsive atlas visual system.
- `public/app.js`: calendar, counts, charts, loading and error states.
- `PRODUCT.md`, `DESIGN.md`, `.impeccable/home.brief.md`: product assumptions and Impeccable direction.

## Verification boundary

The user requested code review without running tests. No automated functional tests, live weather requests, browser checks, or visual acceptance runs were performed. Code inspection and non-executing syntax/design checks are separate from runtime validation; API availability and the rendered interface remain unverified.

## Hourly explorer and geographic detail

Choose a published date in **Hours & map**, or activate a published calendar day with a click or Enter. Keyboard arrows only preview dates; activation opens and focuses the explorer. The **Explore this day** action also remains available. Loading an annual archive initially opens its most recent rainy day (or last known day). Keyboard focus on calendar cells only changes the candidate date; it does not issue provider requests.

The explorer includes rainfall by interval, cumulative available rainfall, totals/peak/wet-hour/coverage statistics, selectable model grid cells, a day/hour map, and an equivalent data table. Daily annual insights add the cumulative recorded total, the five wettest dates, mean daily amounts and longest consecutive above/below-threshold spells. Missing daily observations break spells and cumulative lines. These are summaries of available records, not climatological normals or forecasts.

### Data contract and interpretation

`GET /api/rain/day?date=YYYY-MM-DD` returns:

```text
{ date, timezone, model, resolutionKm, intervalStarts,
  centralCellId, cells: [{ id, latitude, longitude, rain }],
  fetchedAt, stale, sourceUrl }
```

- `intervalStarts` are UTC Unix seconds. `rain[i]` is millimetres accumulated during `[intervalStarts[i], intervalStarts[i] + 3600)`, or `null` when absent. Provider timestamps mark interval ends; the backend subtracts one hour and assigns intervals by their midpoint's Madrid local date.
- UTC requests use the selected date plus a day of padding on each side, avoiding the archive API's fixed-offset local timestamp convention. The browser converts real instants to `Europe/Madrid`; daylight-saving days can contain 23 or 25 intervals. Repeated local hours retain their UTC offsets.
- Supported detail dates start at **1940-01-02** and end at the same conservative six-day cutoff as the annual view. The first archive day is intentionally excluded because a Madrid-local midnight needs the preceding UTC day.
- Detail uses **ECMWF IFS, approximately 9 km**, from **2017-01-02**, and one central **ERA5, approximately 25 km**, sample before then. The first IFS day is excluded to avoid its source-coverage boundary. Annual statistics continue using the original daily ERA5 contract; the API's daily aggregates and the DST-aware hourly totals are not forced to match.
- Multiple fixed input coordinates sample Madrid and its surroundings. `cell_selection=nearest` and `elevation=nan` avoid terrain selection/downscaling; returned grid centres are deduplicated. Two requested locations may resolve to the same model cell. Markers use the actual returned coordinates, not requested place names. A point does not establish where rain began/stopped or give street/district precision; there is no interpolated radar layer.
- Map context is the simplified [official Madrid municipal boundary](https://datos.madrid.es/dataset/900012-0-limites-administrativos-mapas), **Ayuntamiento de Madrid, CC BY 4.0**. Geometry is served locally; see `public/data/README.md` for provenance and reproduction. The current outline is used for context even on historical dates. No third-party map tiles, tracking scripts, location permissions or mapping packages.
- Detail has its own bounded in-memory cache (one hour, 24 entries), at most two upstream requests, coalesced same-date requests, a 15-second upstream timeout and explicit stale responses. Frontend changes retain only the latest desired date, without spawning abandoned requests for every click.
- A partial sum is labelled partial, never a complete day. Missing values are distinct from zero in charts, map and table; mixed-model totals are not reconciled by altering source values.

New files: `weather-detail.mjs` (provider normalization), `public/explore.js` / `explore.css` (hourly/map views), `public/insights.js` / `insights.css` (annual statistics), and `public/data/madrid.geojson` (licensed geographic context).

The expansion retains the original no-tests instruction. Syntax checks and independent static review are not runtime, provider, browser or visual acceptance evidence.
