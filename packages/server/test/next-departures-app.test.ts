import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { nextDeparturesAppHtml } from '../src/tools/next-departures-app.ts';
import { BOARD_COPY } from '../src/tools/next-departures-copy.ts';

type Rpc = {
  id?: number;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown> };
};

type Frame = Window & {
  parent: Frame;
  MessageEvent: new (type: string, init?: { data?: unknown; source?: unknown }) => Event;
};

const INPUT = { stop_code: '1234', limit: 2 };
const CHECKED = { status: 'checked', as_of: '2026-12-18T08:00:00-05:00' };

function departure(fields: Record<string, unknown>) {
  return {
    mode: 'bus',
    headsign: 'Rockcliffe',
    departure_time: '2026-12-18T08:04:00-05:00',
    scheduled_time: '2026-12-18T08:04:00-05:00',
    minutes_away: 4,
    platform: null,
    ...fields,
  };
}

function board(departures: Record<string, unknown>[]) {
  return {
    stop_name: 'Bank / Rideau',
    stop_code: '1234',
    reference_time: '2026-12-18T08:00:00-05:00',
    live_check: CHECKED,
    alert_check: CHECKED,
    service_alerts: [],
    note: 'Predicted times can change.',
    departures,
  };
}

const TWO_DEPARTURES = [
  departure({ route: '95', status: 'predicted', platform: 'A', trip_id: 't-95' }),
  departure({
    route: '44',
    status: 'cancelled',
    headsign: 'Carleton',
    departure_time: '2026-12-18T08:12:00-05:00',
    scheduled_time: '2026-12-18T08:12:00-05:00',
    minutes_away: 12,
    trip_id: 't-44',
  }),
];

function deliver(frame: Frame, data: unknown) {
  frame.dispatchEvent(new frame.MessageEvent('message', { data, source: frame.parent }));
}

async function loadPage() {
  const host = new Window({
    settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true },
  });
  const messages: Rpc[] = [];
  const iframe = host.document.createElement('iframe');
  host.document.body.appendChild(iframe);
  iframe.srcdoc = nextDeparturesAppHtml;
  const frame = iframe.contentWindow as Frame | null;
  if (!frame || frame.parent === frame) throw new Error('iframe parent is the page itself');
  frame.parent.addEventListener('message', (event) => {
    messages.push((event as unknown as MessageEvent).data as Rpc);
  });
  await host.happyDOM.waitUntilComplete();
  return { host, frame, messages };
}

function toolCalls(messages: Rpc[], name?: string) {
  return messages.filter((message) => message.method === 'tools/call' && (name === undefined || message.params?.name === name));
}

/** postMessage clones arguments into the iframe's realm, so compare their JSON, not their prototypes. */
function argsOf(call: Rpc | undefined) {
  return JSON.parse(JSON.stringify(call?.params?.arguments ?? null)) as Record<string, unknown> | null;
}

/** happy-dom types elements as `Element`, which has neither `hidden` nor `click`. The page uses both. */
type Shown = {
  hidden: boolean;
  textContent: string | null;
  click: () => void;
  getAttribute: (name: string) => string | null;
  hasAttribute: (name: string) => boolean;
};

function element(frame: Frame, id: string): Shown | null {
  return frame.document.getElementById(id) as Shown | null;
}

function routeRow(frame: Frame, route: string): Shown | undefined {
  return [...frame.document.querySelectorAll('tbody tr')].find((row) => row.querySelector('.route')?.textContent === route) as Shown | undefined;
}

function routes(frame: Frame) {
  return [...frame.document.querySelectorAll('.route')].map((node) => node.textContent);
}

