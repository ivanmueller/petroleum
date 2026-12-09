/**
 * The waterflood analysis's contract and its first calculations (F-523-1): one group of wells'
 * monthly production and injection made into totals, cumulatives, water cut, water-oil and gas-oil
 * ratios, and a surface injection-to-withdrawal ratio. Pure functions, no input or output.
 *
 * Units are Petrinex's: m3 for oil, water and injected water, e3m3 for gas, each volume in exact
 * thousandths (as `PetrinexQuantity`, F-518). A volume not known is never zero: it is carried as
 * unknown with why, and every total, cumulative and ratio that would need it says so. Sums stay
 * exact integers; only ratios are floating point, rounded by the caller for display.
 *
 * The surface ratio divides injected water by produced oil and water at surface. Gas is left out:
 * adding e3m3 of gas to m3 of liquid would need formation volume factors this analysis does not
 * have. It is not a reservoir voidage ratio, and its name and label say so (the owner, 2026-12-09).
 */

/** A calendar month, `YYYY-MM`. */
export type WaterfloodMonth = string;

/** Why a volume is not known. `not_reported`: no row for a month the well was expected to report. */
export type WaterfloodMissing = 'not_reported' | 'status_unknown' | 'withheld' | 'blank';

/** A volume: exact thousandths, or null with why. Never zero for a value not given. */
export type WaterfloodVolume =
  { thousandths: number; why: null } | { thousandths: null; why: WaterfloodMissing };

/** What a month's water volume includes; one definition for the whole input. */
export type WaterBasis = 'including_load_water' | 'excluding_load_water';

/** One well's month, as the caller read it from its source. */
export interface WaterfloodWellMonth {
  /** An opaque key for the well; never parsed here. */
  well: string;
  month: WaterfloodMonth;
  /** m3, thousandths. */
  oil: WaterfloodVolume;
  /** e3m3, thousandths. */
  gas: WaterfloodVolume;
  /** m3, thousandths, of the input's water basis. */
  water: WaterfloodVolume;
  /** m3, thousandths. */
  injectedWater: WaterfloodVolume;
  /** Hours as given; null when not known. Kept, not used to scale anything. */
  hours: number | null;
  waterBasis: WaterBasis;
  /** The publisher's latest month, subject to revision. */
  provisional: boolean;
}

/**
 * The months a well is expected to report, as a producer (oil, gas, water) or as an injector
 * (injected water), first and last included. A month inside a span with no row is not reported:
 * unknown, never zero. A well may have several spans (a producer converted to an injector); they
 * may not overlap.
 */
export interface WaterfloodSpan {
  well: string;
  role: 'producer' | 'injector';
  first: WaterfloodMonth;
  last: WaterfloodMonth;
}

/** Months left out of means and fits (an outage, for example), with the reason. */
export interface WaterfloodExclusion {
  first: WaterfloodMonth;
  last: WaterfloodMonth;
  reason: string;
}

export type WaterfloodInterventionKind =
  'new_well' | 'reactivated' | 'converted_to_injector' | 'other';

/** An event that changes a well's production for a reason other than injection. */
export interface WaterfloodIntervention {
  well: string;
  month: WaterfloodMonth;
  kind: WaterfloodInterventionKind;
}

/** One group of wells: every row, the months each well is expected, and the analysis's facts. */
export interface WaterfloodInput {
  rows: readonly WaterfloodWellMonth[];
  spans: readonly WaterfloodSpan[];
  /** The group's first month of injection, as recorded, not inferred. */
  firstInjection: WaterfloodMonth;
  excluded: readonly WaterfloodExclusion[];
  interventions: readonly WaterfloodIntervention[];
}

/** The input refused whole, naming where by its list and index and a fixed reason, never a value. */
export class WaterfloodInputError extends Error {
  readonly list: 'rows' | 'spans' | 'excluded' | 'interventions' | 'firstInjection' | 'sums';
  readonly index: number | null;
  constructor(list: WaterfloodInputError['list'], index: number | null, reason: string) {
    super(`${list}${index === null ? '' : `[${String(index)}]`}: ${reason}`);
    this.list = list;
    this.index = index;
  }
}

