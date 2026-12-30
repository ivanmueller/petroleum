import { existsSync, readdirSync, readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

// Every piece of the parcel's page is signed with the pictures it is drawn from (the owner,
// 2026-12-30, F-552: "so that it doesn't lose track"): a `Follows:` line at the head of its file, each
// naming a picture that is in the library and that the item lists for the page.

const ROOT = '../..';
const LIBRARY = 'docs/design/references/';
const item = ['F-552', 'F-553', 'F-554', 'F-557']
  .map((id) => readFileSync(`${ROOT}/docs/items/${id}.md`, 'utf8'))
  .join('\n');
const pieces = readdirSync('src/parcel').filter((f) => f.endsWith('.tsx') && !f.includes('.test.'));

it.each(pieces)('%s names the pictures it follows', (file) => {
  const [head = ''] = readFileSync(`src/parcel/${file}`, 'utf8').split('\nimport ');
  const pictures = [...head.matchAll(/^\/\/ Follows: (\S+)/gm)].map((m) => m[1] ?? '');
  expect(pictures.length).toBeGreaterThan(0);
  for (const picture of pictures) {
    expect(picture.startsWith(LIBRARY)).toBe(true);
    expect(existsSync(`${ROOT}/${picture}`), picture).toBe(true);
    expect(item, picture).toContain(picture.slice(LIBRARY.length));
  }
});

it('every picture the item names is in the library', () => {
  const named = [
    ...item.matchAll(/`((?:stripe|macro|linear|novi|tradingview|felt)\/[\w-]+\.jpg)`/g),
  ];
  expect(named.length).toBeGreaterThan(5);
  for (const [, picture = ''] of named)
    expect(existsSync(`${ROOT}/${LIBRARY}${picture}`)).toBe(true);
});
