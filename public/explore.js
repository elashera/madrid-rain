const TIME_ZONE = 'Europe/Madrid';
const FIRST_DATE = '1940-01-02';
const IFS_FIRST_DATE = '2017-01-02';
const HOUR = 3_600;
const SVG = 'http://www.w3.org/2000/svg';
const madridDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const dayName = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
});
const localClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  timeZoneName: 'shortOffset',
});
const retrievedTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short',
});
const decimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

const isRain = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const shownRain = (value) => value > 0 && value < 0.01 ? '<0.01' : decimal.format(value);
const mm = (value) => isRain(value) ? `${shownRain(value)} mm` : '—';
const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const validPoint = (lon, lat) => Number.isFinite(lon) && Math.abs(lon) <= 180 &&
  Number.isFinite(lat) && Math.abs(lat) <= 90;

function trustedSource(value) {
  try {
    const url = new URL(value);
    return url.origin === 'https://archive-api.open-meteo.com' && url.pathname === '/v1/archive' &&
      !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

function validDay(data, date) {
  const model = date >= IFS_FIRST_DATE ? 'ecmwf_ifs' : 'era5';
  if (!data || data.date !== date || data.timezone !== TIME_ZONE || data.model !== model ||
      data.resolutionKm !== (model === 'era5' ? 25 : 9) || typeof data.stale !== 'boolean' ||
      typeof data.fetchedAt !== 'string' || !Number.isFinite(Date.parse(data.fetchedAt)) ||
      typeof data.sourceUrl !== 'string' || !trustedSource(data.sourceUrl) ||
      typeof data.centralCellId !== 'string' || !Array.isArray(data.intervalStarts) ||
      !Array.isArray(data.cells) || data.cells.length < 1 || data.cells.length > (model === 'era5' ? 1 : 10)) {
    return false;
  }
  const starts = data.intervalStarts;
  const belongsToDay = (start) => {
    const parts = madridDate.formatToParts((start + HOUR / 2) * 1_000);
    const get = (name) => parts.find((part) => part.type === name).value;
    return `${get('year')}-${get('month')}-${get('day')}` === date;
  };
  const midnightUtc = Date.parse(date) / 1_000;
  if (starts.length < 23 || starts.length > 25 || !starts.every((start, index) =>
    Number.isSafeInteger(start) && Math.abs(start - midnightUtc) < 2 * 86_400 &&
    start % HOUR === 0 && (!index || start - starts[index - 1] === HOUR) && belongsToDay(start)
  ) || belongsToDay(starts[0] - HOUR) || belongsToDay(starts.at(-1) + HOUR)) return false;
  const ids = new Set();
  const positions = new Set();
  return data.cells.every((cell) => {
    if (!cell || typeof cell.id !== 'string' || !cell.id || ids.has(cell.id) ||
        !validPoint(cell.longitude, cell.latitude) || !Array.isArray(cell.rain) ||
        cell.rain.length !== starts.length || !cell.rain.every((value) => value === null || isRain(value))) {
      return false;
    }
    const point = `${cell.longitude},${cell.latitude}`;
    if (positions.has(point)) return false;
    // Reject individually finite numbers if together they cannot form a finite total.
    if (!Number.isFinite(cell.rain.reduce((total, rain) => total + (rain ?? 0), 0))) return false;
    ids.add(cell.id);
    positions.add(point);
    return true;
  }) && ids.has(data.centralCellId);
}

function readOutline(data) {
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) {
    throw new Error('Invalid municipality outline');
  }
  const rings = [];
  let count = 0;
  for (const { geometry } of data.features) {
    if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) throw new Error('Invalid polygon');
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    if (!Array.isArray(polygons) || !polygons.length) throw new Error('Invalid polygon');
    for (const polygon of polygons) {
      if (!Array.isArray(polygon) || !polygon.length) throw new Error('Invalid polygon');
      for (const ring of polygon) {
        if (!Array.isArray(ring) || ring.length < 4 || (count += ring.length) > 20_000 ||
            !ring.every((point) => Array.isArray(point) && validPoint(point[0], point[1])) ||
            ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) throw new Error('Invalid ring');
        rings.push(ring);
      }
    }
  }
  return rings;
}

