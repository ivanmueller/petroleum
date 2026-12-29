import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// The home page's sizes come from one published system and no other (F-541; docs/DESIGN_REFERENCES.md,
// "The home page's sizes"): a value that is not on its scale is a new design decision, for the owner.

const css = readFileSync('src/styles/home.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every pixel value given to these properties, a minus sign dropped. */
const pixels = (property: string) =>
  [...css.matchAll(new RegExp(`(?<![-\\w])(?:${property}):([^;]+);`, 'g'))].flatMap(([, value]) =>
    [...(value ?? '').matchAll(/([\d.]+)px/g)].map((m) => Number(m[1])),
  );

describe('the home page keeps to its scale', () => {
  it('text in three sizes; a phone’s search field alone is 16 px, so it does not zoom in', () => {
    const sizes = pixels('font-size');
    expect(new Set(sizes)).toEqual(new Set([12, 13, 16, 18]));
    expect(sizes.filter((s) => s === 16)).toHaveLength(1);
  });

  it('every space from the scale', () => {
    const scale = [0, 2, 4, 8, 12, 16, 24, 32, 48];
    const spaces = pixels('(?:padding|margin)(?:-\\w+)?|gap');
    expect(spaces.length).toBeGreaterThan(60);
    expect(spaces.filter((s) => !scale.includes(s))).toEqual([]);
  });

  it('no two weights of bold', () => {
    const weights = [...css.matchAll(/font-weight: (\d+)/g)].map((m) => m[1]);
    expect(new Set(weights)).toEqual(new Set(['400', '600']));
  });

  it('the foot holds the note on the data, which on a phone is placed by it and not by the page', () => {
    expect(css).toMatch(/\.home-foot \{[^}]*position: relative;/);
  });
});
