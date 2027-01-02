/**
 * Alberta's wells from the AER's ST37 list (F-243 part 4, docs/FEATURES_OIL_GAS.md): the four
 * layers of its geodatabase (surface holes, bottom holes, production strings and drilled paths),
 * cut to an area and turned into one row per well (per UWI, so each leg of a multi-leg well is
 * its own row), ready to load. Data from the AER, used on the owner's decision
 * (docs/DECISIONS.md, 2026-11-19): members only, never exported.
 *
 * Kept free of imports and of TypeScript-only syntax, so the manual loader
 * (scripts/load-st37.js) can run it with Node's type stripping.
 */

/** What the map colours wells by, in the legend's order. */
export const ST37_STATUS_CLASSES = [
  'producing',
  'awaiting',
  'drilling',
  'inactive',
  'suspended',
  'abandoned',
  'licensed',
] as const;
export type St37StatusClass = (typeof ST37_STATUS_CLASSES)[number];

export const ST37_STATUS_LABELS: Record<St37StatusClass, string> = {
  producing: 'Producing or injecting',
  awaiting: 'Drilled, awaiting production',
  drilling: 'Drilling or completing',
  inactive: 'Closed, not suspended',
  suspended: 'Suspended',
  abandoned: 'Abandoned',
  licensed: 'Licensed, not drilled',
};

/**
 * The AER's status modes (the two digits after the fluid in its status code), as the province's
 * well service words them (read 2026-11-19 from its "Well Surface" layer): 01 Suspended,
 * 02 Abandon, 03 Abandon Zone, 04 Abandoned Reentered, 06 Potential, 07 Drilled and Cased,
 * 08 Junked and Abandoned, 09 Closed, 10 Flow, 11 Pumping, 12 Gas Lift, 13 Testing,
 * 14 Abandoned Whipstock, 15 Drilling and Completing, 16 Test Completed, 17 Preset.
 */
const MODE_CLASS: Record<string, St37StatusClass> = {
  '01': 'suspended',
  '02': 'abandoned',
  '03': 'abandoned',
  '04': 'abandoned',
  '06': 'awaiting',
  '07': 'awaiting',
  '08': 'abandoned',
  '09': 'inactive',
  '10': 'producing',
  '11': 'producing',
  '12': 'producing',
  '13': 'awaiting',
  '14': 'abandoned',
  '15': 'drilling',
  '16': 'awaiting',
  '17': 'awaiting',
};

/**
 * The AER's "Well Status Code" tables, code and description, from the layout document of its ST37
 * list (St37-Listofwellslayout.pdf, October 2022, appendices 1 and 2; read 2027-01-01, F-526).
 * The older editions gave a string's mode as the code and its fluid as the description; the
 * edition of 2026-12-03 gives them the other way round.
 */
const AER_MODES: readonly (readonly [number, string])[] = [
  [0, 'Not Applicable'],
  [1, 'SUSPENDED'],
  [2, 'ABANDONED'],
  [3, 'ABANDONED ZONE'],
  [4, 'ABANDONED & RE-ENTERED'],
  [5, 'CAPPED'],
  [6, 'POTENTIAL'],
  [7, 'DRILLED AND CASED'],
  [8, 'JUNKED & ABANDONED'],
  [9, 'CLOSED'],
  [10, 'FLOWING'],
  [11, 'PUMPING'],
  [12, 'GAS LIFT'],
  [13, 'TESTING'],
  [14, 'ABANDONED & WHIPSTOCKED'],
  [15, 'DRILLING AND COMPLETING'],
  [16, 'TEST COMPLETED'],
  [17, 'PRESET'],
];
const AER_FLUIDS: readonly (readonly [number, string])[] = [
  [0, 'Not Applicable'],
  [1, 'CRUDE OIL'],
  [2, 'GAS'],
  [3, 'OIL'],
  [4, 'GAS-WATER'],
  [5, 'UNDESIGNATED'],
  [6, 'WATER'],
  [7, 'BRINE'],
  [8, 'WASTE'],
  [9, 'SOLVENT'],
  [10, 'STEAM'],
  [11, 'AIR'],
  [12, 'SYNTHETIC CRUDE'],
  [13, 'CARBON DIOXIDE'],
  [14, 'POLYMER'],
  [15, 'NITROGEN'],
  [16, 'LIQUID PETROLEUM GAS'],
  [17, 'CRUDE BITUMEN'],
  [18, 'CONDENSATE'],
  [19, 'OXYGEN'],
  [20, 'ACID GAS'],
  [22, 'COALBED METHANE-COALS&OTH LITH'],
  [23, 'COALBED METHANE-COALS ONLY'],
  [24, 'SHALE GAS&OTHER SOURCES'],
  [25, 'SHALE GAS ONLY'],
  [26, 'CBM&SHALE&OTHER SOURCES'],
  [31, 'HELIUM'],
  [50, 'ANHYDROUS AMMONIA'],
  [51, 'CRUDE OIL/BIT'],
  [52, 'NAPHTHA'],
  [53, 'PROPANE'],
  [54, 'BUTANES'],
  [55, 'ETHANE'],
  [56, 'ETHANE PLUS'],
  [57, 'PENTANES PLUS'],
  [58, 'DIESEL OIL'],
  [59, 'ALKALINE WATER'],
  [60, 'MICELLAR'],
  [61, 'SKIM OIL'],
  [62, 'SKIM EMULSION'],
  [63, 'AMMONIUM NITRATE'],
  [64, 'SOURCE WATER'],
  [65, 'SAND'],
  [66, 'ENTRAINED GAS'],
  [98, 'MISCELLANEOUS'],
];