/** The surface ratio's label, to be shown with every value of it. */
export const SURFACE_RATIO_LABEL =
  'Surface injection-to-withdrawal ratio: injected water ÷ (oil + produced water), m3/m3 at surface; gas left out; not a reservoir voidage ratio';

/** The units of each output, shown with it. */
export const WATERFLOOD_UNITS = {
  oil: 'm3',
  gas: 'e3m3',
  water: 'm3',
  injectedWater: 'm3',
  waterCut: 'm3/m3, water ÷ (oil + water)',
  waterOilRatio: 'm3/m3, water ÷ oil',
  gasOilRatio: 'm3/m3, gas (e3m3 × 1000) ÷ oil',
  surfaceInjectionWithdrawalRatio: 'm3/m3, at surface',
} as const;

const MISSING: readonly WaterfloodMissing[] = [
  'not_reported',
  'status_unknown',
  'withheld',
  'blank',
];
const BASES: readonly WaterBasis[] = ['including_load_water', 'excluding_load_water'];
const KINDS: readonly WaterfloodInterventionKind[] = [
  'new_well',
  'reactivated',
  'converted_to_injector',
  'other',
];
const PRODUCED = ['oil', 'gas', 'water'] as const;
const PRODUCTS = ['oil', 'gas', 'water', 'injectedWater'] as const;
type Product = (typeof PRODUCTS)[number];

/** A month as a count of months from year 0, or null when it is not `YYYY-MM` in 1900 to 2100. */
export function waterfloodMonthIndex(month: unknown): number | null {
  if (typeof month !== 'string') return null;
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return null;
  const year = Number(m[1]);
  const mo = Number(m[2]);
  if (year < 1900 || year > 2100 || mo < 1 || mo > 12) return null;
  return year * 12 + mo - 1;
}

/** The month a count of months names: the inverse of `waterfloodMonthIndex`. */
export function waterfloodMonthOf(index: number): WaterfloodMonth {
  const year = Math.floor(index / 12);
  return `${String(year)}-${String(index - year * 12 + 1).padStart(2, '0')}`;
}

/** An exact sum, refused when it would pass the range in which a Number is exact (F-523-1-D1-06). */
export function waterfloodExactSum(a: number, b: number): number {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) {
    throw new WaterfloodInputError('sums', null, 'a sum passes the exact integer range');
  }
  return sum;
}

function validVolume(v: unknown): v is WaterfloodVolume {
  if (typeof v !== 'object' || v === null) return false;
  const { thousandths, why } = v as { thousandths: unknown; why: unknown };
  if (why === null) {
    return typeof thousandths === 'number' && Number.isSafeInteger(thousandths) && thousandths >= 0;
  }
  return thousandths === null && MISSING.includes(why as WaterfloodMissing);
}

const isWell = (w: unknown): w is string => typeof w === 'string' && w !== '';

/** The input once checked: months as counts (`waterfloodMonthIndex`), rows by well and month. */
export interface WaterfloodChecked {
  months: number[];
  byWell: Map<string, { role: 'producer' | 'injector'; first: number; last: number }[]>;
  rows: Map<string, WaterfloodWellMonth>;
  excluded: { first: number; last: number; reason: string }[];
  firstInjection: number;
  interventions: { well: string; month: number; kind: WaterfloodInterventionKind }[];
}

type Checked = WaterfloodChecked;

/** The key of a well's month in `WaterfloodChecked.rows`. */
export const waterfloodRowKey = (well: string, month: number) => `${String(month)} ${well}`;
const key = waterfloodRowKey;

