import { readFileSync } from 'node:fs';

import { FORMATION_OUTLINES } from '@grain/domain';
import { describe, expect, it, vi } from 'vitest';

import {
  answerFromFile,
  fileFormationsSource,
  MAX_FILE_BYTES,
  outlineUrl,
  polygonsOf,
} from './files';
import { checkAnswer } from './shapes';

const ring = [
  [-110, 50],
  [-110, 51],
  [-109, 51],
  [-110, 50],
];
const collection = (...geometry: object[]) => ({
  type: 'FeatureCollection',
  features: geometry.map((g) => ({ type: 'Feature', properties: {}, geometry: g })),
});
const ok = (body: string) => Promise.resolve(new Response(body, { status: 200 }));
const signal = new AbortController().signal;

describe('polygonsOf', () => {
  it('joins Polygons and MultiPolygons, holes kept', () => {
    const hole = [
      [-109.8, 50.2],
      [-109.8, 50.4],
      [-109.6, 50.4],
      [-109.8, 50.2],
    ];
    const got = polygonsOf(
      collection(
        { type: 'Polygon', coordinates: [ring, hole] },
        { type: 'MultiPolygon', coordinates: [[ring], [ring]] },
      ),
    );
    expect(got).toEqual([[ring, hole], [ring], [ring]]);
  });
  it('refuses the whole file for one feature of another kind, or a wrong shape', () => {
    expect(
      polygonsOf(
        collection(
          { type: 'Polygon', coordinates: [ring] },
          { type: 'Point', coordinates: [0, 0] },
        ),
      ),
    ).toBeNull();
    expect(polygonsOf(collection({ type: 'Polygon' }))).toBeNull();
    // A valid feature beside one that brings no polygon: the whole file is refused.
    expect(
      polygonsOf(
        collection(
          { type: 'Polygon', coordinates: [ring] },
          { type: 'MultiPolygon', coordinates: [] },
        ),
      ),
    ).toBeNull();
    expect(polygonsOf({ type: 'Feature' })).toBeNull();
    expect(polygonsOf(null)).toBeNull();
    expect(polygonsOf('x')).toBeNull();
  });
});

describe('fileFormationsSource', () => {
  const key = FORMATION_OUTLINES[0]?.key ?? '';
  it('is not made up, and asks the app’s own address, same origin', async () => {
    const get = vi.fn<typeof fetch>(() =>
      ok(JSON.stringify(collection({ type: 'Polygon', coordinates: [ring] }))),
    );
    const source = fileFormationsSource(get);
    expect(source.madeUp).toBe(false);
    const a = checkAnswer(await source.formation(key, signal));
    expect(a).toEqual({ outline: [[ring]], zones: null, zonesDate: null });
    expect(get).toHaveBeenCalledWith(`/outlines/${key}.geojson`, {
      signal,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  });
  it('asks for nothing but a known key', async () => {
    const get = vi.fn<typeof fetch>(() => ok('{}'));
    const source = fileFormationsSource(get);
    for (const bad of ['', '../x', 'duvernay/../../api', 'DUVERNAY', 'nope'])
      await expect(source.formation(bad, signal)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });
  it('fails on a refusal, a file over budget, a file that is not JSON or not outlines', async () => {
    const fail = (p: Promise<Response>) => fileFormationsSource(() => p).formation(key, signal);
    await expect(fail(Promise.resolve(new Response('', { status: 404 })))).rejects.toThrow();
    await expect(fail(Promise.resolve(new Response('', { status: 401 })))).rejects.toThrow();
    await expect(fail(ok(' '.repeat(MAX_FILE_BYTES + 1)))).rejects.toThrow();
    await expect(fail(ok('<html>'))).rejects.toThrow();
    await expect(fail(ok('{"type":"FeatureCollection","features":[]}'))).resolves.toMatchObject({
      outline: [],
    });
    await expect(fail(ok('[]'))).rejects.toThrow();
    await expect(fail(Promise.reject(new TypeError('network')))).rejects.toThrow();
  });
  it('an empty collection is turned down by the layer’s own check', () => {
    expect(checkAnswer(answerFromFile({ type: 'FeatureCollection', features: [] }))).toBeNull();
  });
});

describe('the 22 files kept with the app', () => {
  it('each one is a file the layer accepts whole, within budget', () => {
    expect(FORMATION_OUTLINES).toHaveLength(22);
    for (const f of FORMATION_OUTLINES) {
      const url = new URL(outlineUrl(f.key), 'http://x');
      const text = readFileSync(`../web/public${url.pathname}`, 'utf8');
      expect(text.length, f.key).toBeLessThan(MAX_FILE_BYTES);
      const a = checkAnswer(answerFromFile(JSON.parse(text)));
      expect(a, f.key).not.toBeNull();
      expect(a?.zones, f.key).toBeNull();
    }
  });
});
