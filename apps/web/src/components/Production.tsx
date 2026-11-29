import { formatAlberta, petrinexMonths } from '@grain/domain';
import { useEffect, useMemo, useState } from 'react';

import { apiJson } from '../lib/api';

/**
 * Monthly production on the oil and gas map (F-252 step 3): a well's months on its card, and the
 * formation's total by month in the Wells panel. Petrinex's public data, used on the owner's
 * decision (docs/DECISIONS.md, 2026-11-20): its name and Crown copyright are shown, and nothing
 * here offers a download. Every number is a volume as published; nothing is estimated.
 *
 * One small chart per product, each on its own scale: oil, condensate and water are in m³, gas
 * in 10³ m³, so they never share an axis.
 */

export type Product = 'oil' | 'gas' | 'condensate' | 'water';

export interface ProductionMonth {
  month: string;
  oil: number | null;
  gas: number | null;
  water: number | null;
  condensate: number | null;
  hours?: number | null;
  wells?: number;
}

export interface ProductionAnswer {
  source: {
    name: string;
    loadedAt: string | null;
    firstMonth: string | null;
    lastMonth: string | null;
    /** The newest Petrinex load the answer was read after (F-338-D1-01); null before any. */
    revision?: string | null;
  };
  months: ProductionMonth[];
  /**
   * Months whose line Petrinex's file could not be read (F-338), "YYYY-MM": not known, so never
   * shown, added or counted as zero. Absent from a server before F-338.
   */
  notRead?: string[];
}

/** The months any of the answers could not read, once each, oldest first (F-338). */
export function notReadOf(answers: readonly ProductionAnswer[]): string[] {
  return [...new Set(answers.flatMap((a) => a.notRead ?? []))].sort();
}

/** How many named in a notice before "and N more". */
const NOT_READ_NAMED = 6;

/** "2 months not read …: Mar 2026, Apr 2026", at most NOT_READ_NAMED named. */
export function notReadText(months: readonly string[], lead: string): string {
  const named = months.slice(0, NOT_READ_NAMED).map(monthLabel).join(', ');
  const more = months.length - NOT_READ_NAMED;
  const count = `${String(months.length)} ${months.length === 1 ? 'month' : 'months'}`;
  return `${count} ${lead}: ${named}${more > 0 ? `, and ${String(more)} more` : ''}.`;
}

/** The source line, with the load's date: for a panel where the notice is all there is. */
function sourceLine(source: { name: string; loadedAt: string | null }): string {
  return `${source.name}${source.loadedAt ? `, loaded ${formatAlberta(source.loadedAt, { weekday: false })}` : ''}. Not an official record.`;
}

export const PRODUCTS: readonly { key: Product; label: string; unit: string }[] = [
  { key: 'oil', label: 'Oil', unit: 'm³' },
  { key: 'gas', label: 'Gas', unit: '10³ m³' },
  { key: 'condensate', label: 'Condensate', unit: 'm³' },
  { key: 'water', label: 'Water', unit: 'm³' },
];

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "2026-08" → "Aug 2026". */
export function monthLabel(month: string): string {
  const [year, m] = month.split('-');
  return `${MONTH_NAMES[Number(m) - 1] ?? ''} ${year ?? ''}`.trim();
}

/** A volume for reading: whole numbers from 100 up, one decimal below. */
export function volumeText(value: number): string {
  return value.toLocaleString('en-CA', { maximumFractionDigits: value >= 100 ? 0 : 1 });
}

/**
 * One product over every month of the load: the value of each month (null where the well, or
 * the formation, has no line that month), and their sum.
 */
export function productSeries(
  answer: ProductionAnswer,
  product: Product,
): { months: string[]; values: (number | null)[]; total: number; any: boolean } {
  const { firstMonth, lastMonth } = answer.source;
  const byMonth = new Map(answer.months.map((m) => [m.month, m[product]]));
  // Every calendar month in between, so a month with no line is a gap, never closed up: over the
  // history known, or, when it is not known, from the first month read to the last (F-331-R5-03).
  const read = answer.months.map((m) => m.month).sort();
  const from = firstMonth ?? read[0];
  const to = lastMonth ?? read.at(-1);
  const months = from && to && from <= to ? petrinexMonths(from, to) : read;
  const values = months.map((m) => byMonth.get(m) ?? null);
  let total = 0;
  for (const v of values) total += v ?? 0;
  return { months, values, total, any: values.some((v) => v !== null && v > 0) };
}

