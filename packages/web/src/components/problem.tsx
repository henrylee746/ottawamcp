'use client';

import { day } from '../ottawa-time.ts';
import type { ToolFailure } from '../tools/caller.ts';
import { HOSTED } from '../copy.ts';
import { useCopy } from './locale.tsx';

const IMPORT_COMMAND = 'bun run build:gtfs';

/** Says what went wrong with a tool call and what to do about it. `message` replaces the usual sentence for the error's code. */
export function Problem({ error, retry, message }: { error: ToolFailure; retry?: () => void; message?: string | undefined }) {
  const { language, copy } = useCopy();
  const needsImport = !HOSTED && (error.code === 'NO_DATABASE' || error.code === 'OUTDATED_DATABASE');
  const [start, end] = error.code === 'OUT_OF_FEED_RANGE' ? (error.message.match(/\d{4}-\d{2}-\d{2}/g) ?? []) : [];
  return (
    <div className="problem" role="alert">
      <p>{start && end ? copy.feedRange(day(start, language), day(end, language)) : (message ?? copy.errors[error.code])}</p>
      {needsImport && <code className="command">{IMPORT_COMMAND}</code>}
      {retry && (
        <button type="button" onClick={retry}>
          {copy.retry}
        </button>
      )}
    </div>
  );
}
