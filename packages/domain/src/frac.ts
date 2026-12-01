/**
 * The AER's Hydraulic Fracturing Summary Chemical and Water Use Data (F-288): one pipe-delimited
 * file of every frac reported in Alberta under Directive 059 since 31 December 2012, a line per
 * ingredient of each component, read 2026-11-23 from
 * https://www.aer.ca/data-and-performance-reports/activity-and-data/lists-and-activities/hydraulic-fracture-fluid-data
 * (SummaryChemical-WaterUse.csv). Kept one line per well event: its fracs' dates, stages, water
 * and the proppant placed, as the C* of the Modernized Royalty Framework needs it
 * (packages/domain/src/royalties.ts). Used on the owner's decision for the AER's data
 * (docs/DECISIONS.md, 2026-11-19): members only, non-commercial, the AER named.
 *
 * Amounts are summed in thousandths as whole numbers (the file writes three decimals), so no
 * float ever adds them; they leave as decimal strings.
 */

const UWI = /^[0-9A-Z]{2}\/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]\/[0-9A-Z]$/;
// The whole field: a day, alone or with a time of day as the AER writes it (2030-02-01 10:00:00.000).
// Nothing else may follow: the submission's is the report's key (F-333-4-R1-01).
const DAY = /^(\d{4}-\d{2}-\d{2})(?:[ T]([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?)?$/;

/**
 * The closing lines of the tool that exports the AER's file (F-333-5; seen in the file of
 * 2026-11-16): after the data, blank lines around "(602436 rows affected)" and "Completion time:
 * 2026-11-16T13:39:11.4122615-06:00". Exactly these, in this order, at the end.
 */
const ROWS_AFFECTED = /^\(([0-9]{1,9}) rows? affected\)$/;
const COMPLETION_TIME =
  /^Completion time: \d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,7})?[+-](?:[01]\d|2[0-3]):[0-5]\d$/;

/** Unreadable lines listed by line number in the error; every one is reported as found. */
export const LISTED_PROBLEMS = 20;
// An amount written cleanly (F-360-D1-01; the owner, 2026-12-01): commas only between groups of
// three digits, at most nine digits before the point, at most six after it, and nothing past the
// third decimal but zeros (the amounts are kept in thousandths). Anything else is unreadable.
const AMOUNT =
  /^(\d{1,3}(?:,\d{3}){0,2}|\d{1,9})(?:\.(\d{3})(0{0,3}))?$|^(\d{1,3}(?:,\d{3}){0,2}|\d{1,9})\.(\d{1,2})$/;

/**
 * True when YYYY-MM-DD is a real day of the calendar (F-333): 2024-02-29 is, 2025-02-29,
 * 2025-04-31 and 2025-13-01 are not, nor is year 0000, which PostgreSQL has not. Four-digit years
 * are kept as written (Date.UTC would read 0096 as 1996).
 */
export function isRealDay(day: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return false;
  const [year, month, date] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < 1 || month < 1 || month > 12 || date < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  return date <= days;
}

/** The columns read, by their names in the file's header line. */
const COLUMNS = [
  'Well_Licence_Number',
  'Last_Submission_Date',
  'UWI',
  'Number_Of_Stages',
  'Max_True_Vertical_Depth',
  'Total_Water_Volume',
  'Start_Date',
  'End_Date',
  'Component_Type',
  'Component_Trade_Name',
  'Component_Quantity_UOM',
  'Total_Component_Volume_or_Weight',
  'Component_Supplier_Name',
  'Ingredient_Name',
] as const;
type Column = (typeof COLUMNS)[number];

/** A frac done within this many days of a well's first frac is part of its first completion. */
export const FIRST_COMPLETION_DAYS = 365;

/**
 * More proppant than this a stage reads as a reporting error (a unit slip): across every well of
 * the file of 2026-11-16 the median is 30 t a stage and 99% are under about 1,000 t, then values
 * run to 163,146 t a stage. Such a well's proppant is kept as reported but marked, and not used.
 */
export const SUSPECT_TONNES_PER_STAGE = 1000;

// Words in a proppant's trade name or ingredients that suggest a resin coating or a ceramic. A
// hint only: the royalty counts coated sand at 1.5 and engineered proppant at 2.5 only when the
// province accepts them as such, which the file does not say.
const UPGRADE_HINT =
  /\b(rcs|crc|prc|resin\w*|coated|ceramic\w*|carbo\w*|bauxite|mullite|corundum|aluminum oxide|alumina|phenol\w*|formaldehyde|furfuryl|polyurethane|hexamethylenetetramine)\b/i;

