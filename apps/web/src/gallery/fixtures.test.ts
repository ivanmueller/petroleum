import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { answeredHere, fixtureAnswer, installFixtures } from './fixtures';

const ORIGIN = 'http://localhost:5173';
const at = (path: string) => new URL(path, ORIGIN);

function installed() {
  const real = vi.fn(() => Promise.resolve(new Response('real')));
  const target = { fetch: real, location: { href: `${ORIGIN}/map`, origin: ORIGIN } };
  installFixtures(target as unknown as typeof globalThis);
  return { fetch: target.fetch as typeof fetch, real };
}

describe('the fixture view answers the API itself', () => {
  it.each([
    ['a known route', '/api/v1/me', undefined],
    ['an unknown route', '/api/v1/petroleum/anything', undefined],
    ['a write', '/api/v1/petroleum/layers', { method: 'POST', body: '{}' }],
    ['a delete', '/api/v1/members/1', { method: 'DELETE' }],
    ['the bare prefix', '/api', undefined],
    ['a geology file', '/geology/duvernay-grid.bin', undefined],
  ])('never passes %s on to the network', async (_name, path, init) => {
    const { fetch, real } = installed();
    await fetch(path, init);
    await fetch(new URL(path, ORIGIN), init);
    await fetch(new Request(new URL(path, ORIGIN), init));
    expect(real).not.toHaveBeenCalled();
  });

  it('answers a write with 404, never with a fixture', async () => {
    const { fetch } = installed();
    expect((await fetch('/api/v1/me', { method: 'POST' })).status).toBe(404);
    expect((await fetch(new Request(at('/api/v1/me'), { method: 'PUT' }))).status).toBe(404);
  });

  it('passes on what is not the API: another origin, the grid, a script', async () => {
    const { fetch, real } = installed();
    await fetch('https://api.mapbox.com/styles/v1/x');
    await fetch('/grid/alberta-townships.json');
    await fetch('/apiary.js');
    expect(real).toHaveBeenCalledTimes(3);
    expect(answeredHere(new URL('https://example.com/api/v1/me'), ORIGIN)).toBe(false);
  });
});

describe('the made-up answers', () => {
  const body = async (path: string) => (await fixtureAnswer('GET', at(path)).json()) as never;

  it('give the person one organization', async () => {
    const me: { organizations: { id: string; role: string }[] } = await body('/api/v1/me');
    expect(me.organizations).toHaveLength(1);
  });

  it('give the same wells every time, cut to the box asked for', async () => {
    interface Wells {
      wells: { uwi: string; licenceNumber: string; surface: [number, number] }[];
    }
    const all: Wells = await body('/api/v1/petroleum/st37/wells');
    const again: Wells = await body('/api/v1/petroleum/st37/wells');
    expect(all.wells).toHaveLength(320);
    expect(again).toEqual(all);
    const some: Wells = await body(
      '/api/v1/petroleum/st37/wells?west=-117&south=54.4&east=-116&north=54.8',
    );
    expect(some.wells.length).toBeGreaterThan(0);
    expect(some.wells.length).toBeLessThan(320);
    expect(some.wells.every((w) => w.surface[0] >= -117 && w.surface[0] <= -116)).toBe(true);
  });

  it('carry identifiers no real well or licence can have', async () => {
    const { wells }: { wells: { uwi: string; licenceNumber: string }[] } = await body(
      '/api/v1/petroleum/st37/wells',
    );
    expect(new Set(wells.map((w) => w.uwi)).size).toBe(wells.length);
    for (const well of wells) {
      // Section 00 and meridian W0 do not exist; the AER's licence numbers do not begin with X.
      expect(well.uwi).toMatch(/^100\/\d{2}-00-\d{3}-\d{2}W0\/00$/);
      expect(well.licenceNumber).toMatch(/^X\d{6}$/);
    }
  });
});

describe('the app itself cannot reach the fixtures', () => {
  const SRC = join(__dirname, '..');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return path === __dirname ? [] : files(path);
      return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });

  it('nothing outside src/gallery names it', () => {
    const naming = files(SRC).filter((path) => /gallery/i.test(readFileSync(path, 'utf8')));
    expect(naming).toEqual([]);
  });

  it('the production page and build do not name it', () => {
    const web = join(SRC, '..');
    expect(readFileSync(join(web, 'index.html'), 'utf8')).not.toMatch(/gallery/i);
    expect(readFileSync(join(web, 'vite.config.ts'), 'utf8')).not.toMatch(/gallery/i);
  });

  it('the fixture entry stops unless its own configuration started it', () => {
    const entry = readFileSync(join(__dirname, 'main.tsx'), 'utf8');
    const refusal = entry.indexOf("import.meta.env.VITE_FIXTURE_VIEW !== 'yes'");
    expect(refusal).toBeGreaterThan(-1);
    expect(refusal).toBeLessThan(entry.indexOf('installFixtures()'));
    // Every picture of the view says its records are made up (F-451-R1-02).
    expect(entry).toMatch(/data-fixture-notice[\s\S]*Made-up records/);
    expect(readFileSync(join(SRC, '..', 'vite.gallery.config.ts'), 'utf8')).not.toMatch(/proxy/);
  });
});
