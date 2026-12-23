import type { ToolAnswer } from './tools/caller.ts';
import type { ToolState } from './tools/client.ts';

/** Estimated movement by `trip_id`, then `bus_number`. */
export type Tracks = ToolAnswer<'live_buses'>['tracks'];
export type Track = Tracks[string][string];

const NO_BUSES: ToolAnswer<'live_buses'>['buses'] = [];
export const NO_TRACKS: Tracks = {};

/** Both keep one identity for as long as the answer does, so that a map redraws only for a new one. */
export const busesOf = (answer: ToolState<'live_buses'>) => (answer.status === 'ready' ? answer.answer.buses : NO_BUSES);
export const tracksOf = (answer: ToolState<'live_buses'>) => (answer.status === 'ready' ? answer.answer.tracks : NO_TRACKS);

export function trackOf(tracks: Tracks, bus: { readonly trip_id: string; readonly bus_number: string }): Track | undefined {
  return tracks[bus.trip_id]?.[bus.bus_number];
}

/** Where a bus was drawn. `metres` are along its route. */
export type Drawn = {
  readonly metres: number;
  readonly position: [longitude: number, latitude: number];
  /** Degrees clockwise from north, or null when no road it has been on goes anywhere. */
  readonly bearing: number | null;
  /** When it was drawn, in Unix seconds. */
  readonly at: number;
  /** The track it was drawn on, after what an earlier one knew of the road behind it. */
  readonly road: Track;
};

/** A bus behind its track slides up to it, closing about a third of the gap each second, and never slower than the speed below. */
const CATCH_UP_SECONDS = 3;
const CATCH_UP_METRES_PER_SECOND = 40;
/** A bus further behind than this jumps, because sliding that far would look like driving. */
const JUMP_METRES = 1000;
/** A bus jumps too when the road it was on stops further than this short of the track, as a straight line would cross blocks. */
const BRIDGE_METRES = 30;
/**
 * A bus points from this far behind it to this far ahead. A road's line has kinks a few metres long, and a bus
 * pointing along each one twitches.
 */
const HEADING_BEHIND_METRES = 10;
const HEADING_AHEAD_METRES = 20;

/**
 * Where to draw a bus at `now`, in Unix seconds. A bus behind the track slides forward to it, or jumps when it is too
 * far behind to slide. A bus ahead of it waits while the track will catch up, and otherwise goes back to the track.
 */
export function play(track: Track, now: number, drawn: Drawn | undefined): Drawn {
  const last = drawn && drawn.road.at(-1)![1] >= track[0]![1] - BRIDGE_METRES ? drawn : undefined;
  const next = track.findIndex(([at]) => at > now);
  const [from, to] = next === -1 ? [track.at(-1)!, track.at(-1)!] : [track[Math.max(0, next - 1)]!, track[next]!];
  const share = to[0] > from[0] ? Math.min(1, Math.max(0, (now - from[0]) / (to[0] - from[0]))) : 1;
  const target = from[1] + share * (to[1] - from[1]);

  let metres = target;
  if (last && last.metres >= target) {
    if (last.metres <= track.at(-1)![1]) metres = last.metres;
  } else if (last && target - last.metres <= JUMP_METRES) {
    const gap = target - last.metres;
    metres = last.metres + Math.min(gap, Math.max(0, now - last.at) * Math.max(CATCH_UP_METRES_PER_SECOND, gap / CATCH_UP_SECONDS));
  }

  const behind = last?.road.filter(([, point], i, road) => point < track[0]![1] && (road[i + 1]?.[1] ?? Infinity) >= last.metres) ?? [];
  const road = behind.length > 0 ? [...behind, ...track] : track;
  // A bus moved back to where its road goes nowhere takes the reported heading, not the one from further on.
  const kept = last && metres >= last.metres ? last.bearing : null;
  return { metres, position: positionAt(road, metres), bearing: bearingAt(road, metres) ?? kept, at: now, road };
}

function positionAt(road: Track, metres: number): Drawn['position'] {
  const next = road.findIndex(([, point]) => point > metres);
  const to = road.at(next)!;
  const from = next > 0 ? road[next - 1]! : to;
  const share = to[1] > from[1] ? (metres - from[1]) / (to[1] - from[1]) : 0;
  return [from[2] + share * (to[2] - from[2]), from[3] + share * (to[3] - from[3])];
}

/** The direction of the road around `metres`, or null when the road goes nowhere. */
function bearingAt(road: Track, metres: number): number | null {
  const [start, end] = [road[0]![1], road.at(-1)![1]];
  const span = HEADING_BEHIND_METRES + HEADING_AHEAD_METRES;
  const from = positionAt(road, Math.max(start, Math.min(metres - HEADING_BEHIND_METRES, end - span)));
  const to = positionAt(road, Math.min(end, Math.max(metres + HEADING_AHEAD_METRES, start + span)));
  const east = (to[0] - from[0]) * Math.cos((from[1] * Math.PI) / 180);
  const north = to[1] - from[1];
  return east === 0 && north === 0 ? null : ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}
