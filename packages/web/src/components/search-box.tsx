'use client';

import { type InputHTMLAttributes, type ReactNode, useEffect, useId, useState } from 'react';

/** What a search found. `note` replaces the hint below the field. */
export type Found<M> = { readonly matches: readonly M[]; readonly note?: string };
/** Closes the list and writes `text` in the field. */
type Settle = (text: string) => void;

/** A field that lists matches as the rider types. */
export function SearchBox<M>({
  chosen,
  scope,
  minLength,
  search,
  label,
  submitLabel,
  action,
  input,
  hint,
  onSubmit,
  onPick,
  option,
  extra,
}: {
  chosen: string | null;
  /** Searches again when it changes. */
  scope?: string | null;
  minLength: number;
  search: (query: string, signal: AbortSignal) => Promise<Found<M>>;
  label: string;
  submitLabel: string;
  action?: string;
  input?: InputHTMLAttributes<HTMLInputElement>;
  hint: (note: string | undefined) => { readonly text: string; readonly live?: boolean };
  onSubmit: (query: string, matches: readonly M[], settle: Settle) => void;
  onPick: (match: M, settle: Settle) => void;
  option: (match: M) => { readonly key: string; readonly text: ReactNode };
  extra?: (settle: Settle) => ReactNode;
}) {
  const listId = useId();
  const [value, setValue] = useState(chosen ?? '');
  const [{ matches, note }, setFound] = useState<Found<M>>({ matches: [] });
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setValue(chosen ?? '');
  }, [chosen]);

  useEffect(() => {
    if (!open) return;
    const query = value.trim();
    if (query.length < minLength) {
      setFound({ matches: [] });
      return;
    }
    const controller = new AbortController();
    const show = (found: Found<M>) => {
      if (!controller.signal.aborted) setFound(found);
    };
    const handle = window.setTimeout(() => void search(query, controller.signal).then(show, () => show({ matches: [] })), 200);
    return () => {
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [open, value, scope]);

  const settle = (text: string) => {
    setOpen(false);
    setValue(text);
  };
  const { text: hintText, live } = hint(note);

  return (
    <div className="stop-search">
      <form
        action={action}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(value.trim(), matches, settle);
        }}
      >
        <label htmlFor={`${listId}-input`}>{label}</label>
        <input
          id={`${listId}-input`}
          role="combobox"
          aria-expanded={open && matches.length > 0}
          aria-controls={listId}
          aria-describedby={`${listId}-hint`}
          autoComplete="off"
          {...input}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onFocus={(event) => {
            event.target.select();
            setOpen(true);
          }}
          onMouseDown={(event) => {
            // The mouseup of the click that focuses the field would drop the selection.
            if (document.activeElement === event.currentTarget) return;
            event.preventDefault();
            event.currentTarget.focus();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        />
        <button type="submit">{submitLabel}</button>
        {extra?.(settle)}
      </form>
      <p id={`${listId}-hint`} className="stop-hint" aria-live={live ? 'polite' : undefined}>
        {hintText}
      </p>
      {open && matches.length > 0 && (
        <ul id={listId} role="listbox">
          {matches.map((match) => {
            const { key, text } = option(match);
            return (
              <li key={key} role="presentation">
                <button type="button" role="option" onClick={() => onPick(match, settle)}>
                  {text}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
