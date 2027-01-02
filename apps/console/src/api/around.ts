// What a parcel's own page reads around the parcel (F-550; docs/contracts/map-workspace.md, section
// 3): the wells in a box (`GET /petroleum/st37/wells`), one well's production
// (`/petroleum/production/well`) and the producing sites in the box (`/facilities/producing/near`). Read with the signed-in person's own
// token, never cached, and checked: an answer out of shape is refused whole, never used in part.

import { MIDDLE_OF, type WellCircle } from '@grain/domain';

import { parseConditions, type ParcelConditions } from './conditions';
import { parseOilPrices, type OilPrices } from './prices';
import type { Box } from '../wells/answer';
import { viewSquares } from '../pipelines/squares';
import type { ProductionAnswer, ProductionMonth } from '../wells/production';
import { LIST_DAYS, parseLists, type DailyLists } from './lists';
import {
  parseHeld,
  parseLandMap,
  parseLayers,
  parseSamples,
  type GroundLayers,
  type HeldLand,
  type LandMap,
  type RockSamples,
} from './ground';
import { parseOnGround, parsePictures, type OnGround, type PictureSquare } from './onGround';
import { nearPipes, parseSquare, type NearPipes } from './pipelines';

type Point = [number, number];

export interface AroundWell {
  uwi: string;
  licenceNumber: string;
  /** The day it was licensed, when the load read it. */
  licenceDate: string | null;
  /** The formation its licence plans for, as published, or null. */
  planned: string | null;
  licensee: string | null;
  statusClass: string;
  /** What it produces, in the regulator's words (`Crude oil`), or null. */
  fluid: string | null;
  spudDate: string | null;
  surface: Point;
  /** Its drilled line, or null when there is none to draw. */
  path: Point[] | null;
  /** The regulator's pool, its code and its name; null when not given. */
  poolCode: number | null;
  poolName: string | null;
  /** What a service well is for (`Injection`); null for a producer. */
  statusType: string | null;
  formation: string | null;
  /** Loaded for lying near a parcel on sale, whatever its zone (F-569-5b). */
  nearParcel: boolean;
  /** The pools its commingled pool brings together, by name; null when not known, or for another pool. */
  pools: string[] | null;
}

/** In `AroundWells.dates`, the list the wells near parcels were loaded from. */
const NEAR_LIST = 'near a parcel';

export interface AroundWells {
  /** The plays loaded whole, by key; with `rectangle`, all that is loaded. */
  plays: ReadonlyMap<string, string>;
  /** Wells of one more rectangle are loaded, whatever their play. */
  rectangle: boolean;
  /** Where that rectangle lies; null when there is none, or it was not said. */
  area: Box | null;
  /** The box asked for: a well outside it is not in the answer. */
  asked: Box;
  /**
   * Where every producing well is loaded, whatever its zone: the circles with their middle in the box.
   * Null when none is loaded anywhere.
   */
  near: readonly WellCircle[] | null;
  /** The first month of production loaded for any well (`YYYY-MM`). */
  productionFrom: string | null;
  /**
   * Each load's own date, by its play ('' for the rectangle's, and one more for the wells near parcels,
   * where any is here); null when its file came undated.
   */
  dates: ReadonlyMap<string, string | null>;
  truncated: boolean;
  wells: AroundWell[];
}

/** An active battery, where wells' production is gathered, or a gas plant, as the regulator's list has it. */
export interface NearSite {
  id: string;
  name: string | null;
  operator: string | null;
  gathers: 'oil' | 'bitumen' | 'gas' | 'plant';
  at: Point;
}
export interface NearSites {
  /** The list's own date. */
  fileDate: string | null;
  /** The rectangle loaded: outside it nothing is known. */
  area: Box;
  sites: NearSite[];
  /** The active gas plants, apart: gas goes to them, none is produced there. */
  plants: NearSite[];
}

