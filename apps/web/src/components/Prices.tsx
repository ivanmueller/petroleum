// Alberta's royalty prices on the oil and gas map's side card (F-285 part 2): every price the
// "Load prices" workflow stored, one small chart a series, a product at a time. Nothing is drawn
// on the map. Prices are shown as the province wrote them; the charts draw them as numbers only.
import type { MapSettings } from '@grain/domain';
import { useEffect, useMemo, useState } from 'react';

import { ApiError, apiJson } from '../lib/api';
import { FilterChip, MapSection, SIDE_LABEL } from './MapSide';
import { monthLabel } from './Production';

/**
 * One month's price, as the route sends it (F-332): a fourth element, when present, is when the
 * latest load that did read it ran: the price was not among the latest load's results and is kept
 * from that earlier read.
 */
export type PricePoint =
  | [month: string, price: string, source: number]
  | [month: string, price: string, source: number, keptFrom: string];

export interface PricesAnswer {
  load: {
    /** The load's own number as decimal text (F-332-4); absent from a Worker before it. */
    id?: string;
    loadedAt: string;
    prices: number;
    firstMonth: string | null;
    lastMonth: string | null;
    unread: number;
  } | null;
  sources: string[];
  series: {
    key: string;
    name: string;
    unit: string;
    points: PricePoint[];
    /** Months with no price that are withdrawn or not read (F-351); absent from an older Worker. */
    gaps?: [month: string, label: string, source: number][];
  }[];
}

/**
 * A timestamp's day in Alberta (YYYY-MM-DD), as every date here is shown (F-332-3-D1-04); null
 * when it is not a timestamp.
 */
export function albertaDate(iso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(iso)) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/**
 * A load's day and time in Alberta ("2030-01-01 19:30 Alberta time"), so two loads of one day
 * can be told apart (F-332-3-D1-06, R1-02); null when it is not a timestamp.
 */
export function albertaTime(iso: string): string | null {
  const day = albertaDate(iso);
  if (day === null) return null;
  const time = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
  return `${day} ${time} Alberta time`;
}

/**
 * A load as a person reads it: its number and its day and time in Alberta ("no. 12, 2030-01-01
 * 19:30 Alberta time"), so two views can tell which load each read (F-332-4, from
 * F-332-3-D1-06). Either part is left out when not known; null when neither is.
 */