function html(tag, label, className) {
  const node = document.createElement(tag);
  if (label !== undefined) node.textContent = label;
  if (className) node.className = className;
  return node;
}

function svg(tag, attributes = {}, label) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (label !== undefined) node.textContent = label;
  return node;
}

function clock(time) {
  const parts = localClock.formatToParts(time * 1_000);
  const get = (name) => parts.find((part) => part.type === name)?.value;
  return { label: `${get('hour')}:${get('minute')}`, offset: get('timeZoneName').replace('GMT', 'UTC') };
}

function intervalLabel(start) {
  const from = clock(start);
  const to = clock(start + HOUR);
  return from.offset === to.offset
    ? `${from.label}–${to.label} ${from.offset}`
    : `${from.label} ${from.offset}–${to.label} ${to.offset}`;
}

function summarize(rain) {
  let total = 0;
  let known = 0;
  let wet = 0;
  let peakIndex = -1;
  let hasGap = false;
  const cumulative = rain.map((value, index) => {
    if (value === null) {
      hasGap = true;
      return null;
    }
    const before = total;
    total += value;
    known++;
    if (value > 0) wet++;
    if (peakIndex === -1 || value > rain[peakIndex]) peakIndex = index;
    return { before, after: total, partial: hasGap };
  });
  return { total: known ? total : null, known, wet, peakIndex, cumulative };
}

function tickStep(max) {
  if (max <= 0) return 0.25;
  const power = 10 ** Math.floor(Math.log10(max / 4));
  if (!power || !Number.isFinite(power) || max < 0.04) return 0.01;
  for (const factor of [1, 2, 2.5, 5, 10]) if (factor * power >= max / 4) return factor * power;
  return power * 10;
}

function renderPlot(host, data, sample, stats, active, choosePeriod) {
  const width = Math.max(270, Math.round(host.clientWidth));
  const left = 39;
  const right = width - 42;
  const top = 29;
  const bottom = 176;
  const stride = (right - left) / data.intervalStarts.length;
  const wetMaximum = stats.peakIndex === -1 ? 0 : sample.rain[stats.peakIndex];
  const barStep = tickStep(wetMaximum);
  // The two scales share aligned ticks, not units of vertical distance.
  const lineStep = tickStep(stats.total ?? 0);
  const rainY = (value) => bottom - (bottom - top) * (value / barStep / 4);
  const totalY = (value) => bottom - (bottom - top) * (value / lineStep / 4);
  const rectX = (index) => left + index * stride;
  const plot = svg('svg', { viewBox: `0 0 ${width} 204`, 'aria-hidden': 'true', class: 'rain-plot' });

  for (let tick = 0; tick <= 4; tick++) {
    const y = rainY(barStep * tick);
    plot.append(svg('line', { x1: left, x2: right, y1: y, y2: y, class: 'rain-plot-rule' }));
    if (stats.known) {
      plot.append(
        svg('text', { x: left - 7, y: y + 4, 'text-anchor': 'end' }, shownRain(barStep * tick)),
        svg('text', { x: right + 7, y: y + 4, class: 'rain-plot-total-label' }, shownRain(lineStep * tick)),
      );
    }
  }
  plot.append(
    svg('text', { x: left - 7, y: 13, 'text-anchor': 'end' }, 'mm'),
    svg('text', { x: right + 7, y: 13, class: 'rain-plot-total-label' }, 'mm'),
  );
  if (active >= 0) {
    plot.append(svg('rect', {
      x: rectX(active), y: top, width: stride, height: bottom - top, class: 'rain-plot-mark',
    }));
  }

  const zeroMarks = [];
  const segments = [];
  const intervalTargets = [];
  const selectable = data.model === 'ecmwf_ifs';
  data.intervalStarts.forEach((start, index) => {
    const x = rectX(index);
    const center = x + stride / 2;
    const value = sample.rain[index];
    const sum = stats.cumulative[index];
    if (value === null) {
      plot.append(svg('line', {
        x1: center, x2: center, y1: top + 6, y2: bottom, class: 'rain-plot-missing',
      }));
    } else {
      if (value > 0) {
        const height = Math.max(1, bottom - rainY(value));
        plot.append(svg('rect', {
          x: x + stride * 0.18, width: stride * 0.64, y: bottom - height, height,
          class: index === active ? 'rain-plot-bar rain-plot-bar-active' : 'rain-plot-bar',
        }));
      } else {
        zeroMarks.push(svg('circle', { cx: center, cy: bottom, r: 1.6, class: 'rain-plot-zero' }));
      }
      segments.push(svg('path', {
        d: `M${x},${totalY(sum.before)} H${x + stride} V${totalY(sum.after)}`,
        class: sum.partial ? 'rain-plot-line rain-plot-line-partial' : 'rain-plot-line',
      }));
    }
    const every = width < 385 ? 6 : width < 650 ? 4 : 3;
    const lastTick = Math.floor((data.intervalStarts.length - 1) / every) * every;
    if (index % every === 0 && (index !== lastTick || data.intervalStarts.length - lastTick > 1)) {
      plot.append(svg('text', { x: center, y: 194, 'text-anchor': 'middle' }, clock(start).label));
    }
    const target = svg('rect', { x, y: top, width: stride, height: bottom - top, class: 'rain-plot-hit' });
    target.append(svg('title', {}, `${intervalLabel(start)} · ${value === null ? 'No data' : mm(value)}`));
    if (selectable) {
      target.setAttribute('data-selectable', '');
      target.addEventListener('click', () => choosePeriod(index === active ? -1 : index));
    }
    intervalTargets.push(target);
  });
  if (!stats.known) {
    plot.append(svg('text', { x: (left + right) / 2, y: 105, 'text-anchor': 'middle', class: 'rain-plot-empty' },
      'No intervals available for this cell'));
  }
  plot.append(...segments, ...zeroMarks, ...intervalTargets);
  host.replaceChildren(plot);
}

