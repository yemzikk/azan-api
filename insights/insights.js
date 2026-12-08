// AzanTimes Insights: the owner's report page. Reads /beat/* on this origin with the token
// (scripts/insights-endpoint.mjs). Everything visitors can influence (search words, page
// titles, referrers) is escaped before it is shown.
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const TOKEN_KEY = 'azan-insights-token';
const DAY_MS = 86400000;
const IST_MS = 19800000;
const istToday = () => new Date(Date.now() + IST_MS).toISOString().slice(0, 10);
const addDays = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);

const number = new Intl.NumberFormat('en-IN');
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const fmt = {
  n: (value) => (Number.isFinite(value) ? number.format(Math.round(value)) : '-'),
  dec: (value) => (Number.isFinite(value) ? value.toFixed(2) : '-'),
  pct: (value) => (Number.isFinite(value) ? `${(value * 100).toFixed(value > 0 && value < 0.1 ? 1 : 0)}%` : '-'),
  dur: (ms) => {
    if (!Number.isFinite(ms)) return '-';
    const seconds = Math.round(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
    return `${Math.floor(seconds / 3600)}h ${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}m`;
  },
  axis: (value) => compact.format(value),
};
const dateLabel = (day, options = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
const timeLabel = (ms, seconds = false) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), timeZone: 'Asia/Kolkata' }).format(new Date(ms));
const ago = (ms) => {
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
};
let regionNames; let languageNames;
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); languageNames = new Intl.DisplayNames(['en'], { type: 'language' }); } catch { /* Codes are shown as they are. */ }

const EVENTS = {
  timetable: 'Timetable shown', timetable_error: 'Timetable failed to load', search: 'Location search', search_no_results: 'Search with no results',
  location_dialog: 'Opened the location chooser', detect_location: 'Use my location', save_location: 'Saved a location', unsave_location: 'Removed a saved location',
  share: 'Share', export_open: 'Opened export', export_csv: 'Saved a spreadsheet (CSV)', export_image: 'Saved an image', reminders: 'Prayer reminders setting',
  test_notification: 'Test notification', prayer_alert: 'Prayer reminder shown', prayer_alert_view: 'Opened the timetable from a reminder',
  install: 'Install app', app_installed: 'App installed', report_open: 'Opened Report a problem', report_email: 'Report: wrote the email', report_copy: 'Report: copied the details',
  view: 'Changed to monthly or yearly view', date_change: 'Changed the date', theme: 'Changed the theme', text_size: 'Changed the text size', time_format: 'Changed the time format',
  settings_open: 'Opened preferences', about_times: 'Read About these times', credits: 'Opened credits', outbound: 'Followed a link to another site', email_link: 'Followed an email link',
  not_found: 'Page not found', js_error: 'Script error', offline: 'Went offline',
};
const eventName = (key) => EVENTS[key] ?? key;

const state = {
  token: localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '',
  site: localStorage.getItem('azan-insights-site') || 'azantimes.in',
  range: localStorage.getItem('azan-insights-range') || '28',
  tab: (location.hash.slice(1) || 'overview'),
  stats: null, statsKey: '', apiStats: null, apiStatsKey: '', live: null, retention: null, health: null,
  metric: 'dau', event: 'timetable', expanded: new Set(), filters: {}, places: new Map(),
};
const charts = new Map();
const tables = new Map();
let liveTimer = 0;

// ---------------------------------------------------------------------------------------
// Data.

async function api(path, params = {}, { method = 'GET' } = {}) {
  const url = new URL(`/beat/${path}`, location.origin);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null) url.searchParams.set(key, value);
  const response = await fetch(url, { method, headers: { Authorization: `Bearer ${state.token}` }, cache: 'no-store' });
  if (response.status === 401) { signOut('That token was not accepted.'); throw new Error('Not signed in'); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || `The server answered ${response.status}`);
  return body;
}

function period() {
  const today = istToday();
  if (state.range === 'today') return { from: today, to: today };
  if (state.range === 'yesterday') return { from: addDays(today, -1), to: addDays(today, -1) };
  if (state.range === 'custom') {
    const from = $('from-date').value || addDays(today, -27);
    const to = $('to-date').value || today;
    return from <= to ? { from, to } : { from: to, to: from };
  }
  const days = Number(state.range) || 28;
  return { from: addDays(today, -(days - 1)), to: today };
}

async function loadPlaces() {
  try {
    const response = await fetch('/v2/locations.json');
    const { locations } = await response.json();
    for (const location of locations) {
      const name = `${location.name}${location.district ? ` (${location.district})` : ''}`;
      state.places.set(location.legacyId, name);
      state.places.set(location.id, name);
    }
  } catch { /* Timetable ids are shown as they are. */ }
}
const placeName = (id) => state.places.get(id) ?? String(id || '').replace(/_/g, ' ');

async function fetchStats(site) {
  const { from, to } = period();
  status('Loading…');
  let data;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    data = await api('stats', { from, to, site });
    if (!data.pending) break;
    status(`Preparing daily summaries for the first time: ${data.pending} days left…`);
  }
  return data;
}
async function loadStats({ force = false } = {}) {
  const { from, to } = period();
  const key = `${state.site}|${from}|${to}`;
  if (!force && state.stats && state.statsKey === key) return state.stats;
  const data = await fetchStats(state.site);
  state.stats = data; state.statsKey = key;
  return data;
}
/** API calls are counted apart from the sites' visits, so this tab ignores the site choice. */
async function loadApiStats() {
  const { from, to } = period();
  const key = `${from}|${to}`;
  if (state.apiStats && state.apiStatsKey === key) return state.apiStats;
  const data = await fetchStats('api-calls');
  state.apiStats = data; state.apiStatsKey = key;
  return data;
}

function status(text) { $('status').textContent = text; }
function showFreshness(lastHit, { from, to } = {}) {
  const stale = !lastHit || Date.now() - lastHit > 2 * 3600000;
  const range = from ? ` · ${from === to ? dateLabel(from, { day: 'numeric', month: 'short', year: 'numeric' }) : `${dateLabel(from)} to ${dateLabel(to, { day: 'numeric', month: 'short', year: 'numeric' })}`} (India time)` : '';
  $('status').innerHTML = `<span class="dot${stale ? ' stale' : ''}"></span>${lastHit ? `Last visit recorded ${esc(ago(lastHit))}` : 'No visits recorded yet'}${esc(range)}`;
}

// ---------------------------------------------------------------------------------------
// Pieces of the page.

function derive(totals) {
  const t = totals ?? {};
  return {
    ...t,
    bounceRate: t.sessions ? t.bounces / t.sessions : NaN,
    pagesPerVisit: t.sessions ? t.pageviews / t.sessions : NaN,
    engaged: t.sessions ? t.engaged_ms / t.sessions : NaN,
    stickiness: t.mau ? t.dau / t.mau : NaN,
  };
}

function kpi({ label, value, previous, format = fmt.n, lowerIsBetter = false, info = '', hint = 'vs previous period' }) {
  let delta = '';
  if (Number.isFinite(previous) && Number.isFinite(value)) {
    if (previous > 0) {
      const change = (value - previous) / previous;
      const flat = Math.abs(change) < 0.005;
      const better = (change > 0) !== lowerIsBetter;
      delta = `<span class="delta ${flat ? 'flat' : better ? 'up' : 'down'}">${flat ? '=' : change > 0 ? '▲' : '▼'} ${Math.abs(change * 100).toFixed(Math.abs(change) < 0.1 ? 1 : 0)}%</span> `;
    } else if (value > 0) delta = '<span class="delta flat">new</span> ';
  }
  return `<div class="card kpi"><div class="label">${esc(label)}${info ? ` <span class="info" title="${esc(info)}" aria-label="${esc(info)}">?</span>` : ''}</div>
    <div class="value">${esc(format(value))}</div><div class="hint">${delta}${esc(previous === undefined ? '' : hint)}</div></div>`;
}

/** A top for the axis that splits into four round steps (whole numbers for counts above 4). */
function niceMax(value) {
  if (!(value > 0)) return 4;
  const raw = value / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  let step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * power;
  if (value > 4 && step < 1) step = 1;
  if (value > 4 && !Number.isInteger(step)) step = Math.ceil(step);
  return step * 4;
}

