// What a parcel's Rights and geology reads (F-552-2; docs/contracts/map-workspace.md, section 3): the
// ground's layers in a box (`GET /petroleum/formation-layers`), the land held in it (`/land`) and the
// Duvernay's rock samples (`/geology/samples`). An answer out of shape is refused whole.

type Point = [number, number];
type Rings = Point[][][];

export interface GroundLayers {
  /** The model's own date. */
  date: string | null;
  lonStep: number;
  latStep: number;
  x0: number;
  y0: number;
  columns: number;
  rows: number;
  /** How many of the box's cells are loaded; none where the model is not loaded. */
  cells: number;
  /** Metres above sea level, cell by cell, the south row first; null where the zone is not there. */
  zones: { zone: number; tops: (number | null)[]; bases: (number | null)[] }[];
}

export interface HeldAgreement {
  id: string;
  number: string;
  holder: string | null;
  /** The rights, as published. */
  zone: string | null;
  /** `YYYY-MM-DD`; else the word published in its place (`INDEFINITE`, `MULTIPLE`), or null. */
  ends: string | null;
  shape: Rings;
}
export interface HeldLand {
  /** The day the agreements were loaded; null when none has been. */
  loadedAt: string | null;
  /** The rectangle loaded: outside it nothing is known. */
  area: { west: number; south: number; east: number; north: number } | null;
  truncated: boolean;
  /** Petroleum and natural gas agreements in force; what is only posted for a sale is not held. */
  agreements: HeldAgreement[];
}

/** Land whose petroleum and natural gas is not the province's to lease. */
export interface NotCrown {
  id: string;
  /** A national park's or a reserve's; else private land. */
  federal: boolean;
  shape: Rings;
}
/** The land held in a box, with what of it is not the province's (F-554). */
export interface LandMap extends HeldLand {
  /** Null when that layer has not been loaded, or its answer was cut. */
  notCrown: NotCrown[] | null;
  /** When that land was loaded, which is a load of its own; null with `notCrown`. */
  notCrownAt: string | null;
}

