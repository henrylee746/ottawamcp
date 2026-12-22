import type { LatLon } from '../geo.ts';
import { readFields } from '../protobuf.ts';
import { readFeed, readText, readTripDescriptor, type TripDescriptor } from './feed-message.ts';

export type LiveBus = {
  readonly trip: TripDescriptor;
  /** The number painted on the bus. */
  readonly number: string;
  readonly location: LatLon;
  /** Degrees clockwise from north. */
  readonly bearing: number | null;
  /** When the bus was there, in Unix seconds. */
  readonly seenAt: number;
  /** When the bus first reported its current spot, in Unix seconds, as far as this server has watched. Set by `stillBuses`. */
  readonly stillSince?: number;
  /** When the originating agency feed was made, in Unix seconds, when merged from multiple feeds. */
  readonly feedAt?: number;
};

export type LiveBuses = {
  /** When the feed was made, in Unix seconds. */
  readonly at: number;
  readonly buses: readonly LiveBus[];
};

const VEHICLE = 4;

/** Reads a GTFS-realtime VehiclePositions feed. Vehicles without a trip or a position are left out. */
export function readVehicles(feed: Uint8Array): LiveBuses {
  const buses: LiveBus[] = [];
  const at = readFeed(feed, VEHICLE, (message) => {
    const bus = readVehicle(message);
    if (bus) buses.push(bus);
  });
  return { at, buses };
}

function readVehicle(message: Uint8Array): LiveBus | null {
  let trip: TripDescriptor | null = null;
  let number = '';
  let lat: number | null = null;
  let lon: number | null = null;
  let bearing: number | null = null;
  let seenAt = 0;
  readFields(message, (field, value, nested) => {
    if (field === 5) seenAt = value;
    if (!nested) return;
    if (field === 1) trip = readTripDescriptor(nested);
    if (field === 2) {
      readFields(nested, (part, degrees) => {
        if (part === 1) lat = degrees;
        if (part === 2) lon = degrees;
        if (part === 3) bearing = degrees;
      });
    }
    if (field === 8) readFields(nested, (part, _value, text) => void (part === 1 && text && (number = readText(text))));
  });
  if (!trip || lat === null || lon === null || seenAt === 0) return null;
  return { trip, number, location: { lat, lon }, bearing, seenAt };
}