test('the board lists both routes, maps the bus, and refreshes from the stored input', async () => {
  const page = await loadPage();
  try {
    assert.notEqual(page.frame.parent, page.frame);
    assert.equal(page.frame.parent, page.host);
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: { serverTools: {} } } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: INPUT } });
    deliver(page.frame, {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { structuredContent: board([...TWO_DEPARTURES, departure({ route: '1', mode: 'o-train', status: 'scheduled', trip_id: 't-1' })]) },
    });
    await page.host.happyDOM.waitUntilComplete();

    assert.deepEqual(routes(page.frame), ['95', '44', '1']);
    assert.equal(element(page.frame, 'empty')?.hidden, true);
    assert.equal(page.frame.document.querySelector('h2')?.textContent, 'Where the buses are');
    const find = toolCalls(page.messages, 'find_stop')[0];
    const live = toolCalls(page.messages, 'live_buses')[0];
    assert.ok(find && live);
    assert.deepEqual(argsOf(find), { query: '1234', limit: 1 });
    assert.deepEqual(argsOf(live), { trip_ids: ['t-95', 't-44', 't-1'] });
    assert.ok((find.id ?? 0) >= 2 && (live.id ?? 0) >= 2);

    deliver(page.frame, {
      jsonrpc: '2.0',
      id: find.id,
      result: {
        structuredContent: {
          stops: [{ stop_code: '1234', name: 'BANK / RIDEAU', latitude: 45.42, longitude: -75.7 }],
        },
      },
    });
    deliver(page.frame, {
      jsonrpc: '2.0',
      id: live.id,
      result: {
        structuredContent: {
          buses: [
            {
              trip_id: 't-95',
              bus_number: '4521',
              route: '95',
              headsign: 'Rockcliffe',
              latitude: 45.421,
              longitude: -75.701,
              bearing: 180,
              near_stop: 'BANK / RIDEAU',
              seen_at: '2026-12-18T07:59:30-05:00',
            },
          ],
        },
      },
    });

    const svg = page.frame.document.querySelector('svg');
    const stop = svg?.querySelector('.stop');
    const bus = svg?.querySelector('.bus');
    assert.equal(svg?.getAttribute('role'), 'img');
    assert.equal(svg?.hasAttribute('hidden'), false);
    assert.match(svg?.getAttribute('aria-label') ?? '', /1 bus/);
    assert.ok(stop && bus);
    assert.equal(svg?.querySelectorAll('.bus').length, 1);
    assert.ok(Number(bus?.getAttribute('cy')) < Number(stop?.getAttribute('cy')));
    assert.match(routeRow(page.frame, '44')?.textContent ?? '', /Not on the road/);
    assert.doesNotMatch(routeRow(page.frame, '95')?.textContent ?? '', /Not on the road/);
    assert.match(routeRow(page.frame, '1')?.textContent ?? '', /Scheduled(?!.*Not on the road)/);

    routeRow(page.frame, '95')?.click();
    assert.equal(routeRow(page.frame, '95')?.getAttribute('aria-current'), 'true');
    const caption = element(page.frame, 'map-caption')?.textContent ?? '';
    assert.equal(caption.includes('4521'), true);
    assert.equal(caption.includes('95'), true);
    assert.equal(caption.includes('BANK / RIDEAU'), true);
    assert.equal(caption.includes('07:59'), true, caption);
    routeRow(page.frame, '95')?.click();
    assert.equal(routeRow(page.frame, '95')?.hasAttribute('aria-current'), false);
    assert.equal((element(page.frame, 'map-caption')?.textContent ?? '').includes('4521'), false);

    const refresh = page.frame.document.querySelector('button') as Shown | null;
    assert.equal(refresh?.textContent, 'Refresh');
    refresh?.click();
    assert.equal(refresh?.getAttribute('aria-busy'), 'true');
    assert.equal(element(page.frame, 'board')?.hidden, false);
    await page.host.happyDOM.waitUntilComplete();
    const again = toolCalls(page.messages, 'next_departures');
    assert.equal(again.length, 1);
    assert.deepEqual(argsOf(again[0]), INPUT);
    assert.equal(Object.hasOwn(argsOf(again[0]) ?? {}, 'at'), false);
    deliver(page.frame, {
      jsonrpc: '2.0',
      id: again[0]?.id,
      result: {
        structuredContent: board([
          departure({ route: '11', status: 'scheduled', headsign: 'Bayshore', trip_id: 't-11', minutes_away: 6 }),
        ]),
      },
    });
    assert.deepEqual(routes(page.frame), ['11']);
    assert.equal(refresh?.getAttribute('aria-busy'), 'false');
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('without server tools the table stays and no tool is called', async () => {
  const page = await loadPage();
  try {
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: {} } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: INPUT } });
    deliver(page.frame, {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { structuredContent: board(TWO_DEPARTURES) },
    });
    await page.host.happyDOM.waitUntilComplete();
    assert.deepEqual(routes(page.frame), ['95', '44']);
    assert.equal((page.frame.document.querySelector('table') as Shown | null)?.hidden, false);
    assert.equal(toolCalls(page.messages).length, 0);
    assert.match(element(page.frame, 'map-note')?.textContent ?? '', /cannot ask the server for bus positions/);
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('unavailable live positions are not described as off the road', async () => {
  const page = await loadPage();
  try {
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: { serverTools: {} } } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: INPUT } });
    deliver(page.frame, {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { structuredContent: board([departure({ route: '95', status: 'scheduled', trip_id: 't-95' })]) },
    });
    await page.host.happyDOM.waitUntilComplete();
    const find = toolCalls(page.messages, 'find_stop')[0];
    const live = toolCalls(page.messages, 'live_buses')[0];
    deliver(page.frame, { jsonrpc: '2.0', id: find?.id, result: { structuredContent: { stops: [{ stop_code: '1234', name: 'BANK / RIDEAU', latitude: 45.42, longitude: -75.7 }] } } });
    deliver(page.frame, {
      jsonrpc: '2.0',
      id: live?.id,
      result: { structuredContent: { live_check: { status: 'unavailable', reason: 'No key' }, total: 0, buses: [] } },
    });
    assert.doesNotMatch(routeRow(page.frame, '95')?.textContent ?? '', /Not on the road/);
    assert.equal(page.frame.document.querySelectorAll('.stop').length, 1);
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('an error result shows the text and hides the board', async () => {
  const page = await loadPage();
  try {
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: {} } });
    deliver(page.frame, {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { structuredContent: board(TWO_DEPARTURES) },
    });
    assert.equal(element(page.frame, 'board')?.hidden, false);
    deliver(page.frame, {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { isError: true, content: [{ type: 'text', text: 'No OC Transpo stop has code 9999.' }] },
    });
    assert.equal(element(page.frame, 'message')?.textContent, 'No OC Transpo stop has code 9999.');
    assert.equal(element(page.frame, 'message')?.hidden, false);
    assert.equal(element(page.frame, 'board')?.hidden, true);
  } finally {
    await page.host.happyDOM.abort();
  }
});

