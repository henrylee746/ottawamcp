'use client';

import Link from 'next/link';
import { useToolCalls } from '../tools/client.ts';
import { useCopy } from './locale.tsx';

export function ToolLog() {
  const { language, copy } = useCopy();
  const calls = useToolCalls();
  return (
    <details className="more more-quiet">
      <summary>{copy.howAnswered}</summary>
      <p className="quiet">
        {copy.howAnsweredIntro}{' '}
        <Link prefetch href={`/${language}/mcp`}>{copy.connectAiTools}</Link>
      </p>
      <ul className="tool-log-list">
        {calls.map((call) => (
          <li key={call.id} className="tool-log-item">
            <div className="tool-log-head">
              <code>{call.tool}</code>
              <span className="quiet number">{`${call.ms} ${copy.milliseconds}`}</span>
            </div>
            <code className="tool-log-args">{JSON.stringify(call.arguments)}</code>
          </li>
        ))}
      </ul>
    </details>
  );
}
