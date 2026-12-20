'use client';

import { useCopy } from './locale.tsx';

export function ScheduleDateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const { copy } = useCopy();
  return (
    <label className="schedule-date">
      {copy.scheduleDate}
      <input type="date" value={value} onChange={(event) => event.target.value && onChange(event.target.value)} />
    </label>
  );
}
