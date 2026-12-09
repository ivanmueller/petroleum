import { encodeParts } from '@grain/domain';
import { describe, expect, it } from 'vitest';

import type { PipelineSquareAnswer, PipelineTuple } from './answer';
import { lineInBox, mergeSquares, MixedLoads } from './lines';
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
      level: 'all',
      truncated: false,
      lines: [],
    });
  });
  it('keeps each segment’s status, substance, licensee and size from the answer’s lists (F-515)', () => {
    const { path, breaks } = encodeParts([
      [
        [-114, 53],
        [-113.9, 53.1],
      ],
    ]);
    const answer: PipelineSquareAnswer = {
      ...square([]),
      statuses: ['Operating', null],
      substances: ['Crude Oil', null],
      companies: [{ code: 'X0A1', name: 'Example Pipelines Ltd.' }],
      lines: [
        [1, 'X1-1', 0, 0, 0, 323.9, path, breaks],
        [2, 'X2-1', 1, 1, -1, null, path, breaks],
        // Indexes outside the lists and a diameter of 0 or less are not given: never a neighbour's.
        [3, 'X3-1', 5, -2, 9, 0, path, breaks],
        [4, 'X4-1', 0, 0, 0, -10, path, breaks],
      ],
    };
    const lines = mergeSquares([answer]).lines.map(
      ({ id, status, substance, licensee, diameterMm }) => ({
        id,
        status,
        substance,
        licensee,
        diameterMm,
      }),
    );
    expect(lines).toEqual([
      {
        id: 1,
        status: 'Operating',
        substance: 'Crude Oil',
        licensee: { code: 'X0A1', name: 'Example Pipelines Ltd.' },
        diameterMm: 323.9,
      },
      { id: 2, status: null, substance: null, licensee: null, diameterMm: null },
      { id: 3, status: null, substance: null, licensee: null, diameterMm: null },
      {
        id: 4,
        status: 'Operating',
        substance: 'Crude Oil',
        licensee: { code: 'X0A1', name: 'Example Pipelines Ltd.' },
        diameterMm: null,
      },
    ]);
  });

  it('gives the level the view was asked at, which says when only larger lines are sent', () => {
    expect(mergeSquares([{ ...square([]), level: 'far' }]).level).toBe('far');
  });

  it('a line is in a view when any of its parts crosses it, not when only its square is (F-515-1-D1-03)', () => {
    const box = { west: -114, south: 53, east: -113, north: 54 };
    const across = {
      parts: [
        [
          [-115, 53.5],
          [-112, 53.5],
        ],
      ] as [number, number][][],
    };
    const inside = {
      parts: [
        [
          [-113.6, 53.4],
          [-113.5, 53.5],
        ],
      ] as [number, number][][],
    };
    const beside = {
      parts: [
        [
          [-115, 52],
          [-114.5, 52.5],
        ],
      ] as [number, number][][],
    };
    // Its box meets the view, the line does not.
    const corner = {
      parts: [
        [
          [-114.5, 53.6],
          [-113.6, 54.5],
        ],
      ] as [number, number][][],
    };
    expect(lineInBox(across, box)).toBe(true);
    expect(lineInBox(inside, box)).toBe(true);
    expect(lineInBox(beside, box)).toBe(false);
    expect(lineInBox(corner, box)).toBe(false);
    // A view whose longitudes are past 180, as a map panned round the world gives them
    // (F-515-1-R2-01): the same view, the same lines.
    const wrapped = { west: 246, south: 53, east: 247, north: 54 };
    expect(lineInBox(inside, wrapped)).toBe(true);
    expect(lineInBox(beside, wrapped)).toBe(false);
  });
});