const LEVELS = [
  ['dry', '0 mm'],
  ['light', '>0–<1 mm'],
  ['medium', '1–<5 mm'],
  ['heavy', '5–<15 mm'],
  ['intense', '15+ mm'],
  ['missing', 'No data'],
  ['partial', 'Incomplete sum'],
];
const levelOf = (value) => value === null ? 'missing' : value === 0
  ? 'dry' : value < 1 ? 'light' : value < 5 ? 'medium' : value < 15 ? 'heavy' : 'intense';

function renderMap(host, rings, samples, values, active, chooseCell) {
  const width = Math.max(240, Math.round(host.getBoundingClientRect().width || 550));
  const height = Math.max(300, Math.round(width * 0.64));
  const points = rings.flat().concat(samples.map(({ longitude, latitude }) => [longitude, latitude]));
  const longitudes = points.map(([lon]) => lon);
  const latitudes = points.map(([, lat]) => lat);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const latitudeMid = (south + north) / 2;
  const lonFactor = Math.cos(latitudeMid * Math.PI / 180);
  const scale = Math.min((width - 80) / Math.max(0.01, (east - west) * lonFactor), (height - 80) / Math.max(0.01, north - south));
  const longitudeMid = (east + west) / 2;
  const x = (lon) => width / 2 + (lon - longitudeMid) * lonFactor * scale;
  const y = (lat) => height / 2 - (lat - latitudeMid) * scale;

  const map = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'rain-map-svg', 'aria-hidden': 'true' });
  const gridStep = width < 400 ? 0.2 : 0.1;
  for (let lon = Math.ceil(west / gridStep) * gridStep; lon <= east; lon += gridStep) {
    map.append(svg('line', { x1: x(lon), x2: x(lon), y1: 16, y2: height - 28, class: 'rain-map-grid' }),
      svg('text', { x: x(lon), y: 27, 'text-anchor': 'middle' }, `${Math.abs(lon).toFixed(1)}° W`));
  }
  for (let lat = Math.ceil(south / gridStep) * gridStep; lat <= north; lat += gridStep) {
    map.append(svg('line', { x1: 16, x2: width - 16, y1: y(lat), y2: y(lat), class: 'rain-map-grid' }),
      svg('text', { x: 17, y: y(lat) - 6 }, `${lat.toFixed(1)}° N`));
  }
  const outlinePath = rings.map((ring) => ring.map(([lon, lat], index) =>
    `${index ? 'L' : 'M'}${x(lon).toFixed(2)},${y(lat).toFixed(2)}`).join(' ') + 'Z').join(' ');
  map.append(
    svg('path', { d: outlinePath, class: 'rain-map-outline', 'fill-rule': 'evenodd' }),
    svg('text', { x: width - 30, y: 31, 'text-anchor': 'middle', class: 'rain-map-ink' }, 'N'),
    svg('path', { d: `M${width - 35},46 l5,-10 l5,10 l-5,-2 Z`, class: 'rain-map-north' }),
  );
  const scaleBar = 5 / 111.2 * scale;
  map.append(
    svg('path', { d: `M17,${height - 14} v-5 h${scaleBar} v5`, class: 'rain-map-scale' }),
    svg('text', { x: 17, y: height - 24, class: 'rain-map-ink' }, '≈5 km'),
  );

  const nodes = samples.map((sample, index) => {
    const cx = x(sample.longitude);
    const cy = y(sample.latitude);
    const { value, partial } = values[index];
    const level = levelOf(value);
    const marker = svg('g', { class: 'rain-map-marker', transform: `translate(${cx},${cy})` });
    const label = `${sample.label} · ${value === null ? 'No data' : mm(value)}${partial ? ' · Incomplete day' : ''}`;
    marker.append(svg('title', {}, label), svg('circle', { r: 18, class: 'rain-map-hit' }));
    if (sample.id === active) marker.append(svg('circle', { r: 15, class: 'rain-map-selected' }));
    marker.append(
      svg('circle', { r: 10.5, class: `rain-map-point rain-level-${level}${partial ? ' rain-map-partial' : ''}` }),
      svg('text', { x: 0, y: 0, dy: '.35em', 'text-anchor': 'middle', class: `rain-map-number rain-map-number-${level}` },
        String(index + 1)),
    );
    if (sample.central) {
      marker.append(svg('text', { x: 0, y: -21, 'text-anchor': 'middle', class: 'rain-map-central' }, 'Central Madrid'));
    }
    marker.addEventListener('click', () => chooseCell(sample.id));
    return marker;
  });
  nodes.forEach((node, index) => { if (samples[index].id !== active) map.append(node); });
  map.append(nodes[samples.findIndex((sample) => sample.id === active)]);
  host.replaceChildren(map);
}

