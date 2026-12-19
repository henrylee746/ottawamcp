'use client';

import Link from 'next/link';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
  buildMcpGuide,
  type ClientId,
  type CodeSnippet,
  type McpEndpoint,
} from '../mcp-guide.ts';
import { useCopy } from './locale.tsx';
import { SiteNote } from './site-note.tsx';

type CopyState = { readonly key: string; readonly status: 'copied' | 'failed' } | null;

const CLIENT_ICONS: Readonly<Record<ClientId, ReactNode>> = {
  claude: <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />,
  chatgpt: (
    <g fill="none" stroke="currentColor" strokeWidth="1.8">
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="4" ry="9" transform="rotate(120 12 12)" />
    </g>
  ),
  gemini: <path d="M12 2c0 5.5 4.5 10 10 10-5.5 0-10 4.5-10 10 0-5.5-4.5-10-10-10 5.5 0 10-4.5 10-10Z" fill="currentColor" />,
  'claude-code': (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
      <path d="m7 9 3 3-3 3M12.5 15H17" />
    </g>
  ),
  'other-http': (
    <path d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0ZM12 16.5V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  ),
};

function ClientIcon({ id }: { id: ClientId }) {
  return (
    <svg className="client-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {CLIENT_ICONS[id]}
    </svg>
  );
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Clipboard API can fail without focus or permissions; fall through to execCommand.
    }
  }
  if (typeof document === 'undefined') return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.insetBlockStart = '0';
  area.style.insetInlineStart = '-9999px';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

