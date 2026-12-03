/**
 * Licence transfers (F-295; the owner, 2026-11-23, option A: "record transfers quietly now"): who
 * holds every well, facility and pipeline licence in Alberta, read each day from the AER's three
 * licence lists, so that a licence moving from one company to another is noticed the day after.
 * The AER publishes no free list of transfers (its approvals are $10 each, item 709 of its
 * catalogue), so the record starts on the first day read and has no history before it.
 *
 * The lists, read 2026-11-23 from the AER's Licence Reports page: one CSV line a licence, the
 * licensee written as "Name(BA code)". The whole well list takes longer than the AER's server
 * allows (it answers 504 after two minutes), so it is asked a licence status at a time, the
 * filter the AER's server takes as `?Licence%20Status=Issued`; the six statuses below gave
 * 476,023 well licences on 2026-11-23, and facilities and pipelines come whole (41,642 and
 * 57,166). The AER's data, on the owner's decision for its lists (docs/DECISIONS.md, 2026-11-19):
 * members only, non-commercial, the AER named.
 */

export type LicenceKind = 'well' | 'facility' | 'pipeline';

// No runtime import: scripts/load-licences.js runs this file as it is, with Node's type
// stripping, which does not resolve the package's extensionless imports. So the list's address,
// header and CSV reading are written here again, the same as in aerLicenceList.ts (F-282).
const WELL_LICENCE_LIST_URL =
  'https://www2.aer.ca/t/Production/views/COM-WellLicenceAllList/WellLicenceAllAB.csv';

/**
 * The fields of one CSV line, quotes only where the CSV standard puts them; null for a line that
 * is not CSV: a quote left open, a quote inside a field not quoted, or anything but a comma or the
 * line's end after a closing quote (F-379-4-D1-01: `"Name(AAAA)"(BBBB)` is not read as BBBB).
 */
