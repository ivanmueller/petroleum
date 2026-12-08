// The made-up wells (F-456-5; the contract, section 5): served with the app, open to anyone, which
// is allowed only because none is real. Generated from a fixed seed, so every load of the page
// draws the same wells. Identifiers that cannot be real ones (F-451's rule): every UWI has section
// 00 and meridian W0, every licence number begins with X; made-up operators, fields, dates and
// volumes.

import { ST37_STATUS_CLASSES, type St37StatusClass } from '@grain/domain';

import { madeUpFormationAt } from '../formations/madeUp';
import {
  WELLS_LIMIT,
  type Box,
  type OilMonth,
  type WellRow,
  type WellsAnswer,
  type WellsSource,
} from './answer';

/** A small seeded generator (mulberry32): the same numbers on every load, never Math.random. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OPERATORS = [
  'Example Energy Ltd.',
  'Sample Resources Inc.',
  'Placeholder Petroleum Corp.',
  'Demo Oil Ltd.',
  'Fictional Gas Inc.',
  'Mock Exploration Ltd.',
] as const;
const FIELDS = ['Example Lake', 'Alder Creek', 'Birchview'] as const;
// Eight pools, each code used in several fields as on real data (a pool is a field and a pool
// code together, F-485), so a formation lists several and some share a name across fields.
const POOLS = [
  'Made-up A Pool',
  'Made-up B Pool',
  'Made-up C Pool',
  'Made-up D Pool',
  'Made-up L Pool',
  'Made-up M Pool',
  'Made-up Commingled Pool',
  'Made-up Basal Pool',
] as const;

/** How often each status occurs, as on the approved board of the seven colours. */
const WEIGHTS: Record<St37StatusClass, number> = {
  producing: 46,
  awaiting: 18,
  drilling: 7,
  inactive: 12,
  suspended: 21,
  abandoned: 24,
  licensed: 15,
};

export const MADE_UP_COUNT = 200;

const pad = (n: number, width: number) => String(n).padStart(width, '0');

function generate(): { wells: WellRow[]; oil: Map<string, number | null> } {
  const next = seeded(4565);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const total = ST37_STATUS_CLASSES.reduce((sum, s) => sum + WEIGHTS[s], 0);
  const status = (i: number): St37StatusClass => {
    // The first seven are one of each, so every status is on show.
    const first = ST37_STATUS_CLASSES[i];
    if (first) return first;
    let r = next() * total;
    for (const s of ST37_STATUS_CLASSES) {
      r -= WEIGHTS[s];
      if (r < 0) return s;
    }
    return 'producing';
  };
  const wells: WellRow[] = [];
  const oil = new Map<string, number | null>();
  for (let i = 0; i < MADE_UP_COUNT; i += 1) {
    const st = status(i);
    const township = 1 + (i % 126);
    const range = 1 + (Math.floor(i / 126) % 30);
    const uwi = `100/00-00-${pad(township, 3)}-${pad(range, 2)}W0/00`;
    const lon = -116.8 + next() * 6.5;
    const lat = 49.3 + next() * 10.4;
    const year = st === 'drilling' ? 2026 : 2000 + Math.floor(next() * 26);
    const spud =
      st === 'licensed'
        ? null
        : `${String(year)}-${pad(1 + Math.floor(next() * 12), 2)}-${pad(1 + Math.floor(next() * 28), 2)}`;
    let pool: (typeof POOLS)[number];
    let field: (typeof FIELDS)[number];
    wells.push({
      uwi,
      licenceNumber: `X${pad(10_000 + i, 6)}`,
      wellName: `Made-up ${pad(i + 1, 3)}`,
      licensee: pick(OPERATORS),
      statusClass: st,
      spudDate: spud,
      totalDepthM: st === 'licensed' ? null : Math.round(600 + next() * 3400),
      surface: [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5],
      path: null,
      bottom: null,
      plannedBottom: null,
      fieldName: (field = pick(FIELDS)),
      fieldCode: FIELDS.indexOf(field) + 501,
      // The pool is picked here, in the order of the first build, so no other value moves.
      poolName: (pool = pick(POOLS)),
      poolCode: POOLS.indexOf(pool) + 1001,
      formation: null,
    });
    // A line for every well: oil where it produces, one in ten of those unknown to show an
    // incomplete total; none reported (0) for every other well.
    oil.set(uwi, st === 'producing' ? (next() < 0.1 ? null : Math.round(20 + next() * 480)) : 0);
  }
  addLegs(wells);
  // The play each well lies in, from the made-up outlines: a pass of its own, no other value moves.
  for (const w of wells) w.formation = w.surface ? madeUpFormationAt(w.surface) : null;
  addStatusWords(wells);
  return { wells, oil };
}

/** A mode that fits each status, as the loader would have read it (`st37StatusClass`). */
const MODES: Record<St37StatusClass, readonly (string | null)[]> = {
  producing: ['10', '11', '12'],
  awaiting: ['06', '07', '13'],
  drilling: ['15'],
  inactive: ['09'],
  suspended: ['01'],
  // 03 is one zone abandoned, which the Symbol look leaves not classified (F-510-3a-D1-01).
  abandoned: ['02', '02', '02', '08', '14', '03'],
  licensed: [null],
};

