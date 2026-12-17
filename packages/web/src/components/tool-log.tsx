'use client';

import Link from 'next/link';
import { useToolCalls } from '../tools/client.ts';
import { useCopy } from './locale.tsx';

export function ToolLog() {
  const { language, copy } = useCopy();
  const calls = useToolCalls();
  return (
    <details className="more">
      <summary>{copy.howAnswered}</summary>
      <p className="quiet">
        {copy.howAnsweredIntro}{' '}
        <Link href={`/${language}/mcp`}>{copy.connectAiTools}</Link>
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">{copy.tool}</th>
            <th scope="col">{copy.arguments}</th>
            <th scope="col" className="number">
              {copy.milliseconds}
            </th>
          </tr>
        </thead>
        <tbody>
          {calls.map((call) => (
            <tr key={call.id}>
              <td>
                <code>{call.tool}</code>
              </td>
              <td>
                <code>{JSON.stringify(call.arguments)}</code>
              </td>
              <td className="number">{call.ms}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