/** A play's middle well by month on production, of its wells making oil or of those making gas (F-558-8). */
export interface PlayLine {
  /** The wells in it, and the play's other producing wells of the kind: when they started is not known. */
  wells: number;
  left: number;
  /** Its first month on production, its second, and so on: a calendar day's rate, and of how many wells. */
  months: { wells: number; middle: number }[];
}
export interface PlayMonths {
  revision: string | null;
  /** In m3 a day, and in e3m3 a day. */
  oil: PlayLine;
  gas: PlayLine;
}

/** The most wells asked for in one request (the contract, 3a). */
export const WELLS_TOGETHER = 50;

/** Null when it could not be read. */
export interface AskAround {
  wells(box: Box, signal: AbortSignal): Promise<AroundWells | null>;
  production(uwi: string, signal: AbortSignal): Promise<ProductionAnswer | null>;
  /** The production of up to WELLS_TOGETHER wells, each by its identifier. */
  productions(
    uwis: readonly string[],
    signal: AbortSignal,
  ): Promise<ReadonlyMap<string, ProductionAnswer> | null>;
  playMonths(play: string, signal: AbortSignal): Promise<PlayMonths | null>;
  /** `none` when no list of sites has been loaded. */
  sites(box: Box, signal: AbortSignal): Promise<NearSites | 'none' | null>;
  /** The ground's layers in a box, the land held in it, and a play's rock samples (F-552-2). */
  layers(box: Box, signal: AbortSignal): Promise<GroundLayers | null>;
  held(box: Box, signal: AbortSignal): Promise<HeldLand | null>;
  samples(play: string, signal: AbortSignal): Promise<RockSamples | null>;
  /** What the parcel's map reads (F-554): the land held with what is not the province's, and the pipelines. */
  landMap(box: Box, signal: AbortSignal): Promise<LandMap | null>;
  pipes(box: Box, signal: AbortSignal): Promise<NearPipes | 'none' | null>;
  /** The roads, cleared sites and reserves on the ground, and the picture they were read from (F-557-6). */
  onGround(box: Box, signal: AbortSignal): Promise<OnGround | 'none' | null>;
  pictures(box: Box, signal: AbortSignal): Promise<PictureSquare[] | null>;
  /** What one parcel's restrictions mean, as its sale's notice words them (F-555). */
  conditions(
    parcel: { saleDate: string; contractNo: string },
    signal: AbortSignal,
  ): Promise<ParcelConditions | null>;
  /** The regulator's daily lists of new licences and of rigs, the last 90 days (F-552-3). */
  lists(signal: AbortSignal): Promise<DailyLists | null>;
  /** The province's price of light oil by month (F-552-6). */
  prices(signal: AbortSignal): Promise<OilPrices | 'none' | null>;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string | null => v === null || typeof v === 'string';
const isCode = (v: unknown): v is number | null => v === null || Number.isInteger(v);
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
const isMoment = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
/** A box in its four sides, the west and the south below the others. */
function boxIn(v: unknown): Box | null {
  if (!isRecord(v)) return null;
  const { west, south, east, north } = v;
  const sides = [west, south, east, north];
  if (!sides.every((side) => typeof side === 'number' && Number.isFinite(side))) return null;
  const box = { west, south, east, north } as Box;
  return box.west < box.east && box.south < box.north ? box : null;
}
const isPoint = (v: unknown): v is Point => {
  if (!Array.isArray(v) || v.length !== 2) return false;
  const [x, y] = v as unknown[];
  return typeof x === 'number' && typeof y === 'number' && Math.abs(x) <= 180 && Math.abs(y) <= 90;
};
/** The most points a well's line is drawn with (the contract, 3a). */
const PATH_MAX = 5_000;

/** The circles and their list's date; null out of shape. */
function nearIn(v: unknown): { circles: WellCircle[] | null; date: string | null } | null {
  if (v === null) return { circles: null, date: null };
  if (!isRecord(v) || !Array.isArray(v.circles)) return null;
  if (v.sourceDate !== null && !isDay(v.sourceDate)) return null;
  const circles: WellCircle[] = [];
  for (const c of v.circles as unknown[]) {
    if (!isRecord(c) || !isPoint(c.at)) return null;
    if (typeof c.km !== 'number' || !(c.km > 0)) return null;
    circles.push({ at: c.at, km: c.km });
  }
  return { circles, date: v.sourceDate };
}

export function parseAroundWells(body: unknown, asked: Box): AroundWells | null {
  if (!isRecord(body) || typeof body.truncated !== 'boolean') return null;
  const { formations, loads, wells: rows } = body;
  if (!Array.isArray(formations) || !Array.isArray(loads) || !Array.isArray(rows)) return null;
  const near = nearIn(body.near);
  const { productionFrom } = body;
  if (!near || !(productionFrom === null || isMonth(productionFrom))) return null;
  const plays = new Map<string, string>();
  for (const f of formations as unknown[]) {
    if (!isRecord(f) || typeof f.key !== 'string' || typeof f.name !== 'string') return null;
    plays.set(f.key, f.name);
  }
  const dates = new Map<string, string | null>();
  for (const l of loads as unknown[]) {
    if (!isRecord(l) || !isText(l.formation)) return null;
    if (l.sourceDate !== null && !isDay(l.sourceDate)) return null;
    dates.set(l.formation ?? '', l.sourceDate);
  }
  const wells: AroundWell[] = [];
  for (const w of rows as unknown[]) {
    if (!isRecord(w) || typeof w.uwi !== 'string' || typeof w.statusClass !== 'string') return null;
    const { licensee, statusFluid = null, spudDate, surface, path, poolName, formation = null } = w;
    const { licenceNumber, licenceDate = null, plannedFormation = null } = w;
    if (typeof licenceNumber !== 'string' || !isText(plannedFormation)) return null;
    const { poolCode, statusType, nearParcel, pools } = w;
    if (typeof nearParcel !== 'boolean') return null;
    if (pools !== null && !(Array.isArray(pools) && pools.every((p) => typeof p === 'string')))
      return null;
    if (!isCode(poolCode) || !isText(statusType)) return null;
    if (licenceDate !== null && !isDay(licenceDate)) return null;
    if (!isText(licensee) || !isText(statusFluid) || !isText(poolName) || !isText(formation))
      return null;
    if ((spudDate !== null && !isDay(spudDate)) || !isPoint(surface)) return null;
    wells.push({
      uwi: w.uwi,
      licenceNumber,
      licenceDate,
      planned: plannedFormation,
      licensee,
      statusClass: w.statusClass,
      fluid: statusFluid,
      spudDate,
      surface,
      path:
        Array.isArray(path) && path.length >= 2 && path.length <= PATH_MAX && path.every(isPoint)
          ? path
          : null,
      poolCode,
      poolName,
      statusType,
      formation,
      nearParcel,
      pools,
    });
  }
  const some = (near.circles ?? []).length > 0;
  if (some || wells.some((w) => w.nearParcel && w.formation === null))
    dates.set(NEAR_LIST, near.date);
  return {
    ...{ asked, near: near.circles, productionFrom },
    ...{ plays, dates, wells, rectangle: dates.has(''), truncated: body.truncated },
    area: isRecord(body.source) ? boxIn(body.source.area) : null,
  };
}

const isVolume = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isFinite(v));