/** Fluid and type pairs in the AER's words; the last two are ones the Symbol look does not place. */
const STRINGS: readonly { fluid: string | null; type: string | null; weight: number }[] = [
  { fluid: 'Crude oil', type: null, weight: 40 },
  { fluid: 'Gas', type: null, weight: 30 },
  { fluid: 'Shale gas only', type: null, weight: 5 },
  { fluid: 'Crude bitumen', type: 'Cyclical', weight: 4 },
  { fluid: 'Water', type: 'Injection', weight: 6 },
  { fluid: 'Water', type: 'Disposal', weight: 4 },
  { fluid: 'Water', type: 'Source', weight: 5 },
  { fluid: 'Water', type: 'Observation', weight: 3 },
  { fluid: 'Condensate', type: null, weight: 3 },
];

/**
 * The AER's fluid, type and mode of the string the loader would have chosen (F-510-3a), from a
 * generator of their own so no other value of a row moves. A licensed well has no string; the
 * first wells of each status are given one of each pair in turn, so every symbol the rule can
 * reach is on show.
 */
function addStatusWords(wells: WellRow[]): void {
  const next = seeded(51003);
  const total = STRINGS.reduce((sum, s) => sum + s.weight, 0);
  const seen = new Map<St37StatusClass, number>();
  for (const w of wells) {
    const modes = MODES[w.statusClass];
    const mode = modes[Math.floor(next() * modes.length)] ?? null;
    if (mode === null) {
      w.statusFluid = null;
      w.statusType = null;
      w.statusMode = null;
      continue;
    }
    const n = seen.get(w.statusClass) ?? 0;
    seen.set(w.statusClass, n + 1);
    let chosen = STRINGS[n];
    if (!chosen) {
      let r = next() * total;
      for (const s of STRINGS) {
        r -= s.weight;
        if (r < 0) {
          chosen = s;
          break;
        }
      }
    }
    const pair = chosen ?? STRINGS[0];
    w.statusFluid = pair?.fluid ?? null;
    w.statusType = pair?.type ?? null;
    // The first abandoned wells take a whole-well mode, so each family shows its Abandoned symbol.
    w.statusMode = w.statusClass === 'abandoned' && n < STRINGS.length ? '02' : mode;
  }
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/**
 * Legs for the made-up wells (F-475-3), from a generator of their own so no other value of a row
 * moves. Most wells with a drilled history get a bent path of four vertices a few kilometres long
 * and its bottom hole; a licensed or drilling well has no path and, mostly, a planned bottom hole
 * well over 300 m from its surface hole (the loader's rule, `st37NeedsPlan`); a well with a plan is
 * never given a path. Invented geometry only.
 */
function addLegs(wells: WellRow[]): void {
  const next = seeded(9001);
  wells.forEach((w, i) => {
    const at = w.surface;
    if (!at) return;
    const angle = next() * 2 * Math.PI;
    const reach = 0.012 + next() * 0.04;
    const bend = (next() - 0.5) * 1.2;
    const pending = w.statusClass === 'licensed' || w.statusClass === 'drilling';
    const end: [number, number] = [
      round5(at[0] + Math.cos(angle) * reach * 1.6),
      round5(at[1] + Math.sin(angle) * reach),
    ];
    if (pending) {
      // One in five of them has no plan to show.
      if (i % 5 !== 0) w.plannedBottom = end;
      return;
    }
    if (i % 4 === 0) return;
    const turn = angle + bend;
    const mid: [number, number] = [
      round5(at[0] + Math.cos(angle) * reach * 0.8),
      round5(at[1] + Math.sin(angle) * reach * 0.5),
    ];
    const last: [number, number] = [
      round5(mid[0] + Math.cos(turn) * reach * 0.8),
      round5(mid[1] + Math.sin(turn) * reach * 0.5),
    ];
    w.path = [
      at,
      [round5(at[0] + (mid[0] - at[0]) * 0.5), round5(at[1] + (mid[1] - at[1]) * 0.5)],
      mid,
      last,
    ];
    w.bottom = last;
  });
}

const MADE_UP = generate();

export const MADE_UP_WELLS: readonly WellRow[] = MADE_UP.wells;

export const MADE_UP_SOURCE_META: WellsAnswer['source'] = {
  name: 'Made-up wells',
  loadedAt: '2026-01-16T09:30:00Z',
  sourceDate: '2026-01-15',
  area: null,
  licenceSource: null,
};

export const MADE_UP_OIL_MONTH: OilMonth = {
  month: '2026-10',
  unit: 'm3',
  preliminary: true,
  loadedOn: '2026-11-30',
  oil: MADE_UP.oil,
};

const inBox = (w: WellRow, b: Box) =>
  w.surface !== null &&
  w.surface[0] >= b.west &&
  w.surface[0] <= b.east &&
  w.surface[1] >= b.south &&
  w.surface[1] <= b.north;

function abortError(): DOMException {
  return new DOMException('The request was stopped.', 'AbortError');
}

/** The made-up source: answers in the route's shape, a moment later, as a request would. */
export function madeUpSource(
  wells: readonly WellRow[] = MADE_UP_WELLS,
  limit = WELLS_LIMIT,
): WellsSource {
  return {
    madeUp: true,
    oilMonth: MADE_UP_OIL_MONTH,
    allWells: () => ({
      source: MADE_UP_SOURCE_META,
      formations: [],
      truncated: wells.length > limit,
      wells: wells.slice(0, limit),
    }),
    wellsInBox(box, signal) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) {
          reject(abortError());
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(abortError());
        };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          const found = wells.filter((w) => inBox(w, box));
          resolve({
            source: MADE_UP_SOURCE_META,
            formations: [],
            truncated: found.length > limit,
            wells: found.slice(0, limit),
          });
        }, 0);
        signal.addEventListener('abort', onAbort, { once: true });
      });
    },
  };
}
