import { PRICE_SERIES, seriesSource } from '@grain/domain';

import type { PriceDbRow, PriceLoad, UnreadDbRow, WithdrawnDbRow } from './petro-prices-db';

/** The Worker's prices route needs this oil and gas schema (20261221010000, F-351). */
export const PRICES_SCHEMA_VERSION = 32;

/**
 * One month's price: YYYY-MM, the price as stored (a decimal string), its source's index, and,
 * only when the latest load did not read it and it was kept, when the load that last read it ran.
 */
export type PricePoint =
  | [month: string, price: string, source: number]
  | [month: string, price: string, source: number, keptFrom: string];

/**
 * Why a month has no price, when it is not that the province published none (F-351): its latest
 * version was withdrawn, or its file was not read (a scan, or any other cause, which the screen
 * does not name). With the index of the file's address among the sources.
 */
export type PriceGap = [month: string, label: 'withdrawn' | 'scanned' | 'not-read', source: number];

export interface PricesAnswer {
  load: PriceLoad | null;
  /** Each source address once; a point or a gap names its own. */
  sources: string[];
  /**
   * The series in PRICE_SERIES order, only those with a price, each month in order; `gaps`, the
   * months with no price that are withdrawn or not read, from the answer's first month with a
   * price to its last month with a price or a gap (F-351-D1-01).
   */
  series: { key: string; name: string; unit: string; points: PricePoint[]; gaps: PriceGap[] }[];
}

/** Every month from `first` to `last` (YYYY-MM), both included. */
function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split('-').map(Number) as [number, number];
  for (;;) {
    const month = `${String(y)}-${String(m).padStart(2, '0')}`;
    if (month > last) return out;
    out.push(month);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
}

/**
 * Builds the answer: each series with its months, each source address written once, and the
 * months with no price labelled (F-351), by one rule, in this order:
 * 1. withdrawn: the series' latest version of the month is withdrawn (F-355);
 * 2. none published (no label): the gas archive is never unread (a run that cannot read it loads
 *    nothing); nor is a month whose file of this kind a load read at or after the newest load
 *    that recorded it not read (a price of that kind on show, last read by that load or a later
 *    one: it holds no price for this series; F-351-R1-01). The same load can read a month's own
 *    sheet and set aside another month's sheet listed for it (F-343): read wins (F-351-R2-01);
 * 3. not read: the newest load that recorded a file of this kind not read for the month, whatever
 *    later listings say (F-351-D1-04), unless a later load read it (2); a scan only when every
 *    such file of that load is a scan; its lowest address;
 * 4. none published otherwise.
 */
export function pricesAnswer(
  load: PriceLoad | null,
  rows: PriceDbRow[],
  missing: { unread: UnreadDbRow[]; withdrawn: WithdrawnDbRow[] } = { unread: [], withdrawn: [] },
): PricesAnswer {
  const sources: string[] = [];
  const sourceAt = new Map<string, number>();
  const source = (url: string) => {
    let at = sourceAt.get(url);
    if (at === undefined) {
      at = sources.push(url) - 1;
      sourceAt.set(url, at);
    }
    return at;
  };
  const points = new Map<string, PricePoint[]>();
  // The last load that read each kind of file for each month: a price of that kind on show, and
  // the load that last read it (the latest load's when not kept).
  const latestLoad = load && /^\d+$/.test(load.id) ? BigInt(load.id) : null;
  const read = new Map<string, bigint>();
  for (const row of rows) {
    const at = source(row.source_url);
    const list = points.get(row.series) ?? [];
    list.push(
      row.kept_from ? [row.month, row.price, at, row.kept_from] : [row.month, row.price, at],
    );
    points.set(row.series, list);
    const by =
      row.read_by !== undefined && /^\d+$/.test(row.read_by)
        ? BigInt(row.read_by)
        : row.kept_from
          ? null
          : latestLoad;
    const readKey = `${String(seriesSource(row.series))}|${row.month}`;
    const before = read.get(readKey);
    if (by !== null && (before === undefined || by > before)) read.set(readKey, by);
  }
  const listed = PRICE_SERIES.filter((s) => points.has(s.key));

  // Withdrawn months, by series.
  const withdrawn = new Map<string, string>();
  for (const w of missing.withdrawn) withdrawn.set(`${w.series}|${w.month}`, w.source_url);
  // Each kind and month's files not read, of the newest load that recorded any for it.
  const unread = new Map<string, { load: bigint; files: UnreadDbRow[] }>();
  for (const u of missing.unread) {
    if (!/^\d+$/.test(u.load_id) || u.first_month > u.last_month) continue;
    const loadId = BigInt(u.load_id);
    for (const month of monthsBetween(u.first_month, u.last_month)) {
      const key = `${u.kind}|${month}`;
      const found = unread.get(key);
      if (!found || loadId > found.load) unread.set(key, { load: loadId, files: [u] });
      else if (loadId === found.load) found.files.push(u);
    }
  }

  // The answer's months: from its first price to its last price or labelled gap (F-351-D1-01).
  const pointMonths = rows.map((r) => r.month).sort();
  const first = pointMonths[0];
  const kinds = new Set(listed.map((s) => seriesSource(s.key)));
  const keys = new Set<string>(listed.map((s) => s.key));
  const last = [
    ...pointMonths.slice(-1),
    ...missing.withdrawn.filter((w) => keys.has(w.series)).map((w) => w.month),
    ...missing.unread.filter((u) => kinds.has(u.kind)).map((u) => u.last_month),
  ]
    .sort()
    .at(-1);
  const months = first !== undefined && last !== undefined ? monthsBetween(first, last) : [];

  const series = listed.map((s) => {
    const own = (points.get(s.key) ?? []).sort((a, b) => a[0].localeCompare(b[0]));
    const has = new Set(own.map((p) => p[0]));
    const kind = seriesSource(s.key);
    const gaps: PriceGap[] = [];
    for (const month of months) {
      if (has.has(month)) continue;
      const away = withdrawn.get(`${s.key}|${month}`);
      if (away !== undefined) {
        gaps.push([month, 'withdrawn', source(away)]);
        continue;
      }
      if (kind === 'gas' || kind === null) continue;
      const failed = unread.get(`${kind}|${month}`);
      if (!failed || failed.files.length === 0) continue;
      const readBy = read.get(`${kind}|${month}`);
      if (readBy !== undefined && readBy >= failed.load) continue;
      const files = failed.files;
      const lowest = [...files].sort((a, b) => a.url.localeCompare(b.url))[0];
      if (!lowest) continue;
      const scanned = files.every((f) => f.reason === 'scanned');
      gaps.push([month, scanned ? 'scanned' : 'not-read', source(lowest.url)]);
    }
    return { key: s.key, name: s.name, unit: s.unit, points: own, gaps };
  });
  return { load, sources, series };
}
