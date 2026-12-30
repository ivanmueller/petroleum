// The home page's calls for the Crown land sales (F-540), as docs/contracts/map-workspace.md,
// section 3, describes them: `GET /petroleum/land-sales` for every parcel loaded whose sale is on a
// day or after it, and `/land-sales/dots` for the parcels of the sales between two days. Read with the signed-in person's own token, never cached, and checked field by
// field: an answer that is not in the contract's shape is refused whole, never drawn in part.

import { errorCode } from './me';

export type Ring = [number, number][];

export interface SaleParcel {
  id: string;
  saleDate: string;
  contractNo: string;
  contractType: string | null;
  region: string | null;
  /** As published, a decimal in text; null when the notice gives none. */
  hectares: string | null;
  /** The rights, as published. */
  zone: string | null;
  /** The rights tract by tract, as the notice writes them; null when not kept. */
  tractRights: string[] | null;
  land: string;
  /** Its shape is placed on the grid by its land and shows more, or less, than the parcel. */
  inexact: boolean;
  /** The result as published; null until the sale has results. */
  status: string | null;
  restrictions: string | null;
  reversionZones: string | null;
  /** The price paid, exact to the cent, in Canadian dollars; null when it was not sold. */
  dollarsPerHectare: string | null;
  /** What was paid in all, and by whom, as published; null when it was not sold. */
  bonus: string | null;
  buyers: string | null;
  /** A GeoJSON MultiPolygon's coordinates; `[]` from the dots. */
  shape: Ring[][];
  /** The middle of its box: from the dots only. */
  centre: [number, number] | null;
}

export interface LandSales {
  /** When the notices were loaded (an ISO time), or null when nothing is loaded. */
  loadedAt: string | null;
  lastSale: string | null;
  truncated: boolean;
  /** Each sale's notice on the department's site, by sale date. */
  notices: ReadonlyMap<string, string>;
  /** Each sale's results there, by sale date, once it has them. */
  results: ReadonlyMap<string, string>;
  parcels: SaleParcel[];
}

export type LandSalesResult =
  | { kind: 'ok'; answer: LandSales }
  | { kind: 'no-access' }
  | { kind: 'second-factor' }
  | { kind: 'failed' };

/**
 * Asks for the parcels of the sales on `since` or later, with their shapes; or, with `until`, of the
 * sales from `since` to the day before it, each as a dot.
 */
export type AskLandSales = (
  since: string,
  signal: AbortSignal,
  until?: string,
) => Promise<LandSalesResult>;

const DOCUMENTS = 'https://content2.energy.alberta.ca/';
/** All of Alberta: the route answers with the parcels it holds inside it. */
const ALBERTA = { west: '-121', south: '48', east: '-109', north: '61' };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';
const isDecimalOrNull = (v: unknown): v is string | null =>
  v === null || (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v));
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const isPoint = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const isShape = (v: unknown): v is Ring[][] =>
  Array.isArray(v) &&
  v.every(
    (polygon) =>
      Array.isArray(polygon) &&
      polygon.every((ring) => Array.isArray(ring) && ring.every((point) => isPoint(point))),
  );

function parseParcel(v: unknown): SaleParcel | null {
  if (!isRecord(v)) return null;
  const { id, saleDate, contractNo, contractType, region, hectares, zone, land } = v;
  const { inexact, status, shape } = v;
  const restrictions = v.restrictions ?? null;
  const reversionZones = v.reversionZones ?? null;
  const tractRights = v.tractRights ?? null;
  const centre = v.centre ?? null;
  const { dollarsPerHectare } = v;
  const bonus = v.bonus ?? null;
  const buyers = v.buyers ?? null;
  if (!isText(id) || !isDay(saleDate) || !isText(contractNo) || !isText(land)) return null;
  if (!isTextOrNull(contractType) || !isTextOrNull(region) || !isTextOrNull(zone)) return null;
  if (!isTextOrNull(status) || !isTextOrNull(restrictions) || !isTextOrNull(reversionZones))
    return null;
  if (!isDecimalOrNull(hectares) || !isDecimalOrNull(dollarsPerHectare)) return null;
  if (!isDecimalOrNull(bonus) || !isTextOrNull(buyers)) return null;
  if (centre !== null && !isPoint(centre)) return null;
  if (typeof inexact !== 'boolean' || !isShape(shape)) return null;
  if (tractRights !== null && !(Array.isArray(tractRights) && tractRights.every(isText)))
    return null;
  return {
    id,
    saleDate,
    contractNo,
    contractType,
    region,
    hectares,
    zone,
    tractRights,
    land,
    inexact,
    status,
    restrictions,
    reversionZones,
    dollarsPerHectare,
    bonus,
    buyers,
    shape,
    centre,
  };
}

/** The route's answer, checked; anything out of the contract's shape is null. */
export function parseLandSales(body: unknown): LandSales | null {
  if (!isRecord(body) || !isRecord(body.source) || !Array.isArray(body.parcels)) return null;
  const { loadedAt, lastSale } = body.source;
  if (loadedAt !== null && !(isText(loadedAt) && !Number.isNaN(Date.parse(loadedAt)))) return null;
  if (lastSale !== null && !isDay(lastSale)) return null;
  if (typeof body.truncated !== 'boolean') return null;
  const parcels: SaleParcel[] = [];
  for (const row of body.parcels) {
    const parcel = parseParcel(row);
    if (!parcel) return null;
    parcels.push(parcel);
  }
  const notices = new Map<string, string>();
  const results = new Map<string, string>();
  // Only the department's own site is ever linked.
  const isDocument = (v: unknown): v is string => typeof v === 'string' && v.startsWith(DOCUMENTS);
  if (isRecord(body.documents))
    for (const [day, links] of Object.entries(body.documents)) {
      if (!isRecord(links)) continue;
      if (isDocument(links.notice)) notices.set(day, links.notice);
      if (isDocument(links.results)) results.set(day, links.results);
    }
  return { loadedAt, lastSale, truncated: body.truncated, notices, results, parcels };
}

/** The Worker's route, asked with the token the session holds at that moment. */
export function landSalesFromWorker(
  accessToken: () => Promise<string | null>,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): AskLandSales {
  return async (since, signal, until) => {
    try {
      const token = await accessToken();
      if (token === null) return { kind: 'failed' };
      const path =
        until === undefined
          ? `land-sales?${new URLSearchParams({ ...ALBERTA, since }).toString()}`
          : `land-sales/dots?${new URLSearchParams({ since, until }).toString()}`;
      const res = await fetcher(`/api/v1/petroleum/${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal,
      });
      if (res.status === 403)
        return {
          kind: (await errorCode(res)) === 'MFA_REQUIRED' ? 'second-factor' : 'no-access',
        };
      if (!res.ok) return { kind: 'failed' };
      const answer = parseLandSales(await res.json());
      return answer ? { kind: 'ok', answer } : { kind: 'failed' };
    } catch {
      return { kind: 'failed' };
    }
  };
}
