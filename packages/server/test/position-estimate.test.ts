import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { estimates, summarize } from '../scripts/position-estimate.ts';
import { metresAt, timeline } from '../src/live/position-estimate.ts';
import type { LiveCall } from '../src/live/trip-updates.ts';

// Four stops 500 m apart, due a minute apart from 1000.
const scheduled = { sequence: [1, 2, 3, 4], arrive: [1000, 1060, 1120, 1180], depart: [1000, 1060, 1120, 1180] };
const stopMetres = new Map([[1, 0], [2, 500], [3, 1000], [4, 1500]]);
const call = (at: number): LiveCall => ({ arrive: at, depart: at, skipped: false });
const running = (calls: [number, LiveCall][]) => ({ kind: 'running' as const, calls: new Map(calls) });

describe('position estimate', () => {
  // Two minutes late, with the first two stops already dropped from the feed.
  const late = timeline(scheduled, running([[3, call(1240)], [4, call(1300)]]), 1200, stopMetres)!;

  test('moves passed stops by the same lateness as the next one', () => {
    assert.deepEqual(late.map((point) => point.arrive), [1120, 1180, 1240, 1300]);
    assert.equal(metresAt(late, 1210), 750);
  });

  test('holds at the ends and between an arrival and a departure', () => {
    assert.equal(metresAt(late, 0), 0);
    assert.equal(metresAt(late, 9999), 1500);
    assert.equal(metresAt([{ metres: 0, arrive: 0, depart: 0 }, { metres: 500, arrive: 60, depart: 90 }], 75), 500);
  });

  test('predicts nothing without a predicted time', () => {
    assert.equal(timeline(scheduled, running([]), 1200, stopMetres), null);
  });

  test('anchors on the report and uses the predicted speed from there', () => {
    // At 1180 the timeline says 500 m, but the bus reported 250 m. It runs 500 m a minute.
    const shown = estimates(late, { seenAt: 1180, metres: 250 }, 1210);
    assert.deepEqual(shown, { dot: 250, predicted: 750, anchored: 500 });
  });

  test('never draws a bus behind its report', () => {
    assert.deepEqual(estimates(late, { seenAt: 1180, metres: 900 }, 1190), { dot: 900, predicted: 900, anchored: 983.3333333333333 });
  });

  test('keeps a bus at the first stop until it is due to leave', () => {
    assert.equal(estimates(late, { seenAt: 1000, metres: 0 }, 1100).anchored, 0);
  });

  test('summarizes errors and stops crossed', () => {
    const summary = summarize([
      { truth: 450, shown: { dot: 250, predicted: 750, anchored: 500 }, stops: [0, 500, 1000], age: 60 },
    ]);
    assert.ok(summary.dot && summary.predicted && summary.anchored);
    assert.equal(summary.cases, 1);
    assert.deepEqual([summary.dot.medianSignedMetres, summary.dot.wrongSideOfAStop], [-200, 0]);
    assert.deepEqual([summary.predicted.medianOffMetres, summary.predicted.wrongSideOfAStop], [300, 1]);
    assert.deepEqual([summary.anchored.within150m, summary.anchored.wrongSideOfAStop], [1, 0]);
  });
});
