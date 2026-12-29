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

/** Text of 16 px, a phone's fields alone, so that it does not zoom in when one is touched. */
const PHONE_FIELDS: Record<string, number> = { parts: 0, app: 0, home: 1 };

for (const [name, phoneFields] of Object.entries(PHONE_FIELDS))
  describe(`${name}.css keeps to the scale`, () => {
    const css = read(name);

    it('text in three sizes', () => {
      const sizes = pixels(css, 'font-size');
      expect(sizes.length).toBeGreaterThan(5);
      expect(sizes.filter((s) => ![12, 13, 16, 18].includes(s))).toEqual([]);
      expect(sizes.filter((s) => s === 16)).toHaveLength(phoneFields);
    });

    it('every space from the scale', () => {
      const scale = [0, 2, 4, 8, 12, 16, 24, 32, 48];
      const spaces = pixels(css, '(?:padding|margin)(?:-\\w+)?|(?:row-|column-)?gap');
      expect(spaces.length).toBeGreaterThan(15);
      // 300: the table and the panels start where the layers column ends; its width, not a space.
      const off = spaces.filter((s) => !scale.includes(s));
      expect(off).toEqual(name === 'app' ? [300] : []);
    });

    it('two weights', () => {
      const weights = [...css.matchAll(/font-weight: (\w+)/g)].map((m) => m[1]);
      expect(new Set(weights)).toEqual(new Set(['400', '600']));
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