/** Every check of the contract; throws `WaterfloodInputError` at the first refusal. */
export function checkWaterfloodInput(input: WaterfloodInput): Checked {
  const firstInjection = waterfloodMonthIndex(input.firstInjection);
  if (firstInjection === null) {
    throw new WaterfloodInputError('firstInjection', null, 'not a month');
  }

  const byWell = new Map<
    string,
    { role: 'producer' | 'injector'; first: number; last: number }[]
  >();
  input.spans.forEach((s, i) => {
    const first = waterfloodMonthIndex(s.first);
    const last = waterfloodMonthIndex(s.last);
    if (!isWell(s.well)) throw new WaterfloodInputError('spans', i, 'no well');
    const role: unknown = s.role; // the runner's callers are not typed
    if (role !== 'producer' && role !== 'injector') {
      throw new WaterfloodInputError('spans', i, 'not a role');
    }
    if (first === null || last === null) throw new WaterfloodInputError('spans', i, 'not a month');
    if (first > last) throw new WaterfloodInputError('spans', i, 'first after last');
    const spans = byWell.get(s.well) ?? [];
    if (spans.some((o) => first <= o.last && o.first <= last)) {
      throw new WaterfloodInputError('spans', i, 'overlaps another span of its well');
    }
    spans.push({ role: s.role, first, last });
    byWell.set(s.well, spans);
  });
  if (byWell.size === 0) throw new WaterfloodInputError('spans', null, 'no well expected');

  const roleOf = (well: string, month: number) =>
    byWell.get(well)?.find((s) => s.first <= month && month <= s.last)?.role;

  let basis: WaterBasis | null = null;
  const rows = new Map<string, WaterfloodWellMonth>();
  input.rows.forEach((r, i) => {
    if (!isWell(r.well)) throw new WaterfloodInputError('rows', i, 'no well');
    const month = waterfloodMonthIndex(r.month);
    if (month === null) throw new WaterfloodInputError('rows', i, 'not a month');
    for (const p of PRODUCTS) {
      if (!validVolume(r[p])) throw new WaterfloodInputError('rows', i, `${p} not a volume`);
    }
    if (
      r.hours !== null &&
      !(typeof r.hours === 'number' && Number.isFinite(r.hours) && r.hours >= 0)
    ) {
      throw new WaterfloodInputError('rows', i, 'hours not a number of hours');
    }
    if (!BASES.includes(r.waterBasis))
      throw new WaterfloodInputError('rows', i, 'not a water basis');
    if (basis !== null && r.waterBasis !== basis) {
      throw new WaterfloodInputError('rows', i, 'water basis differs from another row');
    }
    basis = r.waterBasis;
    if (typeof r.provisional !== 'boolean') {
      throw new WaterfloodInputError('rows', i, 'provisional not true or false');
    }
    const role = roleOf(r.well, month);
    if (role === undefined) throw new WaterfloodInputError('rows', i, 'outside its well’s spans');
    // A volume above zero for a product the span does not expect would be left out of every total
    // and its completeness: refused, so the caller splits the span instead.
    const unexpected: readonly Product[] = role === 'producer' ? ['injectedWater'] : PRODUCED;
    for (const p of unexpected) {
      const t = r[p].thousandths;
      if (t !== null && t > 0) {
        throw new WaterfloodInputError('rows', i, `${p} above zero outside a span that expects it`);
      }
    }
    // The supplied first injection is the analysis's boundary: injection before it would let
    // injected months into the baselines (F-523-1-R1-02).
    const injected = r.injectedWater.thousandths;
    if (month < firstInjection && injected !== null && injected > 0) {
      throw new WaterfloodInputError(
        'rows',
        i,
        'injectedWater above zero before the first injection',
      );
    }
    const k = key(r.well, month);
    if (rows.has(k))
      throw new WaterfloodInputError('rows', i, 'a second row for its well and month');
    rows.set(k, r);
  });

  const excluded: Checked['excluded'] = [];
  input.excluded.forEach((e, i) => {
    const first = waterfloodMonthIndex(e.first);
    const last = waterfloodMonthIndex(e.last);
    if (first === null || last === null)
      throw new WaterfloodInputError('excluded', i, 'not a month');
    if (first > last) throw new WaterfloodInputError('excluded', i, 'first after last');
    if (typeof e.reason !== 'string' || e.reason.trim() === '') {
      throw new WaterfloodInputError('excluded', i, 'no reason');
    }
    if (excluded.some((o) => first <= o.last && o.first <= last)) {
      throw new WaterfloodInputError('excluded', i, 'overlaps another exclusion');
    }
    excluded.push({ first, last, reason: e.reason });
  });

  const interventions: Checked['interventions'] = [];
  input.interventions.forEach((v, i) => {
    if (!isWell(v.well) || !byWell.has(v.well)) {
      throw new WaterfloodInputError('interventions', i, 'not a well of the group');
    }
    const month = waterfloodMonthIndex(v.month);
    if (month === null) throw new WaterfloodInputError('interventions', i, 'not a month');
    if (!KINDS.includes(v.kind)) throw new WaterfloodInputError('interventions', i, 'not a kind');
    interventions.push({ well: v.well, month, kind: v.kind });
  });

  let lo = Infinity;
  let hi = -Infinity;
  for (const spans of byWell.values()) {
    for (const s of spans) {
      lo = Math.min(lo, s.first);
      hi = Math.max(hi, s.last);
    }
  }
  const months: number[] = [];
  for (let m = lo; m <= hi; m++) months.push(m);
  return { months, byWell, rows, excluded, firstInjection, interventions };
}

