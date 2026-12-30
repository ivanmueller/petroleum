/**
 * Crown land sales (F-242, docs/FEATURES_OIL_GAS.md): Alberta Energy and Minerals' public
 * offerings of petroleum and natural gas rights. Each sale has a notice (its parcels: contract
 * number, hectares, land, rights) and, after the sale, results (status, bonus, price per
 * hectare, buyers), both as XML on the department's page
 * (content2.energy.alberta.ca/petroleum-and-natural-gas-tenure-public-offerings-and-results).
 * A parcel's land is a list of keys on the Alberta Township System, placed here on the
 * province's grid of sections.
 *
 * Kept free of imports and of TypeScript-only syntax, so the manual loader
 * (scripts/load-land-sales.js) can run it with Node's type stripping.
 */

/** A part of a section, as fractions of it: west to east (u) and south to north (v). */
export interface SectionPart {
  meridian: number;
  range: number;
  township: number;
  section: number;
  /** [u0, v0, u1, v1], each from 0 to 1. */
  rect: [number, number, number, number];
  /** The legal subdivision named, 1 to 16; null for a whole, half or quarter section. */
  lsd: number | null;
  /** The half or quarter named (of the section, or of the legal subdivision); '' for none. */
  part: string;
}

type Rect = [number, number, number, number];

/** A quarter (NE) or a half (N) of a rectangle; null for anything else. */
function partOf([u0, v0, u1, v1]: Rect, part: string): Rect | null {
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  switch (part) {
    case '':
      return [u0, v0, u1, v1];
    case 'N':
      return [u0, vm, u1, v1];
    case 'S':
      return [u0, v0, u1, vm];
    case 'E':
      return [um, v0, u1, v1];
    case 'W':
      return [u0, v0, um, v1];
    case 'NE':
      return [um, vm, u1, v1];
    case 'NW':
      return [u0, vm, um, v1];
    case 'SE':
      return [um, v0, u1, vm];
    case 'SW':
      return [u0, v0, um, vm];
    default:
      return null;
  }
}

/**
 * A legal subdivision's place in its section. The sixteen are numbered from the south-east
 * corner, west along the bottom row, then back east along the next, and so on north.
 */
function lsdRect(lsd: number): Rect | null {
  if (!Number.isInteger(lsd) || lsd < 1 || lsd > 16) return null;
  const row = Math.floor((lsd - 1) / 4);
  const along = (lsd - 1) % 4;
  const column = row % 2 === 0 ? 3 - along : along;
  return [column / 4, row / 4, (column + 1) / 4, (row + 1) / 4];
}

/**
 * A land key of a sale notice: meridian (1 digit), range (2), township (3), section (2), then
 * nothing (the whole section), a legal subdivision (2 digits), a quarter or half (NE, N), or a
 * legal subdivision and a quarter or half of it. `41203424` is section 24-034-12W4;
 * `4140133301` is LSD 01 of section 33-013-14W4; `40303921SW` is the south-west quarter of
 * section 21-039-03W4. Null when it is not in that form.
 */
export function landKeyPart(key: string): SectionPart | null {
  const m = /^([4-6])(\d{2})(\d{3})(\d{2})(\d{2})?([NSEW]{1,2})?$/.exec(key.trim());
  if (!m) return null;
  const [, meridian, range, township, section, lsd, part] = m;
  const sec = Number(section);
  if (sec < 1 || sec > 36) return null;
  const base: Rect | null = lsd === undefined ? [0, 0, 1, 1] : lsdRect(Number(lsd));
  const rect = base ? partOf(base, part ?? '') : null;
  if (!rect) return null;
  return {
    meridian: Number(meridian),
    range: Number(range),
    township: Number(township),
    section: sec,
    rect,
    lsd: lsd === undefined ? null : Number(lsd),
    part: part ?? '',
  };
}

const LAND_KEY = /^([4-6])(\d{2})(\d{3})(\d{2})(\d{2})?([NSEW]{1,2})?$/;

