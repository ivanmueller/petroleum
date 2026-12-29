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
}
export interface Rig extends Located {
  rigNumber: string;
  contractor: string;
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

interface Row {
  at: [number, number];
  day: string;
  text: (field: string) => string;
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
    });
  }
  return { rows, latest: latestListDate, unplaced, truncated: body.truncated };
}

export function parseActivity(licences: unknown, rigs: unknown): Activity | null {
  const st1 = parseList(licences, ['licenceNumber', 'licensee', 'terminatingZone']);
  const st49 = parseList(rigs, ['licenceNumber', 'licenseeName', 'rigNumber', 'contractorName']);
  if (!st1 || !st49) return null;
  return {
    licences: st1.rows.map(({ at, day, text }) => ({
      at,
      day,
      licenceNumber: text('licenceNumber'),
      company: text('licensee'),
      zone: text('terminatingZone'),
    })),
    rigs: st49.rows.map(({ at, day, text }) => ({
      at,
      day,
      licenceNumber: text('licenceNumber'),
      company: text('licenseeName'),
      rigNumber: text('rigNumber'),
      contractor: text('contractorName'),
    })),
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
