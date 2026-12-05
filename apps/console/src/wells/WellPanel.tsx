// The well's panel (F17; F-456-8), at the map's top right as the board draws it: the well's UWI,
// its status, Overview and Production, Zoom to well and Open the record.
//
// What it keeps: the picked well's row, with the source and the month of oil of the answer that
// gave it (F-456-8-D1-03), held by the workspace until the person closes the panel or picks
// another well, whatever later answers say (the lesson of F-458). The production answer is asked
// for the first time the Production tab is shown, once per pick, and kept in this component's
// memory only: the workspace mounts a new panel for each well, so a new pick, Close or sign-out
// stops the request and drops the answer, and an answer of a stopped request is never shown.

import { ST37_STATUS_LABELS } from '@grain/domain';
import { useEffect, useState, type RefObject } from 'react';

import { Icon, PATHS } from '../frame/icons';
import { WELL_STATUS_COLOURS, WELL_STATUS_TAGS } from '../styles/tokens';
import type { OilMonth, WellRow, WellsAnswer } from './answer';
import { count, day, dayOf, month, unit } from './format';
import { wellsDate } from './legendParts';
import {
  oilWindow,
  productionShape,
  type ProductionAnswer,
  type ProductionSource,
  type WindowMonth,
} from './production';
import { oilOf } from './table';

/** The picked well, with what dates it (F-456-8-D1-03). */
export interface PickedWell {
  row: WellRow;
  source: WellsAnswer['source'];
  madeUp: boolean;
  oilMonth: OilMonth | undefined;
}

type Production =
  { phase: 'loading' } | { phase: 'failed' } | { phase: 'ready'; answer: ProductionAnswer };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** A list of months as "Mar 2026, Jun 2026". */
const monthList = (months: readonly WindowMonth[]) => months.map((m) => month(m.month)).join(', ');

/** What the tag over the chart says of the preliminary months, from the answer only. */
export function preliminaryText(window: readonly WindowMonth[]): string | null {
  const marked = window.filter((m) => m.preliminary);
  if (marked.length === 0) return null;
  const last = window.slice(window.length - marked.length);
  if (last.every((m) => m.preliminary)) {
    if (marked.length === 1) return 'Last month preliminary';
    if (marked.length === 2) return 'Last two preliminary';
    return `Last ${String(marked.length)} preliminary`;
  }
  return `Preliminary: ${monthList(marked)}`;
}

/** The chart's words for a screen reader: every month, and what is not known of it. */
function chartLabel(window: readonly WindowMonth[], oilUnit: string): string {
  const parts = window.map((m) => {
    const v = m.value;
    const what =
      v.kind === 'known'
        ? count(v.oil)
        : v.kind === 'not-read'
          ? 'not read'
          : v.kind === 'not-reported'
            ? 'not reported'
            : 'not known';
    return `${month(m.month)} ${what}${m.preliminary && v.kind === 'known' ? ' (preliminary)' : ''}`;
  });
  return `Oil by month, ${oilUnit}: ${parts.join(', ')}`;
}

