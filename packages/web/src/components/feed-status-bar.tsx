'use client';

import { describeStatus, type Health } from '../feed-status.ts';
import { useFeedStatus } from '../use-feed-status.ts';
import { useNow } from '../use-now.ts';
import { useCopy } from './locale.tsx';

const TICK_MS = 15_000;
const MARK: Record<Health, string> = { ok: '✓', warn: '!', bad: '✕' };

/** The state of the data behind the answers. Text and a mark say it, not colour alone. */
export function FeedStatusBar({ open = false }: { open?: boolean }) {
  const { language, copy } = useCopy();
  const { status, failure } = useFeedStatus();
  const now = useNow(TICK_MS);

  if (status === null) {
    return failure ? (
      <p className="feed-status" data-health="warn">
        <span aria-hidden="true">{MARK.warn}</span> {failure === 'rate-limited' ? copy.errors.RATE_LIMITED : copy.statusFailed}
      </p>
    ) : null;
  }
  const summary = describeStatus(status, language, now);
  return (
    <details className="feed-status" data-health={summary.health} open={open}>
      <summary>
        <span className="feed-mark" aria-hidden="true">
          {MARK[summary.health]}
        </span>
        <span className="visually-hidden">{copy.statusHealth[summary.health]}: </span>
        <span>{summary.line}</span>
      </summary>
      <ul className="feed-rows">
        {summary.rows.map((row) => (
          <li key={row.key} data-health={row.health}>
            <span className="feed-mark" aria-hidden="true">
              {MARK[row.health]}
            </span>
            <span className="visually-hidden">{copy.statusHealth[row.health]}: </span>
            <strong>{row.label}</strong> {row.text}
          </li>
        ))}
      </ul>
    </details>
  );
}