/** A table's entries by code and by description, in capitals. */
function statusTable(table: readonly (readonly [number, string])[]) {
  const entries = table.map(([code, description]) => ({ code, description }));
  return {
    byCode: new Map(entries.map((e) => [e.code, e])),
    byDescription: new Map(entries.map((e) => [e.description.toUpperCase(), e])),
  };
}
const MODES = statusTable(AER_MODES);
const FLUIDS = statusTable(AER_FLUIDS);

/** The table's entry a value names, by its code or its whole description; null for any other. */
function statusEntry(value: unknown, table: ReturnType<typeof statusTable>) {
  if (typeof value !== 'string') return null;
  const t = value.trim().replace(/\s+/g, ' ');
  const entry = /^[0-9]{1,2}$/.test(t)
    ? table.byCode.get(Number(t))
    : table.byDescription.get(t.toUpperCase());
  return entry ?? null;
}

/** A status mode in either of the AER's forms, as its two digits; null for anything else. */
export function st37Mode(value: unknown): string | null {
  const entry = statusEntry(value, MODES);
  return entry && String(entry.code).padStart(2, '0');
}

/**
 * A status fluid in either of the AER's forms, as its description (CRUDE OIL, or Not Applicable
 * for none); null for anything else.
 */
export function st37Fluid(value: unknown): string | null {
  return statusEntry(value, FLUIDS)?.description ?? null;
}

/** Licence statuses that mean the well is gone: abandoned, or its site reclaimed. */
const ENDED_LICENCES = new Set(['abandoned', 'reccertified', 'recexempt', 'cancelled']);

export interface St37StatusInput {
  licenceStatus: string | null;
  spudDate: string | null;
  finalDrillDate: string | null;
  /** The two-digit status mode, or null when the well has no production string. */
  mode: string | null;
  /** The status type in words (Injection, Disposal, Storage…), or null. */
  type: string | null;
}

/** Which of the map's statuses a well is shown in. */
export function st37StatusClass(input: St37StatusInput): St37StatusClass {
  const licence = (input.licenceStatus ?? '').toLowerCase();
  if (ENDED_LICENCES.has(licence)) return 'abandoned';
  if (input.mode !== null) {
    const byMode = MODE_CLASS[input.mode];
    if (byMode) return byMode;
    // Mode 00 on an injection, disposal or storage well: a service well in use.
    if (input.mode === '00' && input.type !== null) return 'producing';
  }
  if (licence === 'suspension') return 'suspended';
  if (input.spudDate === null) return 'licensed';
  if (input.finalDrillDate === null) return 'drilling';
  return 'awaiting';
}

/**
 * A well making oil or gas now. The regulator's list classes a service well in use (injection,
 * disposal, observation…) with those flowing, pumping or on gas lift; only it has a service type.
 */
export const isProducer = (well: { statusClass: string; statusType: string | null }): boolean =>
  well.statusClass === 'producing' && well.statusType === null;

/** Kilometres between two points in degrees, on a sphere of 6,371 km, as the Wells page measures. */
export function kilometresApart(
  [x1, y1]: readonly [number, number],
  [x2, y2]: readonly [number, number],
): number {
  const radians = Math.PI / 180;
  const a =
    Math.sin(((y2 - y1) * radians) / 2) ** 2 +
    Math.cos(y1 * radians) * Math.cos(y2 * radians) * Math.sin(((x2 - x1) * radians) / 2) ** 2;
  return 2 * 6_371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** When a well has several production strings, the one the map shows: the most active. */
const CLASS_RANK: Record<St37StatusClass, number> = {
  producing: 0,
  drilling: 1,
  awaiting: 2,
  inactive: 3,
  suspended: 4,
  abandoned: 5,
  licensed: 6,
};

export interface St37Area {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A GeoJSON feature as ogr2ogr writes it: properties, and a geometry or null. */
export interface St37Feature {
  properties: Record<string, unknown> | null;
  geometry: { type: string; coordinates: unknown } | null;
}

export interface St37Layers {
  surface: readonly St37Feature[];
  bottom: readonly St37Feature[];
  strings: readonly St37Feature[];
  paths: readonly St37Feature[];
}

export interface St37Well {
  uwi: string;
  licenceNumber: string;
  wellName: string | null;
  licensee: string | null;
  licenceStatus: string | null;
  statusClass: St37StatusClass;
  statusFluid: string | null;
  statusMode: string | null;
  statusType: string | null;
  poolCode: number | null;
  /** The field of the string its status comes from; with the pool code it names the pool. */
  fieldCode: number | null;
  spudDate: string | null;
  finalDrillDate: string | null;
  totalDepthM: number | null;
  trueVerticalDepthM: number | null;
  surface: [number, number];
  bottom: [number, number];
  /** The drilled path from the surface down, or null when it runs less than 20 m sideways. */
  path: [number, number][] | null;
  /**
   * The drilled path with its depth (F-261): [longitude, latitude, metres above sea level] from
   * the kelly bushing down, kept to within 2 m; also for a vertical well. Null when the list has
   * no path for the well or its path has no elevations.
   */
  path3d: [number, number, number][] | null;
  /** Whether the AER surveyed the path (true) or worked it out (false); null when not said. */
  pathSurveyed: boolean | null;
  /** The kelly bushing's and the ground's elevation, in metres above sea level. */
  kbElevationM: number | null;
  groundElevationM: number | null;
  /** What the licence planned (Petrinex's Well Licence file), when the load read it. */
  licenceDate: string | null;
  plannedOperation: string | null;
  plannedFormation: string | null;
  plannedDepthM: number | null;
  /**
   * For a well with no drilled path yet: the planned bottom hole, the legal subdivision in its
   * UWI placed from the township grid (set by the loader, `st37PlanBottoms`); null otherwise.
   */
  plannedBottom: [number, number] | null;
}

export const ST37_UWI = /^[0-9A-Z]{2}\/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]\/[0-9A-Z]$/;
/**
 * The same UWI without punctuation, as the AER's file of 2026-12-03 writes `Prod_String_UWI`
 * (F-526): township (3), meridian (1), range (2), section (2), legal subdivision (2), location
 * exception (2), event (1).
 */
const ST37_BARE_UWI = /^([0-9]{3})([4-6])([0-9]{2})([0-9]{2})([0-9]{2})([0-9A-Z]{2})([0-9A-Z])$/;
/** A path shorter than this sideways is drawn as a dot (a vertical well). */
export const ST37_MIN_REACH_M = 20;

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed === '' || trimmed.toLowerCase() === 'not applicable') return null;
  // Longer than its column: unknown, never cut (F-365-2).
  return trimmed.length <= max ? trimmed : null;
}

