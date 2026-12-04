// Tests of the design loop's measuring (F-453): scripts/design-lib.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  choosePieces,
  classify,
  lengthPx,
  parseColour,
  parseTokens,
  radiusPx,
  report,
  shadowIsNothing,
} from './design-lib.js';

const SCALES = readFileSync(
  new URL('../apps/web/src/styles/tokens/scales.css', import.meta.url),
  'utf8',
);

const CSS = `
@theme {
  --font-sans:
    'IBM Plex Sans Variable', 'IBM Plex Sans', ui-sans-serif, sans-serif;
  --font-mono: 'IBM Plex Mono', monospace;
  --text-*: initial;
  --text-xs: 0.75rem;
  --text-xs--line-height: 1rem;
  --text-sm: 0.875rem; /* body */
  --text-sm--line-height: 1.25rem;
  --spacing: 0.25rem;
  --spacing-layers: 17rem;
  --radius-sm: 0.25rem;
  --radius-full: 9999px;
  --radius-control: var(--radius-sm);
  --radius-inset: max(0px, calc(var(--radius-control) - 0.125rem));
  /* --radius-ghost: 3px; */
}
@theme inline {
  --color-*: initial;
  --color-card: var(--card);
  --color-border: var(--border);
}`;

const allowed = () => ({
  ...parseTokens(CSS),
  colourValues: { card: 'rgb(255, 255, 255)', border: 'rgb(200, 205, 210)' },
  shadowValues: { md: 'rgba(0, 0, 0, 0.1) 0px 4px 12px -2px' },
});

const element = (over) => ({
  where: 'div',
  box: { width: 200, height: 100 },
  spacing: {},
  radii: [],
  colours: {},
  shadow: 'none',
  ...over,
});

test('reads rem and px lengths, and nothing else, as lengths', () => {
  assert.equal(lengthPx('1.25rem'), 20);
  assert.equal(lengthPx('20px'), 20);
  assert.equal(lengthPx('0'), 0);
  assert.equal(lengthPx('.5rem'), 8);
  assert.equal(lengthPx('calc(1rem - 2px)'), null);
  assert.equal(lengthPx('50%'), null);
});

test('parses the type steps with their line heights, the corners and the named layout sizes', () => {
  const tokens = parseTokens(CSS);
  assert.deepEqual(tokens.type, [
    { name: 'xs', size: 12, lineHeight: 16 },
    { name: 'sm', size: 14, lineHeight: 20 },
  ]);
  assert.deepEqual(
    tokens.radii.map((r) => [r.name, r.px]),
    [
      ['sm', 4],
      ['full', 9999],
      ['control', 4],
    ],
  );
  assert.deepEqual(tokens.layout, [{ name: 'layers', px: 272 }]);
  assert.deepEqual(tokens.colours, [
    { name: 'card', variable: '--card' },
    { name: 'border', variable: '--border' },
  ]);
});

test('a token whose value needs arithmetic is listed as skipped, never guessed', () => {
  assert.deepEqual(parseTokens(CSS).skipped, ['--radius-inset']);
});

test('a declaration inside a comment is not a token', () => {
  assert.equal(
    parseTokens(CSS).radii.some((r) => r.name === 'ghost'),
    false,
  );
});

test('reads the colour forms a browser reports', () => {
  assert.deepEqual(parseColour('rgb(1, 2, 3)'), { rgb: '1,2,3', alpha: 1 });
  assert.deepEqual(parseColour('rgba(1, 2, 3, 0.5)'), { rgb: '1,2,3', alpha: 0.5 });
  assert.deepEqual(parseColour('rgb(1 2 3 / 50%)'), { rgb: '1,2,3', alpha: 0.5 });
  assert.deepEqual(parseColour('transparent'), { rgb: '0,0,0', alpha: 0 });
  assert.equal(parseColour('oklch(0.5 0.1 200)'), null);
});

test('a value on the ladders is counted as in use and not reported', () => {
  const result = classify(
    [
      element({
        type: { size: 14, lineHeight: 20, weight: 500, family: 'IBM Plex Sans Variable' },
        spacing: { paddingTop: 8, paddingLeft: 12.000000190734863, gapRow: 4, marginTop: -8 },
        radii: [4, 4, 4, 4],
        colours: { text: 'rgb(255, 255, 255)', border: 'rgb(200, 205, 210)' },
        shadow: 'rgba(0, 0, 0, 0.1) 0px 4px 12px -2px',
      }),
    ],
    allowed(),
  );
  assert.deepEqual(result.raw, []);
  assert.ok(result.inUse.some((u) => u.family === 'text size' && u.value === 'sm (14px)'));
  assert.ok(result.inUse.some((u) => u.family === 'margin' && u.value === '8px'));
  assert.ok(result.inUse.some((u) => u.family === 'colour' && u.value === 'card'));
});

test('each kind of raw value is reported with where it is', () => {
  const result = classify(
    [
      element({
        where: 'aside[Layers] > button',
        control: true,
        box: { width: 120, height: 30 },
        type: { size: 13, lineHeight: 18, weight: 700, family: 'Arial' },
        spacing: { paddingTop: 6, gapColumn: 10 },
        radii: [3],
        colours: { background: 'rgb(250, 240, 230)', text: 'oklch(0.5 0.1 200)' },
        shadow: 'rgb(0, 0, 0) 0px 1px 2px 0px',
      }),
    ],
    allowed(),
  );
  const families = result.raw.map((r) => r.family).sort();
  assert.deepEqual(families, [
    'colour',
    'colour',
    'control height',
    'corner',
    'face',
    'gap',
    'padding',
    'shadow',
    'text size',
    'weight',
  ]);
  assert.ok(result.raw.every((r) => r.where[0] === 'aside[Layers] > button'));
});

