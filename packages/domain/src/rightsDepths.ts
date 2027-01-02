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

/**
 * Where the model keeps the Wapiti and the Brazeau whole, the Edmonton ends and the Belly River begins
 * inside it (F-565). The Belly River ends where it does, on the Lea Park: the Survey's Table of
 * Formations (2019), West-Central Plains, and its Map 600, whose lower Wapiti is the "Belly River Group
 * equivalent".
 */
const UNDIVIDED = 8;
const IN_UNDIVIDED: Readonly<Record<string, Span>> = {
  'EDMONTON GRP': [4, UNDIVIDED - 0.5],
  'BELLY RIVER GRP': [UNDIVIDED - 0.5, 18],
};
/** What the model has in the undivided zone's place elsewhere: with both, the edge is at neither. */
const DIVIDED = [7, 9, 10, 11, 12, 13, 14];

const ALL_ZONES = 90;

/**
 * Every zone of the scale, as where the model divides them all: to set one statement of rights against
 * another, which needs no model at the place. Rights naming the Wapiti are not read on it: it takes in
 * formations the scale has elsewhere.
 */
export const RIGHTS_SCALE: ReadonlySet<number> = new Set(
  Array.from({ length: ALL_ZONES }, (_, i) => i + 1).filter((n) => n !== UNDIVIDED),
);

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
  const inside =
    present.has(UNDIVIDED) && Object.hasOwn(IN_UNDIVIDED, name) ? IN_UNDIVIDED[name] : undefined;
  const span = inside ?? spanOf(name);
  if (span === null || !isThere(span, present)) return null;
  const at = limit.startsWith('T:') ? span[0] : span[1];
  return inside && at === UNDIVIDED - 0.5 && DIVIDED.some((n) => present.has(n)) ? null : at;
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

/** The substances a clause is about; null for any other than the two ("OIL SANDS"). */
const SUBSTANCES = ['petroleum', 'gas'] as const;
type Substance = (typeof SUBSTANCES)[number];
function substancesOf(clause: string): readonly Substance[] | null {
  const text = clause.replace(/^EXCEPTING /, '');
  if (text.startsWith('PETROLEUM AND NATURAL GAS ')) return SUBSTANCES;
  if (text.startsWith('PETROLEUM ')) return ['petroleum'];
  return text.startsWith('NATURAL GAS ') ? ['gas'] : null;
}

const ORDER = { none: 0, part: 1, all: 2 } as const;

interface Interval {
  upper: number;
  lower: number;
  /** The limits as named: two inside one zone share a place, and which is deeper is not known. */
  names: readonly [upper: string, lower: string];
}
/** How much of zone n an interval reaches. */
const reachOf = (n: number, { upper, lower }: Interval): RightsReach =>
  upper <= n - 1 && lower >= n ? 'all' : upper < n && lower > n - 1 ? 'part' : 'none';
/** Whether one interval takes in all that another has of zone n: only where the scale or the names settle it. */
const covers = (n: number, over: Interval, it: Interval): boolean =>
  (over.upper <= n - 1 || over.upper < it.upper || over.names[0] === it.names[0]) &&
  (over.lower >= n || over.lower > it.lower || over.names[1] === it.names[1]);
/** The intervals, and each two that meet at one named limit as one: they have all of its zone. */
function joined(intervals: readonly Interval[]): Interval[] {
  const all = [...intervals];
  // What is added is met in its turn.
  for (const a of all)
    for (const b of all) {
      const names = [a.names[0], b.names[1]] as const;
      if (a.names[1] !== b.names[0]) continue;
      if (all.some((o) => o.names[0] === names[0] && o.names[1] === names[1])) continue;
      all.push({ upper: a.upper, lower: b.lower, names });
    }
  return all;
}
const most = (reaches: readonly RightsReach[]): RightsReach =>
  reaches.reduce((a, b) => (ORDER[b] > ORDER[a] ? b : a), 'none');

/**
 * One tract's rights. Petroleum and gas are followed apart: each has the most that any one clause
 * gives of it, less what that clause excepts of it, over that exception's own interval. A zone is
 * reached whole only when both are.
 */
