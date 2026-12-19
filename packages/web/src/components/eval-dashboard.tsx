import Link from 'next/link';
import { CATEGORIES, type Arm, type EvalReport, type QuestionRow } from '../eval-report.ts';
import { EVAL_COPY, type EvalCopy } from '../eval-copy.ts';
import type { Language } from '../language.ts';
import { SiteNote } from './site-note.tsx';

/** `claude-sonnet-5-5` reads as Claude Sonnet 5.5. Any other name is shown as it is. */
function modelName(model: string): string {
  const match = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(model);
  return match ? `Claude ${match[1]![0]!.toUpperCase()}${match[1]!.slice(1)} ${match[2]}.${match[3]}` : model;
}

type Format = { percent: (share: number) => string; number: (value: number, digits?: number) => string; date: (iso: string) => string };

export function EvalDashboard({ report, language }: { report: EvalReport | null; language: Language }) {
  const copy = EVAL_COPY[language];
  const other = language === 'en' ? 'fr' : 'en';
  const locale = `${language}-CA`;
  const format: Format = {
    percent: (share) => share.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 0 }),
    number: (value, digits = 0) => value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }),
    date: (iso) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'America/Toronto' }),
  };

  return (
    <main className="guide eval">
      <header className="guide-head">
        <nav className="guide-nav" aria-label={copy.navLabel}>
          <Link className="language guide-back" href={`/${language}/mcp`}>
            <span aria-hidden="true">←</span>
            <span>{copy.backToGuide}</span>
          </Link>
          <Link className="language" href={`/${other}/eval`} lang={other} replace prefetch={false}>
            {copy.otherLanguage}
          </Link>
        </nav>
      </header>
      <div className="guide-hero">
        <h1>{copy.title}</h1>
        <p className="guide-intro">{report ? copy.intro(modelName(report.model), report.rows.length, report.without.runs, report.with.runs) : copy.noResults}</p>
      </div>
      {report && <Report report={report} copy={copy} format={format} />}
      <SiteNote />
    </main>
  );
}