/** One well event's fracs, as kept. */
export interface FracWell {
  uwi: string;
  licenceNumber: string;
  /** YYYY-MM-DD: the first frac's start and the last frac's end. */
  firstFracDate: string;
  lastFracDate: string;
  /** Reports (frac jobs) filed. */
  fracs: number;
  /** Stages of the first completion. */
  stages: number | null;
  /**
   * Water of every frac, m3; null when a report gave no volume (F-333): a missing volume is never
   * counted as 0, and no partial sum stands for the whole.
   */
  waterM3: string | null;
  /** Reports (of `fracs`) that gave no readable water volume; waterM3 is null when it is not 0. */
  waterUnknownReports: number;
  /**
   * Proppant of the first completion (within FIRST_COMPLETION_DAYS), tonnes; null when a component
   * of it was left out (F-360): another unit, or an amount that cannot be read.
   */
  proppantT: string | null;
  /** Of it, tonnes whose name or ingredients suggest coated or ceramic proppant; null with it. */
  upgradeHintT: string | null;
  /** Proppant of later fracs (re-fracs), tonnes; null when a component of them was left out. */
  refracProppantT: string | null;
  /** First-completion proppant components left out; proppantT is null when it is not 0. */
  proppantUnknownComponents: number;
  /** Later proppant components left out; refracProppantT is null when it is not 0. */
  refracUnknownComponents: number;
  /** The deepest true vertical depth reported, m. */
  maxTvdM: string | null;
  /** True when the first completion's proppant passes SUSPECT_TONNES_PER_STAGE a stage. */
  suspect: boolean;
}

export interface FracRead {
  wells: FracWell[];
  /** Data rows read after the header: as many as the file's own count says (F-333-5). */
  rows: number;
  /** Proppant lines in a unit other than metric tonnes, left out (their well's proppant unknown). */
  otherUnits: number;
}

/**
 * "1,376.520" or "1376.520" → 1376520 thousandths, exactly; null for NULL, empty, or an amount not
 * written cleanly ("2,50", "0.0009", "1e3"), which is unknown, never guessed (F-360-D1-01).
 */
export function thousandths(text: string): number | null {
  const t = text.trim();
  if (!AMOUNT.test(t)) return null;
  const [whole = '0', fraction = ''] = t.replaceAll(',', '').split('.');
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0').slice(0, 3));
}

/** 1376520 thousandths → "1376.52". */
export function fromThousandths(n: number): string {
  const whole = Math.trunc(n / 1000);
  const rest = n % 1000;
  return rest === 0
    ? String(whole)
    : `${String(whole)}.${String(rest).padStart(3, '0').replace(/0+$/, '')}`;
}

interface Submission {
  /** From its additive and proppant lines: carrier fluid lines may span earlier fracs too. */
  start: string | null;
  end: string | null;
  /** From its carrier fluid lines, for a report with no others (water alone). */
  fluidStart: string;
  fluidEnd: string;
  stages: number | null;
  /** Thousandths of m3; null while none of the report's lines gave a readable volume. */
  water: number | null;
  /**
   * A line gave a volume that cannot be read (not blank, not NULL): it might have been the highest,
   * so the report's water is unknown whatever the others say (F-360-R1-01).
   */
  waterUnreadable: boolean;
  /** Proppant by component, so a component's tonnes count once however many ingredients it lists. */
  components: Map<string, { start: string; tonnes: number; hint: boolean }>;
  /**
   * Proppant components left out (F-360): another unit, or tonnes that cannot be read; keyed like
   * a read component, with the unit and the amount as written, so one counts once however many
   * ingredient lines repeat it.
   */
  leftOut: Map<string, string>;
}

interface WellParts {
  licence: string;
  tvd: number | null;
  /** A depth was written but cannot be read: it may be the deepest, so the maximum is unknown. */
  tvdUnreadable: boolean;
  submissions: Map<string, Submission>;
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Reads the file's lines (the AER's disclaimer lines first, then a header) into one line per
 * well event. A component's tonnes are written on each of its ingredient lines: counted once.
 */
/**
 * A frac line that cannot be read refuses the whole file (F-333-4; the owner, 2026-12-01): a line
 * skipped could drop a report, and the well's water or proppant would then look complete.
 * `report` hears of each unreadable line as it is found (its number and the columns at fault,
 * never a value), so every one can be logged; the error names the first LISTED_PROBLEMS.
 */