export function parseProduction(body: unknown): ProductionAnswer | null {
  if (!isRecord(body) || !isRecord(body.source) || !isRecord(body.units)) return null;
  const { name, loadedAt, firstMonth, lastMonth, revision } = body.source;
  const { oil, gas, water, condensate } = body.units;
  // The page says these units, so it takes no other.
  if (oil !== 'm3' || gas !== 'e3m3' || water !== 'm3' || condensate !== 'm3') return null;
  if (typeof name !== 'string' || !isText(revision)) return null;
  if (loadedAt !== null && !isMoment(loadedAt)) return null;
  if (firstMonth !== null && !isMonth(firstMonth)) return null;
  if (lastMonth !== null && !isMonth(lastMonth)) return null;
  if (!Array.isArray(body.months) || !Array.isArray(body.notRead)) return null;
  if (!body.notRead.every(isMonth)) return null;
  const months: ProductionMonth[] = [];
  for (const m of body.months as unknown[]) {
    if (!isRecord(m) || !isMonth(m.month)) return null;
    if (!isVolume(m.oil) || !isVolume(m.gas) || !isVolume(m.water)) return null;
    if (!isVolume(m.condensate) || !isVolume(m.hours)) return null;
    months.push({
      month: m.month,
      oil: m.oil,
      gas: m.gas,
      water: m.water,
      condensate: m.condensate,
      hours: m.hours,
    });
  }
  return {
    source: { name, loadedAt, firstMonth, lastMonth, revision },
    units: { oil, gas, water, condensate },
    months,
    notRead: body.notRead,
  };
}

