import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import { type ParkAndCycleLot, seasonStatus } from '../src/park-and-cycle.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { parseWinterPage } from '../src/traffic/ncc-winter-page.ts';
import { parseParkAndCycle } from '../src/traffic/park-and-cycle.ts';

const row = (properties: Record<string, unknown> = {}, coordinates: unknown = [-75.66, 45.45]) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties: { OBJECTID: 786, NUMBER_: '5', NAME_EN: 'Parkway ', NAME_FR: 'Promenade', CAPACITY: 40, SEASON: 'ALL', FEE: 'NO', ...properties },
});
const feed = (...features: unknown[]) => ({ type: 'FeatureCollection', features });
const only = (properties: Record<string, unknown>): ParkAndCycleLot => {
  const [lot] = parseParkAndCycle(feed(row(properties)));
  assert.ok(lot);
  return lot;
};

const item = (text: string) => `<li data-id="a"><a href="https://example.test/?q=1&amp;r=2">${text}</a></li>`;
const winterHtml = `<main><p>The following parking lots are open and maintained in winter. The other parking lots close for the season.</p>
<h2>Ontario</h2><ul>${item('Sir George-Étienne Cartier Parkway P4 (40 spaces)')} <li><a>Champlain</a> (60 spaces)</li></ul>
<p><strong>Greenbelt</strong></p><p>All Greenbelt parking lots remain open during the winter, with the exception of P24 (Carlsbad Springs).&nbsp;</p>
<h2>Quebec</h2><ul><li>Jacques-Cartier Park South (135 spaces, $)</li></ul></main>`;

test('the NCC winter page overrides the season in the data, both ways', () => {
  const page = parseWinterPage(winterHtml);
  const season = (properties: Record<string, unknown>) => parseParkAndCycle(feed(row(properties)), page)[0]?.season;
  const parkway = { NAME_EN: 'Sir George-Étienne Cartier Parkway ', PORTFOLIO: 'URBAN LANDS AND TRANSPORTATION' };
  assert.equal(season({ ...parkway, NUMBER_: '4', SEASON: 'SUM' }), 'year-round');
  assert.equal(season({ ...parkway, NUMBER_: '6', SEASON: 'ALL' }), 'summer');
  assert.equal(season({ NAME_EN: 'Champlain (Ontario)', NUMBER_: '', SEASON: 'SUM' }), 'year-round');
  assert.equal(season({ NAME_EN: 'Champlain (Quebec)', NUMBER_: '', SEASON: 'ALL' }), 'summer');
  assert.equal(season({ NAME_EN: 'Jacques-Cartier Park South', NUMBER_: '', SEASON: 'SUM' }), 'year-round');
  assert.equal(season({ PORTFOLIO: 'GREENBELT', NUMBER_: '24', SEASON: 'ALL' }), 'summer');
  assert.equal(season({ PORTFOLIO: 'GREENBELT', NUMBER_: '18', SEASON: 'SUM' }), 'year-round');
  assert.equal(season({ PORTFOLIO: 'GATINEAU PARK', SEASON: 'SUM' }), 'summer');
});

test('the NCC winter page overrides the number of spaces, and marks paid lots', () => {
  const page = parseWinterPage(winterHtml);
  const lot = (properties: Record<string, unknown>) => parseParkAndCycle(feed(row(properties)), page)[0]!;
  const spaces = (properties: Record<string, unknown>) => lot(properties).capacity;
  assert.equal(spaces({ NAME_EN: 'Champlain (Ontario)', NUMBER_: '', CAPACITY: 55 }), 60);
  assert.equal(spaces({ NAME_EN: 'Sir George-Étienne Cartier Parkway', NUMBER_: '4', CAPACITY: 35 }), 40);
  assert.equal(lot({ NAME_EN: 'Jacques-Cartier Park South', NUMBER_: '', FEE: 'NO' }).paid, true);
  assert.equal(lot({ NAME_EN: 'Champlain (Ontario)', NUMBER_: '', FEE: 'NO' }).paid, false);
});

test('a winter page that changed shape is rejected, not read as every lot closing', () => {
  assert.throws(() => parseWinterPage('<main><h2>Ontario</h2><h2>Quebec</h2></main>'));
  assert.throws(() => parseWinterPage(winterHtml.replace(/<li[\s\S]*?<\/li>/g, '')));
  assert.throws(() => parseWinterPage(winterHtml.replace('with the exception of P24', 'with one exception')));
});

