import { join } from 'node:path';
import { defaultDataDir } from '../data-dir.ts';

/** `OTTAWA_GTFS_DB`, else `gtfs.sqlite` in the data folder (`packages/server/data` in a checkout). */
export function gtfsDbPath(): string {
  return process.env['OTTAWA_GTFS_DB'] || join(defaultDataDir(), 'gtfs.sqlite');
}