/** The wells asked for, every one and in that order, all read from the same loads; else null. */
export function parseProductions(
  body: unknown,
  asked: readonly string[],
): ReadonlyMap<string, ProductionAnswer> | null {
  if (!isRecord(body) || !isText(body.revision) || !Array.isArray(body.wells)) return null;
  const rows = body.wells as unknown[];
  if (rows.length !== asked.length) return null;
  const found = new Map<string, ProductionAnswer>();
  for (const [i, uwi] of asked.entries()) {
    const row = rows[i];
    const answer = isRecord(row) && row.uwi === uwi ? parseProduction(row) : null;
    if (!answer) return null;
    if (answer.source.revision !== body.revision) return null;
    found.set(uwi, answer);
  }
  return found;
}

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
function lineIn(v: unknown): PlayLine | null {
  if (!isRecord(v) || !isCount(v.wells) || !isCount(v.left) || !Array.isArray(v.months))
    return null;
  const months: PlayLine['months'] = [];
  for (const m of v.months as unknown[]) {
    if (!isRecord(m) || !isCount(m.wells) || m.wells < MIDDLE_OF || m.wells > v.wells) return null;
    if (typeof m.middle !== 'number' || !Number.isFinite(m.middle)) return null;
    months.push({ wells: m.wells, middle: m.middle });
  }
  return { wells: v.wells, left: v.left, months };
}

export function parsePlayMonths(body: unknown, play: string): PlayMonths | null {
  if (!isRecord(body) || !isRecord(body.source) || !isRecord(body.units)) return null;
  const { revision } = body.source;
  // The page says these units, so it takes no other.
  if (body.units.oil !== 'm3/d' || body.units.gas !== 'e3m3/d') return null;
  if (body.formation !== play || !isText(revision)) return null;
  const [oil, gas] = [lineIn(body.oil), lineIn(body.gas)];
  return oil && gas ? { revision, oil, gas } : null;
}

const GATHERED = ['oil', 'bitumen', 'gas'] as const;

export function parseNearSites(body: unknown): NearSites | 'none' | null {
  if (!isRecord(body) || !Array.isArray(body.sites) || !Array.isArray(body.plants)) return null;
  const { load } = body;
  if (load === null) return 'none';
  if (!isRecord(load) || !isRecord(load.area) || !(load.fileDate === null || isDay(load.fileDate)))
    return null;
  const { west, south, east, north } = load.area;
  if (![west, south, east, north].every((n) => Number.isFinite(n))) return null;
  const sites: NearSite[] = [];
  for (const s of body.sites as unknown[]) {
    if (!isRecord(s) || typeof s.id !== 'string' || !isPoint(s.at)) return null;
    const gathers = GATHERED.find((g) => g === s.gathers);
    if (!isText(s.name) || !isText(s.operator) || !gathers) return null;
    sites.push({ id: s.id, name: s.name, operator: s.operator, gathers, at: s.at });
  }
  const plants: NearSite[] = [];
  for (const p of body.plants as unknown[]) {
    if (!isRecord(p) || typeof p.id !== 'string' || !isPoint(p.at)) return null;
    if (!isText(p.name) || !isText(p.operator)) return null;
    plants.push({ id: p.id, name: p.name, operator: p.operator, gathers: 'plant', at: p.at });
  }
  return { fileDate: load.fileDate, area: { west, south, east, north } as Box, sites, plants };
}

