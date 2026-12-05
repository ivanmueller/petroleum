// A well's production, in the shape of the Worker's `GET /api/v1/petroleum/production/well?uwi=`
// as the workspace's contract gives it (docs/contracts/map-workspace.md, section 3), the made-up
// answers the well's panel reads until its switch to the route (F-456-8), and how the panel
// classes each month of its window. Nothing here is kept or sent anywhere.

import { MADE_UP_OIL_MONTH, MADE_UP_WELLS } from './madeUp';

export interface ProductionMonth {
  /** `YYYY-MM`. */
  month: string;
  oil: number | null;
  gas: number | null;
  water: number | null;
  condensate: number | null;
  hours: number | null;
}

export interface ProductionAnswer {
  source: {
    name: string;
    /** When the load was written (an ISO time), or null when nothing is loaded (F-456-8-R1-06). */
    loadedAt: string | null;
    /** The answer's first and last month (`YYYY-MM`), or null when it holds no month. */
    firstMonth: string | null;
    lastMonth: string | null;
    revision: string | null;
  };
  /** Each product's unit as the answer names it (`m3`, `e3m3`). */
  units: { oil: string; gas: string; water: string; condensate: string };
  months: ProductionMonth[];
  /** Months whose line could not be read: not known, never drawn, added or shown as zero. */
  notRead: string[];
  /**
   * The months the publisher calls preliminary. Only the made-up records have it: no route says it
   * yet (gap G3; B-5), and the panel never decides it by a rule of its own.
   */
  preliminary?: string[];
}

export interface ProductionSource {
  readonly madeUp: boolean;
  wellProduction(uwi: string, signal: AbortSignal): Promise<ProductionAnswer>;
}

