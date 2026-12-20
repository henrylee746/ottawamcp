import { Planner } from '../../src/components/planner.tsx';
import { sharedDatabaseProblem } from '../../src/tools/shared.ts';

// The page answers for the trip in its URL and for the state of the database right now.
export const dynamic = 'force-dynamic';

export default async function Page() {
  return <Planner databaseProblem={await sharedDatabaseProblem()} />;
}