export function fracWells(
  lines: Iterable<string>,
  report: (line: number, reasons: string[]) => void = () => undefined,
): FracRead {
  let index: Record<Column, number> | null = null;
  let width = 0;
  let unreadable = 0;
  const listed: string[] = [];
  let otherUnits = 0;
  const wells = new Map<string, WellParts>();
  let lineNumber = 0;
  // The file's own count of its data rows, from its closing lines; then only a completion time
  // and blank lines may follow (F-333-5).
  let declared: number | null = null;
  let completed = false;
  let rows = 0;
  const refuseLine = (reasons: string[]) => {
    unreadable += 1;
    report(lineNumber, reasons);
    if (listed.length < LISTED_PROBLEMS) {
      listed.push(`line ${String(lineNumber)} (${reasons.join(', ')})`);
    }
  };
  for (const raw of lines) {
    lineNumber += 1;
    // The file starts with a byte order mark (U+FEFF), dropped.
    const fields = (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).split('|');
    if (index === null) {
      if (fields[0]?.trim() === 'Well_Licence_Number') {
        const names = fields.map((f) => f.trim());
        const found = Object.fromEntries(COLUMNS.map((c) => [c, names.indexOf(c)])) as Record<
          Column,
          number
        >;
        if (COLUMNS.some((c) => found[c] < 0)) {
          throw new Error('The frac file has changed: a column read is missing.');
        }
        index = found;
        width = names.length;
      }
      continue;
    }
    if (raw.trim() === '') continue;
    if (declared === null) {
      const count = ROWS_AFFECTED.exec(raw.trim());
      if (count) {
        declared = Number(count[1]);
        continue;
      }
    } else {
      // After the count: one completion time, then nothing but blank lines.
      if (!completed && COMPLETION_TIME.test(raw.trim())) completed = true;
      else refuseLine(['after the closing lines']);
      continue;
    }
    rows += 1;
    const at = index;
    const get = (c: Column) => (fields[at[c]] ?? '').trim();
    const uwi = get('UWI');
    const start = DAY.exec(get('Start_Date'))?.[1];
    const end = DAY.exec(get('End_Date'))?.[1];
    const submitted = DAY.exec(get('Last_Submission_Date'))?.[1];
    // Each reason names a column, never its value. A line of the wrong width has only that reason:
    // its other fields cannot be located.
    const reasons: string[] = [];
    if (fields.length !== width) reasons.push('field count');
    else {
      if (!UWI.test(uwi)) reasons.push('UWI');
      for (const [column, day] of [
        ['Start_Date', start],
        ['End_Date', end],
        // The report's key: two reports with an unreadable one would merge (F-333-4-D1-01).
        ['Last_Submission_Date', submitted],
      ] as const) {
        if (day === undefined) reasons.push(column);
        else if (!isRealDay(day)) reasons.push(`${column} not a real day`);
      }
    }
    if (reasons.length > 0 || !start || !end) {
      refuseLine(reasons);
      continue;
    }
    let well = wells.get(uwi);
    if (!well) {
      well = {
        licence: get('Well_Licence_Number'),
        tvd: null,
        tvdUnreadable: false,
        submissions: new Map(),
      };
      wells.set(uwi, well);
    }
    const tvdWritten = get('Max_True_Vertical_Depth');
    const tvd = thousandths(tvdWritten);
    if (tvd !== null && (well.tvd === null || tvd > well.tvd)) well.tvd = tvd;
    // A depth written but unreadable may be the deepest: the maximum is then unknown (F-333-2-R2-01).
    if (tvd === null && tvdWritten !== '' && tvdWritten.toUpperCase() !== 'NULL') {
      well.tvdUnreadable = true;
    }
    const key = get('Last_Submission_Date');
    let sub = well.submissions.get(key);
    if (!sub) {
      sub = {
        start: null,
        end: null,
        fluidStart: start,
        fluidEnd: end,
        stages: null,
        water: null,
        waterUnreadable: false,
        components: new Map(),
        leftOut: new Map(),
      };
      well.submissions.set(key, sub);
    }
    // A report's stages and water are written on each of its lines, not always alike: the most.
    const stages = Number(get('Number_Of_Stages'));
    if (
      get('Number_Of_Stages') !== '' &&
      Number.isSafeInteger(stages) &&
      stages >= 0 &&
      (sub.stages === null || stages > sub.stages)
    ) {
      sub.stages = stages;
    }
    // A blank, "NULL" or unreadable volume is unknown, never 0 (F-333).
    const written = get('Total_Water_Volume');
    const water = thousandths(written);
    if (water !== null && (sub.water === null || water > sub.water)) sub.water = water;
    if (water === null && written !== '' && written.toUpperCase() !== 'NULL') {
      sub.waterUnreadable = true;
    }
    const type = get('Component_Type');
    if (type !== 'Carrier Fluid') {
      if (sub.start === null || start < sub.start) sub.start = start;
      if (sub.end === null || end > sub.end) sub.end = end;
    } else {
      if (start < sub.fluidStart) sub.fluidStart = start;
      if (end > sub.fluidEnd) sub.fluidEnd = end;
    }
    if (type !== 'Proppant') continue;
    const name = get('Component_Trade_Name');
    const unit = get('Component_Quantity_UOM');
    const amount = get('Total_Component_Volume_or_Weight');
    const tonnes = unit === 'Metric Tonnes' ? thousandths(amount) : null;
    if (tonnes === null) {
      // Left out, so the total it belongs to is unknown, never a partial sum (F-360).
      if (unit !== 'Metric Tonnes') otherUnits += 1;
      const key = [name, get('Component_Supplier_Name'), start, end, unit, amount].join('|');
      sub.leftOut.set(key, start);
      continue;
    }
    const component = [name, get('Component_Supplier_Name'), start, end, String(tonnes)].join('|');
    const hint = UPGRADE_HINT.test(name) || UPGRADE_HINT.test(get('Ingredient_Name'));
    const before = sub.components.get(component);
    sub.components.set(component, { start, tonnes, hint: hint || (before?.hint ?? false) });
  }
  if (index === null) throw new Error('The frac file has no header line.');
  // The file must say how many rows it has, and have them all: a file cut short refuses
  // (F-333-5-D1-01), counts only.
  if (unreadable === 0 && (declared === null || !completed)) {
    // Both closing lines, the count and the completion time: a file cut after the count refuses
    // too (F-333-5-R1-01).
    throw new Error(
      'The frac file does not end with its row count and completion time (its closing lines are missing or changed).',
    );
  }
  if (unreadable === 0 && declared !== rows) {
    throw new Error(
      `The frac file says it has ${String(declared)} rows but ${String(rows)} were read.`,
    );
  }
  if (unreadable > 0) {
    const more = unreadable - listed.length;
    throw new Error(
      `The frac file has ${String(unreadable)} line${unreadable === 1 ? '' : 's'} that cannot be read: ${listed.join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}.`,
    );
  }

  const out: FracWell[] = [];
  for (const [uwi, well] of wells) {
    const subs = [...well.submissions.values()]
      .map((s) => ({ ...s, start: s.start ?? s.fluidStart, end: s.end ?? s.fluidEnd }))
      .sort((a, b) => a.start.localeCompare(b.start));
    const first = subs[0];
    if (!first) continue;
    const cutoff = addDays(first.start, FIRST_COMPLETION_DAYS);
    let proppant = 0;
    let hinted = 0;
    let refrac = 0;
    let proppantUnknown = 0;
    let refracUnknown = 0;
    let water = 0;
    let waterUnknown = 0;
    let stages: number | null = null;
    let last = first.end;
    for (const sub of subs) {
      if (sub.water === null || sub.waterUnreadable) waterUnknown += 1;
      else water += sub.water;
      if (sub.end > last) last = sub.end;
      if (sub.start <= cutoff && sub.stages !== null) stages = (stages ?? 0) + sub.stages;
      // Each proppant by its own date: a report can hold a later frac's lines.
      for (const component of sub.components.values()) {
        if (component.start <= cutoff) {
          proppant += component.tonnes;
          if (component.hint) hinted += component.tonnes;
        } else refrac += component.tonnes;
      }
      for (const componentStart of sub.leftOut.values()) {
        if (componentStart <= cutoff) proppantUnknown += 1;
        else refracUnknown += 1;
      }
    }
    const proppantKnown = proppantUnknown === 0;
    out.push({
      uwi,
      licenceNumber: well.licence,
      firstFracDate: first.start,
      lastFracDate: last,
      fracs: subs.length,
      stages,
      waterM3: waterUnknown === 0 ? fromThousandths(water) : null,
      waterUnknownReports: waterUnknown,
      proppantT: proppantKnown ? fromThousandths(proppant) : null,
      upgradeHintT: proppantKnown ? fromThousandths(hinted) : null,
      refracProppantT: refracUnknown === 0 ? fromThousandths(refrac) : null,
      proppantUnknownComponents: proppantUnknown,
      refracUnknownComponents: refracUnknown,
      maxTvdM: well.tvd === null || well.tvdUnreadable ? null : fromThousandths(well.tvd),
      // Judged only from a known total: an unknown one gives nothing to judge.
      suspect:
        proppantKnown && proppant > SUSPECT_TONNES_PER_STAGE * 1000 * Math.max(stages ?? 1, 1),
    });
  }
  out.sort((a, b) => a.uwi.localeCompare(b.uwi));
  return { wells: out, rows, otherUnits };
}
