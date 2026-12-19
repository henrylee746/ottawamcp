import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { FeedStatus } from '@ottawamcp/server';
import { ageText, describeStatus } from '../src/feed-status.ts';

const READ = '2027-03-09T12:55:00Z';
const NOW = Date.parse(READ);
const ok = { status: 'ok' } as const;
const base: FeedStatus = {
  checkedAt: READ,
  timetable: { status: 'current', feedStart: '2027-03-08', feedEnd: '2027-11-10', daysLeft: 246, checkedAt: '2027-03-09T06:55:00Z', importedOn: null },
  liveTrips: { status: 'ok', asOf: '2027-03-09T12:54:30Z', ageSeconds: 30 },
  liveBuses: { status: 'ok', asOf: '2027-03-09T12:54:30Z', ageSeconds: 30 },
  alerts: { status: 'ok', asOf: '2027-03-09T12:54:00Z', ageSeconds: 60 },
  roadEvents: ok,
  parkAndRide: ok,
  usage: { since: '2027-03-09T10:00:00Z', tools: {} },
  reliability: { tripsTracked: 0, observationsLastHour: 0, finishedWithObservationShare: null },
  disk: { status: 'ok', freeBytes: 500_000_000, totalBytes: 1_000_000_000 },
};

describe('ageText', () => {
  test('rounds down to the largest unit', () => {
    assert.deepEqual([0, 59.9, 60, 3599, 3600, 86_399, 86_400].map((s) => ageText(s, 'en')), ['0 s', '59 s', '1 min', '59 min', '1 h', '23 h', '1 d']);
    assert.equal(ageText(172_800, 'fr'), '2 j');
  });
});

describe('describeStatus', () => {
  test('everything answering reads ok, with live age and the timetable end in the summary line', () => {
    const summary = describeStatus(base, 'en', NOW);
    assert.equal(summary.health, 'ok');
    assert.equal(summary.line, 'Live data 30 s old · Timetable to Nov 10, 2027');
    assert.equal(summary.rows.length, 6);
  });

  test('the ages keep counting after the status was read', () => {
    assert.match(describeStatus(base, 'en', NOW + 90_000).line, /Live data 2 min old/);
  });

  test('a live feed that is down warns and says why, and the timetable still shows', () => {
    const summary = describeStatus({ ...base, liveTrips: { status: 'down', reason: 'No OC Transpo API key is set up on this server.' } }, 'en', NOW);
    assert.equal(summary.health, 'warn');
    assert.equal(summary.line, 'Live data unavailable · Timetable to Nov 10, 2027');
    assert.match(summary.rows[0]!.text, /No OC Transpo API key/);
  });

  test('a timetable that ends soon warns, and one that ended is bad', () => {
    const soon = describeStatus({ ...base, timetable: { ...(base.timetable as Extract<FeedStatus['timetable'], { daysLeft: number }>), status: 'ends-soon', daysLeft: 3 } }, 'en', NOW);
    assert.equal(soon.health, 'warn');
    assert.match(soon.line, /Timetable ends Nov 10, 2027 \(3 days\)/);
    const ended = describeStatus({ ...base, timetable: { ...(base.timetable as Extract<FeedStatus['timetable'], { daysLeft: number }>), status: 'ended', daysLeft: -2 } }, 'en', NOW);
    assert.equal(ended.health, 'bad');
    assert.match(ended.line, /Timetable ended Nov 10, 2027/);
  });

  test('a missing timetable is bad and the line does not invent a date', () => {
    const summary = describeStatus({ ...base, timetable: { status: 'missing', reason: 'The timetable has not been built on this server yet.' } }, 'en', NOW);
    assert.equal(summary.health, 'bad');
    assert.equal(summary.line, 'Live data 30 s old · Timetable unavailable');
  });

  test('French reads in French', () => {
    const summary = describeStatus(base, 'fr', NOW);
    assert.match(summary.line, /^Données en direct de 30 s · Horaire jusqu’au 10 nov\. 2027$/);
  });

  test('reports a down agency even when the merged live feed is ok', () => {
    const stoDown: FeedStatus = {
      ...base,
      liveAgencies: {
        ocTranspo: {
          trips: { status: 'ok', asOf: '2027-03-09T12:54:30Z', ageSeconds: 30 },
          buses: { status: 'ok', asOf: '2027-03-09T12:54:30Z', ageSeconds: 30 },
        },
        sto: {
          trips: { status: 'down', reason: 'No STO API key is set up on this server.' },
          buses: { status: 'down', reason: 'No STO API key is set up on this server.' },
        },
      },
    };
    const en = describeStatus(stoDown, 'en', NOW);
    assert.equal(en.health, 'warn');
    assert.equal(en.line, 'Live data 30 s old (STO unavailable) · Timetable to Nov 10, 2027');
    assert.equal(en.rows.length, 8);
    assert.deepEqual(
      en.rows.filter((row) => row.health === 'warn').map((row) => row.key),
      ['liveTrips:sto', 'liveBuses:sto'],
    );
    assert.match(en.rows.find((row) => row.key === 'liveBuses:sto')!.text, /No STO API key/);

    const fr = describeStatus(stoDown, 'fr', NOW);
    assert.equal(fr.health, 'warn');
    assert.equal(fr.line, 'Données en direct de 30 s (STO indisponible) · Horaire jusqu’au 10 nov. 2027');
  });
});
