import {
  cStar,
  estimateWellRoyalties,
  fromThousandths,
  gasEnergyGJ,
  thousandths,
  type ProppantPlaced,
  royaltyTotals,
  type RoyaltyBlock,
  type WellMonthInput,
  type WellMonthRoyalty,
  type WellRoyaltyEstimate,
} from '@grain/domain';

import { notReadOf, type ProductionAnswer } from '../components/Production';
import { keptOf, type PricePoint, type PricesAnswer } from '../components/Prices';

/**
 * A well's estimated Crown royalty on its panel (F-285 part 4): its legs' Petrinex production,
 * the province's prices of each month, and the formulas of packages/domain/src/royalties.ts.
 * Worked out in the browser from what the panel and the Prices section already read; nothing is
 * stored. Amounts stay decimal strings until they are written on screen.
 */

/** What a well's estimate needs from the well itself. */
export interface RoyaltyWell {
  spudDate: string | null;
  totalDepthM: number | null;
  trueVerticalDepthM: number | null;
}

/** One well event's fracs, as GET /petroleum/frac/v2/licence sends them (F-288, F-333). */
export interface FracLeg {
  uwi: string;
  firstFracDate: string;
  lastFracDate: string;
  fracs: number;
  stages: number | null;
  /** Null when a report gave no volume, or the row was loaded before F-333 (count null). */
  waterM3: string | null;
  /** Reports that gave no water volume; null for a row loaded before F-333. */
  waterUnknownReports: number | null;
  /** Null when a component was left out, or the row was loaded before F-360 (counts null). */
  proppantT: string | null;
  upgradeHintT: string | null;
  refracProppantT: string | null;
  /** Components left out (F-360); null for a row loaded before F-360. */
  proppantUnknownComponents: number | null;
  refracUnknownComponents: number | null;
  maxTvdM: string | null;
  suspect: boolean;
}

export interface FracAnswer {
  source: { name: string; page: string; loadedAt: string | null; sourceDate: string | null };
  wells: FracLeg[];
}

/** Adds decimal strings of up to three decimals exactly. */
export function addTonnes(values: readonly string[]): string {
  return fromThousandths(values.reduce((sum, v) => sum + (thousandths(v) ?? 0), 0));
}

/** A frac report is due within days of the frac; a well spud less than this long ago may have none yet. */
const FRAC_REPORT_DAYS = 365;

/**
 * The proppant C* counts, from the licence's well events: every tonne as plain sand (factor 1),
 * the lowest C* the rules allow, as the file does not say which proppant the province accepted as
 * coated or engineered. No report for a well spud over a year ago: no proppant, as the province
 * counts a figure not provided. Not loaded yet, or spud within the year: still waiting.
 */
export function cStarProppant(
  frac: FracAnswer | null,
  spudDate: string | null,
  today: string,
): {
  proppant: ProppantPlaced[] | null;
  suspect: boolean;
  unknown?: 'left_out' | 'not_recorded';
} {
  if (!frac?.source.loadedAt) return { proppant: null, suspect: false };
  // A row loaded before F-360 first: its total, and so its suspect flag, may come from part of its
  // lines, so the reason is the load, not the flag (F-360-R1-02).
  if (frac.wells.some((w) => w.proppantUnknownComponents === null)) {
    return { proppant: null, suspect: false, unknown: 'not_recorded' };
  }
  if (frac.wells.some((w) => w.suspect)) return { proppant: null, suspect: true };
  // A first completion with a component left out: no partial total is used (F-360). Later fracs
  // do not enter C*.
  const known = frac.wells.flatMap((w) => (w.proppantT === null ? [] : [w.proppantT]));
  if (known.length < frac.wells.length) {
    return { proppant: null, suspect: false, unknown: 'left_out' };
  }
  if (frac.wells.length === 0) {
    const recent =
      spudDate === null ||
      new Date(`${spudDate}T00:00:00Z`).getTime() + FRAC_REPORT_DAYS * 86_400_000 >
        new Date(`${today}T00:00:00Z`).getTime();
    return { proppant: recent ? null : [], suspect: false };
  }
  return {
    proppant: [{ kind: 'sand', tonnes: addTonnes(known) }],
    suspect: false,
  };
}

/** The price series each product's rate and value use. */
export const ROYALTY_SERIES = {
  // The regulation's own default when the density is not known (AR 222/2008 s4(4)).
  oilPar: 'oil_light_par',
  methanePar: 'methane_isc_par',
  gasReference: 'gas_reference',
  pentanesPlusPar: 'pentanes_plus_par',
} as const;

/** A volume as the database keeps it (three decimals), as a decimal string. */
const volume = (n: number | null | undefined): string | null =>
  n === null || n === undefined ? null : n.toFixed(3);

