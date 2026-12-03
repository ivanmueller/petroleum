/**
 * Petrinex's public Conventional Volumetric Data (F-252 step 3): one CSV file a month, each
 * line a facility's activity for one product. A well's own production is the lines whose
 * "from" is the well (FromToIDType WI) with activity PROD. Units are Petrinex's (its
 * "Conventional Volumetric Data Download" description, read 2026-11-20): "m3 for liquids, e3m3
 * for gas"; hours are "Hours of production or injection". Used on the owner's decision
 * (docs/DECISIONS.md, 2026-11-20): non-commercial, members only, never exported.
 */

/** A well's production in one month. Volumes in thousandths (of m3, or of e3m3 for gas). */
export interface PetrinexWellMonth {
  oil: number | null;
  gas: number | null;
  water: number | null;
  condensate: number | null;
  hours: number | null;
}

const PRODUCTS: Record<string, 'oil' | 'gas' | 'water' | 'condensate'> = {
  OIL: 'oil',
  GAS: 'gas',
  WATER: 'water',
  COND: 'condensate',
};

/** The product a code names, among the four read; never a key the object inherits (F-341-R2-01). */
const productOf = (code: string) => (Object.hasOwn(PRODUCTS, code) ? PRODUCTS[code] : undefined);

/** The longest record taken, in characters: a quote left open would otherwise take the file. */
export const PETRINEX_MOST_RECORD = 65_536;

/** One record of the file: its text, its fields, and the line of the file where it starts. */
export interface PetrinexRecord {
  text: string;
  fields: string[];
  /** The record's first line in the file, counting every line from 1, blank ones too (F-379-5). */
  line: number;
}

/**
 * A record the reader cannot take, which refuses the file (F-379-5): named by the line where it
 * starts and a fixed reason, never by what it holds.
 */
export class PetrinexRecordError extends Error {
  readonly line: number;
  constructor(line: number, reason: string) {
    super(`Line ${String(line)}: ${reason}`);
    this.line = line;
  }
}

/**
 * The file's records, from its lines as split at each line break (F-339). A quote opens a quoted
 * field only at the start of a field; inside an unquoted field it is a character like any other
 * (F-339-R1-01). In a quoted field a doubled quote is one quote, and a line break is part of the
 * field, so the record goes on over the next line. After a closing quote only a comma or the
 * record's end may come. Blank lines between records are passed over; a byte order mark before
 * the first is dropped. Throws when a quote never closes, after a closing quote comes anything
 * else, or a record passes `PETRINEX_MOST_RECORD` characters, naming the line where the record
 * starts (F-379-5-D1-03). No message names a field.
 */
export function* petrinexRecords(lines: Iterable<string>): Generator<PetrinexRecord> {
  let first = true;
  let text = '';
  let fields: string[] = [];
  let field = '';
  // Where the reader is: at a field's start, in an unquoted one, in a quoted one, or just after
  // a quoted one's closing quote.
  let mode: 'start' | 'plain' | 'quoted' | 'closed' = 'start';
  // The line being read, and the line where the record being read starts.
  let number = 0;
  let start = 0;
  for (const raw of lines) {
    number += 1;
    let piece = raw.replace(/\r$/, '');
    if (first && piece.charCodeAt(0) === 0xfeff) piece = piece.slice(1);
    first = false;
    const open = mode === 'quoted';
    if (!open && piece === '') continue;
    if (open) {
      text += `\n${piece}`;
      field += '\n';
    } else {
      text = piece;
      fields = [];
      field = '';
      mode = 'start';
      start = number;
    }
    if (text.length > PETRINEX_MOST_RECORD) {
      throw new PetrinexRecordError(start, 'a record longer than any the reader takes.');
    }
    // Most records hold no quote: their fields are the text split at its commas.
    if (!open && !piece.includes('"')) {
      yield { text, fields: piece.split(','), line: start };
      continue;
    }
    for (let i = 0; i < piece.length; i += 1) {
      const ch = piece.charAt(i);
      if (mode === 'quoted') {
        if (ch !== '"') field += ch;
        else if (piece.charAt(i + 1) === '"') {
          field += '"';
          i += 1;
        } else mode = 'closed';
      } else if (ch === ',') {
        fields.push(field);
        field = '';
        mode = 'start';
      } else if (mode === 'closed') {
        throw new PetrinexRecordError(start, 'a record with text after a closing quote.');
      } else if (mode === 'start' && ch === '"') mode = 'quoted';
      else {
        field += ch;
        mode = 'plain';
      }
    }
    if (mode === 'quoted') continue;
    fields.push(field);
    yield { text, fields, line: start };
  }
  if (mode === 'quoted') throw new PetrinexRecordError(start, 'a quote that never closes.');
}

