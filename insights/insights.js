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
  const days = Math.round(minutes / 1440);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
};
let regionNames; let languageNames;
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); languageNames = new Intl.DisplayNames(['en'], { type: 'language' }); } catch { /* Codes are shown as they are. */ }

const EVENTS = {
  timetable: 'Timetable shown', timetable_error: 'Timetable failed to load', search: 'Location search', search_no_results: 'Search with no results',
  location_dialog: 'Opened location chooser', detect_location: 'Detected location', save_location: 'Saved a location', unsave_location: 'Removed a saved location',
  share: 'Share', export_open: 'Opened export', export_csv: 'Saved a spreadsheet (CSV)', export_image: 'Saved an image', reminders: 'Prayer reminders setting',
  test_notification: 'Test notification', prayer_alert: 'Prayer reminder shown', prayer_alert_view: 'Opened timetable from reminder',
  install: 'Install app', app_installed: 'App installed', report_open: 'Opened Report a problem', report_email: 'Report: email opened', report_copy: 'Report: details copied',
  view: 'Changed view (month or year)', date_change: 'Changed the date', theme: 'Changed the theme', text_size: 'Changed the text size', time_format: 'Changed the time format',
  settings_open: 'Opened preferences', about_times: 'Opened About these times', credits: 'Opened credits', outbound: 'External link', email_link: 'Email link',
  not_found: 'Page not found', js_error: 'Script error', offline: 'Offline',
};
const eventName = (key) => EVENTS[key] ?? key;

const state = {
  token: localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '',
  site: localStorage.getItem('azan-insights-site') || 'azantimes.in',
  range: localStorage.getItem('azan-insights-range') || '28',
  tab: 'overview', visitorId: '',
  visitors: { q: '', stage: 'all', sort: 'recent', offset: 0, rows: [], total: 0, key: '' }, journey: null, journeyKey: '',
  profile: null, timeline: 'all', showSpeed: false,
  stats: null, statsKey: '', apiStats: null, apiStatsKey: '', live: null, retention: null, health: null,
  metric: 'dau', event: 'timetable', expanded: new Set(), filters: {}, places: new Map(),
};
const charts = new Map();
const tables = new Map();
let liveTimer = 0;

