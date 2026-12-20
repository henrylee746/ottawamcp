'use client';

import type { ReliabilityCellResult, ReliabilityGridResult, ReliabilityRoute } from '@ottawamcp/server';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type KeyboardEvent, useId, useRef, useState } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { RELIABILITY_COPY, type ReliabilityCopy } from '../reliability-copy.ts';
import {
  type CellKey,
  cellKey,
  DAY_TYPES,
  defaultCellKey,
  formatDelay,
  formatHour,
  formatHourRange,
  formatPercent,
  onTimeTier,
  type ReliabilityAgency,
  type Tier,
  TIERS,
} from '../reliability-view.ts';
import type { ToolFailure } from '../tools/caller.ts';
import { Problem } from './problem.tsx';
import { StopSearch } from './stop-search.tsx';

export type StopFailure = { readonly stop: string; readonly code: ToolFailure['code'] };

const MARK: Record<Tier, string> = { high: '✓', mid: '•', low: '!', poor: '✕', none: '' };
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** The other language's page for the route and stop in the address bar, which the explorer keeps up to date. */
export function ReliabilityLanguageLink({ language }: { language: Language }) {
  const params = useSearchParams().toString();
  const other: Language = language === 'en' ? 'fr' : 'en';
  return (
    <Link className="language" href={`/${other}/reliability${params ? `?${params}` : ''}`} hrefLang={other} lang={other} replace prefetch={false}>
      {COPY[language].otherLanguage}
    </Link>
  );
}

type GridReply = { readonly ok: true; readonly grid: ReliabilityGridResult } | { readonly ok: false; readonly error: ToolFailure };

async function fetchGrid(agency: ReliabilityAgency, route: string, stop: string | null): Promise<GridReply> {
  const params = new URLSearchParams({ agency, route, ...(stop === null ? {} : { stop_code: stop }) });
  try {
    const response = await fetch(`/api/reliability/grid?${params}`);
    const body: unknown = await response.json();
    if (response.ok) return { ok: true, grid: body as ReliabilityGridResult };
    const error = (body as { error?: ToolFailure }).error;
    return { ok: false, error: error ?? { code: 'INTERNAL', message: '' } };
  } catch {
    return { ok: false, error: { code: 'NETWORK', message: '' } };
  }
}

function stopNotice(copy: ReliabilityCopy, failure: StopFailure, route: string, language: Language): string {
  if (failure.code === 'UNKNOWN_ROUTE') return copy.stopNotServed(failure.stop, route);
  if (failure.code === 'UNKNOWN_STOP') return copy.stopUnknown(failure.stop);
  return COPY[language].errors[failure.code];
}

type Props = {
  language: Language;
  routes: readonly ReliabilityRoute[];
  initialAgency: ReliabilityAgency;
  initialRoute: string;
  initialGrid: ReliabilityGridResult | null;
  initialFailure: ToolFailure | null;
  initialStopFailure: StopFailure | null;
};

const AGENCIES: readonly ReliabilityAgency[] = ['oc-transpo', 'sto'];