function OilChart({ answer }: { answer: ProductionAnswer }) {
  const window = oilWindow(answer);
  const oilUnit = unit(answer.units.oil);
  const known = window.flatMap((m) => (m.value.kind === 'known' ? [m.value.oil] : []));
  // Only known volumes set the scale; a month not known is never counted (the contract).
  const top = Math.max(0, ...known);
  const tag = preliminaryText(window);
  const notRead = window.filter((m) => m.value.kind === 'not-read');
  const notKnown = window.filter((m) => m.value.kind === 'unknown' || m.value.kind === 'outside');
  const notReported = window.filter((m) => m.value.kind === 'not-reported');
  const first = window[0];
  const last = window[window.length - 1];
  return (
    <>
      <div className="chart-head">
        <span className="chart-title">Oil by month, {oilUnit}</span>
        {tag && <span className="tag-preliminary">{tag}</span>}
      </div>
      <div className="oil-chart" role="img" aria-label={chartLabel(window, oilUnit)}>
        {window.map((m) => {
          const v = m.value;
          const height = v.kind === 'known' && top > 0 ? Math.round((v.oil / top) * 92) : 0;
          return (
            <span key={m.month} className="oil-slot" data-month={m.month} data-kind={v.kind}>
              {v.kind === 'known' && height > 0 && (
                <span
                  className={m.preliminary ? 'oil-bar preliminary' : 'oil-bar'}
                  style={{ height: `${String(height)}px` }}
                />
              )}
            </span>
          );
        })}
      </div>
      {first && last && (
        <div className="chart-axis small quiet">
          <span>{month(first.month)}</span>
          <span>{month(last.month)}</span>
        </div>
      )}
      {notRead.length > 0 && <p className="small">Not read: {monthList(notRead)}.</p>}
      {notKnown.length > 0 && <p className="small">Oil not known: {monthList(notKnown)}.</p>}
      {notReported.length > 0 && <p className="small">Not reported: {monthList(notReported)}.</p>}
    </>
  );
}