/** The address after # chooses the report: #pages, #visitors, or #visitor/<number>. */
function readRoute() {
  const hash = decodeURIComponent(location.hash.slice(1));
  if (hash.startsWith('visitor/')) { state.tab = 'visitors'; state.visitorId = hash.slice(8, 48); return; }
  state.tab = hash || 'overview'; state.visitorId = '';
}
readRoute();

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
    status(`Preparing daily summaries: ${data.pending} days remaining…`);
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
  if (!rows.length) return `<p class="empty">${esc(filter ? 'Nothing matches this filter.' : config.empty ?? 'No data for the selected period.')}</p>`;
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
    ${kpi({ label: 'Visitors', value: c.visitors, previous: p.visitors, info: 'Unique devices in the selected period' })}
    ${kpi({ label: 'New visitors', value: c.newVisitors, previous: p.newVisitors, info: 'Devices seen for the first time' })}
    ${kpi({ label: 'Visits', value: c.sessions, previous: p.sessions, info: 'A visit (session) ends after 30 minutes of inactivity' })}
    ${kpi({ label: 'Page views', value: c.pageviews, previous: p.pageviews, info: 'Includes timetable changes within the app' })}
    ${kpi({ label: 'Pages per visit', value: c.pagesPerVisit, previous: p.pagesPerVisit, format: fmt.dec })}
    ${kpi({ label: 'Bounce rate', value: c.bounceRate, previous: p.bounceRate, format: fmt.pct, lowerIsBetter: true, info: 'Visits with one page, no action and under 10 seconds of engaged time' })}
    ${kpi({ label: 'Engaged time per visit', value: c.engaged, previous: p.engaged, format: fmt.dur, info: 'Time the page was visible and in use; stops after 5 idle minutes' })}
    ${kpi({ label: 'Daily active users', value: c.dau, previous: p.dau, info: 'DAU: average unique visitors per day' })}
    ${kpi({ label: 'Weekly active users', value: c.wau, previous: p.wau, info: 'WAU: unique visitors in the 7 days ending on the last day of the period' })}
    ${kpi({ label: 'Monthly active users', value: c.mau, previous: p.mau, info: 'MAU: unique visitors in the 30 days ending on the last day of the period' })}
    ${kpi({ label: 'Stickiness (DAU ÷ MAU)', value: c.stickiness, previous: p.stickiness, format: fmt.pct, info: 'Share of monthly users active on an average day' })}
    ${kpi({ label: 'Visits from the installed app', value: c.sessions ? appVisits / c.sessions : NaN, format: fmt.pct, info: 'Visits started from the installed app' })}
  </div>
  <section class="card"><div class="panel-head"><h2>${esc(singleDay ? 'Page views by hour (India time)' : metric.name)}</h2>
    ${singleDay ? '' : `<div class="segmented" role="group" aria-label="Measure">${Object.entries(metrics).map(([key, m]) => `<button data-metric="${key}" aria-pressed="${key === state.metric}">${esc(m.name)}</button>`).join('')}</div>`}</div>
    ${trend}${singleDay ? '' : legend([{ name: 'This period', color: 'var(--s1)' }, { name: 'Previous period', color: 'var(--prev)', dashed: true }])}</section>
  ${singleDay ? '' : `<section class="card"><div class="panel-head"><h2>Active users</h2><p>Unique visitors on each day (DAU), in the 7 days ending that day (WAU) and in the 30 days ending that day (MAU).</p></div>
    ${chart('users', { label: 'Daily, weekly and monthly active users', labels, series: usersSeries, direct: true })}${legend(usersSeries)}</section>`}
  <section class="card"><div class="panel-head"><h2>Visits by hour of the day (India time)</h2><p>Visits by start time.</p></div>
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
  return `<p class="notice">Channels: <b>Search</b> (Google and others), <b>Social</b> (WhatsApp, Facebook, Telegram, Instagram and links tagged utm_source=whatsapp and similar), <b>AI assistants</b> (ChatGPT, Gemini, Perplexity, Claude), <b>Referral</b> (other websites), <b>Installed app</b> (opened from the home screen), <b>Own sites</b> (between azantimes.in and api.azantimes.in) and <b>Direct</b> (typed, bookmarked, or source not shared; WhatsApp often does not share it). To track a campaign, add tags to shared links, for example ?utm_source=whatsapp&amp;utm_campaign=daily.</p>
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
    ${panel('p-404', 'Missing pages (404)', { rows: rowsOf('event:not_found'), keyLabel: 'Address', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews, empty: 'No visits to missing pages.' })}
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
    ${panel('e-all', 'Actions', { rows: events, keyLabel: 'Action', keyFormat: eventName, columns: eventColumns(visits), shareValue: (row) => row.pageviews, onRow: true, limit: 40 }, { note: 'Select an action to view its details below.' })}
    ${panel('e-detail', `Details: ${eventName(state.event)}`, { rows: labels, keyLabel: 'Detail', keyFormat: state.event === 'timetable' || state.event.endsWith('save_location') ? placeName : (key) => key || '(none)', columns: [...eventColumns(visits).slice(0, 2), avgColumn], shareValue: (row) => row.pageviews, limit: 15 })}
    ${panel('e-search', 'What people search for', { rows: rowsOf('event:search'), keyLabel: 'Search', columns: [...eventColumns(visits).slice(0, 2), { label: 'Results', value: (row) => (row.pageviews ? row.value / row.pageviews : NaN), format: (value) => (Number.isFinite(value) ? value.toFixed(0) : '-') }], shareValue: (row) => row.pageviews })}
    ${panel('e-nores', 'Searches with no results', { rows: rowsOf('event:search_no_results'), keyLabel: 'Search', columns: eventColumns(visits).slice(0, 2), shareValue: (row) => row.pageviews, empty: 'No searches without results.' }, { note: 'Places people look for that have no timetable yet, or spellings the search does not know.' })}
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
    ${panel('u-city', 'Towns and cities', { rows: rowsOf('city'), keyLabel: 'Place', keyFormat: (key) => key || '(unknown)', columns: visitColumns }, { note: 'Based on the visitor’s network; may show a nearby town.' })}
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
    ${panel('t-browser', 'Browser', { rows: rowsOf('browser'), keyLabel: 'Browser', columns: visitColumns }, { note: 'In-app browsers (WhatsApp, Facebook, Instagram) are listed by app name.' })}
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
  return `<section class="card"><div class="panel-head"><h2>Returning visitors by first-visit week</h2><p>Visitors grouped by the week of their first visit (Monday to Sunday, India time). Each column shows the share active again in that week. Week 0 is the first week and is always 100%.</p></div>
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
  return `<p class="notice">Calls to the calculated-times endpoint on api.azantimes.in. Requests for /v1 and /v2 files are served from Cloudflare’s cache and are not counted here; see Cloudflare analytics for those. A caller is one IP address and program on one day. Requested coordinates are not stored. To block an IP address: Cloudflare, Security, WAF, Tools, IP Access Rules, Block.</p>
  <div class="kpis">
    ${kpi({ label: 'Calls', value: c.calls, previous: p.calls, info: 'All answered requests, including failed ones' })}
    ${kpi({ label: 'Calls per day', value: c.perDay, previous: p.perDay, format: fmt.dec })}
    ${kpi({ label: 'Callers per day', value: c.callers, previous: p.callers, format: fmt.dec, info: 'Average unique callers (IP address and program) per day' })}
    ${kpi({ label: 'Failed calls', value: c.errors, previous: p.errors, format: fmt.pct, lowerIsBetter: true, info: 'Answered with an error, usually a missing or invalid parameter' })}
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
  <section class="card"><div class="panel-head"><h2>Latest calls</h2><p>Last 7 days, newest first.${last ? ` Last call ${esc(ago(last))}.` : ''}</p></div>
    ${recent.calls.length ? `<div class="table-scroll"><table><tr><th>Time</th><th>Answer</th><th style="text-align:left">Program</th><th style="text-align:left">Asked for</th><th style="text-align:left">Nearest timetable</th><th style="text-align:left">Place</th><th style="text-align:left">Network</th><th style="text-align:left">IP address</th></tr>${recent.calls.map((call) => `<tr><td>${esc(`${dateLabel(new Date(call.ts + IST_MS).toISOString().slice(0, 10))} ${timeLabel(call.ts)}`)}</td><td>${esc(call.status)}${call.error ? ` <span class="badge">${esc(call.error)}</span>` : ''}</td><td style="text-align:left">${esc(call.client)}${call.origin ? ` · ${esc(call.origin)}` : ''}</td><td style="text-align:left">${esc([call.mode || '', call.method || '', call.has_date ? 'chosen date' : 'today'].filter(Boolean).join(' · '))}</td><td style="text-align:left">${esc(call.timetable ? placeName(call.timetable) : '')}</td><td style="text-align:left">${esc(place(call))}</td><td style="text-align:left">${esc(call.network ?? '')}</td><td style="text-align:left" class="mono">${esc(call.ip ?? '')}</td></tr>`).join('')}</table></div>` : '<p class="empty">No calls in the last 7 days.</p>'}</section>`;
}

// ---------------------------------------------------------------------------------------
// Visitors: the journey stages, the list, and one visitor's full history.

const VISITOR_PAGE = 50;
const STAGES = [
  { key: 'all', name: 'Arrived', detail: 'Opened any page' },
  { key: 'timetable', name: 'Saw a timetable', detail: 'Viewed a prayer timetable' },
  { key: 'feature', name: 'Used a feature', detail: 'Search, date, share, export, preferences and similar' },
  { key: 'keep', name: 'Set up to return', detail: 'Saved a location, enabled reminders or installed the app' },
];
const FEATURES = new Set(['search', 'search_no_results', 'location_dialog', 'detect_location', 'share', 'export_open', 'export_csv', 'export_image', 'view', 'date_change', 'settings_open', 'about_times', 'credits', 'report_open', 'report_email', 'report_copy', 'save_location', 'unsave_location', 'reminders', 'test_notification', 'install', 'app_installed', 'theme', 'text_size', 'time_format', 'prayer_alert_view']);
const PROBLEMS = new Set(['timetable_error', 'search_no_results', 'not_found', 'js_error', 'offline']);
const isKeep = (event) => ['save_location', 'app_installed', 'prayer_alert_view'].includes(event.name) || (event.name === 'reminders' && event.label === 'on') || (event.name === 'install' && event.label === 'accepted');
const eventKind = (event) => (PROBLEMS.has(event.name) ? 'problem' : event.name === 'timetable' ? 'timetable' : isKeep(event) ? 'keep' : FEATURES.has(event.name) ? 'feature' : 'other');
const shortId = (id) => String(id ?? '').slice(-6);
const istDayOf = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const placeOf = (row) => [row.city, row.region && row.region !== row.city ? row.region : ''].filter(Boolean).join(', ') || countryName(row.country);
const deviceOf = (row) => [row.device, row.os, row.browser].filter(Boolean).join(' · ');
const stageOf = (row) => (row.k ? ['keep', 'Set up to return'] : row.a ? ['feature', 'Used a feature'] : row.t ? ['timetable', 'Saw a timetable'] : ['none', 'Arrived only']);