/**
 * A land key for reading, as land is usually written (F-265): `50103806` is `6-38-1-W5`,
 * `50103718NE` is `NE-18-37-1-W5`, `4140133301` is `LSD 1-33-13-14-W4`, and a part of a legal
 * subdivision `NE of LSD 1-33-13-14-W4`. Null when the key is not in the notices' form.
 */
export function landKeyText(key: string): string | null {
  const m = LAND_KEY.exec(key.trim());
  if (!m) return null;
  const [, meridian, range, township, section, lsd, part] = m;
  const place = `${String(Number(section))}-${String(Number(township))}-${String(Number(range))}-W${String(meridian)}`;
  if (lsd !== undefined) {
    const within = `LSD ${String(Number(lsd))}-${place}`;
    return part ? `${part} of ${within}` : within;
  }
  return part ? `${part}-${place}` : place;
}

/** The township a land key lies in, as meridian, range and township: `5-01-037`; or null. */
export function landKeyTownship(key: string): string | null {
  const m = LAND_KEY.exec(key.trim());
  return m ? `${String(m[1])}-${String(m[2])}-${String(m[3])}` : null;
}

/**
 * The township a parcel is filed under, as meridian, range and township (F-276): the lowest
 * among those its land keys lie in, `5-07-045` before `5-08-044`. It is the `MRT` the
 * department's results give each parcel (the same for every one of the 239 parcels of four
 * sales compared on 2026-11-22), worked out here so a parcel not sold yet has it too. Null
 * when no key is in the notices' form.
 */
export function landKeysTownship(keys: readonly string[]): string | null {
  let lowest: string | null = null;
  for (const key of keys) {
    const township = landKeyTownship(key);
    if (township !== null && (lowest === null || township < lowest)) lowest = township;
  }
  return lowest;
}

/** How a section is looked up: `5-06-042-25` for section 25-042-06W5. */
export function sectionKey(p: {
  meridian: number;
  range: number;
  township: number;
  section: number;
}): string {
  return `${String(p.meridian)}-${String(p.range)}-${String(p.township)}-${String(p.section)}`;
}

/** A section's four corners: south-west, south-east, north-east, north-west. */
export type SectionCorners = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

/** The four corners of a section's outline (its points farthest to each diagonal); or null. */
export function sectionCorners(ring: unknown): SectionCorners | null {
  if (!Array.isArray(ring) || ring.length < 4) return null;
  let sw: [number, number] | null = null;
  let se: [number, number] | null = null;
  let ne: [number, number] | null = null;
  let nw: [number, number] | null = null;
  // A degree of longitude is about 0.6 of a degree of latitude here: weighed so the corners
  // are those of the square on the ground.
  const k = 0.6;
  for (const point of ring) {
    if (!Array.isArray(point)) return null;
    const [x, y] = point as unknown[];
    if (typeof x !== 'number' || typeof y !== 'number') return null;
    const sum = x * k + y;
    const diff = x * k - y;
    if (sw === null || sum < sw[0] * k + sw[1]) sw = [x, y];
    if (ne === null || sum > ne[0] * k + ne[1]) ne = [x, y];
    if (se === null || diff > se[0] * k - se[1]) se = [x, y];
    if (nw === null || diff < nw[0] * k - nw[1]) nw = [x, y];
  }
  return sw && se && ne && nw ? [sw, se, ne, nw] : null;
}

/** Half the smallest twice-area a ring of five-decimal points can enclose (F-363-D1-02). */
const MIN_TWICE_AREA = 0.5e-10;

/**
 * Twice the area a closed ring encloses (shoelace), signed: positive when it runs
 * counter-clockwise (east, then north). Measured from the first point so the sums stay small.
 */
export function ringTwiceArea(points: readonly (readonly [number, number])[]): number {
  const first = points.at(0);
  if (first === undefined) return 0;
  let twiceArea = 0;
  let [x0, y0] = first;
  for (const [x1, y1] of points.slice(1)) {
    twiceArea += (x0 - first[0]) * (y1 - first[1]) - (x1 - first[0]) * (y0 - first[1]);
    [x0, y0] = [x1, y1];
  }
  return twiceArea;
}

