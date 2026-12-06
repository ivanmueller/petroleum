// The made-up formations (F-475-5a): invented outlines and zones, served with the app, open to
// anyone, which is allowed only because none is real. Each formation is an invented, slightly
// ragged oval over the made-up area of the wells (lon -116.8 to -110.3, lat 49.3 to 59.7), a few
// with a hole; three have three zones, one has an empty list of zones, the rest none (so the layer
// shows all three states: none available, none found, some). Generated from a fixed seed.

import { FORMATION_OUTLINES } from '@grain/domain';

import type { FormationAnswer, FormationsSource, Point, Ring } from './answer';
import { inRing } from './limit';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

function oval(next: () => number, c: Point, rx: number, ry: number, n: number, turn: number): Ring {
  const ring: Ring = [];
  for (let i = 0; i < n; i += 1) {
    const th = (i / n) * Math.PI * 2;
    const j = 1 + (next() - 0.5) * 0.2;
    const x = Math.cos(th) * rx * j;
    const y = Math.sin(th) * ry * j;
    ring.push([
      round(c[0] + x * Math.cos(turn) - y * Math.sin(turn)),
      round(c[1] + x * Math.sin(turn) + y * Math.cos(turn)),
    ]);
  }
  const first = ring[0];
  if (first) ring.push([first[0], first[1]]);
  return ring;
}

/** The formations that have zones (three each), and the one with an empty list. */
const WITH_ZONES = new Set(['duvernay', 'montney', 'cardium']);
const EMPTY_ZONES = 'wilrich';
const HOLED = new Set(['montney', 'viking', 'leduc']);

export const MADE_UP_ZONES_DATE = '2026-12-03';

function build(): Map<string, FormationAnswer> {
  const out = new Map<string, FormationAnswer>();
  FORMATION_OUTLINES.forEach((f, i) => {
    const next = seeded(7001 + i * 31);
    const c: Point = [-116 + (i % 6) * 1.1 + next() * 0.5, 50.2 + Math.floor(i / 6) * 2.4 + next()];
    const turn = (next() - 0.5) * 1.2;
    const rx = 1.4 + next() * 1.2;
    const ry = 0.6 + next() * 0.5;
    const outer = oval(next, c, rx, ry, 44, turn);
    const polygon = HOLED.has(f.key)
      ? [outer, oval(next, [round(c[0] + rx * 0.2), c[1]], rx * 0.12, ry * 0.2, 12, 0).reverse()]
      : [outer];
    let zones: FormationAnswer['zones'] = null;
    if (f.key === EMPTY_ZONES) zones = [];
    else if (WITH_ZONES.has(f.key))
      zones = [0.25, 0.5, 0.75].map((t, k) => ({
        wells: 400 - k * 90 + Math.floor(next() * 40),
        ring: oval(
          next,
          [
            round(c[0] + (t - 0.5) * rx * 1.4 * Math.cos(turn)),
            round(c[1] + (t - 0.5) * rx * 1.4 * Math.sin(turn)),
          ],
          rx * 0.36,
          ry * 0.7,
          24,
          turn,
        ),
      }));
    out.set(f.key, {
      outline: [polygon],
      zones,
      zonesDate: zones === null ? null : MADE_UP_ZONES_DATE,
    });
  });
  return out;
}

let built: Map<string, FormationAnswer> | null = null;
const made = () => (built ??= build());

/**
 * The first formation whose made-up outline holds the point (a hole is outside), or null: the
 * made-up wells' `formation` (F-475-5b). The three with zones come first, so the layer's first
 * formation, the Duvernay, holds wells; the rest follow in the catalogue's order.
 */
export function madeUpFormationAt(p: Point): string | null {
  const order = [
    ...FORMATION_OUTLINES.filter((f) => WITH_ZONES.has(f.key)),
    ...FORMATION_OUTLINES.filter((f) => !WITH_ZONES.has(f.key)),
  ];
  for (const f of order) {
    const polys = made().get(f.key)?.outline ?? [];
    for (const poly of polys) {
      const [outer, ...holes] = poly;
      if (outer && inRing(p, outer) && !holes.some((h) => inRing(p, h))) return f.key;
    }
  }
  return null;
}

export function madeUpFormationsSource(): FormationsSource {
  const all = made();
  return {
    madeUp: true,
    formation(key, signal) {
      return new Promise((resolve, reject) => {
        const gone = () => {
          reject(new DOMException('Aborted', 'AbortError'));
        };
        if (signal.aborted) {
          gone();
          return;
        }
        const found = all.get(key);
        if (found) resolve(found);
        else reject(new Error('no such formation'));
      });
    },
  };
}
