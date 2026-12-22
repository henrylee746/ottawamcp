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
import { ThemeToggle } from './theme-toggle.tsx';

type CopyState = { readonly key: string; readonly status: 'copied' | 'failed' } | null;

const CLIENT_ICONS: Readonly<Record<ClientId, { readonly viewBox: string; readonly mark: ReactNode }>> = {
  claude: {
    viewBox: '0 0 100 100',
    mark: (
      <path
        fill="currentColor"
        d="m19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z"
      />
    ),
  },
  chatgpt: {
    viewBox: '0 0 721 721',
    mark: (
      <path
        fill="currentColor"
        d="M304.246 294.611V249.028C304.246 245.189 305.687 242.309 309.044 240.392L400.692 187.612C413.167 180.415 428.042 177.058 443.394 177.058C500.971 177.058 537.44 221.682 537.44 269.182C537.44 272.54 537.44 276.379 536.959 280.218L441.954 224.558C436.197 221.201 430.437 221.201 424.68 224.558L304.246 294.611ZM518.245 472.145V363.224C518.245 356.505 515.364 351.707 509.608 348.349L389.174 278.296L428.519 255.743C431.877 253.826 434.757 253.826 438.115 255.743L529.762 308.523C556.154 323.879 573.905 356.505 573.905 388.171C573.905 424.636 552.315 458.225 518.245 472.141V472.145ZM275.937 376.182L236.592 353.152C233.235 351.235 231.794 348.354 231.794 344.515V238.956C231.794 187.617 271.139 148.749 324.4 148.749C344.555 148.749 363.264 155.468 379.102 167.463L284.578 222.164C278.822 225.521 275.942 230.319 275.942 237.039V376.186L275.937 376.182ZM360.626 425.122L304.246 393.455V326.283L360.626 294.616L417.002 326.283V393.455L360.626 425.122ZM396.852 570.989C376.698 570.989 357.989 564.27 342.151 552.276L436.674 497.574C442.431 494.217 445.311 489.419 445.311 482.699V343.552L485.138 366.582C488.495 368.499 489.936 371.379 489.936 375.219V480.778C489.936 532.117 450.109 570.985 396.852 570.985V570.989ZM283.134 463.99L191.486 411.211C165.094 395.854 147.343 363.229 147.343 331.562C147.343 294.616 169.415 261.509 203.48 247.593V356.991C203.48 363.71 206.361 368.508 212.117 371.866L332.074 441.437L292.729 463.99C289.372 465.907 286.491 465.907 283.134 463.99ZM277.859 542.68C223.639 542.68 183.813 501.895 183.813 451.514C183.813 447.675 184.294 443.836 184.771 439.997L279.295 494.698C285.051 498.056 290.812 498.056 296.568 494.698L417.002 425.127V470.71C417.002 474.549 415.562 477.429 412.204 479.346L320.557 532.126C308.081 539.323 293.206 542.68 277.854 542.68H277.859ZM396.852 599.776C454.911 599.776 503.37 558.513 514.41 503.812C568.149 489.896 602.696 439.515 602.696 388.176C602.696 354.587 588.303 321.962 562.392 298.45C564.791 288.373 566.231 278.296 566.231 268.224C566.231 199.611 510.571 148.267 446.274 148.267C433.322 148.267 420.846 150.184 408.37 154.505C386.775 133.392 357.026 119.958 324.4 119.958C266.342 119.958 217.883 161.22 206.843 215.921C153.104 229.837 118.557 280.218 118.557 331.557C118.557 365.146 132.95 397.771 158.861 421.283C156.462 431.36 155.022 441.437 155.022 451.51C155.022 520.123 210.682 571.466 274.978 571.466C287.931 571.466 300.407 569.549 312.883 565.228C334.473 586.341 364.222 599.776 396.852 599.776Z"
      />
    ),
  },
  gemini: {
    viewBox: '0 0 28 28',
    mark: (
      <path
        fill="currentColor"
        d="M14 28C14 26.0633 13.6267 24.2433 12.88 22.54C12.1567 20.8367 11.165 19.355 9.905 18.095C8.645 16.835 7.16333 15.8433 5.46 15.12C3.75667 14.3733 1.93667 14 0 14C1.93667 14 3.75667 13.6383 5.46 12.915C7.16333 12.1683 8.645 11.165 9.905 9.905C11.165 8.645 12.1567 7.16333 12.88 5.46C13.6267 3.75667 14 1.93667 14 0C14 1.93667 14.3617 3.75667 15.085 5.46C15.8317 7.16333 16.835 8.645 18.095 9.905C19.355 11.165 20.8367 12.1683 22.54 12.915C24.2433 13.6383 26.0633 14 28 14C26.0633 14 24.2433 14.3733 22.54 15.12C20.8367 15.8433 19.355 16.835 18.095 18.095C16.835 19.355 15.8317 20.8367 15.085 22.54C14.3617 24.2433 14 26.0633 14 28Z"
      />
    ),
  },
  'claude-code': {
    viewBox: '0 0 24 24',
    mark: (
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
        <path d="m7 9 3 3-3 3M12.5 15H17" />
      </g>
    ),
  },
  'other-http': {
    viewBox: '0 0 24 24',
    mark: (
      <path d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0ZM12 16.5V21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    ),
  },
};

