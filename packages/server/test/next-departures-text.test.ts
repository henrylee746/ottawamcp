import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createServiceAlertFeed } from '../src/live/service-alerts.ts';
import { createServerFactory } from '../src/server.ts';
import { type NextDeparturesResult, nextDeparturesText } from '../src/tools/next-departures.ts';
import { TEXT_COPY } from '../src/tools/next-departures-copy.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { buildFixtureDb, FIXTURES } from './helpers.ts';

type Departure = NextDeparturesResult['departures'][number];

const departure = (overrides: Partial<Departure>): Departure => ({
  route: '7',
  mode: 'bus',
  headsign: 'Rideau',
  status: 'scheduled',
  departure_time: '2027-03-09T08:04:00-05:00',
  scheduled_time: '2027-03-09T08:04:00-05:00',
  minutes_away: 9,
  platform: null,
  trip_id: 'trip',
  bus_notice: null,
  before_start_time: false,
  due_to_start: false,
  ...overrides,
});

const result = (overrides: Partial<NextDeparturesResult>): NextDeparturesResult => ({
  stop_code: '3011',
  stop_name: 'Tunney’s Pasture',
  reference_time: '2027-03-09T07:55:00-05:00',
  live_check: { status: 'checked', as_of: '2027-03-09T07:55:00-05:00' },
  alert_check: { status: 'checked', as_of: '2027-03-09T07:55:00-05:00' },
  service_alerts: [],
  note: 'NOTE.',
  departures: [],
  next_at: null,
  ...overrides,
});

const ALERT = {
  id: '1',
  kind: 'service' as const,
  header: 'Ligne 1 : des autobus remplacent les trains.',
  description: 'Jusqu’à 14 h, des autobus R1 remplacent les trains.',
  routes: ['1'],
  stops: [],
  stations: [],
  stop_codes: [],
  published: '2027-03-08T06:15:00-05:00',
  url: 'https://www.octranspo.com/e/1',
};

const text = (overrides: Partial<NextDeparturesResult>, language?: 'en' | 'fr') => nextDeparturesText(result(overrides), language).split('\n').slice(1, -1);

