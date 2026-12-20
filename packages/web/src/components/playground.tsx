'use client';

import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { buildArguments, type Field, startingValues } from '../playground.ts';
import type { PlaygroundTool } from '../playground-tools.ts';
import { PLAYGROUND_COPY } from '../playground-copy.ts';
import { useCopy } from './locale.tsx';
import type { ToolName, ToolReply } from '../tools/caller.ts';

type ToolDoc = { readonly name: ToolName; readonly summary: string };
type Outcome = { readonly ok: boolean; readonly ms: number; readonly sent: unknown; readonly text: string };

function failureText(reply: Extract<ToolReply, { ok: false }>): string {
  return `${reply.error.code}: ${reply.error.message}`;
}

export function Playground({ tools, docs }: { tools: readonly PlaygroundTool[]; docs: readonly ToolDoc[] }) {
  const copy = PLAYGROUND_COPY[useCopy().language];
  const baseId = useId();
  const [name, setName] = useState<ToolName>(tools[0]!.name);
  const tool = tools.find((candidate) => candidate.name === name)!;
  const [values, setValues] = useState<Record<string, string>>(() => startingValues(tool.example));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  function choose(next: ToolName) {
    runIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    const nextTool = tools.find((candidate) => candidate.name === next)!;
    setName(next);
    setValues(startingValues(nextTool.example));
    setErrors({});
    setRunning(false);
    setOutcome(null);
  }

  async function run(event: FormEvent) {
    event.preventDefault();
    const built = buildArguments(tool.fields, values, copy.fieldErrors);
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const runId = ++runIdRef.current;
    setErrors({});
    setRunning(true);
    const started = performance.now();
    try {
      const response = await fetch('/api/tools', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tool: name, arguments: built.arguments }),
        signal: controller.signal,
      });
      const reply = (await response.json()) as ToolReply;
      if (runId !== runIdRef.current) return;
      setOutcome({ ok: reply.ok, ms: reply.ms, sent: built.arguments, text: reply.ok ? JSON.stringify(reply.answer, null, 2) : failureText(reply) });
    } catch {
      if (runId !== runIdRef.current || controller.signal.aborted) return;
      setOutcome({ ok: false, ms: Math.round(performance.now() - started), sent: built.arguments, text: 'NETWORK: The request did not reach the server.' });
    } finally {
      if (runId === runIdRef.current) {
        abortRef.current = null;
        setRunning(false);
      }
    }
  }

  const setValue = (field: Field, value: string) => setValues((current) => ({ ...current, [field.name]: value }));
  const summary = docs.find((doc) => doc.name === name)?.summary ?? '';

  return (
    <div className="playground">
      <div className="playground-tools" role="radiogroup" aria-label={copy.toolLabel}>
        {tools.map((candidate) => (
          <button key={candidate.name} type="button" role="radio" aria-checked={candidate.name === name} className="tool-choice" onClick={() => choose(candidate.name)}>
            {candidate.name}
          </button>
        ))}
      </div>
      <form className="guide-card playground-form" onSubmit={run} noValidate>
        <h2>{name}</h2>
        <p className="guide-lead">{summary}</p>
        <h3>{copy.argumentsHeading}</h3>
        {tool.fields.map((field) => {
          const id = `${baseId}-${name}-${field.name}`;
          const hint = [field.description, field.defaultText === '' ? '' : copy.defaultIs(field.defaultText)].filter(Boolean).join(' ');
          const describedBy = [hint ? `${id}-hint` : '', errors[field.name] ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
          return (
            <div key={field.name} className="playground-field">
              <label htmlFor={id}>
                <code>{field.name}</code> <span className="playground-flag">{field.required ? copy.required : copy.optional}</span>
              </label>
              {field.kind === 'choice' ? (
                <select id={id} value={values[field.name] ?? ''} onChange={(event) => setValue(field, event.target.value)} aria-describedby={describedBy}>
                  <option value="">{copy.unset}</option>
                  {field.choices.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice}
                    </option>
                  ))}
                </select>
              ) : field.kind === 'boolean' ? (
                <select id={id} value={values[field.name] ?? ''} onChange={(event) => setValue(field, event.target.value)} aria-describedby={describedBy}>
                  <option value="">{copy.unset}</option>
                  <option value="true">{copy.yes}</option>
                  <option value="false">{copy.no}</option>
                </select>
              ) : field.kind === 'json' ? (
                <textarea id={id} rows={3} spellCheck={false} value={values[field.name] ?? ''} onChange={(event) => setValue(field, event.target.value)} aria-describedby={describedBy} aria-invalid={errors[field.name] ? true : undefined} />
              ) : (
                <input id={id} type="text" inputMode={field.kind === 'number' ? 'decimal' : undefined} value={values[field.name] ?? ''} onChange={(event) => setValue(field, event.target.value)} aria-describedby={describedBy} aria-invalid={errors[field.name] ? true : undefined} />
              )}
              {hint && (
                <p id={`${id}-hint`} className="playground-hint">
                  {hint}
                </p>
              )}
              {errors[field.name] && (
                <p id={`${id}-error`} className="playground-error" role="alert">
                  {errors[field.name]}
                </p>
              )}
            </div>
          );
        })}
        <div className="playground-actions">
          <button type="submit" className="playground-run" disabled={running}>
            {running ? copy.running : copy.run}
          </button>
          <button type="button" onClick={() => choose(name)} disabled={running}>
            {copy.reset}
          </button>
        </div>
      </form>
      <section className="guide-card playground-result" aria-labelledby={`${baseId}-result`} aria-live="polite">
        <h2 id={`${baseId}-result`}>{copy.resultHeading}</h2>
        {outcome === null ? (
          <p className="guide-lead">{copy.nothingYet}</p>
        ) : (
          <>
            <p className="playground-status" data-ok={outcome.ok}>
              <span aria-hidden="true">{outcome.ok ? '✓' : '✕'}</span> {outcome.ok ? copy.succeeded(outcome.ms) : copy.failed(outcome.ms)}
            </p>
            <h3>{copy.sentHeading}</h3>
            <pre>
              <code>{JSON.stringify(outcome.sent)}</code>
            </pre>
            <pre className="playground-output" tabIndex={0}>
              <code>{outcome.text}</code>
            </pre>
          </>
        )}
        <p className="playground-hint">{copy.note}</p>
      </section>
    </div>
  );
}