/**
 * A UWI in either of the AER's forms, as 00/06-12-053-13W4/0; null for anything else, never
 * guessed (F-526). The bare form shows no order of its own: it is read only in the order of
 * `ST37_BARE_UWI`, and only when that names a real legal subdivision.
 */
export function st37Uwi(value: unknown): string | null {
  const t = text(value, 30);
  if (t === null) return null;
  if (ST37_UWI.test(t)) return t;
  const m = ST37_BARE_UWI.exec(t);
  if (!m) return null;
  const [township, meridian, range, section, lsd, exception, event] = m.slice(1) as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const uwi = `${exception}/${lsd}-${section}-${township}-${range}W${meridian}/${event}`;
  return st37UwiLsd(uwi) === null ? null : uwi;
}

/** CRUDE OIL → Crude oil; words the AER writes in capitals, in sentence case. */
function words(value: unknown, max: number): string | null {
  const t = text(value, max);
  if (t === null) return null;
  if (t !== t.toUpperCase()) return t;
  const lower = t.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1e6
    ? Math.round(value * 100) / 100
    : null;
}

/**
 * A date in any of the forms the layers use (20230903, 09/03/2023, 2023-09-03T00:00:00Z), as
 * YYYY-MM-DD, or null.
 */
export function st37Date(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  let y: string;
  let m: string;
  let d: string;
  let match = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (match) [, y, m, d] = match as unknown as [string, string, string, string];
  else if ((match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v)))
    [, m, d, y] = match as unknown as [string, string, string, string];
  else if ((match = /^(\d{4})-(\d{2})-(\d{2})/.exec(v)))
    [, y, m, d] = match as unknown as [string, string, string, string];
  else return null;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() < 1880 ||
    date.getUTCMonth() !== Number(m) - 1
  ) {
    return null;
  }
  return `${y}-${m}-${d}`;
}

function inAlberta(lon: number, lat: number): boolean {
  return lon >= -120.1 && lon <= -109.9 && lat >= 48.9 && lat <= 60.1;
}

function point(lon: unknown, lat: unknown): [number, number] | null {
  if (typeof lon !== 'number' || typeof lat !== 'number') return null;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || !inAlberta(lon, lat)) return null;
  return [round6(lon), round6(lat)];
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

function pointOf(feature: St37Feature): [number, number] | null {
  const g = feature.geometry;
  if (g?.type !== 'Point' || !Array.isArray(g.coordinates)) return null;
  const [lon, lat] = g.coordinates as unknown[];
  return point(lon, lat);
}

/**
 * Whether a drilled path's geometry can be read: a line or lines of vertices that each give a
 * point in Alberta. A readable path whose vertices are all one point is a vertical well.
 */
function pathReadable(feature: St37Feature): boolean {
  const g = feature.geometry;
  if (!g || !Array.isArray(g.coordinates)) return false;
  const parts =
    g.type === 'LineString'
      ? [g.coordinates as unknown[]]
      : g.type === 'MultiLineString'
        ? (g.coordinates as unknown[][])
        : null;
  if (!parts || parts.length === 0) return false;
  for (const part of parts) {
    // Two vertices at least, before repeats are dropped: a vertical well repeats its point.
    if (!Array.isArray(part) || part.length < 2) return false;
    for (const vertex of part) {
      if (!Array.isArray(vertex) || !point(vertex[0], vertex[1])) return false;
    }
  }
  return true;
}

/** The path's vertices, from the surface down, without repeats; null when unusable. */
function lineOf(feature: St37Feature): [number, number][] | null {
  const g = feature.geometry;
  if (!g || !Array.isArray(g.coordinates)) return null;
  const parts =
    g.type === 'LineString'
      ? [g.coordinates as unknown[]]
      : g.type === 'MultiLineString'
        ? (g.coordinates as unknown[][])
        : null;
  if (!parts) return null;
  const out: [number, number][] = [];
  for (const part of parts) {
    if (!Array.isArray(part)) return null;
    for (const vertex of part) {
      if (!Array.isArray(vertex)) return null;
      const p = point(vertex[0], vertex[1]);
      if (!p) return null;
      const last = out[out.length - 1];
      if (last?.[0] !== p[0] || last[1] !== p[1]) out.push(p);
    }
  }
  return out.length >= 2 ? st37Simplify(out, ST37_SIMPLIFY_M) : null;
}

/** An elevation in metres above sea level, as far as Alberta's ground and wells reach. */
function elevation(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > -9000 && value < 4000
    ? Math.round(value * 10) / 10
    : null;
}

/**
 * A well's ground or kelly bushing elevation. No ground in Alberta is at sea level, so 0 is the
 * AER's "not given": unknown, never 0 (F-378, the owner, 2026-12-02). A point of a drilled path
 * at 0 is real and is read with `elevation`.
 */
function wellElevation(value: unknown): number | null {
  const e = elevation(value);
  return e === 0 ? null : e;
}

/**
 * The path's vertices with their elevations, from the surface down, without repeats, kept to
 * within `ST37_SIMPLIFY_M` in all three directions; null when unusable or when a vertex has no
 * elevation (a layer cut flat).
 */
