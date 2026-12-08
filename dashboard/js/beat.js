/* AzanTimes Insights: first-party visit measurement, without cookies.
 *
 * Records page views (including timetable changes inside the app), engaged time, scroll
 * depth, the app's own actions (window.azanTrack), links to other sites, script errors and
 * page speed, and sends them to https://api.azantimes.in/beat (scripts/insights-endpoint.mjs).
 * A random visitor number is kept on the device; no name, address or IP address is stored.
 *
 * Nothing here may break a page: if this file is blocked or fails, window.azanTrack is a
 * no-op or missing, and the app calls it as window.azanTrack?.(...).
 *
 * To leave your own visits out on a device, open any page once with ?beat=off (?beat=on undoes it).
 */
(() => {
  'use strict';
  if (window.azanTrack) return;
  const noop = () => {};
  window.azanTrack = noop;
  const host = location.hostname;
  const endpoint = host === 'azantimes.in' || host === 'api.azantimes.in' ? 'https://api.azantimes.in/beat'
    : host === 'localhost' || host === '127.0.0.1' ? `${location.origin}/beat` : '';

  const memory = {};
  let storage = null;
  try { storage = window.localStorage; storage.getItem('azan-beat-v'); } catch { storage = null; }
  const read = (key) => {
    try { return JSON.parse((storage ? storage.getItem(key) : memory[key]) ?? 'null'); } catch { return null; }
  };
  const write = (key, value) => {
    const text = JSON.stringify(value);
    try { if (storage) storage.setItem(key, text); else memory[key] = text; } catch { memory[key] = text; }
  };
  try {
    const choice = new URLSearchParams(location.search).get('beat');
    if (choice === 'off') write('azan-beat-off', true);
    if (choice === 'on') write('azan-beat-off', false);
  } catch { /* A malformed address changes nothing. */ }
  if (!endpoint || read('azan-beat-off') === true || navigator.webdriver) return;

  const SESSION_MS = 30 * 60000; // a visit ends after 30 minutes without activity
  const IDLE_MS = 5 * 60000; // engaged time stops 5 minutes after the last touch, scroll or key
  const FLUSH_MS = 15000;
  const ID = /^[A-Za-z0-9_-]{8,40}$/;
  const now = () => Date.now();
  const newId = () => {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const standalone = () => {
    try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; }
  };

  let visitor = read('azan-beat-v');
  if (!visitor || !ID.test(visitor.id ?? '')) { visitor = { id: newId() }; write('azan-beat-v', visitor); }

  // The visit is shared by every tab of the site on this device, like other analytics tools.
  function storedSession() {
    const stored = read('azan-beat-s');
    return stored && ID.test(stored.id ?? '') && Number.isFinite(stored.last) ? stored : null;
  }
  function startOrContinue(time) {
    const stored = storedSession();
    const session = stored && time - stored.last < SESSION_MS ? stored : { id: newId() };
    session.last = time;
    write('azan-beat-s', session);
    return session.id;
  }
  function touch(time) {
    const stored = storedSession();
    if (stored && stored.id === sessionId) { stored.last = time; write('azan-beat-s', stored); }
  }

  let sessionId = '';
  let page = null; // { id, tick, ms, scroll, reported }
  let firstPageId = '';
  let lastPath = '';
  let lastActive = now();
  let lastTouch = 0;
  let queue = [];
  let timer = 0;
  let loaded = false;
  // Whether the page has been on screen since the last check. Browsers report "hidden"
  // before the change event runs, so the state is kept here to count the time up to it.
  let shown = document.visibilityState === 'visible';

  function send(items) {
    if (!items.length || !sessionId) return;
    const body = JSON.stringify({ v: 1, vid: visitor.id, sid: sessionId, now: now(), touch: navigator.maxTouchPoints > 1 ? 1 : 0, path: location.pathname, items });
    try { if (navigator.sendBeacon && navigator.sendBeacon(endpoint, body)) return; } catch { /* Try fetch. */ }
    try { fetch(endpoint, { method: 'POST', body, keepalive: true, mode: 'no-cors', credentials: 'omit' }).catch(noop); } catch { /* Not recorded. */ }
  }
  function flush() {
    clearTimeout(timer); timer = 0;
    if (queue.length) send(queue.splice(0));
  }
  function later() {
    if (queue.length >= 20) flush();
    else if (!timer) timer = setTimeout(flush, FLUSH_MS);
  }

  function accrue(time) {
    if (!page) return;
    if (shown) {
      const until = Math.min(time, lastActive + IDLE_MS);
      if (until > page.tick) page.ms += until - page.tick;
    }
    page.tick = time;
  }
  function endPage(time) {
    if (!page) return;
    accrue(time);
    const ms = Math.round(page.ms);
    if (ms !== page.reported) {
      queue.push({ t: 'eng', pv: page.id, ms, sc: page.scroll });
      page.reported = ms;
    }
  }

  function pageview(resumed) {
    const time = now();
    endPage(time);
    const next = startOrContinue(time);
    if (next !== sessionId) { flush(); sessionId = next; }
    page = { id: newId(), tick: time, ms: 0, scroll: 0, reported: -1 };
    lastActive = time; lastTouch = time; lastPath = location.pathname;
    const item = {
      t: 'pv', id: page.id, ts: time, path: location.pathname, title: document.title.slice(0, 160),
      scr: `${screen.width}x${screen.height}`, lang: navigator.language || '', app: standalone() ? 1 : 0, re: resumed ? 1 : 0,
    };
    if (!loaded) {
      // Only the page the visitor arrived on knows where they came from.
      loaded = true; firstPageId = page.id;
      const params = new URLSearchParams(location.search);
      Object.assign(item, {
        ref: document.referrer || '',
        us: params.get('utm_source') || params.get('ref') || params.get('source') || '',
        um: params.get('utm_medium') || '', uc: params.get('utm_campaign') || '',
      });
    }
    queue.push(item);
    flush();
    if (document.documentElement.dataset.beat === '404') track('not_found', location.pathname, undefined, { interactive: false });
  }

  function active() {
    if (!page) return;
    const time = now();
    // Back after half an hour on a page left open (the installed app, a tab): a new visit.
    const stored = storedSession();
    if (!stored || time - stored.last >= SESSION_MS) { pageview(true); return; }
    accrue(time);
    lastActive = time;
    if (time - lastTouch > 20000) { lastTouch = time; touch(time); }
  }

  function track(name, label, value, { interactive = true } = {}) {
    try {
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(name)) return;
      if (interactive) active();
      const item = { t: 'ev', id: newId(), n: name, i: interactive ? 1 : 0, ts: now(), path: location.pathname };
      if (page) item.pv = page.id;
      if (label !== undefined && label !== null && label !== '') item.l = String(label).slice(0, 160);
      if (Number.isFinite(value)) item.v = value;
      queue.push(item);
      later();
    } catch { /* Never let measurement interrupt the page. */ }
  }

  // Page speed (Core Web Vitals), reported once for the page the visitor arrived on.
  const vitals = {};
  let vitalsSent = false;
  const observe = (type, callback, options = {}) => {
    try { new PerformanceObserver((list) => list.getEntries().forEach(callback)).observe({ type, buffered: true, ...options }); } catch { /* Unsupported. */ }
  };
  let shiftWindow = 0; let windowStart = 0; let windowLast = 0;
  function watchSpeed() {
    observe('largest-contentful-paint', (entry) => { vitals.LCP = entry.startTime; });
    observe('paint', (entry) => { if (entry.name === 'first-contentful-paint') vitals.FCP = entry.startTime; });
    observe('layout-shift', (entry) => {
      if (entry.hadRecentInput) return;
      if (entry.startTime - windowLast < 1000 && entry.startTime - windowStart < 5000) shiftWindow += entry.value;
      else { shiftWindow = entry.value; windowStart = entry.startTime; }
      windowLast = entry.startTime;
      vitals.CLS = Math.max(vitals.CLS ?? 0, shiftWindow);
    });
    observe('event', (entry) => { if (entry.interactionId) vitals.INP = Math.max(vitals.INP ?? 0, entry.duration); }, { durationThreshold: 40 });
    try {
      const navigation = performance.getEntriesByType('navigation')[0];
      if (navigation && navigation.responseStart > 0) vitals.TTFB = navigation.responseStart;
    } catch { /* Unsupported. */ }
  }
  function sendVitals() {
    if (vitalsSent || !firstPageId) return;
    vitalsSent = true;
    for (const [name, value] of Object.entries(vitals)) {
      if (!Number.isFinite(value)) continue;
      queue.push({ t: 'ev', id: newId(), pv: firstPageId, n: 'vital', l: name, v: name === 'CLS' ? Math.round(value * 1000) / 1000 : Math.round(value), i: 0, ts: now(), path: location.pathname });
    }
  }

  function leave() {
    const time = now();
    endPage(time);
    touch(time);
    sendVitals();
    flush();
  }

  function start() {
    window.azanTrack = track;
    const pushState = history.pushState;
    history.pushState = function pushStateWithBeat(...args) {
      const result = pushState.apply(this, args);
      // The app sets the new title just after changing the address.
      setTimeout(() => { if (location.pathname !== lastPath) pageview(false); }, 0);
      return result;
    };
    addEventListener('popstate', () => setTimeout(() => { if (location.pathname !== lastPath) pageview(false); }, 0));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { leave(); shown = false; return; }
      shown = true;
      if (page) page.tick = now();
      active();
    });
    addEventListener('pagehide', () => { leave(); shown = false; });
    let scrollCheck = 0;
    addEventListener('scroll', () => {
      const time = now();
      if (time - scrollCheck < 500) return;
      scrollCheck = time;
      active();
      if (page) {
        const height = document.documentElement.scrollHeight;
        const depth = height > 0 ? Math.min(100, Math.round(((scrollY + innerHeight) / height) * 100)) : 100;
        page.scroll = Math.max(page.scroll, depth);
      }
    }, { passive: true });
    for (const type of ['pointerdown', 'keydown']) addEventListener(type, active, { passive: true, capture: true });
    document.addEventListener('click', (event) => {
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      try {
        const url = new URL(link.href, location.href);
        if (link.dataset.track) track(link.dataset.track, link.dataset.trackLabel || url.href.slice(0, 160));
        else if (url.protocol === 'mailto:' && !link.hasAttribute('data-open-report')) track('email_link', url.pathname.slice(0, 80));
        else if (/^https?:$/.test(url.protocol) && url.hostname !== location.hostname) track('outbound', `${url.hostname.replace(/^www\./, '')}${url.pathname}`.slice(0, 160));
      } catch { /* Not a link worth recording. */ }
    }, { capture: true });
    let errors = 0;
    const reportError = (message, where) => {
      if (!message || errors >= 5) return;
      errors += 1;
      track('js_error', `${String(message).slice(0, 110)}${where ? ` @ ${where}` : ''}`, undefined, { interactive: false });
    };
    addEventListener('error', (event) => {
      const file = String(event.filename || '').replace(location.origin, '').split('?')[0];
      reportError(event.message, file ? `${file}:${event.lineno}` : '');
    });
    addEventListener('unhandledrejection', (event) => reportError(event.reason?.message ?? event.reason, ''));
    watchSpeed();
    pageview(false);
  }

  // Pages the docs site prerenders count only when the visitor actually opens them.
  if (document.prerendering) document.addEventListener('prerenderingchange', start, { once: true });
  else start();
})();
