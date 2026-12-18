import { homedir } from 'node:os';
import { join, sep } from 'node:path';

/**
 * Where the timetable and street files live when no path is set. A checkout keeps them in `packages/server/data`, next to
 * the code. `moduleDir` is this file's folder, `src` or `dist`. Run from `node_modules`, as `npx` does, the package folder is a cache that can be wiped, so they go to the
 * user's data folder instead.
 */
export function defaultDataDir(moduleDir: string = import.meta.dirname, home: string = homedir(), xdgDataHome: string | undefined = process.env['XDG_DATA_HOME']): string {
  if (!moduleDir.includes(`${sep}node_modules${sep}`)) return join(moduleDir, '..', 'data');
  return join(xdgDataHome || join(home, '.local', 'share'), 'ottawamcp');
}