/** Visitors and stages read raw data, so the period is capped at 93 days (its last 93). */
function visitorPeriod() {
  const { from, to } = period();
  const earliest = addDays(to, -92);
  return { from: from < earliest ? earliest : from, to, capped: from < earliest };
}

async function loadVisitors({ append = false } = {}) {
  const { from, to } = visitorPeriod();
  const v = state.visitors;
  const key = `${state.site}|${from}|${to}|${v.q}|${v.stage}|${v.sort}`;
  if (!append && v.key === key && v.rows.length) return v;
  const offset = append ? v.rows.length : 0;
  // Place names live on this page, so a search for "Tirur" also sends the matching timetable ids.
  const needle = v.q.toLowerCase();
  const tt = needle.length >= 3 ? [...new Set([...state.places].filter(([, name]) => name.toLowerCase().includes(needle)).map(([id]) => String(id)))].slice(0, 200).join(',') : '';
  const data = await api('visitors', { from, to, site: state.site, q: v.q, tt, stage: v.stage, sort: v.sort, offset });
  v.rows = append ? [...v.rows, ...data.visitors] : data.visitors; v.total = data.total; v.key = key;
  return v;
}
async function loadJourney() {
  const { from, to } = visitorPeriod();
  const key = `${state.site}|${from}|${to}`;
  if (state.journey && state.journeyKey === key) return state.journey;
  state.journey = await api('journey', { from, to, site: state.site }); state.journeyKey = key;
  return state.journey;
}

function renderJourney(j) {
  const counts = j.stages;
  const all = counts.all || 0;
  const pct = (value, of) => (of ? `${Math.round((value / of) * 100)}%` : '-');
  const rows = STAGES.map((stage, index) => {
    const value = counts[stage.key] ?? 0;
    const previous = index ? counts[STAGES[index - 1].key] ?? 0 : value;
    const width = all ? Math.max(value ? 1.5 : 0, (value / all) * 100) : 0;
    const lost = previous - value;
    return `<button class="stage${state.visitors.stage === stage.key ? ' selected' : ''}" data-stage="${stage.key}" aria-pressed="${state.visitors.stage === stage.key}">
      <span class="stage-name"><b>${index + 1}. ${esc(stage.name)}</b><small>${esc(stage.detail)}</small></span>
      <span class="stage-bar"><span style="width:${width.toFixed(1)}%"></span></span>
      <span class="stage-count"><b>${esc(fmt.n(value))}</b><small>${esc(pct(value, all))} of all</small></span>
      <span class="stage-step">${index ? `${esc(pct(value, previous))} of step ${index}${lost > 0 ? `<small>${esc(fmt.n(lost))} dropped</small>` : ''}` : '<small>Base</small>'}</span>
    </button>`;
  }).join('');
  const returned = counts.returned ?? 0;
  const dropChip = (key, label, value) => `<button class="chip${state.visitors.stage === key ? ' selected' : ''}" data-stage="${key}" aria-pressed="${state.visitors.stage === key}">${esc(label)} <b>${esc(fmt.n(value))}</b></button>`;
  return `<section class="card"><div class="panel-head"><h2>Journey stages</h2><p>Unique visitors in the selected period by the furthest stage reached. Each stage includes only visitors who reached the previous one. Select a stage to list its visitors.</p></div>
    <div class="stages">${rows}</div>
    <div class="chips" role="group" aria-label="More groups">
      ${dropChip('returned', 'Returned on another day', returned)}
      ${dropChip('no_timetable', 'No timetable viewed', counts.no_timetable ?? 0)}
      ${dropChip('timetable_only', 'Timetable only, no feature used', counts.timetable_only ?? 0)}
    </div></section>`;
}

function visitorRows(rows) {
  return rows.map((row) => {
    const [stageKey, stageName] = stageOf(row);
    const newHere = row.seen_first && row.seen_first >= row.first_ts - 1000;
    return `<tr class="clickable" data-visitor="${esc(row.visitor_id)}" tabindex="0">
      <td style="text-align:left"><span class="who"><span class="avatar" aria-hidden="true">${esc(shortId(row.visitor_id).slice(0, 2).toUpperCase())}</span><span><b class="mono">${esc(shortId(row.visitor_id))}</b>${newHere ? ' <span class="badge">new</span>' : ''}${row.app ? ' <span class="badge">app</span>' : ''}<small>${esc(row.channel ?? '')}${row.referrer_host ? ` · ${esc(row.referrer_host)}` : ''}</small></span></span></td>
      <td>${esc(ago(row.last_ts))}</td><td>${esc(fmt.n(row.visits))}</td><td>${esc(fmt.n(row.days))}</td><td>${esc(fmt.n(row.pageviews))}</td><td>${esc(fmt.n(row.actions))}</td><td>${esc(fmt.dur(row.engaged_ms))}</td>
      <td style="text-align:left"><span class="pill ${stageKey}">${esc(stageName)}</span>${row.days >= 2 && row.t ? ' <span class="badge">returned</span>' : ''}</td>
      <td style="text-align:left" class="timetable-cell">${row.last_timetable ? `<b>${esc(placeName(row.last_timetable))}</b>${row.top_timetable && row.top_timetable !== row.last_timetable ? `<small>Most viewed: ${esc(placeName(row.top_timetable))}</small>` : ''}` : '<span class="muted">None</span>'}</td>
      <td style="text-align:left">${esc(placeOf(row))}</td><td style="text-align:left">${esc(deviceOf(row))}</td><td style="text-align:left" class="mono">${esc(row.ip ?? '')}</td></tr>`;
  }).join('');
}