function line3dOf(feature: St37Feature): [number, number, number][] | null {
  const g = feature.geometry;
  if (!g || !Array.isArray(g.coordinates)) return null;
  const parts =
    g.type === 'LineString'
      ? [g.coordinates as unknown[]]
      : g.type === 'MultiLineString'
        ? (g.coordinates as unknown[][])
        : null;
  if (!parts) return null;
  const out: [number, number, number][] = [];
  for (const part of parts) {
    if (!Array.isArray(part)) return null;
    for (const vertex of part) {
      if (!Array.isArray(vertex)) return null;
      const p = point(vertex[0], vertex[1]);
      const z = elevation(vertex[2]);
      if (!p || z === null) return null;
      const last = out[out.length - 1];
      if (last?.[0] !== p[0] || last[1] !== p[1] || last[2] !== z) out.push([p[0], p[1], z]);
    }
  }
  return out.length >= 2 ? st37Simplify3d(out, ST37_SIMPLIFY_M) : null;
}

/**
 * The 3D line without the vertices that lie within `tolerance` metres of the straight line
 * through their neighbours (Douglas–Peucker in three directions); the ends always stay.
 */
export function st37Simplify3d(
  line: [number, number, number][],
  tolerance: number,
): [number, number, number][] {
  const first = line[0];
  if (line.length <= 2 || !first) return line;
  const kx = 111_320 * Math.cos((first[1] * Math.PI) / 180);
  const xs = line.map(([lon]) => (lon - first[0]) * kx);
  const ys = line.map(([, lat]) => (lat - first[1]) * 110_574);
  const zs = line.map(([, , z]) => z);
  const keep = new Uint8Array(line.length);
  keep[0] = 1;
  keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  for (let span = stack.pop(); span; span = stack.pop()) {
    const [from, to] = span;
    const [ax, ay, az] = [xs[from] ?? 0, ys[from] ?? 0, zs[from] ?? 0];
    const [ux, uy, uz] = [(xs[to] ?? 0) - ax, (ys[to] ?? 0) - ay, (zs[to] ?? 0) - az];
    const length = Math.hypot(ux, uy, uz);
    let worst = -1;
    let most = tolerance;
    for (let i = from + 1; i < to; i += 1) {
      const [vx, vy, vz] = [(xs[i] ?? 0) - ax, (ys[i] ?? 0) - ay, (zs[i] ?? 0) - az];
      const distance =
        length === 0
          ? Math.hypot(vx, vy, vz)
          : Math.hypot(vy * uz - vz * uy, vz * ux - vx * uz, vx * uy - vy * ux) / length;
      if (distance > most) {
        most = distance;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([from, worst], [worst, to]);
    }
  }
  return line.filter((_, i) => keep[i] === 1);
}

/** A drilled path keeps its shape to within this many metres (the map never shows less). */
export const ST37_SIMPLIFY_M = 2;

/**
 * The line without the vertices that lie within `tolerance` metres of the line through their
 * neighbours (Douglas–Peucker, flat-earth, fine at a well's scale); the ends always stay.
 */
export function st37Simplify(line: [number, number][], tolerance: number): [number, number][] {
  const first = line[0];
  if (line.length <= 2 || !first) return line;
  const kx = 111_320 * Math.cos((first[1] * Math.PI) / 180);
  const xs = line.map(([lon]) => (lon - first[0]) * kx);
  const ys = line.map(([, lat]) => (lat - first[1]) * 110_574);
  const keep = new Uint8Array(line.length);
  keep[0] = 1;
  keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  for (let span = stack.pop(); span; span = stack.pop()) {
    const [from, to] = span;
    const ax = xs[from] ?? 0;
    const ay = ys[from] ?? 0;
    const bx = xs[to] ?? 0;
    const by = ys[to] ?? 0;
    const length = Math.hypot(bx - ax, by - ay);
    let worst = -1;
    let most = tolerance;
    for (let i = from + 1; i < to; i += 1) {
      const px = xs[i] ?? 0;
      const py = ys[i] ?? 0;
      const distance =
        length === 0
          ? Math.hypot(px - ax, py - ay)
          : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
      if (distance > most) {
        most = distance;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([from, worst], [worst, to]);
    }
  }
  return line.filter((_, i) => keep[i] === 1);
}

/** The farthest any vertex lies from the first, in metres (flat-earth, fine at this scale). */
export function st37Reach(path: readonly (readonly [number, number])[]): number {
  const first = path[0];
  if (!first) return 0;
  const kx = 111_320 * Math.cos((first[1] * Math.PI) / 180);
  let most = 0;
  for (const [lon, lat] of path) {
    const dx = (lon - first[0]) * kx;
    const dy = (lat - first[1]) * 110_574;
    most = Math.max(most, Math.hypot(dx, dy));
  }
  return most;
}

function inArea(p: readonly [number, number], area: St37Area): boolean {
  return p[0] >= area.west && p[0] <= area.east && p[1] >= area.south && p[1] <= area.north;
}

function licenceOf(value: unknown): string | null {
  const t = typeof value === 'string' ? value.trim() : null;
  return t && /^[0-9A-Z]{1,9}$/.test(t) ? t : null;
}

/** The layer a refused ST37 record is in (F-365-2). */
export type St37Layer = 'bottom' | 'surface' | 'path' | 'string';
/** Why an ST37 record is not read (F-365-2). */
export type St37Refusal =
  'uwi' | 'licence' | 'point' | 'repeated' | 'differs' | 'line' | 'mode' | 'fluid';
export interface St37Refused {
  layer: St37Layer;
  /** The record's position in its layer's file, from 1. */
  record: number;
  reason: St37Refusal;
}

/**
 * One row per well whose surface or bottom hole lies in the area. A well is the bottom-hole
 * record of a UWI; its surface location comes from its licence's surface hole, its status from
 * its production string (the most active when it has several, then the one with its own UWI),
 * its path from the drilled path of the same UWI. A record that cannot be read is listed in `refused`, by layer, position and
 * reason, never guessed; any refusal refuses the load (F-365-2, the rule of 2026-12-01). Every
 * record given counts, inside the area or not: the layers come already cut to what the load
 * asked for.
 */
export function buildSt37Wells(
  layers: St37Layers,
  area: St37Area,
  licences: ReadonlyMap<string, St37Licence> = new Map(),
): { wells: St37Well[]; refused: St37Refused[] } {
  const refused: St37Refused[] = [];
  const surfaceByLicence = new Map<string, [number, number]>();
  // A licence's ground elevation; null once two of its records give different ones: unknown,
  // never the first (F-365-2-R1-01).
  const groundByLicence = new Map<string, number | null>();
  for (const [i, f] of layers.surface.entries()) {
    const p = f.properties ?? {};
    const licence = licenceOf(p.Well_Licence_Number);
    const at = point(p.SH_Actual_Longitude, p.SH_Actual_Latitude) ?? pointOf(f);
    if (!licence || !at) {
      refused.push({ layer: 'surface', record: i + 1, reason: !licence ? 'licence' : 'point' });
      continue;
    }
    const before = surfaceByLicence.get(licence);
    if (before && (before[0] !== at[0] || before[1] !== at[1])) {
      refused.push({ layer: 'surface', record: i + 1, reason: 'differs' });
      continue;
    }
    if (!before) surfaceByLicence.set(licence, at);
    const ground = wellElevation(p.Ground_Elevation);
    if (ground !== null) {
      const known = groundByLicence.get(licence);
      if (known === undefined) groundByLicence.set(licence, ground);
      else if (known !== ground) groundByLicence.set(licence, null);
    }
  }

  const pathByUwi = new Map<string, [number, number][]>();
  interface Deep {
    line: [number, number, number][];
    surveyed: boolean | null;
    kb: number | null;
  }
  const deepByUwi = new Map<string, Deep>();
  const pathSeen = new Set<string>();
  for (const [i, f] of layers.paths.entries()) {
    // The UWI joins the path to its well: in one of the AER's forms, or the record is not read.
    const uwi = st37Uwi(f.properties?.UWI_Label);
    if (!uwi || !pathReadable(f) || pathSeen.has(uwi)) {
      const reason = !uwi ? 'uwi' : pathSeen.has(uwi) ? 'repeated' : 'line';
      refused.push({ layer: 'path', record: i + 1, reason });
      continue;
    }
    pathSeen.add(uwi);
    const line = lineOf(f);
    if (line) pathByUwi.set(uwi, line);
    const deep = line3dOf(f);
    if (deep) {
      const source = text(f.properties?.Well_Geometry_Source, 15)?.toLowerCase();
      deepByUwi.set(uwi, {
        line: deep,
        surveyed: source === 'surveyed' ? true : source === 'calculated' ? false : null,
        kb: wellElevation(f.properties?.Kelly_Bushing_Elevation),
      });
    }
  }

  interface Strung {
    /** Whether the string's own UWI is its well's. */
    own: boolean;
    mode: string | null;
    type: string | null;
    fluid: string | null;
    pool: number | null;
    field: number | null;
  }
  const stringsByUwi = new Map<string, Strung[]>();
  for (const [i, f] of layers.strings.entries()) {
    const p = f.properties ?? {};
    const own = st37Uwi(p.Prod_String_UWI);
    // A well's strings differ in the event of their own UWI; `Well_UWI` names the well they share.
    // A file that gives none is joined by the string's own UWI (F-526-R1-01).
    const uwi = own && (p.Well_UWI == null ? own : st37Uwi(p.Well_UWI));
    // A mode or a fluid in neither form, a blank too (the AER writes Not Applicable for none),
    // is not read as "no status": a changed or renamed column would pass unseen (F-526).
    const mode = st37Mode(p.Status_Mode);
    const fluid = st37Fluid(p.Status_Fluid);
    if (uwi === null || mode === null || fluid === null) {
      const reason = uwi === null ? 'uwi' : mode === null ? 'mode' : 'fluid';
      refused.push({ layer: 'string', record: i + 1, reason });
      continue;
    }
    const pool =
      typeof p.Pool_Code === 'number' && Number.isInteger(p.Pool_Code) ? p.Pool_Code : null;
    const field =
      typeof p.Field_Code === 'number' && Number.isInteger(p.Field_Code) && p.Field_Code >= 0
        ? p.Field_Code
        : null;
    const list = stringsByUwi.get(uwi) ?? [];
    list.push({
      own: own === uwi,
      mode,
      type: words(p.Status_Type, 60),
      fluid: words(fluid, 60),
      pool,
      field,
    });
    stringsByUwi.set(uwi, list);
  }

  const wells: St37Well[] = [];
  const seen = new Set<string>();
  for (const [i, f] of layers.bottom.entries()) {
    const p = f.properties ?? {};
    const uwi = st37Uwi(p.Well_UWI);
    const licence = licenceOf(p.Well_Licence_Number);
    const bottom = point(p.BH_Longitude, p.BH_Latitude) ?? pointOf(f);
    const reason: St37Refusal | null = !uwi
      ? 'uwi'
      : seen.has(uwi)
        ? 'repeated'
        : !licence
          ? 'licence'
          : !bottom
            ? 'point'
            : null;
    if (uwi) seen.add(uwi);
    if (reason !== null || !uwi || !licence || !bottom) {
      refused.push({ layer: 'bottom', record: i + 1, reason: reason ?? 'uwi' });
      continue;
    }
    const line = pathByUwi.get(uwi) ?? null;
    const surface = surfaceByLicence.get(licence) ?? line?.[0] ?? bottom;
    if (!inArea(surface, area) && !inArea(bottom, area)) continue;

    const licenceStatus = text(p.Licence_Status, 20);
    const spudDate = st37Date(p.Spud_Date);
    const finalDrillDate = st37Date(p.Final_Drill_Date);
    const classify = (s: Strung | null) =>
      st37StatusClass({
        licenceStatus,
        spudDate,
        finalDrillDate,
        mode: s?.mode ?? null,
        type: s?.type ?? null,
      });
    let chosen: Strung | null = null;
    let statusClass = classify(null);
    for (const s of stringsByUwi.get(uwi) ?? []) {
      const c = classify(s);
      const by = CLASS_RANK[c] - CLASS_RANK[statusClass];
      // Among equals the string with the well's own UWI, so the file's order does not decide.
      if (chosen === null || by < 0 || (by === 0 && s.own && !chosen.own)) {
        chosen = s;
        statusClass = c;
      }
    }
    // Strings in different pools: its production is counted by well, so none of them is its pool.
    const onePool = new Set((stringsByUwi.get(uwi) ?? []).map((s) => s.pool)).size <= 1;

    wells.push({
      uwi,
      licenceNumber: licence,
      wellName: text(p.Well_Name, 60),
      licensee: text(p.Licensee, 100),
      licenceStatus,
      statusClass,
      statusFluid: chosen?.fluid ?? null,
      statusMode: chosen?.mode ?? null,
      statusType: chosen?.type ?? null,
      poolCode: onePool ? (chosen?.pool ?? null) : null,
      fieldCode: chosen?.field ?? null,
      spudDate,
      finalDrillDate,
      totalDepthM: positive(p.Final_Total_Depth),
      trueVerticalDepthM: positive(p.Max_True_Vertical_Depth),
      surface,
      bottom,
      path: line && st37Reach(line) >= ST37_MIN_REACH_M ? line : null,
      path3d: deepByUwi.get(uwi)?.line ?? null,
      pathSurveyed: deepByUwi.get(uwi)?.surveyed ?? null,
      kbElevationM: wellElevation(p.Kelly_Bushing_Elevation) ?? deepByUwi.get(uwi)?.kb ?? null,
      groundElevationM: wellElevation(p.Ground_Elevation) ?? groundByLicence.get(licence) ?? null,
      licenceDate: licences.get(licence)?.licenceDate ?? null,
      plannedOperation: licences.get(licence)?.operation ?? null,
      plannedFormation: licences.get(licence)?.formation ?? null,
      plannedDepthM: licences.get(licence)?.depthM ?? null,
      plannedBottom: null,
    });
  }
  return { wells, refused };
}

/** Why a line of ST103's field and pool list is not read (F-365-1). */
export type FieldPoolRefusal = 'cells' | 'field' | 'pool' | 'member' | 'long' | 'differs';

/**
 * A pool the AER says produces from several pools at once, its volumes reported as one (F-569): by its
 * name, "COMMINGLED POOL 001", "COMMINGLED MFP9501" or "TEMP COMMINGLED CODE". A multi-field pool
 * ("MFP8524 CARDIUM") is one pool over several fields, not a commingled one.
 */
export const isCommingledPool = (name: string | null): boolean =>
  name !== null && /\bCOMMINGLED\b/i.test(name);

/** The AER's fields and pools by their codes (ST103's field and pool list). */
export interface St37FieldPools {
  fields: Map<number, string>;
  /** Each pool once, the first line of the list that names it. */
  pools: { fieldCode: number; poolCode: number; name: string }[];
  /**
   * The pools a commingled pool brings together, by their geological names, each once and in file
   * order (F-569). A commingled pool the list gives none for has no entry: they are not known.
   */
  members: { fieldCode: number; poolCode: number; name: string }[];
  /**
   * Lines not read, by their line number in the file (the header is line 1) and why, in file
   * order (F-365-1): never their contents. Any refuses the load.
   */
  refused: { line: number; reason: FieldPoolRefusal }[];
}

/** The longest field or pool name kept (the columns' limit); a longer one is refused, never cut. */
const FIELD_POOL_NAME_MAX = 60;

/**
 * Reads ST103's `FieldPoolList.txt` (F-256): tab-separated, a header line naming "Field Name",
 * "Production Pool Name", "Field Code", "Production Pool Code", "Geological Pool Code" and
 * "Geological Pool Name". A pool is a field code and a
 * pool code together: the same pool code is used in many fields.
 *
 * Every line is read or refused (F-365-1; the owner, 2026-12-01 and 2026-12-02): `cells`, a line
 * with more or fewer cells than the header (an extra tab would shift its codes); `field`, a field
 * code that is not 1 to 9 digits, or no field name; `pool`, a pool code without a pool name or
 * the reverse, or a pool code that is not 1 to 9 digits (a line with neither is a field with no
 * pool); `member`, a geological pool's code without its name or the reverse, a code that is not 1 to 9
 * digits, one on a line that names no pool, or a commingled pool named with one on one line and without
 * on another, which would leave its list short unseen (F-569); `long`, a name over 60 characters; `differs`, a field, or a field's pool, named
 * otherwise than on an earlier line. Only an empty line is passed over (the file ends with one).
 */
export function st37FieldPools(file: string): St37FieldPools {
  const lines = file.split('\n').map((line) => line.replace(/\r$/, ''));
  const header = (lines.shift() ?? '').replace(/^\uFEFF/, '').split('\t');
  const at = (name: string) => header.findIndex((h) => h.trim() === name);
  const columns = {
    field: at('Field Name'),
    pool: at('Production Pool Name'),
    fieldCode: at('Field Code'),
    poolCode: at('Production Pool Code'),
    memberCode: at('Geological Pool Code'),
    member: at('Geological Pool Name'),
  };
  const missing = Object.entries(columns).find(([, index]) => index < 0);
  if (missing) throw new Error(`The field and pool list has no "${missing[0]}" column.`);
  const code = (value: string | undefined) => {
    const t = (value ?? '').trim();
    return /^\d{1,9}$/.test(t) ? Number(t) : null;
  };
  /** A name as kept: trimmed, inner white space one space; '' for none. */
  const name = (value: string | undefined) => {
    const t = (value ?? '').trim().replace(/\s+/g, ' ');
    return t.toLowerCase() === 'not applicable' ? '' : t;
  };
  const fields = new Map<number, string>();
  const pools: St37FieldPools['pools'] = [];
  const poolNames = new Map<string, string>();
  const members: St37FieldPools['members'] = [];
  const memberKeys = new Set<string>();
  /** Whether a commingled pool's lines name its pools: all of them do, or none. */
  const namesMembers = new Map<string, boolean>();
  const refused: St37FieldPools['refused'] = [];
  for (const [i, line] of lines.entries()) {
    if (line === '') continue;
    const refuse = (reason: FieldPoolRefusal) => refused.push({ line: i + 2, reason });
    const cells = line.split('\t');
    if (cells.length !== header.length) {
      refuse('cells');
      continue;
    }
    const fieldCode = code(cells[columns.fieldCode]);
    const fieldName = name(cells[columns.field]);
    if (fieldCode === null || fieldName === '') {
      refuse('field');
      continue;
    }
    const rawPoolCode = (cells[columns.poolCode] ?? '').trim();
    const poolCode = code(rawPoolCode);
    const poolName = name(cells[columns.pool]);
    if ((rawPoolCode === '') !== (poolName === '') || (rawPoolCode !== '' && poolCode === null)) {
      refuse('pool');
      continue;
    }
    const rawMemberCode = (cells[columns.memberCode] ?? '').trim();
    const memberName = name(cells[columns.member]);
    if (
      (rawMemberCode === '') !== (memberName === '') ||
      (rawMemberCode !== '' && (code(rawMemberCode) === null || poolCode === null))
    ) {
      refuse('member');
      continue;
    }
    if ([fieldName, poolName, memberName].some((n) => n.length > FIELD_POOL_NAME_MAX)) {
      refuse('long');
      continue;
    }
    const known = fields.get(fieldCode);
    const key = `${String(fieldCode)}:${String(poolCode)}`;
    const knownPool = poolNames.get(key);
    if (
      (known !== undefined && known !== fieldName) ||
      (poolCode !== null && knownPool !== undefined && knownPool !== poolName)
    ) {
      refuse('differs');
      continue;
    }
    if (known === undefined) fields.set(fieldCode, fieldName);
    if (poolCode === null) continue;
    if (isCommingledPool(poolName)) {
      const named = memberName !== '';
      if ((namesMembers.get(key) ?? named) !== named) {
        refuse('member');
        continue;
      }
      namesMembers.set(key, named);
      const memberKey = `${key}:${memberName}`;
      if (named && !memberKeys.has(memberKey)) {
        memberKeys.add(memberKey);
        members.push({ fieldCode, poolCode, name: memberName });
      }
    }
    if (knownPool !== undefined) continue;
    poolNames.set(key, poolName);
    pools.push({ fieldCode, poolCode, name: poolName });
  }
  return { fields, pools, members, refused };
}

/**
 * One formation loaded whole (F-252, docs/FEATURES_OIL_GAS.md): which wells belong to it. A
 * well belongs when one of its production strings is in one of the formation's pools (the AER's
 * pool code is a four-digit formation code followed by the pool's number: ST103, read
 * 2026-11-20), or when its licence aims at the formation (Petrinex's public Well Licence file,
 * its "ProjectedFormation"), which is the only way to tell for a well not yet drilled.
 */
export interface St37Formation {
  key: string;
  name: string;
  /** The pool codes of the formation, first and last, as ST37 writes them (numbers). */
  poolFrom: number;
  poolTo: number;
  /** The formation as Petrinex's Well Licence file names it. */
  petrinexFormation: string;
}

export const ST37_FORMATIONS: Record<string, St37Formation> = {
  // The AER's formation codes 7280 to 7288 (ST103's formation list, read 2026-11-20).
  duvernay: {
    key: 'duvernay',
    name: 'Duvernay',
    poolFrom: 728000,
    poolTo: 728899,
    petrinexFormation: 'DUVERNAY FM',
  },
};

/** What a licence planned, from Petrinex's Well Licence file. */
export interface St37Licence {
  licenceDate: string | null;
  operation: string | null;
  formation: string | null;
  depthM: number | null;
}

/** One line of a CSV file as its fields (quotes doubled inside quoted fields). */
export function st37CsvFields(line: string): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line.charAt(i);
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (line.charAt(i + 1) === '"') {
        field += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(field);
      field = '';
    } else field += ch;
  }
  out.push(field);
  return out;
}

