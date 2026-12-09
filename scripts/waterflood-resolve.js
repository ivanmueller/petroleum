// A module resolution hook for scripts/run-waterflood.js (F-523-2-D1-01): Node's type stripping
// does not add an extension to an import, and the domain package's modules import each other
// without one ('./waterflood'), as its bundler-style TypeScript expects. Only a relative import
// with no extension, from a file inside packages/domain/src, is tried again with `.ts`; everything
// else resolves as Node resolves it.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DOMAIN = new URL('../packages/domain/src/', import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  const parent = context.parentURL ?? '';
  if (
    parent.startsWith(DOMAIN) &&
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    !/\.[a-z]+$/i.test(specifier)
  ) {
    const candidate = new URL(`${specifier}.ts`, parent);
    if (candidate.href.startsWith(DOMAIN) && existsSync(fileURLToPath(candidate))) {
      return nextResolve(candidate.href, context);
    }
  }
  return nextResolve(specifier, context);
}
