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
 * name, and 500 for the name that starts a row, a tag, an answer and a tab;
 * since F-557 the figures over a part are 20 too, those after the first in 500. 16 is also a
 * phone's fields, so that the page does not zoom in when one is touched. Nowhere else.
 * The page's frame (F-558, its approved board) has 24 for the parcel and 14 for its line and its tabs,
 * and two spaces of its own: 20 under its head and 10 between its name and its tag. Its Overview has 32
 * for the figure read first, 14 for its words, and the board's spaces: 20 in the key, 36 between
 * the lists, 14 in a line of one, 6 by its arrow, and 20 between the figures on a phone. Its pop-ups and
 * boxes (F-558-3) have 6 over a pop-up and in its steps, and corners of 8. Rights and geology (F-558-6, its
 * approved board) has 14 under a line folded open; under its map (F-558-7), 14 for the legend's
 * title and its rows, and 6 over the ends of its colours. Wells (F-558-9, its approved board) has 14 for
 * a figure's unit, its chart's words and its menu, 28 under the chart, 44 for its scale, 10 and 6 in the
 * box at the pointer, 6 by a mark, and corners of 6 on that box and the menu. Its tables (F-558-10)
 * have 14 for their rows, 6 by a mark and in a stage, and 10 taken back over a company on a phone.
 */
const PARCEL = {
  parts: { 14: 0, 16: 0, 20: 0, 24: 0, 32: 0, 500: 0, spaces: [], corners: [] },
  app: { 14: 0, 16: 0, 20: 0, 24: 0, 32: 0, 500: 0, spaces: [300], corners: [] },
  home: {
    ...{ 14: 16, 16: 2, 20: 2, 24: 1, 32: 1, 500: 17 },
    spaces: [20, 10, 6, 20, 6, 28, 6, 44, 6, 10, 6, 6, 6, 6, 36, 14, 6, 6, 6, 6, 14, 20, 10],
    corners: [8, 6, 6, 8, 8],
  },
} as const;

for (const [name, more] of Object.entries(PARCEL))
  describe(`${name}.css keeps to the scale`, () => {
    const css = read(name);

    it('text in its sizes', () => {
      const sizes = pixels(css, 'font-size');
      expect(sizes.length).toBeGreaterThan(5);
      expect(sizes.filter((s) => ![12, 13, 14, 16, 18, 20, 24, 32].includes(s))).toEqual([]);
      for (const size of [14, 16, 20, 24, 32] as const)
        expect(sizes.filter((s) => s === size)).toHaveLength(more[size]);
    });

    it('every space from the scale', () => {
      const scale = [0, 2, 4, 8, 12, 16, 24, 32, 48];
      const spaces = pixels(css, '(?:padding|margin)(?:-\\w+)?|(?:row-|column-)?gap');
      expect(spaces.length).toBeGreaterThan(15);
      // 300: the table and the panels start where the layers column ends; its width, not a space.
      const off = spaces.filter((s) => !scale.includes(s));
      expect(off).toEqual(more.spaces);
    });

    it('its weights', () => {
      const weights = [...css.matchAll(/font-weight: (\w+)/g)].map((m) => m[1]);
      expect(new Set(weights.filter((w) => w !== '500'))).toEqual(new Set(['400', '600']));
      expect(weights.filter((w) => w === '500')).toHaveLength(more[500]);
    });

    it('corners: 4 on a control, 12 on a floating panel, 8 on a pop-up and a box, a drawn mark’s own, a pill or a circle', () => {
      const corners = pixels(css, 'border(?:-\\w+)*-radius');
      expect(corners.filter((c) => ![0, 1, 2, 4, 12, 24, 999].includes(c))).toEqual(more.corners);
    });
  });

it('a shared part is styled once: the pages’ own sheets do not give it a look of their own', () => {
  const parts = ['button', 'button-main', 'button-small', 'ib', 'ib-small', 'link', 'pill', 'tag'];
  for (const name of ['app', 'home'])
    for (const part of [...parts, 'line-tabs', 'switcher', 'menu', 'data-table'])
      expect(read(name), `.${part} in ${name}.css`).not.toMatch(new RegExp(`^\\.${part} \\{`, 'm'));
});
