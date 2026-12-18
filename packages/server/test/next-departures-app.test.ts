import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { nextDeparturesAppHtml } from '../src/tools/next-departures-app.ts';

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
      params: { structuredContent: board(TWO_DEPARTURES) },
    });
    await page.host.happyDOM.waitUntilComplete();

    assert.deepEqual(routes(page.frame), ['95', '44']);
    assert.equal(element(page.frame, 'empty')?.hidden, true);
    assert.equal(page.frame.document.querySelector('h2')?.textContent, 'Where the buses are');
    const find = toolCalls(page.messages, 'find_stop')[0];
    const live = toolCalls(page.messages, 'live_buses')[0];
    assert.ok(find && live);
    assert.deepEqual(argsOf(find), { query: '1234', limit: 1 });
    assert.deepEqual(argsOf(live), { trip_ids: ['t-95', 't-44'] });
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
