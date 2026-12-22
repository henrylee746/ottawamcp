/** Scores the methods of `src/live/position-estimate.ts` against reported positions, for `measure-position-estimate.ts`. */
import { estimate, type EstimateMethod, type Fix, type TimelinePoint } from '../src/live/position-estimate.ts';

/** `dot` leaves the bus at its latest report. */
export type Method = 'dot' | EstimateMethod;

/** Where each method draws the bus at `time`, given its latest report. */
export function estimates(points: readonly TimelinePoint[], fix: Fix, time: number): Record<Method, number> {
  return { dot: fix.metres, predicted: estimate('predicted', points, fix, time), anchored: estimate('anchored', points, fix, time) };
}

/** One moment with a known position, and where each method had drawn the bus for that moment. */
export type Case = {
  readonly truth: number;
  readonly shown: Record<Method, number>;
  /** How far along each stop is. */
  readonly stops: readonly number[];
  /** Seconds between the report the methods started from and the moment they are judged at. */
  readonly age: number;
};

const NEAR_METRES = 150;
const FAR_METRES = 400;

const percentile = (values: readonly number[], share: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)]!);
};

const shareOf = (values: readonly number[], test: (value: number) => boolean) =>
  Math.round((values.filter(test).length / values.length) * 1000) / 1000;

/** How far off each method was. A positive error means it drew the bus ahead of where it really was. */
export function summarize(cases: readonly Case[]) {
  if (cases.length === 0) return { cases: 0 };
  const of = (method: Method) => {
    const signed = cases.map((one) => one.shown[method] - one.truth);
    const off = signed.map(Math.abs);
    const wrongSide = cases.filter(({ truth, shown, stops }) =>
      stops.some((stop) => stop > Math.min(truth, shown[method]) && stop < Math.max(truth, shown[method])),
    ).length;
    return {
      medianOffMetres: percentile(off, 0.5),
      p90OffMetres: percentile(off, 0.9),
      medianSignedMetres: percentile(signed, 0.5),
      within150m: shareOf(off, (metres) => metres <= NEAR_METRES),
      over400m: shareOf(off, (metres) => metres > FAR_METRES),
      aheadOver150m: shareOf(signed, (metres) => metres > NEAR_METRES),
      behindOver150m: shareOf(signed, (metres) => metres < -NEAR_METRES),
      wrongSideOfAStop: Math.round((wrongSide / cases.length) * 1000) / 1000,
    };
  };
  return {
    cases: cases.length,
    medianAgeSeconds: percentile(cases.map((one) => one.age), 0.5),
    dot: of('dot'),
    predicted: of('predicted'),
    anchored: of('anchored'),
  };
}