async function frenchBoard(host: Record<string, unknown>, input?: Record<string, unknown>) {
  const page = await loadPage();
  deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: { serverTools: {} }, hostContext: host } });
  if (input) deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: input } });
  deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: board(TWO_DEPARTURES) } });
  await page.host.happyDOM.waitUntilComplete();
  return page;
}

function frenchText(frame: Frame) {
  return (frame.document.querySelector('main')?.textContent ?? '').replace(/\s+/g, ' ');
}

test('the board speaks French when the tool was called with language "fr", and keeps stop and headsign as they are', async () => {
  const page = await frenchBoard({}, { ...INPUT, language: 'fr' });
  try {
    const text = frenchText(page.frame);
    for (const word of ['Où sont les bus', 'Actualiser', 'Ligne', 'Destination', 'Départ', 'Annulé', 'En temps réel', 'Minutes comptées à partir de ven. 18 déc., 8 h 00, heure d’Ottawa']) {
      assert.ok(text.includes(word), word);
    }
    for (const word of ['Where the buses', 'Refresh', 'Cancelled', 'Minutes counted']) assert.ok(!text.includes(word), word);
    assert.ok(text.includes('Bank / Rideau (1234)'));
    assert.ok(text.includes('Rockcliffe') && text.includes('Carleton'));
    assert.equal(page.frame.document.documentElement.lang, 'fr-CA');
    assert.equal(page.frame.document.title, 'Prochains départs');
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('the board speaks French when the host says its locale is French and the call named no language', async () => {
  const page = await frenchBoard({ locale: 'fr-CA' }, INPUT);
  try {
    assert.ok(frenchText(page.frame).includes('Actualiser'));
    (page.frame.document.querySelector('button') as unknown as Shown).click();
    await page.host.happyDOM.waitUntilComplete();
    assert.deepEqual(argsOf(toolCalls(page.messages, 'next_departures')[0]), { ...INPUT, language: 'fr' });
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('an explicit language beats the host locale, and no signal means English', async () => {
  const asked = await frenchBoard({ locale: 'fr-CA' }, { ...INPUT, language: 'en' });
  const none = await frenchBoard({ locale: 'en-US' }, INPUT);
  try {
    assert.ok(frenchText(asked.frame).includes('Refresh'));
    assert.ok(frenchText(none.frame).includes('Refresh'));
    assert.equal(none.frame.document.documentElement.lang, 'en');
  } finally {
    await asked.host.happyDOM.abort();
    await none.host.happyDOM.abort();
  }
});

test('a locale change from the host switches the board to French', async () => {
  const page = await frenchBoard({}, INPUT);
  try {
    assert.ok(frenchText(page.frame).includes('Refresh'));
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { locale: 'fr' } });
    assert.ok(frenchText(page.frame).includes('Actualiser'));
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('a bus that has not started shows its state and the clock time instead of a countdown, and a stuck bus is marked', async () => {
  const rows = [
    departure({ route: '95', status: 'predicted', trip_id: 't-95', minutes_away: 7, bus_notice: { state: 'waiting_to_start' } }),
    departure({ route: '44', status: 'scheduled', trip_id: 't-44', minutes_away: 8, bus_notice: { state: 'no_bus_yet' } }),
    departure({ route: '11', status: 'predicted', trip_id: 't-11', minutes_away: 9, bus_notice: { state: 'stuck', stopped_minutes: 6 } }),
  ];
  const shown = async (input: Record<string, unknown>) => {
    const page = await loadPage();
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: {} } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: input } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: board(rows) } });
    await page.host.happyDOM.waitUntilComplete();
    const text = (route: string) => [...page.frame.document.querySelectorAll(`tr[data-trip="t-${route}"] td`)].map((cell) => cell.textContent);
    const result = { waiting: text('95'), none: text('44'), stuck: text('11') };
    await page.host.happyDOM.abort();
    return result;
  };
  const english = await shown(INPUT);
  assert.deepEqual(english.waiting.slice(2), ['08:04', 'Waiting for bus to start']);
  assert.deepEqual(english.none.slice(2), ['08:04', 'No bus reporting yet']);
  assert.deepEqual(english.stuck.slice(2), ['9 min08:04', 'Live, on timeMay be stuck, not moved in 6 min']);
  const french = await shown({ ...INPUT, language: 'fr' });
  assert.deepEqual([french.waiting[3], french.none[3], french.stuck[3]], [
    'En attente du départ du bus',
    'Aucun bus signalé pour l’instant',
    'En temps réel, à l’heurePeut-être coincé, immobile depuis 6 min',
  ]);
});

test('a trip with no bus yet says so once, not also that it is not on the road', async () => {
  const page = await loadPage();
  try {
    const rows = [departure({ route: '44', status: 'scheduled', trip_id: 't-44', bus_notice: { state: 'no_bus_yet' } })];
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: { serverTools: {} } } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: board(rows) } });
    await page.host.happyDOM.waitUntilComplete();
    const [find, live] = [toolCalls(page.messages, 'find_stop')[0], toolCalls(page.messages, 'live_buses')[0]];
    assert.ok(find && live);
    const stops = [{ stop_code: '1234', name: 'BANK / RIDEAU', latitude: 45.42, longitude: -75.7 }];
    deliver(page.frame, { jsonrpc: '2.0', id: find.id, result: { structuredContent: { stops } } });
    deliver(page.frame, { jsonrpc: '2.0', id: live.id, result: { structuredContent: { buses: [] } } });
    const text = routeRow(page.frame, '44')?.textContent ?? '';
    assert.match(text, /No bus reporting yet/);
    assert.doesNotMatch(text, /Not on the road/);
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('the board map says no bus is reporting only when a checked feed has none for a listed bus trip', async () => {
  const note = async (rows: Record<string, unknown>[], live: Record<string, unknown>) => {
    const page = await loadPage();
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: { serverTools: {} } } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: board(rows) } });
    await page.host.happyDOM.waitUntilComplete();
    const [find, asked] = [toolCalls(page.messages, 'find_stop')[0], toolCalls(page.messages, 'live_buses')[0]];
    assert.ok(find && asked);
    const stops = [{ stop_code: '1234', name: 'BANK / RIDEAU', latitude: 45.42, longitude: -75.7 }];
    deliver(page.frame, { jsonrpc: '2.0', id: find.id, result: { structuredContent: { stops } } });
    deliver(page.frame, { jsonrpc: '2.0', id: asked.id, result: { structuredContent: live } });
    const text = page.frame.document.getElementById('map-note')?.textContent ?? '';
    await page.host.happyDOM.abort();
    return text;
  };
  const bus = departure({ route: '95', status: 'predicted', trip_id: 't-95' });
  const train = departure({ route: '1', mode: 'o-train', status: 'scheduled', trip_id: 't-1' });
  const position = { trip_id: 't-95', route: '95', bus_number: '4601', latitude: 45.43, longitude: -75.69, seen_at: '2026-12-18T08:00:00-05:00', near_stop: null };
  assert.equal(await note([bus], { buses: [], live_check: CHECKED }), 'No bus is reporting its position yet');
  assert.equal(await note([bus], { buses: [position], live_check: CHECKED }), '');
  assert.equal(await note([train], { buses: [], live_check: CHECKED }), '');
  assert.equal(await note([bus], { buses: [], live_check: { status: 'unavailable', reason: 'no answer' } }), '');
});

