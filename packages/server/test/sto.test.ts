import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLiveFeed, mergeLiveFeeds } from '../src/live/live-feed.ts';
import { createStoLiveFeed, stoRequestUrl } from '../src/live/sto-feed.ts';
import { liveFeedBytes, unix, vehicleFeedBytes } from './live-feed-bytes.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule, type Schedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';
import { isStopCode } from '../src/schedule/stop-code.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceOutput, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { liveBuses, liveBusesInput, liveBusesOutput } from '../src/tools/live-buses.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { FIXTURES } from './helpers.ts';

// The STO fixture reuses OC Transpo's stop id RA, stop codes 1234 and 3009, trip id wk-0800 and service WK,
// which STO runs on 2027-03-10 while OC Transpo does not.
const OC = { agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) } as const;
const STO = { agency: 'sto', source: directorySource(join(FIXTURES, 'sto-gtfs')) } as const;

async function scheduleOf(feeds: Parameters<typeof importGtfs>[0]): Promise<Schedule> {
  const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-sto-')), 'gtfs.sqlite');
  await importGtfs(feeds, path);
  const schedule = openSchedule(path);
  if (!schedule) throw new Error('database was not built');
  return schedule;
}

function departuresAt(schedule: Schedule, code: string, date: string) {
  assert.ok(isStopCode(code));
  return schedule
    .departures({ code, serviceDate: Temporal.PlainDate.from(date), fromSecs: 0, limit: 50, route: null })
    .map(({ secs, route, headsign }) => `${secs} ${route} ${headsign}`);
}

test("adding STO leaves OC Transpo's stop codes, departures and trip ids as they were", async () => {
  const ocOnly = await scheduleOf([OC]);
  const both = await scheduleOf([OC, STO]);

  assert.deepEqual(both.stops, ocOnly.stops);
  for (const code of ['3009', '1234']) {
    for (const date of ['2027-03-09', '2027-03-10']) {
      assert.deepEqual(departuresAt(both, code, date), departuresAt(ocOnly, code, date), `${code} on ${date}`);
    }
  }
  assert.equal(both.headsign('wk-0800'), 'Barrhaven Centre');
  assert.equal(both.headsign('sto:wk-0800'), 'Gatineau');
});

test('plans a trip that changes from the O-Train to an STO bus a short walk away', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30-05:00');
  const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } });
  const { result } = await commuteAdvice({ schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now }, input);
  const advice = commuteAdviceOutput.parse(result);

  const legs = advice.options[0]?.legs.map((leg) =>
    leg.kind === 'walk'
      ? 'walk'
      : `${leg.agency} ${leg.route} ${leg.trip_id} ${leg.from.stop_code ?? '-'} ${leg.from.name} ${leg.depart.slice(11, 16)}` +
        ` - ${leg.to.stop_code ?? '-'} ${leg.to.name} ${leg.arrive.slice(11, 16)}`,
  );
  assert.deepEqual(legs, [
    'oc-transpo 1 20270309:wk-0805 3009 RIDEAU 08:05 - 1234 BANK / RIDEAU 08:15',
    'walk',
    'sto 15 20270309:sto:wk-0800 - BANK/SOMERSET 08:20 - - PORTAGE/LAURIER 08:35',
    'walk',
  ]);
  assert.match(commuteAdviceText(advice), /08:20 STO Route 15 to Gatineau from BANK\/SOMERSET, off at PORTAGE\/LAURIER 08:35/);
  assert.match(advice.notes.join('\n'), /Société de transport de l'Outaouais \(STO\)/);
});

test('an STO live update uses the timetable trip id, even when OC Transpo has no key', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30:00-05:00');
  const bytes = liveFeedBytes('07:30', [{ trip: 'wk-0800', calls: [{ sequence: 1, arrive: '08:28' }] }]);
  const sto = createStoLiveFeed(undefined, async () => bytes, () => unix('07:30') * 1000);
  const live = mergeLiveFeeds([createLiveFeed(undefined), sto]);
  const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } });
  const { result } = await commuteAdvice({ schedule, live, alerts: NO_SERVICE_ALERTS, traffic, now }, input);
  const advice = commuteAdviceOutput.parse(result);
  const stoRide = advice.options[0]?.legs.find((leg) => leg.kind === 'ride' && leg.agency === 'sto');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.depart.slice(11, 16) : '', '08:28');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.status : '', 'predicted');
});

test('an STO live update uses the timetable trip id and stop id when start_date and stop_sequence are omitted', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30:00-05:00');
  const bytes = liveFeedBytes('07:30', [{ trip: 'wk-0800', date: '', calls: [{ stop: 'RA', arrive: '08:26' }] }]);
  const sto = createStoLiveFeed(undefined, async () => bytes, () => unix('07:30') * 1000);
  const live = mergeLiveFeeds([createLiveFeed(undefined), sto]);
  const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } });
  const { result } = await commuteAdvice({ schedule, live, alerts: NO_SERVICE_ALERTS, traffic, now }, input);
  const advice = commuteAdviceOutput.parse(result);
  const stoRide = advice.options[0]?.legs.find((leg) => leg.kind === 'ride' && leg.agency === 'sto');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.depart.slice(11, 16) : '', '08:26');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.status : '', 'predicted');
});

test('an STO live vehicle position is prefixed, fills a missing start_date, and returns STO credit', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const bytes = vehicleFeedBytes('07:30', [
    { trip: 'wk-0800', date: '', route: '15', number: '8412', latitude: 45.429, longitude: -75.718, bearing: 90, seen: '07:29' },
  ]);
  const requested: string[] = [];
  const sto = createStoLiveFeed(
    undefined,
    async (file) => {
      requested.push(file);
      return bytes;
    },
    () => unix('07:30') * 1000,
  );
  const reading = await sto.buses();
  assert.deepEqual(requested, ['vehicule']);
  assert.equal(reading.status, 'checked');
  const result = liveBusesOutput.parse(liveBuses({ schedule, live: reading }, liveBusesInput.parse({ trip_ids: ['20270309:sto:wk-0800'] })));
  assert.equal(result.total, 1);
  assert.equal(result.buses[0]?.trip_id, '20270309:sto:wk-0800');
  assert.equal(result.buses[0]?.bus_number, '8412');
  assert.equal(result.buses[0]?.route, '15');
  assert.equal(result.buses[0]?.headsign, 'Gatineau');
  assert.match(result.sto_credit ?? '', /Société de transport de l'Outaouais \(STO\)/);
});

test('the STO download signs the private key and does not send it', () => {
  const secret = 'test-private-key';
  const url = new URL(stoRequestUrl('trip', 'public-test-key', secret, new Date('2019-12-04T19:18:45Z')));
  const hash = createHash('sha256').update(`${secret}20191204T1918Z`).digest('hex').toUpperCase();
  assert.equal(`${url.origin}${url.pathname}`, 'https://gtfs.sto.ca/download.php');
  assert.equal(url.searchParams.get('file'), 'trip');
  assert.equal(url.searchParams.get('key'), 'PUBLIC-TEST-KEY');
  assert.equal(url.searchParams.get('hash'), hash);
  assert.equal(url.searchParams.has('stream'), false);
  assert.equal(url.href.includes(secret), false);
});
