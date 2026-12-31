import { Planner } from '../../../src/components/planner.tsx';
import { type Param, stopCodeParam } from '../../../src/language.ts';
import { shared } from '../../../src/tools/shared.ts';
import { EXAMPLE_TRIP } from '../../../src/trip-url.ts';

// The page answers for the trip in its URL and for the state of the database right now.
export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: Param; to?: Param }> }) {
  const asked = await searchParams;
  // Always seed the example trip stops so clicking the example button never flashes Stop ####.
  const codes = [stopCodeParam(asked.from), stopCodeParam(asked.to), EXAMPLE_TRIP.from.code, EXAMPLE_TRIP.to.code].filter((code): code is string => code !== null);
  const [databaseProblem, initialStops] = await Promise.all([shared().databaseProblem(), shared().knownStops(codes)]);
  return <Planner databaseProblem={databaseProblem} initialStops={initialStops} />;
}
