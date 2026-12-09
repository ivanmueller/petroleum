/**
 * The waterflood analysis's local runner, its pure part (F-523-2): a pilot's well-month table, its
 * well list and a facts file made into one `WaterfloodInput` per group of wells, then the results of
 * `waterfloodSeries` and `waterfloodBaseline` made into the files the runner writes. No input or
 * output here: `scripts/run-waterflood.js` reads and writes, outside the repository.
 *
 * The rules (the owner, 2026-12-09; the plan's design review, F-523-2-D1):
 * - A volume is exact thousandths from its text: digits, at most 3 decimals. Anything else refuses
 *   the run. A blank is unknown, never zero.
 * - Water is the table's water including load water recovered, for every month. Where the formation
 *   part is given, the total must be the formation part plus the load part (a blank load part counted
 *   as none, as the table's total was built).
 * - A `zero_in_export_status_unknown` row's oil, gas and water are unknown, whatever its cells say.
 * - Each well is expected from its first row to the table's last month, but in the breaks the facts
 *   file lists; a month expected with no row is not reported (unknown). Starts, restarts and the
 *   switch to injection are found on every row before the analysis start drops the earlier months
 *   (F-523-2-D1-03, D1-04).
 * - Every group is written on one calendar, the analysis start to the table's last month
 *   (F-523-2-D1-05).
 *
 * Refusals name the file, the line and the column with a fixed reason, never a value.
 */

import { csvFields } from './aerLicenceList';
import {
  SURFACE_RATIO_LABEL,
  WATERFLOOD_UNITS,
  WaterfloodInputError,
  waterfloodMonthIndex,
  waterfloodMonthOf,
  waterfloodSeries,
  type WaterfloodInput,
  type WaterfloodIntervention,
  type WaterfloodInterventionKind,
  type WaterfloodSeries,
  type WaterfloodSpan,
  type WaterfloodVolume,
  type WaterfloodWellMonth,
} from './waterflood';
import {
  BASELINE_WINDOWS,
  CORRELATION_LABEL,
  INCREMENTAL_LABEL,
  INTERVENTION_LOOKBACK,
  waterfloodBaseline,
  type WaterfloodBaselineResult,
} from './waterfloodDecline';

/** The run refused, with where (file, line, column) and a fixed reason; never a value. */
export class WaterfloodRunError extends Error {
  constructor(where: string, reason: string) {
    super(`${where}: ${reason}`);
  }
}

/** The well-month table's columns, by name; the order may differ, none may be missing or twice. */
export const MONTHS_COLUMNS = [
  'uwi',
  'month',
  'source',
  'oil_m3',
  'gas_e3m3',
  'water_m3_incl_load_recovered',
  'inj_water_m3',
  'producing_days',
  'hours',
  'oil_bbl_as_given',
  'gas_mcf_as_given',
  'water_bbl_as_given',
  'inj_water_bbl_as_given',
  'state',
  'env_prod_id',
  'water_m3_formation',
  'load_water_recovered_m3',
  'membership',
  'role_st37',
] as const;

/** The well list's columns the runner reads; others are ignored. */
export const WELLS_COLUMNS = [
  'uwi',
  'membership',
  'role_st37',
  'Well_Name',
  'Final_Drill_Date',
  'Final_Total_Depth',
  'Max_True_Vertical_Depth',
  'Licence_Status',
  'dist_m',
] as const;

/** The table's states, as Stage 1 (F-519) wrote them. */
export const STATES = [
  'producing_reported',
  'injecting_reported',
  'shutin_reported',
  'zero_in_export_status_unknown',
] as const;
type State = (typeof STATES)[number];

const KINDS: readonly WaterfloodInterventionKind[] = [
  'new_well',
  'reactivated',
  'converted_to_injector',
  'other',
];

/** A group's label: letters and digits only, so it can name a file (F-523-2-D1-02). */
export const GROUP_LABEL = /^[A-Za-z0-9]{1,16}$/;

/** The facts file, written by the owner from a draft. Months are `YYYY-MM`. */
export interface WaterfloodRunFacts {
  firstInjection: string;
  analysisStart: string;
  provisional: string[];
  excluded: { first: string; last: string; reason: string }[];
  /** Label → the well list's membership value. */
  groups: Record<string, string>;
  /** The label of the group whose wells inject. */
  injectionGroup: string;
  /** Months a well is not expected to report; `last: null` runs to the table's last month. */
  breaks: { well: string; first: string; last: string | null; reason: string }[];
  interventions: { well: string; month: string; kind: WaterfloodInterventionKind }[];
}

// ---------------------------------------------------------------------------------------------
// Values

const QUANTITY = /^(\d{1,13})(?:\.(\d{1,3}))?$/;

/** A volume's text as exact thousandths, null for a blank; anything else refuses. */
export function runQuantity(text: string, where: string): number | null {
  if (text === '') return null;
  const m = QUANTITY.exec(text);
  if (!m) throw new WaterfloodRunError(where, 'not a volume of at most 3 decimals');
  const value = Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
  if (!Number.isSafeInteger(value)) throw new WaterfloodRunError(where, 'a volume too large');
  return value;
}

/** Thousandths written exactly, never through a float. */
export function thousandthsText(t: number | null): string {
  if (t === null) return '';
  const sign = t < 0 ? '-' : '';
  const a = Math.abs(t);
  return `${sign}${String(Math.floor(a / 1000))}.${String(a % 1000).padStart(3, '0')}`;
}

/** The decimals written for ratios, rates and fits. */
export const DISPLAY_DECIMALS = 6;
const num = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? '' : v.toFixed(DISPLAY_DECIMALS);

const vol = (t: number | null, why: 'blank' | 'status_unknown'): WaterfloodVolume =>
  t === null ? { thousandths: null, why } : { thousandths: t, why: null };

// ---------------------------------------------------------------------------------------------
// Files

interface Table {
  columns: Map<string, number>;
  rows: { line: number; fields: string[] }[];
}

function readTable(text: string, file: string, required: readonly string[]): Table {
  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/);
  while (lines.length > 0 && lines.at(-1) === '') lines.pop();
  const header = csvFields(lines[0] ?? '');
  if (!header || header.length === 0 || header.join('') === '') {
    throw new WaterfloodRunError(`${file}, line 1`, 'no header');
  }
  const columns = new Map<string, number>();
  header.forEach((h, i) => {
    if (columns.has(h)) throw new WaterfloodRunError(`${file}, line 1`, `column ${h} named twice`);
    columns.set(h, i);
  });
  for (const c of required) {
    if (!columns.has(c)) throw new WaterfloodRunError(`${file}, line 1`, `column ${c} missing`);
  }
  const rows: Table['rows'] = [];
  for (let i = 1; i < lines.length; i++) {
    const fields = csvFields(lines[i] ?? '');
    if (fields?.length !== header.length) {
      throw new WaterfloodRunError(`${file}, line ${String(i + 1)}`, 'not a line of the header');
    }
    rows.push({ line: i + 1, fields });
  }
  if (rows.length === 0) throw new WaterfloodRunError(file, 'no row');
  return { columns, rows };
}