const boxQuery = ({ west, south, east, north }: Box) =>
  new URLSearchParams(
    Object.entries({ west, south, east, north }).map(([k, v]) => [k, v.toFixed(5)]),
  ).toString();

const bboxOf = ({ west, south, east, north }: Box) =>
  [west, south, east, north].map((v) => v.toFixed(5)).join(',');

/** Close enough for the level with every line. */
const PIPES_ZOOM = 12;

export function aroundFromWorker(
  accessToken: () => Promise<string | null>,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): AskAround {
  const ask = async <T>(path: string, parse: (body: unknown) => T | null, signal: AbortSignal) => {
    try {
      const token = await accessToken();
      if (token === null) return null;
      const res = await fetcher(`/api/v1/petroleum/${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal,
      });
      return res.ok ? parse(await res.json()) : null;
    } catch {
      return null;
    }
  };
  return {
    wells: (box, signal) =>
      ask(`st37/wells?${boxQuery(box)}&near=1`, (body) => parseAroundWells(body, box), signal),
    production: (uwi, signal) =>
      ask(`production/well?${new URLSearchParams({ uwi }).toString()}`, parseProduction, signal),
    productions: (uwis, signal) =>
      ask(
        `production/wells?${new URLSearchParams(uwis.map((uwi) => ['uwi', uwi])).toString()}`,
        (body) => parseProductions(body, uwis),
        signal,
      ),
    playMonths: (play, signal) =>
      ask(
        `production/by-month?${new URLSearchParams({ formation: play }).toString()}`,
        (body) => parsePlayMonths(body, play),
        signal,
      ),
    sites: (box, signal) =>
      ask(`facilities/producing/near?${boxQuery(box)}`, parseNearSites, signal),
    layers: (box, signal) => ask(`formation-layers?${boxQuery(box)}`, parseLayers, signal),
    held: (box, signal) => ask(`land?${boxQuery(box)}&layers=agreements`, parseHeld, signal),
    landMap: (box, signal) =>
      ask(`land?${boxQuery(box)}&layers=agreements,freehold`, parseLandMap, signal),
    pipes: async (box, signal) => {
      const squares = viewSquares(box, PIPES_ZOOM);
      if (squares.kind !== 'squares') return null;
      const answers = await Promise.all(
        squares.tiles.map(({ z, x, y }) =>
          ask(`pipelines/${String(z)}/${String(x)}/${String(y)}`, parseSquare, signal),
        ),
      );
      const read = answers.filter((a) => a !== null);
      return read.length < answers.length ? null : nearPipes(read, box);
    },
    onGround: (box, signal) => ask(`ground?bbox=${bboxOf(box)}`, parseOnGround, signal),
    pictures: (box, signal) => ask(`ground/pictures?bbox=${bboxOf(box)}`, parsePictures, signal),
    conditions: ({ saleDate, contractNo }, signal) =>
      ask(
        `land-sales/conditions?${new URLSearchParams({ sale: saleDate, contract: contractNo }).toString()}`,
        parseConditions,
        signal,
      ),
    prices: (signal) => ask('prices', parseOilPrices, signal),
    samples: (play, signal) =>
      ask(`geology/samples?${new URLSearchParams({ play }).toString()}`, parseSamples, signal),
    lists: async (signal) => {
      const whole = (body: unknown) => body;
      const [licences, rigs] = await Promise.all(
        ['licences', 'rigs'].map((list) =>
          ask(`aer/${list}?days=${String(LIST_DAYS)}`, whole, signal),
        ),
      );
      return parseLists(licences, rigs);
    },
  };
}