export function loadLabel(load: { id?: string; loadedAt: string }): string | null {
  const parts = [
    typeof load.id === 'string' && /^[1-9]\d{0,18}$/.test(load.id) ? `no. ${load.id}` : null,
    albertaTime(load.loadedAt),
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(', ') : null;
}

/**
 * Whether a point is kept from an earlier read, and when that read ran. A point is kept exactly
 * when it has a fourth element that is a non-empty string; its date may still be unreadable, which
 * leaves it kept with no date (`from` null).
 */
export function keptOf(point: readonly unknown[]): { kept: boolean; from: string | null } {
  const from = point[3];
  if (typeof from !== 'string' || from === '') return { kept: false, from: null };
  return { kept: true, from: albertaDate(from) };
}

/** Why a month has no price, when the province did not simply publish none (F-351). */
export type GapLabel = 'withdrawn' | 'scanned' | 'not-read';

const GAP_LABELS: readonly string[] = ['withdrawn', 'scanned', 'not-read'];
/** A gap's label as the route sent it, or undefined (none published) for anything else. */
export const gapLabelOf = (label: unknown): GapLabel | undefined =>
  typeof label === 'string' && GAP_LABELS.includes(label) ? (label as GapLabel) : undefined;

/**
 * What a month with no price says (F-351; the owner, 2026-11-30): withdrawn, not read from a scan
 * (a sheet, or an oil letter), not read for any other cause (the screen names no failure), or
 * none published.
 */
export function gapText(label: GapLabel | undefined, seriesKey: string): string {
  if (label === 'withdrawn') return 'withdrawn';
  if (label === 'scanned')
    return seriesKey.startsWith('oil_') ? 'not read (scanned letter)' : 'not read (scanned sheet)';
  if (label === 'not-read') return 'not read';
  return 'none published';
}

/** "kept, last read 2030-01-01", or "kept" when the date is not known. */
const keptText = (from: string | null) => (from ? `kept, last read ${from}` : 'kept');

/** The products, each with its series as the province names them, older and newer apart. */
export const PRICE_GROUPS = [
  {
    key: 'gas',
    name: 'Gas',
    series: ['gas_reference', 'methane_isc_par', 'ethane_reference', 'ethane_par'],
  },
  {
    key: 'oil',
    name: 'Oil',
    series: ['oil_light_par', 'oil_medium_par', 'oil_heavy_par', 'oil_ultra_heavy_par'],
  },
  {
    key: 'propane',
    name: 'Propane',
    series: [
      'propane_spec_reference',
      'propane_mix_reference',
      'propane_reference',
      'propane_floor',
      'propane_par',
    ],
  },
  {
    key: 'butanes',
    name: 'Butanes',
    series: [
      'butanes_spec_reference',
      'butanes_mix_reference',
      'butanes_reference',
      'butanes_floor',
      'butanes_par',
    ],
  },
  {
    key: 'pentanes',
    name: 'Pentanes plus',
    series: [
      'pentanes_plus_spec_reference',
      'pentanes_plus_mix_reference',
      'pentanes_plus_reference',
      'pentanes_plus_par',
    ],
  },
  { key: 'sulphur', name: 'Sulphur', series: ['sulphur_default'] },
] as const;

type GroupKey = (typeof PRICE_GROUPS)[number]['key'];

export const PRICE_PERIODS = [
  { key: '5', label: '5 years', years: 5 },
  { key: '15', label: '15 years', years: 15 },
  { key: 'all', label: 'Since 1994', years: null },
] as const;

type PeriodKey = (typeof PRICE_PERIODS)[number]['key'];

/** Every month from `first` to `last` (YYYY-MM), both included. */
export function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split('-').map(Number) as [number, number];
  const [ly, lm] = last.split('-').map(Number) as [number, number];
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${String(y)}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** The first month of a period that ends at `last`: the same month `years` earlier, plus one. */
export function periodStart(last: string, years: number | null): string | null {
  if (years === null) return null;
  const [y, m] = last.split('-').map(Number) as [number, number];
  const month = m === 12 ? 1 : m + 1;
  const year = m === 12 ? y - years + 1 : y - years;
  return `${String(year)}-${String(month).padStart(2, '0')}`;
}

/** The unit for reading: "$/m3" → "$/m³". */
const unitText = (unit: string) => unit.replace('m3', 'm³');

const W = 260;
const H = 40;

/** The line of the months that have a price, broken where a month has none. */
export function pricePath(values: readonly (number | null)[], min: number, max: number): string {
  const step = values.length > 1 ? W / (values.length - 1) : 0;
  const span = max - min;
  let path = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    const x = Math.round(i * step * 10) / 10;
    const y = Math.round((H - 1 - (span > 0 ? (v - min) / span : 0.5) * (H - 3)) * 10) / 10;
    const alone = !pen && (values[i + 1] ?? null) === null;
    path += `${pen ? 'L' : 'M'}${String(x)} ${String(y)}${alone ? `L${String(x)} ${String(y)}` : ''}`;
    pen = true;
  });
  return path;
}