/** DUVERNAY FM → Duvernay Fm: a formation's name as Petrinex writes it, in title case. */
function titleCase(value: unknown): string | null {
  const t = text(value, 60);
  if (t === null) return null;
  return t
    .toLowerCase()
    .replace(
      /(^|[\s(/-])([a-z])/g,
      (_, before: string, letter: string) => before + letter.toUpperCase(),
    );
}

/**
 * The licences aimed at a formation, from Petrinex's Well Licence file (CSV, one line a
 * licence): every well licence whose projected formation is the formation's and which was not
 * cancelled, by licence number. Throws when the file is not the one expected.
 */
export function st37FormationLicences(
  csv: string,
  formation: St37Formation,
): Map<string, St37Licence> {
  const lines = csv.split(/\r?\n/);
  const head = lines[0] ?? '';
  const header = st37CsvFields(head.charCodeAt(0) === 0xfeff ? head.slice(1) : head);
  const column = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`Petrinex's Well Licence file has no ${name} column`);
    return i;
  };
  const cType = column('LicenceType');
  const cNumber = column('LicenceNumber');
  const cIssued = column('LicenceIssueDate');
  const cStatus = column('LicenceStatus');
  const cOperation = column('DrillingOperationType');
  const cProjected = column('ProjectedFormation');
  const cDepth = column('ProjectedTotalDepth');
  const out = new Map<string, St37Licence>();
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    // A cheap test first: the file has half a million lines.
    if (!line?.includes(formation.petrinexFormation)) continue;
    const f = st37CsvFields(line);
    if (f[cType] !== 'WELL' || (f[cProjected] ?? '').trim() !== formation.petrinexFormation) {
      continue;
    }
    if ((f[cStatus] ?? '').trim().toLowerCase() === 'cancelled') continue;
    const licence = licenceOf(f[cNumber]);
    if (!licence) continue;
    out.set(licence, {
      licenceDate: st37Date(f[cIssued]),
      operation: words(f[cOperation], 20),
      formation: titleCase(f[cProjected]),
      depthM: (f[cDepth] ?? '').trim() === '' ? null : positive(Number(f[cDepth])),
    });
  }
  return out;
}