const tooltip = {
  show(html, event) {
    const tip = $('tooltip');
    tip.innerHTML = html; tip.hidden = false;
    const { innerWidth } = window;
    const rect = tip.getBoundingClientRect();
    const left = Math.min(innerWidth - rect.width - 8, event.clientX + 14);
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, event.clientY - rect.height - 12)}px`;
  },
  hide() { $('tooltip').hidden = true; },
};
const swatch = (color, dashed) => `<i style="background:${color}"${dashed ? ' class="dashed"' : ''}></i>`;

/** A chart placeholder; drawn after the page is in the document, and again on resize. */
function chart(id, config) {
  charts.set(id, config);
  return `<div class="chart" id="chart-${id}" role="img" aria-label="${esc(config.label ?? '')}"></div>`;
}
function legend(series) {
  if (series.length < 2) return '';
  return `<div class="legend">${series.map((s) => `<span>${swatch(s.color, s.dashed)}${esc(s.name)}</span>`).join('')}</div>`;
}

function drawLine(element, { labels, series, format = fmt.n, max: fixedMax, height = 240, tipLabel = (label) => dateLabel(label, { weekday: 'short', day: 'numeric', month: 'short' }), xLabel = (label) => dateLabel(label), direct = false }) {
  const width = Math.max(280, element.clientWidth || 640);
  const margin = { l: 44, r: direct ? 52 : 14, t: 12, b: 26 };
  const values = series.flatMap((s) => s.values).filter(Number.isFinite);
  const max = fixedMax ?? niceMax(Math.max(0, ...values));
  const count = labels.length;
  const plotW = width - margin.l - margin.r; const plotH = height - margin.t - margin.b;
  const x = (index) => margin.l + (count <= 1 ? plotW / 2 : (index * plotW) / (count - 1));
  const y = (value) => margin.t + plotH * (1 - Math.min(1, Math.max(0, (value || 0) / max)));
  let svg = '';
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = (max * tick) / 4;
    svg += `<line class="grid-line" x1="${margin.l}" x2="${width - margin.r}" y1="${y(value)}" y2="${y(value)}"/><text x="${margin.l - 6}" y="${y(value) + 4}" text-anchor="end">${esc(format === fmt.pct ? fmt.pct(value) : format === fmt.dur ? fmt.dur(value) : fmt.axis(value))}</text>`;
  }
  const every = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(plotW / 70))));
  labels.forEach((label, index) => { if (index % every === 0) svg += `<text x="${x(index)}" y="${height - 6}" text-anchor="middle">${esc(xLabel(label))}</text>`; });
  for (const s of series) {
    const path = s.values.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join('');
    svg += count > 1
      ? `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${s.dashed ? ' stroke-dasharray="5 4"' : ''}/>`
      : `<circle cx="${x(0)}" cy="${y(s.values[0])}" r="4" fill="${s.color}"/>`;
    if (direct && !s.dashed && count > 1) svg += `<text class="direct" x="${x(count - 1) + 6}" y="${y(s.values[count - 1]) + 4}">${esc(s.short ?? s.name)}</text>`;
  }
  svg += `<line class="crosshair" id="${element.id}-x" y1="${margin.t}" y2="${margin.t + plotH}" visibility="hidden"/>`;
  svg += series.map((s, index) => `<circle id="${element.id}-d${index}" r="4.5" fill="${s.color}" stroke="var(--surface)" stroke-width="2" visibility="hidden"/>`).join('');
  svg += `<rect x="${margin.l}" y="${margin.t}" width="${plotW}" height="${plotH}" fill="transparent" class="hit"/>`;
  element.innerHTML = `<svg viewBox="0 0 ${width} ${height}" height="${height}">${svg}</svg>`;
  const hit = element.querySelector('.hit');
  const cross = element.querySelector(`#${CSS.escape(element.id)}-x`);
  hit.addEventListener('pointermove', (event) => {
    const box = element.querySelector('svg').getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * width;
    const index = count <= 1 ? 0 : Math.max(0, Math.min(count - 1, Math.round(((px - margin.l) / plotW) * (count - 1))));
    cross.setAttribute('x1', x(index)); cross.setAttribute('x2', x(index)); cross.setAttribute('visibility', 'visible');
    series.forEach((s, n) => {
      const dot = element.querySelector(`#${CSS.escape(element.id)}-d${n}`);
      dot.setAttribute('cx', x(index)); dot.setAttribute('cy', y(s.values[index])); dot.setAttribute('visibility', 'visible');
    });
    tooltip.show(`<strong>${esc(tipLabel(labels[index], index))}</strong>${series.map((s) => `<div class="row"><span>${swatch(s.color, s.dashed)}${esc(s.tipName?.(index) ?? s.name)}</span><b>${esc(format(s.values[index]))}</b></div>`).join('')}`, event);
  });
  hit.addEventListener('pointerleave', () => {
    tooltip.hide(); cross.setAttribute('visibility', 'hidden');
    element.querySelectorAll('circle[id]').forEach((dot) => dot.setAttribute('visibility', 'hidden'));
  });
}

