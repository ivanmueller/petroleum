// The province's par price of light oil by month (F-552-6): `GET /petroleum/prices`,
// docs/contracts/map-workspace.md section 3. Of its series only this one is read, checked field by
// field: an answer out of the contract's shape is refused whole.

export interface OilPrices {
  /** Each month's price, the oldest first, C$ a cubic metre as decimal text. */
  months: readonly { month: string; price: string; source: string }[];
}

export const LIGHT_OIL = 'oil_light_par';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** `none` when no price of light oil has been loaded. */
export function parseOilPrices(body: unknown): OilPrices | 'none' | null {
  if (!isRecord(body) || !Array.isArray(body.series) || !Array.isArray(body.sources)) return null;
  const sources = body.sources as unknown[];
  const light = (body.series as unknown[]).find((s) => isRecord(s) && s.key === LIGHT_OIL);
  if (light === undefined) return 'none';
  if (!isRecord(light) || light.unit !== '$/m3' || !Array.isArray(light.points)) return null;
  const months: { month: string; price: string; source: string }[] = [];
  for (const point of light.points as unknown[]) {
    if (!Array.isArray(point)) return null;
    const [month, price, at] = point as unknown[];
    const source = typeof at === 'number' ? sources[at] : undefined;
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
    if (typeof price !== 'string' || !/^\d{1,9}(\.\d{1,9})?$/.test(price)) return null;
    if (typeof source !== 'string') return null;
    months.push({ month, price, source });
  }
  months.sort((a, b) => a.month.localeCompare(b.month));
  return months.length === 0 ? 'none' : { months };
}
