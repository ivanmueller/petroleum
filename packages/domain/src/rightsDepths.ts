import { rightsClauses, rightsLines } from './landRights';

/**
 * Which zones of the Survey's model a notice's rights reach (F-552-2): the formations the province
 * names in a zone ("BELOW THE BASE OF THE CARDIUM FM(D3) TO BASEMENT") set against the model's 90
 * zones (formationZones.ts), which lie in their numbers' order at every place.
 *
 * Our reading, not the publisher's. The table below is written by hand from the names the model's own
 * table gives its zones, and holds only names it settles: a limit at a zone's edge where the zone, or
 * the run of zones, is the formation; inside a zone where the formation is part of one the model does
 * not divide. A name it does not hold is not read: nothing is guessed, and the caller says so.
 */

/**
 * A formation's top and base on the model's scale: `n` is the base of zone n (and the top of the one
 * under it), `n - 0.5` somewhere inside zone n.
 */
type Span = readonly [top: number, base: number];

const FORMATIONS: Readonly<Record<string, Span>> = {
  'EDMONTON GRP': [4, 9],
  'WAPITI GRP': [7, 8],
  'BELLY RIVER GRP': [14, 18],
  'BADHEART FM': [23, 24],
  'CARDIUM FM': [27, 28],
  'SECOND WHITE SPECKS': [30.5, 30.5],
  'DOE CREEK MBR': [32, 33],
  'DUNVEGAN FM': [33, 34],
  'VIKING FM': [38, 39],
  'PEACE RIVER FM': [39, 42],
  'MANNVILLE GRP': [42, 52],
  'BLAIRMORE GRP': [42, 52],
  'GRAND RAPIDS FM': [42, 43],
  'SPIRIT RIVER FM': [44, 45],
  'GLAUCONITIC SS': [47, 48],
  'BLUESKY-BULLHEAD': [49, 50],
  'BLUESKY-GETHING': [49, 49.5],
  'BLUESKY FM': [49, 49.5],
  'GETHING FM': [49.5, 49.5],
  'CADOMIN FM': [49.5, 49.5],
  'BULLHEAD GRP': [49.5, 50],
  'WABISKAW MBR': [50, 51],
  'WABISKAW-MCMURRAY': [50, 52],
  'MCMURRAY FM': [51, 52],
  'NIKANASSIN FM': [52, 52.5],
  'JURASSIC SYSTEM': [52.5, 53],
  'FERNIE GRP': [52.5, 53],
  'ROCK CREEK MBR': [52.5, 52.5],
  'NORDEGG MBR': [52.5, 52.5],
  'TRIASSIC SYSTEM': [53, 62],
  'BALDONNEL FM': [53.5, 53.5],
  'CHARLIE LAKE FM': [53.5, 53.5],
  'HALFWAY FM': [53.5, 53.5],
  'DOIG FM': [54, 55],
  'MONTNEY FM': [55, 62],
  'BELLOY FM': [62.5, 62.5],
  'STODDART GRP': [62.5, 62.5],
  'RUNDLE GRP': [62.5, 62.5],
  'DEBOLT FM': [62.5, 62.5],
  'TURNER VALLEY FM': [62.5, 62.5],
  'ELKTON MBR': [62.5, 62.5],
  'ELKTON-SHUNDA': [62.5, 62.5],
  'SHUNDA FM': [62.5, 62.5],
  'PEKISKO FM': [62.5, 62.5],
  'BANFF FM': [63, 63.5],
  'WABAMUN GRP': [64, 65],
  'WINTERBURN GRP': [65, 66],
  'NISKU FM': [65.5, 65.5],
  'DUVERNAY FM': [67, 68],
  'DUVERNAY-MAJEAU LAKE FM': [67, 70],
  'LEDUC FM': [68, 69],
  'COOKING LAKE FM': [70, 71],
  'BEAVERHILL LAKE GRP': [71, 74],
  'SLAVE POINT FM': [72, 73],
  'SWAN HILLS FM': [72, 73],
  'ELK POINT GRP': [74, 87],
  'GILWOOD MBR': [74.5, 74.5],
  'KEG RIVER FM': [79, 80],
};

/** Where the model keeps the Wapiti and the Brazeau whole, these two lie inside it, undivided. */
const UNDIVIDED = 8;
const INSIDE_UNDIVIDED = new Set(['EDMONTON GRP', 'BELLY RIVER GRP']);

const ALL_ZONES = 90;

function spanOf(name: string): Span | null {
  const key = name.replace(/\s*-\s*/g, '-');
  return Object.hasOwn(FORMATIONS, key) ? (FORMATIONS[key] ?? null) : null;
}

/** The formation is among the zones under the place: else its edge is nowhere there. */
const isThere = ([top, base]: Span, present: ReadonlySet<number>) => {
  for (let n = Math.floor(top) + 1; n <= Math.max(Math.ceil(base), Math.floor(top) + 1); n += 1)
    if (present.has(n)) return true;
  return false;
};

/** A limit's place on the scale; null when it is not settled at this place. */
function placeOf(limit: string, present: ReadonlySet<number>): number | null {
  if (limit === 'SURFACE') return 0;
  if (limit === 'BASEMENT') return ALL_ZONES - 1;
  const name = limit.slice(2);
  const span = spanOf(name);
  if (span === null || !isThere(span, present)) return null;
  if (INSIDE_UNDIVIDED.has(name) && present.has(UNDIVIDED)) return null;
  return limit.startsWith('T:') ? span[0] : span[1];
}