test('the French dictionary has every English key, every placeholder, and no blank value', () => {
  assert.deepEqual(Object.keys(BOARD_COPY.fr).sort(), Object.keys(BOARD_COPY.en).sort());
  const placeholders = (text: string) => (text.match(/\{[A-Za-z]+\}/g) ?? []).sort().join();
  for (const key of Object.keys(BOARD_COPY.en) as (keyof typeof BOARD_COPY.en)[]) {
    assert.notEqual(BOARD_COPY.fr[key].trim(), '', key);
    if (key !== 'clock') assert.equal(placeholders(BOARD_COPY.fr[key]), placeholders(BOARD_COPY.en[key]), key);
  }
});

test('every dictionary key is used by the page', () => {
  const unused = Object.keys(BOARD_COPY.en).filter((key) => !nextDeparturesAppHtml.includes(`'${key}'`) && !nextDeparturesAppHtml.includes(`E.${key}`));
  assert.deepEqual(unused.filter((key) => !['htmlLang', 'minutes', 'noBuses'].includes(key)), []);
});

test('refresh clamps fallback limit to 50 when cancelled rows push departures past 50', async () => {
  const page = await loadPage();
  try {
    const many = Array.from({ length: 55 }, (_, i) => departure({ route: '95', status: i < 5 ? 'cancelled' : 'predicted', trip_id: `t-${i}` }));
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: { serverTools: {} } } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: board(many) } });
    await page.host.happyDOM.waitUntilComplete();
    element(page.frame, 'refresh')?.click();
    await page.host.happyDOM.waitUntilComplete();
    const call = toolCalls(page.messages, 'next_departures').at(-1);
    assert.equal(argsOf(call)?.limit, 50);
  } finally {
    await page.host.happyDOM.abort();
  }
});

