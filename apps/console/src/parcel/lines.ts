// The pipelines a parcel could be tied into (F-552-5): of each kind, the one in use nearest the parcel's
// edge. No record of its own. A kind with none in the land loaded is said to have none only where all of
// MAP_KM around the parcel is loaded, and every line of it was sent.

import type { NearPipe, NearPipes } from '../api/pipelines';
import type { SaleParcel } from '../api/landSales';
import type { Point } from '../home/nearby';
import type { PipelineKind } from '../pipelines/kinds';
import { boxOf } from './ground';
import { kmToLine, widened } from './holders';
import { MAP_KM } from './landView';

/** Gas on its way to a site to be burnt there: nothing can be sold into it. */
const FUEL = /^fuel gas$/i;
export const LINE_KINDS: readonly { name: string; kinds: readonly PipelineKind[] }[] = [
  { name: 'Gas line', kinds: ['gas', 'sour_gas'] },
  { name: 'Oil line', kinds: ['crude'] },
  { name: 'Oil-well line', kinds: ['effluent'] },
  { name: 'Water line', kinds: ['water'] },
];

export interface NearLine {
  pipe: NearPipe;
  /** From the parcel's edge, straight; 0 on the parcel. */
  km: number;
  /** Its place nearest the parcel. */
  at: Point;
}
export interface LineRow {
  name: string;
  /** How many of the kind are in use within MAP_KM of the edge. */
  inUse: number;
  nearest: NearLine | null;
}
export interface LinesNear {
  rows: LineRow[];
  /** All of MAP_KM around was loaded, and sent. */
  whole: boolean;
  truncated: boolean;
  fileDate: string | null;
}

export function linesNear(parcel: SaleParcel, pipes: NearPipes): LinesNear | null {
  const box = boxOf(parcel);
  if (!box) return null;
  const wide = widened(box, MAP_KM);
  const { area } = pipes;
  const inUse = pipes.lines.flatMap((pipe): NearLine[] => {
    if (pipe.status !== 'Operating' || FUEL.test(pipe.substance?.trim() ?? '')) return [];
    if (!LINE_KINDS.some((k) => k.kinds.includes(pipe.kind))) return [];
    const way = kmToLine(parcel.shape, pipe.parts);
    return way === null || way.km > MAP_KM ? [] : [{ pipe, ...way }];
  });
  inUse.sort((a, b) => a.km - b.km || a.pipe.id - b.pipe.id);
  return {
    rows: LINE_KINDS.map(({ name, kinds }) => {
      const of = inUse.filter((l) => kinds.includes(l.pipe.kind));
      return { name, inUse: of.length, nearest: of[0] ?? null };
    }),
    whole:
      !pipes.truncated &&
      wide.west >= area.west &&
      wide.east <= area.east &&
      wide.south >= area.south &&
      wide.north <= area.north,
    truncated: pipes.truncated,
    fileDate: pipes.fileDate,
  };
}

/** "Natural gas, 219 mm". */
export const lineSays = ({ substance, mm }: NearPipe) => {
  const word = substance?.trim().toLowerCase() ?? '';
  return `${word === '' ? 'Not stated' : word.charAt(0).toUpperCase() + word.slice(1)}, ${
    mm === null ? 'size not given' : `${String(Math.round(mm))} mm`
  }`;
};
/** "On it", "0.6 km". */
export const lineAway = (km: number) => (km === 0 ? 'On it' : `${Math.max(km, 0.1).toFixed(1)} km`);