/**
 * Whether a ring encloses an area at the grid's precision (F-363-D1-02, R1-02). The grid is asked
 * for five decimals, so the smallest area a ring of its points can enclose is half a step of
 * 0.00001 squared, 5e-11 (twice: 1e-10); less is no area, whatever rounding left.
 */
export function ringHasArea(points: readonly (readonly [number, number])[]): boolean {
  return Math.abs(ringTwiceArea(points)) >= MIN_TWICE_AREA;
}

/** Why a section's outline from the grid is not read (F-363). */
export type SectionUnreadable = 'pieces' | 'holes' | 'no-area' | 'not-readable';

/** A section's outline as the grid answers it, and its four corners (F-364). */
export interface SectionOutline {
  corners: SectionCorners;
  /** The outer ring, closed, as the grid gave it. */
  ring: [number, number][];
}

/**
 * A section's outline from the grid's GeoJSON geometry (F-363, F-364), or why it is not read:
 * `pieces` for a section answered in several separate pieces (their corners together would
 * enclose land between the pieces that is not in the section, F-363-D1-01); `holes` for an
 * outline with land cut out of it (a part of the section placed by its corners could lie in the
 * hole, F-363-R1-01); `no-area` for an outer ring that is not closed, has fewer than three
 * distinct points or encloses no area, or whose four corners enclose none, counter-clockwise
 * (F-363-D1-02, R1-02); `not-readable` for anything else. A multipolygon of one piece is that
 * piece. A legal subdivision's outline is read by the same rules.
 */
export function readSectionOutline(geometry: unknown): SectionOutline | SectionUnreadable {
  if (typeof geometry !== 'object' || geometry === null) return 'not-readable';
  const { type, coordinates } = geometry as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(coordinates)) return 'not-readable';
  let polygon: unknown;
  if (type === 'Polygon') polygon = coordinates;
  else if (type === 'MultiPolygon') {
    if (coordinates.length > 1) return 'pieces';
    polygon = coordinates[0];
  } else return 'not-readable';
  if (!Array.isArray(polygon) || !Array.isArray(polygon[0])) return 'not-readable';
  if (polygon.length > 1) return 'holes';
  const ring: unknown[] = polygon[0];
  const points: [number, number][] = [];
  for (const point of ring) {
    if (!Array.isArray(point) || point.length < 2) return 'not-readable';
    const [x, y] = point as unknown[];
    if (typeof x !== 'number' || typeof y !== 'number') return 'not-readable';
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 'not-readable';
    points.push([x, y]);
  }
  const first = points.at(0);
  const last = points.at(-1);
  if (first === undefined || last === undefined) return 'no-area';
  if (first[0] !== last[0] || first[1] !== last[1]) return 'no-area';
  if (new Set(points.map(([x, y]) => `${String(x)},${String(y)}`)).size < 3) return 'no-area';
  if (!ringHasArea(points)) return 'no-area';
  const corners = sectionCorners(points);
  if (!corners) return 'not-readable';
  // The four corners, south-west, south-east, north-east, north-west, run counter-clockwise
  // around an area: a narrow diagonal outline can give two corners twice (R1-02).
  if (ringTwiceArea([...corners, corners[0]]) < MIN_TWICE_AREA) return 'no-area';
  return { corners, ring: points };
}

/** A section's four corners from the grid's GeoJSON geometry, or why it is not read (F-363). */
export function readSectionGeometry(geometry: unknown): SectionCorners | SectionUnreadable {
  const read = readSectionOutline(geometry);
  return typeof read === 'string' ? read : read.corners;
}

/** One square mile in square metres: a section as surveyed, before road allowances (F-364). */
export const SECTION_NOMINAL_AREA = 2_589_988;
/** A section smaller than this share of a nominal one is placed from its subdivisions. */
export const SECTION_LEAST_SHARE = 0.9;
/** The smallest legal subdivision at least this share of the largest, or the section is uneven. */
export const LSD_LEAST_SHARE = 0.95;
/** How far an area may differ from the one it is compared with (1%). */
export const AREA_TOLERANCE = 0.01;

/**
 * What the grid counts of one section's legal subdivisions (F-364), from its statistics: how
 * many, the lowest and highest number and their sum, the smallest and largest one's area and
 * their summed area (the grid's own area, square metres).
 */