const cell = (t: Table, r: { fields: string[] }, c: string) =>
  r.fields[t.columns.get(c) ?? -1] ?? '';

export interface WaterfloodRunWell {
  uwi: string;
  membership: string;
  role: string;
  described: Record<(typeof WELLS_COLUMNS)[number], string>;
}

/** The well list, one line per well. */
export function readWaterfloodWells(text: string): Map<string, WaterfloodRunWell> {
  const t = readTable(text, 'wells file', WELLS_COLUMNS);
  const wells = new Map<string, WaterfloodRunWell>();
  for (const r of t.rows) {
    const uwi = cell(t, r, 'uwi');
    const where = `wells file, line ${String(r.line)}`;
    if (uwi.trim() === '' || uwi !== uwi.trim()) {
      throw new WaterfloodRunError(`${where}, column uwi`, 'no well');
    }
    if (wells.has(uwi)) throw new WaterfloodRunError(where, 'a second line for its well');
    const described = Object.fromEntries(WELLS_COLUMNS.map((c) => [c, cell(t, r, c)])) as Record<
      (typeof WELLS_COLUMNS)[number],
      string
    >;
    wells.set(uwi, {
      uwi,
      membership: cell(t, r, 'membership'),
      role: cell(t, r, 'role_st37'),
      described,
    });
  }
  return wells;
}

/** One line of the well-month table, read. */
export interface WaterfloodRunRow {
  line: number;
  well: string;
  month: number;
  state: State;
  oil: number | null;
  gas: number | null;
  water: number | null;
  injected: number | null;
  hours: number | null;
  membership: string;
  role: string;
  envProdId: string;
  waterParts: boolean;
}

const HOURS = /^\d{1,3}(?:\.\d{1,3})?$/;

