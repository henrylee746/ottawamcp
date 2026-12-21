'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BUG_REPORT_CATEGORIES,
  buildGitHubIssueUrl,
  GITHUB_ISSUES_URL,
  MAX_CONTACT_LENGTH,
  MAX_DETAILS_LENGTH,
  MAX_SUMMARY_LENGTH,
  sanitizePagePath,
  type BugReportCategory,
} from '../bug-report.ts';
import { BUG_REPORT_COPY } from '../bug-report-copy.ts';
import type { Language } from '../language.ts';

type Props = {
  language: Language;
  initialPage?: string | undefined;
  directEnabled: boolean;
};

type SubmitState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'created'; issueNumber?: number | undefined; issueUrl?: string | undefined }
  | { kind: 'error'; message: string; fallbackUrl?: string | undefined };

export function BugReportForm({ language, initialPage, directEnabled }: Props) {
  const copy = BUG_REPORT_COPY[language];
  const [category, setCategory] = useState<BugReportCategory>('wrong-route');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [contact, setContact] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [website, setWebsite] = useState('');
  const [viewport, setViewport] = useState<string | undefined>(undefined);
  const [state, setState] = useState<SubmitState>({ kind: 'idle' });

  const page = useMemo(() => sanitizePagePath(initialPage), [initialPage]);

  useEffect(() => {
    setViewport(`${window.innerWidth}x${window.innerHeight}`);
  }, []);

  const githubUrl = useMemo(
    () =>
      buildGitHubIssueUrl({
        category,
        summary,
        details,
        contact: contact.trim() || undefined,
        language,
        includeContext,
        page,
        viewport,
      }),
    [category, summary, details, contact, language, includeContext, page, viewport],
  );

  function resetForm() {
    setSummary('');
    setDetails('');
    setContact('');
    setWebsite('');
    setState({ kind: 'idle' });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedSummary = summary.trim();
    const trimmedDetails = details.trim();
    if (trimmedSummary.length < 5) {
      setState({ kind: 'error', message: copy.validation.summaryShort });
      return;
    }
    if (trimmedDetails.length < 10) {
      setState({ kind: 'error', message: copy.validation.detailsShort });
      return;
    }

    if (!directEnabled) {
      window.open(githubUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    setState({ kind: 'submitting' });
    try {
      const response = await fetch('/api/bug-report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          category,
          summary: trimmedSummary,
          details: trimmedDetails,
          contact: contact.trim() || undefined,
          language,
          includeContext,
          page: includeContext ? page : undefined,
          viewport: includeContext ? viewport : undefined,
          website,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        status?: string;
        issueNumber?: number;
        issueUrl?: string;
        retryAfter?: number;
        fallbackUrl?: string;
      };

      if (response.ok && data.status === 'created') {
        setState({ kind: 'created', issueNumber: data.issueNumber, issueUrl: data.issueUrl });
        return;
      }
      if (response.status === 429) {
        const seconds = typeof data.retryAfter === 'number' && data.retryAfter > 0 ? data.retryAfter : 60;
        setState({ kind: 'error', message: copy.errors.rateLimited(seconds), fallbackUrl: githubUrl });
        return;
      }
      if (response.status === 400 || response.status === 413) {
        setState({ kind: 'error', message: copy.errors.validation });
        return;
      }
      if (data.status === 'unconfigured' || response.status === 503) {
        setState({ kind: 'error', message: copy.errors.unconfigured, fallbackUrl: data.fallbackUrl ?? githubUrl });
        return;
      }
      setState({ kind: 'error', message: copy.errors.unavailable, fallbackUrl: data.fallbackUrl ?? githubUrl });
    } catch {
      setState({ kind: 'error', message: copy.errors.network, fallbackUrl: githubUrl });
    }
  }

  if (state.kind === 'created') {
    return (
      <section className="guide-card report-success" role="status" aria-live="polite">
        <h2>{copy.successTitle}</h2>
        <p>{state.issueNumber ? copy.successBody : copy.successGeneric}</p>
        {state.issueUrl && state.issueNumber !== undefined && (
          <p>
            <a className="report-issue-link" href={state.issueUrl} target="_blank" rel="noopener noreferrer">
              {copy.successIssueLink(state.issueNumber)}
            </a>
          </p>
        )}
        <div className="report-actions">
          <button type="button" className="report-secondary" onClick={resetForm}>
            {copy.reportAnother}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="guide-card report-card">
      <p className="report-mode-note">{directEnabled ? copy.introNoAccount : copy.introFallback}</p>

      <form className="report-form" onSubmit={onSubmit} noValidate>
        <div className="report-field">
          <label htmlFor="report-category">{copy.categoryLabel}</label>
          <select
            id="report-category"
            name="category"
            value={category}
            onChange={(event) => setCategory(event.target.value as BugReportCategory)}
            disabled={state.kind === 'submitting'}
          >
            {BUG_REPORT_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {copy.categories[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="report-field">
          <label htmlFor="report-summary">{copy.summaryLabel}</label>
          <input
            id="report-summary"
            name="summary"
            type="text"
            required
            minLength={5}
            maxLength={MAX_SUMMARY_LENGTH}
            placeholder={copy.summaryPlaceholder}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            disabled={state.kind === 'submitting'}
          />
        </div>

        <div className="report-field">
          <label htmlFor="report-details">{copy.detailsLabel}</label>
          <textarea
            id="report-details"
            name="details"
            required
            rows={5}
            minLength={10}
            maxLength={MAX_DETAILS_LENGTH}
            placeholder={copy.detailsPlaceholder}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            disabled={state.kind === 'submitting'}
          />
          <p className="quiet report-hint">{copy.detailsHint}</p>
        </div>

        <div className="report-field">
          <label htmlFor="report-contact">{copy.contactLabel}</label>
          <input
            id="report-contact"
            name="contact"
            type="text"
            maxLength={MAX_CONTACT_LENGTH}
            placeholder={copy.contactPlaceholder}
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            disabled={state.kind === 'submitting'}
          />
          <p className="quiet report-hint">{copy.contactHint}</p>
        </div>

        <div className="report-honeypot" aria-hidden="true">
          <label htmlFor="report-website">Website</label>
          <input
            id="report-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>

        <div className="report-context">
          <label className="report-checkbox">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(event) => setIncludeContext(event.target.checked)}
              disabled={state.kind === 'submitting'}
            />
            <span>{copy.includeContextLabel}</span>
          </label>
          {includeContext && (
            <p className="quiet report-context-preview">
              <strong>{copy.contextPreviewLabel}</strong>{' '}
              {[
                page ? copy.contextPage(page) : null,
                viewport ? copy.contextScreen(viewport) : null,
                copy.contextLanguage(language),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>

        <p className="quiet report-notice">{copy.publicNotice}</p>

        {state.kind === 'error' && (
          <div className="report-error" role="alert">
            <p>{state.message}</p>
            {state.fallbackUrl && (
              <p>
                <a className="report-issue-link" href={state.fallbackUrl} target="_blank" rel="noopener noreferrer">
                  {copy.continueOnGitHub}
                </a>
              </p>
            )}
          </div>
        )}

        <div className="report-actions">
          {directEnabled ? (
            <button type="submit" className="report-submit" disabled={state.kind === 'submitting'}>
              {state.kind === 'submitting' ? copy.submitting : copy.submit}
            </button>
          ) : (
            <a className="report-submit" href={githubUrl} target="_blank" rel="noopener noreferrer">
              {copy.continueOnGitHub}
            </a>
          )}
        </div>

        {directEnabled && (
          <p className="quiet report-alt">
            {copy.preferGitHub}{' '}
            <a href={githubUrl} target="_blank" rel="noopener noreferrer">
              {copy.openGitHubIssues}
            </a>{' '}
            (<a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer">GitHub Issues</a>).
          </p>
        )}
      </form>
    </section>
  );
}
