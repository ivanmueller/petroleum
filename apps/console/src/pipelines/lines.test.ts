import { encodeParts } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import type { PipelineSquareAnswer, PipelineTuple } from './answer';
import { mergeSquares, MixedLoads } from './lines';
import { MADE_UP_PIPELINE_LOAD } from './madeUp';

const tuple = (id: number, parts: [number, number][][]): PipelineTuple => {
  const { path, breaks } = encodeParts(parts);
  return [id, `X${String(id)}-1`, 0, 0, -1, null, path, breaks];
};

const square = (
  lines: PipelineTuple[],
  load: PipelineSquareAnswer['load'] = MADE_UP_PIPELINE_LOAD,
  truncated = false,
): PipelineSquareAnswer => ({
  load,
  level: 'all',
  truncated,
  statuses: ['Operating'],
  substances: ['Natural Gas'],
  companies: [],
  lines,
});

describe('the lines of a view (F-456-10)', () => {
  it('draws each part apart, never joined', () => {
    const merged = mergeSquares([
      square([
        tuple(1, [
          [
            [-114, 53],
            [-113.9, 53.1],
          ],
          [
            [-113.5, 53.2],
            [-113.4, 53.3],
          ],
        ]),
      ]),
    ]);
    expect(merged.lines[0]?.parts).toHaveLength(2);
  });

  it('draws no part of fewer than two points, and leaves out a segment with none', () => {
    const { path } = encodeParts([[[-114, 53]]]);
    const merged = mergeSquares([square([[2, 'X2-1', 0, 0, -1, null, path, []]])]);
    expect(merged.lines).toEqual([]);
  });

  it('keeps a segment in several squares once', () => {
    const line = tuple(3, [
      [
        [-114, 53],
        [-113, 54],
      ],
    ]);
    const merged = mergeSquares([square([line]), square([line], MADE_UP_PIPELINE_LOAD, true)]);
    expect(merged.lines.map((l) => l.id)).toEqual([3]);
    expect(merged.truncated).toBe(true);
  });

  it('refuses squares of two loads, so no line is drawn under another load’s date (F-456-10-D1-04)', () => {
    const line = tuple(4, [
      [
        [-114, 53],
        [-113, 54],
      ],
    ]);
    const older = { ...MADE_UP_PIPELINE_LOAD, loadedAt: '2025-12-16T10:15:00Z' };
    expect(() => mergeSquares([square([line]), square([line], older)])).toThrow(MixedLoads);
  });

  it('draws nothing from an answer with no load', () => {
    const line = tuple(5, [
      [
        [-114, 53],
        [-113, 54],
      ],
    ]);
    expect(mergeSquares([square([line], null)])).toEqual({
      load: null,
      truncated: false,
      lines: [],
    });
  });
});
