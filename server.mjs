import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { getRainDay } from './weather-detail.mjs';

const TIMEZONE = 'Europe/Madrid';
const DAY = 86_400_000;
const cache = new Map();
const pending = new Map();
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/explore.js', ['explore.js', 'text/javascript; charset=utf-8']],
  ['/explore.css', ['explore.css', 'text/css; charset=utf-8']],
  ['/insights.js', ['insights.js', 'text/javascript; charset=utf-8']],
  ['/insights.css', ['insights.css', 'text/css; charset=utf-8']],
  ['/data/madrid.geojson', ['data/madrid.geojson', 'application/geo+json; charset=utf-8']],
]);

function madridToday() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

async function fetchYear(year, end, today) {
  const start = `${year}-01-01`;
  if (end < start) {
    return { year, today, through: null, fetchedAt: null, days: [], sourceUrl: null };
  }
  const source = new URL('https://archive-api.open-meteo.com/v1/archive');
  source.search = new URLSearchParams({
    latitude: '40.4168', longitude: '-3.7038', start_date: start, end_date: end,
    daily: 'rain_sum', timezone: TIMEZONE, models: 'era5', precipitation_unit: 'mm',
  }).toString();
  const response = await fetch(source, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Weather provider returned ${response.status}`);
  const data = await response.json();
  const dates = data.daily?.time;
  const rain = data.daily?.rain_sum;
  const expected = Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1;
  if (!Array.isArray(dates) || !Array.isArray(rain) || dates.length !== expected ||
      rain.length !== expected || data.daily_units?.rain_sum !== 'mm') {
    throw new Error('Unexpected weather response');
  }
  const days = dates.map((date, index) => {
    const expectedDate = new Date(Date.parse(start) + index * DAY).toISOString().slice(0, 10);
    const value = rain[index];
    if (date !== expectedDate || (value !== null &&
        (typeof value !== 'number' || !Number.isFinite(value) || value < 0))) {
      throw new Error('Invalid daily weather data');
    }
    return { date, rain: value };
  });
  return { year, today, through: end, fetchedAt: new Date().toISOString(), days, sourceUrl: source.href };
}

async function weather(year, today) {
  // ERA5 is published with a five-day delay. One extra day avoids partial releases.
  const cutoff = new Date(Date.parse(today) - 6 * DAY).toISOString().slice(0, 10);
  const end = [`${year}-12-31`, cutoff].sort()[0];
  const key = `${year}:${end}`;
  const saved = cache.get(key);
  if (saved && Date.now() - saved.time < 3_600_000) {
    return { ...saved.data, today, stale: false };
  }
  if (pending.has(key)) return pending.get(key);
  // This local service does not queue unbounded external requests.
  if (pending.size >= 4) {
    const error = new Error('Too many active requests');
    error.status = 503;
    throw error;
  }
  const job = (async () => {
    try {
      const data = await fetchYear(year, end, today);
      cache.delete(key);
      cache.set(key, { time: Date.now(), data });
      if (cache.size > 16) cache.delete(cache.keys().next().value);
      return { ...data, stale: false };
    } catch (error) {
      // Cached data is visibly stale; never replace unavailable weather with zeros.
      if (saved) return { ...saved.data, today, stale: true };
      throw error;
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, job);
  return job;
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  const json = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  };
  try {
    const url = new URL(request.url, 'http://localhost');
    if ((url.pathname === '/api/rain' || url.pathname === '/api/rain/day') && request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return json(405, { error: 'Use GET to read rainfall data.' });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      return json(405, { error: 'Use GET to read this resource.' });
    }
    if (url.pathname === '/api/rain/day') {
      return json(200, await getRainDay(url.searchParams.get('date')));
    }
    if (url.pathname === '/api/rain') {
      const today = madridToday();
      const raw = url.searchParams.get('year') ?? today.slice(0, 4);
      const year = Number(raw);
      if (!/^\d{4}$/.test(raw) || year < 1940 || year > Number(today.slice(0, 4))) {
        return json(400, { error: `Choose a year from 1940 to ${today.slice(0, 4)}.` });
      }
      return json(200, await weather(year, today));
    }
    const asset = assets.get(url.pathname);
    if (!asset) return json(404, { error: 'This page does not exist.' });
    const contents = await readFile(new URL(`./public/${asset[0]}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-cache' });
    response.end(request.method === 'HEAD' ? undefined : contents);
  } catch (error) {
    console.error('[madrid-rain]', error.message);
    json(error.status ?? 502, { error: error.status === 400 ? 'Choose a valid historical date within the published archive.' : error.status === 503 ? 'The weather archive is busy. Please wait a moment and try again.' : 'The weather archive is unavailable. Please try again shortly.' });
  }
});

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
server.listen(port, '127.0.0.1', () => console.log(`Madrid Rain → http://localhost:${port}`));
server.on('error', (error) => {
  console.error(`Cannot start Madrid Rain: ${error.message}`);
  process.exitCode = 1;
});
