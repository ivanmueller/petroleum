// Petrinex's injection lines, read and not interpreted (F-518; the owner, 2026-12-09): the
// records of the public Conventional Volumetric Data file whose activity is INJ and whose
// From/To type is WI (a well), each kept with every column as the file gives it. Nothing is
// merged, dropped, added together or written anywhere: the reader only reads.
//
// Source: Petrinex, "Learning Aid: AB Public Data – Conventional Volumetrics Data Download",
// dated October 2026: the data fields (Volume decimal (13,3), m3 for liquids and e3m3 for gas;
// Energy decimal (13,3), GJ; Hours integer (3), "***" for a confidential well; From/To ID "***"
// where the publisher sums confidential volumes) and the Volumetric Product Codes table.
//
// The production reader (`petrinex.ts`) is not changed; its record reader and helpers are used.

import {
  PETRINEX_WITHHELD,
  PetrinexRecordError,
  petrinexRecords,
  petrinexWellUwi,
} from './petrinex';

/** A product's unit, as the Learning Aid gives it (its "103m3" is 10³m³, written e3m3 here). */
export type PetrinexUnit = 'm3' | 'e3m3' | 'tonnes';

/**
 * The Learning Aid's Volumetric Product Codes (October 2026), each with its unit of measurement.
 * STEAM is listed with no unit: null. A code not listed here has no unit either; neither is
 * guessed.
 */
export const PETRINEX_PRODUCT_UNITS: Readonly<Record<string, PetrinexUnit | null>> = {
  ACGAS: 'e3m3',
  AIR: 'e3m3',
  BRKWTR: 'm3',
  'C1-MX': 'm3',
  'C2-MX': 'm3',
  'C2-SP': 'm3',
  'C3-MX': 'm3',
  'C3-SP': 'm3',
  'C4-MX': 'm3',
  'C4-SP': 'm3',
  'C5-MX': 'm3',
  'C5-SP': 'm3',
  'C6-MX': 'm3',
  'C6-SP': 'm3',
  CO2: 'e3m3',
  'CO2-MX': 'm3',
  COND: 'm3',
  DIESEL: 'm3',
  ENTGAS: 'e3m3',
  FSHWTR: 'm3',
  GAS: 'e3m3',
  HELIUM: 'm3',
  'IC4-MX': 'm3',
  'IC4-SP': 'm3',
  'IC5-MX': 'm3',
  'IC5-SP': 'm3',
  LITEMX: 'm3',
  N2: 'e3m3',
  'NC4-MX': 'm3',
  'NC4-SP': 'm3',
  'NC5-MX': 'm3',
  'NC5-SP': 'm3',
  O2: 'e3m3',
  OIL: 'm3',
  SAND: 'm3',
  SBASE: 'tonnes',
  SBLOC: 'tonnes',
  SFORM: 'tonnes',
  SLATE: 'tonnes',
  SMOLT: 'tonnes',
  SOLV: 'e3m3',
  SPRILL: 'tonnes',
  STEAM: null,
  SUL: 'tonnes',
  SYNCRD: 'm3',
  WASTE: 'm3',
  WATER: 'm3',
};

/** Why a quantity is not known: left blank, withheld by Petrinex (`***`), or not a number. */
export type PetrinexMissing = 'blank' | 'withheld' | 'not_a_number';

/** A volume or energy: exact thousandths, or null with why. Never zero for a value not given. */
export type PetrinexQuantity =
  { thousandths: number; why: null } | { thousandths: null; why: PetrinexMissing };

/** One injection line of a well, as the file gives it. */
export interface PetrinexInjectionLine {
  /** The line of the file where the record starts. */
  line: number;
  /** Its place among the file's records, from 1 (the header not counted). */
  index: number;
  /** Every column, by the header's name, as the file gives it (not trimmed). */
  fields: Record<string, string>;
  month: string;
  /** FromToIDIdentifier as given. */
  identifier: string;
  /** The well's UWI when the identifier is in Petrinex's form exactly; else null. */
  uwi: string | null;
  /** ProductID as given. */
  product: string;
  unit: PetrinexUnit | null;
  /** Why there is no unit: the Learning Aid gives none (STEAM), or does not list the code. */
  unitWhy: 'none_given' | 'not_listed' | null;
  volume: PetrinexQuantity;
  energy: PetrinexQuantity;
  /** Hours, a whole number from 0 to 744, or null with why. */
  hours: number | null;
  hoursWhy: PetrinexMissing | null;
}