/**
 * Adds the legs' months together (volumes exactly, in thousandths); the hours are the longest leg's,
 * and unknown when any leg that reported a volume that month (0 included) has none (F-341-D1-01,
 * F-341-R1-02): Petrinex withholds some
 * wells' hours, and another leg's hours alone could be fewer than the well's.
 * A month any leg could not read is left out, never added from the other legs (F-338); and when
 * the legs' history is known, so is a month outside the months every leg is known for (F-331's
 * round-3 observation): a leg not looked for that month would make the sum partial.
 */
export function wellMonths(
  answers: readonly ProductionAnswer[],
  /** Told each month left out as outside the legs' shared history. */
  outside: (month: string) => void = () => undefined,
): Map<
  string,
  { oil: number | null; gas: number | null; condensate: number | null; hours: number | null }
> {
  const add = (a: number | null, b: number | null) =>
    a === null ? b : b === null ? a : Math.round((a + b) * 1000) / 1000;
  const byMonth = new Map<
    string,
    { oil: number | null; gas: number | null; condensate: number | null; hours: number | null }
  >();
  const notRead = new Set(notReadOf(answers));
  const from = historyFrom(answers);
  const to = from === null ? null : historyTo(answers);
  // The months a leg produced in without hours: the well's hours that month are unknown.
  const unknownHours = new Set<string>();
  for (const answer of answers) {
    for (const m of answer.months) {
      if (notRead.has(m.month)) continue;
      if (from !== null && to !== null && (m.month < from || m.month > to)) {
        outside(m.month);
        continue;
      }
      const sum = byMonth.get(m.month);
      const hours = m.hours ?? null;
      // A leg that reported any volume, 0 included (F-341-R1-02): its hours may be withheld.
      const produced = [m.oil, m.gas, m.water, m.condensate].some((v) => v !== null);
      if (hours === null && produced) unknownHours.add(m.month);
      byMonth.set(
        m.month,
        sum
          ? {
              oil: add(sum.oil, m.oil),
              gas: add(sum.gas, m.gas),
              condensate: add(sum.condensate, m.condensate),
              hours:
                sum.hours === null
                  ? hours
                  : hours === null
                    ? sum.hours
                    : Math.max(sum.hours, hours),
            }
          : { oil: m.oil, gas: m.gas, condensate: m.condensate, hours },
      );
    }
  }
  for (const month of unknownHours) {
    const sum = byMonth.get(month);
    if (sum) sum.hours = null;
  }
  return byMonth;
}

/** Each series' point by month, as the route sends it. */
function priceTable(prices: PricesAnswer): Map<string, Map<string, PricePoint>> {
  return new Map(prices.series.map((s) => [s.key, new Map(s.points.map((p) => [p[0], p]))]));
}

/**
 * The prices a month's estimate needs, by its volumes, exactly as packages/domain/src/royalties.ts
 * blocks on them: oil par for oil, methane par and gas reference for gas, pentanes plus par for
 * condensate, each only when that volume is above 0. `value` marks the ones its value is worked out
 * from, which C*'s running total adds up (F-332-3-D1-01): methane par sets a rate only.
 */
function pricesNeeded(m: WellMonthInput): { series: string; value: boolean }[] {
  const above = (v: string | null) => v !== null && Number(v) > 0;
  const out: { series: string; value: boolean }[] = [];
  if (above(m.volumes.oilM3)) out.push({ series: ROYALTY_SERIES.oilPar, value: true });
  if (above(m.volumes.gasE3m3)) {
    out.push({ series: ROYALTY_SERIES.methanePar, value: false });
    out.push({ series: ROYALTY_SERIES.gasReference, value: true });
  }
  if (above(m.volumes.condensateM3))
    out.push({ series: ROYALTY_SERIES.pentanesPlusPar, value: true });
  return out;
}

/** What of an estimate rests on prices kept from an earlier load (F-332-3). */
export interface KeptPrices {
  /** The estimated months that use a price kept from an earlier load, oldest first. */
  months: string[];
  /** The oldest of their last reads, as the route sends it; null when none has a readable date. */
  oldestRead: string | null;
  /**
   * A kept price that enters the value C*'s running total adds up, in an estimated month under
   * the modernized rules with a C*, with a later such month after it: later rates can change.
   */
  carriesToLaterMonths: boolean;
}