function readOne(statement: string, present: ReadonlySet<number>): RightsReading {
  const missing = new Set<string>();
  // A tract is loaded with its lines joined by "; ", inside a clause too (landSales.ts, `tractRights`):
  // a line ends nothing, the substance begins each clause.
  const words = statement.replace(/;(?=\s|$)/g, ' ');
  // `rightsLines` joins what is excepted to its clause with a semicolon.
  const grants = rightsLines(words).map((line) =>
    line.split('; ').flatMap((text) => {
      const { clauses, unread } = rightsClauses(text);
      const [clause] = clauses;
      const substances = substancesOf(text);
      if (unread > 0 || !clause || !substances) {
        missing.add(text);
        return [];
      }
      const [upper, lower] = [placeOf(clause.upper, present), placeOf(clause.lower, present)];
      if (upper === null) missing.add(nameOf(clause.upper));
      if (lower === null) missing.add(nameOf(clause.lower));
      return upper === null || lower === null
        ? []
        : [
            {
              ...{ excepting: clause.excepting, substances, upper, lower },
              names: [clause.upper, clause.lower] as const,
            },
          ];
    }),
  );
  if (grants.length === 0) missing.add('no rights given');
  if (missing.size > 0) return { zones: new Map(), unread: [...missing] };
  const zones = new Map<number, RightsReach>();
  for (const n of present) {
    const [petroleum, gas] = SUBSTANCES.map((substance) => {
      // What is given with nothing of it excepted here is taken together; the rest clause by clause.
      const whole: Interval[] = [];
      const less = grants.map((clauses) => {
        const here = clauses.filter(
          (c) => c.substances.includes(substance) && reachOf(n, c) !== 'none',
        );
        const taken = joined(here.filter((c) => c.excepting));
        const given = here.filter((c) => !c.excepting);
        if (taken.length === 0) {
          whole.push(...given);
          return 'none';
        }
        const left = most(
          given.filter((c) => !taken.some((t) => covers(n, t, c))).map((c) => reachOf(n, c)),
        );
        return left === 'all' ? 'part' : left;
      });
      return most([...less, ...joined(whole).map((c) => reachOf(n, c))]);
    });
    zones.set(n, petroleum === gas ? (petroleum ?? 'none') : 'part');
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
 * Pool names the AER uses that are no name of the rights' (F-569-2): kept apart from FORMATIONS, so
 * that a notice's rights are read as before. Each with its published source, read 2027-01-02:
 * - the model's own name for the zone (formationZones.ts): Clearwater, Ellerslie, Ostracod. The
 *   Clearwater's zone leaves out the Wabiskaw, which the AER names and codes as pools of its own;
 * - the Lexicon of Canadian Geologic Units (weblex.canada.ca): D-1 is the Wabamun, D-2 the Nisku, D-3
 *   the Leduc (the AER's formation codes agree: 6580, 6960, 7200); the Notikewin and the Falher are
 *   members of the Spirit River;
 * - the Survey's Table of Formations (2019): the Paddy and the Cadotte in the Peace River, the Blue
 *   Ridge in the Winterburn;
 * - a part of a formation that is one zone, by its name: the Vikings, the Main Cardium.
 * Not here, for want of one zone or of a source: the Mannville's upper, lower and basal parts, the
 * Basal Quartz, the Lloydminster area's members, the Horseshoe Canyon (its zone leaves out the
 * Strathmore, which the AER's codes do not name).
 */
const POOL_ZONES: Readonly<Record<string, number>> = {
  'MAIN CARDIUM': 28,
  'UPPER VIKING': 39,
  'MIDDLE VIKING': 39,
  'LOWER VIKING': 39,
  PADDY: 40,
  CADOTTE: 40,
  NOTIKEWIN: 45,
  FALHER: 45,
  CLEARWATER: 47,
  OSTRACOD: 49,
  ELLERSLIE: 49,
  'D-1': 65,
  'D-2': 66,
  BLUERIDGE: 66,
  'D-3': 69,
};

/** What follows a formation in a pool's name: "A", "BBB", "B2B", "001"; not a word ("CADOTTE LAKE"). */
const POOL_LETTERS = /^(?:[A-Z]{1,3}|[A-Z]{1,2}\d{1,2}[A-Z]{0,2}|\d{1,3}[A-Z]{0,2})$/;

function zoneOfPoolName(text: string): number | null {
  for (const [name, zone] of Object.entries(POOL_ZONES))
    if (
      text === name ||
      (text.startsWith(`${name} `) && POOL_LETTERS.test(text.slice(name.length + 1)))
    )
      return zone;
  return null;
}

/**
 * The one zone a pool or a play is in, from the formation its name begins with ("CARDIUM A" is the
 * Cardium's); null when it is in several, or its name does not settle it. The number of a multi-field
 * pool comes before its formation: "MFP8524 CARDIUM" is the Cardium's (F-569).
 */
export function zoneOfPool(name: string, present: ReadonlySet<number>): number | null {
  const inIt = zonesOfPool(name).filter((n) => present.has(n));
  return inIt.length === 1 ? (inIt[0] ?? null) : null;
}

/** Every zone its name could put a pool in, wherever it is, the shallowest first; none when it names none. */
export function zonesOfPool(name: string): number[] {
  const text = name
    .toUpperCase()
    .trim()
    .replace(/^MFP\d{4} +/, '');
  const found = Object.entries(FORMATIONS)
    .map(([key, span]) => ({ key: key.replace(/ (?:FM|GRP|MBR|SS|SYSTEM)$/, ''), span }))
    .filter(({ key }) => text === key || text.startsWith(`${key} `))
    .sort((a, b) => b.key.length - a.key.length)[0];
  if (!found) {
    const zone = zoneOfPoolName(text);
    return zone === null ? [] : [zone];
  }
  const [top, base] = found.span;
  const first = Math.floor(top) + 1;
  const last = Math.max(Math.ceil(base), first);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

export const RIGHTS_FORMATIONS: ReadonlyMap<string, Span> = new Map(Object.entries(FORMATIONS));
