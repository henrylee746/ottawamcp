import { join } from 'node:path';

/** `OTTAWA_GTFS_DB`, else `packages/server/data/gtfs.sqlite` (same path from `src/` and `dist/`). */
export function gtfsDbPath(): string {
  return process.env['OTTAWA_GTFS_DB'] || join(import.meta.dirname, '..', '..', 'data', 'gtfs.sqlite');
}
