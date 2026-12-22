import { BOARD_COPY } from './next-departures-copy.ts';

export const NEXT_DEPARTURES_APP_URI = 'ui://ottawamcp/next-departures.html';

const E = BOARD_COPY.en;
/** Both languages' words for the script. `<` is escaped so no word can end the script block. */
const COPY_JSON = JSON.stringify(BOARD_COPY).replaceAll('<', '\\u003c');

/**
 * The departures board that MCP Apps clients show for `next_departures`, drawn from its `NextDeparturesResult`.
 * A string, not a file, because Next.js bundles this package and would leave a file behind. The script speaks the
 * MCP Apps messages itself because inlining the ext-apps client would add 260 KB.
 *
 * It is written in English and speaks French when asked: the `language` the tool was called with (from the host's
 * `ui/notifications/tool-input`), else the host's `locale` from its context. The words come from `BOARD_COPY`.
 */
export const nextDeparturesAppHtml = /* html */ `<!doctype html>
<html lang="${E.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${E.title}</title>
<style>
  :root {
    color-scheme: light dark;
    --paper: light-dark(#ffffff, #161616);
    --ink: light-dark(#0d0d0d, #f5f5f5);
    --quiet: light-dark(#5d5d5d, #a1a1a1);
    --line: light-dark(#e5e5e5, #2a2a2a);
    --edge: light-dark(#8f8f8f, #595959);
    --live: light-dark(#1a7f37, #4ac26b);
    --off: light-dark(#c53030, #ff6b6b);
    --focus: light-dark(#0d0d0d, #f5f5f5);
    font: 1rem/1.4 system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    color: var(--ink);
    background: var(--paper);
  }
  body { margin: 0; padding: 16px; }
  [hidden] { display: none !important; }
  h1 { margin: 0; font-size: 1.25rem; line-height: 1.25; letter-spacing: -0.02em; }
  h2 { margin: 16px 0 8px; font-size: 1.05rem; letter-spacing: -0.015em; }
  p { margin: 0; }
  .quiet { color: var(--quiet); font-size: 0.875rem; }
  #message { white-space: pre-line; overflow-wrap: anywhere; }
  #message.error { border-inline-start: 4px solid var(--off); padding-inline-start: 12px; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-block-start: 8px; }
  button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--edge); border-radius: 8px; padding: 4px 12px; cursor: pointer; }
  button:hover { border-color: var(--ink); }
  button[aria-busy='true'] { opacity: 0.65; }
  table { inline-size: 100%; margin-block: 12px; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { padding: 10px 12px 10px 0; text-align: start; vertical-align: top; border-block-end: 1px solid var(--line); }
  th:last-child, td:last-child { padding-inline-end: 0; }
  thead th { padding-block: 4px; color: var(--quiet); font-size: 0.8125rem; font-weight: 600; }
  tbody tr { cursor: pointer; }
  tr[aria-current='true'] { background: light-dark(#f4f4f5, #262626); }
  .route { display: inline-block; min-inline-size: 2.25em; padding: 1px 6px; border-radius: 4px; color: #ffffff; background: #0057b8; font-weight: 700; text-align: center; box-sizing: border-box; white-space: nowrap; }
  .route.line-1 { background: #d30f1d; }
  .route.line-2 { background: #508128; }
  .route.line-4 { background: #0980a5; }
  .wait { display: block; font-weight: 700; }
  .live { color: var(--live); font-weight: 600; }
  .cancelled s { color: var(--quiet); }
  .cancelled .route s { color: inherit; }
  .off { color: var(--off); font-weight: 700; }
  .notice { color: var(--off); font-weight: 600; }
  .road { display: block; }
  details { border-block-end: 1px solid var(--line); padding-block: 8px; }
  details p { margin-block-start: 6px; }
  summary { cursor: pointer; font-weight: 600; }
  :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  #empty, #notes { margin-block-start: 12px; }
  #map { display: block; inline-size: 100%; block-size: 220px; margin-block-start: 8px; background: light-dark(#f7f7f8, #0a0a0a); border: 1px solid var(--line); border-radius: 10px; }
  #map .stop { fill: var(--focus); }
  #map .bus { fill: var(--live); }
  #map .bus.selected { fill: var(--off); }
  @media (width < 480px) {
    body { padding: 12px; }
    table { font-size: 0.875rem; }
    th, td { padding-inline-end: 8px; }
  }
</style>
</head>
<body>
<main>
  <p id="message" role="status">${E.loading}</p>
  <div id="board" hidden>
    <h1 id="stop"></h1>
    <p id="from" class="quiet"></p>
    <div class="bar">
      <button type="button" id="refresh" hidden>${E.refresh}</button>
      <p id="refresh-error" class="off" role="alert" hidden></p>
    </div>
    <table aria-labelledby="stop">
      <thead>
        <tr><th scope="col">${E.route}</th><th scope="col">${E.destination}</th><th scope="col">${E.departs}</th><th scope="col">${E.status}</th><th scope="col" id="platform">${E.platform}</th></tr>
      </thead>
      <tbody id="rows"></tbody>
    </table>
    <p id="empty" hidden>${E.noDepartures}</p>
    <section id="alerts" aria-label="${E.alertsLabel}"></section>
    <p id="notes" class="quiet"></p>
    <section aria-labelledby="where">
      <h2 id="where">${E.whereBuses}</h2>
      <p id="map-note" class="quiet"></p>
      <svg id="map" role="img" aria-label="${E.noBuses}" hidden></svg>
      <p id="map-caption" class="quiet" hidden></p>
    </section>
  </div>
</main>
<script>
(function () {
  'use strict';
  var METRES_PER_LAT = 110540;
  var METRES_PER_LON = 111320;
  var COPY = ${COPY_JSON};
  var MAP_NOTE = { pending: 'mapPending', unsupported: 'mapUnsupported', failed: 'mapFailed', 'no-stop': 'mapNoStop' };
  var byId = function (id) { return document.getElementById(id); };

  // The language is the one the tool was called with, else the host's locale, else English.
  function language() {
    var asked = state.input && state.input.language;
    if (asked === 'en' || asked === 'fr') return asked;
    return /^fr([-_]|$)/i.test(state.locale) ? 'fr' : 'en';
  }

  function t(key, values) {
    var text = COPY[language()][key];
    if (!values) return text;
    return text.replace(/[{]([A-Za-z]+)[}]/g, function (_, name) { return String(values[name]); });
  }

  function element(tag, className, children) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    node.append.apply(node, children);
    return node;
  }

  // Times carry Ottawa's offset, so their own digits are Ottawa's clock whatever the reader's time zone.
  function clock(time, reference) {
    var hour = time.slice(11, 13);
    var text = t('clock', { hour: hour, shortHour: String(Number(hour)), minute: time.slice(14, 16) });
    if (time.slice(0, 10) === reference.slice(0, 10)) return text;
    var day = new Date(time.slice(0, 10) + 'T00:00Z').toLocaleDateString(t('dateLocale'), { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return day + ', ' + text;
  }

  function wait(minutes) {
    if (minutes < 1) return t('now');
    if (minutes < 60) return t('minutes', { count: minutes });
    if (minutes < 1440) return t('hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
    return Math.floor(minutes / 1440) + ' ' + (minutes < 2880 ? t('oneDay') : t('manyDays'));
  }

  function unstarted(departure) {
    var notice = departure.bus_notice;
    return !!notice && (notice.state === 'waiting_to_start' || notice.state === 'no_bus_yet');
  }

  function status(departure) {
    if (departure.status === 'cancelled') return element('span', 'off', [t('cancelled')]);
    if (unstarted(departure)) return element('span', 'notice', [t(departure.bus_notice.state === 'waiting_to_start' ? 'busWaiting' : 'busNone')]);
    if (departure.status === 'scheduled') return element('span', '', [t('scheduled')]);
    if (departure.status === 'extra') return element('span', 'live', [t('liveExtra')]);
    var minute = function (time) { return Math.floor(Date.parse(time) / 60000); };
    var late = minute(departure.departure_time) - minute(departure.scheduled_time);
    return element('span', 'live', [late === 0 ? t('liveOnTime') : t(late > 0 ? 'liveLate' : 'liveEarly', { minutes: Math.abs(late) })]);
  }

  function row(departure, reference, platforms, current, missing) {
    var cancelled = departure.status === 'cancelled';
    var text = function (value) { return cancelled ? element('s', '', [value]) : value; };
    var line = departure.mode === 'o-train' ? ' line-' + departure.route : '';
    var cells = [
      element('td', '', [element('span', 'route' + line, [text(departure.route)])]),
      element('td', '', [text(departure.headsign === null ? t('notGiven') : departure.headsign)]),
      element('td', '', (unstarted(departure) ? [] : [element('span', 'wait', [text(wait(departure.minutes_away))])]).concat([element('span', 'quiet', [text(clock(departure.departure_time, reference))])])),
      element('td', '', [status(departure)])
    ];
    var notice = departure.bus_notice;
    if (!cancelled && notice && notice.state === 'stuck') cells[3].appendChild(element('span', 'notice road', [t('busStuck', { minutes: notice.stopped_minutes })]));
    var noBus = notice && notice.state === 'no_bus_yet';
    if (missing && !noBus) cells[3].appendChild(element('span', 'quiet road', [t('notOnRoad')]));
    if (platforms) cells.push(element('td', '', [departure.platform === null ? '' : text(departure.platform)]));
    var node = element('tr', cancelled ? 'cancelled' : '', cells);
    if (typeof departure.trip_id === 'string' && departure.trip_id) {
      node.tabIndex = 0;
      node.setAttribute('data-trip', departure.trip_id);
    }
    if (current) node.setAttribute('aria-current', 'true');
    return node;
  }

  function isBoard(content) {
    return !!content
      && typeof content.stop_code === 'string'
      && typeof content.stop_name === 'string'
      && typeof content.reference_time === 'string'
      && typeof content.note === 'string'
      && !!content.alert_check
      && typeof content.alert_check.status === 'string'
      && Array.isArray(content.departures)
      && Array.isArray(content.service_alerts);
  }

  function textOf(result) {
    return ((result && result.content) || []).filter(function (block) {
      return block && block.type === 'text' && typeof block.text === 'string';
    }).map(function (block) { return block.text; }).join('\\n');
  }

  function hasPosition(bus) {
    return !!bus && typeof bus.latitude === 'number' && typeof bus.longitude === 'number' && isFinite(bus.latitude) && isFinite(bus.longitude);
  }

  // Local metres from the stop. Screen y grows south, so north is up.
  function project(origin, latitude, longitude) {
    var east = (longitude - origin.longitude) * METRES_PER_LON * Math.cos(origin.latitude * Math.PI / 180);
    var north = (latitude - origin.latitude) * METRES_PER_LAT;
    return { x: east, y: -north };
  }

  function frameOf(points) {
    var minX = points[0].x;
    var maxX = minX;
    var minY = points[0].y;
    var maxY = minY;
    for (var i = 1; i < points.length; i++) {
      if (points[i].x < minX) minX = points[i].x;
      if (points[i].x > maxX) maxX = points[i].x;
      if (points[i].y < minY) minY = points[i].y;
      if (points[i].y > maxY) maxY = points[i].y;
    }
    if (maxX === minX && maxY === minY) {
      minX -= 200;
      maxX += 200;
      minY -= 200;
      maxY += 200;
    } else {
      var padX = Math.max(40, (maxX - minX) * 0.12);
      var padY = Math.max(40, (maxY - minY) * 0.12);
      minX -= padX;
      maxX += padX;
      minY -= padY;
      maxY += padY;
    }
    return { minX: minX, minY: minY, width: maxX - minX, height: maxY - minY };
  }

  function roadStatus(view, tripId) {
    if (view.live === 'unavailable') return null;
    if (view.map !== 'ready' && view.map !== 'no-stop') return null;
    if (typeof tripId !== 'string' || !tripId) return null;
    var seen = 0;
    var asked = false;
    for (var i = 0; i < view.board.departures.length && seen < 50; i++) {
      var id = view.board.departures[i].trip_id;
      if (typeof id !== 'string' || !id) continue;
      seen++;
      if (id === tripId) asked = true;
    }
    if (!asked) return null;
    for (var j = 0; j < view.buses.length; j++) {
      if (view.buses[j] && view.buses[j].trip_id === tripId) return true;
    }
    return false;
  }

  function selectedBus(view) {
    if (!view.selected) return null;
    for (var i = 0; i < view.buses.length; i++) {
      var bus = view.buses[i];
      if (bus && bus.trip_id === view.selected && hasPosition(bus)) return bus;
    }
    return null;
  }

  function captionFor(view) {
    var bus = selectedBus(view);
    if (!bus) return '';
    var near = bus.near_stop ? t('nearStop', { stop: bus.near_stop }) : t('notNearStop');
    return t('busCaption', { route: bus.route, bus: bus.bus_number, near: near, seen: clock(bus.seen_at, view.board.reference_time) });
  }

  function drawMap(svg, view) {
    var marks = [{ x: 0, y: 0, kind: 'stop', selected: false }];
    var count = 0;
    for (var i = 0; i < view.buses.length; i++) {
      var bus = view.buses[i];
      if (!hasPosition(bus)) continue;
      var point = project(view.place, bus.latitude, bus.longitude);
      point.kind = 'bus';
      point.selected = bus.trip_id === view.selected;
      marks.push(point);
      count++;
    }
    var box = frameOf(marks);
    var radius = Math.max(box.width, box.height) * 0.04;
    var markup = '';
    for (var j = 0; j < marks.length; j++) {
      var mark = marks[j];
      var cls = mark.kind === 'stop' ? 'stop' : (mark.selected ? 'bus selected' : 'bus');
      markup += '<circle class="' + cls + '" cx="' + mark.x + '" cy="' + mark.y + '" r="' + (mark.selected ? radius * 1.6 : radius) + '"></circle>';
    }
    svg.setAttribute('viewBox', box.minX + ' ' + box.minY + ' ' + box.width + ' ' + box.height);
    svg.setAttribute('aria-label', count === 1 ? t('oneBus') : t('manyBuses', { count: count }));
    svg.innerHTML = markup;
  }

  var state = {
    tools: false,
    input: null,
    generation: 0,
    theme: '',
    locale: '',
    view: { kind: 'loading' }
  };
  var nextId = 2;
  var calls = {};
  var flights = {};
  var watching = false;

  function field(patch, key, current) {
    return Object.prototype.hasOwnProperty.call(patch, key) ? patch[key] : current;
  }

  function patchBoard(patch) {
    var view = state.view;
    return {
      kind: 'board',
      board: field(patch, 'board', view.board),
      place: field(patch, 'place', view.place),
      buses: field(patch, 'buses', view.buses),
      live: field(patch, 'live', view.live),
      selected: field(patch, 'selected', view.selected),
      map: field(patch, 'map', view.map),
      refreshing: field(patch, 'refreshing', view.refreshing),
      refreshError: field(patch, 'refreshError', view.refreshError)
    };
  }

  function applyLanguage() {
    document.documentElement.lang = t('htmlLang');
    document.title = t('title');
    byId('refresh').textContent = t('refresh');
    var heads = document.querySelectorAll('thead th');
    ['route', 'destination', 'departs', 'status', 'platform'].forEach(function (key, i) { heads[i].textContent = t(key); });
    byId('empty').textContent = t('noDepartures');
    byId('alerts').setAttribute('aria-label', t('alertsLabel'));
    byId('where').textContent = t('whereBuses');
  }

  function render() {
    if (state.theme) document.documentElement.style.colorScheme = state.theme;
    applyLanguage();
    var message = byId('message');
    var board = byId('board');
    var view = state.view;
    if (view.kind !== 'board') {
      message.hidden = false;
      message.className = view.kind === 'message' && view.error ? 'error' : '';
      message.textContent = view.kind === 'message' ? view.text : t('loading');
      board.hidden = true;
      return;
    }
    var focusedTrip = '';
    var active = document.activeElement;
    if (active && active.closest) {
      var focusedRow = active.closest('tr');
      if (focusedRow && focusedRow.parentNode === byId('rows')) focusedTrip = focusedRow.getAttribute('data-trip') || '';
    }
    var data = view.board;
    var some = data.departures.length > 0;
    var platforms = data.departures.some(function (departure) { return departure.platform !== null; });
    byId('stop').textContent = data.stop_name + ' (' + data.stop_code + ')';
    byId('from').textContent = t('minutesCountedFrom', { time: clock(data.reference_time, '') });
    var refresh = byId('refresh');
    refresh.hidden = !state.tools;
    refresh.disabled = view.refreshing;
    refresh.setAttribute('aria-busy', view.refreshing ? 'true' : 'false');
    var refreshError = byId('refresh-error');
    refreshError.textContent = view.refreshError || '';
    refreshError.hidden = !view.refreshError;
    byId('platform').hidden = !platforms;
    byId('rows').replaceChildren.apply(byId('rows'), data.departures.map(function (departure) {
      return row(departure, data.reference_time, platforms, departure.trip_id === view.selected, roadStatus(view, departure.trip_id) === false);
    }));
    if (focusedTrip) {
      var kids = byId('rows').children;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].getAttribute('data-trip') === focusedTrip) kids[i].focus();
      }
    }
    document.querySelector('table').hidden = !some;
    byId('empty').hidden = some;
    byId('alerts').replaceChildren.apply(byId('alerts'), data.service_alerts.map(function (alert) {
      return element('details', '', [element('summary', '', [t('alert', { header: alert.header })]), element('p', '', [alert.description])]);
    }));
    byId('alerts').hidden = data.service_alerts.length === 0;
    byId('notes').textContent = data.note + (data.alert_check.status === 'checked' ? '' : t('alertsUnchecked'));
    var note = MAP_NOTE[view.map] ? t(MAP_NOTE[view.map]) : '';
    byId('map-note').textContent = note;
    byId('map-note').hidden = !note;
    var caption = captionFor(view);
    byId('map-caption').textContent = caption;
    byId('map-caption').hidden = !caption;
    var svg = byId('map');
    if (view.map === 'ready' && view.place) {
      drawMap(svg, view);
      svg.removeAttribute('hidden');
    } else {
      svg.setAttribute('hidden', '');
      svg.replaceChildren();
      svg.setAttribute('aria-label', t('noBuses'));
    }
    message.hidden = true;
    board.hidden = false;
  }

  // MCP Apps: JSON-RPC 2.0 with the host over postMessage, protocol version 2026-01-26.
  var INITIALIZE_ID = 1;
  function send(message) { window.parent.postMessage(Object.assign({ jsonrpc: '2.0' }, message), '*'); }
  function reportSize() {
    send({ method: 'ui/notifications/size-changed', params: { width: window.innerWidth, height: Math.ceil(document.documentElement.getBoundingClientRect().height) } });
  }
  function sendCall(name, args) {
    var id = nextId++;
    calls[id] = { name: name, generation: state.generation };
    send({ id: id, method: 'tools/call', params: { name: name, arguments: args } });
  }
  function tripIds(board) {
    var ids = [];
    for (var i = 0; i < board.departures.length && ids.length < 50; i++) {
      var id = board.departures[i].trip_id;
      if (typeof id === 'string' && id) ids.push(id);
    }
    return ids;
  }
  function beginMap() {
    if (state.view.kind !== 'board') return;
    var generation = state.generation;
    if (flights[generation]) return;
    var board = state.view.board;
    flights[generation] = {};
    sendCall('find_stop', { query: board.stop_code, limit: 1 });
    var ids = tripIds(board);
    if (ids.length) sendCall('live_buses', { trip_ids: ids });
    else flights[generation].buses = { ok: true, buses: [], live: 'checked' };
  }
  function syncMap() {
    if (state.view.kind === 'board' && state.tools) {
      if (state.view.map === 'unsupported') state.view = patchBoard({ map: 'pending' });
      beginMap();
    }
    render();
  }
  function showMessage(text, isError) {
    state.view = { kind: 'message', text: text, error: isError };
    render();
  }
  function showBoard(board) {
    state.generation += 1;
    state.view = {
      kind: 'board',
      board: board,
      place: null,
      buses: [],
      live: null,
      selected: null,
      map: state.tools ? 'pending' : 'unsupported',
      refreshing: false,
      refreshError: null
    };
    syncMap();
  }
  function readPlace(content, stopCode) {
    if (!content || !Array.isArray(content.stops)) return { ok: false };
    if (!content.stops.length) return { ok: true, place: null };
    var stop = content.stops[0];
    for (var i = 0; i < content.stops.length; i++) {
      if (content.stops[i] && content.stops[i].stop_code === stopCode) {
        stop = content.stops[i];
        break;
      }
    }
    if (!stop || typeof stop.latitude !== 'number' || typeof stop.longitude !== 'number') return { ok: true, place: null };
    return { ok: true, place: { latitude: stop.latitude, longitude: stop.longitude, name: typeof stop.name === 'string' ? stop.name : stopCode } };
  }
  function readBuses(content) {
    if (!content || !Array.isArray(content.buses)) return { ok: false };
    var live = content.live_check && content.live_check.status === 'unavailable' ? 'unavailable' : 'checked';
    return { ok: true, buses: content.buses, live: live };
  }
  function callFailed(message) {
    return !!(message.error || !message.result || message.result.isError === true);
  }
  function failureText(message) {
    var text = message.result ? textOf(message.result) : '';
    if (!text && message.error && typeof message.error.message === 'string') text = message.error.message;
    return text || t('refreshFailed');
  }
  function settle(generation) {
    var flight = flights[generation];
    if (!flight || !flight.place || !flight.buses || flight.applied) return;
    if (generation !== state.generation || state.view.kind !== 'board') return;
    flight.applied = true;
    var place = flight.place;
    var buses = flight.buses;
    state.view = patchBoard({
      place: place.ok && place.place ? place.place : null,
      buses: buses.ok ? buses.buses : [],
      live: buses.ok ? buses.live : null,
      map: !place.ok || !buses.ok ? 'failed' : place.place ? 'ready' : 'no-stop'
    });
    render();
  }
  function applyRefresh(message) {
    if (callFailed(message) || !isBoard(message.result.structuredContent)) {
      state.view = patchBoard({ refreshing: false, refreshError: failureText(message) });
      render();
      return;
    }
    showBoard(message.result.structuredContent);
  }
  function onCallResult(message) {
    var call = calls[message.id];
    if (!call) return;
    delete calls[message.id];
    if (call.generation !== state.generation || state.view.kind !== 'board') return;
    if (call.name === 'next_departures') return applyRefresh(message);
    var flight = flights[call.generation];
    if (!flight || flight.applied) return;
    if (call.name === 'find_stop') flight.place = callFailed(message) ? { ok: false } : readPlace(message.result.structuredContent, state.view.board.stop_code);
    if (call.name === 'live_buses') flight.buses = callFailed(message) ? { ok: false } : readBuses(message.result.structuredContent);
    settle(call.generation);
  }
  function onInitialize(result) {
    var caps = result.hostCapabilities;
    state.tools = !!(caps && caps.serverTools !== null && typeof caps.serverTools === 'object');
    if (result.hostContext && result.hostContext.theme) state.theme = result.hostContext.theme;
    if (result.hostContext && typeof result.hostContext.locale === 'string') state.locale = result.hostContext.locale;
    send({ method: 'ui/notifications/initialized' });
    syncMap();
    if (!watching && typeof ResizeObserver === 'function') {
      watching = true;
      new ResizeObserver(reportSize).observe(document.documentElement);
    }
  }
  function onToolInput(params) {
    var args = params && params.arguments;
    state.input = args && typeof args === 'object' && !Array.isArray(args) ? args : null;
  }
  function onToolResult(result) {
    result = result || {};
    if (!result.isError && isBoard(result.structuredContent)) showBoard(result.structuredContent);
    else showMessage(textOf(result) || t('loadFailed'), result.isError === true);
  }
  function choose(tripId) {
    if (state.view.kind !== 'board' || !tripId) return;
    state.view = patchBoard({ selected: state.view.selected === tripId ? null : tripId });
    render();
  }
  function onRefreshClick() {
    if (state.view.kind !== 'board' || !state.tools || state.view.refreshing) return;
    var board = state.view.board;
    state.view = patchBoard({ refreshing: true, refreshError: null });
    render();
    var args = state.input;
    if (!args) args = { stop_code: board.stop_code, limit: Math.min(50, Math.max(board.departures.length, 5)) };
    if (!args.language && language() === 'fr') args = Object.assign({}, args, { language: 'fr' });
    sendCall('next_departures', args);
  }

  byId('rows').addEventListener('click', function (event) {
    var rowNode = event.target.closest ? event.target.closest('tr') : null;
    if (!rowNode || rowNode.parentNode !== byId('rows')) return;
    choose(rowNode.getAttribute('data-trip'));
  });
  byId('rows').addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    var rowNode = event.target.closest ? event.target.closest('tr') : null;
    if (!rowNode || rowNode.parentNode !== byId('rows')) return;
    event.preventDefault();
    choose(rowNode.getAttribute('data-trip'));
  });
  byId('refresh').addEventListener('click', onRefreshClick);

  window.addEventListener('message', function (event) {
    var message = event.data;
    if (event.source !== window.parent || !message || message.jsonrpc !== '2.0') return;
    if (message.method === undefined || message.method === null) {
      if (message.id === INITIALIZE_ID) {
        if (message.result) onInitialize(message.result);
        return;
      }
      if (typeof message.id === 'number') onCallResult(message);
      return;
    }
    if (message.method === 'ui/notifications/tool-result') onToolResult(message.params);
    else if (message.method === 'ui/notifications/tool-input') onToolInput(message.params);
    else if (message.method === 'ui/notifications/tool-cancelled') showMessage(t('cancelledRequest'), false);
    else if (message.method === 'ottawamcp/host-map') {
      var mapSection = byId('where');
      if (mapSection && mapSection.parentElement) mapSection.parentElement.hidden = true;
    } else if (message.method === 'ui/notifications/host-context-changed') {
      if (message.params && message.params.theme) state.theme = message.params.theme;
      if (message.params && typeof message.params.locale === 'string') state.locale = message.params.locale;
      render();
    } else if (message.id !== undefined) {
      if (message.method === 'ping' || message.method === 'ui/resource-teardown') send({ id: message.id, result: {} });
      else send({ id: message.id, error: { code: -32601, message: 'Method not found' } });
    }
  });
  render();
  send({ id: INITIALIZE_ID, method: 'ui/initialize', params: { appInfo: { name: 'ottawamcp-next-departures', version: '0.1.0' }, appCapabilities: {}, protocolVersion: '2026-01-26' } });
})();
</script>
</body>
</html>
`;