const W = 260;
const H = 40;

/**
 * The line of the months that have a value, broken where a month has none. A month alone
 * between two empty ones is drawn as a dot (a line to itself, with the line's round ends).
 */
export function seriesPath(values: readonly (number | null)[], max: number): string {
  const step = values.length > 1 ? W / (values.length - 1) : 0;
  let path = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    const x = Math.round(i * step * 10) / 10;
    const y = Math.round((H - 1 - (max > 0 ? v / max : 0) * (H - 3)) * 10) / 10;
    const alone = !pen && (values[i + 1] ?? null) === null;
    path += `${pen ? 'L' : 'M'}${String(x)} ${String(y)}${alone ? `L${String(x)} ${String(y)}` : ''}`;
    pen = true;
  });
  return path;
}

function MiniSeries({
  label,
  unit,
  months,
  values,
  at,
  onAt,
  marks = [],
  notRead,
}: {
  label: string;
  unit: string;
  months: readonly string[];
  values: readonly (number | null)[];
  /** The month pointed at, shared by the charts of one group; null when none. */
  at: number | null;
  onAt?: (index: number | null) => void;
  /** Months marked with a thin dashed line: where another leg of the well starts (F-258). */
  marks?: readonly number[];
  /** Months not read (F-338): pointed at, they read "not read", not "none". */
  notRead?: ReadonlySet<string>;
}) {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  const last = values.reduce<number>((found, v, i) => (v === null ? found : i), -1);
  const shown = at ?? last;
  const value = shown >= 0 ? (values[shown] ?? null) : null;
  const step = values.length > 1 ? W / (values.length - 1) : 0;
  const y = value === null ? null : H - 1 - (max > 0 ? value / max : 0) * (H - 3);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">
          {label} <span className="font-normal text-muted-foreground">{unit} a month</span>
        </span>
        <span className="text-muted-foreground tabular-nums">
          {shown >= 0 && months[shown] ? `${monthLabel(months[shown])}: ` : ''}
          <span className="text-foreground">
            {value !== null
              ? volumeText(value)
              : notRead?.has(months[shown] ?? '')
                ? 'not read'
                : 'none'}
          </span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="mt-0.5 block h-10 w-full overflow-visible text-foreground"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label}, ${unit} a month, ${months[0] ? monthLabel(months[0]) : ''} to ${
          months.at(-1) ? monthLabel(months.at(-1) ?? '') : ''
        }; highest month ${volumeText(max)}`}
        onPointerMove={
          onAt &&
          ((event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const ratio = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
            onAt(Math.max(0, Math.min(values.length - 1, Math.round(ratio * (values.length - 1)))));
          })
        }
        onPointerLeave={
          onAt &&
          (() => {
            onAt(null);
          })
        }
      >
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="currentColor" strokeOpacity="0.2" />
        {marks.map((index) => (
          <line
            key={index}
            data-leg-start={months[index]}
            x1={index * step}
            x2={index * step}
            y1="0"
            y2={H}
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeDasharray="2 2"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path
          d={seriesPath(values, max)}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {at !== null && (
          <line
            x1={at * step}
            x2={at * step}
            y1="0"
            y2={H}
            stroke="currentColor"
            strokeOpacity="0.35"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {at !== null && y !== null && <circle cx={at * step} cy={y} r="2.5" fill="currentColor" />}
      </svg>
    </div>
  );
}

/** The charts of the products that have any volume, with one month pointed at in all of them. */
export function ProductionCharts({
  answer,
  interactive,
  starts = [],
}: {
  answer: ProductionAnswer;
  interactive: boolean;
  /** The months another leg of the well starts producing, marked on every chart (F-258). */
  starts?: readonly string[];
}) {
  const [at, setAt] = useState<number | null>(null);
  const series = useMemo(
    () => PRODUCTS.map((p) => ({ ...p, ...productSeries(answer, p.key) })).filter((s) => s.any),
    [answer],
  );
  const notRead = useMemo(() => new Set(answer.notRead ?? []), [answer]);
  if (series.length === 0) return null;
  const months = series[0]?.months ?? [];
  const marks = starts.map((month) => months.indexOf(month)).filter((index) => index > 0);
  return (
    <div className="flex flex-col gap-2">
      {series.map((s) => (
        <MiniSeries
          key={s.key}
          label={s.label}
          unit={s.unit}
          months={s.months}
          values={s.values}
          at={interactive ? at : null}
          marks={marks}
          notRead={notRead}
          {...(interactive && { onAt: setAt })}
        />
      ))}
      <div className="flex justify-between text-[0.6875rem] text-muted-foreground tabular-nums">
        <span>{months[0] ? monthLabel(months[0]) : ''}</span>
        <span>{months.at(-1) ? monthLabel(months.at(-1) ?? '') : ''}</span>
      </div>
      {answer.source.firstMonth === null && (
        <p className="text-[0.6875rem] text-muted-foreground">
          Figures kept from earlier loads, not yet confirmed by a full Petrinex load: a month, or a
          well or leg in a total, may be missing, so each figure is the sum of the lines kept.
        </p>
      )}
    </div>
  );
}

interface Loaded {
  key: string;
  answers: ProductionAnswer[] | null;
}

/** Whether answers were all read after the same newest load (F-338-D1-01). */
export function oneLoad(answers: readonly ProductionAnswer[]): boolean {
  const revisions = new Set(answers.map((a) => a.source.revision ?? null));
  return revisions.size <= 1;
}

/**
 * Reads production answers (one address each) after a short wait, so passing over wells asks for
 * none of them. Nothing is kept between openings (the owner, 2026-11-28, on F-338-D1-01): each
 * opening asks the server again, so a load since is always seen. All of them, or none, and all
 * read after the same load: a well's total is never shown with a leg missing, nor with legs of
 * two loads. Answers of two loads are asked for once more; still two, the reading fails.
 */
export function useProductions(paths: readonly string[], token: string, waitMs: number) {
  const key = paths.join('\n');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (key === '') return;
    const controller = new AbortController();
    const readAll = () =>
      Promise.all(
        key
          .split('\n')
          .map((path) => apiJson<ProductionAnswer>(path, token, { signal: controller.signal })),
      );
    const timer = window.setTimeout(() => {
      readAll()
        .then(async (answers) => (oneLoad(answers) ? answers : readAll()))
        .then((answers) => {
          setLoaded({ key, answers: oneLoad(answers) ? answers : null });
        })
        .catch(() => {
          if (!controller.signal.aborted) setLoaded({ key, answers: null });
        });
    }, waitMs);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, token, waitMs]);
  if (paths.length === 0) return { answers: null, state: 'idle' as const };
  if (loaded?.key !== key) return { answers: null, state: 'loading' as const };
  if (loaded.answers === null) return { answers: null, state: 'failed' as const };
  return { answers: loaded.answers, state: 'ok' as const };
}

function useProduction(path: string | null, token: string, waitMs: number) {
  const { answers, state } = useProductions(path === null ? [] : [path], token, waitMs);
  const answer = answers?.[0];
  if (answer) return { answer, state: 'ok' as const };
  return { answer: null, state: state === 'ok' ? ('loading' as const) : state };
}

/**
 * A well's production: its legs' months added together (F-258). A month is empty only when no
 * leg has a line; `starts` are the months a leg begins producing after another already has.
 */
export function productionTotal(answers: readonly ProductionAnswer[]): {
  answer: ProductionAnswer | null;
  starts: string[];
} {
  const [first] = answers;
  if (!first) return { answer: null, starts: [] };
  const add = (a: number | null, b: number | null) =>
    a === null ? b : b === null ? a : Math.round((a + b) * 1000) / 1000;
  const byMonth = new Map<string, ProductionMonth>();
  const begins: string[] = [];
  // A month a leg could not read is not known for the well: never the other legs' alone (F-338).
  const notRead = notReadOf(answers);
  const skipped = new Set(notRead);
  for (const { months } of answers) {
    const begin = months.map((m) => m.month).sort()[0];
    if (begin !== undefined) begins.push(begin);
    for (const m of months) {
      if (skipped.has(m.month)) continue;
      const sum = byMonth.get(m.month);
      byMonth.set(
        m.month,
        sum
          ? {
              month: m.month,
              oil: add(sum.oil, m.oil),
              gas: add(sum.gas, m.gas),
              water: add(sum.water, m.water),
              condensate: add(sum.condensate, m.condensate),
            }
          : { month: m.month, oil: m.oil, gas: m.gas, water: m.water, condensate: m.condensate },
      );
    }
  }
  begins.sort();
  // The legs' histories together (F-331): the months every leg is known for, from the latest
  // first month to the earliest last month; not known when one leg's is not.
  const firsts = answers.map((a) => a.source.firstMonth);
  const lasts = answers.map((a) => a.source.lastMonth);
  const known = (months: (string | null)[]): months is string[] => months.every((m) => m !== null);
  const from = known(firsts) ? ([...firsts].sort().at(-1) ?? null) : null;
  const to = known(lasts) ? ([...lasts].sort()[0] ?? null) : null;
  // Legs that share no month known are not known together (F-331-R6-01).
  const shared = from !== null && to !== null && from <= to;
  const source = {
    ...first.source,
    firstMonth: shared ? from : null,
    lastMonth: shared ? to : null,
  };
  return {
    answer: {
      source,
      months: [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)),
      notRead,
    },
    // The first leg to produce starts the well; each later one is a new leg starting.
    starts: [...new Set(begins.slice(1))].filter((month) => month !== begins[0]),
  };
}

/** A leg's production address. */
export function wellProductionPath(organizationId: string, uwi: string): string {
  return `/petroleum/production/well?${new URLSearchParams({ organization_id: organizationId, uwi }).toString()}`;
}

/**
 * A well's monthly production, on its card: one leg's, or several legs' added together with a
 * mark where a later leg starts (F-258).
 */
export function WellProduction({
  uwis,
  organizationId,
  token,
  interactive = false,
}: {
  /** The legs to add together: every leg of the well, or the one chosen. */
  uwis: readonly string[];
  organizationId: string;
  token: string;
  /** Whether pointing at a chart shows that month (a card kept open). */
  interactive?: boolean;
}) {
  const { answers, state } = useProductions(
    uwis.map((uwi) => wellProductionPath(organizationId, uwi)),
    token,
    250,
  );
  const { answer, starts } = useMemo(() => productionTotal(answers ?? []), [answers]);
  if (state === 'loading') {
    return <p className="mt-2 text-xs text-muted-foreground">Production: loading…</p>;
  }
  if (state === 'failed') {
    return <p className="mt-2 text-xs text-muted-foreground">Production could not be loaded.</p>;
  }
  if (!answer?.source.loadedAt) return null;
  const { firstMonth } = answer.source;
  const notRead = answer.notRead ?? [];
  const notice =
    notRead.length > 0 ? (
      <p className="text-xs text-muted-foreground" data-not-read>
        {notReadText(notRead, 'not read in Petrinex’s file, not shown or added')}
      </p>
    ) : null;
  // A notice always says whose file and of when: the charts beside it may be empty, even with rows
  // kept outside their months (F-338-2-D1-04).
  const noticed = notice ? (
    <>
      {notice}
      <p className="text-[0.6875rem] text-muted-foreground">{sourceLine(answer.source)}</p>
    </>
  ) : null;
  if (answer.months.length === 0 && noticed) {
    return <div className="mt-2 flex flex-col gap-1 border-t pt-2">{noticed}</div>;
  }
  if (answer.months.length === 0) {
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        {firstMonth
          ? `No production reported since ${monthLabel(firstMonth)}.`
          : 'No production kept for this well, whose history is not yet confirmed by a full Petrinex load.'}
      </p>
    );
  }
  return (
    <div className="mt-2 flex flex-col gap-1 border-t pt-2">
      <ProductionCharts answer={answer} interactive={interactive} starts={starts} />
      {noticed}
    </div>
  );
}

/** The formation's total production by month, in the Wells panel. */
export function FormationProduction({
  formation,
  name,
  organizationId,
  token,
}: {
  /** The play's key ("duvernay"). */
  formation: string;
  name: string;
  organizationId: string;
  token: string;
}) {
  const query = new URLSearchParams({ organization_id: organizationId, formation });
  const { answer, state } = useProduction(
    `/petroleum/production/formation?${query.toString()}`,
    token,
    0,
  );
  if (state !== 'ok' || !answer.source.loadedAt) return null;
  const notRead = answer.notRead ?? [];
  if (answer.months.length === 0 && notRead.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {name} production
      </p>
      <ProductionCharts answer={answer} interactive />
      {notRead.length > 0 && (
        <p className="text-xs text-muted-foreground" data-not-read>
          {notReadText(notRead, 'left out, as a well’s line was not read in Petrinex’s file')}
        </p>
      )}
      {answer.months.length === 0 && (
        <p className="text-[0.6875rem] text-muted-foreground">{sourceLine(answer.source)}</p>
      )}
    </div>
  );
}

/**
 * What the formation's charts show and where the numbers come from, for the panel's "About this
 * data" (Petrinex's terms ask that Crown copyright be acknowledged). Nothing before a load.
 */
export function FormationProductionAbout({
  formation,
  organizationId,
  token,
}: {
  formation: string;
  organizationId: string;
  token: string;
}) {
  const query = new URLSearchParams({ organization_id: organizationId, formation });
  const { answer, state } = useProduction(
    `/petroleum/production/formation?${query.toString()}`,
    token,
    0,
  );
  if (state !== 'ok' || !answer.source.loadedAt) return null;
  if (answer.months.length === 0 && (answer.notRead ?? []).length === 0) return null;
  const { firstMonth, lastMonth } = answer.source;
  // The count is of the last month with a row, named, which is not the last month of the history
  // when that one was not read (F-338-2-D1-02).
  const lastRow = answer.months.at(-1);
  const wells = lastRow?.wells;
  return (
    <p>
      Production: the total of the formation's wells, by month
      {firstMonth && lastMonth ? `, ${monthLabel(firstMonth)} to ${monthLabel(lastMonth)}` : ''}
      {wells !== undefined && lastRow
        ? `; ${wells.toLocaleString('en-CA')} wells in ${monthLabel(lastRow.month)}`
        : ''}
      . Point at a chart for a month.
      {firstMonth
        ? ` A well drilled before ${monthLabel(firstMonth)} shows only its production since then.`
        : ''}{' '}
      {answer.source.name}. Not an official record.
    </p>
  );
}

/** GET /petroleum/production/not-read (F-338). */
export interface NotReadAnswer {
  source: { name: string; loadedAt: string | null; revision: string | null };
  latestLoadNotRead: number | null;
  total: number;
  items: { uwi: string; month: string }[];
}

/**
 * The well-months not read now, across all wells, in the play's Production fold (the owner,
 * 2026-11-29). Read each time the fold opens, as the fold mounts it only while open; never kept,
 * by this page or the browser's own cache (F-338-2-D1-05). Nothing shown while there are none.
 */
export function NotReadList({ organizationId, token }: { organizationId: string; token: string }) {
  const [loaded, setLoaded] = useState<NotReadAnswer | 'failed' | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ organization_id: organizationId });
    apiJson<NotReadAnswer>(`/petroleum/production/not-read?${query.toString()}`, token, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(setLoaded)
      .catch(() => {
        if (!controller.signal.aborted) setLoaded('failed');
      });
    return () => {
      controller.abort();
    };
  }, [organizationId, token]);
  if (loaded === null) return null;
  if (loaded === 'failed') {
    return (
      <p className="text-xs text-muted-foreground">The months not read could not be loaded.</p>
    );
  }
  if (loaded.total === 0) return null;
  const more = loaded.total - loaded.items.length;
  return (
    <div className="flex flex-col gap-1" aria-label="Months not read">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Months not read in Petrinex’s files
      </p>
      <p className="text-xs">
        {loaded.total.toLocaleString('en-CA')} {loaded.total === 1 ? 'well-month' : 'well-months'}{' '}
        across all wells: not shown or added anywhere on the map.
      </p>
      <ul className="flex flex-col gap-0.5 text-xs tabular-nums">
        {loaded.items.map((item) => (
          <li key={`${item.uwi} ${item.month}`}>
            <span className="font-mono">{item.uwi}</span> · {monthLabel(item.month)}
          </li>
        ))}
      </ul>
      {more > 0 && (
        <p className="text-xs text-muted-foreground">and {more.toLocaleString('en-CA')} more.</p>
      )}
      <p className="text-[0.6875rem] text-muted-foreground">{sourceLine(loaded.source)}</p>
    </div>
  );
}