/** Which estimated months use a kept price, by the one rule of `pricesNeeded`. */
export function keptPrices(
  months: readonly WellMonthInput[],
  estimate: WellRoyaltyEstimate,
  table: ReadonlyMap<string, ReadonlyMap<string, PricePoint>>,
): KeptPrices {
  const inputs = new Map(months.map((m) => [m.month, m]));
  const used: string[] = [];
  let oldest: { at: number; iso: string } | null = null;
  let valueKeptAt: string | null = null;
  let lastCStarMonth: string | null = null;
  for (const result of estimate.months) {
    if (result.status !== 'estimated') continue;
    const withCStar = result.framework === 'mrf' && result.cStarPhase !== undefined;
    if (withCStar) lastCStarMonth = result.month;
    const input = inputs.get(result.month);
    if (!input) continue;
    let kept = false;
    for (const need of pricesNeeded(input)) {
      const point = table.get(need.series)?.get(result.month);
      if (!point || !keptOf(point).kept) continue;
      kept = true;
      // Even past C*: a month valued below 0 can take the running total back under it
      // (F-332-3-R1-01).
      if (need.value && withCStar && valueKeptAt === null) valueKeptAt = result.month;
      const iso = point[3] ?? '';
      const at = keptOf(point).from === null ? Number.NaN : Date.parse(iso);
      if (!Number.isNaN(at) && (oldest === null || at < oldest.at)) oldest = { at, iso };
    }
    if (kept) used.push(result.month);
  }
  return {
    months: used,
    oldestRead: oldest?.iso ?? null,
    carriesToLaterMonths:
      valueKeptAt !== null && lastCStarMonth !== null && lastCStarMonth > valueKeptAt,
  };
}

export interface WellRoyalty {
  estimate: WellRoyaltyEstimate;
  /** The months a leg's line could not be read (F-338), left out of the estimate, oldest first. */
  notRead: string[];
  /** Months kept but outside the months every leg is known for, left out (F-338-2-R1-01). */
  outsideHistory: number;
  /**
   * The month from which the well's production is known whole (historyFrom); a well spud
   * earlier shows only these.
   */
  firstLoaded: string | null;
  /** What of the estimate rests on prices kept from an earlier load (F-332-3). */
  kept: KeptPrices;
  /** The load whose prices the estimate used (F-332-3-D1-06, F-332-4); null when none. */
  pricesLoad: { id?: string; loadedAt: string } | null;
}

/**
 * The first month from which every leg's production is known (F-331): the latest of the legs'
 * first months. Null when a leg's history is not known at all, or the legs share no month known.
 */
export function historyFrom(answers: readonly ProductionAnswer[]): string | null {
  if (answers.length === 0) return null;
  let from: string | null = null;
  let to: string | null = null;
  for (const { source } of answers) {
    if (source.firstMonth === null || source.lastMonth === null) return null;
    if (from === null || source.firstMonth > from) from = source.firstMonth;
    if (to === null || source.lastMonth < to) to = source.lastMonth;
  }
  return from !== null && to !== null && from <= to ? from : null;
}

/** The last month every leg's production is known to, when `historyFrom` is known. */
function historyTo(answers: readonly ProductionAnswer[]): string | null {
  let to: string | null = null;
  for (const { source } of answers) {
    if (source.lastMonth === null) return null;
    if (to === null || source.lastMonth < to) to = source.lastMonth;
  }
  return to;
}