function renderVisitorList() {
  const v = state.visitors;
  const stage = [...STAGES, { key: 'returned', name: 'Returned on another day' }, { key: 'no_timetable', name: 'No timetable viewed' }, { key: 'timetable_only', name: 'Timetable only, no feature used' }].find((item) => item.key === v.stage);
  const filters = [v.stage !== 'all' ? `<button class="chip selected" data-stage="all" aria-label="Clear the stage filter">${esc(stage?.name ?? v.stage)} ✕</button>` : '', v.q ? `<span class="chip">Matching “${esc(v.q)}”</span>` : ''].join('');
  const head = `<p class="list-summary"><b>${esc(fmt.n(v.total))}</b> ${v.total === 1 ? 'visitor' : 'visitors'} ${filters}</p>`;
  if (!v.rows.length) return `${head}<p class="empty">${v.q || v.stage !== 'all' ? 'No matching visitors.' : 'No visitors in the selected period.'}</p>`;
  return `${head}<div class="table-scroll"><table class="visitors"><tr><th style="text-align:left">Visitor</th><th>Last seen</th><th>Visits</th><th>Days</th><th>Pages</th><th>Actions</th><th>Engaged</th><th style="text-align:left">Furthest stage</th><th style="text-align:left" title="Last timetable viewed in the selected period. The most viewed one is shown below when it differs.">Timetable</th><th style="text-align:left">Place</th><th style="text-align:left">Device</th><th style="text-align:left">IP address</th></tr>${visitorRows(v.rows)}</table></div>
    ${v.rows.length < v.total ? `<div class="table-foot"><button class="link-button" data-more-visitors>Show ${esc(fmt.n(Math.min(VISITOR_PAGE, v.total - v.rows.length)))} more</button><span class="muted">${esc(fmt.n(v.rows.length))} of ${esc(fmt.n(v.total))}</span></div>` : ''}`;
}

async function renderVisitors() {
  const { from, to, capped } = visitorPeriod();
  const [j] = await Promise.all([loadJourney(), loadVisitors()]);
  const sorts = { recent: 'Latest', visits: 'Most visits', time: 'Most time', pages: 'Most pages', actions: 'Most actions' };
  status(`Visitors · ${from === to ? dateLabel(from, { day: 'numeric', month: 'short', year: 'numeric' }) : `${dateLabel(from)} to ${dateLabel(to, { day: 'numeric', month: 'short', year: 'numeric' })}`} (India time)${capped ? ' · the last 93 days of the chosen period' : ''}`);
  return `${renderJourney(j)}
  <section class="card"><div class="panel-head"><h2>Visitors</h2><p>One row per device. Select a visitor to view their full history.</p></div>
    <div class="list-tools"><input type="search" id="visitor-search" placeholder="Search by timetable, visitor ID, IP address, town, network, device or source" aria-label="Search visitors" value="${esc(state.visitors.q)}">
      <div class="segmented" role="group" aria-label="Order">${Object.entries(sorts).map(([key, name]) => `<button data-sort="${key}" aria-pressed="${state.visitors.sort === key}">${esc(name)}</button>`).join('')}</div></div>
    <div id="visitor-list">${renderVisitorList()}</div></section>`;
}

// One visitor.

function vitalText(event) {
  const value = Number(event.value);
  if (event.label === 'CLS') return `CLS ${value.toFixed(3)}`;
  return `${event.label} ${value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${Math.round(value)} ms`}`;
}
function eventText(event) {
  const label = event.label ?? '';
  if (event.name === 'timetable') return `<b>${esc(placeName(label))}</b> timetable shown`;
  if (event.name === 'search' || event.name === 'search_no_results') return `${esc(eventName(event.name))}: <b>“${esc(label)}”</b>`;
  return `${esc(eventName(event.name))}${label ? `: <span class="muted">${esc(label)}</span>` : ''}`;
}
const offset = (ms) => { const seconds = Math.max(0, Math.round(ms / 1000)); return `+${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };

function visitStages(visit) {
  const events = visit.events_list.filter((event) => event.name !== 'vital');
  const timetables = [...new Set(events.filter((event) => event.name === 'timetable').map((event) => placeName(event.label)))];
  const features = events.filter((event) => FEATURES.has(event.name) && !isKeep(event));
  const keeps = events.filter(isKeep);
  const problems = events.filter((event) => PROBLEMS.has(event.name));
  const steps = [`<span class="step">Arrived${visit.channel ? ` via ${esc(visit.channel)}` : ''}${visit.referrer_host ? ` (${esc(visit.referrer_host)})` : ''}</span>`];
  if (timetables.length) steps.push(`<span class="step timetable">Viewed ${esc(timetables.length === 1 ? timetables[0] : `${timetables.length} timetables`)}</span>`);
  if (features.length) steps.push(`<span class="step feature">${esc(features.length === 1 ? eventName(features[0].name) : `Used ${features.length} features`)}</span>`);
  if (keeps.length) steps.push(`<span class="step keep">${esc(keeps.map((event) => eventName(event.name)).filter((name, index, list) => list.indexOf(name) === index).join(', '))}</span>`);
  steps.push(`<span class="step">Exited at ${esc(visit.exit_path || visit.entry_path || '/')}</span>`);
  return `<div class="steps">${steps.join('<span class="arrow" aria-hidden="true">→</span>')}${problems.length ? ` <span class="pill problem">! ${esc(fmt.n(problems.length))} ${problems.length === 1 ? 'problem' : 'problems'}</span>` : ''}</div>`;
}

function visitItems(visit) {
  const filter = state.timeline;
  const items = [];
  if (filter === 'all' || filter === 'pages') {
    for (const view of visit.pageviews_list) items.push({ ts: view.ts, kind: 'page', html: `${view.resumed ? 'Returned to' : 'Viewed'} <b>${esc(view.path)}</b>${view.title ? ` <span class="muted">${esc(view.title)}</span>` : ''}<small>${esc(fmt.dur(view.engaged_ms))} engaged · scrolled ${esc(view.scroll ?? 0)}%</small>` });
  }
  for (const event of visit.events_list) {
    if (event.name === 'vital') continue;
    const kind = eventKind(event);
    const show = filter === 'all' || (filter === 'timetables' && kind === 'timetable') || (filter === 'features' && (kind === 'feature' || kind === 'keep')) || (filter === 'problems' && kind === 'problem');
    if (show) items.push({ ts: event.ts, kind, html: eventText(event) });
  }
  items.sort((a, b) => a.ts - b.ts);
  if (!items.length) return '<p class="muted small">No matching items in this visit.</p>';
  return `<ol class="journey">${items.map((item) => `<li class="${item.kind}"><span class="dot" aria-hidden="true">${item.kind === 'problem' ? '!' : ''}</span><time>${esc(timeLabel(item.ts, true))}<small>${esc(offset(item.ts - visit.start_ts))}</small></time><span>${item.html}</span></li>`).join('')}</ol>`;
}

