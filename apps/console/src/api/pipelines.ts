// The pipelines around a parcel (F-554; docs/contracts/map-workspace.md, section 3): the squares of
// `GET /petroleum/pipelines/{z}/{x}/{y}` that cover a box, at the level that has every line. An answer
// out of shape, or squares of two loads, is refused whole. Lines abandoned or removed are left out:
// nothing can be tied into them.

import type { PipelineSquareAnswer, PipelineTuple } from '../pipelines/answer';
import { kindOf, statusClassOf, type PipelineKind } from '../pipelines/kinds';
import { lineInBox, mergeSquares } from '../pipelines/lines';
import type { Box } from '../wells/answer';

export type Carried = 'gas' | 'oil' | 'water' | 'other';
export interface NearPipes {
  /** The file's own date, or null when it came undated. */
  fileDate: string | null;
  /** Some lines were left out: the square holds more than one answer gives. */
  truncated: boolean;
  lines: { id: number; carries: Carried; parts: [number, number][][] }[];
}

const CARRIED: Record<PipelineKind, Carried> = {
  gas: 'gas',
  sour_gas: 'gas',
  crude: 'oil',
  products: 'oil',
  water: 'water',
  effluent: 'other',
  other: 'other',
  none: 'other',
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string | null => v === null || typeof v === 'string';
const isWhole = (v: unknown): v is number => Number.isSafeInteger(v);
const isWholes = (v: unknown): v is number[] => Array.isArray(v) && v.every(isWhole);
const isTexts = (v: unknown): v is (string | null)[] => Array.isArray(v) && v.every(isText);
const isLine = (v: unknown): v is PipelineTuple =>
  Array.isArray(v) &&
  v.length === 8 &&
  isWhole(v[0]) &&
  typeof v[1] === 'string' &&
  isWhole(v[2]) &&
  isWhole(v[3]) &&
  isWhole(v[4]) &&
  (v[5] === null || typeof v[5] === 'number') &&
  isWholes(v[6]) &&
  isWholes(v[7]);

export function parseSquare(body: unknown): PipelineSquareAnswer | null {
  if (!isRecord(body) || typeof body.truncated !== 'boolean') return null;
  const { load, statuses, substances, lines } = body;
  if (!isTexts(statuses) || !isTexts(substances)) return null;
  if (!Array.isArray(lines) || !lines.every(isLine)) return null;
  const all = { level: 'all', truncated: body.truncated, statuses, substances } as const;
  if (load === null) return { ...all, load, companies: [], lines };
  if (!isRecord(load) || typeof load.loadedAt !== 'string' || !isWhole(load.segments)) return null;
  const { fileDate, area, loadedAt, segments } = load;
  if (fileDate !== null && !(typeof fileDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fileDate)))
    return null;
  if (!isRecord(area)) return null;
  const { west, south, east, north } = area;
  if (![west, south, east, north].every((n) => Number.isFinite(n))) return null;
  return {
    ...all,
    load: { loadedAt, fileDate, segments, area: { west, south, east, north } as Box },
    // Who runs a line is not read here.
    companies: [],
    lines,
  };
}

/** `none` when no pipelines have been loaded; null when the squares do not go together. */
export function nearPipes(
  squares: readonly PipelineSquareAnswer[],
  box: Box,
): NearPipes | 'none' | null {
  try {
    const { load, truncated, lines } = mergeSquares(squares);
    if (load === null) return 'none';
    return {
      fileDate: load.fileDate,
      truncated,
      lines: lines
        .filter((l) => !['Abandoned', 'Removed'].includes(statusClassOf(l.status)))
        .filter((l) => lineInBox(l, box))
        .map(({ id, substance, parts }) => ({ id, parts, carries: CARRIED[kindOf(substance)] })),
    };
  } catch {
    return null;
  }
}
