import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import type { ParkAndCycleLot } from '../src/park-and-cycle.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceMeta, commuteAdviceOutput, commuteAdviceReply, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { createTrafficFeeds, type TrafficFeeds } from '../src/traffic/feeds.ts';
import { fixtureSchedule } from './helpers.ts';
import { place, type Spot, tinyCity } from './tiny-city.ts';

const NOW = Temporal.Instant.from('2027-03-09T07:30-05:00');
const HOME: Spot = [0, 0];
const WORK: Spot = [10_000, 0];

const city = await tinyCity({ stops: { Home: HOME, Work: WORK }, trips: [{ route: '7', calls: ['Home 08:00', 'Work 08:30'] }] });

const lot = (id: number, spot: Spot, fields: Partial<ParkAndCycleLot> = {}): ParkAndCycleLot => ({
  id,
  name: { en: `Lot ${id}`, fr: `Stationnement ${id}` },
  ...place(spot),
  capacity: null,
  season: 'year-round',
  paid: null,
  ...fields,
});

function feedsWith(parkAndCycle: TrafficFeeds['parkAndCycle']): TrafficFeeds {
  return { ...createTrafficFeeds(async () => ({ events: [], park_and_rides: [] })), parkAndCycle };
}

async function ask(lots: readonly ParkAndCycleLot[] | null, input: Record<string, unknown> = {}, schedule: Schedule = city.schedule) {
  const traffic = feedsWith(async () => {
    if (lots === null) throw new ToolError('UPSTREAM_UNAVAILABLE', 'NCC parking data service did not answer.');
    return lots;
  });
  const { result, meta } = await commuteAdvice(
    { schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now: NOW },
    commuteAdviceInput.parse({ from: place(HOME), to: place(WORK), drive_then_bike: true, ...input }),
  );
  const reply = commuteAdviceReply.parse(result);
  return { reply, option: reply.options.find((option) => option.park_and_cycle), result, meta: commuteAdviceMeta.parse(meta) };
}

const pickedLot = async (...args: Parameters<typeof ask>) => (await ask(...args)).option?.park_and_cycle?.lot_id ?? null;