function renderVisit(visit) {
  const vitals = visit.events_list.filter((event) => event.name === 'vital');
  const meta = [placeOf(visit), deviceOf(visit), visit.network, visit.ip ? `<span class="mono">${esc(visit.ip)}</span>` : '', visit.app ? 'installed app' : '', visit.site !== 'azantimes.in' ? visit.site : ''].filter(Boolean);
  return `<article class="visit">
    <header><div><b>${esc(timeLabel(visit.start_ts))}</b>${visit.end_ts - visit.start_ts > 60000 ? ` to ${esc(timeLabel(visit.end_ts))}` : ''} <span class="muted">· ${esc(fmt.n(visit.pageviews))} ${visit.pageviews === 1 ? 'page' : 'pages'} · ${esc(fmt.dur(visit.engaged_ms))} engaged</span></div>
      <small>${meta.map((item) => (item.startsWith('<span') ? item : esc(item))).join(' · ')}</small></header>
    ${visitStages(visit)}
    ${visitItems(visit)}
    ${state.showSpeed && vitals.length ? `<p class="speed">Page speed: ${vitals.map((event) => esc(vitalText(event))).join(' · ')}</p>` : ''}
  </article>`;
}

function renderTimeline(profile) {
  const groups = new Map();
  for (const visit of profile.sessions) {
    const day = istDayOf(visit.start_ts);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(visit);
  }
  return [...groups].map(([day, visits]) => `<section class="day"><h3>${esc(dateLabel(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}<span class="muted"> · ${esc(fmt.n(visits.length))} ${visits.length === 1 ? 'visit' : 'visits'}</span></h3>${visits.map(renderVisit).join('')}</section>`).join('');
}

/** Days with visits over the last 26 weeks, one square a day, darker for more visits. */
function activityCalendar(days) {
  const byDay = new Map(days.map((day) => [day.day, day]));
  const today = istToday();
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday first.
  const start = addDays(today, -(25 * 7 + weekday));
  const cells = []; let monthRow = '';
  for (let week = 0; week < 26; week += 1) {
    const first = addDays(start, week * 7);
    const showMonth = week === 0 || first.slice(8) <= '07';
    monthRow += `<span>${showMonth ? esc(dateLabel(first, { month: 'short' })) : ''}</span>`;
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const day = addDays(first, dayIndex);
      if (day > today) { cells.push('<i class="future"></i>'); continue; }
      const data = byDay.get(day);
      const level = !data ? 0 : data.visits >= 5 ? 4 : data.visits >= 3 ? 3 : data.visits === 2 ? 2 : 1;
      cells.push(`<i class="l${level}" data-day="${day}" data-tip="${esc(`${dateLabel(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}: ${data ? `${data.visits} ${data.visits === 1 ? 'visit' : 'visits'}, ${data.pageviews} pages, ${fmt.dur(data.engaged_ms)} engaged` : 'no visit'}`)}"></i>`);
    }
  }
  return `<div class="calendar-wrap"><div class="calendar-months">${monthRow}</div><div class="calendar" role="img" aria-label="Days with visits in the last 26 weeks: ${esc(fmt.n(days.filter((day) => day.day >= start).length))}">${cells.join('')}</div>
    <div class="legend calendar-legend"><span>Fewer visits</span>${[0, 1, 2, 3, 4].map((level) => `<i class="l${level}"></i>`).join('')}<span>More</span></div></div>`;
}

function seenList(title, rows, { format = (key) => key || '(unknown)', mono = false } = {}) {
  const items = rows.filter((row) => row.key !== null);
  return `<div class="seen"><h3>${esc(title)}</h3>${items.length ? `<ul>${items.map((row) => `<li><span class="${mono ? 'mono' : ''}">${esc(format(row.key))}</span><small>${esc(fmt.n(row.visits))} ${row.visits === 1 ? 'visit' : 'visits'} · ${esc(ago(row.last_ts))}</small></li>`).join('')}</ul>` : '<p class="muted small">None recorded</p>'}</div>`;
}

async function loadProfile(id, { older = false } = {}) {
  if (!older || !state.profile || state.profile.id !== id) {
    state.profile = await api('visitor', { id });
    return state.profile;
  }
  const next = await api('visitor', { id, before: state.profile.before });
  state.profile.sessions.push(...next.sessions); state.profile.more = next.more; state.profile.before = next.before;
  return state.profile;
}