function Report({ report, copy, format }: { report: EvalReport; copy: EvalCopy; format: Format }) {
  const { percent, number } = format;
  const total = report.rows.length;
  const rightCounts = (arm: Arm) => arm.accuracyPerRun.map((share) => Math.round(share * total));
  const misses = report.rows.filter((row) => row.with.right < report.with.runs);
  const costRows = [
    { label: copy.toolCalls, without: number(report.without.toolCallsPerQuestion, 1), with: number(report.with.toolCallsPerQuestion, 1) },
    { label: copy.seconds, without: number(report.without.secondsPerQuestion, 1), with: number(report.with.secondsPerQuestion, 1) },
    { label: copy.inputTokens, without: number(report.without.inputTokensPerQuestion), with: number(report.with.inputTokensPerQuestion) },
    { label: copy.outputTokens, without: number(report.without.outputTokensPerQuestion), with: number(report.with.outputTokensPerQuestion) },
  ];
  const armName = (arm: 'without' | 'with') => (arm === 'with' ? copy.withServer : copy.without);

  return (
    <>
      <section className="eval-headline" aria-label={`${copy.without} ${percent(report.without.accuracy)}, ${copy.withServer} ${percent(report.with.accuracy)}`}>
        {(['without', 'with'] as const).map((arm) => (
          <div key={arm} className="eval-figure" data-arm={arm}>
            <span className="eval-figure-name">{armName(arm)}</span>
            <span className="eval-figure-value">{percent(report[arm].accuracy)}</span>
            <span className="eval-figure-note">{copy.rightInRuns(rightCounts(report[arm]), total)}</span>
          </div>
        ))}
      </section>

      <section className="guide-section" aria-labelledby="eval-accuracy">
        <h2 id="eval-accuracy">{copy.accuracyHeading}</h2>
        <p className="guide-lead">{copy.accuracyIntro}</p>
        <Legend copy={copy} />
        <ul className="eval-bars">
          {CATEGORIES.map((category) => (
            <li key={category} className="eval-bar-row">
              <span className="eval-bar-name">
                {copy.category[category]} <span className="eval-bar-count">{copy.questionCount(report.without.byCategory[category].total)}</span>
              </span>
              {(['without', 'with'] as const).map((arm) => {
                const cell = report[arm].byCategory[category];
                const share = cell.correct / cell.total;
                return (
                  <span key={arm} className="eval-bar" data-arm={arm} role="img" aria-label={copy.barLabel(armName(arm), copy.category[category], percent(share))}>
                    <span className="eval-bar-fill" style={{ inlineSize: `${share * 100}%` }} />
                    <span className="eval-bar-value">{percent(share)}</span>
                  </span>
                );
              })}
            </li>
          ))}
        </ul>
      </section>

      <section className="guide-section" aria-labelledby="eval-strength">
        <h2 id="eval-strength">{copy.strengthHeading}</h2>
        <p className="guide-lead">{copy.strengthIntro}</p>
        <Legend copy={copy} />
        <div className="eval-strips">
          {CATEGORIES.map((category) => (
            <div key={category} className="eval-strip-row">
              <span className="eval-strip-name">{copy.category[category]}</span>
              <div className="eval-strip-lines">
                {(['without', 'with'] as const).map((arm) => (
                  <ul key={arm} className="eval-strip">
                    {report.rows
                      .filter((row) => row.category === category)
                      .map((row) => {
                        const runs = report[arm].runs;
                        const right = row[arm].right;
                        const label = copy.cellLabel(armName(arm), row.id, right, runs);
                        return <li key={row.id} className="eval-cell" data-arm={arm} data-share={right === runs ? 'all' : right === 0 ? 'none' : 'some'} title={`${row.question}\n${label}`} role="img" aria-label={label} />;
                      })}
                  </ul>
                ))}
              </div>
            </div>
          ))}
        </div>
        <ul className="eval-key">
          <li><span className="eval-cell" data-arm="with" data-share="all" aria-hidden="true" /> {copy.allRight}</li>
          <li><span className="eval-cell" data-arm="with" data-share="some" aria-hidden="true" /> {copy.someRight}</li>
          <li><span className="eval-cell" data-arm="with" data-share="none" aria-hidden="true" /> {copy.noneRight}</li>
        </ul>
        <details className="eval-table">
          <summary>{copy.tableSummary}</summary>
          <div className="eval-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{copy.tableId}</th>
                  <th scope="col">{copy.tableQuestion}</th>
                  <th scope="col">{copy.tableExpected}</th>
                  <th scope="col" className="number">{copy.without}</th>
                  <th scope="col" className="number">{copy.withServer}</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.id}</th>
                    <td lang={row.language}>{row.question}</td>
                    <td>{row.expected}</td>
                    <td className="number">{copy.runsRight(row.without.right, report.without.runs)}</td>
                    <td className="number">{copy.runsRight(row.with.right, report.with.runs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="guide-section" aria-labelledby="eval-cost">
        <h2 id="eval-cost">{copy.costHeading}</h2>
        <p className="guide-lead">{copy.costIntro}</p>
        <div className="eval-table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{copy.metric}</th>
                <th scope="col" className="number">{copy.without}</th>
                <th scope="col" className="number">{copy.withServer}</th>
              </tr>
            </thead>
            <tbody>
              {costRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className="number">{row.without}</td>
                  <td className="number">{row.with}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {misses.length > 0 && (
        <section className="guide-section" aria-labelledby="eval-misses">
          <h2 id="eval-misses">{copy.missesHeading}</h2>
          <p className="guide-lead">{copy.missesIntro}</p>
          <ul className="eval-misses">
            {misses.map((row) => (
              <MissCard key={row.id} row={row} copy={copy} runs={report.with.runs} />
            ))}
          </ul>
        </section>
      )}

      <section className="guide-section" aria-labelledby="eval-limits">
        <h2 id="eval-limits">{copy.limitsHeading}</h2>
        <ul className="eval-limits">
          {copy.limits(format.date(`${report.serviceDate}T12:00:00-05:00`), format.date(report.ranAt)).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Legend({ copy }: { copy: EvalCopy }) {
  return (
    <ul className="eval-legend">
      <li><span className="eval-swatch" data-arm="without" aria-hidden="true" /> {copy.without}</li>
      <li><span className="eval-swatch" data-arm="with" aria-hidden="true" /> {copy.withServer}</li>
    </ul>
  );
}

function MissCard({ row, copy, runs }: { row: QuestionRow; copy: EvalCopy; runs: number }) {
  return (
    <li className="guide-card eval-miss">
      <p lang={row.language}>
        <strong>{row.id}</strong> {row.question}
      </p>
      <dl>
        <dt>{copy.expected}</dt>
        <dd>{row.expected}</dd>
        <dt>{copy.answered}</dt>
        <dd>{[...new Set(row.with.answers.map((answer) => answer ?? copy.noAnswer))].join(' / ')}</dd>
      </dl>
      <p className="eval-miss-runs">{copy.runsRight(row.with.right, runs)}</p>
    </li>
  );
}