/** The columns read, by their names in the file's first line. */
const COLUMNS = [
  'ProductionMonth',
  'ActivityID',
  'ProductID',
  'FromToIDType',
  'FromToIDIdentifier',
  'Volume',
  'Hours',
] as const;
type Column = (typeof COLUMNS)[number];

/**
 * The columns that name a party or a quantity moved: a record without its activity is passed over
 * only when every one of them the file has is blank (F-379-5-C1-01, R4-01).
 */
const MOVEMENT = [
  'ProductID',
  'FromToID',
  'FromToIDProvinceState',
  'FromToIDType',
  'FromToIDIdentifier',
  'Volume',
  'Energy',
  'Hours',
  'CCICode',
  'Heat',
] as const;

/**
 * Petrinex's well identifier as the UWI the wells use: 100020606503W400 → 00/02-06-065-03W4/0.
 * Null when it is not an Alberta-style well identifier, or its event has no one-character form.
 */
export function petrinexWellUwi(id: string): string | null {
  const m = /^1([0-9A-Z]{2})(\d{2})(\d{2})(\d{3})(\d{2})W([4-6])0([0-9A-Z])$/.exec(id.trim());
  if (!m) return null;
  const [, le, lsd, section, township, range, meridian, event] = m;
  return `${String(le)}/${String(lsd)}-${String(section)}-${String(township)}-${String(range)}W${String(meridian)}/${String(event)}`;
}

/** "12.5" → 12500 thousandths; null when it is not a plain number of at most 3 decimals. */
export function petrinexThousandths(value: string): number | null {
  const m = /^(\d{1,10})(?:\.(\d{1,3}))?$/.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
}

/** Thousandths as a decimal text for the database: 12500 → "12.500". */
export function petrinexDecimal(thousandths: number): string {
  const whole = Math.floor(thousandths / 1000);
  return `${String(whole)}.${String(thousandths - whole * 1000).padStart(3, '0')}`;
}

/**
 * Why a production line of a well looked for could not be read (F-340), in the order a month's
 * log line names them, each with its fixed words: counts and line numbers only are printed
 * (F-379-5), never a value of the file. A line is counted once, by its first reason. A record cut
 * short is no longer among them: it refuses the file (F-379-5-D1-01).
 */
export const PETRINEX_UNREAD = [
  ['product_blank', 'product blank'],
  ['volume_withheld', 'volume withheld'],
  ['volume_blank', 'volume blank'],
  ['volume_negative', 'volume negative'],
  ['volume_decimals', 'volume with more than 3 decimals'],
  ['volume_large', 'volume too large'],
  ['volume_padded', 'volume with leading zeros'],
  ['volume_other', 'volume not a number'],
  ['hours_decimal', 'hours with decimals'],
  ['hours_padded', 'hours with leading zeros'],
  ['hours_over', 'hours over 744'],
  ['hours_negative', 'hours negative'],
  ['hours_plus', 'hours with a plus sign'],
  ['hours_point', 'hours with a point at one end'],
  ['hours_comma', 'hours with a comma'],
  ['hours_space', 'hours with a space inside'],
  ['hours_letters', 'hours with letters'],
  ['hours_other', 'hours not a number'],
] as const;
export type PetrinexUnread = (typeof PETRINEX_UNREAD)[number][0];