async function renderVisitor() {
  let profile;
  try {
    profile = state.profile?.id === state.visitorId ? state.profile : await loadProfile(state.visitorId);
  } catch (error) {
    if (error.message === 'not_found') return `<button class="link-button" data-back-visitors>← All visitors</button><p class="notice warn">No visits found for this visitor ID.</p>`;
    throw error;
  }
  const t = profile.totals;
  status(`Visitor ${shortId(profile.id)} · all time, all sites`);
  const loaded = profile.sessions.flatMap((visit) => visit.events_list);
  const count = (list) => [...list.reduce((map, key) => map.set(key, (map.get(key) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
  const timetables = count(loaded.filter((event) => event.name === 'timetable').map((event) => placeName(event.label)));
  // Visits are newest first, and events oldest first within a visit.
  const lastViewed = profile.sessions.map((visit) => visit.events_list.filter((event) => event.name === 'timetable').at(-1)).find(Boolean);
  const features = count(loaded.filter((event) => FEATURES.has(event.name)).map((event) => eventName(event.name)));
  const chips = (list) => (list.length ? list.slice(0, 12).map(([name, n]) => `<span class="chip">${esc(name)} <b>${esc(fmt.n(n))}</b></span>`).join('') : '<span class="muted small">None</span>');
  const filters = { all: 'Everything', pages: 'Pages', timetables: 'Timetables', features: 'Features', problems: 'Problems' };
  return `<button class="link-button back" data-back-visitors>← All visitors</button>
  <section class="card profile-head">
    <div class="who big"><span class="avatar" aria-hidden="true">${esc(shortId(profile.id).slice(0, 2).toUpperCase())}</span><div>
      <h2>Visitor <span class="mono">${esc(shortId(profile.id))}</span> ${t.days >= 2 ? '<span class="badge">returning</span>' : '<span class="badge">one day</span>'}${t.app ? ' <span class="badge">installed app</span>' : ''}</h2>
      ${lastViewed ? `<p class="follows">Last viewed timetable: <b>${esc(placeName(lastViewed.label))}</b> <span class="muted">${esc(ago(lastViewed.ts))}</span>${timetables[0] && timetables[0][0] !== placeName(lastViewed.label) ? ` · Most viewed: <b>${esc(timetables[0][0])}</b>` : ''}</p>` : '<p class="muted">No timetable viewed in the visits below.</p>'}
      <p class="muted">First seen ${esc(dateLabel(istDayOf(t.firstSeen), { day: 'numeric', month: 'long', year: 'numeric' }))} at ${esc(timeLabel(t.firstSeen))} · last seen ${esc(ago(t.last_ts))}</p>
      <p class="muted small">Visitor ID <span class="mono">${esc(profile.id)}</span> (random, stored in one browser on one device)</p></div></div>
    <div class="actions-row"><button class="button secondary" data-copy="${esc(profile.id)}">Copy visitor ID</button><button class="button secondary" data-download-visitor>Download as JSON</button></div>
  </section>
  <div class="kpis">
    ${kpi({ label: 'Visits', value: t.visits })}${kpi({ label: 'Active days', value: t.days })}${kpi({ label: 'Page views', value: t.pageviews })}
    ${kpi({ label: 'Actions', value: t.actions, info: 'Feature use, such as search, date, share or reminders' })}${kpi({ label: 'Engaged time', value: t.engaged_ms, format: fmt.dur })}${kpi({ label: 'Engaged per visit', value: t.visits ? t.engaged_ms / t.visits : NaN, format: fmt.dur })}
  </div>
  <section class="card"><div class="panel-head"><h2>Activity</h2><p>Last 26 weeks, India time.</p></div>${activityCalendar(profile.days)}</section>
  <section class="card"><div class="panel-head"><h2>Details</h2><p>All visits, most frequent first.</p></div>
    <div class="seen-grid">
      ${seenList('Places', profile.seen.places)}${seenList('Devices', profile.seen.devices)}${seenList('Networks', profile.seen.networks)}
      ${seenList('IP addresses', profile.seen.addresses, { mono: true, format: (key) => key || '(not recorded)' })}${seenList('Sources', profile.seen.sources)}${seenList('Landing pages', profile.seen.entries)}
    </div></section>
  <section class="card"><div class="panel-head"><h2>Timetables and features</h2><p>From the ${esc(fmt.n(profile.sessions.length))} ${profile.sessions.length === 1 ? 'visit' : 'visits'} below.</p></div>
    <h3 class="sub">Timetables</h3><div class="chips">${chips(timetables)}</div>
    <h3 class="sub">Features used</h3><div class="chips">${chips(features)}</div></section>
  <section class="card"><div class="panel-head"><h2>Visit history</h2><p>Newest first. Each visit lists its stages, then each page view and action with the time elapsed.</p></div>
    <div class="list-tools"><div class="segmented" role="group" aria-label="Show">${Object.entries(filters).map(([key, name]) => `<button data-timeline="${key}" aria-pressed="${state.timeline === key}">${esc(name)}</button>`).join('')}</div>
      <label class="check"><input type="checkbox" id="show-speed" ${state.showSpeed ? 'checked' : ''}> Show page speed</label></div>
    <div id="timeline">${renderTimeline(profile)}</div>
    ${profile.more ? '<div class="table-foot"><button class="button secondary" data-older>Show older visits</button></div>' : ''}</section>`;
}

function openVisitor(id) {
  if ($('session-dialog').open) $('session-dialog').close();
  state.tab = 'visitors'; state.visitorId = id; state.timeline = 'all';
  history.pushState(null, '', `#visitor/${encodeURIComponent(id)}`);
  window.scrollTo(0, 0);
  void render();
}

async function renderLive() {
  const data = state.live = await api('live', { site: state.site });
  const minutes = data.perMinute;
  return `<div class="grid">
    <section class="card"><div class="panel-head"><h2><span class="pulse" aria-hidden="true"></span>Active visitors</h2><p>Unique visitors with a page view or action in the last 5 minutes. Refreshes every 30 seconds.</p></div>
      <div class="live-number">${esc(fmt.n(data.active))}</div></section>
    <section class="card"><div class="panel-head"><h2>Page views in the last 30 minutes</h2></div>
      ${chart('live', { kind: 'bars', label: 'Page views per minute', labels: minutes.map((m) => m.minute), values: minutes.map((m) => m.pageviews), xLabel: (minute) => `-${30 - minute}m`, tip: (minute) => timeLabel(data.now - (30 - minute) * 60000), height: 160, every: 5 })}</section>
  </div>
  <div class="grid">
    ${panel('l-pages', 'Pages in view', { rows: data.pages.map((row) => ({ ...row, sessions: row.visitors })), keyLabel: 'Page', columns: [{ label: 'Visitors', value: (row) => row.visitors, format: fmt.n }], empty: 'No active visitors in the last 5 minutes.' })}
    <section class="card"><div class="panel-head"><h2>Latest actions</h2><p>Last 3 hours.</p></div>${data.events.length ? `<div class="table-scroll"><table><tr><th>Time</th><th style="text-align:left">Action</th><th style="text-align:left">Detail</th></tr>${data.events.slice(0, 25).map((event) => `<tr class="clickable" data-session="${esc(event.session_id)}" tabindex="0"><td style="text-align:left">${esc(timeLabel(event.ts))}</td><td style="text-align:left">${esc(eventName(event.name))}</td><td style="text-align:left">${esc(event.name === 'timetable' ? placeName(event.label) : event.label ?? '')}</td></tr>`).join('')}</table></div>` : '<p class="empty">No actions in the last 3 hours.</p>'}</section>
  </div>
  <section class="card"><div class="panel-head"><h2>Latest visits</h2><p>Last 24 hours, newest first. Select a visit to view its pages and actions.</p></div>
    ${data.sessions.length ? `<div class="table-scroll"><table><tr><th>Started</th><th style="text-align:left">First page</th><th>Pages</th><th>Engaged</th><th style="text-align:left">Came from</th><th style="text-align:left">Place</th><th style="text-align:left">Device</th><th style="text-align:left">IP address</th></tr>${data.sessions.map((visit) => `<tr class="clickable" data-session="${esc(visit.id)}" tabindex="0"><td>${esc(timeLabel(visit.start_ts))}</td><td style="text-align:left">${esc(visit.entry_path)}${visit.new_visitor ? ' <span class="badge">new</span>' : ''}${visit.app ? ' <span class="badge">app</span>' : ''}</td><td>${esc(fmt.n(visit.pageviews))}</td><td>${esc(fmt.dur(visit.engaged_ms))}</td><td style="text-align:left">${esc(visit.channel)}${visit.referrer_host ? ` · ${esc(visit.referrer_host)}` : ''}</td><td style="text-align:left">${esc([visit.city, visit.region].filter(Boolean).join(', ') || countryName(visit.country))}</td><td style="text-align:left">${esc(`${visit.device} · ${visit.os} · ${visit.browser}`)}</td><td style="text-align:left" class="mono">${esc(visit.ip ?? '')}</td></tr>`).join('')}</table></div>` : '<p class="empty">No visits in the last 24 hours.</p>'}</section>`;
}

async function openSession(id) {
  const dialog = $('session-dialog');
  $('session-body').innerHTML = '<p class="muted">Loading…</p>';
  if (!dialog.open) { dialog.showModal(); document.documentElement.classList.add('modal-open'); }
  try {
    const { session, pageviews, events } = await api('session', { id });
    const items = [
      ...pageviews.map((view) => ({ ts: view.ts, html: `<b>${esc(view.resumed ? 'Came back to' : 'Viewed')}</b> ${esc(view.path)} <span class="muted">${esc(view.title ?? '')} · ${esc(fmt.dur(view.engaged_ms))} engaged · scrolled ${esc(view.scroll)}%</span>` })),
      ...events.filter((event) => event.name !== 'vital').map((event) => ({ ts: event.ts, html: `${esc(eventName(event.name))}${event.label ? `: <span class="muted">${esc(event.name === 'timetable' ? placeName(event.label) : event.label)}</span>` : ''}` })),
    ].sort((a, b) => a.ts - b.ts);
    const fact = (label, value) => (value ? `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>` : '');
    $('session-title').textContent = `Visit on ${dateLabel(new Date(session.start_ts + IST_MS).toISOString().slice(0, 10), { day: 'numeric', month: 'long' })} at ${timeLabel(session.start_ts)}`;
    $('session-body').innerHTML = `<p><button class="button secondary" data-visitor="${esc(session.visitor_id)}">View visitor history →</button></p><dl class="facts">${fact('Visitor', session.new_visitor ? 'First visit' : 'Returning')}${fact('Came from', [session.channel, session.referrer_host].filter(Boolean).join(' · '))}${fact('Campaign', [session.utm_source, session.utm_medium, session.utm_campaign].filter(Boolean).join(' / '))}${fact('Place', [session.city, session.region, countryName(session.country)].filter(Boolean).join(', '))}${fact('Network', session.network)}${fact('IP address', session.ip)}${fact('Device', `${session.device} · ${session.os} · ${session.browser}`)}${fact('Screen', session.screen)}${fact('Language', session.lang)}${fact('Opened in', session.app ? 'Installed app' : 'Browser')}${fact('Engaged time', fmt.dur(session.engaged_ms))}</dl>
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
    <section class="card"><div class="panel-head"><h2>Download raw data</h2><p>Export visits, page views, actions or API calls for the selected period as CSV (up to 93 days and 100,000 rows per file).</p></div>
      <div class="actions-row">${['sessions', 'pageviews', 'events', 'api_calls'].map((table) => `<button class="button secondary" data-export="${table}" ${spanDays > 93 ? 'disabled' : ''}>${{ sessions: 'Visits', pageviews: 'Page views', events: 'Actions', api_calls: 'API calls' }[table]}</button>`).join('')}</div>
      ${spanDays > 93 ? '<p class="muted">Choose a period of 93 days or less.</p>' : ''}</section>
    <section class="card"><div class="panel-head"><h2>Exclude your devices</h2><p>Open each link once on every device you use to stop counting its visits. This device is already excluded on api.azantimes.in.</p></div>
      <div class="actions-row"><a class="button secondary" href="https://azantimes.in/?beat=off" target="_blank" rel="noopener">azantimes.in on this device</a><a class="button secondary" href="https://api.azantimes.in/?beat=off" target="_blank" rel="noopener">api.azantimes.in on this device</a></div>
      <p class="muted">To include a device again, open the same address with ?beat=on.</p></section>
    <section class="card"><div class="panel-head"><h2>Rebuild daily summaries</h2><p>Reports use one summary per completed day, created at 01:00 India time. If a summary looks wrong, rebuild the selected period from raw data. No data is deleted.</p></div>
      <div class="actions-row"><button class="button secondary" id="rebuild">Rebuild ${esc(from)} to ${esc(to)}</button></div></section>
    <section class="card" style="grid-column:1/-1"><div class="panel-head"><h2>How the numbers are counted</h2></div>
      <dl class="facts" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px 24px">
        <div><dt>Visitor</dt><dd>One browser on one device, identified by a random ID stored in the browser. Clearing browser data or switching browsers creates a new visitor. No name or email address is stored. The IP address is stored with each visit for usage analysis and misuse prevention.</dd></div>
        <div><dt>Visit (session)</dt><dd>Starts with the first page view and ends after 30 minutes of inactivity. Returning after that starts a new visit.</dd></div>
        <div><dt>Page view</dt><dd>Opening a page, or changing the timetable within the app. Changing the date or view is an action, not a page view.</dd></div>
        <div><dt>Bounce rate</dt><dd>Share of visits with one page view, no action and under 10 seconds of engaged time.</dd></div>
        <div><dt>Engaged time</dt><dd>Time the page was visible. It stops 5 minutes after the last tap, scroll or key press.</dd></div>
        <div><dt>DAU, WAU, MAU</dt><dd>Unique visitors on a day, in the 7 days and in the 30 days ending that day. Stickiness is DAU divided by MAU.</dd></div>
        <div><dt>Days and hours</dt><dd>India time (IST). The current day is calculated live; earlier days use their daily summary.</dd></div>
        <div><dt>Not counted</dt><dd>Search engine bots and other automated tools, pages.dev previews, excluded devices, and browsers that block scripts.</dd></div>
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
  $('site-select').disabled = state.tab === 'api' || Boolean(state.visitorId); // API calls are counted apart; a visitor is shown whole.
  $('range-select').disabled = Boolean(state.visitorId);
  document.querySelectorAll('#tabs button').forEach((button) => { if (button.dataset.tab === 'visitors' && state.visitorId) button.setAttribute('aria-current', 'page'); });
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
    } else if (state.tab === 'visitors') {
      view.innerHTML = state.visitorId ? await renderVisitor() : await renderVisitors();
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
  state.token = ''; state.stats = null; state.apiStats = null; state.journey = null; state.profile = null; state.visitors.key = '';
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
  state.tab = button.dataset.tab; state.visitorId = '';
  history.pushState(null, '', `#${state.tab}`);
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
$('refresh').addEventListener('click', async () => { state.stats = null; state.apiStats = null; state.retention = null; state.journey = null; state.visitors.key = ''; if (state.profile) state.profile = null; void render(); });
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
  const visitor = target.closest('[data-visitor]');
  if (visitor) { openVisitor(visitor.dataset.visitor); return; }
  const stage = target.closest('[data-stage]');
  if (stage) {
    state.visitors.stage = state.visitors.stage === stage.dataset.stage && stage.dataset.stage !== 'all' ? 'all' : stage.dataset.stage;
    await refreshVisitorList({ stages: true }); return;
  }
  const sort = target.closest('[data-sort]');
  if (sort) { state.visitors.sort = sort.dataset.sort; document.querySelectorAll('[data-sort]').forEach((button) => button.setAttribute('aria-pressed', String(button === sort))); await refreshVisitorList(); return; }
  if (target.closest('[data-more-visitors]')) {
    target.disabled = true;
    try { await loadVisitors({ append: true }); $('visitor-list').innerHTML = renderVisitorList(); } catch (error) { status(error.message); target.disabled = false; }
    return;
  }
  if (target.closest('[data-back-visitors]')) { state.visitorId = ''; history.pushState(null, '', '#visitors'); void render(); return; }
  const timeline = target.closest('[data-timeline]');
  if (timeline) {
    state.timeline = timeline.dataset.timeline;
    document.querySelectorAll('[data-timeline]').forEach((button) => button.setAttribute('aria-pressed', String(button === timeline)));
    $('timeline').innerHTML = renderTimeline(state.profile); return;
  }
  if (target.id === 'show-speed') { state.showSpeed = target.checked; $('timeline').innerHTML = renderTimeline(state.profile); return; }
  if (target.closest('[data-older]')) {
    target.disabled = true; target.textContent = 'Loading…';
    try { await loadProfile(state.visitorId, { older: true }); void render(); } catch (error) { status(error.message); target.disabled = false; }
    return;
  }
  const copy = target.closest('[data-copy]');
  if (copy) { try { await navigator.clipboard.writeText(copy.dataset.copy); copy.textContent = 'Copied'; } catch { status('Copy failed. Select the ID and copy it manually.'); } return; }
  if (target.closest('[data-download-visitor]') && state.profile) {
    download(JSON.stringify(state.profile, null, 2), `azantimes-visitor-${state.profile.id}.json`, 'application/json'); return;
  }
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
    try { await api('rebuild', { from, to }, { method: 'POST' }); state.stats = null; state.apiStats = null; status('Summaries cleared. They will be rebuilt when reports are opened.'); target.textContent = 'Done'; } catch (error) { status(error.message); target.disabled = false; }
    return;
  }
  if (target.id === 'sign-out') signOut();
});
$('view').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const row = event.target.closest('tr.clickable');
  if (row) { event.preventDefault(); row.click(); }
});
let searchTimer = 0;
$('view').addEventListener('input', (event) => {
  if (event.target.id === 'visitor-search') {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.visitors.q = event.target.value.trim(); void refreshVisitorList(); }, 350);
    return;
  }
  const id = event.target.dataset?.filter;
  if (!id) return;
  state.filters[id] = event.target.value;
  $(`t-${id}`).innerHTML = renderTable(id);
});
document.querySelector('[data-close]').addEventListener('click', () => $('session-dialog').close());
// The page behind the dialog stays still; it scrolls again when the dialog closes (any way).
$('session-dialog').addEventListener('close', () => document.documentElement.classList.remove('modal-open'));
// A click on the dimmed area outside the dialog closes it.
$('session-dialog').addEventListener('click', (event) => { if (event.target === event.currentTarget) { const box = event.currentTarget.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) event.currentTarget.close(); } });
$('session-body').addEventListener('click', (event) => { const visitor = event.target.closest('[data-visitor]'); if (visitor) openVisitor(visitor.dataset.visitor); });
addEventListener('popstate', () => { readRoute(); if (state.token) void render(); });
// Days in the visitor's calendar explain themselves on hover.
$('view').addEventListener('pointermove', (event) => { const cell = event.target.closest?.('.calendar i[data-tip]'); if (cell) tooltip.show(esc(cell.dataset.tip), event); });
$('view').addEventListener('pointerout', (event) => { if (event.target.closest?.('.calendar i[data-tip]')) tooltip.hide(); });

/** Reload the visitor list (and the stage counts' highlight) without rebuilding the page, so the search box keeps its focus. */
async function refreshVisitorList({ stages = false } = {}) {
  const list = $('visitor-list');
  if (!list) return;
  list.classList.add('loading');
  try {
    await loadVisitors();
    list.innerHTML = renderVisitorList();
    if (stages && state.journey) document.querySelector('.stages')?.closest('.card')?.replaceWith(Object.assign(document.createElement('div'), { innerHTML: renderJourney(state.journey) }).firstElementChild);
  } catch (error) { if (error.message !== 'Not signed in') status(error.message); } finally { list.classList.remove('loading'); }
}
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawCharts, 150); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.tab === 'live' && state.token) void render(); });

if (state.token) start(); else { $('sign-in').hidden = false; }
