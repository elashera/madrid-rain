const TIMEZONE = 'Europe/Madrid';
const HOUR = 3_600;
const DAY = 24 * HOUR;
// Keep the preceding UTC day inside each model's documented archive.
const MIN_DATE = '1940-01-02';
const IFS_FIRST_DATE = '2017-01-02';
const CACHE_TTL_MS = 3_600_000;
const MAX_CACHED_DAYS = 24;
const MAX_ACTIVE_DAYS = 2;
const REQUEST_TIMEOUT_MS = 15_000;
const CENTRAL_MADRID = [40.4168, -3.7038];
const MADRID_SAMPLES = [
  CENTRAL_MADRID,
  ...[40.34, 40.44, 40.54].flatMap((latitude) =>
    [-3.81, -3.69, -3.57].map((longitude) => [latitude, longitude])),
];
const madridDateFormat = new Intl.DateTimeFormat('en', {
  timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const cache = new Map();
const pending = new Map();

function madridDate(timestampMs) {
  const parts = madridDateFormat.formatToParts(timestampMs);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function utcDate(timestampSeconds) {
  return new Date(timestampSeconds * 1000).toISOString().slice(0, 10);
}

function detailError(status, message, cause) {
  return Object.assign(new Error(message, { cause }), { status });
}

function validateDate(date) {
  const today = Date.parse(`${madridDate(Date.now())}T00:00:00Z`) / 1000;
  // Keep the same six-day archive buffer as the daily atlas.
  const cutoff = utcDate(today - 6 * DAY);
  const invalid = () => detailError(400, `Choose a date from ${MIN_DATE} to ${cutoff} (YYYY-MM-DD).`);
  if (typeof date !== 'string' || date.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date < MIN_DATE || date > cutoff) {
    throw invalid();
  }
  const dayStart = Date.parse(`${date}T00:00:00Z`) / 1000;
  if (!Number.isFinite(dayStart) || utcDate(dayStart) !== date) throw invalid();
  return dayStart;
}

function archiveUrl(samples, model, firstSecond, lastSecond) {
  const url = new URL('https://archive-api.open-meteo.com/v1/archive');
  url.search = new URLSearchParams({
    latitude: samples.map(([latitude]) => latitude).join(','),
    longitude: samples.map(([, longitude]) => longitude).join(','),
    start_date: utcDate(firstSecond),
    end_date: utcDate(lastSecond),
    hourly: 'rain',
    timezone: 'GMT',
    timeformat: 'unixtime',
    models: model,
    precipitation_unit: 'mm',
    cell_selection: 'nearest',
    elevation: samples.map(() => 'nan').join(','),
  }).toString();
  return url;
}

function readCell(record, firstSecond, hourCount, intervalIndices) {
  const { latitude, longitude, hourly, hourly_units: units } = record ?? {};
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    throw new Error('Invalid archive grid coordinates');
  }
  const times = hourly?.time;
  const rain = hourly?.rain;
  if (units?.rain !== 'mm' || !Array.isArray(times) || !Array.isArray(rain) ||
      times.length !== hourCount || rain.length !== hourCount) {
    throw new Error('Invalid archive hourly series');
  }
  for (let index = 0; index < hourCount; index += 1) {
    const value = rain[index];
    // Each location has to match the same complete, ascending UTC axis.
    if (times[index] !== firstSecond + index * HOUR ||
        (value !== null && (!Number.isFinite(value) || value < 0))) {
      throw new Error('Invalid archive timestamp or rainfall amount');
    }
  }
  return {
    id: `${latitude},${longitude}`,
    latitude,
    longitude,
    rain: intervalIndices.map((index) => rain[index]),
  };
}

async function fetchRainDay(date, dayStart) {
  const useIFS = date >= IFS_FIRST_DATE;
  const model = useIFS ? 'ecmwf_ifs' : 'era5';
  const samples = useIFS ? MADRID_SAMPLES : [CENTRAL_MADRID];
  const firstSecond = dayStart - DAY;
  const lastSecond = dayStart + 2 * DAY - HOUR;
  const hourCount = (lastSecond - firstSecond) / HOUR + 1;
  const sourceUrl = archiveUrl(samples, model, firstSecond, lastSecond);
  const response = await fetch(sourceUrl, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), redirect: 'error',
  });
  if (!response.ok) throw new Error(`Weather provider returned ${response.status}`);
  const data = await response.json();
  const records = Array.isArray(data) ? data : [data];
  if (records.length !== samples.length) throw new Error('Invalid archive location count');

  const intervalIndices = [];
  const intervalStarts = [];
  for (let index = 0; index < hourCount; index += 1) {
    const end = firstSecond + index * HOUR;
    // The archive stamps the preceding hour at its end; use the interval midpoint
    // to assign the local day, including the midnight boundary and DST changes.
    if (madridDate((end - HOUR / 2) * 1000) === date) {
      intervalIndices.push(index);
      intervalStarts.push(end - HOUR);
    }
  }
  if (intervalStarts.length < 23 || intervalStarts.length > 25) {
    throw new Error('Unexpected Madrid local day length');
  }

  const byCoordinates = new Map();
  let centralCellId;
  for (const [index, record] of records.entries()) {
    const cell = readCell(record, firstSecond, hourCount, intervalIndices);
    if (index === 0) centralCellId = cell.id;
    if (!byCoordinates.has(cell.id)) byCoordinates.set(cell.id, cell);
  }
  return {
    date,
    timezone: TIMEZONE,
    model,
    resolutionKm: useIFS ? 9 : 25,
    intervalStarts,
    centralCellId,
    cells: [...byCoordinates.values()],
    fetchedAt: new Date().toISOString(),
    stale: false,
    sourceUrl: sourceUrl.href,
  };
}

export async function getRainDay(date) {
  const dayStart = validateDate(date);
  const saved = cache.get(date);
  if (saved && Date.now() - saved.time < CACHE_TTL_MS) return saved.data;
  if (pending.has(date)) return pending.get(date);
  if (pending.size >= MAX_ACTIVE_DAYS) {
    throw detailError(503, 'Too many active hourly rainfall requests.');
  }

  // Promise continuations cannot clear this key before the pending entry is set.
  const job = fetchRainDay(date, dayStart)
    .then((data) => {
      cache.delete(date);
      cache.set(date, { time: Date.now(), data });
      if (cache.size > MAX_CACHED_DAYS) cache.delete(cache.keys().next().value);
      return data;
    })
    .catch((error) => {
      if (saved) return { ...saved.data, stale: true };
      throw detailError(502, 'The hourly weather archive is unavailable.', error);
    })
    .finally(() => pending.delete(date));
  pending.set(date, job);
  return job;
}