/** A legal subdivision of the Alberta Township System. */
export interface St37Lsd {
  meridian: number;
  range: number;
  township: number;
  section: number;
  lsd: number;
}

/** The legal subdivision written in a UWI (00/01-29-049-26W4/0: LSD 1 of 29-049-26W4), or null. */
export function st37UwiLsd(uwi: string): St37Lsd | null {
  const m = /^[0-9A-Z]{2}\/(\d{2})-(\d{2})-(\d{3})-(\d{2})W([4-6])\/[0-9A-Z]$/.exec(uwi);
  if (!m) return null;
  const [lsd, section, township, range, meridian] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  if (lsd < 1 || lsd > 16 || section < 1 || section > 36) return null;
  if (township < 1 || township > 126 || range < 1 || range > 34) return null;
  return { meridian, range, township, section, lsd };
}

export function st37LsdKey(s: St37Lsd): string {
  return [s.meridian, s.range, s.township, s.section, s.lsd].map(String).join('-');
}

/** A planned line shorter than this is not drawn: the well ends about where it starts. */
export const ST37_MIN_PLAN_M = 300;

/**
 * Whether a well gets a planned line: licensed or being drilled, no drilled path yet, its
 * bottom hole still given at its surface location, and not licensed as a vertical well.
 */
export function st37NeedsPlan(well: St37Well): boolean {
  return (
    (well.statusClass === 'licensed' || well.statusClass === 'drilling') &&
    well.path === null &&
    well.plannedOperation !== 'Vertical' &&
    st37Reach([well.surface, well.bottom]) < ST37_MIN_REACH_M &&
    st37UwiLsd(well.uwi) !== null
  );
}

