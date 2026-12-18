import { ToolError } from '../errors.ts';
import type { Schedule } from '../schedule/schedule.ts';

export function requireSchedule(schedule: Schedule | null): Schedule {
  if (schedule) return schedule;
  throw new ToolError(
    'NO_DATABASE',
    'The OC Transpo schedule database has not been built. A server started with npx downloads it on its first run, which takes about a minute, so retry then. In a checkout of the ottawamcp repository, run `bun run build:gtfs`.',
  );
}