function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  const radius = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + radius}Q${x},${y} ${x + radius},${y}H${x + w - radius}Q${x + w},${y} ${x + w},${y + radius}V${y + h}Z`;
}
function drawBars(element, { labels, values, format = fmt.n, color = 'var(--s1)', height = 200, xLabel = (label) => label, tip = (label) => label, every: fixedEvery }) {
  const width = Math.max(280, element.clientWidth || 640);
  const margin = { l: 44, r: 8, t: 10, b: 26 };
  const plotW = width - margin.l - margin.r; const plotH = height - margin.t - margin.b;
  const max = niceMax(Math.max(0, ...values));
  const band = plotW / Math.max(1, values.length);
  const gap = Math.min(6, Math.max(2, band * 0.2));
  const y = (value) => margin.t + plotH * (1 - (value || 0) / max);
  let svg = '';
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = (max * tick) / 4;
    svg += `<line class="grid-line" x1="${margin.l}" x2="${width - margin.r}" y1="${y(value)}" y2="${y(value)}"/><text x="${margin.l - 6}" y="${y(value) + 4}" text-anchor="end">${esc(fmt.axis(value))}</text>`;
  }
  const every = fixedEvery ?? Math.max(1, Math.ceil(values.length / Math.floor(plotW / 44)));
  values.forEach((value, index) => {
    const x = margin.l + index * band + gap / 2;
    svg += `<path d="${barPath(x, y(value), band - gap, margin.t + plotH - y(value))}" fill="${color}"/>`;
    svg += `<rect class="bar-hit" data-index="${index}" x="${margin.l + index * band}" y="${margin.t}" width="${band}" height="${plotH}" fill="transparent"/>`;
    if (index % every === 0) svg += `<text x="${x + (band - gap) / 2}" y="${height - 6}" text-anchor="middle">${esc(xLabel(labels[index], index))}</text>`;
  });
  element.innerHTML = `<svg viewBox="0 0 ${width} ${height}" height="${height}">${svg}</svg>`;
  element.querySelectorAll('.bar-hit').forEach((rect) => {
    rect.addEventListener('pointermove', (event) => { const index = Number(rect.dataset.index); tooltip.show(`<strong>${esc(tip(labels[index], index))}</strong><div class="row"><span>${swatch(color)}${esc(format(values[index]))}</span></div>`, event); });
    rect.addEventListener('pointerleave', tooltip.hide);
  });
}

function drawCharts() {
  for (const [id, config] of charts) {
    const element = $(`chart-${id}`);
    if (!element) continue;
    (config.kind === 'bars' ? drawBars : drawLine)(element, config);
  }
}

/** A table of one breakdown. `columns` have a label, value(row, context) and format. */
function renderTable(id) {
  const config = tables.get(id);
  if (!config) return '';
  const filter = (state.filters[id] ?? '').toLowerCase();
  const keyText = config.keyFormat ?? ((key) => key || '(none)');
  const total = config.rows.reduce((sum, row) => sum + (config.shareValue ?? ((row) => row.sessions))(row), 0);
  const context = { total, ...config.context };
  let rows = config.rows;
  if (filter) rows = rows.filter((row) => `${row.key} ${keyText(row.key, row)}`.toLowerCase().includes(filter));
  if (!rows.length) return `<p class="empty">${esc(filter ? 'Nothing matches this filter.' : config.empty ?? 'No data for this period yet.')}</p>`;
  const limit = state.expanded.has(id) ? rows.length : config.limit ?? 8;
  const shown = rows.slice(0, limit);
  const shareOf = config.shareValue ?? ((row) => row.sessions);
  const head = `<tr><th scope="col">${esc(config.keyLabel ?? '')}</th>${config.columns.map((column) => `<th scope="col"${column.title ? ` title="${esc(column.title)}"` : ''}>${esc(column.label)}</th>`).join('')}</tr>`;
  const body = shown.map((row) => {
    const share = total ? Math.max(0, Math.min(1, shareOf(row) / total)) : 0;
    return `<tr${config.onRow ? ` class="clickable" data-row="${esc(id)}" data-key="${esc(row.key)}" tabindex="0"` : ''}><td class="key"><span class="key-cell">${esc(keyText(row.key, row))}<span class="share" style="width:${(share * 100).toFixed(1)}%"></span></span></td>${config.columns.map((column) => `<td>${esc(column.format(column.value(row, context)))}</td>`).join('')}</tr>`;
  }).join('');
  const more = rows.length > (config.limit ?? 8)
    ? `<button class="link-button" data-expand="${esc(id)}">${state.expanded.has(id) ? 'Show fewer' : `Show all ${number.format(rows.length)}`}</button>` : '<span></span>';
  return `<div class="table-scroll"><table>${head}${body}</table></div><div class="table-foot">${more}<button class="link-button" data-csv="${esc(id)}">Download CSV</button></div>`;
}

function panel(id, title, config, { note = '', wide = false } = {}) {
  tables.set(id, config);
  const filterable = config.rows.length > 12;
  return `<section class="card"${wide ? ' style="grid-column:1/-1"' : ''}><div class="panel-head"><h2>${esc(title)}</h2>${filterable ? `<input type="search" placeholder="Filter" data-filter="${esc(id)}" aria-label="Filter ${esc(title)}" value="${esc(state.filters[id] ?? '')}">` : ''}${note ? `<p>${esc(note)}</p>` : ''}</div><div id="t-${esc(id)}">${renderTable(id)}</div></section>`;
}

function tableCSV(id) {
  const config = tables.get(id);
  const total = config.rows.reduce((sum, row) => sum + (config.shareValue ?? ((row) => row.sessions))(row), 0);
  const context = { total, ...config.context };
  const keyText = config.keyFormat ?? ((key) => key || '(none)');
  const cell = (value) => { const text = String(value ?? ''); return /[",\n]|^[=+\-@]/.test(text) ? `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"` : text; };
  const lines = [[config.keyLabel ?? 'Item', ...config.columns.map((column) => column.label)].map(cell).join(',')];
  for (const row of config.rows) lines.push([keyText(row.key, row), ...config.columns.map((column) => { const value = column.value(row, context); return Number.isFinite(value) ? (column.format === fmt.pct ? (value * 100).toFixed(2) : column.format === fmt.dur ? Math.round(value / 1000) : Math.round(value * 100) / 100) : ''; })].map(cell).join(','));
  download(`${lines.join('\r\n')}\r\n`, `azantimes-${id}-${state.stats?.from ?? ''}-to-${state.stats?.to ?? ''}.csv`, 'text/csv');
}
function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const link = document.createElement('a'); link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Column sets.
const visitColumns = [
  { label: 'Visits', value: (row) => row.sessions, format: fmt.n },
  { label: 'Share', value: (row, { total }) => (total ? row.sessions / total : NaN), format: fmt.pct },
  { label: 'Bounce rate', value: (row) => (row.sessions ? row.bounces / row.sessions : NaN), format: fmt.pct, title: 'Visits with one page, no action and under 10 seconds of engaged time' },
  { label: 'Engaged time', value: (row) => (row.sessions ? row.engaged_ms / row.sessions : NaN), format: fmt.dur, title: 'Average per visit' },
];
const eventColumns = (totalVisits) => [
  { label: 'Times', value: (row) => row.pageviews, format: fmt.n },
  { label: 'Visits', value: (row) => row.sessions, format: fmt.n },
  { label: 'Of all visits', value: (row) => (totalVisits ? row.sessions / totalVisits : NaN), format: fmt.pct, title: 'Share of all visits in the period with this action' },
];
const rowsOf = (dim) => state.stats?.breakdowns?.[dim] ?? [];
const countryName = (code) => (code ? `${regionNames?.of(code) ?? code}` : '(unknown)');

// ---------------------------------------------------------------------------------------
// Reports.

