import { Planner } from '../../src/components/planner.tsx';
import { sharedDatabaseProblem, sharedKnownStops } from '../../src/tools/shared.ts';

// The page answers for the trip in its URL and for the state of the database right now.
export const dynamic = 'force-dynamic';

type Param = string | string[] | undefined;

function stopCode(value: Param): string | null {
  const code = Array.isArray(value) ? value[0] : value;
  return code !== undefined && /^\d{4}$/.test(code) ? code : null;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: Param; to?: Param }> }) {
  const asked = await searchParams;
  // Always seed the example trip stops (Tunney's Pasture 3011 -> Rideau 3009) so clicking the example button never flashes Stop ####.
  const codes = [stopCode(asked.from), stopCode(asked.to), '3011', '3009'].filter((code): code is string => code !== null);
  const [databaseProblem, initialStops] = await Promise.all([sharedDatabaseProblem(), sharedKnownStops(codes)]);
  return <Planner databaseProblem={databaseProblem} initialStops={initialStops} />;
}