function ClientIcon({ id }: { id: ClientId }) {
  const icon = CLIENT_ICONS[id];
  return (
    <svg className="client-icon" viewBox={icon.viewBox} aria-hidden="true" focusable="false">
      {icon.mark}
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
          <div className="header-controls">
            <ThemeToggle />
            <Link className="language" href={`/${other}/mcp`} lang={other} replace prefetch={false}>
              {guide.otherLanguage}
            </Link>
          </div>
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
        <div className="segment-tabs client-tabs" role="tablist" aria-label={guide.clientsTablistLabel}>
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
              <p className="quiet">{client.summary}</p>
              {client.installAction && (
                <div className="install-row">
                  <span className="code-label">{guide.oneClickNote}</span>
                  <a
                    className="install-button"
                    href={client.installAction.href}
                    {...(client.installAction.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  >
                    <ClientIcon id={client.installAction.client} />
                    <span>{client.installAction.label}</span>
                  </a>
                </div>
              )}
              {!client.collapseDetails ? (
                <>
                  {renderSnippet(`client-${client.id}-prompt`, client.connectPrompt)}
                  <ol className="step-list">
                    {client.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  {client.snippets.map((snippet, index) => renderSnippet(`client-${client.id}-${index}`, snippet))}
                </>
              ) : (
                <>
                  {client.id !== 'claude' && renderSnippet(`client-${client.id}-prompt`, client.connectPrompt)}
                  <details className="client-details">
                    <summary>{client.stepsHeading}</summary>
                    <div className="client-details-body">
                      {client.id === 'claude' && renderSnippet(`client-${client.id}-prompt`, client.connectPrompt)}
                      <ol className="step-list">
                        {client.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                      {client.snippets.map((snippet, index) => renderSnippet(`client-${client.id}-${index}`, snippet))}
                    </div>
                  </details>
                </>
              )}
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

      <section className="guide-section guide-drawers" aria-label={`${guide.toolsHeading} / ${guide.limitsHeading}`}>
        <details className="guide-drawer">
          <summary id={`${baseId}-tools`}>
            {guide.toolsHeading} ({guide.tools.length})
          </summary>
          <dl className="tool-dl">
            {guide.tools.map((tool) => (
              <div key={tool.name} className="tool-dl-row">
                <dt>
                  <code>{tool.name}</code>
                </dt>
                <dd>{tool.summary}</dd>
              </div>
            ))}
          </dl>
        </details>

        <details className="guide-drawer">
          <summary id={`${baseId}-limits`}>{guide.limitsHeading}</summary>
          <ul className="limits-list">
            {guide.limits.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </details>
      </section>

      <SiteNote />

      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}
