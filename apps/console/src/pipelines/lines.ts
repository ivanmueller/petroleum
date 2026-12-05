// The pipelines' answers made into what the map draws (F-456-10): each segment its parts, drawn
// apart and never joined, a part of fewer than two points not drawn (`decodeParts`; the contract);
// a segment with no part to draw left out. A segment in several squares is kept once, by its id.
// The squares of one view must come from one load (F-456-10-D1-04): the layer's date is that
// load's, so lines of two loads are never drawn under one date.

import { decodeParts } from '@grain/domain';

import type { PipelineLoad, PipelineSquareAnswer } from './answer';

/** One segment as the map holds it. */
export interface PipelineLine {
  id: number;
  /** Its licence and line ("X1234-1"). */
  line: string;
  parts: [number, number][][];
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
  truncated: boolean;
  lines: PipelineLine[];
} {
  const first = answers[0];
  if (!first) throw new Error('no answer to merge');
  if (answers.some((a) => !sameLoad(a.load, first.load))) throw new MixedLoads();
  const seen = new Set<number>();
  const lines: PipelineLine[] = [];
  for (const a of answers)
    for (const [id, line, , , , , path, breaks] of a.lines) {
      if (seen.has(id)) continue;
      seen.add(id);
      const parts = decodeParts(path, breaks);
      if (parts.length > 0) lines.push({ id, line, parts });
    }
  // Nothing is drawn from an answer with no load.
  return {
    load: first.load,
    truncated: answers.some((a) => a.truncated),
    lines: first.load === null ? [] : lines,
  };
}
