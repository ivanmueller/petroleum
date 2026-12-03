import { parseAtsLsd } from './aerLists';

/**
 * The AER's list of every well licence in Alberta (WellLicenceAllAB.csv, refreshed daily; F-282):
 * one line a licence, with its licensee, the surface location's latitude and longitude and its
 * status. The Worker reads it only for the licences rigs are on, to place each rig where its well
 * starts. The AER's data is not under an open licence (docs/DECISIONS.md, 2026-11-19).
 */

export const AER_LICENCE_LIST_URL =
  'https://www2.aer.ca/t/Production/views/COM-WellLicenceAllList/WellLicenceAllAB.csv';

/** The header as read on 2026-11-23; a list with another header is not read. */
export const AER_LICENCE_LIST_HEADER = [
  '01.Licence Number',
  '02.Company Name',
  '03.Latitude',
  '04.Longitude',
  '05.Surface Location',
  '06.Energy Development Category Type',
  '07.Rating Level',
  '08.Licence Status',
  '09.Licence Status Date',
  '10.Non-Routine Licence (Y or N)',
  '11.Non-Routine Status',
] as const;

export interface AerLicenceLocation {
  /** Seven digits, as ST1 and ST49 write it. */
  licenceNumber: string;
  /** As the list writes it; null when longer than the column keeps (F-379-6), never cut. */
  licensee: string | null;
  latitude: number;
  longitude: number;
  surfaceLocation: string;
  /** As the list writes it; null when longer than the column keeps (F-379-6), never cut. */
  status: string | null;
}

/**
 * The fields of one CSV line, quotes only where the CSV standard puts them; null for a line that
 * is not CSV: a quote left open, a quote inside a field not quoted, or anything but a comma or the
 * line's end after a closing quote (as F-379-4-D1-01 found for the licence lists).
 */
export function csvFields(line: string): string[] | null {
  // Most lines hold no quote: their fields are the line split at its commas.
  if (!line.includes('"')) return line.split(',');
  const fields: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charAt(i);
    if (quoted) {
      if (ch === '"') {
        if (line.charAt(i + 1) === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += ch;
    } else if (ch === ',') {
      fields.push(field);
      field = '';
      closed = false;
    } else if (closed) return null;
    else if (ch === '"') {
      if (field !== '') return null;
      quoted = true;
    } else field += ch;
  }
  if (quoted) return null;
  fields.push(field);
  return fields;
}

/** Whether a line is the list's header as read on 2026-11-23. */
export function isAerLicenceListHeader(line: string): boolean {
  // A byte order mark (U+FEFF) may lead the file.
  const text = line.charCodeAt(0) === 0xfeff ? line.slice(1) : line;
  const fields = csvFields(text.trimEnd());
  return (
    fields !== null &&
    fields.length === AER_LICENCE_LIST_HEADER.length &&
    fields.every((f, i) => f.trim() === AER_LICENCE_LIST_HEADER[i])
  );
}

const ALBERTA = { west: -120.1, east: -109.9, south: 48.9, north: 60.1 };

/** Every form of a well licence number in the list: W 0319903, W 0319903A, WB0002835, eight digits. */
const ANY_LICENCE = /^W[ A-Z]?\d{7,8}[A-Z]?$/;
/** The form ST1 and ST49 write, seven digits: the only licences a rig is on. */
const SEVEN_DIGITS = /^W ?(\d{7})$/;
/** A coordinate as the database keeps it, never rounded: at most six decimals (F-379-6). */
const COORDINATE = /^-?\d{1,3}(?:\.\d{1,6})?$/;

/**
 * Why a line of the list cannot be read (F-379-6): `columns`, not the list's fields or not CSV;
 * `licence`, no licence number in any of the list's forms; `point`, a latitude or longitude
 * written but not a plain decimal of at most six decimals; `location`, a surface location written
 * that is not a legal subdivision.
 */
export type AerLicenceListRefusal = 'columns' | 'licence' | 'point' | 'location';

/**
 * One line of the list, read whole (F-379-6): a seven-digit licence with its point in Alberta
 * (`row`); one read whole whose point is not given or outside Alberta (`unplaced`); a licence in
 * another of the list's forms, which no rig is on (`other`); or a line that cannot be read
 * (`refused`, with why), of which nothing is kept.
 */
export type AerLicenceListLine =
  | { kind: 'row'; row: AerLicenceLocation }
  | { kind: 'unplaced'; licenceNumber: string }
  | { kind: 'other' }
  | { kind: 'refused'; reason: AerLicenceListRefusal };

export function readAerLicenceListLine(line: string): AerLicenceListLine {
  const fields = csvFields(line.replace(/\r$/, ''));
  if (fields?.length !== AER_LICENCE_LIST_HEADER.length) {
    return { kind: 'refused', reason: 'columns' };
  }
  const number = fields[0]?.trim() ?? '';
  if (!ANY_LICENCE.test(number)) return { kind: 'refused', reason: 'licence' };
  // Every line is read whole, in whatever form its licence is (F-379-6-D1-02).
  const [, company, lat, lon, surface, , , status] = fields.map((f) => f.trim());
  if ((lat !== '' && !COORDINATE.test(lat ?? '')) || (lon !== '' && !COORDINATE.test(lon ?? ''))) {
    return { kind: 'refused', reason: 'point' };
  }
  if (surface !== '' && parseAtsLsd(surface ?? '') === null) {
    return { kind: 'refused', reason: 'location' };
  }
  const seven = SEVEN_DIGITS.exec(number)?.[1] ?? null;
  if (seven === null) return { kind: 'other' };
  // Not given: unknown, so not placed (a value missing is never zero). The list writes 0 and 0,
  // with no surface location, for 272 licences on 2026-12-03: outside Alberta, so not placed.
  if (lat === '' || lon === '' || surface === '') return { kind: 'unplaced', licenceNumber: seven };
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (
    longitude < ALBERTA.west ||
    longitude > ALBERTA.east ||
    latitude < ALBERTA.south ||
    latitude > ALBERTA.north
  ) {
    return { kind: 'unplaced', licenceNumber: seven };
  }
  return {
    kind: 'row',
    row: {
      licenceNumber: seven,
      licensee: (company ?? '').length <= 200 ? (company ?? '') : null,
      latitude,
      longitude,
      surfaceLocation: surface ?? '',
      status: (status ?? '').length <= 60 ? (status ?? '') : null,
    },
  };
}

/** Lines the job names in its log; the rest are counted. */
export const AER_LICENCE_LIST_NAMED = 20;

/** The lines that cannot be read, as the log names them: how many, by reason, then each by line. */
export function aerLicenceListRefusedText(
  refused: readonly { line: number; reason: AerLicenceListRefusal }[],
): string {
  const reasons = [...new Set(refused.map((r) => r.reason))]
    .map((why) => `${why}: ${String(refused.filter((r) => r.reason === why).length)}`)
    .join(', ');
  const named = refused
    .slice(0, AER_LICENCE_LIST_NAMED)
    .map((r) => `line ${String(r.line)} (${r.reason})`)
    .join('; ');
  const more =
    refused.length > AER_LICENCE_LIST_NAMED
      ? `, and ${String(refused.length - AER_LICENCE_LIST_NAMED)} more`
      : '';
  return `${String(refused.length)} line(s) cannot be read (${reasons}): ${named}${more}`;
}