export type RightsReach = 'all' | 'part' | 'none';

export interface RightsReading {
  /** For each zone present, how much of it the rights reach. Empty when `unread` is not. */
  zones: ReadonlyMap<number, RightsReach>;
  /** The formations, or the words, that could not be set against the model at this place. */
  unread: string[];
}

const nameOf = (limit: string) =>
  limit === 'SURFACE' || limit === 'BASEMENT' ? limit : limit.slice(2);

/** Rights to one of the two substances alone: "NATURAL GAS IN THE ...", not after "PETROLEUM AND". */
const ONE_SUBSTANCE =
  /(?:(?<!PETROLEUM AND )NATURAL GAS|PETROLEUM) (?=IN THE |FROM SURFACE |BELOW THE )/;

/** One clause, with what it excepts. */
function readClause(zone: string, present: ReadonlySet<number>): RightsReading {
  const { clauses, unread } = rightsClauses(zone);
  if (unread > 0 || clauses.length === 0)
    return { zones: new Map(), unread: [zone.trim() === '' ? 'no rights given' : zone.trim()] };
  const missing = new Set<string>();
  const spans = clauses.map((clause) => {
    const [upper, lower] = [placeOf(clause.upper, present), placeOf(clause.lower, present)];
    if (upper === null) missing.add(nameOf(clause.upper));
    if (lower === null) missing.add(nameOf(clause.lower));
    return { excepting: clause.excepting, upper: upper ?? 0, lower: lower ?? 0 };
  });
  if (missing.size > 0) return { zones: new Map(), unread: [...missing] };
  const oneOnly = ONE_SUBSTANCE.test(
    zone.replace(/EXCEPTING (?:PETROLEUM AND NATURAL GAS|PETROLEUM|NATURAL GAS) /g, ''),
  );
  // Petroleum taken away with the gas leaves nothing; one of the two leaves the other.
  const wholeTaken = zone.includes('EXCEPTING PETROLEUM AND NATURAL GAS ');
  const zones = new Map<number, RightsReach>();
  for (const n of present) {
    const reach = (excepting: boolean): RightsReach => {
      let best: RightsReach = 'none';
      for (const s of spans) {
        if (s.excepting !== excepting) continue;
        if (s.upper <= n - 1 && s.lower >= n) return 'all';
        if (s.upper < n && s.lower > n - 1) best = 'part';
      }
      return best;
    };
    const given = reach(false);
    const taken = reach(true);
    zones.set(
      n,
      given === 'none' || (taken === 'all' && wholeTaken)
        ? 'none'
        : given === 'part' || taken !== 'none' || oneOnly
          ? 'part'
          : 'all',
    );
  }
  return { zones, unread: [] };
}

const ORDER = { none: 0, part: 1, all: 2 } as const;

/** A tract's clauses together: a zone has the most that any one of them gives. */
function readOne(statement: string, present: ReadonlySet<number>): RightsReading {
  const lines = rightsLines(statement);
  const each = (lines.length === 0 ? [''] : lines).map((line) =>
    // `rightsLines` joins what is excepted to its clause with a semicolon.
    readClause(line.replaceAll(';', ''), present),
  );
  const unread = each.flatMap((r) => r.unread);
  if (unread.length > 0) return { zones: new Map(), unread };
  const zones = new Map<number, RightsReach>();
  for (const n of present) {
    const [most = 'none'] = each
      .map((r) => r.zones.get(n) ?? 'none')
      .sort((a, b) => ORDER[b] - ORDER[a]);
    zones.set(n, most);
  }
  return { zones, unread: [] };
}

/**
 * How much of each zone the rights reach, for the statements of every tract: all of it only where
 * every tract's rights do. One statement not read leaves the whole not read.
 */
export function readRights(
  statements: readonly string[],
  present: ReadonlySet<number>,
): RightsReading {
  const each = [...new Set(statements)].map((zone) => readOne(zone, present));
  const unread = [...new Set(each.flatMap((r) => r.unread))];
  if (each.length === 0) return { zones: new Map(), unread: ['no rights given'] };
  if (unread.length > 0) return { zones: new Map(), unread };
  const zones = new Map<number, RightsReach>();
  for (const n of present) {
    const reaches = new Set(each.map((r) => r.zones.get(n) ?? 'none'));
    const [only = 'none'] = reaches;
    zones.set(n, reaches.size === 1 ? only : 'part');
  }
  return { zones, unread: [] };
}

/**
 * The one zone a pool or a play is in, from the formation its name begins with ("CARDIUM A" is the
 * Cardium's); null when it is in several, or its name does not settle it.
 */
export function zoneOfPool(name: string, present: ReadonlySet<number>): number | null {
  const text = name.toUpperCase().trim();
  const found = Object.entries(FORMATIONS)
    .map(([key, span]) => ({ key: key.replace(/ (?:FM|GRP|MBR|SS|SYSTEM)$/, ''), span }))
    .filter(({ key }) => text === key || text.startsWith(`${key} `))
    .sort((a, b) => b.key.length - a.key.length)[0];
  if (!found) return null;
  const [top, base] = found.span;
  const inIt: number[] = [];
  for (let n = Math.floor(top) + 1; n <= Math.max(Math.ceil(base), Math.floor(top) + 1); n += 1)
    if (present.has(n)) inIt.push(n);
  return inIt.length === 1 ? (inIt[0] ?? null) : null;
}

export const RIGHTS_FORMATIONS: ReadonlyMap<string, Span> = new Map(Object.entries(FORMATIONS));