/**
 * What Petrinex's file holds in place of a value it does not give (F-341): seen in a well's
 * identifier, its hours and, rarely, its volume. Petrinex's own description of it was not found:
 * it is read as withheld. Withheld hours are unknown hours; a withheld volume is not read.
 */
export const PETRINEX_WITHHELD = '***';

const WITHHELD_WELL =
  "a well's production with its well withheld, so it cannot be told whose it is.";
const UNKNOWN_WELL =
  "a well's production whose well identifier is not in Petrinex's form, so it cannot be told whose it is.";

/** The kind of a Volume field `petrinexThousandths` cannot read (trimmed). */
function volumeKind(value: string): PetrinexUnread {
  if (value === PETRINEX_WITHHELD) return 'volume_withheld';
  if (value === '') return 'volume_blank';
  if (/^-\d+(?:\.\d+)?$/.test(value)) return 'volume_negative';
  const plain = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!plain) return 'volume_other';
  // More than 10 digits: past the limit once its leading zeros are dropped, or only padded
  // (F-340-R1-01).
  const digits = plain[1] ?? '';
  if (digits.replace(/^0+(?=\d)/, '').length > 10) return 'volume_large';
  if (digits.length > 10) return 'volume_padded';
  return 'volume_decimals';
}

/** The kind of an Hours field that is not an integer from 0 to 744 of at most 3 digits. */
function hoursKind(value: string): PetrinexUnread {
  if (/^\d+\.\d+$/.test(value)) return 'hours_decimal';
  if (!/^\d+$/.test(value)) {
    // Not digits: told apart by shape only, never printed (F-340-2), each pattern anchored at
    // both ends (F-340-2-D1-01), tested in this order.
    if (/^-\d+(?:\.\d+)?$/.test(value)) return 'hours_negative';
    if (/^\+\d+(?:\.\d+)?$/.test(value)) return 'hours_plus';
    if (/^\.\d+$/.test(value) || /^\d+\.$/.test(value)) return 'hours_point';
    if (/^\d+,\d+$/.test(value)) return 'hours_comma';
    if (/\s/.test(value)) return 'hours_space';
    if (/[A-Za-z]/.test(value)) return 'hours_letters';
    return 'hours_other';
  }
  // Digits only: within 744 once its leading zeros are dropped (F-340-D1-01), or over it.
  const significant = value.replace(/^0+(?=\d)/, '');
  return significant.length <= 3 && Number(significant) <= 744 && significant !== value
    ? 'hours_padded'
    : 'hours_over';
}

export interface PetrinexMonthResult {
  /** The production of the wells asked for, by UWI. */
  wells: Map<string, PetrinexWellMonth>;
  /**
   * Production lines of those wells left out as unreadable (a volume that is not a number, hours
   * that are not, or no product).
   */
  skipped: number;
  /**
   * The wells with at least one such line, or a line whose hours cannot be read (F-331): their
   * month cannot be known whole, so they are not in `wells`, and the loader loads nothing.
   */
  held: Set<string>;
  /** The `skipped` lines by why they could not be read (F-340); the counts add up to `skipped`. */
  unread: Record<PetrinexUnread, number>;
  /** Each such line, by the line of the file where its record starts, and why (F-379-5). */
  unreadLines: { line: number; kind: PetrinexUnread }[];
  /** The lines whose well identifier had its meridian letter in lower case, read as W (F-379-5). */
  lowerCaseLines: number[];
  /**
   * Production lines of the wells in `wells` whose hours Petrinex withheld (F-341): read, their
   * volumes added, and the well's hours that month unknown (null), whatever its other lines say.
   */
  withheld: number;
  /** The wells in `wells` with such a line. */
  withheldWells: Set<string>;
}

