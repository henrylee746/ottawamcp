import { Planner } from '../../src/components/planner.tsx';
import { sharedTools } from '../../src/tools/shared.ts';

// The page answers for the trip in its URL and for the state of the database right now.
export const dynamic = 'force-dynamic';

export default async function Page() {
  const callTool = await sharedTools();
  const probe = await callTool({ tool: 'find_stop', arguments: { query: '3000', limit: 1 } });
  return <Planner databaseProblem={probe.ok ? null : probe.error} />;
}
