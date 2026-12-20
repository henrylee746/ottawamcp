'use client';

import type { FeedStatus } from '@ottawamcp/server';
import { useEffect, useState } from 'react';
import { describeStatus, type Health } from '../feed-status.ts';
import { useCopy } from './locale.tsx';

const REFRESH_MS = 60_000;
const TICK_MS = 15_000;
const MARK: Record<Health, string> = { ok: '✓', warn: '!', bad: '✕' };

/** The state of the data behind the answers, read from /api/status once a minute. Text and a mark say it, not colour alone. */
export function FeedStatusBar({ open = false }: { open?: boolean }) {
  const { language, copy } = useCopy();
  const [status, setStatus] = useState<FeedStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    const read = async () => {
      try {
        const response = await fetch('/api/status', { cache: 'no-store' });
        if (response.status === 429) {
          if (alive) {
            setFailed(true);
            setRateLimited(true);
          }
          return;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const next = (await response.json()) as FeedStatus;
        if (alive) {
          setStatus(next);
          setFailed(false);
          setRateLimited(false);
          setNow(Date.now());
        }
      } catch {
        if (alive) {
          setFailed(true);
          setRateLimited(false);
        }
      }
    };
    void read();
    const reader = setInterval(read, REFRESH_MS);
    const ticker = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => {
      alive = false;
      clearInterval(reader);
      clearInterval(ticker);
    };
  }, []);

  if (status === null) {
    return failed ? (
      <p className="feed-status" data-health="warn">
        <span aria-hidden="true">{MARK.warn}</span> {rateLimited ? copy.errors.RATE_LIMITED : copy.statusFailed}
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
