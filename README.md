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