export function createExplorer(root) {
  root.setAttribute('aria-labelledby', 'rain-explorer-title');
  root.innerHTML = `
    <header class="rain-explorer-head">
      <div>
        <span class="rain-explorer-kicker">Daily field notes</span>
        <h2 id="rain-explorer-title">A day, hour by hour.</h2>
        <p>See when rain fell and how estimates differed across Madrid’s model grid.</p>
      </div>
      <form class="rain-date-form">
        <label>Madrid date <input name="explorer-date" type="date" required disabled></label>
        <button class="rain-primary" type="submit" disabled>Load day <span aria-hidden="true">→</span></button>
      </form>
    </header>
    <div class="rain-explorer-status" role="status" aria-live="polite"></div>
    <div class="rain-explorer-error" hidden><p role="alert"></p><button type="button">Try again</button></div>
    <div class="rain-report" hidden>
      <div class="rain-report-mast">
        <div><p class="rain-report-context"></p><h3 class="rain-report-date"></h3></div>
        <label class="rain-cell-control">Chart grid cell <select class="rain-cell-picker"></select></label>
      </div>
      <dl class="rain-hourly-stats" aria-label="Hourly statistics for the selected grid cell"></dl>
      <figure class="rain-hourly-figure" aria-labelledby="rain-hourly-heading">
        <figcaption class="rain-chart-head">
          <div><h3 id="rain-hourly-heading">Rainfall through the day</h3><p class="rain-sample-caption"></p></div>
          <label class="rain-period-control">Map period <select class="rain-period-picker"></select></label>
        </figcaption>
        <div class="rain-plot-legend"><span><i class="rain-legend-bar" aria-hidden="true"></i>Hourly rain (left)</span><span><i class="rain-legend-line" aria-hidden="true"></i>Cumulative (right)</span><span><i class="rain-legend-gap" aria-hidden="true"></i>Missing hour</span></div>
        <div class="rain-plot-host"></div>
        <p class="rain-chart-caption"></p>
      </figure>
      <div class="rain-spatial">
        <div class="rain-spatial-heading"><h3>Rain across the grid</h3><p class="rain-map-period"></p></div>
        <p class="rain-spatial-unavailable" hidden></p>
        <div class="rain-spatial-layout">
          <figure class="rain-map-figure" aria-labelledby="rain-map-caption">
            <div class="rain-map-host"></div>
            <figcaption id="rain-map-caption">
              <ul class="rain-map-legend" aria-label="Map rainfall key"></ul>
              <p>Dots are model grid-cell centers, not stations or neighbourhood readings. The outline shows today’s municipality for orientation, not a measured rain footprint.</p>
              <p><a href="https://datos.madrid.es/dataset/900012-0-limites-administrativos-mapas" target="_blank" rel="noreferrer">Boundary: Ayuntamiento de Madrid</a> · simplified · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>
            </figcaption>
          </figure>
          <div class="rain-map-values">
            <table><caption>Grid-cell values</caption><thead><tr><th scope="col">Grid cell</th><th scope="col">Rain</th></tr></thead><tbody class="rain-map-rows"></tbody></table>
            <p>Choose a cell to see its own hourly series. Incomplete days show only the sum of the available hours.</p>
          </div>
        </div>
      </div>
      <details class="rain-hour-table">
        <summary>View all hourly values</summary>
        <table><caption class="rain-table-caption"></caption><thead><tr><th scope="col">Interval in Madrid</th><th scope="col">Rain</th><th scope="col">Cumulative</th></tr></thead><tbody class="rain-hour-rows"></tbody></table>
      </details>
      <aside class="rain-source-note" aria-label="About the hourly estimates">
        <p class="rain-model-note"></p>
        <p><a class="rain-source-link" target="_blank" rel="noreferrer">View source data ↗</a> · <a href="https://open-meteo.com/en/docs/historical-weather-api" target="_blank" rel="noreferrer">Open-Meteo historical API</a> · <span class="rain-retrieved"></span></p>
      </aside>
    </div>`;

  const find = (selector) => root.querySelector(selector);
  const form = find('.rain-date-form');
  const dateInput = form.elements.namedItem('explorer-date');
  const loadButton = find('.rain-primary');
  const status = find('.rain-explorer-status');
  const error = find('.rain-explorer-error');
  const retry = error.querySelector('button');
  const report = find('.rain-report');
  const cellPicker = find('.rain-cell-picker');
  const periodPicker = find('.rain-period-picker');
  const plot = find('.rain-plot-host');
  const map = find('.rain-map-host');
  const rows = find('.rain-map-rows');
  const hourDetails = find('.rain-hour-table');
  let archive = null;
  let minDate = '';
  let maxDate = '';
  let generation = 0;
  let inFlight = false;
  let pending = null;
  let failedDate = null;
  let day = null;
  let cells = [];
  let activeCell = null;
  let activePeriod = -1;
  let outline;
  let outlineRequested = false;

  function announce(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  function clearReport() {
    report.hidden = true;
    day = null;
    cells = [];
    activeCell = null;
    activePeriod = -1;
    for (const host of [plot, map, rows, cellPicker, periodPicker, find('.rain-hour-rows'), find('.rain-hourly-stats')]) {
      host.replaceChildren();
    }
    cellPicker.disabled = true;
    periodPicker.disabled = true;
    hourDetails.open = false;
    for (const selector of [
      '.rain-report-date', '.rain-report-context', '.rain-sample-caption', '.rain-chart-caption',
      '.rain-map-period', '.rain-spatial-unavailable', '.rain-table-caption', '.rain-model-note', '.rain-retrieved',
    ]) find(selector).textContent = '';
    find('.rain-source-link').removeAttribute('href');
  }

  function canLoad(date) {
    return Boolean(minDate && maxDate && validDate(date) && date >= minDate && date <= maxDate);
  }

  function updateControl() {
    const busy = inFlight && inFlight.generation === generation && inFlight.date === dateInput.value && !pending;
    loadButton.disabled = !canLoad(dateInput.value) || busy;
  }

  function selectDate(date) {
    dateInput.value = canLoad(date) ? date : '';
    updateControl();
  }

  function setArchive(data) {
    if (data === archive && data !== null) return;
    archive = data;
    generation++;
    pending = null;
    failedDate = null;
    clearReport();
    report.removeAttribute('aria-busy');
    error.hidden = true;
    minDate = data ? (data.year === 1940 ? FIRST_DATE : `${data.year}-01-01`) : '';
    maxDate = data?.through && data.through >= minDate ? data.through : '';
    dateInput.min = minDate;
    dateInput.max = maxDate;
    dateInput.disabled = !maxDate;
    selectDate('');
    if (!maxDate) {
      announce(data ? 'There are no published hourly dates in this year yet.' :
        'Open a year in the atlas to browse its hourly archive.', 'empty');
      return;
    }
    const known = data.days.filter(({ date, rain }) => canLoad(date) && isRain(rain));
    const suggested = known.findLast(({ rain }) => rain >= 0.1) ?? known.at(-1);
    if (suggested) openDate(suggested.date);
    else {
      selectDate(maxDate);
      announce('No daily values are available in the atlas. You can still look up a published date by hour.', 'empty');
    }
  }

  function openDate(date) {
    if (!canLoad(date)) {
      if (maxDate) announce('Choose a date within the published range for this atlas year.', 'empty');
      return false;
    }
    selectDate(date);
    if (inFlight && inFlight.generation === generation && inFlight.date === date) {
      pending = null;
      updateControl();
      announce(`Opening hourly estimates for ${dayName.format(new Date(date))}…`, 'loading');
      return true;
    }
    pending = { date, generation };
    error.hidden = true;
    failedDate = null;
    clearReport();
    report.setAttribute('aria-busy', 'true');
    announce(`Opening hourly estimates for ${dayName.format(new Date(date))}…`, 'loading');
    drain();
    return true;
  }

  async function drain() {
    if (inFlight || !pending) return;
    const job = pending;
    pending = null;
    inFlight = job;
    updateControl();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45_000);
    const isCurrent = () => job.generation === generation && !pending;
    try {
      const response = await fetch(`/api/rain/day?date=${job.date}`, { signal: controller.signal });
      if (!response.ok) throw new Error(response.status === 503 ?
        'The hourly archive is busy. Wait a moment, then try again.' :
        'The hourly archive could not load this day. Try again in a moment.');
      const data = await response.json();
      if (!isCurrent()) return;
      if (!validDay(data, job.date)) throw new Error('The hourly archive returned unexpected data. Try this day again.');
      showDay(data);
    } catch (cause) {
      if (!isCurrent()) return;
      clearReport();
      failedDate = job.date;
      error.querySelector('p').textContent = cause.name === 'AbortError' ? 'The hourly request took too long.' : cause.message;
      error.hidden = false;
      announce('No hourly estimates are shown.', 'error');
    } finally {
      clearTimeout(timeout);
      if (isCurrent()) report.removeAttribute('aria-busy');
      inFlight = false;
      updateControl();
      drain();
    }
  }

  function showDay(data) {
    day = data;
    activeCell = data.centralCellId;
    activePeriod = -1;
    const central = data.cells.find(({ id }) => id === data.centralCellId);
    cells = [central, ...data.cells.filter(({ id }) => id !== central.id)].map((cell, index) => ({
      ...cell,
      central: index === 0,
      label: index === 0 ? 'Cell 1 · Central Madrid' : `Cell ${index + 1}`,
      stats: summarize(cell.rain),
    }));
    const isIFS = day.model === 'ecmwf_ifs';
    const model = isIFS ? 'ECMWF IFS · 9 km' : 'ERA5 · about 25 km';
    find('.rain-report-date').textContent = dayName.format(new Date(day.date));
    find('.rain-report-context').textContent = `${model} · Europe/Madrid`;
    find('.rain-model-note').textContent = isIFS ?
      'These hourly estimates use IFS at 9 km. The annual atlas uses ERA5 at about 25 km, so daily totals can differ. This is model output, not historical radar or station data.' :
      'This older day uses a single ERA5 grid cell at about 25 km. Its hourly sum and the atlas’s daily value need not match exactly. These are model estimates, not station data.';
    find('.rain-retrieved').textContent = `Retrieved ${retrievedTime.format(new Date(day.fetchedAt))} (Madrid)`;
    find('.rain-source-link').href = day.sourceUrl;
    cellPicker.replaceChildren(...cells.map((cell) => new Option(cell.label, cell.id)));
    cellPicker.value = activeCell;
    cellPicker.disabled = cells.length === 1;
    periodPicker.replaceChildren(new Option('Full day', '-1'), ...day.intervalStarts.map((start, index) =>
      new Option(intervalLabel(start), String(index))));
    periodPicker.disabled = !isIFS;
    find('.rain-period-control').hidden = !isIFS;
    report.hidden = false;
    announce([
      day.stale ? 'Saved copy · provider unavailable.' : '',
      cells.every(({ stats }) => !stats.known) ? 'No hourly values are available for this day.' : 'Hourly archive loaded.',
    ].filter(Boolean).join(' '), day.stale ? 'stale' : 'ready');
    drawCell();
    drawSpatial();
    if (isIFS && cells.length > 1) loadOutline();
  }

  function chooseCell(id) {
    if (id === activeCell || !cells.some((cell) => cell.id === id)) return;
    activeCell = id;
    cellPicker.value = id;
    drawCell();
    drawSpatial();
  }

  function choosePeriod(index) {
    if (!day || day.model !== 'ecmwf_ifs' || !Number.isInteger(index) ||
        index < -1 || index >= day.intervalStarts.length) return;
    activePeriod = index;
    periodPicker.value = String(index);
    drawCellPlot();
    drawSpatial();
  }

  function drawCellPlot() {
    const cell = cells.find(({ id }) => id === activeCell);
    if (cell && !report.hidden) renderPlot(plot, day, cell, cell.stats, activePeriod, choosePeriod);
  }

  function drawCell() {
    const cell = cells.find(({ id }) => id === activeCell);
    const { total, known, wet, peakIndex, cumulative } = cell.stats;
    const slots = day.intervalStarts.length;
    const peak = peakIndex === -1 ? null : cell.rain[peakIndex];
    const partial = known < slots;
    const stats = [
      [partial ? 'Available rainfall' : 'Total rainfall', mm(total), partial ? 'Available hours only' : 'All intervals'],
      ['Wet hours', known ? String(wet) : '—', 'Rain above 0 mm'],
      ['Wettest interval', mm(peak), peak === null ? 'No intervals available' : peak > 0 ?
        intervalLabel(day.intervalStarts[peakIndex]) : 'No rain in available hours'],
      ['Hourly coverage', `${known} / ${slots}`, known === slots ? 'Complete day' : `${slots - known} missing`],
    ];
    const metric = ([title, value, context]) => {
      const item = html('div');
      const detail = html('dd', value);
      detail.append(html('small', context));
      item.append(html('dt', title), detail);
      return item;
    };
    find('.rain-hourly-stats').replaceChildren(...stats.map(metric));
    find('.rain-sample-caption').textContent = `${cell.label} · ${cell.latitude.toFixed(3)}°, ${cell.longitude.toFixed(3)}°`;
    find('.rain-chart-caption').textContent = `Madrid local time · ${slots} one-hour intervals${slots !== 24 ? ' · Clock-change day' : ''}. ${partial ?
      'Gaps are unrecorded; a broken cumulative line sums only the available hours.' :
      'The cumulative line adds each completed hour of rain.'}${day.model === 'ecmwf_ifs' ? ' Pick an hour here or in Map period to update the map.' : ''}`;
    find('.rain-table-caption').textContent = `Rainfall in millimetres · ${cell.label} · ${slots} intervals`;
    find('.rain-hour-rows').replaceChildren(...day.intervalStarts.map((time, index) => {
      const row = html('tr');
      const heading = html('th', intervalLabel(time));
      heading.scope = 'row';
      const accumulated = cumulative[index];
      row.append(heading, html('td', cell.rain[index] === null ? 'No data' : mm(cell.rain[index])),
        html('td', accumulated ? `${mm(accumulated.after)}${accumulated.partial ? ' (available)' : ''}` : '—'));
      return row;
    }));
    drawCellPlot();
  }

  function drawSpatial() {
    if (!day) return;
    const unavailable = find('.rain-spatial-unavailable');
    const layout = find('.rain-spatial-layout');
    const subtitle = find('.rain-map-period');
    if (day.model === 'era5') {
      subtitle.textContent = 'Historical spatial coverage';
      unavailable.textContent = 'Spatial comparison isn’t available for this date. The hourly record above uses one central ERA5 cell. The 9 km map starts on 2 January 2017.';
      unavailable.hidden = false;
      layout.hidden = true;
      return;
    }
    unavailable.hidden = true;
    layout.hidden = false;
    subtitle.textContent = activePeriod < 0 ? 'Full day · millimetres per sampled cell' :
      `${intervalLabel(day.intervalStarts[activePeriod])} · millimetres per sampled cell`;
    const values = cells.map(({ stats, rain }) => ({
      value: activePeriod < 0 ? stats.total : rain[activePeriod],
      partial: activePeriod < 0 && stats.known > 0 && stats.known < day.intervalStarts.length,
    }));
    const legend = find('.rain-map-legend');
    legend.replaceChildren(...LEVELS.filter(([level]) => activePeriod < 0 || level !== 'partial').map(([level, title]) => {
      const item = html('li');
      const mark = html('i', undefined, `rain-level-${level}`);
      mark.setAttribute('aria-hidden', 'true');
      item.append(mark, title);
      return item;
    }));
    if (cells.length < 2) {
      map.replaceChildren(html('p', 'Only one distinct grid cell was returned for this day. Spatial comparison isn’t available.', 'rain-map-message'));
    } else if (outline) {
      renderMap(map, outline, cells, values, activeCell, chooseCell);
    } else {
      map.replaceChildren(html('p', outline === null ?
        'The municipal outline couldn’t be loaded. The source values are still available in the grid-cell table.' :
        'Loading the Madrid municipal outline…', 'rain-map-message'));
    }
    const focusedCell = rows.contains(document.activeElement) ? document.activeElement.dataset.cellId : null;
    const order = values.map((value, index) => ({
      ...value, index, rank: value.value === null ? 2 : value.partial ? 1 : 0,
    })).sort((a, b) => a.rank - b.rank || (b.value ?? 0) - (a.value ?? 0) || a.index - b.index);
    rows.replaceChildren(...order.map(({ value, partial, index }) => {
      const cell = cells[index];
      const row = html('tr');
      const heading = html('th');
      const button = html('button');
      const dot = html('span', String(index + 1),
        `rain-cell-number rain-level-${levelOf(value)}${partial ? ' rain-cell-partial' : ''}`);
      const name = html('span', cell.central ? 'Central Madrid' : `Cell ${index + 1}`);
      dot.setAttribute('aria-hidden', 'true');
      name.append(html('small', `${cell.latitude.toFixed(3)}°, ${cell.longitude.toFixed(3)}°`));
      heading.scope = 'row';
      button.type = 'button';
      button.dataset.cellId = cell.id;
      button.setAttribute('aria-pressed', String(cell.id === activeCell));
      button.append(dot, name);
      button.addEventListener('click', () => chooseCell(cell.id));
      heading.append(button);
      const amount = html('td', value === null ? 'No data' : mm(value));
      if (partial) amount.append(html('small', 'Incomplete'));
      row.append(heading, amount);
      return row;
    }));
    if (focusedCell) [...rows.querySelectorAll('button')].find(({ dataset }) =>
      dataset.cellId === focusedCell)?.focus({ preventScroll: true });
  }

  async function loadOutline() {
    if (outlineRequested) return;
    outlineRequested = true;
    try {
      const response = await fetch('/data/madrid.geojson', { signal: AbortSignal.timeout(12_000) });
      if (!response.ok) throw new Error('Outline unavailable');
      outline = readOutline(await response.json());
    } catch {
      outline = null;
    }
    drawSpatial();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    openDate(dateInput.value);
  });
  dateInput.addEventListener('input', updateControl);
  retry.addEventListener('click', () => {
    if (!failedDate) return;
    dateInput.focus({ preventScroll: true });
    openDate(failedDate);
  });
  cellPicker.addEventListener('change', () => chooseCell(cellPicker.value));
  periodPicker.addEventListener('change', () => choosePeriod(Number(periodPicker.value)));
  if (typeof ResizeObserver === 'function') {
    let previousWidth = 0;
    new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0 && width !== previousWidth) { drawCellPlot(); drawSpatial(); }
      previousWidth = width;
    }).observe(plot);
  }
  setArchive(null);
  return { setArchive, selectDate, openDate };
}