/**
 * The centre of each legal subdivision in the township grid's answer (GeoJSON from the
 * province's service, fields M, RGE, TWP, SEC, LS): the middle of its largest ring's box, by
 * `st37LsdKey`. Good to a few tens of metres, enough for a line that only shows a plan.
 */
export function st37LsdCentres(body: unknown): Map<string, [number, number]> {
  const features =
    typeof body === 'object' &&
    body !== null &&
    Array.isArray((body as { features?: unknown }).features)
      ? (body as { features: unknown[] }).features
      : null;
  if (features === null) throw new Error('township grid answer malformed');
  const out = new Map<string, [number, number]>();
  const size = new Map<string, number>();
  for (const feature of features) {
    const f = feature as {
      properties?: Record<string, unknown> | null;
      geometry?: { type?: string; coordinates?: unknown } | null;
    } | null;
    const p = f?.properties ?? {};
    const key = [p.M, p.RGE, p.TWP, p.SEC, p.LS].map((n) => String(Number(n))).join('-');
    const g = f?.geometry;
    const polygons =
      g?.type === 'Polygon'
        ? [g.coordinates as unknown[]]
        : g?.type === 'MultiPolygon'
          ? (g.coordinates as unknown[][])
          : [];
    for (const polygon of polygons) {
      const ring = Array.isArray(polygon) ? polygon[0] : null;
      if (!Array.isArray(ring) || ring.length < 4) continue;
      let west = Infinity;
      let east = -Infinity;
      let south = Infinity;
      let north = -Infinity;
      for (const vertex of ring as unknown[]) {
        if (!Array.isArray(vertex)) continue;
        const [lon, lat] = vertex as unknown[];
        if (typeof lon !== 'number' || typeof lat !== 'number') continue;
        west = Math.min(west, lon);
        east = Math.max(east, lon);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
      }
      const centre = point((west + east) / 2, (south + north) / 2);
      const area = (east - west) * (north - south);
      if (centre && area > (size.get(key) ?? 0)) {
        out.set(key, centre);
        size.set(key, area);
      }
    }
  }
  return out;
}

/**
 * Sets the planned bottom hole of each well that needs one (`st37NeedsPlan`) from the centres
 * of the subdivisions in their UWIs; a well whose subdivision was not found, or lies less than
 * 300 m from its surface hole, gets none. Returns how many were set.
 */
export function st37PlanBottoms(
  wells: St37Well[],
  centres: ReadonlyMap<string, [number, number]>,
): number {
  let planned = 0;
  for (const well of wells) {
    if (!st37NeedsPlan(well)) continue;
    const lsd = st37UwiLsd(well.uwi);
    const centre = lsd ? centres.get(st37LsdKey(lsd)) : undefined;
    if (!centre || st37Reach([well.surface, centre]) < ST37_MIN_PLAN_M) continue;
    well.plannedBottom = centre;
    planned += 1;
  }
  return planned;
}
