import { createExplorer } from './explore.js';
import { renderInsights } from './insights.js';

const $ = (id) => document.getElementById(id);
const explorer = createExplorer($('rain-explorer'));
function openDetail(date) {
  explorer.openDate(date);
  $('rain-explorer').scrollIntoView({ behavior: 'auto', block: 'start' });
  const heading = $('rain-explorer-title');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const currentYear = Number(new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', year: 'numeric' }).format(new Date()));
const state = { year: currentYear, threshold: 0.1, data: null, selected: null, loading: false };
const number = (value) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(value);
const dateLabel = (date, long = false) => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC',
}).format(new Date(`${date}T12:00:00Z`));
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const known = (day) => typeof day?.rain === 'number' && Number.isFinite(day.rain);
const isRainy = (day) => known(day) && day.rain >= state.threshold;
const intensity = (value) => value < 0.1 ? 'dry' : value < 1 ? 'light' : value < 5 ? 'medium' : value < 15 ? 'heavy' : 'intense';

for (let year = currentYear; year >= 1940; year--) {
  if (year === currentYear) $('year').replaceChildren();
  $('year').append(new Option(String(year), String(year)));
}
function controls() {
  $('year').disabled = false;
  $('year').value = String(state.year);
  $('previous').disabled = state.year <= 1940;
  $('next').disabled = state.year >= currentYear;
}
function statusFor(day, date) {
  if (known(day)) return `${number(day.rain)} mm of rain · ${isRainy(day) ? 'Counts as a rainy day' : 'Below the selected rainy-day threshold'}`;
  if (!state.data) return 'Rainfall has not been loaded.';
  if (date > state.data.today) return 'This date is in the future. No forecast is included.';
  if (!state.data.through || date > state.data.through) return 'Pending publication. Not included in the count.';
  return 'No record available. Not included in the count.';
}
function selectDay(button, day, date) {
  document.querySelectorAll('.day[aria-pressed="true"]').forEach((node) => node.setAttribute('aria-pressed', 'false'));
  button.closest('.days').querySelectorAll('button').forEach((node) => { node.tabIndex = -1; });
  button.tabIndex = 0;
  button.setAttribute('aria-pressed', 'true');
  state.selected = date;
  explorer.selectDate(date);
  $('explore-day').disabled = !known(day) || date < '1940-01-02';
  $('detail-date').textContent = dateLabel(date, true);
  $('detail-rain').textContent = statusFor(day, date);
  document.querySelectorAll('.month-detail').forEach((node) => node.remove());
  const localDetail = element('p', 'month-detail', `${dateLabel(date)} · ${statusFor(day, date)}`);
  button.closest('.month').append(localDetail);
}
function renderCalendar() {
  const byDate = new Map((state.data?.days ?? []).map((day) => [day.date, day]));
  const fragment = document.createDocumentFragment();
  MONTHS.forEach((name, month) => {
    const section = element('section', 'month');
    const heading = element('h3', '', name);
    const records = (state.data?.days ?? []).filter((day) => Number(day.date.slice(5, 7)) === month + 1);
    const valid = records.filter(known);
    const count = valid.filter(isRainy).length;
    heading.append(element('span', '', valid.length ? `${count} rainy` : '—'));
    section.append(heading);
    const weekdays = element('div', 'weekdays');
    weekdays.setAttribute('aria-hidden', 'true');
    ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((day) => weekdays.append(element('span', '', day)));
    section.append(weekdays);
    const days = element('div', 'days');
    days.setAttribute('role', 'group');
    days.setAttribute('aria-label', `${name} ${state.year}. Use arrow keys to move between days.`);
    const length = new Date(Date.UTC(state.year, month + 1, 0)).getUTCDate();
    const offset = (new Date(Date.UTC(state.year, month, 1)).getUTCDay() + 6) % 7;
    for (let blank = 0; blank < offset; blank++) days.append(element('span'));
    for (let dayNumber = 1; dayNumber <= length; dayNumber++) {
      const date = `${state.year}-${String(month + 1).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
      const day = byDate.get(date);
      const color = known(day) ? intensity(day.rain) : state.data && date > state.data.today ? 'future' : 'missing';
      const button = element('button', `day ${color}`, String(dayNumber));
      button.type = 'button';
      button.disabled = !state.data;
      button.tabIndex = dayNumber === 1 ? 0 : -1;
      button.setAttribute('aria-pressed', 'false');
      const label = `${dateLabel(date, true)}. ${statusFor(day, date)}`;
      button.setAttribute('aria-label', label);
      button.title = label;
      if (known(day) && day.rain >= 0.1 && !isRainy(day)) button.classList.add('below-threshold');
      button.addEventListener('click', () => {
        selectDay(button, day, date);
        if (known(day) && date >= '1940-01-02') openDetail(date);
      });
      button.addEventListener('focus', () => selectDay(button, day, date));
      if (state.selected === date) { button.tabIndex = 0; button.setAttribute('aria-pressed', 'true'); }
      days.append(button);
    }
    if (state.selected?.startsWith(`${state.year}-${String(month + 1).padStart(2, '0')}`)) {
      days.querySelectorAll('button').forEach((node) => { node.tabIndex = node.getAttribute('aria-pressed') === 'true' ? 0 : -1; });
    }
    days.addEventListener('keydown', (event) => {
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
      if (delta === undefined && event.key !== 'Home' && event.key !== 'End') return;
      const buttons = [...days.querySelectorAll('button')];
      const index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + delta));
      buttons[next].focus();
    });
    section.append(days);
    if (state.selected?.startsWith(`${state.year}-${String(month + 1).padStart(2, '0')}`)) {
      section.append(element('p', 'month-detail', `${dateLabel(state.selected)} · ${statusFor(byDate.get(state.selected), state.selected)}`));
    }
    fragment.append(section);
  });
  $('calendar').replaceChildren(fragment);
  if (state.selected) $('detail-rain').textContent = statusFor(byDate.get(state.selected), state.selected);
}
function renderMonthly() {
  const months = MONTHS.map((name, index) => {
    const days = (state.data?.days ?? []).filter((day) => Number(day.date.slice(5, 7)) === index + 1 && known(day));
    const expected = new Date(Date.UTC(state.year, index + 1, 0)).getUTCDate();
    return { name, total: days.reduce((sum, day) => sum + day.rain, 0), count: days.length, partial: days.length < expected };
  });
  const max = Math.max(1, ...months.map((month) => month.total));
  const fragment = document.createDocumentFragment();
  months.forEach((month) => {
    const column = element('div', `bar-column${month.total === max ? ' wettest' : ''}`);
    column.setAttribute('role', 'img');
    column.setAttribute('aria-label', month.count ? `${month.name}: ${number(month.total)} mm across ${month.count} days${month.partial ? ', incomplete month' : ''}` : `${month.name}: no data`);
    const value = element('span', 'bar-value', month.count ? `${number(month.total)}${month.partial ? '*' : ''}` : '—');
    const area = element('div', 'bar-area');
    const bar = element('div', 'bar');
    bar.style.height = `${month.total / max * 100}%`;
    area.append(bar);
    column.append(value, area, element('span', 'bar-label', month.name.slice(0, 3)));
    fragment.append(column);
  });
  $('monthly').replaceChildren(fragment);
  $('monthly-note').textContent = '* Incomplete month · — No data';
}
function render() {
  const data = state.data;
  const valid = (data?.days ?? []).filter(known);
  const rainy = valid.filter(isRainy);
  const total = valid.reduce((sum, day) => sum + day.rain, 0);
  const wettest = valid.reduce((best, day) => !best || day.rain > best.rain ? day : best, null);
  $('summary-year').textContent = state.year;
  $('rain-count').textContent = valid.length ? rainy.length : '—';
  $('coverage').textContent = valid.length ? `Across ${valid.length} days with data in ${state.year}.` : data ? 'No published records for this year yet.' : 'Waiting for the historical record.';
  $('rain-ratio-fill').style.transform = `scaleX(${valid.length ? rainy.length / valid.length : 0})`;
  $('ratio-label').textContent = valid.length ? `${Math.round(rainy.length / valid.length * 100)}% of recorded days met your threshold.` : 'Missing records never count as dry days.';
  $('rain-total').textContent = valid.length ? `${number(total)} mm` : '—';
  $('wettest').replaceChildren(document.createTextNode(wettest && wettest.rain > 0 ? `${number(wettest.rain)} mm` : valid.length ? 'No rain' : '—'));
  if (wettest?.rain > 0) $('wettest').append(element('small', '', dateLabel(wettest.date)));
  $('latest').textContent = rainy.length ? dateLabel(rainy.at(-1).date) : valid.length ? 'None' : '—';
  $('period').textContent = data?.through ? `Through ${dateLabel(data.through)}` : 'Historical archive';
  $('method-threshold').textContent = `${state.threshold} mm`;
  $('source-link').hidden = !data?.sourceUrl;
  if (data?.sourceUrl) $('source-link').href = data.sourceUrl;
  $('source-meta').textContent = `Source: Open-Meteo · Copernicus / ECMWF ERA5 · CC BY 4.0${data?.fetchedAt ? ` · Retrieved ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(new Date(data.fetchedAt))} (Madrid)` : ''}`;
  renderCalendar();
  renderMonthly();
  renderInsights($('annual-insights'), data, state.threshold, openDetail);
}
function validateData(data, year) {
  const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (data.year !== year || !validDate(data.today) || !Array.isArray(data.days) ||
      data.days.length > 366 || typeof data.stale !== 'boolean' ||
      (data.through !== null && (!validDate(data.through) || !data.through.startsWith(`${year}-`) || data.through >= data.today)) ||
      (data.fetchedAt !== null && (typeof data.fetchedAt !== 'string' || !Number.isFinite(Date.parse(data.fetchedAt))))) return false;
  const expected = data.through ? Math.round((Date.parse(data.through) - Date.parse(`${year}-01-01`)) / 86400000) + 1 : 0;
  if (data.days.length !== expected) return false;
  if (data.sourceUrl !== null) {
    try {
      const source = new URL(data.sourceUrl);
      if (source.origin !== 'https://archive-api.open-meteo.com' || source.pathname !== '/v1/archive') return false;
    } catch { return false; }
  }
  return data.days.every((day, index) => day &&
    day.date === new Date(Date.UTC(year, 0, index + 1)).toISOString().slice(0, 10) &&
    (day.rain === null || (known(day) && day.rain >= 0)));
}
async function load() {
  explorer.setArchive(null);
  $('explore-day').disabled = true;
  controls();
  // Keep one request alive and collapse intermediate choices into the latest year.
  // Aborting the browser alone would leave the server's upstream job running.
  if (state.loading) {
    state.data = null;
    state.selected = null;
    render();
    $('notice').textContent = `Waiting to open the ${state.year} archive…`;
    return;
  }
  state.loading = true;
  const year = state.year;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  state.data = null;
  state.selected = null;
  $('error').hidden = true;
  $('atlas').classList.add('loading');
  $('atlas').setAttribute('aria-busy', 'true');
  $('notice').textContent = `Opening the ${year} weather archive…`;
  $('detail-date').textContent = 'Look a little closer.';
  $('detail-rain').textContent = 'Use arrow keys to inspect days. Click or press Enter to explore their hours.';
  render();
  try {
    const response = await fetch(`/api/rain?year=${year}`, { signal: controller.signal });
    if (!response.ok) throw new Error(response.status === 503
      ? 'The archive is busy. Wait a moment, then try again.'
      : 'We could not load the weather records. Check your connection and try again.');
    const data = await response.json();
    if (year !== state.year) return;
    if (!validateData(data, year)) throw new Error('The archive returned an unexpected response. Please try again.');
    state.data = data;
    render();
    explorer.setArchive(data);
    const valid = data.days.filter(known).length;
    const missing = data.days.length - valid;
    $('notice').textContent = `${data.stale ? 'Saved copy · provider unavailable · ' : ''}${data.through ? `Archive through ${dateLabel(data.through, true)} · ${valid} days with data${missing ? ` · ${missing} missing` : ''}` : 'This year’s records have not been published yet.'} · Updated with a six-day buffer.`;
  } catch (error) {
    if (year !== state.year) return;
    state.data = null;
    render();
    $('error').hidden = false;
    $('error-message').textContent = error.name === 'AbortError' ? 'The weather service took too long to respond. Please try again.' : error.message;
    $('notice').textContent = 'No weather records loaded. No estimates are being shown.';
    $('coverage').textContent = 'The archive could not be loaded.';
  } finally {
    clearTimeout(timer);
    state.loading = false;
    if (year !== state.year) {
      load();
    } else {
      $('atlas').classList.remove('loading');
      $('atlas').setAttribute('aria-busy', 'false');
    }
  }
}
$('year').addEventListener('change', () => { state.year = Number($('year').value); load(); });
$('previous').addEventListener('click', () => { if (state.year > 1940) { state.year--; load(); } });
$('next').addEventListener('click', () => { if (state.year < currentYear) { state.year++; load(); } });
$('threshold').addEventListener('change', () => { state.threshold = Number($('threshold').value); render(); });
$('retry').addEventListener('click', load);
$('explore-day').addEventListener('click', () => { if (state.selected) openDetail(state.selected); });
load();