describe('next_departures text', () => {
  test('English is the default, and says what it always said', () => {
    assert.deepEqual(text({ departures: [departure({})] }), ['Route 7 to Rideau: 08:04 (9 min, scheduled)']);
    assert.deepEqual(text({ departures: [departure({ status: 'predicted', departure_time: '2027-03-09T08:08:00-05:00' })] }), [
      'Route 7 to Rideau: 08:08 (9 min, live, 4 min late)',
    ]);
    assert.deepEqual(text({ departures: [departure({ status: 'predicted', departure_time: '2027-03-09T08:01:00-05:00' })] }), [
      'Route 7 to Rideau: 08:01 (9 min, live, 3 min early)',
    ]);
    assert.deepEqual(text({ departures: [departure({ status: 'predicted' })] }), ['Route 7 to Rideau: 08:04 (9 min, live, on time)']);
    assert.deepEqual(text({ departures: [departure({ status: 'cancelled', platform: '2' })] }), ['Route 7 to Rideau: 08:04 CANCELLED, platform 2']);
    assert.deepEqual(text({ departures: [departure({ status: 'extra', scheduled_time: null, headsign: null })] }), [
      'Route 7 (extra trip): 08:04 (9 min, live, not in the timetable)',
    ]);
    assert.deepEqual(text({ departures: [departure({ mode: 'o-train', route: '1', headsign: 'Blair', platform: '2' })] }), [
      'O-Train 1 to Blair: 08:04 (9 min, platform 2, scheduled)',
    ]);
    assert.equal(nextDeparturesText(result({})).split('\n')[0], '3011 Tunney’s Pasture, from 2027-03-09T07:55:00-05:00:');
  });

  test('French writes every word the server adds, and keeps the data it was given', () => {
    assert.equal(nextDeparturesText(result({}), 'fr').split('\n')[0], '3011 Tunney’s Pasture, à partir de 2027-03-09T07:55:00-05:00 :');
    assert.deepEqual(text({ departures: [departure({})] }, 'fr'), ['Ligne 7 vers Rideau: 08:04 (9 min, à l’horaire)']);
    assert.deepEqual(text({ departures: [departure({ status: 'predicted', departure_time: '2027-03-09T08:08:00-05:00' })] }, 'fr'), [
      'Ligne 7 vers Rideau: 08:08 (9 min, en temps réel, 4 min de retard)',
    ]);
    assert.deepEqual(text({ departures: [departure({ status: 'predicted', departure_time: '2027-03-09T08:01:00-05:00' })] }, 'fr'), [
      'Ligne 7 vers Rideau: 08:01 (9 min, en temps réel, 3 min d’avance)',
    ]);
    assert.deepEqual(text({ departures: [departure({ status: 'predicted' })] }, 'fr'), ['Ligne 7 vers Rideau: 08:04 (9 min, en temps réel, à l’heure)']);
    assert.deepEqual(text({ departures: [departure({ status: 'cancelled', platform: '2' })] }, 'fr'), ['Ligne 7 vers Rideau: 08:04 ANNULÉ, quai 2']);
    assert.deepEqual(text({ departures: [departure({ status: 'extra', scheduled_time: null, headsign: null })] }, 'fr'), [
      'Ligne 7 (départ supplémentaire): 08:04 (9 min, en temps réel, non prévu à l’horaire)',
    ]);
    assert.deepEqual(text({ departures: [departure({ mode: 'o-train', route: '1', headsign: 'Blair', platform: '2' })] }, 'fr'), [
      'O-Train 1 vers Blair: 08:04 (9 min, quai 2, à l’horaire)',
    ]);
  });

  test('a bus that has not started replaces the live label, and a stuck one follows it', () => {
    const live = { status: 'predicted', departure_time: '2027-03-09T08:08:00-05:00' } as const;
    const lines = (language: 'en' | 'fr') =>
      text(
        {
          departures: [
            departure({ ...live, bus_notice: { state: 'waiting_to_start' } }),
            departure({ bus_notice: { state: 'no_bus_yet' } }),
            departure({ ...live, bus_notice: { state: 'stuck', stopped_minutes: 7 } }),
          ],
        },
        language,
      );
    assert.deepEqual(lines('en'), [
      'Route 7 to Rideau: 08:08 (9 min, waiting for bus to start)',
      'Route 7 to Rideau: 08:04 (9 min, no bus reporting yet)',
      'Route 7 to Rideau: 08:08 (9 min, live, 4 min late - may be stuck, not moved in 7 min)',
    ]);
    assert.deepEqual(lines('fr'), [
      'Ligne 7 vers Rideau: 08:08 (9 min, en attente du départ du bus)',
      'Ligne 7 vers Rideau: 08:04 (9 min, aucun bus signalé pour l’instant)',
      'Ligne 7 vers Rideau: 08:08 (9 min, en temps réel, 4 min de retard - peut-être coincé, immobile depuis 7 min)',
    ]);
  });

  test('an on-time prediction for a trip not due to start yet reads as not started, and a predicted delay still shows', () => {
    const onTime = { status: 'predicted', before_start_time: true } as const;
    const lines = (language: 'en' | 'fr') =>
      text(
        { departures: [departure(onTime), departure({ ...onTime, departure_time: '2027-03-09T08:08:00-05:00' }), departure({ before_start_time: true })] },
        language,
      );
    assert.deepEqual(lines('en'), [
      'Route 7 to Rideau: 08:04 (9 min, not started yet)',
      'Route 7 to Rideau: 08:08 (9 min, not started yet, expected 4 min late)',
      'Route 7 to Rideau: 08:04 (9 min, scheduled)',
    ]);
    assert.deepEqual(lines('fr').slice(0, 2), ['Ligne 7 vers Rideau: 08:04 (9 min, pas encore parti)', 'Ligne 7 vers Rideau: 08:08 (9 min, pas encore parti, 4 min de retard prévu)']);
  });

  test('alerts keep the notice as OC Transpo wrote it, behind a label in the reply language', () => {
    assert.deepEqual(text({ service_alerts: [ALERT] }, 'fr'), [
      'Alerte d’OC Transpo : Ligne 1 : des autobus remplacent les trains. Jusqu’à 14 h, des autobus R1 remplacent les trains. https://www.octranspo.com/e/1',
    ]);
    assert.deepEqual(text({ service_alerts: [ALERT] }, 'en'), [
      'OC Transpo alert: Ligne 1 : des autobus remplacent les trains. Jusqu’à 14 h, des autobus R1 remplacent les trains. https://www.octranspo.com/e/1',
    ]);
    const unchecked = { alert_check: { status: 'unavailable', reason: 'no answer' } } as const;
    assert.deepEqual(text(unchecked, 'en'), ['OC Transpo alerts could not be checked: no answer']);
    assert.deepEqual(text(unchecked, 'fr'), ['Les alertes d’OC Transpo n’ont pas pu être vérifiées : no answer']);
  });

  test('when more departures follow, the line before the note says where the next page starts', () => {
    const next_at = '2027-03-09T08:20:00-05:00';
    assert.deepEqual(text({ next_at }, 'en'), ['More departures from 2027-03-09T08:20:00-05:00.']);
    assert.deepEqual(text({ next_at }, 'fr'), ['Autres départs à partir de 2027-03-09T08:20:00-05:00.']);
    assert.deepEqual(text({}, 'en'), []);
  });

  test('French has every key English has, filled with the same names', () => {
    const names = (template: string) => [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(Object.keys(TEXT_COPY.fr).sort(), Object.keys(TEXT_COPY.en).sort());
    for (const key of Object.keys(TEXT_COPY.en) as (keyof typeof TEXT_COPY.en)[]) {
      assert.notEqual(TEXT_COPY.fr[key], '', key);
      assert.deepEqual(names(TEXT_COPY.fr[key]), names(TEXT_COPY.en[key]), key);
    }
  });
});

test('next_departures answers in French over the protocol when asked, text and note together', async () => {
  const saved = { en: readFileSync(join(FIXTURES, 'service-alerts-en.xml'), 'utf8'), fr: readFileSync(join(FIXTURES, 'service-alerts-fr.xml'), 'utf8') };
  const server = createServerFactory({
    dbPath: await buildFixtureDb(),
    traffic: createTrafficFeeds(async () => ({ events: [] })),
    alerts: createServiceAlertFeed(async (url) => (url.includes('/fr/') ? saved.fr : saved.en), () => Date.parse('2027-03-09T12:55:00Z')),
  })();
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'next-departures-text-test', version: '0.0.0' });
  await Promise.all([server.connect(serverEnd), client.connect(clientEnd)]);
  try {
    const ask = async (language?: string) => {
      const reply = await client.callTool({ name: 'next_departures', arguments: { stop_code: '3009', at: '2027-03-09T07:55', limit: 2, ...(language && { language }) } });
      assert.notEqual(reply.isError, true);
      const lines = (reply.content as { type: string; text: string }[])[0]!.text.split('\n');
      return { lines, structured: reply.structuredContent as NextDeparturesResult };
    };
    const french = await ask('fr');
    assert.match(french.lines[0]!, /^3009 .+, à partir de 2027-03-09T07:55:00-05:00 :$/);
    assert.ok(french.lines.some((line) => /^(Ligne|O-Train) \S+ vers /.test(line)), french.lines.join('\n'));
    assert.equal(french.lines.at(-1), french.structured.note);
    assert.match(french.structured.note, /Heures de l’horaire/);
    assert.ok(!french.lines.some((line) => /^Route |\bto\b.*:\s\d\d:\d\d/.test(line)), french.lines.join('\n'));

    const english = await ask();
    assert.match(english.lines[0]!, /^3009 .+, from 2027-03-09T07:55:00-05:00:$/);
    assert.ok(english.lines.some((line) => /^(Route|O-Train) \S+ to /.test(line)), english.lines.join('\n'));
  } finally {
    await client.close();
  }
});
