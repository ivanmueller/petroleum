// The regulator's daily lists the home page reads (F-540): `GET /petroleum/aer/licences` and
// `/aer/rigs` for the last 30 days (docs/contracts/map-workspace.md, section 3). Only the fields the
// page uses, checked; a list out of shape is refused whole. A row the Worker could not place is only
// counted: nothing can be said of what it is near.

export interface Located {
  licenceNumber: string;
  company: string;
  /** The day of the list it is on (`YYYY-MM-DD`). */
  day: string;
  at: [number, number];
}
export interface Licence extends Located {
  /** The deepest formation it is licensed to, as published; '' when the list leaves it empty. */
  zone: string;
  /** How it is to be drilled, as published: HORIZONTAL, VERTICAL. */
  drilling: string;
  /** What it is for, as published: CRUDE OIL, GAS; NONE for a well that is for none. */
  substance: string;
}
export interface Rig extends Located {
  rigNumber: string;
  contractor: string;
  /** What the rig is there to do, as published: Drill to LD, Set Surface, Resumption. */
  activity: string;
  /** The deepest formation its well is licensed to, as published; '' when it is not known. */
  zone: string;
}

export interface Activity {
  licences: Licence[];
  rigs: Rig[];
  /** The newest list of the two that is older; null when one has none. */
  latest: string | null;
  /** Rows no place is known for. */
  unplaced: number;
  truncated: boolean;
}

/** The last 30 days of both lists; null when either could not be read. */
export type AskActivity = (signal: AbortSignal) => Promise<Activity | null>;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export interface Row {
  at: [number, number];
  day: string;
  text: (field: string) => string;
  of: (field: string) => unknown;
}

/** One list's answer: its placed rows, each with every named field a text; null when any is not. */
function parseList(body: unknown, fields: readonly string[]) {
  if (!isRecord(body) || !isRecord(body.source) || !isRecord(body.located)) return null;
  const { latestListDate } = body.source;
  const { features } = body.located;
  if (latestListDate !== null && !isDay(latestListDate)) return null;
  if (!Array.isArray(features) || typeof body.truncated !== 'boolean') return null;
  // A number for the licences, the rows themselves for the rigs.
  const unplaced = Array.isArray(body.unlocated) ? body.unlocated.length : body.unlocated;
  if (typeof unplaced !== 'number') return null;
  const rows: Row[] = [];
  for (const f of features) {
    if (!isRecord(f) || !isRecord(f.geometry) || !isRecord(f.properties)) return null;
    const { properties } = f;
    const point: unknown = f.geometry.coordinates;
    if (!Array.isArray(point) || !isDay(properties.listDate)) return null;
    const [x, y] = point as unknown[];
    if (typeof x !== 'number' || typeof y !== 'number') return null;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (!fields.every((name) => typeof properties[name] === 'string')) return null;
    rows.push({
      at: [x, y],
      day: properties.listDate,
      text: (field) => properties[field] as string,
      of: (field) => properties[field],
    });
  }
  return { rows, latest: latestListDate, unplaced, truncated: body.truncated };
}

const LICENCE_FIELDS = [
  'licenceNumber',
  'licensee',
  'terminatingZone',
  'drillingOperation',
  'substance',
] as const;

export const licenceOf = ({ at, day, text }: Row): Licence => ({
  at,
  day,
  licenceNumber: text('licenceNumber'),
  company: text('licensee'),
  zone: text('terminatingZone'),
  drilling: text('drillingOperation'),
  substance: text('substance'),
});

/** The licences' list, with any more fields asked for; null when it is out of shape. */
export const parseLicences = (body: unknown, more: readonly string[] = []) =>
  parseList(body, [...LICENCE_FIELDS, ...more]);

const RIG_FIELDS = [
  'licenceNumber',
  'licenseeName',
  'rigNumber',
  'contractorName',
  'activityType',
] as const;
/** The Worker says null for a zone not known. */
const isZone = (v: unknown) => v === null || typeof v === 'string';

const rigOf = (day: string, of: (field: string) => unknown) => ({
  day,
  licenceNumber: of('licenceNumber') as string,
  company: of('licenseeName') as string,
  rigNumber: of('rigNumber') as string,
  contractor: of('contractorName') as string,
  activity: of('activityType') as string,
  zone: (of('targetZone') as string | null) ?? '',
});

/** The rigs' list; null when it is out of shape. */
export function parseRigs(body: unknown) {
  const list = parseList(body, RIG_FIELDS);
  if (!list?.rows.every(({ of }) => isZone(of('targetZone')))) return null;
  return { ...list, rigs: list.rows.map(({ at, day, of }) => ({ at, ...rigOf(day, of) })) };
}

/** The rigs the Worker could not place, to be found by their licence; null when out of shape. */
export function parseUnplacedRigs(body: unknown): Omit<Rig, 'at'>[] | null {
  if (!isRecord(body) || !Array.isArray(body.unlocated)) return null;
  const rigs: Omit<Rig, 'at'>[] = [];
  for (const row of body.unlocated as unknown[]) {
    if (!isRecord(row) || !isDay(row.listDate) || !isZone(row.targetZone)) return null;
    if (!RIG_FIELDS.every((name) => typeof row[name] === 'string')) return null;
    rigs.push(rigOf(row.listDate, (field) => row[field]));
  }
  return rigs;
}

export function parseActivity(licences: unknown, rigs: unknown): Activity | null {
  const st1 = parseLicences(licences);
  const st49 = parseRigs(rigs);
  if (!st1 || !st49) return null;
  return {
    licences: st1.rows.map(licenceOf),
    rigs: st49.rigs,
    latest:
      st1.latest === null || st49.latest === null
        ? null
        : st1.latest < st49.latest
          ? st1.latest
          : st49.latest,
    unplaced: st1.unplaced + st49.unplaced,
    truncated: st1.truncated || st49.truncated,
  };
}

export function activityFromWorker(
  accessToken: () => Promise<string | null>,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): AskActivity {
  return async (signal) => {
    try {
      const token = await accessToken();
      if (token === null) return null;
      const [licences, rigs] = await Promise.all(
        ['licences', 'rigs'].map(async (list): Promise<unknown> => {
          const res = await fetcher(`/api/v1/petroleum/aer/${list}?days=30`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
            signal,
          });
          return res.ok ? await res.json() : null;
        }),
      );
      return parseActivity(licences, rigs);
    } catch {
      return null;
    }
  };
}
