'use client';

import { useEffect, useId, useState } from 'react';
import { ottawaNow } from '../ottawa-time.ts';
import type { When } from '../trip-url.ts';
import { useCopy } from './locale.tsx';

const COMMIT_MS = 600;

export function WhenField({ when, onChange }: { when: When; onChange: (when: When) => void }) {
  const { copy } = useCopy();
  const id = useId();
  const modes = [
    { kind: 'now', label: copy.now },
    { kind: 'depart_at', label: copy.departAt },
    { kind: 'arrive_by', label: copy.arriveBy },
  ] as const;

  return (
    <fieldset className="when">
      <legend className="visually-hidden">{copy.when}</legend>
      <div className="modes">
        {modes.map(({ kind, label }) => (
          <label key={kind}>
            <input
              type="radio"
              className="visually-hidden"
              name={id}
              checked={when.kind === kind}
              onChange={() => onChange(kind === 'now' ? { kind } : { kind, at: when.kind === 'now' ? ottawaNow() : when.at })}
            />
            {label}
          </label>
        ))}
      </div>
      {when.kind !== 'now' && <TimeInput key={when.kind} label={copy.dateAndTime} value={when.at} onCommit={(at) => onChange({ kind: when.kind, at })} />}
    </fieldset>
  );
}

/** Commits a little after the last change, because the browser reports each typed digit. */
function TimeInput({ label, value, onCommit }: { label: string; value: string; onCommit: (value: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (draft === value || draft === '') return;
    const timer = setTimeout(() => onCommit(draft), COMMIT_MS);
    return () => clearTimeout(timer);
  });
  return (
    <div className="time-input">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="datetime-local" value={draft} onChange={(event) => setDraft(event.target.value)} />
    </div>
  );
}
