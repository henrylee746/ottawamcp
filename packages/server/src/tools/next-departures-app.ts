export const NEXT_DEPARTURES_APP_URI = 'ui://ottawamcp/next-departures.html';

/**
 * The departures board that MCP Apps clients show for `next_departures`, drawn from its `NextDeparturesResult`.
 * A string, not a file, because Next.js bundles this package and would leave a file behind. The script speaks the
 * MCP Apps messages itself because inlining the ext-apps client would add 260 KB.
 */
export const nextDeparturesAppHtml = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Next departures</title>
<style>
  :root {
    color-scheme: light dark;
    --paper: light-dark(#ffffff, #14202c);
    --ink: light-dark(#14263a, #e9eef3);
    --quiet: light-dark(#46596c, #a9b8c6);
    --line: light-dark(#c3ced8, #33475a);
    --live: light-dark(#1d6b2f, #7fd492);
    --off: light-dark(#a3320b, #ff9d7a);
    --focus: light-dark(#0057b8, #7db8ff);
    font: 1rem/1.4 system-ui, sans-serif;
    color: var(--ink);
    background: var(--paper);
  }
  body { margin: 0; padding: 16px; }
  [hidden] { display: none !important; }
  h1 { margin: 0; font-size: 1.25rem; line-height: 1.25; }
  p { margin: 0; }
  .quiet { color: var(--quiet); font-size: 0.875rem; }
  #message { white-space: pre-line; overflow-wrap: anywhere; }
  #message.error { border-inline-start: 4px solid var(--off); padding-inline-start: 12px; }
  table { inline-size: 100%; margin-block: 12px; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { padding: 10px 12px 10px 0; text-align: start; vertical-align: top; border-block-end: 1px solid var(--line); }
  th:last-child, td:last-child { padding-inline-end: 0; }
  thead th { padding-block: 4px; color: var(--quiet); font-size: 0.8125rem; font-weight: 600; }
  .route { display: inline-block; min-inline-size: 2.25em; padding: 1px 6px; border-radius: 4px; color: #ffffff; background: #0057b8; font-weight: 700; text-align: center; box-sizing: border-box; white-space: nowrap; }
  .route.line-1 { background: #d30f1d; }
  .route.line-2 { background: #508128; }
  .route.line-4 { background: #0980a5; }
  .wait { display: block; font-weight: 700; }
  .live { color: var(--live); font-weight: 600; }
  .cancelled s { color: var(--quiet); }
  .cancelled .route s { color: inherit; }
  .off { color: var(--off); font-weight: 700; }
  details { border-block-end: 1px solid var(--line); padding-block: 8px; }
  details p { margin-block-start: 6px; }
  summary { cursor: pointer; font-weight: 600; }
  :focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  #empty, #notes { margin-block-start: 12px; }
  @media (width < 480px) {
    body { padding: 12px; }
    table { font-size: 0.875rem; }
    th, td { padding-inline-end: 8px; }
  }
</style>
</head>
<body>
<main>
  <p id="message" role="status">Loading departures…</p>
  <div id="board" hidden>
    <h1 id="stop"></h1>
    <p id="from" class="quiet"></p>
    <table aria-labelledby="stop">
      <thead>
        <tr><th scope="col">Route</th><th scope="col">Destination</th><th scope="col">Departs</th><th scope="col">Status</th><th scope="col" id="platform">Platform</th></tr>
      </thead>
      <tbody id="rows"></tbody>
    </table>
    <p id="empty" hidden>No upcoming departures.</p>
    <section id="alerts" aria-label="OC Transpo alerts"></section>
    <p id="notes" class="quiet"></p>
  </div>
</main>
<script>
(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };

  function element(tag, className, children) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    node.append.apply(node, children);
    return node;
  }

  // Times carry Ottawa's offset, so their own digits are Ottawa's clock whatever the reader's time zone.
  function clock(time, reference) {
    var text = time.slice(11, 16);
    if (time.slice(0, 10) === reference.slice(0, 10)) return text;
    var day = new Date(time.slice(0, 10) + 'T00:00Z').toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return day + ', ' + text;
  }

  function wait(minutes) {
    if (minutes < 1) return 'Now';
    if (minutes < 60) return minutes + ' min';
    if (minutes < 1440) return Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min';
    return Math.floor(minutes / 1440) + (minutes < 2880 ? ' day' : ' days');
  }

  function status(departure) {
    if (departure.status === 'cancelled') return element('span', 'off', ['Cancelled']);
    if (departure.status === 'scheduled') return element('span', '', ['Scheduled']);
    if (departure.status === 'extra') return element('span', 'live', ['Live, extra trip']);
    var minute = function (time) { return Math.floor(Date.parse(time) / 60000); };
    var late = minute(departure.departure_time) - minute(departure.scheduled_time);
    return element('span', 'live', [late === 0 ? 'Live, on time' : 'Live, ' + Math.abs(late) + ' min ' + (late > 0 ? 'late' : 'early')]);
  }

  function row(departure, reference, platforms) {
    var cancelled = departure.status === 'cancelled';
    var text = function (value) { return cancelled ? element('s', '', [value]) : value; };
    var line = departure.mode === 'o-train' ? ' line-' + departure.route : '';
    var cells = [
      element('td', '', [element('span', 'route' + line, [text(departure.route)])]),
      element('td', '', [text(departure.headsign === null ? 'Not given' : departure.headsign)]),
      element('td', '', [element('span', 'wait', [text(wait(departure.minutes_away))]), element('span', 'quiet', [text(clock(departure.departure_time, reference))])]),
      element('td', '', [status(departure)])
    ];
    if (platforms) cells.push(element('td', '', [departure.platform === null ? '' : text(departure.platform)]));
    return element('tr', cancelled ? 'cancelled' : '', cells);
  }

  function showMessage(text, isError) {
    byId('message').textContent = text;
    byId('message').className = isError ? 'error' : '';
    byId('message').hidden = false;
    byId('board').hidden = true;
  }

  function showBoard(board) {
    var some = board.departures.length > 0;
    var platforms = board.departures.some(function (departure) { return departure.platform !== null; });
    byId('stop').textContent = board.stop_name + ' (' + board.stop_code + ')';
    byId('from').textContent = 'Minutes counted from ' + clock(board.reference_time, '') + ', Ottawa time';
    byId('platform').hidden = !platforms;
    byId('rows').replaceChildren.apply(byId('rows'), board.departures.map(function (departure) { return row(departure, board.reference_time, platforms); }));
    document.querySelector('table').hidden = !some;
    byId('empty').hidden = some;
    byId('alerts').replaceChildren.apply(byId('alerts'), board.service_alerts.map(function (alert) {
      return element('details', '', [element('summary', '', ['Alert: ' + alert.header]), element('p', '', [alert.description])]);
    }));
    byId('alerts').hidden = board.service_alerts.length === 0;
    byId('notes').textContent = board.note + (board.alert_check.status === 'checked' ? '' : ' OC Transpo alerts could not be checked.');
    byId('message').hidden = true;
    byId('board').hidden = false;
  }

  function showResult(result) {
    if (!result.isError && result.structuredContent) return showBoard(result.structuredContent);
    var text = (result.content || []).filter(function (block) { return block.type === 'text'; }).map(function (block) { return block.text; }).join('\\n');
    showMessage(text || 'Departures could not be loaded.', result.isError === true);
  }

  // MCP Apps: JSON-RPC 2.0 with the host over postMessage, protocol version 2026-01-26.
  var INITIALIZE_ID = 1;
  function send(message) { window.parent.postMessage(Object.assign({ jsonrpc: '2.0' }, message), '*'); }
  function useContext(context) { if (context && context.theme) document.documentElement.style.colorScheme = context.theme; }
  function reportSize() {
    send({ method: 'ui/notifications/size-changed', params: { width: window.innerWidth, height: Math.ceil(document.documentElement.getBoundingClientRect().height) } });
  }

  window.addEventListener('message', function (event) {
    var message = event.data;
    if (event.source !== window.parent || !message || message.jsonrpc !== '2.0') return;
    if (message.method === undefined) {
      if (message.id !== INITIALIZE_ID || !message.result) return;
      useContext(message.result.hostContext);
      send({ method: 'ui/notifications/initialized' });
      new ResizeObserver(reportSize).observe(document.documentElement);
    } else if (message.method === 'ui/notifications/tool-result') showResult(message.params);
    else if (message.method === 'ui/notifications/tool-cancelled') showMessage('The departures request was cancelled.', false);
    else if (message.method === 'ui/notifications/host-context-changed') useContext(message.params);
    else if (message.id !== undefined) {
      if (message.method === 'ping' || message.method === 'ui/resource-teardown') send({ id: message.id, result: {} });
      else send({ id: message.id, error: { code: -32601, message: 'Method not found' } });
    }
  });
  send({ id: INITIALIZE_ID, method: 'ui/initialize', params: { appInfo: { name: 'ottawamcp-next-departures', version: '0.1.0' }, appCapabilities: {}, protocolVersion: '2026-01-26' } });
})();
</script>
</body>
</html>
`;