function PriceChart({
  seriesKey,
  name,
  unit,
  months,
  prices,
  kept,
  gaps,
  at,
  onAt,
}: {
  seriesKey: string;
  name: string;
  unit: string;
  months: readonly string[];
  /** The price as written for each month, null where the province published none. */
  prices: readonly (string | null)[];
  /** For each month: undefined when read in the latest load, else when it was last read (or null). */
  kept: readonly (string | null | undefined)[];
  /** For each month with no price: why, when withdrawn or not read; else undefined. */
  gaps: readonly (GapLabel | undefined)[];
  at: number | null;
  onAt: (index: number | null) => void;
}) {
  const values = prices.map((p) => (p === null ? null : Number(p)));
  const known = values.filter((v): v is number => v !== null);
  // From zero, unless a price is below it (a differential); a flat line sits in the middle.
  const min = Math.min(0, ...known);
  const max = Math.max(0, ...known);
  // The latest month with a price or a gap the route explains (F-351-R1-03).
  const last = values.reduce<number>(
    (found, v, i) => (v === null && gaps[i] === undefined ? found : i),
    -1,
  );
  const shown = at ?? last;
  const price = shown >= 0 ? (prices[shown] ?? null) : null;
  const step = values.length > 1 ? W / (values.length - 1) : 0;
  const value = shown >= 0 ? (values[shown] ?? null) : null;
  const span = max - min;
  const y = value === null ? null : H - 1 - (span > 0 ? (value - min) / span : 0.5) * (H - 3);
  const gapAt = (label: GapLabel | undefined) =>
    values.filter((v, i) => v === null && gaps[i] === label).length;
  const missing = gapAt(undefined);
  const notRead = gapAt('scanned') + gapAt('not-read');
  const withdrawn = gapAt('withdrawn');
  // A kept month always has a price: a gap is never marked kept.
  const keptAt = kept.flatMap((k, i) => (k !== undefined && values[i] !== null ? [i] : []));
  const shownKept = shown >= 0 && values[shown] !== null ? kept[shown] : undefined;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">
          {name} <span className="font-normal text-muted-foreground">{unitText(unit)}</span>
        </span>
        <span className="text-muted-foreground tabular-nums">
          {shown >= 0 && months[shown] ? `${monthLabel(months[shown])}: ` : ''}
          <span className="text-foreground">
            {price === null
              ? gapText(shown >= 0 ? gaps[shown] : undefined, seriesKey)
              : `$${price}`}
          </span>
          {shownKept !== undefined && <span> ({keptText(shownKept)})</span>}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="mt-0.5 block h-10 w-full overflow-visible text-foreground"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${name}, ${unitText(unit)}, ${months[0] ? monthLabel(months[0]) : ''} to ${
          months.at(-1) ? monthLabel(months.at(-1) ?? '') : ''
        }; highest ${known.length > 0 ? String(Math.max(...known)) : 'none'}, lowest ${
          known.length > 0 ? String(Math.min(...known)) : 'none'
        }${missing > 0 ? `; ${String(missing)} months not published` : ''}${
          notRead > 0 ? `; ${String(notRead)} months not read` : ''
        }${withdrawn > 0 ? `; ${String(withdrawn)} months withdrawn` : ''}${
          keptAt.length > 0 ? `; ${String(keptAt.length)} months kept from an earlier load` : ''
        }`}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const ratio = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
          onAt(Math.max(0, Math.min(values.length - 1, Math.round(ratio * (values.length - 1)))));
        }}
      >
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="currentColor" strokeOpacity="0.2" />
        <path
          d={pricePath(values, min, max)}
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
        {/* A kept month: a hollow circle, a shape rather than a colour (F-332-3). */}
        {keptAt.map((i) => {
          const v = values[i] ?? 0;
          return (
            <circle
              key={i}
              data-kept
              cx={i * step}
              cy={H - 1 - (span > 0 ? (v - min) / span : 0.5) * (H - 3)}
              r="2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
        {at !== null && y !== null && <circle cx={at * step} cy={y} r="2.5" fill="currentColor" />}
      </svg>
    </div>
  );
}

export interface Prices {
  section: (props: { open: boolean; onToggle: () => void }) => React.ReactNode;
  about: () => React.ReactNode;
  /** Every setting of the section as it is now, and a way to set some of them (F-254). */
  settings: PricesSettings;
  apply: (settings: PricesSettings) => void;
}

export type PricesSettings = NonNullable<MapSettings['prices']>;

export function usePrices(organizationId: string, token: string): Prices {
  // Off when the map opens (F-284): asked for once it is switched on.
  const [on, setOn] = useState(false);
  const [answer, setAnswer] = useState<PricesAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [group, setGroup] = useState<GroupKey>('gas');
  const [period, setPeriod] = useState<PeriodKey>('5');
  const [at, setAt] = useState<number | null>(null);

  const wanted = on && answer === null;
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    apiJson<PricesAnswer>(
      `/petroleum/prices?organization_id=${encodeURIComponent(organizationId)}`,
      token,
      { signal: controller.signal },
    )
      .then((got) => {
        setAnswer(got);
        setProblem(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setProblem(
          error instanceof ApiError && error.code === 'PETROLEUM_NOT_READY'
            ? 'The oil and gas database is being updated. Try again in a few minutes.'
            : 'The prices could not be loaded. Try again later.',
        );
      });
    return () => {
      controller.abort();
    };
  }, [wanted, organizationId, token]);

  const chosen = PRICE_GROUPS.find((g) => g.key === group) ?? PRICE_GROUPS[0];
  const view = useMemo(() => {
    if (!answer) return null;
    const bySeries = new Map(answer.series.map((s) => [s.key, s]));
    const list = chosen.series.flatMap((key) => {
      const s = bySeries.get(key);
      return s && s.points.length > 0 ? [s] : [];
    });
    // To the last month with a price or a gap the route explains (F-351-D1-01).
    const all = list
      .flatMap((s) => [
        ...s.points.map((p) => p[0]),
        ...(s.gaps ?? []).flatMap((g) => (gapLabelOf(g[1]) ? [g[0]] : [])),
      ])
      .sort();
    const first = all[0];
    const last = all.at(-1);
    if (first === undefined || last === undefined) return { months: [], charts: [] };
    const years = PRICE_PERIODS.find((p) => p.key === period)?.years ?? null;
    const start = periodStart(last, years);
    const months = monthsBetween(start !== null && start > first ? start : first, last);
    const charts = list
      .map((s) => {
        const byMonth = new Map(s.points.map((p) => [p[0], p]));
        const gapOf = new Map((s.gaps ?? []).map((g) => [g[0], g]));
        return {
          key: s.key,
          name: s.name,
          unit: s.unit,
          prices: months.map((m) => byMonth.get(m)?.[1] ?? null),
          kept: months.map((m) => {
            const p = byMonth.get(m);
            if (!p) return undefined;
            const k = keptOf(p);
            return k.kept ? k.from : undefined;
          }),
          gaps: months.map((m) => (byMonth.has(m) ? undefined : gapLabelOf(gapOf.get(m)?.[1]))),
          sources: months.map((m) => {
            const p = byMonth.get(m);
            if (p) return answer.sources[p[2]] ?? null;
            const g = gapOf.get(m);
            return g && gapLabelOf(g[1]) ? (answer.sources[g[2]] ?? null) : null;
          }),
        };
      })
      // A series with no price in the period (an older name) is left out of it.
      .filter((c) => c.prices.some((p) => p !== null));
    return { months, charts };
  }, [answer, chosen, period]);

  const pointed = at !== null && view ? (view.months[at] ?? null) : null;
  // Each series' own source for the month pointed at, one link an address, named by the series it
  // gave (F-332-4-D1-01): a gas group draws from the gas page and the monthly sheets alike.
  const pointedSources: { url: string; names: string[] }[] = [];
  if (at !== null && view) {
    for (const c of view.charts) {
      const url = c.sources[at];
      // A price's own file, or the file of a month withdrawn or not read (F-351).
      if (!url || (c.prices[at] == null && c.gaps[at] === undefined)) continue;
      const found = pointedSources.find((s) => s.url === url);
      if (found) found.names.push(c.name);
      else pointedSources.push({ url, names: [c.name] });
    }
  }
  const recent = view ? view.months.slice(-12).reverse() : [];
  // Every kept price of the period, newest first, so none is found only by pointing (D1-05).
  const keptList = view
    ? view.charts.flatMap((c) =>
        view.months.flatMap((m, i) => {
          const k = c.kept[i];
          const p = c.prices[i];
          return k !== undefined && p !== null && p !== undefined
            ? [{ key: `${c.key}:${m}`, name: c.name, unit: c.unit, month: m, price: p, from: k }]
            : [];
        }),
      )
    : [];
  keptList.sort((a, b) => b.month.localeCompare(a.month) || a.name.localeCompare(b.name));
  const tableKept = view
    ? recent.some((m) => {
        const i = view.months.indexOf(m);
        return view.charts.some((c) => c.prices[i] != null && c.kept[i] !== undefined);
      })
    : false;
  const loadedOn = answer?.load ? loadLabel(answer.load) : null;

  const section = ({ open, onToggle }: { open: boolean; onToggle: () => void }) => (
    <MapSection title="Prices" open={open} onToggle={onToggle} on={on} onSwitch={setOn}>
      {problem && <p className="text-xs text-destructive">{problem}</p>}
      {answer?.load === null && (
        <p className="text-xs text-muted-foreground">
          Not loaded yet: an admin runs Load prices (GitHub → Actions).
        </p>
      )}
      {answer?.load && view && (
        <>
          <div className="flex flex-col gap-1.5">
            <span className={SIDE_LABEL}>Product</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Product shown">
              {PRICE_GROUPS.map((g) => (
                <FilterChip
                  key={g.key}
                  pressed={group === g.key}
                  onClick={() => {
                    setGroup(g.key);
                    setAt(null);
                  }}
                >
                  {g.name}
                </FilterChip>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period shown">
            {PRICE_PERIODS.map((p) => (
              <FilterChip
                key={p.key}
                plain
                pressed={period === p.key}
                onClick={() => {
                  setPeriod(p.key);
                  setAt(null);
                }}
              >
                {p.label}
              </FilterChip>
            ))}
          </div>
          {view.charts.length === 0 ? (
            <p className="text-xs text-muted-foreground">No prices published for this product.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {view.charts.map((c) => (
                <PriceChart
                  key={c.key}
                  seriesKey={c.key}
                  name={c.name}
                  unit={c.unit}
                  months={view.months}
                  prices={c.prices}
                  kept={c.kept}
                  gaps={c.gaps}
                  at={at}
                  onAt={setAt}
                />
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {pointed && pointedSources.length > 0 ? (
              <>
                {monthLabel(pointed)}:{' '}
                {pointedSources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 ? '; ' : ''}
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-foreground"
                    >
                      the province’s file
                    </a>{' '}
                    for {s.names.join(', ')}
                  </span>
                ))}
                .{' '}
              </>
            ) : null}
            A gap is a month with no price: none published by the province, not read from its file,
            or withdrawn; pointing at it says which. Source: Government of Alberta; not the official
            version.
          </p>
          <p className="text-xs text-muted-foreground" data-load>
            Latest load{loadedOn ? `: ${loadedOn}` : ''}.
            {keptList.length > 0
              ? ' A price marked kept was not among that load’s results: it is kept from an earlier read.'
              : ''}
          </p>
          {keptList.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
                Kept prices in this period ({keptList.length})
              </summary>
              <ul className="mt-1 flex flex-col gap-0.5" aria-label="Kept prices in this period">
                {keptList.map((k) => (
                  <li key={k.key}>
                    {`${k.name}, ${monthLabel(k.month)}: $${k.price} ${unitText(k.unit)} (${keptText(k.from)})`}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {view.charts.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
                The last 12 months as a table
              </summary>
              <table className="mt-2 w-full tabular-nums">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-0.5 pr-2 font-normal">Month</th>
                    {view.charts.map((c) => (
                      <th key={c.key} className="py-0.5 pr-2 font-normal">
                        {c.name.replace(/ price$/, '')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recent.map((m) => {
                    const i = view.months.indexOf(m);
                    return (
                      <tr key={m}>
                        <td className="py-0.5 pr-2 text-muted-foreground">{monthLabel(m)}</td>
                        {view.charts.map((c) => {
                          const k = c.prices[i] == null ? undefined : c.kept[i];
                          const gap = c.prices[i] == null ? gapText(c.gaps[i], c.key) : undefined;
                          return (
                            <td
                              key={c.key}
                              className="py-0.5 pr-2"
                              title={gap ?? (k === undefined ? undefined : keptText(k))}
                            >
                              {c.prices[i] ?? (
                                <>
                                  <span aria-hidden="true">–</span>
                                  <span className="sr-only">{gap}</span>
                                </>
                              )}
                              {k !== undefined && (
                                <>
                                  <span aria-hidden="true">*</span>
                                  <span className="sr-only"> (kept)</span>
                                </>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {tableKept && (
                <p className="mt-1 text-muted-foreground">
                  * Kept from an earlier load: not among the latest load’s results.
                </p>
              )}
            </details>
          )}
        </>
      )}
    </MapSection>
  );

  const about = () => (
    <p>
      <strong className="font-medium text-foreground">Prices.</strong> The Government of Alberta’s
      royalty prices, as it publishes them: the gas reference price since 1994, the reference, par
      and floor prices of the gas liquids and sulphur from its monthly reference price calculations
      (open.alberta.ca, Open Government Licence – Alberta), and the oil par prices since 2012 from
      its information letters (alberta.ca, for non-commercial use). Not the official version; a
      month the province did not publish, or published only as a picture, is left blank. A price the
      latest load did not read keeps the one last read, marked kept with that read’s date.
    </p>
  );

  const settings: PricesSettings = { on, product: group, period };
  const apply = (next: PricesSettings) => {
    if (next.on !== undefined) setOn(next.on);
    if (next.product) setGroup(next.product);
    if (next.period) setPeriod(next.period);
  };

  return { section, about, settings, apply };
}