/** The well-month table, every line checked; refuses the whole table on the first broken line. */
export function readWaterfloodMonths(text: string): WaterfloodRunRow[] {
  const t = readTable(text, 'months file', MONTHS_COLUMNS);
  const seen = new Set<string>();
  return t.rows.map((r) => {
    const where = (c: string) => `months file, line ${String(r.line)}, column ${c}`;
    const well = cell(t, r, 'uwi');
    if (well.trim() === '' || well !== well.trim())
      throw new WaterfloodRunError(where('uwi'), 'no well');
    const month = waterfloodMonthIndex(cell(t, r, 'month'));
    if (month === null) throw new WaterfloodRunError(where('month'), 'not a month');
    const k = `${String(month)} ${well}`;
    if (seen.has(k)) {
      throw new WaterfloodRunError(
        `months file, line ${String(r.line)}`,
        'a second row for its well and month',
      );
    }
    seen.add(k);
    const stateText = cell(t, r, 'state');
    if (!(STATES as readonly string[]).includes(stateText)) {
      throw new WaterfloodRunError(where('state'), 'not a known state');
    }
    const state = stateText as State;
    const q = (c: string) => runQuantity(cell(t, r, c), where(c));
    const oil = q('oil_m3');
    const gas = q('gas_e3m3');
    const water = q('water_m3_incl_load_recovered');
    const injected = q('inj_water_m3');
    const formation = q('water_m3_formation');
    const load = q('load_water_recovered_m3');
    const hoursText = cell(t, r, 'hours');
    let hours: number | null = null;
    if (hoursText !== '') {
      if (!HOURS.test(hoursText) || Number(hoursText) > 744) {
        throw new WaterfloodRunError(where('hours'), 'not a number of hours in a month');
      }
      hours = Number(hoursText);
    }
    // The water total against its two parts, where the formation part is given.
    if (formation !== null) {
      if (water !== formation + (load ?? 0)) {
        throw new WaterfloodRunError(
          where('water_m3_incl_load_recovered'),
          'not the formation water plus the load water recovered',
        );
      }
    } else if (load !== null && water !== null) {
      throw new WaterfloodRunError(
        where('water_m3_incl_load_recovered'),
        'a total with load water recovered but no formation water',
      );
    }
    if (state !== 'injecting_reported' && injected !== null && injected > 0) {
      throw new WaterfloodRunError(where('inj_water_m3'), 'injection in a row not injecting');
    }
    if (state === 'injecting_reported') {
      for (const c of ['oil_m3', 'gas_e3m3', 'water_m3_incl_load_recovered']) {
        if (cell(t, r, c) !== '') {
          throw new WaterfloodRunError(where(c), 'a produced volume in an injecting row');
        }
      }
    }
    return {
      line: r.line,
      well,
      month,
      state,
      oil,
      gas,
      water,
      injected,
      hours,
      membership: cell(t, r, 'membership'),
      role: cell(t, r, 'role_st37'),
      envProdId: cell(t, r, 'env_prod_id'),
      waterParts: formation !== null || load !== null,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// The facts file

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function factMonth(v: unknown, where: string): number {
  const m = waterfloodMonthIndex(v);
  if (m === null) throw new WaterfloodRunError(`facts file, ${where}`, 'not a month');
  return m;
}

function factText(v: unknown, where: string): string {
  if (typeof v !== 'string' || v.trim() === '') {
    throw new WaterfloodRunError(`facts file, ${where}`, 'not a text');
  }
  return v;
}

function factList(v: unknown, where: string): unknown[] {
  if (!Array.isArray(v)) throw new WaterfloodRunError(`facts file, ${where}`, 'not a list');
  return v;
}

/** The facts file's shape checked; a draft refuses. */
export function readWaterfloodFacts(json: unknown): WaterfloodRunFacts {
  if (!isObject(json)) throw new WaterfloodRunError('facts file', 'not an object');
  if (json.draft !== undefined && json.draft !== false) {
    throw new WaterfloodRunError('facts file', 'a draft: confirm it and set draft to false');
  }
  factMonth(json.firstInjection, 'firstInjection');
  factMonth(json.analysisStart, 'analysisStart');
  factList(json.provisional, 'provisional').forEach((m, i) =>
    factMonth(m, `provisional[${String(i)}]`),
  );
  factList(json.excluded, 'excluded').forEach((e, i) => {
    const w = `excluded[${String(i)}]`;
    if (!isObject(e)) throw new WaterfloodRunError(`facts file, ${w}`, 'not an object');
    factMonth(e.first, `${w}.first`);
    factMonth(e.last, `${w}.last`);
    factText(e.reason, `${w}.reason`);
  });
  if (!isObject(json.groups) || Object.keys(json.groups).length === 0) {
    throw new WaterfloodRunError('facts file, groups', 'no group');
  }
  const lower = new Set<string>();
  for (const [label, membership] of Object.entries(json.groups)) {
    if (!GROUP_LABEL.test(label)) {
      throw new WaterfloodRunError(
        'facts file, groups',
        'a label not of 1 to 16 letters or digits',
      );
    }
    if (lower.has(label.toLowerCase())) {
      throw new WaterfloodRunError('facts file, groups', 'two labels the same but for case');
    }
    lower.add(label.toLowerCase());
    factText(membership, `groups.${label}`);
  }
  if (new Set(Object.values(json.groups)).size !== Object.keys(json.groups).length) {
    throw new WaterfloodRunError('facts file, groups', 'two labels for one membership');
  }
  if (typeof json.injectionGroup !== 'string' || !(json.injectionGroup in json.groups)) {
    throw new WaterfloodRunError('facts file, injectionGroup', 'not a label of the groups');
  }
  factList(json.breaks, 'breaks').forEach((b, i) => {
    const w = `breaks[${String(i)}]`;
    if (!isObject(b)) throw new WaterfloodRunError(`facts file, ${w}`, 'not an object');
    factText(b.well, `${w}.well`);
    factMonth(b.first, `${w}.first`);
    if (b.last !== null) factMonth(b.last, `${w}.last`);
    factText(b.reason, `${w}.reason`);
  });
  factList(json.interventions, 'interventions').forEach((v, i) => {
    const w = `interventions[${String(i)}]`;
    if (!isObject(v)) throw new WaterfloodRunError(`facts file, ${w}`, 'not an object');
    factText(v.well, `${w}.well`);
    factMonth(v.month, `${w}.month`);
    if (!KINDS.includes(v.kind as WaterfloodInterventionKind)) {
      throw new WaterfloodRunError(`facts file, ${w}.kind`, 'not a kind');
    }
  });
  return json as unknown as WaterfloodRunFacts;
}

// ---------------------------------------------------------------------------------------------
// Roles, breaks, spans and events

type Role = 'producer' | 'injector';

interface WellPlan {
  well: string;
  rows: WaterfloodRunRow[];
  /** Each row's role, by month. */
  roles: Map<number, Role>;
  breaks: { first: number; last: number; reason: string }[];
  /** Month → role, for every expected month on or after the analysis start. */
  expected: Map<number, Role>;
  /** Starts, restarts after a break and the switch: each required in the facts from the lookback. */
  events: { month: number; kind: 'new_well' | 'reactivated' | 'converted_to_injector' }[];
  /**
   * A producing row after one or more rows that report no production (shut in, or status unknown),
   * with no break between: a possible reactivation, for the owner to confirm (F-523-2-R1-01). Listed
   * in the facts it is a reactivation; not listed, the well stays as it is.
   */
  returns: number[];
  /** Months expected with no row, on or after the analysis start. */
  gaps: { first: number; last: number }[];
}

const rowRole = (s: State): Role | null =>
  s === 'injecting_reported' ? 'injector' : s === 'shutin_reported' ? null : 'producer';

function planWell(
  well: string,
  rows: WaterfloodRunRow[],
  breaks: WaterfloodRunFacts['breaks'],
  start: number,
  end: number,
): WellPlan {
  const sorted = [...rows].sort((a, b) => a.month - b.month);
  const where = `months file, well of line ${String(sorted[0]?.line ?? 0)}`;
  const own = sorted.map((r) => rowRole(r.state));
  if (own.every((r) => r === null)) {
    throw new WaterfloodRunError(where, 'no row says whether the well produces or injects');
  }
  // A shut-in row takes the role of the well's nearest earlier row with one, else the next one's.
  const roles = new Map<number, Role>();
  let last: Role | null = null;
  const firstRole = own.find((r) => r !== null) ?? 'producer';
  sorted.forEach((r, i) => {
    const role = own[i] ?? last ?? firstRole;
    roles.set(r.month, role);
    last = role;
  });
  let switches = 0;
  let prev: Role | null = null;
  for (const r of sorted) {
    const role = roles.get(r.month) ?? 'producer';
    if (prev !== null && role !== prev) {
      if (prev === 'injector') {
        throw new WaterfloodRunError(where, 'an injector returning to production');
      }
      switches++;
    }
    prev = role;
  }
  if (switches > 1) throw new WaterfloodRunError(where, 'more than one switch to injection');

  const firstRow = sorted[0]?.month ?? start;
  const has = new Set(sorted.map((r) => r.month));
  const own_breaks = breaks
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.well === well)
    .map(({ b, i }) => {
      const w = `facts file, breaks[${String(i)}]`;
      const first = waterfloodMonthIndex(b.first) ?? 0;
      const lastM = b.last === null ? end : (waterfloodMonthIndex(b.last) ?? 0);
      if (first > lastM) throw new WaterfloodRunError(w, 'first after last');
      if (first <= firstRow || lastM > end) {
        throw new WaterfloodRunError(w, 'not inside the well’s months');
      }
      for (let m = first; m <= lastM; m++) {
        if (has.has(m)) throw new WaterfloodRunError(w, 'a month of the break has a row');
      }
      if (!has.has(first - 1)) {
        throw new WaterfloodRunError(w, 'a break must begin just after a row');
      }
      if (lastM < end && !has.has(lastM + 1)) {
        throw new WaterfloodRunError(w, 'a break must end just before a row, or run to the end');
      }
      return { first, last: lastM, reason: b.reason };
    })
    .sort((a, b) => a.first - b.first);
  own_breaks.forEach((b, i) => {
    const before = own_breaks[i - 1];
    if (before && b.first <= before.last) {
      throw new WaterfloodRunError('facts file, breaks', 'two breaks of one well overlap');
    }
  });

  const inBreak = (m: number) => own_breaks.some((b) => b.first <= m && m <= b.last);
  const expected = new Map<number, Role>();
  const gaps: WellPlan['gaps'] = [];
  let role: Role = roles.get(firstRow) ?? 'producer';
  for (let m = firstRow; m <= end; m++) {
    const r = roles.get(m);
    if (r) role = r;
    if (m < start || inBreak(m)) continue;
    expected.set(m, role);
    if (!has.has(m)) {
      const g = gaps.at(-1);
      if (g?.last === m - 1) g.last = m;
      else gaps.push({ first: m, last: m });
    }
  }

  const events: WellPlan['events'] = [{ month: firstRow, kind: 'new_well' }];
  const firstInjector = sorted.find((r) => roles.get(r.month) === 'injector');
  const switched =
    firstInjector !== undefined && sorted.some((r) => roles.get(r.month) === 'producer');
  if (switched) events.push({ month: firstInjector.month, kind: 'converted_to_injector' });
  for (const b of own_breaks) {
    if (b.last >= end) continue;
    const after = b.last + 1;
    // A break followed by the switch is the conversion, not a restart.
    if (switched && after === firstInjector.month) continue;
    events.push({ month: after, kind: 'reactivated' });
  }
  const returns: number[] = [];
  sorted.forEach((r, i) => {
    const before = sorted[i - 1];
    if (
      r.state === 'producing_reported' &&
      before?.month === r.month - 1 &&
      roles.get(before.month) === 'producer' &&
      (before.state === 'shutin_reported' || before.state === 'zero_in_export_status_unknown')
    ) {
      returns.push(r.month);
    }
  });
  return { well, rows: sorted, roles, breaks: own_breaks, expected, events, returns, gaps };
}

function spansOf(p: WellPlan): WaterfloodSpan[] {
  const runs: { role: Role; first: number; last: number }[] = [];
  for (const [m, role] of [...p.expected.entries()].sort((a, b) => a[0] - b[0])) {
    const cur = runs.at(-1);
    if (cur?.role === role && cur.last === m - 1) cur.last = m;
    else runs.push({ role, first: m, last: m });
  }
  return runs.map((r) => toSpan(p.well, r));
}

const toSpan = (well: string, s: { role: Role; first: number; last: number }): WaterfloodSpan => ({
  well,
  role: s.role,
  first: waterfloodMonthOf(s.first),
  last: waterfloodMonthOf(s.last),
});

// ---------------------------------------------------------------------------------------------
// The run's input

export interface WaterfloodRunGroup {
  label: string;
  membership: string;
  injection: boolean;
  input: WaterfloodInput;
  /** The months file's line of each of `input.rows`, so a refusal of the contract names it. */
  lines: number[];
  wells: string[];
}

export interface WaterfloodRunPrepared {
  facts: WaterfloodRunFacts;
  calendar: { first: number; last: number };
  groups: WaterfloodRunGroup[];
  plans: Map<string, WellPlan>;
  wells: Map<string, WaterfloodRunWell>;
  counts: {
    rows: number;
    byState: Record<State, number>;
    envProdId: Record<string, number>;
    beforeStart: number;
    waterParts: number;
    blank: { oil: number; gas: number; water: number; injected: number };
    zeroStatusWithZero: number;
  };
  listedWithoutRows: string[];
  leftOut: { well: string; why: string }[];
}

/** Every file and fact checked, and one contract input built per group. */
export function prepareWaterfloodRun(
  monthsText: string,
  wellsText: string,
  factsJson: unknown,
): WaterfloodRunPrepared {
  const facts = readWaterfloodFacts(factsJson);
  const rows = readWaterfloodMonths(monthsText);
  const wells = readWaterfloodWells(wellsText);
  const fi = waterfloodMonthIndex(facts.firstInjection) ?? 0;
  const start = waterfloodMonthIndex(facts.analysisStart) ?? 0;
  const end = Math.max(...rows.map((r) => r.month));
  if (start > fi - Math.max(...BASELINE_WINDOWS)) {
    throw new WaterfloodRunError(
      'facts file, analysisStart',
      'after the start of the longest baseline window',
    );
  }
  if (fi > end)
    throw new WaterfloodRunError('facts file, firstInjection', 'after the table’s last month');

  const membershipToLabel = new Map(Object.entries(facts.groups).map(([l, m]) => [m, l]));
  const byWell = new Map<string, WaterfloodRunRow[]>();
  for (const r of rows) {
    const w = wells.get(r.well);
    const where = `months file, line ${String(r.line)}`;
    if (!w) throw new WaterfloodRunError(where, 'a well not in the wells file');
    if (w.membership !== r.membership) {
      throw new WaterfloodRunError(`${where}, column membership`, 'differs from the wells file');
    }
    if (w.role !== r.role) {
      throw new WaterfloodRunError(`${where}, column role_st37`, 'differs from the wells file');
    }
    if (!membershipToLabel.has(r.membership)) {
      throw new WaterfloodRunError(`${where}, column membership`, 'not a group of the facts file');
    }
    if (r.injected !== null && r.injected > 0 && r.month < fi) {
      throw new WaterfloodRunError(
        `${where}, column inj_water_m3`,
        'injection before the first injection',
      );
    }
    const list = byWell.get(r.well) ?? [];
    list.push(r);
    byWell.set(r.well, list);
  }

  facts.breaks.forEach((b, i) => {
    if (!byWell.has(b.well)) {
      throw new WaterfloodRunError(`facts file, breaks[${String(i)}]`, 'a well with no rows');
    }
  });
  const plans = new Map<string, WellPlan>();
  for (const [well, list] of [...byWell.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    plans.set(well, planWell(well, list, facts.breaks, start, end));
  }

  // Facts against the rows.
  const provisional = new Set(facts.provisional.map((m) => waterfloodMonthIndex(m) ?? 0));
  const months = new Set(rows.map((r) => r.month));
  facts.provisional.forEach((m, i) => {
    if (!months.has(waterfloodMonthIndex(m) ?? 0)) {
      throw new WaterfloodRunError(
        `facts file, provisional[${String(i)}]`,
        'not a month of the table',
      );
    }
  });
  facts.excluded.forEach((e, i) => {
    const a = waterfloodMonthIndex(e.first) ?? 0;
    const b = waterfloodMonthIndex(e.last) ?? 0;
    if (a < start || b > end) {
      throw new WaterfloodRunError(`facts file, excluded[${String(i)}]`, 'outside the analysis');
    }
  });
  const injLabel = facts.injectionGroup;
  const injMembership = facts.groups[injLabel];
  if (
    !rows.some(
      (r) =>
        r.month === fi && r.membership === injMembership && r.injected !== null && r.injected > 0,
    )
  ) {
    throw new WaterfloodRunError(
      'facts file, firstInjection',
      'the injection group injects no water in that month',
    );
  }
  // A comparison group is described as having no injection: an injecting row in it refuses (F-523-2-R1-05).
  for (const r of rows) {
    if (r.membership !== injMembership && r.state === 'injecting_reported') {
      throw new WaterfloodRunError(
        `months file, line ${String(r.line)}`,
        'an injecting row in a group other than the injection group',
      );
    }
  }
  const from = fi - INTERVENTION_LOOKBACK;
  facts.interventions.forEach((v, i) => {
    const w = `facts file, interventions[${String(i)}]`;
    const p = plans.get(v.well);
    if (!p) throw new WaterfloodRunError(w, 'a well with no rows');
    const m = waterfloodMonthIndex(v.month) ?? 0;
    if (v.kind === 'other') {
      if (!p.rows.some((r) => r.month === m))
        throw new WaterfloodRunError(w, 'a month with no row');
      return;
    }
    const shown =
      p.events.some((e) => e.kind === v.kind && e.month === m) ||
      (v.kind === 'reactivated' && p.returns.includes(m));
    if (!shown) throw new WaterfloodRunError(w, 'the rows show no such event in that month');
  });
  for (const p of plans.values()) {
    for (const e of p.events) {
      if (e.month < from) continue;
      const listed = facts.interventions.some(
        (v) => v.well === p.well && v.kind === e.kind && waterfloodMonthIndex(v.month) === e.month,
      );
      if (!listed) {
        throw new WaterfloodRunError(
          `months file, line ${String(p.rows.find((r) => r.month >= e.month)?.line ?? 0)}`,
          `a ${e.kind.replaceAll('_', ' ')} from the lookback with no intervention listed`,
        );
      }
    }
  }

  const leftOut: WaterfloodRunPrepared['leftOut'] = [];
  const groups: WaterfloodRunGroup[] = [];
  for (const [label, membership] of Object.entries(facts.groups).sort((a, b) =>
    a[0] < b[0] ? -1 : 1,
  )) {
    const inRows: WaterfloodWellMonth[] = [];
    const inSpans: WaterfloodSpan[] = [];
    const inInterventions: WaterfloodIntervention[] = [];
    const lines: number[] = [];
    const groupWells: string[] = [];
    for (const p of plans.values()) {
      if (wells.get(p.well)?.membership !== membership) continue;
      const spans = spansOf(p);
      if (spans.length === 0) {
        leftOut.push({ well: p.well, why: 'not expected in any month of the analysis' });
        continue;
      }
      groupWells.push(p.well);
      inSpans.push(...spans);
      for (const r of p.rows) {
        if (r.month < start || !p.expected.has(r.month)) continue;
        const unknown = r.state === 'zero_in_export_status_unknown';
        inRows.push({
          well: r.well,
          month: waterfloodMonthOf(r.month),
          oil: unknown ? vol(null, 'status_unknown') : vol(r.oil, 'blank'),
          gas: unknown ? vol(null, 'status_unknown') : vol(r.gas, 'blank'),
          water: unknown ? vol(null, 'status_unknown') : vol(r.water, 'blank'),
          injectedWater: vol(r.injected, 'blank'),
          hours: r.hours,
          waterBasis: 'including_load_water',
          provisional: provisional.has(r.month),
        });
        lines.push(r.line);
      }
      for (const v of facts.interventions) {
        if (v.well === p.well) inInterventions.push({ well: v.well, month: v.month, kind: v.kind });
      }
    }
    const input: WaterfloodInput = {
      rows: inRows,
      spans: inSpans,
      firstInjection: facts.firstInjection,
      excluded: facts.excluded.map((e) => ({ first: e.first, last: e.last, reason: e.reason })),
      interventions: inInterventions,
    };
    groups.push({
      label,
      membership,
      injection: label === injLabel,
      input,
      lines,
      wells: groupWells,
    });
  }

  const byState = Object.fromEntries(STATES.map((s) => [s, 0])) as Record<State, number>;
  const envProdId: Record<string, number> = {};
  const blank = { oil: 0, gas: 0, water: 0, injected: 0 };
  let zeroStatusWithZero = 0;
  for (const r of rows) {
    byState[r.state]++;
    envProdId[r.envProdId === '' ? '(blank)' : r.envProdId] =
      (envProdId[r.envProdId === '' ? '(blank)' : r.envProdId] ?? 0) + 1;
    if (r.state === 'producing_reported') {
      if (r.oil === null) blank.oil++;
      if (r.gas === null) blank.gas++;
      if (r.water === null) blank.water++;
    }
    if (r.state === 'injecting_reported' && r.injected === null) blank.injected++;
    if (r.state === 'zero_in_export_status_unknown' && r.oil === 0) zeroStatusWithZero++;
  }
  return {
    facts,
    calendar: { first: start, last: end },
    groups,
    plans,
    wells,
    counts: {
      rows: rows.length,
      byState,
      envProdId,
      beforeStart: rows.filter((r) => r.month < start).length,
      waterParts: rows.filter((r) => r.waterParts).length,
      blank,
      zeroStatusWithZero,
    },
    listedWithoutRows: [...wells.keys()].filter((w) => !byWell.has(w)).sort(),
    leftOut,
  };
}

/** The contract's own refusal of a group's input, translated back to the months file's line. */
function contract<T>(g: WaterfloodRunGroup, f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof WaterfloodInputError) {
      const where =
        e.list === 'rows' && e.index !== null
          ? `months file, line ${String(g.lines[e.index] ?? 0)}`
          : `group ${g.label}, ${e.list}${e.index === null ? '' : `[${String(e.index)}]`}`;
      throw new WaterfloodRunError(where, `refused by the calculations: ${e.message}`);
    }
    throw e;
  }
}

export interface WaterfloodRunResult {
  group: WaterfloodRunGroup;
  series: WaterfloodSeries;
  baseline: WaterfloodBaselineResult;
}

/** The calculations of F-523-1 on each group. */
export function runWaterflood(p: WaterfloodRunPrepared): WaterfloodRunResult[] {
  return p.groups.map((g) => ({
    group: g,
    series: contract(g, () => waterfloodSeries(g.input)),
    baseline: contract(g, () => waterfloodBaseline(g.input)),
  }));
}

// ---------------------------------------------------------------------------------------------
// The draft facts file

/** A draft of the facts file from the rows alone, every value to be confirmed by the owner. */
export function draftWaterfloodFacts(
  monthsText: string,
  wellsText: string,
): Record<string, unknown> {
  const rows = readWaterfloodMonths(monthsText);
  readWaterfloodWells(wellsText);
  const end = Math.max(...rows.map((r) => r.month));
  const injecting = rows.filter((r) => r.injected !== null && r.injected > 0);
  const firstInj = injecting.length > 0 ? Math.min(...injecting.map((r) => r.month)) : null;
  const memberships = [...new Set(rows.map((r) => r.membership))].sort();
  const injMembership = injecting[0]?.membership ?? memberships[0] ?? '';
  const byWell = new Map<string, WaterfloodRunRow[]>();
  for (const r of rows) byWell.set(r.well, [...(byWell.get(r.well) ?? []), r]);
  const breaks: unknown[] = [];
  const candidates: unknown[] = [];
  const returns: unknown[] = [];
  const stateAt = (list: WaterfloodRunRow[], m: number) =>
    list.find((r) => r.month === m)?.state ?? null;
  const lookback = firstInj === null ? -Infinity : firstInj - INTERVENTION_LOOKBACK;
  for (const [well, list] of [...byWell.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const sorted = [...list].sort((a, b) => a.month - b.month);
    const own: WaterfloodRunFacts['breaks'] = [];
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1]?.month ?? 0;
      const b = sorted[i]?.month ?? 0;
      if (b - a > 1) {
        own.push({
          well,
          first: waterfloodMonthOf(a + 1),
          last: waterfloodMonthOf(b - 1),
          reason: '',
        });
        breaks.push({
          well,
          first: waterfloodMonthOf(a + 1),
          last: waterfloodMonthOf(b - 1),
          reason: 'TO CONFIRM: no row; delete this entry to count these months as unknown',
          rowBefore: stateAt(sorted, a),
          rowAfter: stateAt(sorted, b),
        });
      }
    }
    const lastRow = sorted.at(-1)?.month ?? end;
    if (lastRow < end) {
      breaks.push({
        well,
        first: waterfloodMonthOf(lastRow + 1),
        last: null,
        reason: 'TO CONFIRM: no row after this; delete this entry to count these months as unknown',
        rowBefore: stateAt(sorted, lastRow),
        rowAfter: null,
      });
    }
    const p = planWell(well, sorted, own, sorted[0]?.month ?? end, end);
    for (const e of p.events) {
      if (e.month < lookback) continue;
      candidates.push({ well, month: waterfloodMonthOf(e.month), kind: e.kind });
    }
    for (const m of p.returns) {
      if (m < lookback) continue;
      returns.push({
        well,
        month: waterfloodMonthOf(m),
        kind: 'reactivated',
        rowBefore: stateAt(sorted, m - 1),
      });
    }
  }
  // A label from the membership's first part where that gives letters and digits, unique ignoring case.
  const used = new Set<string>();
  const membershipLabels = Object.fromEntries(
    memberships.map((m, i) => {
      const head = m.split('_')[0] ?? '';
      const label =
        GROUP_LABEL.test(head) && !used.has(head.toLowerCase()) ? head : `G${String(i + 1)}`;
      used.add(label.toLowerCase());
      return [label, m];
    }),
  );
  const injLabel = Object.entries(membershipLabels).find(([, m]) => m === injMembership)?.[0] ?? '';
  return {
    draft: true,
    note: 'A draft from the rows alone. Confirm every value, delete what is wrong, set draft to false. Breaks: months a well is not expected to report. Interventions: the starts, restarts and switches to injection from the lookback (36 months before the first injection), each required; a restart after a break you delete is not one. returnsToConfirm: producing again after shut-in or status-unknown months, from the lookback; the run ignores this list: move each one that is a reactivation into interventions, which keeps that well out of the baseline group.',
    firstInjection: firstInj === null ? null : waterfloodMonthOf(firstInj),
    analysisStart: firstInj === null ? null : waterfloodMonthOf(firstInj - 48),
    provisional: [waterfloodMonthOf(end)],
    excluded: [],
    groups: membershipLabels,
    injectionGroup: injLabel,
    breaks,
    interventions: candidates,
    returnsToConfirm: returns,
  };
}

// ---------------------------------------------------------------------------------------------
// The files written

const csvCell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
/**
 * Text from an input file, made inert for a spreadsheet: a `=`, `+`, `-` or `@` at its start, or
 * after leading spaces or control characters (a line feed included, F-523-2-R2-02), or a leading
 * tab, carriage return or line feed, would be read as a formula; a `'` goes before it
 * (F-523-2-R1-03). Only for text cells; numbers are written by `num` and `thousandthsText` and keep
 * their sign.
 */
// eslint-disable-next-line no-control-regex
const FORMULA = /^(?:[\s\u0000-\u001f]*[=+\-@]|[\t\r\n])/;
export const textCell = (v: string) => (FORMULA.test(v) ? `'${v}` : v);
const csvText = (header: string[], rows: string[][]) =>
  [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';

const PRODUCTS = ['oil', 'gas', 'water', 'injectedWater'] as const;
const yes = (b: boolean) => (b ? 'yes' : 'no');
const estimateNames = (b: WaterfloodBaselineResult) =>
  b.estimates.map((e) => `w${String(e.window)}_${e.model === 'exponential' ? 'exp' : 'hyp'}`);

const GROUP_MONTHS_HEADER: string[] = [
  'month',
  'wells_expected',
  'provisional',
  'excluded',
  'from_first_injection',
  ...PRODUCTS.flatMap((x) => [
    `${x}_total`,
    `${x}_expected_wells`,
    `${x}_unknown_wells`,
    `${x}_complete`,
    `${x}_cumulative`,
    `${x}_cumulative_complete`,
  ]),
  'water_cut',
  'water_oil_ratio',
  'gas_oil_ratio',
  'surface_injection_withdrawal_ratio',
  'cumulative_surface_injection_withdrawal_ratio',
];

/** Every file of a run but the manifest, by name. Same inputs, same bytes. */
export function waterfloodRunFiles(
  p: WaterfloodRunPrepared,
  results: WaterfloodRunResult[],
): Map<string, string> {
  const files = new Map<string, string>();
  const calendar: number[] = [];
  for (let m = p.calendar.first; m <= p.calendar.last; m++) calendar.push(m);
  const fi = waterfloodMonthIndex(p.facts.firstInjection) ?? 0;

  for (const { group: g, series, baseline } of results) {
    const byMonth = new Map(series.group.map((gm) => [gm.month, gm]));
    files.set(
      `${g.label}_group_months.csv`,
      csvText(
        GROUP_MONTHS_HEADER,
        calendar.map((m) => {
          const gm = byMonth.get(waterfloodMonthOf(m));
          // A month with no well expected, inside the group's series or outside it, is written as
          // such, every other cell empty, never as a total of zero (F-523-2-R1-04).
          if (!gm || PRODUCTS.every((x) => gm.totals[x].expectedWells === 0)) {
            return [
              waterfloodMonthOf(m),
              'no',
              ...Array<string>(GROUP_MONTHS_HEADER.length - 2).fill(''),
            ];
          }
          return [
            gm.month,
            'yes',
            yes(gm.provisional),
            textCell(gm.excluded ?? ''),
            yes(gm.fromFirstInjection),
            ...PRODUCTS.flatMap((x) => [
              thousandthsText(gm.totals[x].thousandths),
              String(gm.totals[x].expectedWells),
              String(gm.totals[x].unknownWells),
              yes(gm.totals[x].complete),
              thousandthsText(gm.cumulative[x].thousandths),
              yes(gm.cumulative[x].complete),
            ]),
            num(gm.waterCut),
            num(gm.waterOilRatio),
            num(gm.gasOilRatio),
            num(gm.surfaceInjectionWithdrawalRatio),
            num(gm.cumulativeSurfaceInjectionWithdrawalRatio),
          ];
        }),
      ),
    );

    files.set(
      `${g.label}_well_months.csv`,
      csvText(
        [
          'well',
          'month',
          'role',
          'provisional',
          ...PRODUCTS.flatMap((x) => [
            x,
            `${x}_why`,
            `${x}_cumulative`,
            `${x}_cumulative_complete`,
          ]),
          'water_cut',
          'water_oil_ratio',
          'gas_oil_ratio',
          'surface_injection_withdrawal_ratio',
        ],
        [...series.wells]
          .sort((a, b) =>
            a.well === b.well ? (a.month < b.month ? -1 : 1) : a.well < b.well ? -1 : 1,
          )
          .map((w) => [
            textCell(w.well),
            w.month,
            w.role,
            yes(w.provisional),
            ...PRODUCTS.flatMap((x) => {
              const v = w.volumes[x];
              if (v === null) return ['', 'not_expected', '', ''];
              return [
                thousandthsText(v.thousandths),
                v.why ?? '',
                thousandthsText(w.cumulative[x].thousandths),
                yes(w.cumulative[x].complete),
              ];
            }),
            num(w.waterCut),
            num(w.waterOilRatio),
            num(w.gasOilRatio),
            num(w.surfaceInjectionWithdrawalRatio),
          ]),
      ),
    );

    files.set(
      `${g.label}_fits.csv`,
      csvText(
        [
          'window_months',
          'model',
          'well',
          'qi_m3_per_day',
          'decline_per_year',
          'b',
          'sse_ln_rate',
          'usable_months',
          'unused_not_expected',
          'unused_unknown',
          'unused_zero',
          'unused_excluded',
          'decline_at_bound',
          'b_at_bound',
        ],
        baseline.estimates.flatMap((e) =>
          [...e.fits]
            .sort((a, b) => (a.well < b.well ? -1 : 1))
            .map((f) => [
              String(e.window),
              e.model,
              textCell(f.well),
              num(f.qi),
              num(f.declinePerYear),
              f.b === null ? '' : num(f.b),
              num(f.sse),
              String(f.usableMonths),
              String(f.unused.notExpected),
              String(f.unused.unknown),
              String(f.unused.zero),
              String(f.unused.excluded),
              yes(f.declineAtBound),
              yes(f.bAtBound),
            ]),
        ),
      ),
    );

    const names = estimateNames(baseline);
    const inc = new Map(baseline.months.map((m) => [m.month, m]));
    const incCalendar = calendar.filter((m) => m >= fi);
    files.set(
      `${g.label}_incremental.csv`,
      csvText(
        [
          'month',
          'not_summed',
          'actual_oil_m3',
          ...names.map((n) => `baseline_${n}_m3`),
          ...names.map((n) => `above_${n}_m3`),
          'above_low_m3',
          'above_central_m3',
          'above_high_m3',
        ],
        incCalendar.map((m) => {
          const mo = inc.get(waterfloodMonthOf(m));
          if (!mo) {
            return [
              waterfloodMonthOf(m),
              'outside_coverage',
              ...Array<string>(1 + names.length * 2 + 3).fill(''),
            ];
          }
          return [
            mo.month,
            mo.notSummed ?? '',
            thousandthsText(mo.actualThousandths),
            ...mo.baseline.map((b) => num(b)),
            ...(mo.incremental ?? names.map(() => null)).map((v) => num(v)),
            num(mo.low),
            num(mo.central),
            num(mo.high),
          ];
        }),
      ),
    );

    const covered = series.group.filter(
      (gm) => gm.totals.oil.expectedWells + gm.totals.injectedWater.expectedWells > 0,
    );
    files.set(
      `${g.label}_summary.json`,
      JSON.stringify(
        {
          group: g.label,
          membership: g.membership,
          injectionGroup: g.injection,
          note: g.injection
            ? null
            : 'No water injected in this group: a comparison over the months of the injection group, from its first injection.',
          labels: {
            incremental: INCREMENTAL_LABEL,
            correlation: CORRELATION_LABEL,
            surfaceRatio: SURFACE_RATIO_LABEL,
          },
          units: WATERFLOOD_UNITS,
          coverage: {
            seriesFirst: series.group[0]?.month ?? null,
            seriesLast: series.group.at(-1)?.month ?? null,
            monthsWithWellsExpected: covered.length,
            incrementalFirst: baseline.months[0]?.month ?? null,
            incrementalLast: baseline.months.at(-1)?.month ?? null,
          },
          wells: g.wells,
          baselineGroup: baseline.group,
          outsideBaseline: baseline.outside.map((o) => ({
            well: o.well,
            reason: o.reason,
            oilFromFirstInjectionM3: thousandthsText(o.oilFromFirstInjection.thousandths),
            oilFromFirstInjectionComplete: o.oilFromFirstInjection.complete,
            incompleteMonths: o.oilFromFirstInjection.incompleteMonths,
          })),
          estimates: names,
          cumulativeAboveBaselineM3: Object.fromEntries(
            names.map((n, i) => [n, num(baseline.cumulativeIncremental[i])]),
          ),
          summedMonths: baseline.summedMonths,
          notSummed: baseline.notSummed,
          lag: baseline.lag,
          correlation: {
            label: baseline.correlation.label,
            lags: baseline.correlation.lags.map((l) => ({
              lag: l.lag,
              r: num(l.r),
              pairs: l.pairs,
            })),
          },
          perInjected: {
            perEstimate:
              baseline.perInjected.perEstimate === null
                ? null
                : Object.fromEntries(
                    names.map((n, i) => [n, num(baseline.perInjected.perEstimate?.[i] ?? null)]),
                  ),
            injectedM3: thousandthsText(baseline.perInjected.injectedThousandths),
            incompleteInjectionMonths: baseline.perInjected.incompleteInjectionMonths,
          },
        },
        null,
        2,
      ) + '\n',
    );
  }

  files.set('comparability.csv', comparability(p, results, fi));
  files.set('report.md', report(p, results));
  return files;
}

function comparability(p: WaterfloodRunPrepared, results: WaterfloodRunResult[], fi: number) {
  const out: string[][] = [];
  for (const { group: g, series } of results) {
    for (const well of g.wells) {
      const plan = p.plans.get(well);
      if (!plan || ![...plan.expected.values()].includes('producer')) continue;
      const info = p.wells.get(well)?.described;
      const months = series.wells.filter((w) => w.well === well && w.role === 'producer');
      const before = months.filter((w) => (waterfloodMonthIndex(w.month) ?? 0) < fi);
      const lastBefore = before.at(-1);
      const last12 = before.filter((w) => (waterfloodMonthIndex(w.month) ?? 0) >= fi - 12);
      let oil = 0;
      let days = 0;
      let known = 0;
      for (const w of last12) {
        const t = w.volumes.oil?.thousandths;
        if (t === null || t === undefined) continue;
        const m = waterfloodMonthIndex(w.month) ?? 0;
        known++;
        oil += t;
        days += new Date(Date.UTC(Math.floor(m / 12), (m % 12) + 1, 0)).getUTCDate();
      }
      const hoursKnown = plan.rows.filter(
        (r) => r.month >= fi - 12 && r.month < fi && r.hours !== null,
      ).length;
      out.push([
        g.label,
        textCell(well),
        textCell(info?.Well_Name ?? ''),
        textCell(info?.Final_Drill_Date ?? ''),
        textCell(info?.Final_Total_Depth ?? ''),
        textCell(info?.Max_True_Vertical_Depth ?? ''),
        textCell(info?.Licence_Status ?? ''),
        textCell(info?.dist_m ?? ''),
        waterfloodMonthOf(plan.rows[0]?.month ?? 0),
        String(before.filter((w) => (w.volumes.oil?.thousandths ?? 0) > 0).length),
        lastBefore ? thousandthsText(lastBefore.cumulative.oil.thousandths) : '',
        lastBefore ? yes(lastBefore.cumulative.oil.complete) : '',
        String(known),
        days > 0 ? num(oil / 1000 / days) : '',
        String(hoursKnown),
      ]);
    }
  }
  return csvText(
    [
      'group',
      'well',
      'Well_Name',
      'Final_Drill_Date',
      'Final_Total_Depth',
      'Max_True_Vertical_Depth',
      'Licence_Status',
      'dist_m',
      'first_row_month',
      'months_oil_above_zero_before_first_injection_in_analysis',
      'cumulative_oil_to_first_injection_m3_in_analysis',
      'cumulative_oil_complete',
      'months_oil_known_in_12_before',
      'average_oil_m3_per_day_over_known_months_in_12_before',
      'months_hours_known_in_12_before',
    ],
    out,
  );
}

function report(p: WaterfloodRunPrepared, results: WaterfloodRunResult[]): string {
  const L: string[] = [];
  const f = p.facts;
  L.push('# Waterflood analysis: the run’s report (F-523-2)', '');
  L.push(
    'Observed results, not shown to be caused by injection. Every rule below was applied by the runner; counts are of the months file.',
    '',
  );
  L.push('## Facts used', '');
  L.push(`- First injection (supplied, not inferred): ${f.firstInjection}`);
  L.push(
    `- Analysis: ${waterfloodMonthOf(p.calendar.first)} to ${waterfloodMonthOf(p.calendar.last)} (the table’s last month); ${String(p.counts.beforeStart)} rows before the start left out`,
  );
  L.push(
    `- Provisional months (flagged, left out of oil above a baseline): ${f.provisional.join(', ') || 'none'}`,
  );
  for (const e of f.excluded)
    L.push(`- Excluded from fits and sums: ${e.first} to ${e.last}, ${e.reason}`);
  L.push(
    `- Groups, analysed apart: ${Object.entries(f.groups)
      .map(([l, m]) => `${l} = ${m}`)
      .join('; ')}; injection group ${f.injectionGroup}`,
  );
  L.push('');
  L.push('## Rules and counts', '');
  L.push(`- Rows read: ${String(p.counts.rows)}`);
  for (const [s, n] of Object.entries(p.counts.byState)) L.push(`  - ${s}: ${String(n)}`);
  L.push(
    `- \`zero_in_export_status_unknown\`: oil, gas and water read as unknown, never as production of 0 (${String(p.counts.zeroStatusWithZero)} of them show 0 oil).`,
  );
  L.push(
    `- Blanks are unknown. Producing rows with a blank: oil ${String(p.counts.blank.oil)}, gas ${String(p.counts.blank.gas)}, water ${String(p.counts.blank.water)}; injecting rows with blank injection ${String(p.counts.blank.injected)}. Shut-in rows' blank volumes are unknown too.`,
  );
  L.push(
    `- Water: water including load water recovered, every month. ${String(p.counts.waterParts)} rows give its parts; on each the total was checked to be the formation water plus the load water recovered.`,
  );
  L.push(
    '- Volumes: exact thousandths from the text; any value with more than 3 decimals refuses the run. Barrel columns and producing days unused; rates per calendar day.',
  );
  L.push(
    `- env_prod_id, counted only: ${Object.entries(p.counts.envProdId)
      .sort()
      .map(([k, n]) => `${k}: ${String(n)}`)
      .join(', ')}`,
  );
  L.push(
    `- Ratios, rates and fits written with ${String(DISPLAY_DECIMALS)} decimals; volumes exact to the thousandth. An empty cell is unknown, with its reason beside it where one applies.`,
  );
  L.push(`- ${SURFACE_RATIO_LABEL}.`);
  L.push('');
  L.push('## Wells', '');
  if (p.listedWithoutRows.length > 0)
    L.push(`- In the wells file with no row: ${p.listedWithoutRows.join(', ')}`);
  for (const o of p.leftOut) L.push(`- Left out: ${o.well}, ${o.why}`);
  L.push(
    '',
    '| Well | First row | Last row | Breaks (not expected) | Months expected with no row (unknown) | Events |',
    '|---|---|---|---|---|---|',
  );
  for (const plan of p.plans.values()) {
    L.push(
      `| ${plan.well} | ${waterfloodMonthOf(plan.rows[0]?.month ?? 0)} | ${waterfloodMonthOf(plan.rows.at(-1)?.month ?? 0)} | ${
        plan.breaks
          .map((b) => `${waterfloodMonthOf(b.first)}–${waterfloodMonthOf(b.last)} (${b.reason})`)
          .join('; ') || '—'
      } | ${plan.gaps.map((g) => (g.first === g.last ? waterfloodMonthOf(g.first) : `${waterfloodMonthOf(g.first)}–${waterfloodMonthOf(g.last)}`)).join(', ') || '—'} | ${plan.events
        .map((e) => `${e.kind} ${waterfloodMonthOf(e.month)}`)
        .join(', ')} |`,
    );
  }
  L.push('');
  const lookback = (waterfloodMonthIndex(f.firstInjection) ?? 0) - INTERVENTION_LOOKBACK;
  const returns = [...p.plans.values()].flatMap((plan) =>
    plan.returns
      .filter((m) => m >= lookback)
      .map((m) => {
        const listed = f.interventions.some(
          (v) =>
            v.well === plan.well && v.kind === 'reactivated' && waterfloodMonthIndex(v.month) === m,
        );
        return `- ${plan.well}, ${waterfloodMonthOf(m)}: ${listed ? 'listed as a reactivation' : 'not listed: kept as it is'}`;
      }),
  );
  L.push('## Producing again after shut-in or status-unknown months, from the lookback', '');
  L.push(...(returns.length > 0 ? returns : ['- none']), '');
  for (const { group: g, baseline } of results) {
    L.push(`## Group ${g.label}`, '');
    if (!g.injection)
      L.push('No water injected in this group: a comparison over the same months.', '');
    L.push(
      `- Wells: ${String(g.wells.length)}; baseline group: ${baseline.group.join(', ') || 'none'}`,
    );
    for (const o of baseline.outside)
      L.push(`- Outside the baseline: ${o.well}, ${o.reason.replaceAll('_', ' ')}`);
    L.push(
      `- Months summed: ${String(baseline.summedMonths)}; not summed: ${Object.entries(
        baseline.notSummed,
      )
        .map(([k, n]) => `${k} ${String(n)}`)
        .join(', ')}`,
    );
    L.push(
      `- Lag: ${baseline.lag ? `${baseline.lag.month}, ${String(baseline.lag.monthsFromFirstInjection)} months after the first injection` : 'none found'}`,
    );
    L.push(
      `- Oil per m3 injected: ${baseline.perInjected.perEstimate === null ? `unavailable (${String(baseline.perInjected.incompleteInjectionMonths.length)} summed months with an injector unknown)` : 'see the summary'}`,
    );
    L.push('');
  }
  L.push(`${INCREMENTAL_LABEL}. ${CORRELATION_LABEL}.`, '');
  return L.join('\n');
}
