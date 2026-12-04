import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { encodeSrgb, oklchToLinearRgb, type Rgb } from '../lib/colour';
import { PAPER_MAP } from '../lib/mapbox';

// Checks the colour tokens themselves: both themes define the same roles, every role points
// at a palette colour, and text stays readable (WCAG 2.2 AA) in the light and night themes.

// Vitest runs in apps/web.
const read = (name: string) => readFileSync(`src/styles/tokens/${name}`, 'utf8');
const palette = read('palette.css');
const themes = read('themes.css');

const STATUS_ROLES = ['info', 'success', 'caution', 'warning', 'danger', 'bid', 'offer'] as const;
/** The Grains page's family colours (themes.css). */
const GRAIN_FAMILIES = ['wheat', 'coarse', 'oilseed', 'pulse', 'special'] as const;

function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The custom properties declared in the rule for `selector`. */
function declarations(css: string, selector: string): Map<string, string> {
  const source = withoutComments(css);
  const start = source.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no ${selector} rule`);
  const body = source.slice(start, source.indexOf('}', start));
  return new Map(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((match) => [
      match[1] ?? '',
      (match[2] ?? '').trim(),
    ]),
  );
}

const PALETTE = declarations(palette, ':root');
const LIGHT = declarations(themes, ':root');
const DARK = declarations(themes, '.dark');

interface Paint {
  /** Linear-light sRGB. */
  rgb: Rgb;
  alpha: number;
}

const VAR = /^var\(--([\w-]+)\)$/;
/** A see-through wash of a palette colour, as the night theme's tints use. */
const WASH = /^color-mix\(in oklch, var\(--([\w-]+)\) ([\d.]+)%, transparent\)$/;

/** A theme role's colour, following var() references and washes into the palette. */
function paint(theme: Map<string, string>, role: string): Paint {
  let value = theme.get(role) ?? PALETTE.get(role);
  let alpha = 1;
  for (let depth = 0; depth < 5; depth += 1) {
    const wash = WASH.exec(value ?? '');
    const name = wash?.[1] ?? VAR.exec(value ?? '')?.[1];
    if (name === undefined) break;
    if (wash) alpha *= Number(wash[2]) / 100;
    value = theme.get(name) ?? PALETTE.get(name);
  }
  const match = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value ?? '');
  if (!match) throw new Error(`--${role} is not built from an oklch() colour: ${String(value)}`);
  return { rgb: oklchToLinearRgb(Number(match[1]), Number(match[2]), Number(match[3])), alpha };
}

const encode = encodeSrgb;
const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** A see-through colour laid over an opaque one, blended as browsers do (in gamma sRGB). */
function over(top: Paint, bottom: Rgb): Rgb {
  return top.rgb.map((v, i) =>
    decode(encode(v) * top.alpha + encode(bottom[i] ?? 0) * (1 - top.alpha)),
  ) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: Rgb, b: Rgb): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Contrast of text on a surface; a see-through surface is checked on the page and on a card. */
function contrast(theme: Map<string, string>, text: string, surface: string): number {
  const ink = paint(theme, text);
  if (ink.alpha !== 1) throw new Error(`--${text} must be opaque`);
  const fill = paint(theme, surface);
  const bases =
    fill.alpha === 1
      ? [fill.rgb]
      : ['background', 'card'].map((base) => over(fill, paint(theme, base).rgb));
  return Math.min(...bases.map((base) => ratio(ink.rgb, base)));
}

/** [text, surface] pairs that must reach 4.5:1, the AA level for body text. */
const TEXT_PAIRS: [string, string][] = [
  ['foreground', 'background'],
  ['foreground', 'page'],
  ['muted-foreground', 'page'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'popover'],
  ['muted-foreground', 'sidebar'],
  ['muted-foreground', 'sidebar-accent'],
  ['accent-foreground', 'accent'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
  ['faint-foreground', 'background'],
  ['faint-foreground', 'card'],
  ['faint-foreground', 'popover'],
  // Links and anything picked out in the accent (F-436).
  ['highlight', 'background'],
  ['highlight', 'page'],
  ['highlight', 'card'],
  ['highlight', 'popover'],
  ['highlight-foreground', 'highlight'],
  ['foreground', 'highlight-subtle'],
  ['map-label', 'map-land'],
  ['map-label', 'map-water'],
  ...STATUS_ROLES.flatMap((role): [string, string][] => [
    [role, 'background'],
    [role, 'page'],
    [role, 'card'],
    [role, `${role}-subtle`],
    ['foreground', `${role}-subtle`],
    [`${role}-solid-foreground`, `${role}-solid`],
  ]),
  ...GRAIN_FAMILIES.flatMap((family): [string, string][] => [
    [`grain-${family}`, 'background'],
    [`grain-${family}`, 'card'],
    [`grain-${family}`, `grain-${family}-subtle`],
    ['foreground', `grain-${family}-subtle`],
  ]),
  // What Claude drafted (F-115, F-116).
  ['claude', 'background'],
  ['claude', 'card'],
  ['claude', 'claude-subtle'],
  ['foreground', 'claude-subtle'],
  ['muted-foreground', 'claude-subtle'],
];

/** Pairs for non-text elements (focus ring), which need 3:1. */
const GRAPHIC_PAIRS: [string, string][] = [
  ['ring', 'background'],
  ['ring', 'page'],
  ['ring', 'card'],
  // Claude's logo and a draft's edge, on the page and on cards. On a draft's own cream it is
  // kept in the logo's exact colour (#D97757, 2.9:1): a logo, always beside the words
  // "Drafted by Claude", which carry the meaning (F-116).
  ['claude-mark', 'background'],
  ['claude-mark', 'card'],
  // A switch or box that is on, against the surfaces it sits on (F-436).
  ['highlight', 'muted'],
  // Map pins on the base map.
  ['bid', 'map-land'],
  ['bid', 'map-water'],
  ['offer', 'map-land'],
  ['offer', 'map-water'],
  ['info', 'map-land'],
  ['info', 'map-water'],
];

// Telling colours apart (F-443). The measure is CIEDE2000 (ΔE00: Sharma, Wu and Dalal, 2005),
// on CIELAB with the D65 white, from the linear sRGB above. Colour blindness is simulated with
// Machado, Oliveira and Fernandes (2009) at full severity (protanopia, deuteranopia and
// tritanopia), applied to linear sRGB and clipped to the gamut. A ΔE00 of about 1 is the least
// most people notice side by side; the floors below are this project's, set for a line or a dot
// on the map that must be told from its neighbour at a glance, and are stated with each test.

type Matrix = [Rgb, Rgb, Rgb];
const VISION: [string, Matrix | null][] = [
  ['normal vision', null],
  [
    'protanopia',
    [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998],
    ],
  ],
  [
    'deuteranopia',
    [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
  ],
  [
    'tritanopia',
    [
      [1.255528, -0.076749, -0.178779],
      [-0.078411, 0.930809, 0.147602],
      [0.004733, 0.691367, 0.3039],
    ],
  ],
];

function simulate(rgb: Rgb, matrix: Matrix | null): Rgb {
  if (!matrix) return rgb;
  const clip = (v: number) => Math.min(1, Math.max(0, v));
  return matrix.map((row) => clip(row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])) as Rgb;
}

type Lab = [number, number, number];

/** Linear sRGB to CIELAB, D65 white. */
function toLab([r, g, b]: Rgb): Lab {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** CIEDE2000 colour difference (kL = kC = kH = 1). */
function deltaE2000([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const [ap1, ap2] = [(1 + g) * a1, (1 + g) * a2];
  const [c1, c2] = [Math.hypot(ap1, b1), Math.hypot(ap2, b2)];
  const hue = (b: number, a: number) =>
    a === 0 && b === 0 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  const [h1, h2] = [hue(b1, ap1), hue(b2, ap2)];
  let dh = 0;
  if (c1 * c2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dL = l2 - l1;
  const dC = c2 - c1;
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(rad(dh / 2));
  const lBar = (l1 + l2) / 2;
  const cpBar = (c1 + c2) / 2;
  let hBar = h1 + h2;
  if (c1 * c2 !== 0) {
    if (Math.abs(h1 - h2) > 180) hBar += hBar < 360 ? 360 : -360;
    hBar /= 2;
  }
  const t =
    1 -
    0.17 * Math.cos(rad(hBar - 30)) +
    0.24 * Math.cos(rad(2 * hBar)) +
    0.32 * Math.cos(rad(3 * hBar + 6)) -
    0.2 * Math.cos(rad(4 * hBar - 63));
  const sL = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sC = 1 + 0.045 * cpBar;
  const sH = 1 + 0.015 * cpBar * t;
  const rT =
    -Math.sin(rad(60 * Math.exp(-(((hBar - 275) / 25) ** 2)))) *
    2 *
    Math.sqrt(cpBar ** 7 / (cpBar ** 7 + 25 ** 7));
  return Math.sqrt((dL / sL) ** 2 + (dC / sC) ** 2 + (dH / sH) ** 2 + rT * (dC / sC) * (dH / sH));
}

/** How far apart two opaque roles are for an eye, as ΔE00. */
function difference(
  theme: Map<string, string>,
  one: string,
  other: string,
  matrix: Matrix | null,
): number {
  const [a, b] = [paint(theme, one), paint(theme, other)];
  if (a.alpha !== 1 || b.alpha !== 1) throw new Error(`--${one} and --${other} must be opaque`);
  return deltaE2000(toLab(simulate(a.rgb, matrix)), toLab(simulate(b.rgb, matrix)));
}

const CHARTS = Array.from({ length: 8 }, (_, i) => `chart-${String(i + 1)}`);
/** Least ΔE00 between neighbouring data colours (chart-n and chart-n+1), normal vision. */
const NEIGHBOURS_NORMAL = 20;
/** Least ΔE00 between neighbouring data colours for each simulated colour blindness. */
const NEIGHBOURS_COLOUR_BLIND = 12;
/** Least ΔE00 between any two data colours, normal vision: no two may be near-equal. */
const ANY_TWO_NORMAL = 15;
/** The map's surfaces: land, water and borders, each pair, every eye. */
const MAP_SURFACES = ['map-land', 'map-water', 'map-border'] as const;
const MAP_SURFACES_LEAST = 3;

/** "#rrggbb" to linear sRGB. */
function fromHex(hex: string): Rgb {
  return [1, 3, 5].map((at) => decode(Number.parseInt(hex.slice(at, at + 2), 16) / 255)) as Rgb;
}

describe('colour tokens', () => {
  it('defines the same roles in the light and night themes', () => {
    expect([...DARK.keys()].sort()).toEqual([...LIGHT.keys()].sort());
  });

  it('builds every colour role from the palette', () => {
    for (const theme of [LIGHT, DARK]) {
      for (const [role, value] of theme) {
        if (role.startsWith('shadow-') || role === 'overlay') continue;
        const name = (VAR.exec(value) ?? WASH.exec(value))?.[1];
        expect(name !== undefined && PALETTE.has(name), `--${role}: ${value}`).toBe(true);
      }
    }
  });

  for (const [name, theme] of [
    ['light', LIGHT],
    ['night', DARK],
  ] as const) {
    it(`keeps text readable in the ${name} theme (WCAG AA, 4.5:1)`, () => {
      for (const [text, surface] of TEXT_PAIRS) {
        expect(contrast(theme, text, surface), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`keeps the focus ring and map pins visible in the ${name} theme (3:1)`, () => {
      for (const [graphic, surface] of GRAPHIC_PAIRS) {
        expect(
          contrast(theme, graphic, surface),
          `${graphic} on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
      }
    });

    it(`keeps neighbouring data colours apart in the ${name} theme, with and without colour blindness (F-443)`, () => {
      for (const [eye, matrix] of VISION) {
        const least = matrix ? NEIGHBOURS_COLOUR_BLIND : NEIGHBOURS_NORMAL;
        for (const [index, chart] of CHARTS.slice(0, -1).entries()) {
          const next = CHARTS[index + 1] ?? '';
          expect(
            difference(theme, chart, next, matrix),
            `${chart} and ${next}, ${eye}`,
          ).toBeGreaterThanOrEqual(least);
        }
      }
    });

    it(`keeps no two data colours near-equal in the ${name} theme (F-443)`, () => {
      for (const [index, chart] of CHARTS.entries()) {
        for (const other of CHARTS.slice(index + 1)) {
          expect(
            difference(theme, chart, other, null),
            `${chart} and ${other}`,
          ).toBeGreaterThanOrEqual(ANY_TWO_NORMAL);
        }
      }
    });

    it(`keeps the map's land, water and borders apart in the ${name} theme (F-443)`, () => {
      for (const [eye, matrix] of VISION) {
        for (const [index, surface] of MAP_SURFACES.entries()) {
          for (const other of MAP_SURFACES.slice(index + 1)) {
            expect(
              difference(theme, surface, other, matrix),
              `${surface} and ${other}, ${eye}`,
            ).toBeGreaterThanOrEqual(MAP_SURFACES_LEAST);
          }
        }
      }
    });
  }

  // The oil and gas map's light base map is drawn in PAPER_MAP (lib/mapbox.ts), not the light
  // theme's map tokens (F-443-D1-01): its land, water and borders are held to the same floor.
  it("keeps the oil and gas map's paper land, water and borders apart (F-443)", () => {
    const paper = { land: PAPER_MAP.land, water: PAPER_MAP.water, border: PAPER_MAP.border };
    const names = Object.keys(paper) as (keyof typeof paper)[];
    for (const [eye, matrix] of VISION) {
      for (const [index, surface] of names.entries()) {
        for (const other of names.slice(index + 1)) {
          const [a, b] = [fromHex(paper[surface]), fromHex(paper[other])];
          expect(
            deltaE2000(toLab(simulate(a, matrix)), toLab(simulate(b, matrix))),
            `paper ${surface} and ${other}, ${eye}`,
          ).toBeGreaterThanOrEqual(MAP_SURFACES_LEAST);
        }
      }
    }
  });

  it('marks hover and the active menu item apart from every surface (F-436)', () => {
    for (const theme of [LIGHT, DARK]) {
      for (const surface of ['background', 'card', 'popover']) {
        expect(theme.get('accent'), `accent on ${surface}`).not.toBe(theme.get(surface));
      }
    }
  });

  it('measures colour differences like the published reference values (F-443)', () => {
    // Sharma, Wu and Dalal (2005), table 1: pairs 1, 7, 17 and 25.
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE2000([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 4);
    expect(deltaE2000([50, 2.5, 0], [56, -27, -3])).toBeCloseTo(31.903, 3);
    expect(deltaE2000([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387])).toBeCloseTo(
      1.2644,
      4,
    );
    // Each simulation leaves white white (its rows sum to 1), and moves red for the red and
    // green blindnesses far more than for tritanopia.
    const white: Rgb = [1, 1, 1];
    const red: Rgb = [1, 0, 0];
    for (const [, matrix] of VISION) {
      expect(deltaE2000(toLab(simulate(white, matrix)), toLab(white))).toBeLessThan(0.5);
    }
    const shift = (matrix: Matrix | null) => deltaE2000(toLab(simulate(red, matrix)), toLab(red));
    const [, protan, deutan, tritan] = VISION.map(([, matrix]) => shift(matrix));
    expect(Math.min(protan ?? 0, deutan ?? 0)).toBeGreaterThan(2 * (tritan ?? 0));
  });

  it('computes contrast like the WCAG reference values', () => {
    // Black on white is 21:1; Tailwind's neutral-500 (#737373) on white is 4.74:1. Black at
    // 50% over white blends (in gamma sRGB) to #808080, 3.95:1 against white.
    const reference = new Map([
      ['ink', 'var(--black)'],
      ['paper', 'var(--white)'],
      ['grey', 'oklch(0.556 0 0)'],
      ['veil', 'color-mix(in oklch, var(--black) 50%, transparent)'],
      ['background', 'var(--white)'],
      ['card', 'var(--white)'],
    ]);
    expect(contrast(reference, 'ink', 'paper')).toBeCloseTo(21, 1);
    expect(contrast(reference, 'grey', 'paper')).toBeCloseTo(4.74, 1);
    expect(contrast(reference, 'paper', 'veil')).toBeCloseTo(3.95, 1);
  });
});
