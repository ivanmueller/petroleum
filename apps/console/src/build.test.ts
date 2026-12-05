import { readFileSync } from 'node:fs';

import { build } from 'vite';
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

describe('what the build keeps of the style sheet', () => {
  // The build's minifier once kept only the Safari-prefixed blur of the glass, which Chrome ignores,
  // so the live panels had no blur (F-471). The built sheet must keep the standard property.
  it('the glass keeps its standard backdrop-filter after minifying', async () => {
    const out = await build({
      configFile: './vite.config.ts',
      logLevel: 'silent',
      build: { write: false, emptyOutDir: false },
    });
    const outputs = (Array.isArray(out) ? out : [out]).flatMap((o) =>
      'output' in o ? o.output : [],
    );
    const css = outputs
      .filter((a) => a.type === 'asset' && a.fileName.endsWith('.css'))
      .map((a) => (a.type === 'asset' ? String(a.source) : ''))
      .join('');
    const glass = /\.glass\{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(glass).toMatch(/(^|[;{])backdrop-filter:var\(--glass-filter\)/);
    expect(glass).toMatch(/-webkit-backdrop-filter:var\(--glass-filter\)/);
  }, 120_000);
});