describe('commute_advice drive_then_bike', () => {
  test('adds a last, unlabelled option that rides from the lot, and leaves the other options alone', async () => {
    const lots = [lot(7, [6000, 0], { capacity: 40, paid: false })];
    const { result, meta } = await ask(lots);
    const { options, notes } = commuteAdviceOutput.parse(result);
    const without = commuteAdviceOutput.parse((await ask(lots, { drive_then_bike: false })).result);
    assert.equal(options.length, without.options.length + 1);
    assert.deepEqual(options.slice(0, -1), without.options);
    assert.ok(without.options.length > 0 && without.options.every((option) => !('park_and_cycle' in option)));

    const option = options.at(-1)!;
    assert.deepEqual(option.park_and_cycle, {
      lot_id: 7,
      name: 'Lot 7',
      ...place([6000, 0]),
      straight_line_m: 6000,
      season: 'year-round',
      capacity: 40,
      paid: false,
    });
    assert.deepEqual(option.legs.map(({ kind, from, to }) => [kind, from, to]), [['bike', null, null]]);
    assert.equal(option.bike_metres, 5200);
    assert.equal(option.park_and_ride, null);
    assert.deepEqual(option.labels, []);
    assert.equal(meta['ottawamcp/paths'].length, options.length);
    assert.equal(meta['ottawamcp/paths'].at(-1)?.length, 1);
    assert.equal('no_drive_then_bike' in meta['ottawamcp/search'], false);
    assert.match(notes.join(), /drives to Lot 7 first.*not timed/);
    assert.match(commuteAdviceText(result), /Drive then bike: drive 6\.0 km in a straight line to Lot 7 \(not timed\), then .*bike from the lot/);
  });

  test('comes after the Park & Ride option', async () => {
    const traffic: TrafficFeeds = {
      ...createTrafficFeeds(async (url) => (url.includes('/park_and_ride') ? { park_and_rides: [{ id: 1, name: 'Bus lot', ...place(HOME) }] } : { events: [] })),
      parkAndCycle: async () => [lot(7, [6000, 0])],
    };
    const { result } = await commuteAdvice(
      { schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now: NOW },
      commuteAdviceInput.parse({ from: place([-500, 0]), to: place(WORK), park_and_ride: true, drive_then_bike: true }),
    );
    assert.deepEqual(result.options.slice(-2).map((option) => option.park_and_ride?.name ?? option.park_and_cycle?.name), ['Bus lot', 'Lot 7']);
  });

  test('leaves the lot at depart_at, or reaches the destination by arrive_by', async () => {
    const lots = [lot(7, [6000, 0])];
    assert.equal((await ask(lots, { depart_at: '2027-03-09T09:00' })).option?.leave_at, '2027-03-09T09:00:00-05:00');
    const early = (await ask(lots, { arrive_by: '2027-03-09T09:00' })).option;
    assert.equal(early?.arrive_at, '2027-03-09T09:00:00-05:00');
    assert.equal(early?.duration_minutes, 21);
  });

  test('names the lot in the request language, and keeps it in a brief answer', async () => {
    const { option } = await ask([lot(7, [6000, 0])], { language: 'fr', brief: true });
    assert.equal(option?.park_and_cycle?.name, 'Stationnement 7');
  });

  test('takes the lot nearest the start among those on the way that leave a ride worth taking', async () => {
    assert.equal(await pickedLot([lot(1, [8000, 0]), lot(2, [5000, 0]), lot(3, [9500, 0])]), 2);
    const behind = lot(1, [-2000, 0]);
    const past = lot(2, [12_000, 0]);
    const aside = lot(3, [5000, 5500]);
    const tooFar = lot(4, [1000, 0]);
    const tooClose = lot(5, [9500, 0]);
    assert.equal(await pickedLot([behind, past, aside, tooFar, tooClose]), null);
  });

  test('passes over a lot whose streets run too long, and gives up after three', async () => {
    // Without mapped streets a ride is 1.3 times the straight line, so 6.2 km and more is over 8 km of street.
    const long = [lot(1, [3600, 0]), lot(2, [3700, 0]), lot(3, [3800, 0])];
    const good = lot(4, [6000, 0]);
    assert.equal(await pickedLot([good, ...long.slice(1)]), 4);
    assert.equal(await pickedLot([good, ...long]), null);
  });

  test('uses a summer lot only on dates when it is open', async () => {
    const schedule = await fixtureSchedule();
    const lots = [lot(1, [5000, 0], { season: 'summer' }), lot(2, [6000, 0], { season: 'unknown' })];
    const winter = await ask(lots, { depart_at: '2027-04-30T23:30' }, schedule);
    assert.deepEqual([winter.option?.park_and_cycle?.lot_id, winter.option?.park_and_cycle?.season], [2, 'unknown']);
    const summer = await ask(lots, { depart_at: '2027-05-01T00:30' }, schedule);
    assert.deepEqual([summer.option?.park_and_cycle?.lot_id, summer.option?.park_and_cycle?.season], [1, 'summer-open']);
    assert.match(summer.reply.notes.join(), /closes these from mid-November/);
  });

  test('still answers with transit when no lot fits or the lots cannot be read, and says which', async () => {
    const none = await ask([]);
    assert.equal(none.option, undefined);
    assert.equal(none.reply.options.length, 1);
    assert.equal(none.meta['ottawamcp/search'].no_drive_then_bike, 'no_lot');
    assert.match(none.reply.notes.join(), /No drive-then-bike option: none of the 3/);

    const down = await ask(null);
    assert.equal(down.reply.options.length, 1);
    assert.equal(down.meta['ottawamcp/search'].no_drive_then_bike, 'lots_unavailable');
    assert.match(down.reply.notes.join(), /could not be read\. NCC parking data service did not answer/);
  });
});