/** Kept lines that share a well, month, product and reporting facility: listed, never merged. */
export interface PetrinexInjectionShared {
  uwi: string;
  month: string;
  product: string;
  facility: string;
  /** The lines' `index`, in the file's order. */
  indexes: number[];
}

export interface PetrinexInjectionCounts {
  records: number;
  /** Injection lines of a well, kept. */
  kept: number;
  /** Injection lines of another From/To type (a facility), passed over. */
  otherTypes: number;
  /** Kept lines by unit, and without one by why. */
  units: Record<PetrinexUnit | 'none_given' | 'not_listed', number>;
  volumeMissing: Record<PetrinexMissing, number>;
  energyMissing: Record<PetrinexMissing, number>;
  hoursMissing: Record<PetrinexMissing, number>;
  /** Kept lines without a UWI (withheld, blank or another form). */
  withoutUwi: number;
}

export interface PetrinexInjectionMonth {
  lines: PetrinexInjectionLine[];
  shared: PetrinexInjectionShared[];
  counts: PetrinexInjectionCounts;
}

/** The columns the reader needs, by their names in the file's first line. */
const NEEDED = [
  'ProductionMonth',
  'ActivityID',
  'ProductID',
  'ReportingFacilityID',
  'FromToIDType',
  'FromToIDIdentifier',
  'Volume',
  'Energy',
  'Hours',
] as const;
type Needed = (typeof NEEDED)[number];

/**
 * The columns that name a party or a quantity moved, as the production reader's: a record without
 * its activity is passed over only when every one of them the file has is blank (a facility's
 * proration factor); otherwise it could be an injection line unlabelled, and refuses the file.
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

/** At most 13 digits with 3 decimals (decimal (13,3)), a sign kept as given. */
const QUANTITY = /^(-?)(\d{1,10})(?:\.(\d{1,3}))?$/;

/** A volume's or energy's text as exact thousandths, or null with why. */
export function petrinexQuantity(text: string): PetrinexQuantity {
  if (text === '') return { thousandths: null, why: 'blank' };
  if (text === PETRINEX_WITHHELD) return { thousandths: null, why: 'withheld' };
  const m = QUANTITY.exec(text);
  if (!m) return { thousandths: null, why: 'not_a_number' };
  const value = Number(m[2]) * 1000 + Number((m[3] ?? '').padEnd(3, '0'));
  return { thousandths: m[1] === '-' && value !== 0 ? -value : value, why: null };
}

function hoursOf(text: string): { hours: number | null; hoursWhy: PetrinexMissing | null } {
  if (text === '') return { hours: null, hoursWhy: 'blank' };
  if (text === PETRINEX_WITHHELD) return { hours: null, hoursWhy: 'withheld' };
  if (!/^\d{1,3}$/.test(text) || Number(text) > 744)
    return { hours: null, hoursWhy: 'not_a_number' };
  return { hours: Number(text), hoursWhy: null };
}

const zero = (): Record<PetrinexMissing, number> => ({ blank: 0, withheld: 0, not_a_number: 0 });

/**
 * The injection lines of the wells in one month's file (F-518). Refuses the file, by line and in
 * fixed words, never a value: a column it needs missing; a column named twice; a record without its
 * header's fields; a record without its activity that names a party or moves anything; an
 * injection line without its From/To type; a record of another month than `month`; a file with no record. Throws the record
 * reader's own refusals too (`PetrinexRecordError`).
 */