export interface RockSample {
  id: number;
  /** The well, or the outcrop's own number. */
  from: string;
  at: Point;
  /** Per cent. */
  carbon: number | null;
  /** Vitrinite reflectance, per cent, where the sample's reading is reliable. */
  maturity: number | null;
}
export interface RockSamples {
  date: string | null;
  play: string;
  samples: RockSample[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string | null => v === null || typeof v === 'string';
const isDayOrNull = (v: unknown): v is string | null =>
  v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
const isMoment = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPoint = (v: unknown): v is Point =>
  Array.isArray(v) &&
  v.length === 2 &&
  isNumber(v[0]) &&
  isNumber(v[1]) &&
  Math.abs(v[0]) <= 180 &&
  Math.abs(v[1]) <= 90;
const isRings = (v: unknown): v is Rings =>
  Array.isArray(v) &&
  v.every(
    (polygon) =>
      Array.isArray(polygon) &&
      polygon.every((ring) => Array.isArray(ring) && ring.every((p) => isPoint(p))),
  );

export function parseLayers(body: unknown): GroundLayers | null {
  if (!isRecord(body) || !isRecord(body.source) || !isRecord(body.grid)) return null;
  const { sourceDate } = body.source;
  const { lonStep, latStep, x0, y0, columns, rows } = body.grid;
  if (!isDayOrNull(sourceDate) || !isNumber(body.cells) || !Array.isArray(body.zones)) return null;
  if (!isNumber(lonStep) || !isNumber(latStep) || lonStep <= 0 || latStep <= 0) return null;
  if (!isNumber(x0) || !isNumber(y0) || !isNumber(columns) || !isNumber(rows)) return null;
  const elevations = (v: unknown): v is (number | null)[] =>
    Array.isArray(v) && v.length === columns * rows && v.every((n) => n === null || isNumber(n));
  const zones: GroundLayers['zones'] = [];
  for (const z of body.zones as unknown[]) {
    if (!isRecord(z) || !isNumber(z.zone) || !elevations(z.tops) || !elevations(z.bases))
      return null;
    zones.push({ zone: z.zone, tops: z.tops, bases: z.bases });
  }
  const { cells } = body;
  return { date: sourceDate, lonStep, latStep, x0, y0, columns, rows, cells, zones };
}

export function parseHeld(body: unknown): HeldLand | null {
  if (!isRecord(body) || !isRecord(body.source) || !Array.isArray(body.source.loads)) return null;
  const { agreements: list } = body;
  if (!isRecord(list) || typeof list.truncated !== 'boolean' || !Array.isArray(list.items))
    return null;
  const loads = body.source.loads as unknown[];
  const load = loads.find((l) => isRecord(l) && l.layer === 'png_agreements');
  let area: HeldLand['area'] = null;
  let loadedAt: string | null = null;
  if (isRecord(load)) {
    if (!isMoment(load.loadedAt) || !isRecord(load.area)) return null;
    const { west, south, east, north } = load.area;
    if (!isNumber(west) || !isNumber(south) || !isNumber(east) || !isNumber(north)) return null;
    area = { west, south, east, north };
    loadedAt = load.loadedAt;
  }
  const agreements: HeldAgreement[] = [];
  for (const a of list.items as unknown[]) {
    if (!isRecord(a) || typeof a.id !== 'string' || typeof a.agreementNumber !== 'string')
      return null;
    const { holder, zone = null, status, expiryText, shape } = a;
    if (!isText(holder) || !isText(zone) || !isText(status) || !isText(expiryText)) return null;
    if (!isRings(shape)) return null;
    if (a.rights !== 'png' || status !== 'ACTIVE') continue;
    const day = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(expiryText ?? '');
    agreements.push({
      id: a.id,
      number: a.agreementNumber,
      holder,
      zone,
      ends: day ? day.slice(1).join('-') : expiryText,
      shape,
    });
  }
  return { loadedAt, area, truncated: list.truncated, agreements };
}

export function parseSamples(body: unknown): RockSamples | null {
  if (!isRecord(body) || !isRecord(body.source) || !isRecord(body.play)) return null;
  const { sourceDate } = body.source;
  const { name } = body.play;
  if (!isDayOrNull(sourceDate) || typeof name !== 'string' || !Array.isArray(body.samples))
    return null;
  const samples = new Map<number, RockSample>();
  for (const s of body.samples as unknown[]) {
    if (!isRecord(s) || !isNumber(s.sampleId) || !isText(s.uwi) || !isText(s.tocPct)) return null;
    if (!(s.ro === null || isNumber(s.ro)) || !isText(s.window)) return null;
    const at = [s.longitude, s.latitude];
    if (!isPoint(at)) return null;
    const carbon = s.tocPct === null ? null : Number(s.tocPct);
    if (carbon !== null && !Number.isFinite(carbon)) return null;
    // A sample run twice counts once: its first run.
    if (samples.has(s.sampleId)) continue;
    samples.set(s.sampleId, {
      id: s.sampleId,
      from: s.uwi ?? `outcrop ${String(s.sampleId)}`,
      at,
      carbon,
      // Without a window its reading is not reliable (a small peak): not used.
      maturity: s.window === null ? null : s.ro,
    });
  }
  return { date: sourceDate, play: name, samples: [...samples.values()] };
}

export function parseLandMap(body: unknown): LandMap | null {
  const held = parseHeld(body);
  if (!held || !isRecord(body) || !isRecord(body.source) || !isRecord(body.freehold)) return null;
  const { truncated, items } = body.freehold;
  if (typeof truncated !== 'boolean' || !Array.isArray(items)) return null;
  const notCrown: NotCrown[] = [];
  for (const f of items as unknown[]) {
    if (!isRecord(f) || typeof f.id !== 'string' || !isRings(f.shape)) return null;
    const { nationalPark = null, reserveNumber = null } = f;
    if (!isText(nationalPark) || !isText(reserveNumber)) return null;
    notCrown.push({
      id: f.id,
      federal: nationalPark !== null || reserveNumber !== null,
      shape: f.shape,
    });
  }
  const loads = body.source.loads as unknown[];
  const load = loads.find((l) => isRecord(l) && l.layer === 'freehold');
  if (!isRecord(load) || truncated) return { ...held, notCrown: null, notCrownAt: null };
  return isMoment(load.loadedAt) ? { ...held, notCrown, notCrownAt: load.loadedAt } : null;
}
