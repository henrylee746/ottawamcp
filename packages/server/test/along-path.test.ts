import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LatLon } from '../src/geo.ts';
import { eventsAlongPath } from '../src/traffic/along-path.ts';
import type { RoadEvent } from '../src/traffic/events.ts';

const AT = Temporal.Instant.from('2026-12-17T09:30:00-05:00');

function closure(id: number, points: readonly LatLon[]): RoadEvent {
  return {
    id,
    type: 'CONSTRUCTION',
    status: 'ACTIVE',
    priority: 'HIGH',
    headline: `Closure ${id}`,
    message: 'The road is closed.',
    mainStreet: null,
    crossStreets: [],
    lanes: null,
    schedule: [],
    points,
    updated: '2026-12-17T09:30:00-05:00',
  };
}

test('a closure counts where its line crosses the path, not only at a vertex', () => {
  // East-west through longitude -75.69. Each end is 82 m from the path, past the 40 m limit.
  const path = [
    { lat: 45.419, lon: -75.69 },
    { lat: 45.421, lon: -75.69 },
  ];
  const crossing = closure(1, [
    { lon: -75.69105, lat: 45.42 },
    { lon: -75.68895, lat: 45.42 },
  ]);
  // Parallel to the path, about 82 m west. The line never comes within 40 m.
  const beside = closure(2, [
    { lon: -75.69105, lat: 45.4195 },
    { lon: -75.69105, lat: 45.4205 },
  ]);
  const found = eventsAlongPath([crossing, beside], path, AT, AT);
  assert.deepEqual(
    found.map((hit) => [hit.event.id, hit.distance]),
    [[1, 0]],
  );
});