/**
 * Reads one month's file, record by record as `petrinexRecords` reads them (the first is the
 * header), and keeps the production of the wells in `uwis`. A record is one line, or several
 * when a quoted field holds a line break (F-339-D1-01, the owner's choice of 2026-11-29), so no
 * piece of a record is passed over unread; a record the reader cannot take refuses the file. A record of another month
 * than `month` ("2026-08") is an error: the file is not the one asked for. So is a file with no
 * record after its header. A record without its header's fields, or without its activity or type,
 * or a well's production whose well cannot be told, refuses the file too (F-379-5), named by the
 * line where it starts (`PetrinexRecordError`). No message names a field of the file
 * (F-331-2-D1-04).
 */
export function petrinexMonth(
  lines: Iterable<string>,
  month: string,
  uwis: ReadonlySet<string>,
): PetrinexMonthResult {
  const wells = new Map<string, PetrinexWellMonth>();
  let at: Record<Column, number> | null = null;
  let width = 0;
  // The columns of the header among `MOVEMENT`, by position.
  let movement: number[] = [];
  let skipped = 0;
  const held = new Set<string>();
  const unread = Object.fromEntries(PETRINEX_UNREAD.map(([kind]) => [kind, 0])) as Record<
    PetrinexUnread,
    number
  >;
  let records = 0;
  // Lines whose hours Petrinex withheld, by well.
  const withheldLines = new Map<string, number>();
  const unreadLines: { line: number; kind: PetrinexUnread }[] = [];
  const lowerCaseLines: number[] = [];
  const notRead = (uwi: string, line: number, kind: PetrinexUnread) => {
    unread[kind] += 1;
    unreadLines.push({ line, kind });
    skipped += 1;
    held.add(uwi);
  };
  for (const record of petrinexRecords(lines)) {
    if (at === null) {
      const names = record.fields;
      const found = Object.fromEntries(COLUMNS.map((c) => [c, names.indexOf(c)])) as Record<
        Column,
        number
      >;
      const missing = COLUMNS.filter((c) => found[c] < 0);
      if (missing.length > 0) {
        throw new Error(`The file has no column ${missing.join(', ')}.`);
      }
      at = found;
      width = names.length;
      movement = MOVEMENT.map((c) => names.indexOf(c)).filter((i) => i >= 0);
      continue;
    }
    records += 1;
    const fields = record.fields;
    const get = (c: Column) => (fields[at?.[c] ?? -1] ?? '').trim();
    // A record with more or fewer fields than the header cannot be read whole: one cut short may
    // have its last field cut, a volume after its first digit reading as a smaller one
    // (F-331-2-R1-01). It refuses the file, whoever's it is (the owner's standing rule of
    // 2026-12-01; F-379-5-D1-01), so a damaged file never replaces a month read before.
    if (fields.length !== width) {
      throw new PetrinexRecordError(record.line, "a record without its header's fields.");
    }
    // A record without its activity, or production without its type, cannot be told not to be
    // a well's production, so it could leave a well's month partial and read as whole
    // (F-379-5-D1-02). Another activity without a type (a disposition's) is not production. A
    // record without an activity that names no party and moves nothing (every one of
    // `MOVEMENT` the file has is blank) is a facility's proration factor, not production: about
    // 8,200 a month in 2024 to 2026's files (F-379-5-C1-01, R4-01).
    const activity = get('ActivityID');
    const type = get('FromToIDType');
    if (activity === '' && movement.every((i) => (fields[i] ?? '').trim() === '')) continue;
    if (activity === '' || (activity === 'PROD' && type === '')) {
      throw new PetrinexRecordError(
        record.line,
        activity === '' ? 'a record without its activity.' : 'production without its type.',
      );
    }
    if (activity !== 'PROD' || type !== 'WI') continue;
    const identifier = get('FromToIDIdentifier');
    // A well's production whose well Petrinex withheld cannot be told to be, or not to be, one
    // of the wells looked for: passing it over could leave a well's month partial and read as
    // whole (F-341-R1-01). Not seen in October 2026's file, where `***` stands as the identifier
    // of dispositions only; it refuses the file.
    const productText = get('ProductID');
    const product = productOf(productText);
    if (identifier === PETRINEX_WITHHELD && (product || productText === '')) {
      throw new PetrinexRecordError(record.line, WITHHELD_WELL);
    }
    let uwi = petrinexWellUwi(identifier);
    // Petrinex writes a well's meridian letter in lower case on one line a month in 2026's files:
    // the same well, read with its capital and its line named (the owner, 2026-12-03;
    // F-379-5-R4-02). Only that letter: anything else not in the form still refuses the file.
    if (uwi === null && /^1[0-9A-Z]{11}w[4-6]0[0-9A-Z]$/.test(identifier)) {
      uwi = petrinexWellUwi(identifier.replace('w', 'W'));
      lowerCaseLines.push(record.line);
    }
    // Nor can a well whose identifier is not in Petrinex's form (F-379-5).
    if (uwi === null) {
      if (identifier === PETRINEX_WITHHELD) continue;
      throw new PetrinexRecordError(record.line, UNKNOWN_WELL);
    }
    if (!uwis.has(uwi)) continue;
    if (get('ProductionMonth') !== month) {
      throw new PetrinexRecordError(
        record.line,
        `a record of a well looked for that is not of ${month}: the file is not the one asked for.`,
      );
    }
    // No product: the line may be any of the four, so the well's month is not known whole.
    if (productText === '') {
      notRead(uwi, record.line, 'product_blank');
      continue;
    }
    if (!product) continue;
    const volume = petrinexThousandths(get('Volume'));
    const hoursText = get('Hours');
    const hours = /^\d{1,3}$/.test(hoursText) ? Number(hoursText) : null;
    const hoursWithheld = hoursText === PETRINEX_WITHHELD;
    if (
      volume === null ||
      (hoursText !== '' && !hoursWithheld && (hours === null || hours > 744))
    ) {
      notRead(uwi, record.line, volume === null ? volumeKind(get('Volume')) : hoursKind(hoursText));
      continue;
    }
    const well = wells.get(uwi) ?? {
      oil: null,
      gas: null,
      water: null,
      condensate: null,
      hours: null,
    };
    well[product] = (well[product] ?? 0) + volume;
    // Hours come with one product or several: the well's are the most any of them reports.
    if (hours !== null) well.hours = Math.max(well.hours ?? 0, hours);
    if (hoursWithheld) withheldLines.set(uwi, (withheldLines.get(uwi) ?? 0) + 1);
    wells.set(uwi, well);
  }
  if (at === null) throw new Error('The file is empty.');
  // A month's file always has lines; one without any is not the whole file (F-331-R1-02).
  if (records === 0) throw new Error('The file has its header and no lines.');
  for (const uwi of held) wells.delete(uwi);
  // Withheld on any line: the month's hours are not known, even where another line gives some.
  // A held well is not loaded, so its lines are not counted here.
  let withheld = 0;
  const withheldWells = new Set<string>();
  for (const [uwi, count] of withheldLines) {
    const well = wells.get(uwi);
    if (!well) continue;
    well.hours = null;
    withheld += count;
    withheldWells.add(uwi);
  }
  return { wells, skipped, held, unread, unreadLines, lowerCaseLines, withheld, withheldWells };
}

/** The months from `first` to `last`, both "YYYY-MM", in order. */
export function petrinexMonths(first: string, last: string): string[] {
  const parse = (m: string) => {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(m);
    if (!match) throw new Error(`Not a month: ${m}`);
    return Number(match[1]) * 12 + Number(match[2]) - 1;
  };
  const out: string[] = [];
  for (let n = parse(first); n <= parse(last); n += 1) {
    out.push(`${String(Math.floor(n / 12))}-${String((n % 12) + 1).padStart(2, '0')}`);
  }
  return out;
}

/**
 * The first month Petrinex gives free: January of the fourth year before the current production
 * year ("current production year plus the past four production years", its public data page).
 */
export function petrinexFirstFreeMonth(today: Date): string {
  return `${String(today.getUTCFullYear() - 4)}-01`;
}
