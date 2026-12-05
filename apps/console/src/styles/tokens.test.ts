import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { contrast, deltaE2000, over, parseHex, simulate, VISIONS, type Srgb } from './colour';
import {
  BASE_MAP_LIGHT,
  DATA_COLOURS,
  DATA_OTHER,
  GLASS_ALPHA,
  RAW,
  ROLES,
  SATELLITE_DARKEST,
  cssProperties,
} from './tokens';

// The checks "The palette" lists for the new app's tokens (docs/DESIGN_REFERENCES.md; F-443,
// F-455-D1-03), written with them (F-456-4).

const hex = parseHex;
/** WCAG 2 AA: text 4.5:1; keyboard focus and other parts of a control 3:1. */
const TEXT = 4.5;
const NON_TEXT = 3;
/** CIEDE2000 difference under which two colours are taken as not told apart. */
const APART = 10;

const TEXT_ROLES = ['text', 'textQuiet'] as const;
const OPAQUE_GROUNDS = ['ground', 'panel', 'tint'] as const;

/**
 * What a glass panel's text actually sits on: the glass laid over the base map behind it. The
 * Light map's darkest parts are its colours as the board sets them (the 22 px blur spreads its thin
 * labels into the land around them); Satellite's darkest part is taken as near-black.
 */
const GLASS_BACKDROPS: { name: string; glass: Srgb }[] = [
  ...Object.entries(BASE_MAP_LIGHT).map(([name, colour]) => ({
    name: `glass over the Light map's ${name}`,
    glass: over(hex(ROLES.glass), GLASS_ALPHA.light, hex(colour)),
  })),
  {
    name: 'glass over the darkest of the Satellite picture',
    glass: over(hex(ROLES.glass), GLASS_ALPHA.satellite, hex(SATELLITE_DARKEST)),
  },
];

describe('text contrast (WCAG AA)', () => {
  for (const text of TEXT_ROLES)
    for (const ground of OPAQUE_GROUNDS)
      it(`${text} on ${ground}`, () => {
        expect(contrast(hex(ROLES[text]), hex(ROLES[ground]))).toBeGreaterThanOrEqual(TEXT);
      });

  it('the main button’s text on the main button', () => {
    expect(contrast(hex(ROLES.actionText), hex(ROLES.action))).toBeGreaterThanOrEqual(TEXT);
  });

  it('the account initials on their round', () => {
    expect(contrast(hex(ROLES.actionText), hex(ROLES.avatar))).toBeGreaterThanOrEqual(TEXT);
  });

  for (const { name, glass } of GLASS_BACKDROPS)
    for (const text of TEXT_ROLES)
      it(`${text} on ${name}`, () => {
        expect(contrast(hex(ROLES[text]), glass)).toBeGreaterThanOrEqual(TEXT);
      });
});

describe('keyboard focus (3:1)', () => {
  for (const ground of OPAQUE_GROUNDS)
    it(`the focus outline on ${ground}`, () => {
      expect(contrast(hex(ROLES.focus), hex(ROLES[ground]))).toBeGreaterThanOrEqual(NON_TEXT);
    });
  for (const { name, glass } of GLASS_BACKDROPS)
    it(`the focus outline on ${name}`, () => {
      expect(contrast(hex(ROLES.focus), glass)).toBeGreaterThanOrEqual(NON_TEXT);
    });
});

describe('neighbouring data colours apart, with and without colour blindness', () => {
  const order = [...DATA_COLOURS, DATA_OTHER];
  for (const vision of VISIONS)
    for (let i = 0; i + 1 < order.length; i += 1) {
      const a = order[i] ?? '';
      const b = order[i + 1] ?? '';
      it(`${a} and ${b}, ${vision}`, () => {
        expect(deltaE2000(simulate(hex(a), vision), simulate(hex(b), vision))).toBeGreaterThan(
          APART,
        );
      });
    }
});

describe("the base map's land and water apart, with and without colour blindness", () => {
  // Borders are Mapbox's own on both maps: the board does not colour them (map/baseMap.ts).
  for (const vision of VISIONS)
    it(vision, () => {
      const land = simulate(hex(BASE_MAP_LIGHT.land), vision);
      const water = simulate(hex(BASE_MAP_LIGHT.water), vision);
      expect(deltaE2000(land, water)).toBeGreaterThan(APART);
    });
});

describe('the layers', () => {
  it('every role points at a raw value', () => {
    const raw = new Set<string>(Object.values(RAW));
    for (const [role, value] of Object.entries(ROLES)) expect(raw.has(value), role).toBe(true);
  });

  it('a status colour is never a data colour', () => {
    const data = new Set<string>([...DATA_COLOURS, DATA_OTHER]);
    expect(data.has(ROLES.positive)).toBe(false);
  });

  it('every custom property is named and set', () => {
    for (const [name, value] of Object.entries(cssProperties())) {
      expect(name).toMatch(/^--[a-z-]+$/);
      expect(value).not.toBe('');
    }
  });

  it('no file of src/ but the tokens holds a colour value', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path);
      }
    };
    walk('src');
    const allowed = new Set([
      join('src', 'styles', 'tokens.ts'),
      join('src', 'styles', 'colour.ts'),
    ]);
    const colour = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
    const offenders = files.filter((f) => !allowed.has(f) && colour.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