/** The well's estimate, month by month, over the production loaded. */
export function wellRoyalty(
  well: RoyaltyWell,
  answers: readonly ProductionAnswer[],
  prices: PricesAnswer,
  frac: FracAnswer | null = null,
  today: string = new Date().toISOString().slice(0, 10),
  /** Every leg's depths, the main leg among them; without it, the main leg's alone. */
  legs: readonly RoyaltyWell[] = [well],
): WellRoyalty {
  const firstLoaded = historyFrom(answers);
  const table = priceTable(prices);
  const price = (series: string, month: string) => table.get(series)?.get(month)?.[1] ?? null;
  const outside = new Set<string>();
  const months: WellMonthInput[] = [
    ...wellMonths(answers, (month) => {
      outside.add(month);
    }),
  ]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, m]) => {
      const gas = volume(m.gas);
      return {
        month,
        volumes: { oilM3: volume(m.oil), gasE3m3: gas, condensateM3: volume(m.condensate) },
        hours: m.hours,
        gasGJ: gas === null ? null : gasEnergyGJ(gas),
        prices: {
          oilPar: price(ROYALTY_SERIES.oilPar, month),
          methanePar: price(ROYALTY_SERIES.methanePar, month),
          gasReference: price(ROYALTY_SERIES.gasReference, month),
          pentanesPlusPar: price(ROYALTY_SERIES.pentanesPlusPar, month),
        },
      };
    });
  const spud = well.spudDate;
  // C* only for wells on the modernized rules from the start, with the frac data's proppant
  // (F-288). The ACCI of the spud year: the guideline names the year of the activity for
  // re-entries and says nothing else for new wells. Depths over the legs: the deepest TVD, their
  // average, and the longest measured depth (the guideline adds each further leg's length from its
  // own kick-off point, which is not known here, so a multi-leg well's C* reads low).
  const needsCStar = spud !== null && spud >= '2017-01-01';
  const tvds = legs.flatMap((l) => (l.trueVerticalDepthM === null ? [] : [l.trueVerticalDepthM]));
  const tds = legs.flatMap((l) => (l.totalDepthM === null ? [] : [l.totalDepthM]));
  const fracked = cStarProppant(frac, spud, today);
  const notRead = notReadOf(answers);
  const estimate = estimateWellRoyalties({
    spudDate: spud,
    measuredDepthM: well.totalDepthM === null ? null : well.totalDepthM.toFixed(2),
    cStar: needsCStar
      ? cStar({
          tvdMaxM: tvds.length === 0 ? null : Math.max(...tvds).toFixed(2),
          tvdAvgM:
            tvds.length === 0 ? null : (tvds.reduce((a, b) => a + b, 0) / tvds.length).toFixed(2),
          tmdM: tds.length === 0 ? null : Math.max(...tds).toFixed(2),
          proppant: fracked.proppant,
          proppantSuspect: fracked.suspect,
          ...(fracked.unknown ? { proppantUnknown: fracked.unknown } : {}),
          acciYear: Number(spud.slice(0, 4)),
        })
      : null,
    // Whole only when the load starts no later than the well's spud month.
    fromFirstProduction: spud !== null && firstLoaded !== null && spud.slice(0, 7) >= firstLoaded,
    months,
    notRead,
  });
  return {
    firstLoaded,
    notRead,
    outsideHistory: outside.size,
    estimate,
    kept: keptPrices(months, estimate, table),
    pricesLoad: prices.load
      ? prices.load.id === undefined
        ? { loadedAt: prices.load.loadedAt }
        : { id: prices.load.id, loadedAt: prices.load.loadedAt }
      : null,
  };
}

/** The last `count` estimated months' totals. */
export function lastMonthsTotals(months: readonly WellMonthRoyalty[], count: number) {
  return royaltyTotals(months.filter((m) => m.status === 'estimated').slice(-count));
}

/** Why months are not estimated, each reason once with how many months it stops. */
export function blockedReasons(months: readonly WellMonthRoyalty[]): [RoyaltyBlock, number][] {
  const counts = new Map<RoyaltyBlock, number>();
  for (const m of months) {
    if (m.status !== 'blocked') continue;
    for (const reason of m.blockedBy) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return [...counts];
}

/** A reason in plain words. */
export function blockText(reason: RoyaltyBlock, firstLoaded: string | null): string {
  switch (reason) {
    case 'waiting_on_frac_data':
      return 'Royalty estimate waiting on frac data: the well’s drilling and completion cost allowance (C*) needs the proppant placed, and the AER has no frac report for it yet.';
    case 'frac_data_suspect':
      return 'Its frac report gives more than 1,000 t of proppant a stage, which reads as a reporting error, so its drilling and completion cost allowance (C*) is not worked out.';
    case 'frac_proppant_left_out':
      return 'Its frac report leaves some proppant out (another unit, or an amount that cannot be read), so its drilling and completion cost allowance (C*) is not worked out.';
    case 'frac_proppant_not_recorded':
      return 'Its frac data was loaded before proppant left out was recorded, so its drilling and completion cost allowance (C*) waits for the next frac load.';
    case 'c_star_inputs_missing':
      return 'Its drilling and completion cost allowance (C*) needs its depths, which are not known.';
    case 'production_history_incomplete':
      return `Its production before ${firstLoaded ?? 'the months loaded'} is not known in full, so how much of its cost allowance (C*) is used up is not known.`;
    case 'no_spud_date':
      return 'The well has no spud date, so which royalty rules apply is not known.';
    case 'production_month_not_read':
      return 'A month before it was not read in Petrinex’s file, so how much of its drilling and completion cost allowance (C*) is used up is not known.';
    case 'before_2009':
      return 'Months before 2009 fall under earlier rules not covered here.';
    case 'early_opt_in_unknown':
      return 'Spud between 13 July and 31 December 2016: it may have opted in early to the modernized rules, and those elections are not public.';
    case 'oil_par_price':
      return 'No oil par price for the month.';
    case 'methane_par_price':
      return 'No methane par price for the month yet: GitHub → Actions → Load prices loads it.';
    case 'gas_reference_price':
      return 'No gas reference price for the month.';
    case 'pentanes_plus_par_price':
      return 'No pentanes plus par price for the month.';
    case 'gas_energy':
      return 'No energy for the month’s gas.';
    case 'producing_hours':
      return 'No producing hours reported for the month.';
  }
}
