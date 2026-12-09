// The pipelines' answers made into what the map draws (F-456-10): each segment its parts, drawn
// apart and never joined, a part of fewer than two points not drawn (`decodeParts`; the contract);
// a segment with no part to draw left out. A segment in several squares is kept once, by its id.
// The squares of one view must come from one load (F-456-10-D1-04): the layer's date is that
// load's, so lines of two loads are never drawn under one date.

import { decodeParts, type PipelineLevel } from '@grain/domain';

import type { Box } from '../wells/answer';
import { viewBoxes } from '../wells/box';
import type { PipelineLoad, PipelineSquareAnswer } from './answer';
import { diameterOf } from './kinds';

/** One segment as the map holds it. */
export interface PipelineLine {
  id: number;
  /** Its licence and line ("X1234-1"). */
  line: string;
  parts: [number, number][][];
  /** Its status and what it carries, as the file words them, or null when not given (F-515). */
  status: string | null;
  substance: string | null;
  /** Its licensee, or null when the segment names none. */
  licensee: { code: string | null; name: string | null } | null;
  /** Its outside diameter in millimetres, or null when not given (0 or less counts as not given). */
  diameterMm: number | null;
}

/** A list's entry at an index the answer gives, or null: never a neighbour's (F-515). */
function at<T>(list: readonly T[], i: number): T | null {
  return Number.isSafeInteger(i) && i >= 0 && i < list.length ? (list[i] ?? null) : null;
}

export class MixedLoads extends Error {
  constructor() {
    super('The squares of this view come from different loads.');
  }
}

const sameLoad = (a: PipelineLoad | null, b: PipelineLoad | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.loadedAt === b.loadedAt &&
    a.fileDate === b.fileDate &&
    a.segments === b.segments);

/** One view's lines from its squares' answers; throws MixedLoads when the loads differ. */
export function mergeSquares(answers: readonly PipelineSquareAnswer[]): {
  load: PipelineLoad | null;
  /** The level the view was asked at: far and mid send only the larger or longer lines. */
  level: PipelineLevel;
  truncated: boolean;
  lines: PipelineLine[];
} {
  const first = answers[0];
  if (!first) throw new Error('no answer to merge');
  if (answers.some((a) => !sameLoad(a.load, first.load))) throw new MixedLoads();
  const seen = new Set<number>();
  const lines: PipelineLine[] = [];
  for (const a of answers)
    for (const [id, line, status, substance, licensee, diameterMm, path, breaks] of a.lines) {
      if (seen.has(id)) continue;
      seen.add(id);
      const parts = decodeParts(path, breaks);
      if (parts.length > 0)
        lines.push({
          id,
          line,
          parts,
          status: at(a.statuses, status),
          substance: at(a.substances, substance),
          licensee: at(a.companies, licensee),
          diameterMm: diameterOf(diameterMm),
        });
    }
  // Nothing is drawn from an answer with no load.
  return {
    load: first.load,
    level: first.level,
    truncated: answers.some((a) => a.truncated),
    lines: first.load === null ? [] : lines,
  };
}

/** Whether a segment from a to b crosses or lies in the box (Liang–Barsky clipping). */
function segmentMeets(a: [number, number], b: [number, number], box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const edges: [number, number][] = [
    [-dx, a[0] - box.west],
    [dx, box.east - a[0]],
    [-dy, a[1] - box.south],
    [dy, box.north - a[1]],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * Whether any part of a line is in the view: what the legend and the column count (F-515-1-D1-03).
 * The view's bounds are brought into the world's longitudes as the squares are asked for, a view
 * across the date line in two boxes (`viewBoxes`).
 */
export function lineInBox(line: Pick<PipelineLine, 'parts'>, view: Box): boolean {
  return viewBoxes(view).some((box) => lineInOneBox(line, box));
}

function lineInOneBox(line: Pick<PipelineLine, 'parts'>, box: Box): boolean {
  return line.parts.some((part) =>
    part.some((p, i) => {
      const next = part[i + 1];
      return next !== undefined && segmentMeets(p, next, box);
    }),
  );
}
