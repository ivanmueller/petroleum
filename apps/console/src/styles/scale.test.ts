import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Every page's sizes come from one published system and no other (F-541 for Home, F-551 for the map
// and the shared parts; docs/DESIGN_REFERENCES.md, "The home page's sizes"): a value that is not on
// its scale is a new design decision, for the owner.

const read = (name: string) =>
  readFileSync(`src/styles/${name}.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every pixel value given to these properties, a minus sign dropped. */
const pixels = (css: string, property: string) =>
  [...css.matchAll(new RegExp(`(?<![-\\w])(?:${property}):([^;]+);`, 'g'))].flatMap(([, value]) =>
    [...(value ?? '').matchAll(/([\d.]+)px/g)].map((m) => Number(m[1])),
  );

/**
 * A parcel's page has two more sizes and one more weight (F-556): 20 for the parcel, 16 for a part's
 * name and the one answer on Value, and 500 for the name that starts a row, a tag, an answer and a tab;
 * since F-557 the Overview's two figures are 20 too, the second in 500. 16 is also a
 * phone's fields, so that the page does not zoom in when one is touched. Nowhere else.
 */
const PARCEL = {
  parts: { 16: 0, 20: 0, 500: 0 },
  app: { 16: 0, 20: 0, 500: 0 },
  home: { 16: 3, 20: 2, 500: 3 },
};

for (const [name, more] of Object.entries(PARCEL))
  describe(`${name}.css keeps to the scale`, () => {
    const css = read(name);

    it('text in its sizes', () => {
      const sizes = pixels(css, 'font-size');
      expect(sizes.length).toBeGreaterThan(5);
      expect(sizes.filter((s) => ![12, 13, 16, 18, 20].includes(s))).toEqual([]);
      expect(sizes.filter((s) => s === 16)).toHaveLength(more[16]);
      expect(sizes.filter((s) => s === 20)).toHaveLength(more[20]);
    });

    it('every space from the scale', () => {
      const scale = [0, 2, 4, 8, 12, 16, 24, 32, 48];
      const spaces = pixels(css, '(?:padding|margin)(?:-\\w+)?|(?:row-|column-)?gap');
      expect(spaces.length).toBeGreaterThan(15);
      // 300: the table and the panels start where the layers column ends; its width, not a space.
      const off = spaces.filter((s) => !scale.includes(s));
      expect(off).toEqual(name === 'app' ? [300] : []);
    });

    it('its weights', () => {
      const weights = [...css.matchAll(/font-weight: (\w+)/g)].map((m) => m[1]);
      expect(new Set(weights.filter((w) => w !== '500'))).toEqual(new Set(['400', '600']));
      expect(weights.filter((w) => w === '500')).toHaveLength(more[500]);
    });

    it('corners: 4 on a control, 12 on a floating panel, a drawn mark’s own, a pill or a circle', () => {
      const corners = pixels(css, 'border(?:-\\w+)*-radius');
      expect(corners.filter((c) => ![0, 1, 2, 4, 12, 24, 999].includes(c))).toEqual([]);
    });
  });

it('a shared part is styled once: the pages’ own sheets do not give it a look of their own', () => {
  const parts = ['button', 'button-main', 'button-small', 'ib', 'ib-small', 'link', 'pill', 'tag'];
  for (const name of ['app', 'home'])
    for (const part of [...parts, 'line-tabs', 'switcher', 'menu', 'data-table'])
      expect(read(name), `.${part} in ${name}.css`).not.toMatch(new RegExp(`^\\.${part} \\{`, 'm'));
});
