// The active oil and gas sites the rankings read (F-542): `GET /petroleum/facilities/producing`
// (docs/contracts/map-workspace.md, section 3), the regulator's list of batteries. Checked whole: an
// answer out of shape is refused, never used in part.

type Point = [number, number];

export interface Sites {
  /** When the list was loaded, and its own date; null when the file came undated. */
  loadedAt: string;
  fileDate: string | null;
  /** The rectangle loaded: outside it nothing is known. */
  area: { west: number; south: number; east: number; north: number };
  oil: Point[];
  bitumen: Point[];
  gas: Point[];
}

/** `none` when no list has been loaded; null when it could not be read. */
export type AskSites = (signal: AbortSignal) => Promise<Sites | 'none' | null>;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isPoints = (v: unknown): v is Point[] =>
  Array.isArray(v) &&
  v.every(
    (p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]),
  );

export function parseSites(body: unknown): Sites | 'none' | null {
  if (!isRecord(body)) return null;
  const { load, oil, bitumen, gas } = body;
  if (!isPoints(oil) || !isPoints(bitumen) || !isPoints(gas)) return null;
  if (load === null) return 'none';
  if (!isRecord(load) || !isRecord(load.area)) return null;
  const { loadedAt, fileDate } = load;
  const { west, south, east, north } = load.area;
  if (typeof loadedAt !== 'string' || Number.isNaN(Date.parse(loadedAt))) return null;
  if (fileDate !== null && !(typeof fileDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fileDate)))
    return null;
  if (typeof west !== 'number' || typeof south !== 'number') return null;
  if (typeof east !== 'number' || typeof north !== 'number') return null;
  return { loadedAt, fileDate, area: { west, south, east, north }, oil, bitumen, gas };
}

export function sitesFromWorker(
  accessToken: () => Promise<string | null>,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): AskSites {
  return async (signal) => {
    try {
      const token = await accessToken();
      if (token === null) return null;
      const res = await fetcher('/api/v1/petroleum/facilities/producing', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal,
      });
      return res.ok ? parseSites(await res.json()) : null;
    } catch {
      return null;
    }
  };
}
