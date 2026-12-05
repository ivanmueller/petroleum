// The land sales on the map (F-456-11): drawn under the pipelines and the wells, whatever order the
// layers come in; a shape that cannot be drawn is left out. Made-up records only.

import { describe, expect, it } from 'vitest';

import { drawPipelines, PIPELINES_LAYER } from '../pipelines/mapLayer';
import { FakeHost } from '../pipelines/testHost';
import { drawWells, WELLS_LAYER } from '../wells/mapLayer';
import type { LandSaleParcel } from './answer';
import { MADE_UP_PARCELS, parcelDots } from './madeUp';
import {
  drawableShape,
  drawLandSales,
  LAND_DOTS_SOURCE,
  LAND_SALES_DOTS,
  LAND_SALES_EDGE,
  LAND_SALES_FILL,
  LAND_SALES_SOURCE,
  toParcelFeatures,
} from './mapLayer';

const parcel = (shape: LandSaleParcel['shape'], centre?: [number, number]): LandSaleParcel => ({
  id: '5001',
  saleDate: '2026-01-14',
  contractNo: 'X9100000',
  hectares: '256',
  land: 'Made-up land 1',
  inexact: false,
  status: null,
  bonus: null,
  dollarsPerHectare: null,
  buyers: null,
  shape,
  ...(centre ? { centre } : {}),
});

describe('the land sales on the map (F-456-11)', () => {
  it('draws under the pipelines and the wells', () => {
    const host = new FakeHost();
    drawWells(host.gl, []);
    drawPipelines(host.gl, []);
    drawLandSales(host.gl, 'outlines', MADE_UP_PARCELS);
    const at = (id: string) => host.order.indexOf(id);
    for (const l of [LAND_SALES_FILL, LAND_SALES_EDGE, LAND_SALES_DOTS]) {
      expect(at(l)).toBeGreaterThanOrEqual(0);
      expect(at(l)).toBeLessThan(at(PIPELINES_LAYER));
      expect(at(l)).toBeLessThan(at(WELLS_LAYER));
    }
  });

  it('stays under the pipelines and the wells drawn after it', () => {
    const host = new FakeHost();
    drawLandSales(host.gl, 'dots', []);
    drawWells(host.gl, []);
    drawPipelines(host.gl, []);
    const at = (id: string) => host.order.indexOf(id);
    expect(at(LAND_SALES_DOTS)).toBeLessThan(at(PIPELINES_LAYER));
    expect(at(PIPELINES_LAYER)).toBeLessThan(at(WELLS_LAYER));
  });

  it('far out, draws dots only; close in, outlines only', () => {
    const host = new FakeHost();
    drawLandSales(host.gl, 'dots', parcelDots(MADE_UP_PARCELS).parcels);
    expect(host.features(LAND_DOTS_SOURCE)).toHaveLength(MADE_UP_PARCELS.length);
    expect(host.features(LAND_SALES_SOURCE)).toEqual([]);
    drawLandSales(host.gl, 'outlines', MADE_UP_PARCELS);
    expect(host.features(LAND_DOTS_SOURCE)).toEqual([]);
    expect(host.features(LAND_SALES_SOURCE)).toHaveLength(MADE_UP_PARCELS.length);
    drawLandSales(host.gl, 'outlines', []);
    expect(host.features(LAND_SALES_SOURCE)).toEqual([]);
  });

  it('closes open rings and leaves out rings of fewer than three points', () => {
    const open: [number, number][] = [
      [-114, 53],
      [-113.9, 53],
      [-113.9, 53.1],
    ];
    const [polygon] = drawableShape([
      [
        open,
        [
          [-114, 53],
          [-114, 53],
        ],
      ],
    ]);
    expect(polygon).toEqual([[...open, [-114, 53]]]);
    expect(
      drawableShape([
        [
          [
            [-114, 53],
            [-113, 53],
          ],
        ],
      ]),
    ).toEqual([]);
    expect(drawableShape([[]])).toEqual([]);
    expect(
      drawableShape([
        [
          [
            [-114, 53],
            [Number.NaN, 53],
            [-113.9, 53.1],
          ],
        ],
      ]),
    ).toEqual([]);
  });

  it('leaves out a parcel it cannot draw in the form asked for', () => {
    expect(toParcelFeatures('dots', [parcel([])]).dots.features).toEqual([]);
    expect(toParcelFeatures('outlines', [parcel([], [-114, 53])]).outlines.features).toEqual([]);
    const { dots } = toParcelFeatures('dots', [parcel([], [-114, 53])]);
    expect(dots.features[0]?.properties).toEqual({ id: '5001' });
  });
});
