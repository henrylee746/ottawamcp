import assert from 'node:assert/strict';
import test from 'node:test';
import { type Drawn, play, type Track } from '../src/bus-track.ts';

// Waits 10 s, then goes north for 100 s and east for 100 s.
const track: Track = [
  [1000, 500, -75.7, 45.4],
  [1010, 500, -75.7, 45.4],
  [1110, 1500, -75.7, 45.41],
  [1210, 2500, -75.69, 45.41],
];

test('moves along the track and points the way the road goes', () => {
  const waiting = play(track, 1005, undefined);
  assert.deepEqual([waiting.metres, waiting.position, waiting.bearing], [500, [-75.7, 45.4], 0]);
  const north = play(track, 1060, undefined);
  assert.equal(north.metres, 1000);
  assert.ok(Math.abs(north.position[1] - 45.405) < 1e-9);
  const east = play(track, 1160, undefined);
  assert.ok(Math.abs(east.position[0] + 75.695) < 1e-9);
  assert.equal(Math.round(east.bearing!), 90);
});

test('stays at the end of the track, and at its start for a clock that is behind', () => {
  assert.deepEqual(play(track, 5000, undefined).position, [-75.69, 45.41]);
  assert.deepEqual(play(track, 0, undefined).position, [-75.7, 45.4]);
});

test('has no direction when the bus is not expected to move', () => {
  assert.equal(play([track[0]!, track[1]!], 1005, undefined).bearing, null);
});

test('waits when a new report is behind the bus, and moves on once the estimate catches up', () => {
  // The next report says the bus is 300 m behind where it was drawn.
  const later: Track = track.map(([at, metres, lon, lat]) => [at + 30, metres, lon, lat]);
  let drawn: Drawn | undefined;
  const metres: number[] = [];
  for (let now = 1000; now <= 1240; now += 5) {
    drawn = play(now < 1060 ? track : later, now, drawn);
    metres.push(drawn.metres);
  }
  assert.ok(metres.every((at, i) => i === 0 || at >= metres[i - 1]!));
  assert.deepEqual([metres[11], metres[12], metres[17], metres.at(-1)], [950, 950, 950, 2500]);
  assert.ok(metres[18]! > 950);
});

test('goes back when the new track ends before where the bus was drawn', () => {
  const drawn = play(track, 1200, undefined);
  assert.equal(drawn.metres, 2400);
  const behind: Track = [
    [1190, 700, -75.7, 45.402],
    [1290, 1500, -75.7, 45.41],
  ];
  const back = play(behind, 1240, drawn);
  assert.equal(back.metres, 1100);
  assert.ok(Math.abs(back.position[1] - 45.406) < 1e-9);
  assert.equal(play(behind, 1290, back).metres, 1500);
});