describe('NCC Park and Cycle rows', () => {
  test('reads a lot, trims its names and adds the lot number', () => {
    assert.deepEqual(parseParkAndCycle(feed(row())), [
      { id: 786, name: { en: 'Parkway (P5)', fr: 'Promenade (P5)' }, latitude: 45.45, longitude: -75.66, capacity: 40, season: 'year-round', paid: false },
    ]);
  });

  test('leaves the name alone when there is no lot number', () => {
    assert.equal(only({ NUMBER_: ' ' }).name.en, 'Parkway');
    assert.equal(only({ NUMBER_: null }).name.fr, 'Promenade');
  });

  test('uses the other language when one name is blank', () => {
    assert.deepEqual(only({ NAME_FR: ' ', NUMBER_: null }).name, { en: 'Parkway', fr: 'Parkway' });
  });

  test('says when a lot is in Gatineau Park, unless its name already does', () => {
    assert.deepEqual(only({ PORTFOLIO: 'GATINEAU PARK', NUMBER_: '', NAME_EN: 'Visitor Centre', NAME_FR: 'Centre des visiteurs' }).name, { en: 'Visitor Centre (Gatineau Park)', fr: 'Centre des visiteurs (parc de la Gatineau)' });
    assert.equal(only({ PORTFOLIO: 'GATINEAU PARK', NAME_EN: 'Gatineau Park Gate' }).name.en, 'Gatineau Park Gate (P5)');
  });

  test('treats a capacity of 0 or none as unknown', () => {
    assert.equal(only({ CAPACITY: 0 }).capacity, null);
    assert.equal(only({ CAPACITY: null }).capacity, null);
  });

  test('reads the fee, and does not guess when it is blank', () => {
    assert.equal(only({ FEE: 'YES' }).paid, true);
    assert.equal(only({ FEE: 'NO' }).paid, false);
    assert.equal(only({ FEE: ' ' }).paid, null);
  });

  test('reads the season, and does not guess at other codes', () => {
    assert.equal(only({ SEASON: 'SUM' }).season, 'summer');
    assert.equal(only({ SEASON: 'WIN' }).season, 'unknown');
    assert.equal(only({ SEASON: null }).season, 'unknown');
  });

  test('skips bad rows and keeps the rest', () => {
    const lots = parseParkAndCycle(feed(row({ OBJECTID: 'x' }), { type: 'Feature', geometry: null }, row({}, [500, 45]), row({ NAME_EN: '', NAME_FR: null }), row({ OBJECTID: 9 })));
    assert.deepEqual(lots.map(({ id }) => id), [9]);
  });

  test('rejects an error body', () => {
    assert.throws(() => parseParkAndCycle({ error: { code: 400, message: 'Invalid query' } }));
  });
});

test('summer lots are closed from November 15 through April 30', () => {
  const on = (date: string) => seasonStatus('summer', date);
  assert.equal(on('2026-11-14'), 'summer-open');
  assert.equal(on('2026-11-15'), 'summer-closed');
  assert.equal(on('2027-01-01'), 'summer-closed');
  assert.equal(on('2027-04-30'), 'summer-closed');
  assert.equal(on('2027-05-01'), 'summer-open');
});

test('the date does not change lots that are not summer lots', () => {
  for (const day of ['2027-01-15', '2027-07-15']) {
    assert.equal(seasonStatus('year-round', day), 'year-round');
    assert.equal(seasonStatus('unknown', day), 'unknown');
  }
});

test('lots already read stay when a later refresh fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  let clock = 0;
  let body: unknown = feed(row());
  const traffic = createTrafficFeeds(async () => body, () => clock, async () => winterHtml);
  const [before] = await traffic.parkAndCycle();
  body = { error: { code: 500 } };
  clock = 60 * 60_000;
  assert.deepEqual(await traffic.parkAndCycle(), [before]);
});

test('the lots are kept for an hour, failures never, and a broken winter page leaves the feed alone', async (t) => {
  t.mock.method(console, 'error', () => {});
  let clock = 0;
  let fetches = 0;
  let body: unknown = { error: { code: 500 } };
  let page: string | null = null;
  const traffic = createTrafficFeeds(
    async () => {
      fetches += 1;
      return body;
    },
    () => clock,
    async () => {
      if (page === null) throw new Error('page is down');
      return page;
    },
  );
  const failsToRead = () => assert.rejects(traffic.parkAndCycle(), (error) => error instanceof ToolError && error.code === 'UPSTREAM_UNAVAILABLE');

  await failsToRead();
  body = feed();
  await failsToRead();

  body = feed(row({ PORTFOLIO: 'GREENBELT', NUMBER_: '24' }));
  assert.equal((await traffic.parkAndCycle())[0]?.season, 'year-round');
  page = winterHtml;
  clock = 60 * 60_000 - 1;
  await traffic.parkAndCycle();
  assert.equal(fetches, 3);
  clock += 1;
  assert.equal((await traffic.parkAndCycle())[0]?.season, 'summer');
  assert.equal(fetches, 4);
});