function ProductionTab({
  state,
  statusWord,
  madeUp,
  onRetry,
}: {
  state: Production;
  statusWord: string;
  madeUp: boolean;
  onRetry: () => void;
}) {
  if (state.phase === 'loading') return <p className="quiet">Loading the production…</p>;
  if (state.phase === 'failed')
    return (
      <p className="quiet">
        The production could not be loaded.{' '}
        <button type="button" className="link" onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  const { answer } = state;
  const { name, lastMonth, loadedAt } = answer.source;
  // No load, no date: never a date made from nothing (F-456-8-R1-06).
  const dateLine =
    `${name}: ` +
    (loadedAt === null
      ? 'not loaded'
      : (lastMonth ? `production to ${month(lastMonth)}, ` : '') + `loaded ${dayOf(loadedAt)}`) +
    (madeUp ? ' (made up)' : '');
  const shape = productionShape(answer);
  const window = oilWindow(answer);
  const first = window[0];
  const last = window[window.length - 1];
  const tag = preliminaryText(window);
  return (
    <>
      <p className="small quiet">{dateLine}</p>
      {shape === 'chart' ? (
        <OilChart answer={answer} />
      ) : (
        <>
          {/* The months the answer calls preliminary stay marked beside the zeros (F-456-8-R1-04). */}
          {tag && (
            <div className="chart-head">
              <span className="tag-preliminary">{tag}</span>
            </div>
          )}
          <p className="quiet">
            {shape === 'oil-zeros' ? (
              'No oil reported.'
            ) : (
              <>No production reported: this well is {statusWord}.</>
            )}
            {shape !== 'empty' && first && last && (
              <>
                {' '}
                The oil of every month from {month(first.month)} to {month(last.month)} is 0{' '}
                {unit(answer.units.oil)}.
              </>
            )}
          </p>
        </>
      )}
    </>
  );
}

export function WellPanel({
  picked,
  production,
  canZoom,
  zoomReason,
  headingRef,
  onZoom,
  onNotBuilt,
  onClose,
  hidden = false,
}: {
  picked: PickedWell;
  production: ProductionSource;
  /** Whether Zoom to well can fly there (a map, and a point for the well). */
  canZoom: boolean;
  /** Why it cannot, said on the button. */
  zoomReason: string | undefined;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onZoom: () => void;
  onNotBuilt: (text: string) => void;
  onClose: () => void;
  /**
   * Set aside while the layer's editor has the place they share (F-462): kept mounted, so its tab
   * and its production answer stay, but not drawn and out of the tab order.
   */
  hidden?: boolean;
}) {
  const { row, source, madeUp, oilMonth } = picked;
  const [tab, setTab] = useState<'overview' | 'production'>('overview');
  // Asked for the first time Production is shown, then kept for this well.
  const [wanted, setWanted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Production>({ phase: 'loading' });

  useEffect(() => {
    if (!wanted) return;
    const c = new AbortController();
    setState({ phase: 'loading' });
    production.wellProduction(row.uwi, c.signal).then(
      (answer) => {
        if (!c.signal.aborted) setState({ phase: 'ready', answer });
      },
      (error: unknown) => {
        if (!c.signal.aborted && !isAbort(error)) setState({ phase: 'failed' });
      },
    );
    return () => {
      c.abort();
    };
  }, [wanted, attempt, production, row.uwi]);

  const status = ST37_STATUS_LABELS[row.statusClass];
  const tag = WELL_STATUS_TAGS[row.statusClass];
  const notDrilled = row.statusClass === 'licensed';
  const oil = oilMonth ? oilOf(row, oilMonth) : null;
  const rows: [string, string, string?][] = [
    ['Operator', row.licensee ?? '—'],
    ['Licence', row.licenceNumber, 'mono'],
    ['Field', row.fieldName ?? '—'],
    ['Spud date', row.spudDate ?? (notDrilled ? '—, not drilled' : '—'), 'num'],
    [
      'Total depth',
      typeof row.totalDepthM === 'number'
        ? `${count(row.totalDepthM)} m`
        : notDrilled
          ? '—, not drilled'
          : '—',
      'num',
    ],
  ];
  if (oilMonth)
    rows.push([
      `Oil, ${month(oilMonth.month)}`,
      oil === null
        ? '—, not known'
        : `${count(oil)} ${unit(oilMonth.unit)}${oilMonth.preliminary ? ', preliminary' : ''}`,
      'num',
    ]);
  const dateLine =
    wellsDate({ phase: 'ready', source, truncated: false, wells: [] }, madeUp) +
    (oilMonth ? `; oil loaded ${day(oilMonth.loadedOn)}` : '');

  const tabs = [
    ['overview', 'Overview'],
    ['production', 'Production'],
  ] as const;

  return (
    <section
      className="well-panel glass"
      hidden={hidden}
      aria-labelledby="well-panel-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="well-panel-head">
        <div className="well-panel-title">
          <span className="small quiet">Well</span>
          <h2 id="well-panel-title" className="mono" ref={headingRef} tabIndex={-1}>
            {row.uwi}
          </h2>
        </div>
        <button type="button" className="ib" aria-label="Close the well" onClick={onClose}>
          <Icon d={PATHS.close} size={14} box={10} />
        </button>
      </div>
      <div className="well-panel-tags">
        <span className="status-tag" style={{ background: tag.ground, color: tag.text }}>
          <span
            className="status-dot"
            style={{ background: WELL_STATUS_COLOURS[row.statusClass] }}
          />
          {status}
        </span>
        {madeUp && <span className="chip">Made-up records</span>}
      </div>
      <div role="tablist" aria-label="The well" className="panel-tabs">
        {tabs.map(([key, name]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`well-tab-${key}`}
            aria-selected={tab === key}
            aria-controls="well-panel-body"
            onClick={() => {
              setTab(key);
              if (key === 'production') setWanted(true);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        id="well-panel-body"
        role="tabpanel"
        aria-labelledby={`well-tab-${tab}`}
        className="well-panel-body"
      >
        {tab === 'overview' ? (
          <>
            <dl className="well-facts">
              {rows.map(([k, v, cls]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd className={cls}>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="small quiet">{dateLine}</p>
          </>
        ) : (
          <ProductionTab
            state={state}
            statusWord={status.toLowerCase()}
            madeUp={production.madeUp}
            onRetry={() => {
              setAttempt((n) => n + 1);
            }}
          />
        )}
      </div>
      <div className="well-panel-actions">
        <button
          type="button"
          className="button"
          disabled={!canZoom}
          title={canZoom ? undefined : zoomReason}
          onClick={onZoom}
        >
          Zoom to well
        </button>
        <button
          type="button"
          className="button button-main"
          onClick={() => {
            onNotBuilt('The well’s page is not built yet.');
          }}
        >
          Open the record
        </button>
      </div>
    </section>
  );
}
