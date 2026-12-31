import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  liveBusesInput,
  nextDeparturesInput,
  reliabilityGridInput,
  reliabilityInput,
  routeScheduleInput,
  serviceStatusInput,
  stopScheduleInput,
} from '../src/index.ts';

const inputs = {
  live_buses: liveBusesInput,
  next_departures: nextDeparturesInput,
  reliability: reliabilityInput,
  reliability_grid: reliabilityGridInput,
  route_schedule: routeScheduleInput,
  service_status: serviceStatusInput,
  stop_schedule: stopScheduleInput,
};

describe('the route input', () => {
  test('reads a route with its word in front as the number, in every tool', () => {
    const written = { 'Route 7': '7', ' line 1 ': '1', 'O-Train 1': '1', 'bus 95': '95', E1: 'E1' };
    for (const [tool, input] of Object.entries(inputs)) {
      for (const [route, number] of Object.entries(written)) assert.equal(input.parse({ stop_code: '3009', route }).route, number, `${tool} ${route}`);
    }
  });
});