export function McpGuide({ endpoint }: { endpoint: McpEndpoint }) {
  const { language } = useCopy();
  const guide = buildMcpGuide(language, endpoint);
  const other = language === 'en' ? 'fr' : 'en';
  const baseId = useId();

  const [activeId, setActiveId] = useState<ClientId>('claude');
  const [copyState, setCopyState] = useState<CopyState>(null);
  const [announcement, setAnnouncement] = useState('');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy(key: string, text: string, contextLabel: string) {
    const ok = await copyText(text);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    setCopyState({ key, status: ok ? 'copied' : 'failed' });
    setAnnouncement(ok ? `${guide.copiedStatus}: ${contextLabel}` : guide.copyFailed);
    timerRef.current = setTimeout(() => {
      setCopyState(null);
      timerRef.current = null;
    }, 2000);
  }

  function copyButtonLabel(key: string) {
    if (copyState?.key !== key) return guide.copy;
    return copyState.status === 'copied' ? guide.copied : guide.copyFailed;
  }

  function handleTabKeyDown(index: number, key: string, preventDefault: () => void) {
    let nextIndex: number | null = null;
    const count = guide.clients.length;
    if (key === 'ArrowRight' || key === 'ArrowDown') nextIndex = (index + 1) % count;
    else if (key === 'ArrowLeft' || key === 'ArrowUp') nextIndex = (index - 1 + count) % count;
    else if (key === 'Home') nextIndex = 0;
    else if (key === 'End') nextIndex = count - 1;
    if (nextIndex === null) return;
    const nextClient = guide.clients[nextIndex];
    if (!nextClient) return;
    preventDefault();
    setActiveId(nextClient.id);
    tabRefs.current[nextIndex]?.focus();
  }

  function renderSnippet(snippetKey: string, snippet: CodeSnippet) {
    return (
      <div key={snippetKey} className="code-block">
        <div className="code-head">
          <span className="code-label">{snippet.label}</span>
          <button
            type="button"
            className="copy-button"
            onClick={() => handleCopy(snippetKey, snippet.code, snippet.label)}
          >
            {copyButtonLabel(snippetKey)}
            <span className="visually-hidden"> {snippet.label}</span>
          </button>
        </div>
        <pre>
          <code>{snippet.code}</code>
        </pre>
      </div>
    );
  }

  return (
    <main className="guide">
      <header className="guide-head">
        <nav className="guide-nav" aria-label={guide.navLabel}>
          <Link className="language guide-back" href={`/${language}`}>
            <span aria-hidden="true">←</span>
            <span>{guide.backToPlanner}</span>
          </Link>
          <Link className="language" href={`/${language}/playground`}>
            {guide.playgroundLink}
          </Link>
          <Link className="language" href={`/${language}/eval`}>
            {guide.evalLink}
          </Link>
          <Link className="language" href={`/${language}/changelog`}>
            {guide.changelogLink}
          </Link>
          <Link className="language" href={`/${other}/mcp`} lang={other} replace prefetch={false}>
            {guide.otherLanguage}
          </Link>
        </nav>
      </header>

      <div className="guide-hero">
        <h1>{guide.title}</h1>
        <p className="guide-intro">{guide.intro}</p>
      </div>

      <section className="guide-section" aria-labelledby={`${baseId}-endpoint`}>
        <h2 id={`${baseId}-endpoint`}>{guide.endpointHeading}</h2>
        <p className="guide-lead">{guide.endpointIntro}</p>
        <div className="endpoint-box">
          <div className="endpoint-value">
            <span className="visually-hidden">{guide.endpointLabel}: </span>
            <code>{endpoint.url}</code>
          </div>
          <button
            type="button"
            className="copy-button"
            onClick={() => handleCopy('endpoint', endpoint.url, guide.endpointLabel)}
          >
            {copyButtonLabel('endpoint')}
            <span className="visually-hidden"> {guide.endpointLabel}</span>
          </button>
        </div>
        {guide.endpointLocalNote && <p className="note">{guide.endpointLocalNote}</p>}
      </section>

      <section className="guide-section" aria-labelledby={`${baseId}-clients`}>
        <h2 id={`${baseId}-clients`}>{guide.clientsHeading}</h2>
        <div className="segment-tabs" role="tablist" aria-label={guide.clientsTablistLabel}>
          {guide.clients.map((client, index) => {
            const selected = client.id === activeId;
            return (
              <button
                key={client.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${client.id}`}
                className="segment"
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${client.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveId(client.id)}
                onKeyDown={(event) => handleTabKeyDown(index, event.key, () => event.preventDefault())}
              >
                <ClientIcon id={client.id} />
                {client.label}
              </button>
            );
          })}
        </div>

        {guide.clients.map((client) => {
          const selected = client.id === activeId;
          return (
            <div
              key={client.id}
              role="tabpanel"
              id={`${baseId}-panel-${client.id}`}
              aria-labelledby={`${baseId}-tab-${client.id}`}
              hidden={!selected}
              className="guide-card client-panel"
            >
              <h3 className="client-head">
                <ClientIcon id={client.id} />
                {client.label}
              </h3>
              {renderSnippet(`client-${client.id}-prompt`, client.connectPrompt)}
              <p className="quiet">{client.summary}</p>
              <ol className="step-list">
                {client.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {client.snippets.map((snippet, index) => renderSnippet(`client-${client.id}-${index}`, snippet))}
            </div>
          );
        })}
      </section>

      <section className="guide-section" aria-labelledby={`${baseId}-prompts`}>
        <h2 id={`${baseId}-prompts`}>{guide.promptsHeading}</h2>
        <p className="guide-lead">{guide.promptsIntro}</p>
        <div className="prompt-grid">
          {guide.prompts.map((item) => {
            const key = `prompt-${item.id}`;
            return (
              <article key={item.id} className="guide-card prompt-card">
                <div className="prompt-head">
                  <h3>{item.title}</h3>
                  <button
                    type="button"
                    className="copy-button"
                    onClick={() => handleCopy(key, item.prompt, item.title)}
                  >
                    {copyButtonLabel(key)}
                    <span className="visually-hidden"> {item.title}</span>
                  </button>
                </div>
                <p className="prompt-text">{item.prompt}</p>
                <ul className="tool-chips" aria-label={guide.promptToolsLabel}>
                  {item.tools.map((tool) => (
                    <li key={tool}>
                      <code>{tool}</code>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      <section className="guide-section" aria-labelledby={`${baseId}-tools`}>
        <h2 id={`${baseId}-tools`}>{guide.toolsHeading}</h2>
        <div className="guide-card table-wrap">
          <table className="tool-list">
            <thead>
              <tr>
                <th scope="col">{guide.toolColumn}</th>
                <th scope="col">{guide.toolSummaryColumn}</th>
              </tr>
            </thead>
            <tbody>
              {guide.tools.map((tool) => (
                <tr key={tool.name}>
                  <td>
                    <code>{tool.name}</code>
                  </td>
                  <td>{tool.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="guide-section" aria-labelledby={`${baseId}-limits`}>
        <h2 id={`${baseId}-limits`}>{guide.limitsHeading}</h2>
        <ul className="limits-list">
          {guide.limits.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </section>

      <SiteNote />

      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}