test('a trip not due to start yet is not said to be on time, live or off the road, and a predicted delay still shows', async () => {
  const rows = [
    departure({ route: '95', status: 'predicted', trip_id: 't-95', before_start_time: true }),
    departure({ route: '44', status: 'predicted', trip_id: 't-44', before_start_time: true, departure_time: '2026-12-18T08:08:00-05:00' }),
    departure({ route: '11', status: 'scheduled', trip_id: 't-11', before_start_time: true }),
    departure({ route: '12', status: 'predicted', trip_id: 't-12', before_start_time: false }),
    departure({ route: '14', status: 'predicted', trip_id: 't-14', due_to_start: true }),
  ];
  const shown = async (language: string) => {
    const page = await loadPage();
    deliver(page.frame, { jsonrpc: '2.0', id: 1, result: { hostCapabilities: { serverTools: {} } } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: { ...INPUT, language } } });
    deliver(page.frame, { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: board(rows) } });
    await page.host.happyDOM.waitUntilComplete();
    const [find, live] = [toolCalls(page.messages, 'find_stop')[0], toolCalls(page.messages, 'live_buses')[0]];
    assert.ok(find && live);
    const stops = [{ stop_code: '1234', name: 'BANK / RIDEAU', latitude: 45.42, longitude: -75.7 }];
    deliver(page.frame, { jsonrpc: '2.0', id: find.id, result: { structuredContent: { stops } } });
    deliver(page.frame, { jsonrpc: '2.0', id: live.id, result: { structuredContent: { buses: [] } } });
    const status = ['95', '44', '11', '12', '14'].map((route) => page.frame.document.querySelectorAll(`tr[data-trip="t-${route}"] td`)[3]?.textContent);
    await page.host.happyDOM.abort();
    return status;
  };
  assert.deepEqual(await shown('en'), ['Not started yet', 'Not started yet, expected 4 min late', 'Scheduled', 'Live, on timeNot on the road', 'Due to start']);
  assert.deepEqual((await shown('fr')).slice(0, 2), ['Pas encore parti', 'Pas encore parti, 4 min de retard prévu']);
});