test('a type face that is not ours is reported; ours are not (F-453-R1-01)', () => {
  const text = (family) => element({ type: { size: 14, lineHeight: 20, weight: 400, family } });
  assert.deepEqual(
    classify([text('Arial')], allowed()).raw.map((r) => [r.family, r.value]),
    [['face', 'Arial']],
  );
  assert.deepEqual(
    classify([text('IBM Plex Sans Variable'), text('IBM Plex Mono')], allowed()).raw,
    [],
  );
  assert.deepEqual(parseTokens(CSS).faces, [
    'IBM Plex Sans Variable',
    'IBM Plex Sans',
    'ui-sans-serif',
    'sans-serif',
    'IBM Plex Mono',
    'monospace',
  ]);
});

test('a line height that is not its step’s own is reported', () => {
  const result = classify(
    [element({ type: { size: 14, lineHeight: 24, weight: 400, family: 'IBM Plex Sans' } })],
    allowed(),
  );
  assert.deepEqual(
    result.raw.map((r) => [r.family, r.value]),
    [['line height', '24px on sm']],
  );
});

test('a line height that is not a length is reported, not passed over (F-453-BOT-01)', () => {
  const result = classify(
    [element({ type: { size: 14, lineHeight: null, weight: 400, family: 'IBM Plex Sans' } })],
    allowed(),
  );
  assert.deepEqual(
    result.raw.map((r) => [r.family, r.value]),
    [['line height', 'not a length on sm']],
  );
});

test('a corner given as a percentage is worked out, not taken as full (F-453-BOT-02)', () => {
  const box = { width: 200, height: 100 };
  assert.equal(radiusPx('10%', box), 10);
  assert.equal(radiusPx('50%', box), 50);
  assert.equal(radiusPx('4px', box), 4);
  assert.equal(radiusPx('10% 20%', box), 10);
  assert.equal(radiusPx(6, box), 6);
  assert.equal(radiusPx('calc(1px + 2%)', box), null);
  const raw = (radii) => classify([element({ box, radii })], allowed()).raw.map((r) => r.value);
  assert.deepEqual(raw(['10%']), ['10px']);
  assert.deepEqual(raw(['4%']), []);
  assert.deepEqual(raw(['50%', '9999px']), []);
  assert.deepEqual(raw(['calc(1px + 2%)']), ['calc(1px + 2%)']);
});

test('zero, a named layout size, a full corner and a see-through colour are never raw', () => {
  const result = classify(
    [
      element({
        box: { width: 24, height: 24 },
        spacing: { paddingTop: 0, marginLeft: 272, gapRow: null },
        radii: [9999, 12],
        colours: { background: 'rgba(0, 0, 0, 0)', border: 'rgba(255, 255, 255, 0.4)' },
      }),
    ],
    allowed(),
  );
  assert.deepEqual(result.raw, []);
  assert.ok(result.inUse.some((u) => u.family === 'corner' && u.value === 'full' && u.count === 2));
  assert.ok(result.inUse.some((u) => u.family === 'colour at an opacity'));
});

test('a shadow whose every layer is see-through is no shadow', () => {
  const empty = 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px';
  assert.equal(shadowIsNothing(empty), true);
  assert.equal(shadowIsNothing(`${empty}, rgba(0, 0, 0, 0.1) 0px 1px 2px 0px`), false);
  assert.equal(shadowIsNothing('0px 1px 2px 0px'), false);
  assert.deepEqual(classify([element({ shadow: empty })], allowed()).raw, []);
});

test('the same raw value on many elements is one row with its count', () => {
  const many = Array.from({ length: 7 }, (_, i) =>
    element({ where: `li:${String(i)}`, spacing: { paddingTop: 6 } }),
  );
  const [row] = classify(many, allowed()).raw;
  assert.equal(row.count, 7);
  assert.equal(row.where.length, 5);
});

test('the report says so when the base map was not drawn, and lists what is raw', () => {
  const result = classify([element({ spacing: { paddingTop: 6 } })], allowed());
  const text = report({
    piece: 'map-legend',
    anchor: 'felt/a.jpg',
    commit: 'abc1234',
    viewport: { width: 1536, height: 1082 },
    noMap: true,
    result,
    skipped: ['--radius-inset'],
  });
  assert.match(text, /The base map was not drawn/);
  assert.match(text, /## Not our tokens: 1/);
  assert.match(text, /\| padding \| 6px \| 1 \|/);
  assert.match(text, /--radius-inset/);
});

test('an unknown piece is refused with the list; none asked means all', () => {
  assert.deepEqual(choosePieces(['a', 'b'], []), ['a', 'b']);
  assert.deepEqual(choosePieces(['a', 'b'], ['b']), ['b']);
  assert.throws(() => choosePieces(['a', 'b'], ['c']), /No such piece: c\. The pieces are: a, b\./);
});

test('the real token style sheet gives every family something to compare with', () => {
  const tokens = parseTokens(SCALES);
  assert.ok(tokens.type.length >= 8);
  assert.ok(
    tokens.faces.includes('IBM Plex Sans Variable') && tokens.faces.includes('IBM Plex Mono'),
  );
  assert.ok(tokens.type.every((t) => t.lineHeight !== null));
  // The token sheet as F-457 restored it (apps/web before 2026-12-03).
  assert.ok(tokens.radii.some((r) => r.name === 'base' && r.px === 8));
  assert.ok(tokens.layout.some((l) => l.name === 'sidebar' && l.px === 240));
  assert.ok(tokens.colours.some((c) => c.name === 'card' && c.variable === '--card'));
});
