const observers = new WeakMap();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const number = (value) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(value);
const dateLabel = (date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const node = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};
const svgNode = (tag, attrs, text) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
};

function longestSpell(days, qualifies) {
  let current = { length: 0 }, best = { length: 0 };
  for (const day of days) {
    if (typeof day.rain !== 'number' || !qualifies(day.rain)) {
      current = { length: 0 };
      continue;
    }
    if (!current.length || Date.parse(day.date) - Date.parse(current.end) !== 86400000) {
      current = { length: 1, start: day.date, end: day.date };
    } else {
      current = { ...current, length: current.length + 1, end: day.date };
    }
    if (current.length > best.length) best = current;
  }
  return best;
}

function cumulativeFigure(days, year, width = 720) {
  const figure = node('figure', 'insights-cumulative');
  const known = days.filter((day) => typeof day.rain === 'number');
  const total = known.reduce((sum, day) => sum + day.rain, 0);
  const missing = days.length - known.length;
  const ceiling = Math.max(10, Math.ceil(total / 50) * 50);
  const height = 230, left = 42, right = 22, top = 20, bottom = 35;
  const start = Date.UTC(year, 0, 1), end = Date.UTC(year + 1, 0, 1);
  const x = (date) => left + (Date.parse(date) - start) / (end - start) * (width - left - right);
  const y = (value) => height - bottom - value / ceiling * (height - top - bottom);
  const svg = svgNode('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${year} cumulative recorded rainfall: ${number(total)} millimetres. ${missing} missing days. Missing values break the line.` });
  svg.append(svgNode('title', {}, 'Cumulative recorded rainfall'));
  for (let step = 0; step <= 3; step++) {
    const value = ceiling * step / 3;
    svg.append(svgNode('line', { x1: left, x2: width - right, y1: y(value), y2: y(value), class: 'insight-gridline' }));
    svg.append(svgNode('text', { x: left - 8, y: y(value) + 4, 'text-anchor': 'end', class: 'insight-axis' }, number(value)));
  }
  MONTHS.forEach((month, index) => {
    if (width < 500 && index % 3 !== 0) return;
    svg.append(svgNode('text', { x: x(`${year}-${String(index + 1).padStart(2, '0')}-01`), y: height - 10, class: 'insight-axis' }, month));
  });
  let accumulated = 0, path = '', penDown = false;
  const isolatedPoints = [];
  for (const [index, day] of days.entries()) {
    if (typeof day.rain !== 'number') { penDown = false; continue; }
    accumulated += day.rain;
    path += `${penDown ? 'L' : 'M'}${x(day.date).toFixed(2)},${y(accumulated).toFixed(2)} `;
    if (!penDown && typeof days[index + 1]?.rain !== 'number') {
      isolatedPoints.push(svgNode('circle', { cx: x(day.date), cy: y(accumulated), r: 3, class: 'insight-endpoint' }));
    }
    penDown = true;
  }
  if (path) svg.append(svgNode('path', { d: path, class: 'insight-line' }));
  svg.append(...isolatedPoints);
  if (known.length) {
    const last = known.at(-1);
    svg.append(svgNode('circle', { cx: x(last.date), cy: y(total), r: 4, class: 'insight-endpoint' }));
  }
  figure.append(svg, node('figcaption', '', `Recorded subtotal: ${number(total)} mm. ${missing ? `${missing} missing day(s) are excluded; gaps break the line and the subtotal continues from known amounts.` : 'Every published daily value is included.'} The line stops at the last available record; it is not a projection.`));
  return figure;
}

export function renderInsights(root, data, threshold, openDay) {
  observers.get(root)?.disconnect();
  observers.delete(root);
  root.replaceChildren();
  const title = node('div', 'section-heading');
  const heading = node('div');
  const h2 = node('h2', '', 'Beyond the rainy-day count');
  h2.id = 'insights-title';
  heading.append(h2, node('p', '', 'How the rain adds up, and the spells in between.'));
  title.append(heading, node('span', 'period', `ERA5 · ${data?.year ?? 'Annual archive'}`));
  root.append(title);
  root.setAttribute('aria-labelledby', 'insights-title');
  const valid = (data?.days ?? []).filter((day) => typeof day.rain === 'number');
  if (!valid.length) {
    root.append(node('p', 'insights-empty', data ? 'No published rainfall records for this year yet.' : 'Annual insights will appear when the archive is loaded.'));
    return;
  }
  const days = data.days;
  const rainy = valid.filter((day) => day.rain >= threshold);
  const total = valid.reduce((sum, day) => sum + day.rain, 0);
  const wetSpell = longestSpell(days, (rain) => rain >= threshold);
  const drySpell = longestSpell(days, (rain) => rain < threshold);
  const spellText = (spell) => spell.length ? `${dateLabel(spell.start)} – ${dateLabel(spell.end)}` : 'No matching days';
  const stats = node('dl', 'insights-stats');
  const entries = [
    ['Mean per recorded day', `${number(total / valid.length)} mm`, `${valid.length} days with data`],
    ['Mean per rainy day', rainy.length ? `${number(rainy.reduce((sum, day) => sum + day.rain, 0) / rainy.length)} mm` : '—', `Rain ≥ ${threshold} mm`],
    ['Longest rainy spell', `${wetSpell.length} days`, spellText(wetSpell)],
    ['Longest below-threshold spell', `${drySpell.length} days`, spellText(drySpell)],
  ];
  for (const [label, value, note] of entries) {
    const item = node('div');
    item.append(node('dt', '', label), node('dd', '', value), node('dd', 'insight-note', note));
    stats.append(item);
  }
  root.append(stats, node('p', 'insights-footnote', `Spells are limited to this year’s available period. Missing records break a spell; “below threshold” means less than ${threshold} mm, not necessarily no rain.`));
  const body = node('div', 'insights-body');
  const chart = node('section');
  let figure = cumulativeFigure(days, data.year);
  chart.append(node('h3', '', 'The year, accumulated'), figure);
  const ranking = node('section', 'rain-ranking');
  ranking.append(node('h3', '', 'Days that made a difference'), node('p', 'insights-footnote', 'Five highest daily amounts. Select one to explore its hours.'));
  const wetDays = [...valid].filter((day) => day.rain > 0).sort((a, b) => b.rain - a.rain || a.date.localeCompare(b.date)).slice(0, 5);
  if (!wetDays.length) ranking.append(node('p', 'insights-empty', 'No rain in the available records.'));
  const list = node('ol', 'rain-ranking-list');
  wetDays.forEach((day, index) => {
    const li = node('li');
    const supported = day.date >= '1940-01-02';
    const button = node(supported ? 'button' : 'div', 'rank-day');
    if (supported) button.type = 'button';
    button.append(node('span', 'rank-position', String(index + 1).padStart(2, '0')), node('span', '', dateLabel(day.date)), node('strong', '', `${number(day.rain)} mm`), node('span', 'rank-arrow', supported ? '↗' : '—'));
    if (supported) {
      button.setAttribute('aria-label', `Explore ${dateLabel(day.date)} ${data.year}, ${number(day.rain)} millimetres`);
      button.addEventListener('click', () => openDay(day.date));
    } else {
      button.title = 'Hourly detail starts on 2 January 1940.';
      li.append(node('p', 'insights-footnote', 'Hourly detail unavailable for this archive boundary.'));
    }
    li.append(button);
    list.append(li);
  });
  ranking.append(list);
  const topShare = wetDays.reduce((sum, day) => sum + day.rain, 0);
  if (wetDays.length) ranking.append(node('p', 'insights-footnote', `These ${wetDays.length} days account for ${number(topShare / total * 100)}% of the recorded rainfall.`));
  body.append(chart, ranking);
  root.append(body);
  if (typeof ResizeObserver === 'function') {
    let previousWidth = 0;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.max(240, Math.round(entry.contentRect.width));
      if (width === previousWidth) return;
      previousWidth = width;
      const next = cumulativeFigure(days, data.year, width);
      figure.replaceWith(next);
      figure = next;
    });
    observer.observe(chart);
    observers.set(root, observer);
  }
}