export function ReliabilityExplorer({ language, routes, initialAgency, initialRoute, initialGrid, initialFailure, initialStopFailure }: Props) {
  const copy = RELIABILITY_COPY[language];
  const routeId = useId();
  const [agency, setAgency] = useState<ReliabilityAgency>(initialAgency);
  const [route, setRoute] = useState(initialRoute);
  const [stop, setStop] = useState(initialGrid?.stop_code ?? null);
  const [grid, setGrid] = useState(initialGrid);
  const [failure, setFailure] = useState(initialFailure);
  const [stopFailure, setStopFailure] = useState(initialStopFailure);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);
  const hasBothAgencies = routes.some((entry) => entry.agency === 'oc-transpo') && routes.some((entry) => entry.agency === 'sto');
  const agencyRoutes = routes.filter((entry) => entry.agency === agency);

  async function load(nextAgency: ReliabilityAgency, nextRoute: string, nextStop: string | null, notice: StopFailure | null = null) {
    const request = ++latest.current;
    setAgency(nextAgency);
    setRoute(nextRoute);
    setStop(nextStop);
    setStopFailure(notice);
    setLoading(true);
    const query = new URLSearchParams({
      ...(nextAgency === 'sto' ? { agency: 'sto' } : {}),
      route: nextRoute,
      ...(nextStop === null ? {} : { stop: nextStop }),
    });
    window.history.replaceState(null, '', `/${language}/reliability?${query}`);
    const reply = await fetchGrid(nextAgency, nextRoute, nextStop);
    if (request !== latest.current) return;
    if (!reply.ok && nextStop !== null && (reply.error.code === 'UNKNOWN_ROUTE' || reply.error.code === 'UNKNOWN_STOP' || reply.error.code === 'INVALID_INPUT')) {
      return load(nextAgency, nextRoute, null, { stop: nextStop, code: reply.error.code });
    }
    setLoading(false);
    if (reply.ok) {
      setGrid(reply.grid);
      setFailure(null);
    } else {
      setFailure(reply.error);
    }
  }

  function switchAgency(nextAgency: ReliabilityAgency) {
    if (nextAgency === agency) return;
    const options = routes.filter((entry) => entry.agency === nextAgency);
    const next = (nextAgency === 'oc-transpo' ? options.find((entry) => entry.route === '7') : undefined) ?? options[0];
    if (next) void load(nextAgency, next.route, null);
  }

  return (
    <section className="guide-section" aria-labelledby={`${routeId}-heading`} aria-busy={loading}>
      <div className="reliability-controls">
        {hasBothAgencies && (
          <div className="reliability-agency">
            <span className="control-label">{copy.agencyLabel}</span>
            <div className="segment-tabs reliability-agencies" role="group" aria-label={copy.agencyLabel}>
              {AGENCIES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segment"
                  aria-pressed={agency === option}
                  onClick={() => switchAgency(option)}
                >
                  {copy.agencies[option]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="reliability-route">
          <label htmlFor={routeId}>{copy.routeLabel}</label>
          <select id={routeId} value={route} onChange={(event) => void load(agency, event.target.value, null)}>
            {agencyRoutes.map((option) => (
              <option key={`${option.agency}:${option.route}`} value={option.route}>
                {copy.routeOption(option.route, option.name)}
              </option>
            ))}
          </select>
        </div>
        {agency === 'oc-transpo' ? (
          <StopSearch
            language={language}
            stop={stop}
            route={route}
            onSelect={(code) => void load(agency, route, code)}
            label={copy.stopLabel}
            hint={copy.stopHint}
            clearLabel={copy.allStops}
            noRouteMatchText={copy.noRouteMatch(route)}
          />
        ) : (
          <p className="stop-hint reliability-whole-route">{copy.stoWholeRouteNote}</p>
        )}
      </div>
      {stopFailure && (
        <p className="note" role="status">
          {stopNotice(copy, stopFailure, route, language)}
        </p>
      )}
      {loading && (
        <p className="quiet" role="status">
          {copy.loading}
        </p>
      )}
      {failure ? (
        <Problem error={failure} retry={() => void load(agency, route, stop)} />
      ) : grid?.problem ? (
        <p className="reliability-banner" role="status">{copy.historyUnreadable}</p>
      ) : (
        grid && <GridView key={`${grid.agency}:${grid.route}:${grid.stop_code}`} headingId={`${routeId}-heading`} grid={grid} language={language} copy={copy} />
      )}
    </section>
  );
}

type View = 'heatmap' | 'table';
const VIEWS: readonly View[] = ['heatmap', 'table'];

function GridView({ grid, language, copy, headingId }: { grid: ReliabilityGridResult; language: Language; copy: ReliabilityCopy; headingId: string }) {
  const baseId = useId();
  const [view, setView] = useState<View>('heatmap');
  const [selected, setSelected] = useState<CellKey>(() => defaultCellKey(grid));
  const tabs = useRef(new Map<View, HTMLButtonElement>());
  const cells = new Map(grid.cells.map((cell) => [cellKey(cell), cell]));
  const selectedCell = cells.get(selected);
  const stop = grid.stop_code === null ? null : `${grid.stop_code}${grid.stop_name === null ? '' : ` ${grid.stop_name}`}`;

  function onTabKey(event: KeyboardEvent, index: number) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = VIEWS[(index + step + VIEWS.length) % VIEWS.length]!;
    setView(next);
    tabs.current.get(next)?.focus();
  }

  return (
    <>
      <h2 id={headingId}>{copy.gridHeading(grid.agency, grid.route, grid.route_name, stop)}</h2>
      {grid.recording.since === null && (
        <p className="note" role="status">
          {copy.agencyEmpty(grid.agency)}
        </p>
      )}
      <p className="guide-lead">{grid.overall.status === 'ok' ? copy.overall(formatPercent(grid.overall.on_time_share, language)) : copy.overallNotEnough}</p>
      <div className="segment-tabs reliability-views" role="tablist" aria-label={copy.viewLabel}>
        {VIEWS.map((option, index) => (
          <button
            key={option}
            ref={(element) => {
              if (element) tabs.current.set(option, element);
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${option}`}
            className="segment"
            aria-selected={view === option}
            aria-controls={`${baseId}-panel-${option}`}
            tabIndex={view === option ? 0 : -1}
            onClick={() => setView(option)}
            onKeyDown={(event) => onTabKey(event, index)}
          >
            {copy[option]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${baseId}-panel-heatmap`} aria-labelledby={`${baseId}-tab-heatmap`} hidden={view !== 'heatmap'} className="reliability-panel">
        <div className="heatmap-layout">
          <Heatmap cells={cells} selected={selected} onSelect={setSelected} language={language} copy={copy} />
          <div className="heat-aside">
            {selectedCell && <CellDetail cell={selectedCell} grid={grid} language={language} copy={copy} />}
            <Legend copy={copy} />
          </div>
        </div>
      </div>
      <div role="tabpanel" id={`${baseId}-panel-table`} aria-labelledby={`${baseId}-tab-table`} hidden={view !== 'table'} className="reliability-panel">
        <ReliabilityTable grid={grid} language={language} copy={copy} />
      </div>
    </>
  );
}

type HeatmapProps = {
  cells: ReadonlyMap<CellKey, ReliabilityCellResult>;
  selected: CellKey;
  onSelect: (key: CellKey) => void;
  language: Language;
  copy: ReliabilityCopy;
};

function Heatmap({ cells, selected, onSelect, language, copy }: HeatmapProps) {
  const [focused, setFocused] = useState<CellKey>(selected);
  const buttons = useRef(new Map<CellKey, HTMLButtonElement>());

  function onKey(event: KeyboardEvent, column: number, hour: number) {
    const moves: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const day = DAY_TYPES[Math.min(DAY_TYPES.length - 1, Math.max(0, column + move[0]))]!;
    const key: CellKey = `${day}:${Math.min(23, Math.max(0, hour + move[1]))}`;
    setFocused(key);
    buttons.current.get(key)?.focus();
  }

  return (
    <table className="heatmap">
      <caption>{copy.heatmapCaption}</caption>
      <thead>
        <tr>
          <th scope="col">{copy.hour}</th>
          {DAY_TYPES.map((day) => (
            <th key={day} scope="col">
              {copy.dayTypes[day]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {HOURS.map((hour) => (
          <tr key={hour}>
            <th scope="row">{formatHour(hour, language)}</th>
            {DAY_TYPES.map((day, column) => {
              const key: CellKey = `${day}:${hour}`;
              const cell = cells.get(key);
              if (!cell) return <td key={day} />;
              const tier = onTimeTier(cell);
              const value = cell.status === 'ok' ? copy.onTimeValue(formatPercent(cell.on_time_share, language)) : copy.notEnoughData;
              return (
                <td key={day}>
                  <button
                    ref={(element) => {
                      if (element) buttons.current.set(key, element);
                    }}
                    type="button"
                    className="heat-cell"
                    data-tier={tier}
                    aria-pressed={key === selected}
                    aria-label={copy.cellLabel(copy.dayTypes[day], formatHourRange(hour, language), value)}
                    tabIndex={key === focused ? 0 : -1}
                    onFocus={() => setFocused(key)}
                    onClick={() => onSelect(key)}
                    onKeyDown={(event) => onKey(event, column, hour)}
                  >
                    {cell.status === 'ok' ? (
                      <>
                        <span>{formatPercent(cell.on_time_share, language)}</span>
                        <span className="heat-mark" aria-hidden="true">
                          {MARK[tier]}
                        </span>
                      </>
                    ) : (
                      <span className="heat-none">{copy.notEnoughData}</span>
                    )}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Legend({ copy }: { copy: ReliabilityCopy }) {
  return (
    <ul className="heat-legend" aria-label={copy.legendLabel}>
      {TIERS.map((tier) => (
        <li key={tier}>
          <span className="heat-swatch" data-tier={tier} aria-hidden="true">
            {MARK[tier]}
          </span>
          {copy.tiers[tier]}
        </li>
      ))}
    </ul>
  );
}

function CellDetail({ cell, grid, language, copy }: { cell: ReliabilityCellResult; grid: ReliabilityGridResult; language: Language; copy: ReliabilityCopy }) {
  const percent = (share: number) => formatPercent(share, language);
  const cancelled = cell.cancelled_share === null ? null : percent(cell.cancelled_share);
  return (
    <section className="guide-card heat-detail" aria-live="polite">
      <h3>
        {copy.dayTypes[cell.day_type]}, {formatHourRange(cell.hour, language)}
      </h3>
      {cell.status === 'ok' ? (
        <dl>
          <dt>{copy.onTime}</dt>
          <dd>{percent(cell.on_time_share)}</dd>
          <dt>{copy.late}</dt>
          <dd>{percent(cell.late_share)}</dd>
          <dt>{copy.early}</dt>
          <dd>{percent(cell.early_share)}</dd>
          <dt>{copy.median}</dt>
          <dd>{formatDelay(cell.median_delay_seconds, language)}</dd>
          <dt>{copy.p90}</dt>
          <dd>{formatDelay(cell.p90_delay_seconds, language)}</dd>
          {cancelled !== null && (
            <>
              <dt>{copy.cancelled}</dt>
              <dd>{cancelled}</dd>
            </>
          )}
          <dt>{copy.trips}</dt>
          <dd>{cell.trips}</dd>
          <dt>{copy.daysCovered}</dt>
          <dd>{cell.days_covered}</dd>
          <dt>{copy.observations}</dt>
          <dd>{cell.n}</dd>
        </dl>
      ) : (
        <>
          <p>{copy.detailNotEnough}</p>
          <dl>
            <dt>{copy.observations}</dt>
            <dd>{copy.progress(cell.n, grid.min_observations)}</dd>
            <dt>{copy.trips}</dt>
            <dd>{copy.progress(cell.trips, grid.min_trips)}</dd>
            <dt>{copy.daysCovered}</dt>
            <dd>{copy.progress(cell.days_covered, grid.min_days)}</dd>
            {cancelled !== null && (
              <>
                <dt>{copy.cancelled}</dt>
                <dd>{cancelled}</dd>
              </>
            )}
          </dl>
        </>
      )}
    </section>
  );
}

function ReliabilityTable({ grid, language, copy }: { grid: ReliabilityGridResult; language: Language; copy: ReliabilityCopy }) {
  const percent = (share: number) => formatPercent(share, language);
  return (
    <div className="table-wrap">
      <table className="reliability-table">
        <caption>{copy.tableCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.tableDay}</th>
            <th scope="col">{copy.hour}</th>
            <th scope="col" className="number">{copy.tableOnTime}</th>
            <th scope="col" className="number">{copy.tableLate}</th>
            <th scope="col" className="number">{copy.tableMedian}</th>
            <th scope="col" className="number">{copy.tableP90}</th>
            <th scope="col" className="number">{copy.tableCancelled}</th>
            <th scope="col" className="number">{copy.tableTrips}</th>
            <th scope="col" className="number">{copy.tableDays}</th>
            <th scope="col" className="number">{copy.observations}</th>
          </tr>
        </thead>
        <tbody>
          {grid.cells.map((cell) => (
            <tr key={cellKey(cell)}>
              <th scope="row" className="reliability-row-head">
                {copy.dayTypes[cell.day_type]}
                <span className="reliability-row-hour">{` · ${formatHour(cell.hour, language)}`}</span>
              </th>
              <td className="reliability-hour-cell">{formatHour(cell.hour, language)}</td>
              {cell.status === 'ok' ? (
                <>
                  <td className="number" data-label={copy.tableOnTime}>{percent(cell.on_time_share)}</td>
                  <td className="number" data-label={copy.tableLate}>{percent(cell.late_share)}</td>
                  <td className="number" data-label={copy.tableMedian}>{formatDelay(cell.median_delay_seconds, language)}</td>
                  <td className="number" data-label={copy.tableP90}>{formatDelay(cell.p90_delay_seconds, language)}</td>
                </>
              ) : (
                <td colSpan={4} data-label={copy.tableOnTime}>{copy.notEnoughData}</td>
              )}
              <td className="number" data-label={copy.tableCancelled}>{cell.cancelled_share === null ? '-' : percent(cell.cancelled_share)}</td>
              <td className="number" data-label={copy.tableTrips}>{cell.trips}</td>
              <td className="number" data-label={copy.tableDays}>{cell.days_covered}</td>
              <td className="number" data-label={copy.observations}>{cell.n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
