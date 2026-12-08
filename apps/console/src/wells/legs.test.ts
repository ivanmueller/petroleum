import { describe, expect, it } from 'vitest';

import type { WellRow } from './answer';
import { LEG_VERTEX_BUDGET, MAX_PATH_VERTICES, legFeatures, usablePath, validPoint } from './legs';

const row = (over: Partial<WellRow> = {}): WellRow => ({
  uwi: '100/00-00-001-01W0/00',
  licenceNumber: 'X000001',
  wellName: null,
  licensee: null,
  statusClass: 'producing',
  spudDate: null,
  totalDepthM: null,
  surface: [-114, 53],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});

const roles = (rows: WellRow[], planned = true) =>
  legFeatures(rows, planned).data.features.map((f) => f.properties.role);

const PATH: [number, number][] = [
  [-114, 53],
  [-114.01, 53.01],
  [-114.02, 53.01],
];

describe('validPoint and usablePath', () => {
  it('refuses anything but two finite numbers in range', () => {
    expect(validPoint([-114, 53])).toBe(true);
    for (const p of [null, [1], ['a', 2], [NaN, 1], [181, 0], [0, 91], [Infinity, 0]])
      expect(validPoint(p)).toBe(false);
  });

  it('needs two vertices, all in range, and no more than the cap', () => {
    expect(usablePath(PATH)).toEqual(PATH);
    expect(usablePath([[-114, 53]])).toBeNull();
    expect(usablePath(null)).toBeNull();
    expect(usablePath([...PATH, [999, 0]])).toBeNull();
    expect(usablePath(Array.from({ length: MAX_PATH_VERTICES + 1 }, () => [-114, 53]))).toBeNull();
    expect(usablePath(Array.from({ length: MAX_PATH_VERTICES }, () => [-114, 53]))).not.toBeNull();
  });
});

describe('legFeatures', () => {
  it('draws a drilled path with its bottom hole and a dot at the surface', () => {
    expect(roles([row({ path: PATH, bottom: [-114.02, 53.01] })])).toEqual([
      'path',
      'bottom',
      'surface',
    ]);
  });

  it('draws no bottom hole the publisher did not give, never the path end (F-475-3-D1-05)', () => {
    const r = legFeatures([row({ path: PATH, bottom: null })], true);
    expect(r.data.features.map((f) => f.properties.role)).toEqual(['path', 'surface']);
    const at = legFeatures([row({ path: PATH, bottom: [-110, 50] })], true).data.features.find(
      (f) => f.properties.role === 'bottom',
    );
    expect(at?.geometry.coordinates).toEqual([-110, 50]);
  });

  it('draws a planned line only with no usable path, and only while planned is on', () => {
    const planned = row({ plannedBottom: [-114.01, 53.02] });
    expect(roles([planned])).toEqual(['planned', 'surface']);
    expect(roles([planned], false)).toEqual(['surface']);
    expect(roles([row({ path: PATH, plannedBottom: [-114.5, 53.5] })])).toEqual([
      'path',
      'surface',
    ]);
    // A path that cannot be used leaves the planned line, if there is one, and the dot.
    expect(roles([row({ path: [[-114, 53]], plannedBottom: [-114.5, 53.5] })])).toEqual([
      'planned',
      'surface',
    ]);
    expect(legFeatures([planned], true).planned).toBe(1);
  });

  it('never draws a line to nowhere: a missing or malformed end is no line', () => {
    expect(roles([row({ plannedBottom: null })])).toEqual(['surface']);
    expect(roles([row({ plannedBottom: [NaN, 1] as [number, number] })])).toEqual(['surface']);
  });

  it('keeps every row with a surface in range as a dot, and skips one without', () => {
    expect(roles([row({ surface: null })])).toEqual([]);
    expect(roles([row({ surface: [500, 0] })])).toEqual([]);
    expect(roles([row(), row({ uwi: 'b' })])).toEqual(['surface', 'surface']);
  });

  it('carries the uwi and status of each feature, and the label’s fields given (F-502-2c)', () => {
    const f = legFeatures([row({ statusClass: 'suspended' })], true).data.features[0];
    expect(f?.properties).toEqual({
      uwi: '100/00-00-001-01W0/00',
      status: 'suspended',
      lic: 'X000001',
      symbol: 'unclassified',
      role: 'surface',
    });
  });

  it('puts the label’s fields, exactly as given, on the lines and the surface hole only (F-502-2c)', () => {
    const named = row({
      wellName: 'MADE UP 7-1 HZ  ',
      licensee: 'Example Energy Ltd.',
      path: [
        [-114, 53],
        [-114.01, 53.01],
      ],
      bottom: [-114.01, 53.01],
    });
    const planned = row({ uwi: 'p', wellName: '', plannedBottom: [-114.02, 53.02] });
    const props = legFeatures([named, planned], true).data.features.map((f) => f.properties);
    const of = (uwi: string, role: string) => props.find((p) => p.uwi === uwi && p.role === role);
    for (const r of ['path', 'surface'])
      expect(of(named.uwi, r)).toMatchObject({
        lic: 'X000001',
        name: 'MADE UP 7-1 HZ  ',
        op: 'Example Energy Ltd.',
      });
    expect(of(named.uwi, 'bottom')).toEqual({
      uwi: named.uwi,
      status: 'producing',
      symbol: 'unclassified',
      role: 'bottom',
    });
    // An empty or null value is left out, never replaced.
    expect(of('p', 'planned')).not.toHaveProperty('name');
    expect(of('p', 'planned')).not.toHaveProperty('op');
  });

  it('stops at the vertex budget: a leg past it keeps its dot and is counted', () => {
    const long = Array.from({ length: 4_000 }, (_, i) => [-114 + i * 1e-5, 53] as [number, number]);
    const rows = Array.from({ length: LEG_VERTEX_BUDGET / 4_000 + 5 }, (_, i) =>
      row({ uwi: `u${String(i)}`, path: long }),
    );
    const r = legFeatures(rows, true);
    expect(r.paths).toBe(LEG_VERTEX_BUDGET / 4_000);
    expect(r.omitted).toBe(5);
    expect(r.data.features.filter((f) => f.properties.role === 'surface')).toHaveLength(
      rows.length,
    );
  });

  it('counts many medium paths against the same budget as one large one', () => {
    const mid = Array.from({ length: 1_000 }, (_, i) => [-114 + i * 1e-5, 53] as [number, number]);
    const rows = Array.from({ length: 500 }, (_, i) => row({ uwi: `m${String(i)}`, path: mid }));
    const r = legFeatures(rows, true);
    expect(r.paths).toBe(400);
    expect(r.omitted).toBe(100);
  });
});