export function petrinexInjectionMonth(
  lines: Iterable<string>,
  month: string,
): PetrinexInjectionMonth {
  let header: string[] | null = null;
  let at: Record<Needed, number> | null = null;
  let movement: number[] = [];
  let index = 0;
  const kept: PetrinexInjectionLine[] = [];
  const counts: PetrinexInjectionCounts = {
    records: 0,
    kept: 0,
    otherTypes: 0,
    units: { m3: 0, e3m3: 0, tonnes: 0, none_given: 0, not_listed: 0 },
    volumeMissing: zero(),
    energyMissing: zero(),
    hoursMissing: zero(),
    withoutUwi: 0,
  };
  for (const record of petrinexRecords(lines)) {
    if (header === null) {
      const names = record.fields;
      // A column named twice would give the kept fields one value and the reading another
      // (F-518-R1-02).
      if (new Set(names).size !== names.length) {
        throw new PetrinexRecordError(record.line, 'a header with a column named twice.');
      }
      const found = Object.fromEntries(NEEDED.map((c) => [c, names.indexOf(c)])) as Record<
        Needed,
        number
      >;
      const missing = NEEDED.filter((c) => found[c] < 0);
      if (missing.length > 0) throw new Error(`The file has no column ${missing.join(', ')}.`);
      header = names;
      at = found;
      movement = MOVEMENT.map((c) => names.indexOf(c)).filter((i) => i >= 0);
      continue;
    }
    index += 1;
    counts.records += 1;
    const fields = record.fields;
    if (fields.length !== header.length) {
      throw new PetrinexRecordError(record.line, "a record without its header's fields.");
    }
    const raw = (c: Needed) => fields[at?.[c] ?? -1] ?? '';
    const code = (c: Needed) => raw(c).trim();
    // Every record is of the month asked for: a file of another month, even one with no well
    // injection in it, is never read as that month's (F-518-D1-02).
    if (code('ProductionMonth') !== month) {
      throw new PetrinexRecordError(
        record.line,
        `a record that is not of ${month}: the file is not the one asked for.`,
      );
    }
    const activity = code('ActivityID');
    if (activity === '') {
      if (movement.every((i) => (fields[i] ?? '').trim() === '')) continue;
      throw new PetrinexRecordError(record.line, 'a record without its activity.');
    }
    if (activity !== 'INJ') continue;
    const type = code('FromToIDType');
    if (type === '')
      throw new PetrinexRecordError(record.line, 'an injection line without its type.');
    if (type !== 'WI') {
      counts.otherTypes += 1;
      continue;
    }
    const identifier = raw('FromToIDIdentifier');
    // Only an identifier exactly in Petrinex's form names a well: a padded one is not read
    // trimmed (F-518-D1-04), and `***`, a blank or another form keep only the identifier.
    const uwi = identifier === identifier.trim() ? petrinexWellUwi(identifier) : null;
    const product = raw('ProductID');
    const listed = Object.hasOwn(PETRINEX_PRODUCT_UNITS, product);
    const unit = listed ? (PETRINEX_PRODUCT_UNITS[product] ?? null) : null;
    const unitWhy = unit !== null ? null : listed ? 'none_given' : 'not_listed';
    const volume = petrinexQuantity(raw('Volume'));
    const energy = petrinexQuantity(raw('Energy'));
    const { hours, hoursWhy } = hoursOf(raw('Hours'));
    kept.push({
      line: record.line,
      index,
      fields: Object.fromEntries(header.map((name, i) => [name, fields[i] ?? ''])),
      month,
      identifier,
      uwi,
      product,
      unit,
      unitWhy,
      volume,
      energy,
      hours,
      hoursWhy,
    });
    counts.kept += 1;
    counts.units[unit ?? unitWhy ?? 'not_listed'] += 1;
    if (volume.why) counts.volumeMissing[volume.why] += 1;
    if (energy.why) counts.energyMissing[energy.why] += 1;
    if (hoursWhy) counts.hoursMissing[hoursWhy] += 1;
    if (uwi === null) counts.withoutUwi += 1;
  }
  if (header === null) throw new Error('The file is empty.');
  // A month's file always has records; one with its header alone is not the whole file
  // (F-518-D1-02).
  if (counts.records === 0) throw new Error('The file has its header and no lines.');
  return { lines: kept, shared: sharedOf(kept), counts };
}

/**
 * The kept lines that share a well, month, product and reporting facility, two or more. A line
 * without a UWI (withheld, blank or another form) or without its reporting facility is in no
 * group: a repeated `***` says nothing of the well (F-518-D1-01, D1-03).
 */
function sharedOf(lines: readonly PetrinexInjectionLine[]): PetrinexInjectionShared[] {
  const groups = new Map<string, PetrinexInjectionShared>();
  for (const l of lines) {
    const facility = l.fields.ReportingFacilityID ?? '';
    if (l.uwi === null || facility.trim() === '') continue;
    const key = JSON.stringify([l.uwi, l.month, l.product, facility]);
    const group = groups.get(key) ?? {
      uwi: l.uwi,
      month: l.month,
      product: l.product,
      facility,
      indexes: [],
    };
    group.indexes.push(l.index);
    groups.set(key, group);
  }
  return [...groups.values()].filter((g) => g.indexes.length > 1);
}
