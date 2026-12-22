import type { ToolAnswer } from './tools/caller.ts';

/** Estimated movement by `trip_id`, then `bus_number`. */
export type Tracks = ToolAnswer<'live_buses'>['tracks'];
export type Track = Tracks[string][string];

export function trackOf(tracks: Tracks, bus: { readonly trip_id: string; readonly bus_number: string }): Track | undefined {
  return tracks[bus.trip_id]?.[bus.bus_number];
}

/** Where a vehicle was drawn. `metres` are along its route. */
export type Drawn = {
  readonly metres: number;
  readonly position: [longitude: number, latitude: number];
  /** Degrees clockwise from north, or null when the track never moves. */
  readonly bearing: number | null;
};

/** Where to draw a vehicle at `now`, in Unix seconds. It waits at `last` while the track will catch up to it, and otherwise goes back to the track. */
export function play(track: Track, now: number, last: Drawn | undefined): Drawn {
  const next = track.findIndex(([at]) => at > now);
  const [from, to] = next === -1 ? [track.at(-1)!, track.at(-1)!] : [track[Math.max(0, next - 1)]!, track[next]!];
  const share = to[0] > from[0] ? Math.min(1, Math.max(0, (now - from[0]) / (to[0] - from[0]))) : 1;
  const between = (part: 1 | 2 | 3) => from[part] + share * (to[part] - from[part]);
  const metres = between(1);
  if (last && last.metres >= metres && last.metres <= track.at(-1)![1]) return last;
  return { metres, position: [between(2), between(3)], bearing: bearingAt(track, metres) };
}

/** The direction of the road ahead of `metres`, or at the end of the track, of the road behind it. */
function bearingAt(track: Track, metres: number): number | null {
  const moves = track.slice(1).flatMap((to, i) => (to[1] > track[i]![1] ? [{ from: track[i]!, to }] : []));
  const move = moves.find(({ to }) => to[1] > metres) ?? moves.at(-1);
  if (!move) return null;
  const { from, to } = move;
  const east = (to[2] - from[2]) * Math.cos((from[3] * Math.PI) / 180);
  return ((Math.atan2(east, to[3] - from[3]) * 180) / Math.PI + 360) % 360;
}
