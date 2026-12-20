import type { ReactNode } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { clockHm, summarizeScheduleTimes } from '../schedule-date.ts';

const MAX_FREQUENCY_MINUTES = 120;

function frequencyLabel(minutes: number, language: Language): string {
  const copy = COPY[language];
  return minutes < 60 ? copy.everyMinutes(minutes) : copy.everyHours(Math.floor(minutes / 60), minutes % 60);
}

export function ScheduleDrawer({
  language,
  times,
  heading,
  subheading,
  countLabel,
  defaultOpen = false,
  footer,
}: {
  language: Language;
  times: readonly string[];
  heading: ReactNode;
  subheading?: ReactNode;
  countLabel: (count: number) => string;
  defaultOpen?: boolean;
  footer?: ReactNode;
}) {
  const copy = COPY[language];
  const summary = summarizeScheduleTimes(times);
  const hourLabel = (hour: string) => (language === 'fr' ? `${Number(hour)}\u00a0h` : `${hour}:00`);
  const frequency =
    summary.frequencyMinutes !== null && summary.frequencyMinutes <= MAX_FREQUENCY_MINUTES ? summary.frequencyMinutes : null;

  return (
    <details className="schedule-drawer" open={defaultOpen}>
      <summary className="schedule-drawer-summary">
        <span className="schedule-summary-content">
          <span className="schedule-summary-head">{heading}</span>
          {subheading && <span className="schedule-summary-sub">{subheading}</span>}
          <span className="schedule-stats">
            {summary.first !== null && summary.last !== null && (
              <span className="schedule-stat">
                {summary.first === summary.last
                  ? copy.singleDeparture(clockHm(summary.first, language))
                  : copy.firstToLast(clockHm(summary.first, language), clockHm(summary.last, language))}
              </span>
            )}
            {frequency !== null && (
              <span className="schedule-stat schedule-stat-frequency">
                {frequencyLabel(frequency, language)}
              </span>
            )}
            <span className="schedule-stat quiet">{countLabel(summary.count)}</span>
          </span>
        </span>
      </summary>
      <div className="schedule-drawer-body">
        <dl className="schedule-hours" aria-label={copy.timesByHour}>
          {summary.byHour.map((group, index) => (
            <div className="schedule-hour-row" key={`${group.hour}-${index}`}>
              <dt className="schedule-hour">{hourLabel(group.hour)}</dt>
              <dd className="schedule-hour-times">
                {group.times.map((time, timeIndex) => (
                  <span key={`${time}-${timeIndex}`}>{clockHm(time, language)}</span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        {footer}
      </div>
    </details>
  );
}
