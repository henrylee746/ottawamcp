'use client';

import type { ToolAnswer } from '../tools/caller.ts';
import { useCopy } from './locale.tsx';

type ServiceAlert = ToolAnswer<'next_departures'>['service_alerts'][number];

const REDUNDANT_ELEVATOR_PREFIX = /^(?:elevators?|ascenseurs?)\s*:\s*/i;
const REDUNDANT_DETOUR_PREFIX = /^(?:detours?|d[eé]tours?|d[eé]viations?)\s*:\s*/i;
const DETOUR_PATTERN = /\b(?:detours?|d[eé]tours?|d[eé]viations?)\b/i;

export function isDetourAlert(alert: { readonly header: string }): boolean {
  return DETOUR_PATTERN.test(alert.header);
}

function alertTitle(alert: ServiceAlert): string {
  if (alert.kind === 'elevator') {
    return alert.header.replace(REDUNDANT_ELEVATOR_PREFIX, '').trim() || alert.header;
  }
  if (isDetourAlert(alert)) {
    return alert.header.replace(REDUNDANT_DETOUR_PREFIX, '').trim() || alert.header;
  }
  return alert.header;
}

/** OC Transpo's own notices, in the words the tools return them. */
export function ServiceAlerts({ alerts }: { alerts: readonly ServiceAlert[] }) {
  const { copy } = useCopy();
  if (alerts.length === 0) return null;
  return (
    <ul className="leg-events">
      {alerts.map((alert) => (
        <li key={alert.id}>
          <details>
            <summary>
              <span className="alert-mark" aria-hidden="true">
                !
              </span>{' '}
              {alert.kind === 'elevator' ? (
                <span className="alert-kind-badge">{copy.elevatorAlertBadge}</span>
              ) : (
                isDetourAlert(alert) && <span className="alert-kind-badge alert-kind-detour">{copy.detourAlertBadge}</span>
              )}
              {alertTitle(alert)}
            </summary>
            <p>{alert.description}</p>
            {/^https?:\/\//i.test(alert.url) && (
              <p>
                <a href={alert.url} target="_blank" rel="noreferrer">
                  {copy.fullNotice}
                </a>
              </p>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}