export interface SectionInventory {
  count: number;
  lowest: number;
  highest: number;
  numberSum: number;
  smallest: number;
  largest: number;
  area: number;
}

function within(a: number, b: number): boolean {
  return Math.abs(a - b) <= AREA_TOLERANCE * Math.abs(b);
}

/**
 * Whether a section may be placed by its four corners, as sixteen equal legal subdivisions
 * (F-364, F-364-D1-01): only when the grid counts sixteen of them, numbered 1 to 16, the smallest
 * at least `LSD_LEAST_SHARE` of the largest, together within 1% of the section's own area; the
 * section at least `SECTION_LEAST_SHARE` of a nominal one; and its outline within 1% of the
 * area of its four corners' quadrilateral (an L shape, a cut corner). Every other section is
 * placed from the grid's own legal subdivisions. `area` is the section's area as the grid gives
 * it, square metres; `inventory` undefined when the grid's count is not known.
 *
 * The tolerance (the owner, 2026-12-02, F-364-R1-01): counts and areas cannot show where a
 * section's inner lines run, so a section placed by its corners is exact to within 25 metres of
 * the grid's own subdivision outlines, not to the metre. Measured on 1,800 sections so placed, in
 * three areas of the province: half within 1 to 8 m, the farthest 22 m. A parcel on one is not
 * marked inexact for that.
 */
export function placedByCorners(
  outline: SectionOutline,
  area: number,
  inventory: SectionInventory | undefined,
): boolean {
  if (inventory === undefined) return false;
  const { count, lowest, highest, numberSum, smallest, largest } = inventory;
  if (count !== 16 || lowest !== 1 || highest !== 16 || numberSum !== 136) return false;
  if (![area, smallest, largest, inventory.area].every((v) => Number.isFinite(v) && v > 0))
    return false;
  if (smallest < LSD_LEAST_SHARE * largest) return false;
  if (!within(inventory.area, area)) return false;
  if (area < SECTION_LEAST_SHARE * SECTION_NOMINAL_AREA) return false;
  const quadrilateral = ringTwiceArea([...outline.corners, outline.corners[0]]);
  return within(Math.abs(ringTwiceArea(outline.ring)), quadrilateral);
}

/**
 * A section placed from the grid's own legal subdivisions (F-364): its outline, and each legal
 * subdivision the grid has, by number, with its outline.
 */
export interface SectionSubdivided {
  outline: [number, number][];
  lsds: ReadonlyMap<number, [number, number][]>;
}

/** A section as `placeParcel` places it: by its four corners, or from its subdivisions. */
export type PlacedSection = SectionCorners | SectionSubdivided;

/** The outline of a part of a section, as a closed ring to five decimals (about a metre). */
export function sectionPartRing(corners: SectionCorners, rect: Rect): [number, number][] {
  const [sw, se, ne, nw] = corners;
  const at = (u: number, v: number): [number, number] => {
    const x = (1 - u) * (1 - v) * sw[0] + u * (1 - v) * se[0] + u * v * ne[0] + (1 - u) * v * nw[0];
    const y = (1 - u) * (1 - v) * sw[1] + u * (1 - v) * se[1] + u * v * ne[1] + (1 - u) * v * nw[1];
    return [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5];
  };
  const [u0, v0, u1, v1] = rect;
  const first = at(u0, v0);
  return [first, at(u1, v0), at(u1, v1), at(u0, v1), first];
}

