import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { ToolError } from '../src/errors.ts';
import { createServiceAlertFeed, type FetchText } from '../src/live/service-alerts.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { createServerFactory } from '../src/server.ts';
import { serviceStatus, serviceStatusInput, serviceStatusOutput, serviceStatusText } from '../src/tools/service-status.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { buildFixtureDb, FIXTURES, fixtureSchedule } from './helpers.ts';

const SAVED = readFileSync(join(FIXTURES, 'service-alerts-en.xml'), 'utf8');
const NOW = Date.parse('2027-03-09T12:55:00Z');

const item = (id: number, title: string, routes: string, html: string) => `
<item><title><![CDATA[${title}]]></title><pubDate>Mon, 08 Mar 2027 06:15:00 EST</pubDate>
<category><![CDATA[${routes && `affectedRoutes-${routes}`}]]></category>
<link>https://www.octranspo.com/e/${id}</link><guid>https://www.octranspo.com/e/${id}</guid>
<description><![CDATA[March 08 2027 - ${html}]]></description></item>`;
const feedOf = (...items: string[]) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Live Updates</title>${items.join('')}</channel></rss>`;
const LINE_1 = item(900001, 'Line 1: R1 buses replace trains between Tunney’s Pasture and Blair', '', '<p>Until 2:00 pm, R1 buses replace O-Train Line 1 trains. Expect delays.</p>');
const SNOW = item(900002, 'Snow detour: Route 95', '95', '<p>Because of snow, route 95 is detoured off the hill on Rideau.</p>');
const WASHROOMS = item(900003, 'Public washrooms: Blair Station', '', '<p>The washrooms are closed.</p>');
const BOTH = item(900004, 'Detour: Routes 1 and 95 at Rideau', '1,95', '<p>Both routes are detoured.</p>');

const feed = (xml: string | Error) => {
  const fetchFeed: FetchText = async () => {
    if (xml instanceof Error) throw xml;
    return xml;
  };
  return createServiceAlertFeed(fetchFeed, () => NOW);
};
const read = (xml: string | Error) => feed(xml).alerts('en');

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

async function status(xml: string | Error, input: Record<string, unknown> = {}) {
  return serviceStatusOutput.parse(serviceStatus({ schedule, alerts: await read(xml) }, serviceStatusInput.parse(input)));
}

describe('service_status', () => {
  test('groups every active alert by route, once each, with route-less notices last', async () => {
    const result = await status(feedOf(LINE_1, SNOW, WASHROOMS, BOTH));
    assert.deepEqual(result.alert_check, { status: 'checked', as_of: '2027-03-09T07:55:00-05:00' });
    assert.deepEqual(result.alerts.map(({ id }) => id), ['900001', '900002', '900003', '900004']);
    assert.deepEqual(result.by_route, [
      { route: '1', alert_ids: ['900001', '900004'] },
      { route: '95', alert_ids: ['900002', '900004'] },
      { route: null, alert_ids: ['900003'] },
    ]);
    assert.equal(result.alerts[0]!.summary, 'Until 2:00 pm, R1 buses replace O-Train Line 1 trains.');
    assert.equal(result.alerts[0]!.kind, 'service');
    assert.equal(
      serviceStatusText(result),
      [
        '4 active OC Transpo alerts, as of 07:55:',
        'Route 1:',
        '- Line 1: R1 buses replace trains between Tunney’s Pasture and Blair. https://www.octranspo.com/e/900001',
        '- Detour: Routes 1 and 95 at Rideau. https://www.octranspo.com/e/900004',
        'Route 95:',
        '- Snow detour: Route 95. https://www.octranspo.com/e/900002',
        '- [900004] as above',
        'Other notices:',
        '- Public washrooms: Blair Station. https://www.octranspo.com/e/900003',
      ].join('\n'),
    );
  });

  test('reads the saved OC Transpo feed into groups that name each notice once', async () => {
    const result = await status(SAVED);
    assert.equal(result.alerts.length, 19);
    const route61 = result.by_route.find(({ route }) => route === '61')!;
    assert.ok(route61.alert_ids.includes('270415'));
    assert.deepEqual(result.by_route.map(({ route }) => route).filter((route) => route !== null), result.by_route.map(({ route }) => route).filter((route) => route !== null).sort((a, b) => Number(a) - Number(b)));
    assert.ok(result.alerts.every(({ summary }) => summary.length <= 161));
  });

  test('a route filter keeps that route’s alerts, gives their summary, and accepts "Line 1"', async () => {
    const xml = feedOf(LINE_1, SNOW, WASHROOMS, BOTH);
    for (const route of ['1', 'Line 1', 'O-Train 1']) {
      const result = await status(xml, { route });
      assert.equal(result.route, '1');
      assert.deepEqual(result.by_route, [{ route: '1', alert_ids: ['900001', '900004'] }]);
    }
    assert.equal(
      serviceStatusText(await status(xml, { route: '95' })),
      [
        '2 active OC Transpo alerts, as of 07:55:',
        'Route 95:',
        '- Snow detour: Route 95. Because of snow, route 95 is detoured off the hill on Rideau. https://www.octranspo.com/e/900002',
        '- Detour: Routes 1 and 95 at Rideau. Both routes are detoured. https://www.octranspo.com/e/900004',
      ].join('\n'),
    );
  });

  test('says a route has no active alerts, or none are active at all', async () => {
    assert.equal(serviceStatusText(await status(feedOf(SNOW), { route: '1' })), 'Route 1: no active OC Transpo alerts, as of 07:55.');
    assert.equal(serviceStatusText(await status(feedOf())), 'No active OC Transpo alerts, as of 07:55.');
    assert.deepEqual((await status(feedOf(SNOW), { route: '1' })).by_route, []);
  });

  test('says so when the alerts feed did not answer, without guessing that service is normal', async () => {
    for (const broken of [new Error('HTTP 503'), '<html>Maintenance</html>']) {
      const result = await status(broken, { route: '1' });
      assert.deepEqual(result.alert_check, { status: 'unavailable', reason: 'OC Transpo’s alerts feed did not answer.' });
      assert.equal(serviceStatusText(result), 'Service alerts are not available: OC Transpo’s alerts feed did not answer.');
    }
  });

  test('writes every sentence in French when asked, keeping OC Transpo’s own notice text', async () => {
    const xml = feedOf(LINE_1, SNOW, WASHROOMS, BOTH);
    assert.equal(
      serviceStatusText(await status(xml), 'fr'),
      [
        'Avis d’OC Transpo en vigueur : 4, à 07:55.',
        'Ligne 1 :',
        '- Line 1: R1 buses replace trains between Tunney’s Pasture and Blair. https://www.octranspo.com/e/900001',
        '- Detour: Routes 1 and 95 at Rideau. https://www.octranspo.com/e/900004',
        'Ligne 95 :',
        '- Snow detour: Route 95. https://www.octranspo.com/e/900002',
        '- [900004] déjà indiqué',
        'Autres avis :',
        '- Public washrooms: Blair Station. https://www.octranspo.com/e/900003',
      ].join('\n'),
    );
    assert.match(serviceStatusText(await status(feedOf(BOTH)), 'fr'), /^Ligne 95 : voir \[900004\] plus haut$/m);
    assert.equal(serviceStatusText(await status(feedOf(SNOW), { route: '1' }), 'fr'), 'Ligne 1 : aucun avis d’OC Transpo en vigueur à 07:55.');
    assert.equal(serviceStatusText(await status(feedOf()), 'fr'), 'Aucun avis d’OC Transpo en vigueur à 07:55.');
    assert.equal(
      serviceStatusText(await status(new Error('HTTP 503')), 'fr'),
      'Les avis de service ne sont pas disponibles : le flux d’avis d’OC Transpo n’a pas répondu ou n’est pas lu sur ce serveur.',
    );
  });

  test('a route that is not in the timetable is an error, not "no alerts"', async () => {
    const reading = await read(feedOf(SNOW));
    assert.throws(
      () => serviceStatus({ schedule, alerts: reading }, serviceStatusInput.parse({ route: '4242' })),
      (error) => error instanceof ToolError && error.code === 'UNKNOWN_ROUTE',
    );
  });

  test('normalizes route casing when matching alerts and truncates spaceless summaries', async () => {
    const r1Schedule: Schedule = {
      ...schedule,
      routes: [...schedule.routes, { route: 'R1', agency: 'oc-transpo', mode: 'bus', name: 'Replacement', headsigns: [] }],
    };
    const longToken = 'x'.repeat(240);
    const reading = await read(feedOf(item(900010, 'Detour on R1', 'R1', `<p>${longToken}</p>`)));
    const result = serviceStatus({ schedule: r1Schedule, alerts: reading }, serviceStatusInput.parse({ route: 'r1' }));
    assert.equal(result.route, 'R1');
    assert.equal(result.alerts.length, 1);
    assert.ok(result.alerts[0]!.summary.length <= 161);
  });
});

test('service_status is a read-only tool of the MCP server and answers over the protocol', async () => {
  const server = createServerFactory({
    dbPath: await buildFixtureDb(),
    traffic: createTrafficFeeds(async () => ({ events: [] })),
    alerts: feed(feedOf(LINE_1, SNOW)),
  })();
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'service-status-test', version: '0.0.0' });
  await Promise.all([server.connect(serverEnd), client.connect(clientEnd)]);
  try {
    const tool = (await client.listTools()).tools.find(({ name }) => name === 'service_status')!;
    assert.equal(tool.annotations?.readOnlyHint, true);
    assert.equal(tool.annotations?.openWorldHint, true);
    const result = await client.callTool({ name: 'service_status', arguments: { route: 'Line 1' } });
    assert.notEqual(result.isError, true);
    assert.match(JSON.stringify(result.content), /Line 1: R1 buses replace trains/);
    assert.deepEqual((result.structuredContent as { by_route: unknown }).by_route, [{ route: '1', alert_ids: ['900001'] }]);
    const unknown = await client.callTool({ name: 'service_status', arguments: { route: '4242' } });
    assert.equal(unknown.isError, true);
    assert.match(JSON.stringify(unknown.content), /UNKNOWN_ROUTE/);
    const french = await client.callTool({ name: 'service_status', arguments: { route: 'Line 1', language: 'fr' } });
    assert.match(JSON.stringify(french.content), /Avis d’OC Transpo en vigueur : 1, à /);
    const unknownFrench = await client.callTool({ name: 'service_status', arguments: { route: '4242', language: 'fr' } });
    assert.match(JSON.stringify(unknownFrench.content), /UNKNOWN_ROUTE: Aucune ligne 4242 à l’horaire\./);
  } finally {
    await client.close();
  }
});