/** `YYYY-MM` plus `n` months (n may be negative). */
export function addMonths(month: string, n: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  const index = Number(m[1]) * 12 + Number(m[2]) - 1 + n;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** How the panel holds each month of its window (the contract's rules). */
export type MonthKind =
  /** A known volume, 0 included. */
  | { kind: 'known'; oil: number }
  /** A row whose oil is null: not known. */
  | { kind: 'unknown' }
  /** Listed in `notRead`: not known. */
  | { kind: 'not-read' }
  /** Between the answer's first and last month, with no row. */
  | { kind: 'not-reported' }
  /** Outside the answer's first and last month: not known. */
  | { kind: 'outside' };

export interface WindowMonth {
  month: string;
  value: MonthKind;
  preliminary: boolean;
}

/** The months the chart shows: the board's twelve, ending at the answer's last month. */
export const WINDOW = 12;

/**
 * The window of the answer: the twelve months to its last month, each classed. A month in
 * `notRead` is not read whatever row it may also have. With no last month there is no window.
 */
export function oilWindow(answer: ProductionAnswer): WindowMonth[] {
  const { firstMonth, lastMonth } = answer.source;
  const end =
    lastMonth ?? answer.notRead.reduce<string | null>((a, b) => (a && a > b ? a : b), null);
  if (!end) return [];
  const rows = new Map(answer.months.map((r) => [r.month, r]));
  const unread = new Set(answer.notRead);
  const preliminary = new Set(answer.preliminary ?? []);
  const out: WindowMonth[] = [];
  for (let i = WINDOW - 1; i >= 0; i -= 1) {
    const month = addMonths(end, -i);
    const row = rows.get(month);
    let value: MonthKind;
    if (unread.has(month)) value = { kind: 'not-read' };
    else if (row)
      value =
        typeof row.oil === 'number' && Number.isFinite(row.oil)
          ? { kind: 'known', oil: row.oil }
          : { kind: 'unknown' };
    else if (firstMonth && lastMonth && month >= firstMonth && month <= lastMonth)
      value = { kind: 'not-reported' };
    else value = { kind: 'outside' };
    out.push({ month, value, preliminary: preliminary.has(month) });
  }
  return out;
}

/**
 * What the Production tab says: the chart; "No production reported" (only when every month of the
 * window is a known 0 of every product, or the answer holds no month and none unread); or, when
 * the oil is 0 in every month but another product is not, that the oil is 0.
 */
export function productionShape(
  answer: ProductionAnswer,
): 'chart' | 'zeros' | 'oil-zeros' | 'empty' {
  if (answer.months.length === 0 && answer.notRead.length === 0) return 'empty';
  const window = oilWindow(answer);
  if (window.length > 0 && window.every((m) => m.value.kind === 'known' && m.value.oil === 0)) {
    // Gas, water or condensate above 0 in the window: no oil, but not "no production"
    // (F-456-8-R1-05).
    // "No production" only when every other product is a known 0 too: one above 0, or unknown,
    // and only the oil is said to be 0.
    const months = new Set(window.map((m) => m.month));
    const allZero = answer.months
      .filter((r) => months.has(r.month))
      .every((r) => [r.gas, r.water, r.condensate].every((v) => v === 0));
    return allZero ? 'zeros' : 'oil-zeros';
  }
  return 'chart';
}

// --- The made-up answers (the contract, section 5): from the made-up wells and their month of
// oil, so the table, the Overview and the Production tab say the same of every well.

/** A small seeded generator (mulberry32), as the made-up wells use. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MADE_UP_PRODUCTION_META = {
  name: 'Made-up production',
  loadedAt: MADE_UP_OIL_MONTH.loadedOn + 'T16:00:00Z',
  revision: null,
} as const;

const UNITS = { oil: 'm3', gas: 'e3m3', water: 'm3', condensate: 'm3' };

/**
 * The producing wells that show the contract's rules, by their place among the producing wells:
 * one month not read, one month with no row, one month whose oil is unknown but gas known.
 */
export const SHOWCASE = { notRead: 1, notReported: 2, oilUnknown: 3 } as const;

function generate(): Map<string, ProductionAnswer> {
  const next = seeded(4568);
  const last = MADE_UP_OIL_MONTH.month;
  const first = addMonths(last, -(WINDOW - 1));
  const preliminary = [addMonths(last, -1), last];
  const out = new Map<string, ProductionAnswer>();
  let producing = 0;
  for (const w of MADE_UP_WELLS) {
    const isProducing = w.statusClass === 'producing';
    const place = isProducing ? (producing += 1) : 0;
    const newest = MADE_UP_OIL_MONTH.oil.get(w.uwi) ?? null;
    const base = typeof newest === 'number' && newest > 0 ? newest : 20 + next() * 480;
    const months: ProductionMonth[] = [];
    const notRead: string[] = [];
    for (let i = 0; i < WINDOW; i += 1) {
      const month = addMonths(first, i);
      if (!isProducing) {
        // Every well not producing reports 0, as the table writes its month (F-456-8-D1-01).
        months.push({ month, oil: 0, gas: 0, water: 0, condensate: 0, hours: 0 });
        continue;
      }
      if (place === SHOWCASE.notRead && i === 4) {
        notRead.push(month);
        continue;
      }
      if (place === SHOWCASE.notReported && i === 6) continue;
      const oil =
        month === last
          ? newest
          : place === SHOWCASE.oilUnknown && i === 7
            ? null
            : Math.round(base * (0.7 + next() * 0.6));
      months.push({
        month,
        oil,
        gas: Math.round(10 + next() * 90),
        water: Math.round(5 + next() * 60),
        condensate: null,
        hours: Math.round(500 + next() * 220),
      });
    }
    out.set(w.uwi, {
      source: { ...MADE_UP_PRODUCTION_META, firstMonth: first, lastMonth: last },
      units: UNITS,
      months,
      notRead,
      preliminary,
    });
  }
  return out;
}

const MADE_UP_PRODUCTION = generate();

/** The made-up answer for a well; a UWI with none gets an answer that holds no month. */
export function madeUpProductionOf(uwi: string): ProductionAnswer {
  return (
    MADE_UP_PRODUCTION.get(uwi) ?? {
      source: { ...MADE_UP_PRODUCTION_META, firstMonth: null, lastMonth: null },
      units: UNITS,
      months: [],
      notRead: [],
    }
  );
}

function abortError(): DOMException {
  return new DOMException('The request was stopped.', 'AbortError');
}

/** The made-up source: the answer a moment later, as a request would, and stopped by its signal. */
export function madeUpProductionSource(
  answerOf: (uwi: string) => ProductionAnswer = madeUpProductionOf,
): ProductionSource {
  return {
    madeUp: true,
    wellProduction(uwi, signal) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) {
          reject(abortError());
          return;
        }
        const t = setTimeout(() => {
          signal.removeEventListener('abort', stop);
          resolve(answerOf(uwi));
        }, 40);
        const stop = () => {
          clearTimeout(t);
          reject(abortError());
        };
        signal.addEventListener('abort', stop, { once: true });
      });
    },
  };
}