function csvFields(line: string): string[] | null {
  const fields: string[] = [];
  let field = '';
  let quoted = false;
  // Whether the field was quoted and its closing quote has been read.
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

export const LICENCE_KINDS: readonly LicenceKind[] = ['well', 'facility', 'pipeline'];

export const FACILITY_LICENCE_LIST_URL =
  'https://www2.aer.ca/t/Production/views/COM-FacilityLicenceAll/FacilityLicenceAllAB.csv';
export const PIPELINE_LICENCE_LIST_URL =
  'https://www2.aer.ca/t/Production/views/COM-PipelineLicenceAll/PipelineLicenceAllAB.csv';

/** The well licence statuses seen on 2026-11-23 (and the only ones in the facility list). */
export const WELL_LICENCE_STATUSES = [
  'Issued',
  'Amended',
  'Abandoned',
  'Cancelled',
  'RecCertified',
  'RecExempt',
] as const;

/** The lists to fetch: the wells a status at a time, the others whole. */
export function licenceListRequests(): { kind: LicenceKind; status: string | null; url: string }[] {
  return [
    ...WELL_LICENCE_STATUSES.map((status) => ({
      kind: 'well' as const,
      status,
      url: `${WELL_LICENCE_LIST_URL}?Licence%20Status=${encodeURIComponent(status)}`,
    })),
    { kind: 'facility', status: null, url: FACILITY_LICENCE_LIST_URL },
    { kind: 'pipeline', status: null, url: PIPELINE_LICENCE_LIST_URL },
  ];
}

/** Each list's header as read on 2026-11-23, and where its licensee and status are. */
const LISTS: Record<
  LicenceKind,
  { header: readonly string[]; holder: number; status: number; licence: RegExp }
> = {
  well: {
    header: [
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
    ],
    holder: 1,
    status: 7,
    // W 0319903, W 0319903A, WB0002835, WY0001234A, and a few with eight digits.
    licence: /^W[ A-Z]?\d{7,8}[A-Z]?$/,
  },
  facility: {
    header: [
      '01.Licence Number',
      '02.Company Name',
      '03.Latitude',
      '04.Longitude',
      '05.Surface Location',
      '06.Energy Development Category Type',
      '07.Rating Level',
      '08.Licence Status',
      '09.Licence Status Date',
      '10.Max H2S Concentration',
      '11.Non-Routine Licence (Y or N)',
      '12.Non-Routine Status',
    ],
    holder: 1,
    status: 7,
    licence: /^F\d{1,8}$/,
  },
  pipeline: {
    header: [
      '01.Licence Number',
      '02.Licensee',
      '03.Licence Status',
      '04.Licence Status Date',
      '05.Energy Development Category Type',
      '06.H2S Content',
      '07.Non-Routine Licence (Y or N)',
      '08.Non-Routine Status',
    ],
    holder: 1,
    status: 2,
    licence: /^P\d{1,8}$/,
  },
};

/** "501 Energy Corp.(A9BY)": the name, then the AER's four-character business associate code. */
const HOLDER = /^(.{1,200}?)\s*\(([0-9A-Z]{4})\)\s*$/;

export interface LicenceHolder {
  licence: string;
  baCode: string;
  name: string;
  status: string;
  /** The line in the list's file, the header being line 1: how a record is named, never by what it holds. */
  line: number;
}

/**
 * Why a line of a list cannot be read (F-379-4): `columns`, not the list's number of fields, or
 * not CSV; `licence`, no licence number in the list's form; `holder`, no licensee in the form
 * "Name(CODE)"; `blank`, an empty line before the file's end; `status`, another licence status
 * than the list was asked for (the AER's filter not applied); `header`, a list whose header is not
 * the one read on 2026-11-23, named by the loader at line 1 (the reader throws).
 */
export type LicenceRefusal = 'columns' | 'licence' | 'holder' | 'blank' | 'status' | 'header';

export interface LicenceRefused {
  line: number;
  reason: LicenceRefusal;
}

/**
 * The licences of one list and who holds each. A list whose header is not the one read on
 * 2026-11-23 is refused (thrown). Every line is read; each one that cannot be read is named in
 * `refused` by its line and reason, nothing of it kept, and refuses the load (the owner,
 * 2026-12-01). Empty lines at the very end are the file's ending.
 */
export function readLicenceHolders(
  text: string,
  kind: LicenceKind,
  status: string | null = null,
): { holders: LicenceHolder[]; refused: LicenceRefused[] } {
  const list = LISTS[kind];
  const lines = text.split(/\r?\n/);
  const first = lines[0] ?? '';
  const header = csvFields((first.charCodeAt(0) === 0xfeff ? first.slice(1) : first).trimEnd());
  if (
    header?.length !== list.header.length ||
    !header.every((f, i) => f.trim() === list.header[i])
  ) {
    throw new Error(`The AER's ${kind} licence list does not have the header read on 2026-11-23.`);
  }
  let last = lines.length;
  while (last > 1 && (lines[last - 1] ?? '').trim() === '') last -= 1;
  const holders: LicenceHolder[] = [];
  const refused: LicenceRefused[] = [];
  for (let index = 1; index < last; index += 1) {
    const line = index + 1;
    const content = lines[index] ?? '';
    if (content.trim() === '') {
      refused.push({ line, reason: 'blank' });
      continue;
    }
    // Not trimmed first: a space after a closing quote is not CSV (F-379-4-R1-02).
    const fields = csvFields(content);
    if (fields?.length !== list.header.length) {
      refused.push({ line, reason: 'columns' });
      continue;
    }
    const licence = fields[0]?.trim() ?? '';
    if (!list.licence.test(licence)) {
      refused.push({ line, reason: 'licence' });
      continue;
    }
    const holder = HOLDER.exec(fields[list.holder]?.trim() ?? '');
    if (!holder) {
      refused.push({ line, reason: 'holder' });
      continue;
    }
    const lineStatus = fields[list.status]?.trim() ?? '';
    if (status !== null && lineStatus !== status) {
      refused.push({ line, reason: 'status' });
      continue;
    }
    holders.push({
      licence,
      baCode: holder[2] ?? '',
      name: (holder[1] ?? '').trim(),
      status: lineStatus,
      line,
    });
  }
  return { holders, refused };
}

/** A list as the loader names it: "well list Issued", "facility list". */
export function licenceListName(kind: LicenceKind, status: string | null): string {
  return `${kind} list${status === null ? '' : ` ${status}`}`;
}

/** A licence found under a second company: where it is, and where it was first found. */
export interface LicenceTwice {
  list: string;
  line: number;
  firstList: string;
  firstLine: number;
}

/**
 * Who holds each licence of a kind, from every list read for it. A licence listed again under the
 * same company is the same reading; under another company it cannot be read (F-379-4), and each
 * such appearance is named in `twice` by both lists and lines, nothing of the record kept.
 */
export function holdingsOf(lists: readonly { list: string; holders: readonly LicenceHolder[] }[]): {
  holdings: Map<string, string>;
  twice: LicenceTwice[];
} {
  const holdings = new Map<string, string>();
  const first = new Map<string, { list: string; line: number }>();
  const twice: LicenceTwice[] = [];
  for (const { list, holders } of lists) {
    for (const h of holders) {
      const held = holdings.get(h.licence);
      const where = first.get(h.licence);
      if (held === undefined || where === undefined) {
        holdings.set(h.licence, h.baCode);
        first.set(h.licence, { list, line: h.line });
      } else if (held !== h.baCode) {
        twice.push({ list, line: h.line, firstList: where.list, firstLine: where.line });
      }
    }
  }
  return { holdings, twice };
}

/** Refused records named in the log; the rest are counted. */
export const LICENCE_REFUSED_NAMED = 20;

/**
 * The records of the day's lists that cannot be read, as the loader's refusal names them: how
 * many, each reason's count, then each by list, line and reason, up to `LICENCE_REFUSED_NAMED`,
 * and "and N more". Nothing of a record.
 */
export function licenceRefusedText(
  refused: readonly { list: string; line: number; reason: LicenceRefusal }[],
  twice: readonly LicenceTwice[],
): string {
  const items = [
    ...refused.map((r) => ({
      reason: r.reason,
      text: `${r.list} line ${String(r.line)} (${r.reason})`,
    })),
    ...twice.map((t) => ({
      reason: 'another company',
      text: `${t.list} line ${String(t.line)} (another company than ${t.firstList} line ${String(t.firstLine)})`,
    })),
  ];
  const reasons = [...new Set(items.map((i) => i.reason))]
    .map((why) => `${why}: ${String(items.filter((i) => i.reason === why).length)}`)
    .join(', ');
  const named = items
    .slice(0, LICENCE_REFUSED_NAMED)
    .map((i) => i.text)
    .join('; ');
  const more =
    items.length > LICENCE_REFUSED_NAMED
      ? `, and ${String(items.length - LICENCE_REFUSED_NAMED)} more`
      : '';
  return `${String(items.length)} licence record(s) cannot be read (${reasons}): ${named}${more}`;
}

export interface HolderChange {
  licence: string;
  fromBa: string;
  toBa: string;
}

/**
 * Compares today's holders of a kind with those last known. A licence held by another company
 * than before is a change (a transfer, or a company's licences moved under a new code in an
 * amalgamation). A licence not in today's lists keeps its last known holder: a list that missed
 * it is never read as a transfer. A licence new today is added, not a change.
 */
export function compareHoldings(
  previous: ReadonlyMap<string, string>,
  today: ReadonlyMap<string, string>,
): { changes: HolderChange[]; merged: Map<string, string>; added: number } {
  const merged = new Map(previous);
  const changes: HolderChange[] = [];
  let added = 0;
  for (const [licence, toBa] of today) {
    const fromBa = previous.get(licence);
    if (fromBa === undefined) added += 1;
    else if (fromBa !== toBa) changes.push({ licence, fromBa, toBa });
    merged.set(licence, toBa);
  }
  changes.sort((a, b) => a.licence.localeCompare(b.licence));
  return { changes, merged, added };
}
