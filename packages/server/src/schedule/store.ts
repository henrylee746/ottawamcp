import { statSync } from 'node:fs';
import { ToolError } from '../errors.ts';
import { openSchedule, type Schedule } from './schedule.ts';

type FileStamp = {
  readonly dev: number;
  readonly ino: number;
  readonly mtimeMs: number;
  readonly size: number;
};

type Slot = {
  readonly schedule: Schedule;
  readonly stamp: FileStamp;
  refs: number;
  retired: boolean;
};

export type ScheduleStore = {
  /** Runs `fn` with the current schedule, reloading on file change and draining old handles. */
  withSchedule<T>(fn: (schedule: Schedule | null) => T | Promise<T>): Promise<T>;
  close(): void;
};

function sameStamp(a: FileStamp, b: FileStamp): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.mtimeMs === b.mtimeMs && a.size === b.size;
}

function retire(slot: Slot | null): void {
  if (!slot) return;
  slot.retired = true;
  if (slot.refs === 0) slot.schedule.close();
}

/** Keeps one open `Schedule`, checks `dbPath` before each use, and closes replaced handles once drained. */
export function createScheduleStore(
  dbPath: string,
  open: (path: string) => Schedule | null = openSchedule,
): ScheduleStore {
  let current: Slot | null = null;

  function acquire(): Slot | null {
    // Stat before opening so a rename mid-open registers as a new stamp on the next call.
    const stat = statSync(dbPath, { throwIfNoEntry: false });
    if (!stat) {
      retire(current);
      current = null;
      return null;
    }

    const stamp: FileStamp = { dev: stat.dev, ino: stat.ino, mtimeMs: stat.mtimeMs, size: stat.size };
    if (current && sameStamp(current.stamp, stamp)) {
      current.refs++;
      return current;
    }

    let next: Schedule | null;
    try {
      next = open(dbPath);
    } catch (error) {
      if (error instanceof ToolError) {
        retire(current);
        current = null;
        throw error;
      }
      if (current !== null) {
        console.error(`Failed to reload schedule at ${dbPath}; keeping previous database:`, error);
        current.refs++;
        return current;
      }
      throw error;
    }

    if (!next) {
      retire(current);
      current = null;
      return null;
    }

    retire(current);
    current = { schedule: next, stamp, refs: 1, retired: false };
    return current;
  }

  function release(slot: Slot | null): void {
    if (!slot) return;
    slot.refs--;
    if (slot.retired && slot.refs === 0) slot.schedule.close();
  }

  return {
    async withSchedule(fn) {
      const slot = acquire();
      try {
        return await fn(slot?.schedule ?? null);
      } finally {
        release(slot);
      }
    },
    close() {
      retire(current);
      current = null;
    },
  };
}
