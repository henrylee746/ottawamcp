import { ToolError } from '../errors.ts';
import type { Schedule } from '../schedule/schedule.ts';

export function requireSchedule(schedule: Schedule | null): Schedule {
  if (schedule) return schedule;
  throw new ToolError(
    'NO_DATABASE',
    'The OC Transpo schedule database has not been built. Run `bun run build:gtfs` in the ottawamcp repository, then retry.',
  );
}
