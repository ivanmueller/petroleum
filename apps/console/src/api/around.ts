// What a parcel's own page reads around the parcel (F-550; docs/contracts/map-workspace.md, section
// 3): the wells in a box (`GET /petroleum/st37/wells`), one well's production
// (`/petroleum/production/well`) and a square of the pipelines. Read with the signed-in person's own
// token, never cached, and checked: an answer out of shape is refused whole, never used in part.

import type { PipelineLevel, Tile } from '@grain/domain';

import type { PipelineSquareAnswer } from '../pipelines/answer';
import type { Box } from '../wells/answer';
import type { ProductionAnswer, ProductionMonth } from '../wells/production';

type Point = [number, number];

export interface AroundWell {
  uwi: string;
  licensee: string | null;
  statusClass: string;
  /** What it produces, in the regulator's words (`Crude oil`), or null. */
  fluid: string | null;
  spudDate: string | null;
  surface: Point;
  /** Its drilled line, or null when there is none to draw. */
  path: Point[] | null;
  poolName: string | null;
  formation: string | null;
}

export interface AroundWells {
  /** The plays loaded whole, by key; with `rectangle`, all that is loaded. */
  plays: ReadonlyMap<string, string>;
  /** Wells of one more rectangle are loaded, whatever their play. */
  rectangle: boolean;
  /** Each load's own date, by its play ('' for the rectangle's); null when its file came undated. */
  dates: ReadonlyMap<string, string | null>;
  truncated: boolean;
  wells: AroundWell[];
}

/** Null when it could not be read. */
export interface AskAround {
  wells(box: Box, signal: AbortSignal): Promise<AroundWells | null>;
  production(uwi: string, signal: AbortSignal): Promise<ProductionAnswer | null>;
  pipelines(
    tile: Tile,
    level: PipelineLevel,
    signal: AbortSignal,
  ): Promise<PipelineSquareAnswer | null>;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string | null => v === null || typeof v === 'string';
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
const isMoment = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isPoint = (v: unknown): v is Point => {
  if (!Array.isArray(v) || v.length !== 2) return false;
  const [x, y] = v as unknown[];
  return typeof x === 'number' && typeof y === 'number' && Math.abs(x) <= 180 && Math.abs(y) <= 90;
};
/** The most points a well's line is drawn with (the contract, 3a). */
const PATH_MAX = 5_000;

export function parseAroundWells(body: unknown): AroundWells | null {
  if (!isRecord(body) || typeof body.truncated !== 'boolean') return null;
  const { formations, loads, wells: rows } = body;
  if (!Array.isArray(formations) || !Array.isArray(loads) || !Array.isArray(rows)) return null;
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
    if (!isText(licensee) || !isText(statusFluid) || !isText(poolName) || !isText(formation))
      return null;
    if ((spudDate !== null && !isDay(spudDate)) || !isPoint(surface)) return null;
    wells.push({
      uwi: w.uwi,
      licensee,
      statusClass: w.statusClass,
      fluid: statusFluid,
      spudDate,
      surface,
      path:
        Array.isArray(path) && path.length >= 2 && path.length <= PATH_MAX && path.every(isPoint)
          ? path
          : null,
      poolName,
      formation,
    });
  }
  return { plays, rectangle: dates.has(''), dates, truncated: body.truncated, wells };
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

const isNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.every(Number.isFinite);

export function parsePipelines(body: unknown): PipelineSquareAnswer | null {
  if (!isRecord(body) || typeof body.truncated !== 'boolean') return null;
  const { load, lines } = body;
  if (!Array.isArray(lines) || !Array.isArray(body.statuses)) return null;
  if (!Array.isArray(body.substances) || !Array.isArray(body.companies)) return null;
  if (load !== null) {
    if (!isRecord(load) || !isMoment(load.loadedAt) || !isRecord(load.area)) return null;
    if (load.fileDate !== null && !isDay(load.fileDate)) return null;
    const { west, south, east, north } = load.area;
    if (!isNumbers([west, south, east, north])) return null;
  }
  const sound = lines.every(
    (l) => Array.isArray(l) && Number.isFinite(l[0]) && isNumbers(l[6]) && isNumbers(l[7]),
  );
  return sound ? (body as unknown as PipelineSquareAnswer) : null;
}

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
    wells({ west, south, east, north }, signal) {
      const box = new URLSearchParams(
        Object.entries({ west, south, east, north }).map(([k, v]) => [k, v.toFixed(5)]),
      );
      return ask(`st37/wells?${box.toString()}`, parseAroundWells, signal);
    },
    production: (uwi, signal) =>
      ask(`production/well?${new URLSearchParams({ uwi }).toString()}`, parseProduction, signal),
    pipelines: ({ z, x, y }, _level, signal) =>
      ask(`pipelines/${String(z)}/${String(x)}/${String(y)}`, parsePipelines, signal),
  };
}