function renderOverview(s) {
  const c = derive(s.totals.current); const p = derive(s.totals.previous);
  const appVisits = rowsOf('app').find((row) => row.key === 'Installed app')?.sessions ?? 0;
  const singleDay = s.series.length === 1;
  const metrics = {
    dau: { name: 'Daily active users', value: (day) => day.dau, format: fmt.n },
    sessions: { name: 'Visits', value: (day) => day.sessions, format: fmt.n },
    pageviews: { name: 'Page views', value: (day) => day.pageviews, format: fmt.n },
    new: { name: 'New visitors', value: (day) => day.new, format: fmt.n },
    bounce: { name: 'Bounce rate', value: (day) => (day.sessions ? day.bounces / day.sessions : NaN), format: fmt.pct, max: 1 },
    engaged: { name: 'Engaged time per visit', value: (day) => (day.sessions ? day.engaged_ms / day.sessions : NaN), format: fmt.dur },
  };
  const metric = metrics[state.metric] ?? metrics.dau;
  const labels = s.series.map((day) => day.day);
  const trend = singleDay
    ? chart('trend', { kind: 'bars', label: 'Page views by hour', labels: hours(), values: hourValues('page_hour', (row) => row.pageviews), xLabel: hourLabel, tip: (label) => `${hourLabel(label)} to ${hourLabel(String((Number(label) + 1) % 24).padStart(2, '0'))}`, every: 3 })
    : chart('trend', {
      label: `${metric.name} by day`, labels, format: metric.format, max: metric.max,
      series: [
        { name: 'This period', color: 'var(--s1)', values: s.series.map(metric.value) },
        { name: 'Previous period', color: 'var(--prev)', dashed: true, values: s.previousSeries.map(metric.value), tipName: (index) => `Previous (${dateLabel(s.previousSeries[index]?.day ?? '')})` },
      ],
    });
  const usersSeries = [
    { name: 'Daily active users (DAU)', short: 'DAU', color: 'var(--s1)', values: s.series.map((day) => day.dau) },
    { name: 'Weekly active users (WAU)', short: 'WAU', color: 'var(--s2)', values: s.series.map((day) => day.wau) },
    { name: 'Monthly active users (MAU)', short: 'MAU', color: 'var(--s3)', values: s.series.map((day) => day.mau) },
  ];
  return `<div class="kpis">
    ${kpi({ label: 'Visitors', value: c.visitors, previous: p.visitors, info: 'Different devices that visited in the period' })}
    ${kpi({ label: 'New visitors', value: c.newVisitors, previous: p.newVisitors, info: 'Devices seen for the first time' })}
    ${kpi({ label: 'Visits', value: c.sessions, previous: p.sessions, info: 'Sessions: a visit ends after 30 minutes without activity' })}
    ${kpi({ label: 'Page views', value: c.pageviews, previous: p.pageviews, info: 'Includes changing timetable inside the app' })}
    ${kpi({ label: 'Pages per visit', value: c.pagesPerVisit, previous: p.pagesPerVisit, format: fmt.dec })}
    ${kpi({ label: 'Bounce rate', value: c.bounceRate, previous: p.bounceRate, format: fmt.pct, lowerIsBetter: true, info: 'Visits with one page, no action and under 10 seconds of engaged time' })}
    ${kpi({ label: 'Engaged time per visit', value: c.engaged, previous: p.engaged, format: fmt.dur, info: 'Time the page was on screen and in use, stopping after 5 idle minutes' })}
    ${kpi({ label: 'Daily active users', value: c.dau, previous: p.dau, info: 'DAU: average number of different visitors per day' })}
    ${kpi({ label: 'Weekly active users', value: c.wau, previous: p.wau, info: 'WAU: different visitors in the 7 days up to the last day of the period' })}
    ${kpi({ label: 'Monthly active users', value: c.mau, previous: p.mau, info: 'MAU: different visitors in the 30 days up to the last day of the period' })}
    ${kpi({ label: 'Stickiness (DAU ÷ MAU)', value: c.stickiness, previous: p.stickiness, format: fmt.pct, info: 'How often monthly users come back: 100% would mean every day' })}
    ${kpi({ label: 'Visits from the installed app', value: c.sessions ? appVisits / c.sessions : NaN, format: fmt.pct, info: 'Visits opened from the home screen app' })}
  </div>
  <section class="card"><div class="panel-head"><h2>${esc(singleDay ? 'Page views by hour (India time)' : metric.name)}</h2>
    ${singleDay ? '' : `<div class="segmented" role="group" aria-label="Measure">${Object.entries(metrics).map(([key, m]) => `<button data-metric="${key}" aria-pressed="${key === state.metric}">${esc(m.name)}</button>`).join('')}</div>`}</div>
    ${trend}${singleDay ? '' : legend([{ name: 'This period', color: 'var(--s1)' }, { name: 'Previous period', color: 'var(--prev)', dashed: true }])}</section>
  ${singleDay ? '' : `<section class="card"><div class="panel-head"><h2>Active users</h2><p>Each day: different visitors that day (DAU), in the 7 days up to it (WAU) and in the 30 days up to it (MAU).</p></div>
    ${chart('users', { label: 'Daily, weekly and monthly active users', labels, series: usersSeries, direct: true })}${legend(usersSeries)}</section>`}
  <section class="card"><div class="panel-head"><h2>Visits by hour of the day (India time)</h2><p>When visits start. Compare with prayer times: Fajr, Maghrib and Isha usually show peaks.</p></div>
    ${chart('hours', { kind: 'bars', label: 'Visits by hour', labels: hours(), values: hourValues('hour', (row) => row.sessions), xLabel: hourLabel, tip: (label) => `Visits starting ${hourLabel(label)} to ${hourLabel(String((Number(label) + 1) % 24).padStart(2, '0'))}`, every: 3 })}</section>
  <div class="grid">
    ${panel('o-channel', 'How visitors arrive', { rows: rowsOf('channel'), keyLabel: 'Channel', columns: visitColumns.slice(0, 3), limit: 6 })}
    ${panel('o-timetable', 'Most viewed timetables', { rows: rowsOf('event:timetable'), keyLabel: 'Timetable', keyFormat: placeName, columns: eventColumns(c.sessions).slice(0, 2), shareValue: (row) => row.pageviews, limit: 8 })}
    ${panel('o-page', 'Top pages', { rows: rowsOf('page'), keyLabel: 'Page', columns: pageColumns.slice(0, 3), shareValue: (row) => row.pageviews, limit: 8 })}
    ${panel('o-city', 'Top towns and cities', { rows: rowsOf('city'), keyLabel: 'Place', keyFormat: (key) => key || '(unknown)', columns: visitColumns.slice(0, 2), limit: 8 })}
  </div>`;
}
const hours = () => Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
const hourLabel = (hour) => { const h = Number(hour); return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`; };
const hourValues = (dim, value) => { const map = new Map(rowsOf(dim).map((row) => [row.key, value(row)])); return hours().map((hour) => map.get(hour) ?? 0); };
const pageColumns = [
  { label: 'Views', value: (row) => row.pageviews, format: fmt.n },
  { label: 'Visits', value: (row) => row.sessions, format: fmt.n },
  { label: 'Time on page', value: (row) => (row.pageviews ? row.engaged_ms / row.pageviews : NaN), format: fmt.dur, title: 'Average engaged time per view' },
  { label: 'Scrolled', value: (row) => (row.pageviews ? row.value / row.pageviews / 100 : NaN), format: fmt.pct, title: 'Average deepest scroll' },
];

function renderAcquisition(s) {
  return `<p class="notice">Channels: <b>Search</b> (Google and others), <b>Social</b> (WhatsApp, Facebook, Telegram, Instagram and links tagged utm_source=whatsapp and similar), <b>AI assistants</b> (ChatGPT, Gemini, Perplexity, Claude), <b>Referral</b> (other websites), <b>Installed app</b> (opened from the home screen), <b>Own sites</b> (between azantimes.in and api.azantimes.in) and <b>Direct</b> (typed, bookmarked, or the source is hidden; WhatsApp often hides it). Tag shared links with ?utm_source=whatsapp&amp;utm_campaign=daily to see each campaign.</p>
  <div class="grid">
    ${panel('a-channel', 'Channels', { rows: rowsOf('channel'), keyLabel: 'Channel', columns: visitColumns })}
    ${panel('a-referrer', 'Referring sites and apps', { rows: rowsOf('referrer'), keyLabel: 'Site', keyFormat: (key) => key || '(none: direct or hidden)', columns: visitColumns })}
    ${panel('a-source', 'Campaign source (utm_source)', { rows: rowsOf('utm_source'), keyLabel: 'Source', columns: visitColumns })}
    ${panel('a-medium', 'Campaign medium (utm_medium)', { rows: rowsOf('utm_medium'), keyLabel: 'Medium', columns: visitColumns })}
    ${panel('a-campaign', 'Campaign (utm_campaign)', { rows: rowsOf('utm_campaign'), keyLabel: 'Campaign', columns: visitColumns })}
  </div>`;
}

function renderPages(s) {
  const visits = s.totals.current.sessions;
  return `<div class="grid">
    ${panel('p-page', 'All pages', { rows: rowsOf('page'), keyLabel: 'Page', columns: pageColumns, shareValue: (row) => row.pageviews, limit: 15 }, { wide: true, note: 'Timetable changes inside the app count as page views of the new timetable page.' })}
    ${panel('p-entry', 'Landing pages', { rows: rowsOf('entry'), keyLabel: 'First page of the visit', columns: visitColumns })}
    ${panel('p-exit', 'Exit pages', { rows: rowsOf('exit'), keyLabel: 'Last page of the visit', columns: visitColumns.slice(0, 2) })}
    ${panel('p-404', 'Missing pages (404)', { rows: rowsOf('event:not_found'), keyLabel: 'Address', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews, empty: 'No visits to missing pages. Good.' })}
    ${panel('p-out', 'Links to other sites', { rows: rowsOf('event:outbound'), keyLabel: 'Link', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews })}
    ${panel('p-hour', 'Page views by hour (India time)', { rows: rowsOf('page_hour').slice().sort((a, b) => a.key.localeCompare(b.key)), keyLabel: 'Hour', keyFormat: (key) => `${hourLabel(key)}`, columns: pageColumns.slice(0, 2), shareValue: (row) => row.pageviews, limit: 24 })}
  </div>`;
}

function renderActions(s) {
  const visits = s.totals.current.sessions;
  const events = rowsOf('event').filter((row) => !['vital'].includes(row.key));
  if (!events.some((row) => row.key === state.event) && events.length) state.event = events[0].key;
  const labels = rowsOf(`event:${state.event}`);
  const avgColumn = { label: 'Average value', value: (row) => (row.pageviews ? row.value / row.pageviews : NaN), format: (value) => (Number.isFinite(value) && value !== 0 ? value.toFixed(1) : '-') };
  return `<div class="grid">
    ${panel('e-all', 'Actions', { rows: events, keyLabel: 'Action', keyFormat: eventName, columns: eventColumns(visits), shareValue: (row) => row.pageviews, onRow: true, limit: 40 }, { note: 'Choose an action to see its details below.' })}
    ${panel('e-detail', `Details: ${eventName(state.event)}`, { rows: labels, keyLabel: 'Detail', keyFormat: state.event === 'timetable' || state.event.endsWith('save_location') ? placeName : (key) => key || '(none)', columns: [...eventColumns(visits).slice(0, 2), avgColumn], shareValue: (row) => row.pageviews, limit: 15 })}
    ${panel('e-search', 'What people search for', { rows: rowsOf('event:search'), keyLabel: 'Search', columns: [...eventColumns(visits).slice(0, 2), { label: 'Results', value: (row) => (row.pageviews ? row.value / row.pageviews : NaN), format: (value) => (Number.isFinite(value) ? value.toFixed(0) : '-') }], shareValue: (row) => row.pageviews })}
    ${panel('e-nores', 'Searches with no results', { rows: rowsOf('event:search_no_results'), keyLabel: 'Search', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews, empty: 'Every search found a timetable.' }, { note: 'Places people look for that have no timetable yet, or spellings the search does not know.' })}
    ${panel('e-share', 'Sharing and exports', { rows: [...rowsOf('event:share').map((row) => ({ ...row, key: `Share: ${row.key}` })), ...rowsOf('event:export_image').map((row) => ({ ...row, key: `Image: ${row.key}` })), ...rowsOf('event:export_csv').map((row) => ({ ...row, key: `CSV: ${row.key}` }))], keyLabel: 'Action', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews })}
    ${panel('e-remind', 'Reminders and installs', { rows: [...rowsOf('event:reminders').map((row) => ({ ...row, key: `Reminders: ${row.key}` })), ...rowsOf('event:install').map((row) => ({ ...row, key: `Install: ${row.key}` })), ...rowsOf('event:app_installed').map((row) => ({ ...row, key: 'App installed' }))], keyLabel: 'Action', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews })}
  </div>`;
}

function renderAudience() {
  return `<div class="grid">
    ${panel('u-type', 'New and returning', { rows: rowsOf('visitor_type'), keyLabel: 'Visitor', columns: visitColumns })}
    ${panel('u-app', 'Installed app or browser', { rows: rowsOf('app'), keyLabel: 'Opened in', columns: visitColumns })}
    ${panel('u-country', 'Countries', { rows: rowsOf('country'), keyLabel: 'Country', keyFormat: countryName, columns: visitColumns })}
    ${panel('u-region', 'States and regions', { rows: rowsOf('region'), keyLabel: 'Region', keyFormat: (key) => key || '(unknown)', columns: visitColumns })}
    ${panel('u-city', 'Towns and cities', { rows: rowsOf('city'), keyLabel: 'Place', keyFormat: (key) => key || '(unknown)', columns: visitColumns }, { note: 'From the visitor’s network, so it can be a nearby town.' })}
    ${panel('u-network', 'Mobile and internet providers', { rows: rowsOf('network'), keyLabel: 'Network', keyFormat: (key) => key || '(unknown)', columns: visitColumns })}
    ${panel('u-lang', 'Browser languages', { rows: rowsOf('lang'), keyLabel: 'Language', keyFormat: (key) => (key ? `${languageNames?.of(key) ?? key} (${key})` : '(unknown)'), columns: visitColumns })}
    ${panel('u-depth', 'Pages per visit', { rows: order(rowsOf('depth'), ['1 page', '2 pages', '3-4 pages', '5-9 pages', '10+ pages']), keyLabel: 'Pages', columns: visitColumns.slice(0, 2), limit: 10 })}
    ${panel('u-duration', 'Engaged time per visit', { rows: order(rowsOf('duration'), ['0-10 s', '10-30 s', '30-60 s', '1-3 min', '3-10 min', '10+ min']), keyLabel: 'Time', columns: visitColumns.slice(0, 2), limit: 10 })}
  </div>`;
}
const order = (rows, keys) => keys.map((key) => rows.find((row) => row.key === key)).filter(Boolean);

const VITALS = {
  LCP: { name: 'Largest content shown (LCP)', good: 2500, poor: 4000, format: (v) => `${(v / 1000).toFixed(2)} s` },
  INP: { name: 'Response to taps (INP)', good: 200, poor: 500, format: (v) => `${Math.round(v)} ms` },
  CLS: { name: 'Layout movement (CLS)', good: 0.1, poor: 0.25, format: (v) => v.toFixed(3) },
  FCP: { name: 'First content shown (FCP)', good: 1800, poor: 3000, format: (v) => `${(v / 1000).toFixed(2)} s` },
  TTFB: { name: 'Server response (TTFB)', good: 800, poor: 1800, format: (v) => `${Math.round(v)} ms` },
};
function renderTech(s) {
  const visits = s.totals.current.sessions;
  const vitals = Object.entries(VITALS).map(([key, spec]) => {
    const vital = s.vitals?.[key];
    if (!vital?.samples) return `<div class="card kpi"><div class="label">${esc(spec.name)}</div><div class="value">-</div><div class="hint">No measurements yet</div></div>`;
    const rating = vital.p75 <= spec.good ? ['good', '✓ Good'] : vital.p75 <= spec.poor ? ['ni', '! Needs improvement'] : ['poor', '✕ Poor'];
    return `<div class="card kpi"><div class="label">${esc(spec.name)}</div><div class="value">${esc(spec.format(vital.p75))}</div><div class="hint"><span class="rating-${rating[0]}"><b>${esc(rating[1])}</b></span> · 75% of ${esc(fmt.n(vital.samples))} page loads were this fast or faster</div></div>`;
  }).join('');
  return `<h2 class="sr-only">Page speed</h2><div class="kpis">${vitals}</div>
  <div class="grid">
    ${panel('t-device', 'Device type', { rows: rowsOf('device'), keyLabel: 'Device', keyFormat: (key) => ({ mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' }[key] ?? key), columns: visitColumns })}
    ${panel('t-os', 'Operating system', { rows: rowsOf('os'), keyLabel: 'System', columns: visitColumns })}
    ${panel('t-browser', 'Browser', { rows: rowsOf('browser'), keyLabel: 'Browser', columns: visitColumns }, { note: 'In-app browsers (WhatsApp, Facebook, Instagram) are listed by app.' })}
    ${panel('t-screen', 'Screen size', { rows: rowsOf('screen'), keyLabel: 'Screen', columns: visitColumns.slice(0, 2) })}
    ${panel('t-errors', 'Script errors', { rows: rowsOf('event:js_error'), keyLabel: 'Error', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews, empty: 'No script errors recorded.' }, { wide: true })}
    ${panel('t-load', 'Timetables that failed to load', { rows: rowsOf('event:timetable_error'), keyLabel: 'Timetable and reason', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews, empty: 'Every timetable loaded.' }, { wide: true })}
  </div>`;
}

async function renderRetention() {
  const data = state.retention ?? (state.retention = await api('retention', { weeks: 8, site: state.site }));
  const weeks = data.weeks;
  const head = `<tr><th scope="col">First visit in week of</th><th scope="col">New visitors</th>${Array.from({ length: weeks }, (_, index) => `<th scope="col">${index === 0 ? 'Week 0' : `Week ${index}`}</th>`).join('')}</tr>`;
  const body = data.cohorts.map((cohort) => `<tr><th scope="row">${esc(dateLabel(cohort.week, { day: 'numeric', month: 'short', year: 'numeric' }))}</th><td>${esc(fmt.n(cohort.size))}</td>${Array.from({ length: weeks }, (_, index) => {
    if (index >= cohort.returned.length) return '<td></td>';
    const share = cohort.size ? cohort.returned[index] / cohort.size : 0;
    const alpha = Math.round(10 + share * 75);
    return `<td title="${esc(`${fmt.n(cohort.returned[index])} of ${fmt.n(cohort.size)}`)}" style="background:color-mix(in srgb, var(--s1) ${alpha}%, var(--surface));color:${share > 0.45 ? '#fff' : 'var(--text)'}">${cohort.size ? esc(fmt.pct(share)) : ''}</td>`;
  }).join('')}</tr>`).join('');
  return `<section class="card"><div class="panel-head"><h2>Do new visitors come back?</h2><p>Visitors are grouped by the week (Monday to Sunday, India time) of their first visit. Each later column shows the share who visited again in that week. Week 0 is the first week itself, so it is always 100%.</p></div>
    <div class="table-scroll"><table class="heat">${head}${body}</table></div></section>`;
}

const apiRowsOf = (dim) => state.apiStats?.breakdowns?.[dim] ?? [];
const callColumns = [
  { label: 'Calls', value: (row) => row.sessions, format: fmt.n },
  { label: 'Share', value: (row, { total }) => (total ? row.sessions / total : NaN), format: fmt.pct },
  { label: 'Failed', value: (row) => (row.sessions ? row.bounces / row.sessions : NaN), format: fmt.pct, title: 'Calls answered with an error (status 400 or above)' },
];
const API_ERRORS = {
  'missing-latitude': 'No latitude given', 'missing-longitude': 'No longitude given', 'invalid-latitude': 'Latitude not valid',
  'invalid-longitude': 'Longitude not valid', 'unknown-parameter': 'Unknown parameter', 'method-not-allowed': 'Not a GET request',
  'latitude-out-of-range': 'Latitude out of range', 'longitude-out-of-range': 'Longitude out of range',
  'invalid-date': 'Date not valid', 'date-out-of-range': 'Date out of range', 'invalid-mode': 'Mode not valid',
  'invalid-method': 'Method not valid', 'calculation-failed': 'Server error while calculating',
};
const STATUS_NAMES = { 200: '200 OK', 400: '400 Bad request', 405: '405 Method not allowed', 500: '500 Server error' };

async function renderApi() {
  const [s, recent] = await Promise.all([loadApiStats(), api('api-calls')]);
  const sum = (series, pick) => series.reduce((total, day) => total + pick(day), 0);
  const countedDays = (series) => Math.max(1, series.filter((day) => day.day <= istToday()).length);
  const totals = (series) => {
    const calls = sum(series, (day) => day.apiCalls);
    return { calls, errors: calls ? sum(series, (day) => day.apiErrors) / calls : NaN, callers: sum(series, (day) => day.apiCallers) / countedDays(series), perDay: calls / countedDays(series) };
  };
  const c = totals(s.series); const p = totals(s.previousSeries);
  const singleDay = s.series.length === 1;
  const labels = s.series.map((day) => day.day);
  const trend = singleDay
    ? chart('api-trend', { kind: 'bars', label: 'Calls by hour', labels: hours(), values: (() => { const map = new Map(apiRowsOf('api_hour').map((row) => [row.key, row.sessions])); return hours().map((hour) => map.get(hour) ?? 0); })(), xLabel: hourLabel, tip: (label) => `${hourLabel(label)} to ${hourLabel(String((Number(label) + 1) % 24).padStart(2, '0'))}`, every: 3 })
    : chart('api-trend', {
      label: 'Calls by day', labels,
      series: [
        { name: 'This period', color: 'var(--s1)', values: s.series.map((day) => day.apiCalls) },
        { name: 'Previous period', color: 'var(--prev)', dashed: true, values: s.previousSeries.map((day) => day.apiCalls), tipName: (index) => `Previous (${dateLabel(s.previousSeries[index]?.day ?? '')})` },
      ],
    });
  const last = recent.calls[0]?.ts;
  const place = (call) => [call.city, call.region].filter(Boolean).join(', ') || countryName(call.country);
  return `<p class="notice">Calls to the calculated-times endpoint on api.azantimes.in, counted when it answers. The JSON files under /v1 and /v2 are served straight from Cloudflare’s cache and are not counted here; see Cloudflare’s own analytics for those. A caller is one IP address and program on one day: the same app calling all day counts once that day. The places asked about are not stored. To block an address that misuses the API, add it in Cloudflare under Security, WAF, Tools, IP Access Rules (choose Block).</p>
  <div class="kpis">
    ${kpi({ label: 'Calls', value: c.calls, previous: p.calls, info: 'Every answered request, including failed ones' })}
    ${kpi({ label: 'Calls per day', value: c.perDay, previous: p.perDay, format: fmt.dec })}
    ${kpi({ label: 'Callers per day', value: c.callers, previous: p.callers, format: fmt.dec, info: 'Average number of different callers (address and program) per day' })}
    ${kpi({ label: 'Failed calls', value: c.errors, previous: p.errors, format: fmt.pct, lowerIsBetter: true, info: 'Answered with an error, usually a missing or wrong parameter' })}
  </div>
  <section class="card"><div class="panel-head"><h2>${esc(singleDay ? 'Calls by hour (India time)' : 'Calls by day')}</h2></div>
    ${trend}${singleDay ? '' : legend([{ name: 'This period', color: 'var(--s1)' }, { name: 'Previous period', color: 'var(--prev)', dashed: true }])}</section>
  ${singleDay ? '' : `<section class="card"><div class="panel-head"><h2>Calls by hour of the day (India time)</h2></div>
    ${chart('api-hours', { kind: 'bars', label: 'Calls by hour', labels: hours(), values: (() => { const map = new Map(apiRowsOf('api_hour').map((row) => [row.key, row.sessions])); return hours().map((hour) => map.get(hour) ?? 0); })(), xLabel: hourLabel, tip: (label) => `Calls ${hourLabel(label)} to ${hourLabel(String((Number(label) + 1) % 24).padStart(2, '0'))}`, every: 3 })}</section>`}
  <div class="grid">
    ${panel('api-client', 'Programs and apps calling', { rows: apiRowsOf('api_client'), keyLabel: 'Program', columns: callColumns })}
    ${panel('api-origin', 'Websites calling from a browser', { rows: apiRowsOf('api_origin'), keyLabel: 'Website', keyFormat: (key) => key || '(not from a website)', columns: callColumns })}
    ${panel('api-status', 'Answers', { rows: apiRowsOf('api_status'), keyLabel: 'Status', keyFormat: (key) => STATUS_NAMES[key] ?? key, columns: callColumns.slice(0, 2) })}
    ${panel('api-error', 'Why calls failed', { rows: apiRowsOf('api_error').filter((row) => row.key), keyLabel: 'Reason', keyFormat: (key) => API_ERRORS[key] ? `${API_ERRORS[key]} (${key})` : key, columns: callColumns.slice(0, 2), empty: 'No failed calls in this period.' })}
    ${panel('api-timetable', 'Nearest timetable to the places asked', { rows: apiRowsOf('api_timetable').filter((row) => row.key), keyLabel: 'Timetable', keyFormat: placeName, columns: callColumns.slice(0, 2) })}
    ${panel('api-mode', 'Mode asked for', { rows: apiRowsOf('api_mode').filter((row) => row.key), keyLabel: 'Mode', columns: callColumns.slice(0, 2) })}
    ${panel('api-method', 'Method asked for', { rows: apiRowsOf('api_method').filter((row) => row.key), keyLabel: 'Method', columns: callColumns.slice(0, 2) })}
    ${panel('api-date', 'Date asked for', { rows: apiRowsOf('api_date'), keyLabel: 'Date', columns: callColumns.slice(0, 2) })}
    ${panel('api-city', 'Where callers are', { rows: apiRowsOf('api_city'), keyLabel: 'Place', keyFormat: (key) => key || '(unknown)', columns: callColumns.slice(0, 2) })}
    ${panel('api-country', 'Countries', { rows: apiRowsOf('api_country'), keyLabel: 'Country', keyFormat: countryName, columns: callColumns.slice(0, 2) })}
    ${panel('api-ip', 'IP addresses', { rows: apiRowsOf('api_ip').filter((row) => row.key), keyLabel: 'IP address', columns: callColumns, empty: 'No IP addresses recorded in this period.' })}
    ${panel('api-network', 'Networks and hosting', { rows: apiRowsOf('api_network'), keyLabel: 'Network', keyFormat: (key) => key || '(unknown)', columns: callColumns.slice(0, 2) })}
  </div>
  <section class="card"><div class="panel-head"><h2>Latest calls</h2><p>The last 7 days, newest first.${last ? ` Last call ${esc(ago(last))}.` : ''}</p></div>
    ${recent.calls.length ? `<div class="table-scroll"><table><tr><th>Time</th><th>Answer</th><th style="text-align:left">Program</th><th style="text-align:left">Asked for</th><th style="text-align:left">Nearest timetable</th><th style="text-align:left">Place</th><th style="text-align:left">Network</th><th style="text-align:left">IP address</th></tr>${recent.calls.map((call) => `<tr><td>${esc(`${dateLabel(new Date(call.ts + IST_MS).toISOString().slice(0, 10))} ${timeLabel(call.ts)}`)}</td><td>${esc(call.status)}${call.error ? ` <span class="badge">${esc(call.error)}</span>` : ''}</td><td style="text-align:left">${esc(call.client)}${call.origin ? ` · ${esc(call.origin)}` : ''}</td><td style="text-align:left">${esc([call.mode || '', call.method || '', call.has_date ? 'chosen date' : 'today'].filter(Boolean).join(' · '))}</td><td style="text-align:left">${esc(call.timetable ? placeName(call.timetable) : '')}</td><td style="text-align:left">${esc(place(call))}</td><td style="text-align:left">${esc(call.network ?? '')}</td><td style="text-align:left" class="mono">${esc(call.ip ?? '')}</td></tr>`).join('')}</table></div>` : '<p class="empty">No calls in the last 7 days.</p>'}</section>`;
}

async function renderLive() {
  const data = state.live = await api('live', { site: state.site });
  const minutes = data.perMinute;
  return `<div class="grid">
    <section class="card"><div class="panel-head"><h2><span class="pulse" aria-hidden="true"></span>On the site now</h2><p>Different visitors with a page view or action in the last 5 minutes. Updates every 30 seconds.</p></div>
      <div class="live-number">${esc(fmt.n(data.active))}</div></section>
    <section class="card"><div class="panel-head"><h2>Page views in the last 30 minutes</h2></div>
      ${chart('live', { kind: 'bars', label: 'Page views per minute', labels: minutes.map((m) => m.minute), values: minutes.map((m) => m.pageviews), xLabel: (minute) => `-${30 - minute}m`, tip: (minute) => timeLabel(data.now - (30 - minute) * 60000), height: 160, every: 5 })}</section>
  </div>
  <div class="grid">
    ${panel('l-pages', 'Pages being viewed', { rows: data.pages.map((row) => ({ ...row, sessions: row.visitors })), keyLabel: 'Page', columns: [{ label: 'Visitors', value: (row) => row.visitors, format: fmt.n }], empty: 'Nobody in the last 5 minutes.' })}
    <section class="card"><div class="panel-head"><h2>Latest actions</h2><p>The last three hours.</p></div>${data.events.length ? `<div class="table-scroll"><table><tr><th>Time</th><th style="text-align:left">Action</th><th style="text-align:left">Detail</th></tr>${data.events.slice(0, 25).map((event) => `<tr class="clickable" data-session="${esc(event.session_id)}" tabindex="0"><td style="text-align:left">${esc(timeLabel(event.ts))}</td><td style="text-align:left">${esc(eventName(event.name))}</td><td style="text-align:left">${esc(event.name === 'timetable' ? placeName(event.label) : event.label ?? '')}</td></tr>`).join('')}</table></div>` : '<p class="empty">No actions in the last three hours.</p>'}</section>
  </div>
  <section class="card"><div class="panel-head"><h2>Latest visits</h2><p>The last 24 hours, newest first. Choose a visit to see every page and action in it.</p></div>
    ${data.sessions.length ? `<div class="table-scroll"><table><tr><th>Started</th><th style="text-align:left">First page</th><th>Pages</th><th>Engaged</th><th style="text-align:left">Came from</th><th style="text-align:left">Place</th><th style="text-align:left">Device</th><th style="text-align:left">IP address</th></tr>${data.sessions.map((visit) => `<tr class="clickable" data-session="${esc(visit.id)}" tabindex="0"><td>${esc(timeLabel(visit.start_ts))}</td><td style="text-align:left">${esc(visit.entry_path)}${visit.new_visitor ? ' <span class="badge">new</span>' : ''}${visit.app ? ' <span class="badge">app</span>' : ''}</td><td>${esc(fmt.n(visit.pageviews))}</td><td>${esc(fmt.dur(visit.engaged_ms))}</td><td style="text-align:left">${esc(visit.channel)}${visit.referrer_host ? ` · ${esc(visit.referrer_host)}` : ''}</td><td style="text-align:left">${esc([visit.city, visit.region].filter(Boolean).join(', ') || countryName(visit.country))}</td><td style="text-align:left">${esc(`${visit.device} · ${visit.os} · ${visit.browser}`)}</td><td style="text-align:left" class="mono">${esc(visit.ip ?? '')}</td></tr>`).join('')}</table></div>` : '<p class="empty">No visits in the last 24 hours.</p>'}</section>`;
}

async function openSession(id) {
  const dialog = $('session-dialog');
  $('session-body').innerHTML = '<p class="muted">Loading…</p>';
  if (!dialog.open) dialog.showModal();
  try {
    const { session, pageviews, events } = await api('session', { id });
    const items = [
      ...pageviews.map((view) => ({ ts: view.ts, html: `<b>${esc(view.resumed ? 'Came back to' : 'Viewed')}</b> ${esc(view.path)} <span class="muted">${esc(view.title ?? '')} · ${esc(fmt.dur(view.engaged_ms))} engaged · scrolled ${esc(view.scroll)}%</span>` })),
      ...events.filter((event) => event.name !== 'vital').map((event) => ({ ts: event.ts, html: `${esc(eventName(event.name))}${event.label ? `: <span class="muted">${esc(event.name === 'timetable' ? placeName(event.label) : event.label)}</span>` : ''}` })),
    ].sort((a, b) => a.ts - b.ts);
    const fact = (label, value) => (value ? `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>` : '');
    $('session-title').textContent = `Visit on ${dateLabel(new Date(session.start_ts + IST_MS).toISOString().slice(0, 10), { day: 'numeric', month: 'long' })} at ${timeLabel(session.start_ts)}`;
    $('session-body').innerHTML = `<dl class="facts">${fact('Visitor', session.new_visitor ? 'First visit' : 'Returning')}${fact('Came from', [session.channel, session.referrer_host].filter(Boolean).join(' · '))}${fact('Campaign', [session.utm_source, session.utm_medium, session.utm_campaign].filter(Boolean).join(' / '))}${fact('Place', [session.city, session.region, countryName(session.country)].filter(Boolean).join(', '))}${fact('Network', session.network)}${fact('IP address', session.ip)}${fact('Device', `${session.device} · ${session.os} · ${session.browser}`)}${fact('Screen', session.screen)}${fact('Language', session.lang)}${fact('Opened in', session.app ? 'Installed app' : 'Browser')}${fact('Engaged time', fmt.dur(session.engaged_ms))}</dl>
      <ol class="timeline">${items.map((item) => `<li><time>${esc(timeLabel(item.ts, true))}</time><span>${item.html}</span></li>`).join('')}</ol>`;
  } catch (error) {
    $('session-body').innerHTML = `<p class="error-text">${esc(error.message)}</p>`;
  }
}

async function renderData() {
  const health = await api('health');
  const { from, to } = period();
  const spanDays = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  return `<div class="grid">
    <section class="card"><div class="panel-head"><h2>Recording</h2></div>
      <dl class="facts">
        <div><dt>Status</dt><dd>${health.recording ? '✓ Recording visits' : '! Paused (INSIGHTS_OFF is 1)'}</dd></div>
        <div><dt>Last visit recorded</dt><dd>${esc(health.lastHit ? `${ago(health.lastHit)} (${timeLabel(health.lastHit)})` : 'None yet')}</dd></div>
        <div><dt>Data since</dt><dd>${esc(health.firstDay ? dateLabel(health.firstDay, { day: 'numeric', month: 'long', year: 'numeric' }) : 'None yet')}</dd></div>
        <div><dt>Storage version</dt><dd>${esc(health.schemaVersion)}</dd></div>
      </dl></section>
    <section class="card"><div class="panel-head"><h2>Download raw data</h2><p>Every visit, page view, action or API call in the chosen period as a spreadsheet (CSV), up to 93 days at a time and 100,000 rows. Keep copies, or analyse them in Excel or Google Sheets.</p></div>
      <div class="actions-row">${['sessions', 'pageviews', 'events', 'api_calls'].map((table) => `<button class="button secondary" data-export="${table}" ${spanDays > 93 ? 'disabled' : ''}>${{ sessions: 'Visits', pageviews: 'Page views', events: 'Actions', api_calls: 'API calls' }[table]}</button>`).join('')}</div>
      ${spanDays > 93 ? '<p class="muted">Choose a period of 93 days or less.</p>' : ''}</section>
    <section class="card"><div class="panel-head"><h2>Leave out your own visits</h2><p>Open each link once on every phone and computer you use. That device is then not counted. This page has already done it for api.azantimes.in on this device.</p></div>
      <div class="actions-row"><a class="button secondary" href="https://azantimes.in/?beat=off" target="_blank" rel="noopener">azantimes.in on this device</a><a class="button secondary" href="https://api.azantimes.in/?beat=off" target="_blank" rel="noopener">api.azantimes.in on this device</a></div>
      <p class="muted">To be counted again, use the same address with ?beat=on.</p></section>
    <section class="card"><div class="panel-head"><h2>Rebuild daily summaries</h2><p>Reports read one summary per finished day, made an hour after midnight. If a summary ever looks wrong, rebuild the chosen period from the raw data. Nothing is deleted.</p></div>
      <div class="actions-row"><button class="button secondary" id="rebuild">Rebuild ${esc(from)} to ${esc(to)}</button></div></section>
    <section class="card" style="grid-column:1/-1"><div class="panel-head"><h2>How the numbers are counted</h2></div>
      <dl class="facts" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px 24px">
        <div><dt>Visitor</dt><dd>One browser on one device, known by a random number stored in it. Clearing the browser’s data, or using another browser, counts as a new visitor. No name or email address is kept. The IP address of each visit is kept with it, to understand use and to find and block misuse.</dd></div>
        <div><dt>Visit (session)</dt><dd>Starts with the first page view and ends after 30 minutes without activity. Coming back to a tab or the installed app after that starts a new visit.</dd></div>
        <div><dt>Page view</dt><dd>Opening a page, or changing timetable inside the app (its address changes). Changing the date or the monthly view is an action, not a page view.</dd></div>
        <div><dt>Bounce rate</dt><dd>Share of visits with one page view, no action and under 10 seconds of engaged time. It is the opposite of an engaged visit.</dd></div>
        <div><dt>Engaged time</dt><dd>Time the page was on screen. It stops 5 minutes after the last tap, scroll or key, so a timetable left open on a screen does not count for hours.</dd></div>
        <div><dt>DAU, WAU, MAU</dt><dd>Different visitors on a day, in the 7 days and in the 30 days up to that day. Stickiness is DAU divided by MAU.</dd></div>
        <div><dt>Days and hours</dt><dd>India time (IST). The current day is counted live; earlier days come from their daily summary.</dd></div>
        <div><dt>Not counted</dt><dd>Search engine robots and other automated tools, previews of the site on pages.dev, and devices left out above. Browsers that block scripts are not counted either.</dd></div>
      </dl></section>
    <section class="card"><div class="panel-head"><h2>Sign out</h2><p>Removes the token from this device.</p></div><button class="button secondary" id="sign-out">Sign out</button></section>
  </div>`;
}

// ---------------------------------------------------------------------------------------
// Page flow.

async function render() {
  clearInterval(liveTimer); liveTimer = 0;
  charts.clear(); tables.clear(); tooltip.hide();
  document.querySelectorAll('#tabs button').forEach((button) => (button.dataset.tab === state.tab ? button.setAttribute('aria-current', 'page') : button.removeAttribute('aria-current')));
  $('site-select').disabled = state.tab === 'api'; // API calls are counted apart from the sites.
  const view = $('view');
  try {
    if (state.tab === 'live') {
      view.innerHTML = await renderLive();
      status(`Live · updated ${timeLabel(Date.now(), true)}`);
      liveTimer = setInterval(() => { if (!document.hidden && state.tab === 'live') void render(); }, 30000);
    } else if (state.tab === 'retention') {
      view.innerHTML = await renderRetention();
    } else if (state.tab === 'data') {
      view.innerHTML = await renderData();
    } else if (state.tab === 'api') {
      view.innerHTML = await renderApi();
      const { from, to } = period();
      status(`API calls · ${from === to ? dateLabel(from, { day: 'numeric', month: 'short', year: 'numeric' }) : `${dateLabel(from)} to ${dateLabel(to, { day: 'numeric', month: 'short', year: 'numeric' })}`} (India time)`);
    } else {
      const stats = await loadStats();
      view.innerHTML = { overview: renderOverview, acquisition: renderAcquisition, pages: renderPages, actions: renderActions, audience: renderAudience, tech: renderTech }[state.tab]?.(stats) ?? renderOverview(stats);
      showFreshness(stats.lastHit, stats);
    }
    drawCharts();
  } catch (error) {
    if (error.message === 'Not signed in') return;
    view.innerHTML = `<p class="notice warn">${esc(error.message)}</p>`;
    status('');
  }
}

function signOut(message = '') {
  localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY);
  state.token = ''; state.stats = null; state.apiStats = null;
  $('shell').hidden = true; $('sign-in').hidden = false;
  $('sign-in-error').textContent = message;
}

function start() {
  $('sign-in').hidden = true; $('shell').hidden = false;
  // The owner's own visits to the developer site are not counted on this device.
  try { localStorage.setItem('azan-beat-off', 'true'); } catch { /* Not stored. */ }
  $('site-select').value = state.site;
  $('range-select').value = state.range;
  $('custom-range').hidden = state.range !== 'custom';
  void loadPlaces().then(() => { if (state.stats || state.apiStats) void render(); });
  void render();
}

$('sign-in-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  state.token = $('token-input').value.trim();
  try {
    await api('health');
    ($('remember-token').checked ? localStorage : sessionStorage).setItem(TOKEN_KEY, state.token);
    $('token-input').value = '';
    start();
  } catch (error) {
    if (error.message !== 'Not signed in') $('sign-in-error').textContent = error.message;
  }
});
$('tabs').addEventListener('click', (event) => {
  const button = event.target.closest('[data-tab]');
  if (!button) return;
  state.tab = button.dataset.tab; history.replaceState(null, '', `#${state.tab}`);
  void render();
});
$('site-select').addEventListener('change', (event) => { state.site = event.target.value; localStorage.setItem('azan-insights-site', state.site); state.retention = null; void render(); });
$('range-select').addEventListener('change', (event) => {
  state.range = event.target.value; localStorage.setItem('azan-insights-range', state.range);
  $('custom-range').hidden = state.range !== 'custom';
  if (state.range === 'custom' && !$('from-date').value) { $('from-date').value = addDays(istToday(), -27); $('to-date').value = istToday(); }
  void render();
});
for (const id of ['from-date', 'to-date']) $(id).addEventListener('change', () => void render());
$('refresh').addEventListener('click', async () => { state.stats = null; state.apiStats = null; state.retention = null; void render(); });
$('view').addEventListener('click', async (event) => {
  const target = event.target;
  const metric = target.closest('[data-metric]');
  if (metric) { state.metric = metric.dataset.metric; void render(); return; }
  const expand = target.closest('[data-expand]');
  if (expand) {
    const id = expand.dataset.expand;
    state.expanded.has(id) ? state.expanded.delete(id) : state.expanded.add(id);
    $(`t-${id}`).innerHTML = renderTable(id); return;
  }
  const csv = target.closest('[data-csv]');
  if (csv) { tableCSV(csv.dataset.csv); return; }
  const row = target.closest('[data-row="e-all"]');
  if (row) { state.event = row.dataset.key; void render(); return; }
  const visit = target.closest('[data-session]');
  if (visit) { void openSession(visit.dataset.session); return; }
  const exportButton = target.closest('[data-export]');
  if (exportButton) {
    const { from, to } = period();
    exportButton.disabled = true;
    try {
      const response = await fetch(`/beat/export?${new URLSearchParams({ table: exportButton.dataset.export, from, to })}`, { headers: { Authorization: `Bearer ${state.token}` } });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || `The server answered ${response.status}`);
      download(await response.text(), `azantimes-${exportButton.dataset.export}-${from}-to-${to}.csv`, 'text/csv');
    } catch (error) { status(error.message); } finally { exportButton.disabled = false; }
    return;
  }
  if (target.id === 'rebuild') {
    const { from, to } = period();
    target.disabled = true; target.textContent = 'Rebuilding…';
    try { await api('rebuild', { from, to }, { method: 'POST' }); state.stats = null; state.apiStats = null; status('Summaries cleared. They are rebuilt as you open the reports.'); target.textContent = 'Done'; } catch (error) { status(error.message); target.disabled = false; }
    return;
  }
  if (target.id === 'sign-out') signOut();
});
$('view').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const row = event.target.closest('tr.clickable');
  if (row) { event.preventDefault(); row.click(); }
});
$('view').addEventListener('input', (event) => {
  const id = event.target.dataset?.filter;
  if (!id) return;
  state.filters[id] = event.target.value;
  $(`t-${id}`).innerHTML = renderTable(id);
});
document.querySelector('[data-close]').addEventListener('click', () => $('session-dialog').close());
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawCharts, 150); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.tab === 'live' && state.token) void render(); });

if (state.token) start(); else { $('sign-in').hidden = false; }
