import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import viteConfig from '../vite.config';

// The console is served by the Worker from the real app's build folder (F-456-4). The real app's
// build empties that whole folder, so the console must be built after it, into its own folder.

describe('where the console is built', () => {
  it('the root build builds the console last, after every other package', () => {
    const root = JSON.parse(readFileSync('../../package.json', 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(root.scripts.build).toBe(
      "pnpm -r --if-present --filter '!@petroleum/console' build && pnpm --filter @petroleum/console build",
    );
  });

  it('into /console/ of the real app’s build folder, emptying only that', () => {
    const config =
      typeof viteConfig === 'function'
        ? viteConfig({ command: 'build', mode: 'production', isSsrBuild: false, isPreview: false })
        : viteConfig;
    expect(config).toMatchObject({
      base: '/console/',
      build: { outDir: '../web/dist/console', emptyOutDir: true },
    });
  });

  it('the Worker serves that folder', () => {
    const wrangler = readFileSync('../api/wrangler.jsonc', 'utf8');
    expect(wrangler).toContain('"directory": "../web/dist"');
  });
});