/** A month's total over the wells expected to report it. */
export interface WaterfloodTotal {
  /** The sum of the known volumes, thousandths. */
  thousandths: number;
  /** Wells expected to report this product this month. */
  expectedWells: number;
  /** Of those, the wells whose volume is not known. */
  unknownWells: number;
  /** True only when every expected well's volume is known. */
  complete: boolean;
}

/** A running sum from the first month: exact over its known volumes, flagged when any was not. */
export interface WaterfloodCumulative {
  thousandths: number;
  /** Months so far in which some expected volume was not known. */
  incompleteMonths: number;
  /** True only when every expected volume so far was known. */
  complete: boolean;
}

export interface WaterfloodRatios {
  waterCut: number | null;
  waterOilRatio: number | null;
  gasOilRatio: number | null;
  surfaceInjectionWithdrawalRatio: number | null;
}

/** One month of the group. Ratios are null unless every term they need is complete. */
export interface WaterfloodGroupMonth extends WaterfloodRatios {
  month: WaterfloodMonth;
  /** Some row of the month is provisional. */
  provisional: boolean;
  /** The reason the month is left out of means and fits, or null. Totals keep it. */
  excluded: string | null;
  /** The month is the group's first month of injection or later. */
  fromFirstInjection: boolean;
  totals: Record<Product, WaterfloodTotal>;
  cumulative: Record<Product, WaterfloodCumulative>;
  /** Cumulative injected ÷ cumulative oil and water, null unless all three are complete so far. */
  cumulativeSurfaceInjectionWithdrawalRatio: number | null;
}

/** One well's month: its volumes (not reported filled in), running sums and ratios. */
export interface WaterfloodWellMonthResult extends WaterfloodRatios {
  well: string;
  month: WaterfloodMonth;
  role: 'producer' | 'injector';
  provisional: boolean;
  volumes: Record<Product, WaterfloodVolume | null>;
  cumulative: Record<Product, WaterfloodCumulative>;
}

export interface WaterfloodSeries {
  waterBasis: WaterBasis | null;
  group: WaterfloodGroupMonth[];
  wells: WaterfloodWellMonthResult[];
}

const NOT_REPORTED: WaterfloodVolume = { thousandths: null, why: 'not_reported' };

/** Water cut, WOR, GOR and the surface ratio from known volumes; null for any unknown or zero divisor. */
function ratios(
  oil: number | null,
  gas: number | null,
  water: number | null,
  injected: number | null,
): WaterfloodRatios {
  const liquid = oil !== null && water !== null ? oil + water : null;
  return {
    waterCut: liquid !== null && liquid > 0 && water !== null ? water / liquid : null,
    waterOilRatio: water !== null && oil !== null && oil > 0 ? water / oil : null,
    // Both in thousandths: e3m3 ÷ m3, × 1000 for m3/m3.
    gasOilRatio: gas !== null && oil !== null && oil > 0 ? (gas * 1000) / oil : null,
    surfaceInjectionWithdrawalRatio:
      injected !== null && liquid !== null && liquid > 0 ? injected / liquid : null,
  };
}

const emptyCumulative = (): WaterfloodCumulative => ({
  thousandths: 0,
  incompleteMonths: 0,
  complete: true,
});

