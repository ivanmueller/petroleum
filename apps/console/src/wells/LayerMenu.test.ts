// Where a layer's menu opens (F-491; F-495-D1-03): the tallest menu, nine actions, kept on the
// screen. Made-up sizes only.

import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { menuPlace } from './LayerMenu';

const button = (top: number, bottom: number, right = 300) =>
  ({
    getBoundingClientRect: () => ({ top, bottom, right, left: right - 28 }),
  }) as unknown as HTMLElement;

const size = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
};

describe('where a layer’s menu opens (F-495-D1-03)', () => {
  afterEach(() => {
    size(1024, 768);
  });

  it('opens above its button where nine actions would not fit below', () => {
    size(1280, 760);
    // Below would end at 540 + 4 + 320 = 864, past the window: above instead.
    expect(menuPlace(button(512, 540)).top).toBe(512 - 4 - (9 * 32 + 32));
    expect(menuPlace(button(100, 128)).top).toBe(132);
  });

  it('scrolls in a window too short for it, so every action is reachable', () => {
    size(1280, 240);
    expect(menuPlace(button(100, 128)).top).toBe(8);
    const rule = /\.layer-menu \{[^}]*\}/.exec(readFileSync('src/styles/app.css', 'utf8'))?.[0];
    expect(rule).toContain('max-height: calc(100vh - 16px)');
    expect(rule).toContain('overflow-y: auto');
  });
});