/** The text between a tag's opening and closing, entities read; null when the tag is absent. */
function tag(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  if (!m) return null;
  const text = (m[1] ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return text === '' ? null : text;
}

function blocks(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map(
    (m) => m[1] ?? '',
  );
}

/** A decimal as text (`2296.32`), or null: money and areas are never read as floats. */
function decimal(text: string | null): string | null {
  return text !== null && /^\d{1,12}(\.\d{1,7})?$/.test(text) ? text : null;
}

export interface SaleNoticeParcel {
  /** The contract's number in its sale: A0001 (a lease), B0018 (a licence). */
  contractNo: string;
  contractType: string | null;
  region: string | null;
  hectares: string | null;
  /** The rights, as the province words the zones of agreements: "... FROM SURFACE TO ...". */
  zone: string | null;
  /** Every land key of the parcel, as published. */
  lands: string[];
  /** Whether any of its land is only a portion, or by metes and bounds. */
  portion: boolean;
  /**
   * The codes of the restrictions that apply to it (`SHA010301`), each once, as the notice
   * lists them with the contract; what each means is in the notice's addenda.
   */
  restrictions: string[];
  /** The codes of its deeper rights reversion zones (`D00004`), each once, in the notice's order. */
  reversionZones: string[];
  /**
   * The rights tract by tract, as the notice writes them (F-276): each tract's lines joined by
   * `; `, a wording kept once however many tracts share it, in the notice's order.
   */
  tractRights: string[];
  /** Which of its land each restriction covers, by code, as the notice's addenda list it. */
  conditionLands: ReadonlyMap<string, ConditionLand>;
}

/** The land keys one restriction covers on one parcel: whole, and only a portion of. */
export interface ConditionLand {
  land: string[];
  part: string[];
}

/** What a sale's notice says one restriction means (F-555). */
export interface SaleCondition {
  code: string;
  /** Its words, as published. */
  says: string;
  /** Its line on the surface, as published: "SURFACE ACCESS IS NOT PERMITTED". */
  access: string | null;
}

/** What a restriction's line on the surface comes to; null for words not known here, or none. */
export type SurfaceAccess = 'closed' | 'limited' | 'unaffected' | 'undecided';
export function surfaceAccess(access: string | null): SurfaceAccess | null {
  // The five wordings of the notices since 2003 (one read for each year, 2026-12-30).
  const m =
    /^SURFACE ACCESS (?:IS )?(?:(NOT PERMITTED)|(SUBJECT TO SPECIFIC RESTRICTIONS)|(NOT AFFECTED)|(HAS YET TO BE DETERMINED))\.?$/.exec(
      access ?? '',
    );
  if (!m) return null;
  if (m[1]) return 'closed';
  if (m[2]) return 'limited';
  return m[3] ? 'unaffected' : 'undecided';
}

/** At most this many tract wordings, and this many characters of them, are kept for a parcel. */
const TRACT_RIGHTS_MAX = 40;
const TRACT_RIGHTS_CHARS = 4000;

/** The codes among the values of a tag, each once, in order; anything not a code is left out. */
function codes(xml: string, name: string): string[] {
  const out: string[] = [];
  for (const block of blocks(xml, name)) {
    const code = block.trim();
    if (/^[A-Z0-9]{2,12}$/.test(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** The clauses as one zone: as many whole clauses as fit in the 1,000 characters kept. */
function zoneOf(clauses: readonly string[]): string | null {
  let zone = '';
  for (const clause of clauses) {
    const next = zone === '' ? clause : `${zone} ${clause}`;
    if (next.length > 1000) break;
    zone = next;
  }
  return zone === '' ? null : zone;
}

export interface SaleNotice {
  saleDate: string;
  parcels: SaleNoticeParcel[];
  /**
   * What each restriction means, by code. A code the addenda leave out, give no words for, or
   * give two different meanings has none here: nothing is guessed.
   */
  conditions: ReadonlyMap<string, SaleCondition>;
}

const CONDITION_CHARS = 8000;
const ACCESS_CHARS = 200;

/**
 * The addenda of a notice: each restriction's words, and the land it covers by contract. The
 * people they name as contacts are not read.
 */
function addendaOf(xml: string) {
  const conditions = new Map<string, SaleCondition>();
  const twice = new Set<string>();
  const lands = new Map<string, Map<string, ConditionLand>>();
  for (const detail of blocks(xml, 'RestrictionDetail')) {
    const code = tag(detail, 'RestrictionCode');
    if (!code || !/^[A-Z0-9]{2,12}$/.test(code)) continue;
    const says = tag(detail, 'RestrictionDescription');
    const access = tag(detail, 'SurfaceAccess');
    if (says && says.length <= CONDITION_CHARS && (access?.length ?? 0) <= ACCESS_CHARS) {
      const before = conditions.get(code);
      if (before && (before.says !== says || before.access !== access)) twice.add(code);
      conditions.set(code, { code, says, access });
    }
    for (const applies of blocks(detail, 'AppliesTo')) {
      const contractNo = tag(applies, 'ContractNo');
      if (!contractNo) continue;
      const byCode = lands.get(contractNo) ?? new Map<string, ConditionLand>();
      lands.set(contractNo, byCode);
      const covered = byCode.get(code) ?? { land: [], part: [] };
      byCode.set(code, covered);
      for (const land of blocks(applies, 'RestrictionLand')) {
        const key = tag(land, 'LandKey');
        if (!key) continue;
        const list =
          tag(land, 'Portion') || tag(land, 'MetesBoundsIndicator') ? covered.part : covered.land;
        if (!list.includes(key)) list.push(key);
      }
    }
  }
  for (const code of twice) conditions.delete(code);
  return { conditions, lands };
}

/**
 * A sale's notice (its PON file): each contract with its land and rights. Null when the file
 * is not a notice of petroleum and natural gas rights with a sale date.
 */
export function parseSaleNotice(xml: string): SaleNotice | null {
  if (!/<PublicOfferingNotice[\s>]/.test(xml)) return null;
  // The addenda repeat contract numbers and land for each restriction: not parcels.
  const [body = '', addenda = ''] = xml.split('<AddendaAndContacts>');
  const saleDate = tag(body, 'SaleDate');
  if (tag(body, 'MineralType') !== 'PETROLEUM AND NATURAL GAS') return null;
  if (!saleDate || !/^\d{4}-\d{2}-\d{2}$/.test(saleDate)) return null;
  const { conditions, lands: conditionLands } = addendaOf(addenda);
  const parcels: SaleNoticeParcel[] = [];
  for (const schedule of blocks(body, 'Schedule')) {
    const contractType = tag(schedule, 'ContractType');
    for (const region of blocks(schedule, 'Region')) {
      const regionName = tag(region, 'Name');
      for (const contract of blocks(region, 'Contract')) {
        const contractNo = tag(contract, 'ContractNo');
        if (!contractNo || !/^[A-Z]\d{4}$/.test(contractNo)) continue;
        const lands: string[] = [];
        let portion = false;
        for (const land of blocks(contract, 'Land')) {
          const key = tag(land, 'LandKey');
          if (key) lands.push(key);
          if (tag(land, 'Portion') || tag(land, 'MetesBoundsIndicator')) portion = true;
        }
        // A clause is a substance and its interval, written over one or more lines; the same
        // clause repeated for each tract is kept once. A clause that takes rights away is
        // marked on its line (`<Excepting>EXCEPTING</Excepting>`): it keeps that word, so it
        // is never read as rights given, and it stays with the clause it follows, so the same
        // clause with and without an exception are two (F-265).
        const clauses: string[] = [];
        // And the same lines tract by tract, as written: a line an entry, empty lines left out.
        const tractRights: string[] = [];
        let tractChars = 0;
        for (const description of blocks(contract, 'ZoneDescription')) {
          const written: string[] = [];
          let clause = '';
          const end = () => {
            if (clause !== '' && !clauses.includes(clause)) clauses.push(clause);
            clause = '';
          };
          for (const line of blocks(description, 'Line')) {
            const substance = tag(line, 'Substance');
            const excepting = tag(line, 'Excepting') !== null;
            if (substance && !excepting) end();
            const words = [
              excepting ? 'EXCEPTING' : null,
              substance,
              tag(line, 'Qualifier'),
              tag(line, 'ZoneName'),
            ]
              .filter((w): w is string => w !== null)
              .join(' ');
            if (words !== '') {
              clause = clause === '' ? words : `${clause} ${words}`;
              written.push(words);
            }
          }
          end();
          const tract = written.join('; ');
          if (
            tract !== '' &&
            !tractRights.includes(tract) &&
            tractRights.length < TRACT_RIGHTS_MAX &&
            tractChars + tract.length <= TRACT_RIGHTS_CHARS
          ) {
            tractRights.push(tract);
            tractChars += tract.length;
          }
        }
        parcels.push({
          contractNo,
          contractType,
          region: regionName,
          hectares: decimal(tag(contract, 'Hectares')),
          zone: zoneOf(clauses),
          lands,
          portion,
          restrictions: codes(contract, 'RestrictionCodeApplies'),
          reversionZones: codes(contract, 'DRRZDCode'),
          tractRights,
          conditionLands: conditionLands.get(contractNo) ?? new Map<string, ConditionLand>(),
        });
      }
    }
  }
  return { saleDate, parcels, conditions };
}

export interface SaleResultParcel {
  contractNo: string;
  /** ACCEPTED, NO OFFERS ... as published. */
  status: string;
  bonus: string | null;
  dollarsPerHectare: string | null;
  /** Each buyer with its share: "EXAMPLE LAND LTD. 100%". */
  buyers: string | null;
}

export interface SaleResults {
  saleDate: string;
  parcels: SaleResultParcel[];
}

/** A share as published (`100.0000000`) without its trailing zeros (`100`). */
function share(text: string | null): string | null {
  const value = decimal(text);
  return value === null ? null : value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

/**
 * A sale's results (its PSR file); null when the file is not results with a sale date. The date
 * is written `2026/11/04`, and in at least one of the department's files `2019-08-28` (seen
 * 2026-12-01, F-334): either, with the same mark twice.
 */
export function parseSaleResults(xml: string): SaleResults | null {
  const head =
    /<MineralType>\s*PETROLEUM AND NATURAL GAS\s*<SaleDate>\s*(\d{4})([/-])(\d{2})\2(\d{2})/.exec(
      xml,
    );
  if (!head) return null;
  const saleDate = `${String(head[1])}-${String(head[3])}-${String(head[4])}`;
  const parcels: SaleResultParcel[] = [];
  for (const parcel of blocks(xml, 'Parcel')) {
    const flag = tag(parcel, 'ContractFlag');
    const number = tag(parcel, 'ParcelNumber');
    const status = tag(parcel, 'Status');
    if (!flag || !number || !status || !/^[A-Z]$/.test(flag) || !/^\d{4}$/.test(number)) continue;
    const buyers = blocks(parcel, 'Clients')
      .map((client) => {
        const name = tag(client, 'ClientName');
        const percent = share(tag(client, 'Percentage'));
        return name ? `${name}${percent ? ` ${percent}%` : ''}` : null;
      })
      .filter((b): b is string => b !== null);
    parcels.push({
      contractNo: `${flag}${number}`,
      status: status.slice(0, 40),
      bonus: decimal(tag(parcel, 'Bonus')),
      dollarsPerHectare: decimal(tag(parcel, 'DollarPerHectare')),
      buyers: buyers.length > 0 ? buyers.join('; ').slice(0, 2000) : null,
    });
  }
  return { saleDate, parcels };
}

/** The department's site, where each sale's notice and results are published. */
export const SALE_DOCUMENTS_SITE = 'https://content2.energy.alberta.ca';

/**
 * Whether a path is one of the department's links to a sale's notice or results as a PDF, as
 * its page writes them: `/download/?s=png&id=20260819PON&ft=.pdf`, with `&y=2015` for an
 * earlier year. Only such a path is ever kept, sent or made into a link (F-265).
 */
export function saleDocumentPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    /^\/download\/\?s=png&id=\d{8}(PON|PSR)&ft=\.(pdf|PDF)(&y=\d{4})?$/.test(path)
  );
}

/** A sale's documents as the department's page links them: paths on its site. */
export interface SaleDocumentLinks {
  notice?: string;
  results?: string;
}

/**
 * The notices and results a page of the department's site links to as PDF files, by sale date
 * (F-265): `{ '2026-08-19': { notice: '/download/?s=png&id=20260819PON&ft=.pdf', results } }`.
 * The paths as the page writes them (an earlier year's carry `&y=2015`, and some `.PDF`); a
 * link in any other form is left out.
 */
export function saleDocumentLinks(html: string): Record<string, SaleDocumentLinks> {
  const documents: Record<string, SaleDocumentLinks> = {};
  const link =
    /(\/download\/\?s=png&amp;id=(\d{4})(\d{2})(\d{2})(PON|PSR)&amp;ft=\.(?:pdf|PDF)(?:&amp;y=\d{4})?)['"]/g;
  for (const m of html.matchAll(link)) {
    const path = (m[1] ?? '').replace(/&amp;/g, '&');
    if (!saleDocumentPath(path)) continue;
    const date = `${String(m[2])}-${String(m[3])}-${String(m[4])}`;
    const sale = documents[date] ?? {};
    if (m[5] === 'PON') sale.notice = path;
    else sale.results = path;
    documents[date] = sale;
  }
  return documents;
}

/** A parcel placed on the grid: its shape, the box around it, and how much of it was placed. */
export interface PlacedParcel {
  /** A GeoJSON MultiPolygon's coordinates: one polygon for each piece of land. */
  shape: [number, number][][][];
  /** West, south, east, north. */
  bounds: [number, number, number, number];
  /** How many of its land keys were placed, of how many. */
  placed: number;
  of: number;
  /**
   * Whether a part of it was placed by working it out rather than from the grid's own outline:
   * a half or quarter of a legal subdivision of a section placed from its subdivisions (F-364).
   */
  approximate: boolean;
}

/** Whether rectangle `inner` lies in rectangle `outer` (fractions of a section, exact). */
function inside(inner: Rect, outer: Rect): boolean {
  return (
    inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3]
  );
}

/**
 * The rings of a land key on a section placed from its subdivisions (F-364), and whether they
 * were worked out: the whole section is its outline; a half, a quarter or a legal subdivision is
 * the grid's outline of each subdivision lying in it that the grid has (a quarter on a fragment is
 * the subdivisions it has); a half or quarter of a legal subdivision is placed on that
 * subdivision's four corners, worked out. Empty when the grid has none of it.
 */
function subdividedRings(
  section: SectionSubdivided,
  part: SectionPart,
): { rings: [number, number][][]; approximate: boolean } {
  if (part.lsd === null && part.part === '')
    return { rings: [section.outline], approximate: false };
  if (part.lsd !== null && part.part !== '') {
    const ring = section.lsds.get(part.lsd);
    const outline = ring ? readSectionOutline({ type: 'Polygon', coordinates: [ring] }) : null;
    const rect = partOf([0, 0, 1, 1], part.part);
    if (!outline || typeof outline === 'string' || !rect) return { rings: [], approximate: false };
    return { rings: [sectionPartRing(outline.corners, rect)], approximate: true };
  }
  const rings: [number, number][][] = [];
  for (let n = 1; n <= 16; n += 1) {
    const cell = lsdRect(n);
    const ring = section.lsds.get(n);
    if (cell && ring && inside(cell, part.rect)) rings.push(ring);
  }
  return { rings, approximate: false };
}

/**
 * A parcel's land on the grid of sections given; null when none of its land is on it (the
 * parcel lies outside the area loaded, or its keys cannot be read). A section given by its four
 * corners places each part of it by its fractions; one given with its subdivisions places each
 * part from them (F-364).
 */
export function placeParcel(
  lands: readonly string[],
  sections: ReadonlyMap<string, PlacedSection>,
): PlacedParcel | null {
  const shape: [number, number][][][] = [];
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  let placed = 0;
  let approximate = false;
  for (const key of lands) {
    const part = landKeyPart(key);
    const section = part ? sections.get(sectionKey(part)) : undefined;
    if (!part || !section) continue;
    let rings: [number, number][][];
    if (Array.isArray(section)) rings = [sectionPartRing(section, part.rect)];
    else {
      const read = subdividedRings(section, part);
      rings = read.rings;
      if (read.approximate) approximate = true;
    }
    if (rings.length === 0) continue;
    placed += 1;
    for (const ring of rings) {
      for (const [x, y] of ring) {
        west = Math.min(west, x);
        east = Math.max(east, x);
        south = Math.min(south, y);
        north = Math.max(north, y);
      }
      shape.push([ring]);
    }
  }
  if (shape.length === 0) return null;
  return { shape, bounds: [west, south, east, north], placed, of: lands.length, approximate };
}