function advance(c: WaterfloodCumulative, known: number, complete: boolean): WaterfloodCumulative {
  const incompleteMonths = c.incompleteMonths + (complete ? 0 : 1);
  return {
    thousandths: waterfloodExactSum(c.thousandths, known),
    incompleteMonths,
    complete: incompleteMonths === 0,
  };
}

const completeOrNull = (t: { thousandths: number; complete: boolean }) =>
  t.complete ? t.thousandths : null;

/**
 * The group's months and each well's, from the first expected month to the last. Refuses the whole
 * input (`WaterfloodInputError`) when it breaks the contract. The order of the input's rows and
 * spans changes nothing.
 */
export function waterfloodSeries(input: WaterfloodInput): WaterfloodSeries {
  const c = checkWaterfloodInput(input);
  const wellsSorted = [...c.byWell.keys()].sort();
  const group: WaterfloodGroupMonth[] = [];
  const wells: WaterfloodWellMonthResult[] = [];
  const wellCumulative = new Map<string, Record<Product, WaterfloodCumulative>>();
  let cumulative = Object.fromEntries(PRODUCTS.map((p) => [p, emptyCumulative()])) as Record<
    Product,
    WaterfloodCumulative
  >;

  for (const month of c.months) {
    const totals = Object.fromEntries(
      PRODUCTS.map((p) => [
        p,
        { thousandths: 0, expectedWells: 0, unknownWells: 0, complete: true },
      ]),
    ) as Record<Product, WaterfloodTotal>;
    let provisional = false;

    for (const well of wellsSorted) {
      const span = c.byWell.get(well)?.find((s) => s.first <= month && month <= s.last);
      if (!span) continue;
      const row = c.rows.get(key(well, month));
      if (row?.provisional) provisional = true;
      const expected: readonly Product[] = span.role === 'producer' ? PRODUCED : ['injectedWater'];
      const volumes = {} as Record<Product, WaterfloodVolume | null>;
      const before =
        wellCumulative.get(well) ??
        (Object.fromEntries(PRODUCTS.map((p) => [p, emptyCumulative()])) as Record<
          Product,
          WaterfloodCumulative
        >);
      const after = { ...before };
      for (const p of PRODUCTS) {
        if (!expected.includes(p)) {
          volumes[p] = null;
          continue;
        }
        const v = row ? row[p] : NOT_REPORTED;
        volumes[p] = v;
        const t = totals[p];
        t.expectedWells++;
        if (v.thousandths === null) {
          t.unknownWells++;
          t.complete = false;
        } else {
          t.thousandths = waterfloodExactSum(t.thousandths, v.thousandths);
        }
        after[p] = advance(before[p], v.thousandths ?? 0, v.thousandths !== null);
      }
      wellCumulative.set(well, after);
      const known = (p: Product) => volumes[p]?.thousandths ?? null;
      wells.push({
        well,
        month: waterfloodMonthOf(month),
        role: span.role,
        provisional: row?.provisional ?? false,
        volumes,
        cumulative: after,
        ...ratios(known('oil'), known('gas'), known('water'), known('injectedWater')),
      });
    }

    cumulative = Object.fromEntries(
      PRODUCTS.map((p) => [p, advance(cumulative[p], totals[p].thousandths, totals[p].complete)]),
    ) as Record<Product, WaterfloodCumulative>;
    const cumLiquid =
      cumulative.oil.complete && cumulative.water.complete
        ? waterfloodExactSum(cumulative.oil.thousandths, cumulative.water.thousandths)
        : null;
    group.push({
      month: waterfloodMonthOf(month),
      provisional,
      excluded: c.excluded.find((e) => e.first <= month && month <= e.last)?.reason ?? null,
      fromFirstInjection: month >= c.firstInjection,
      totals,
      cumulative,
      cumulativeSurfaceInjectionWithdrawalRatio:
        cumulative.injectedWater.complete && cumLiquid !== null && cumLiquid > 0
          ? cumulative.injectedWater.thousandths / cumLiquid
          : null,
      ...ratios(
        completeOrNull(totals.oil),
        completeOrNull(totals.gas),
        completeOrNull(totals.water),
        completeOrNull(totals.injectedWater),
      ),
    });
  }

  return { waterBasis: input.rows[0]?.waterBasis ?? null, group, wells };
}
