// The domain's files import one another without an extension ("./st37"), as the bundlers read them; Node
// does not. Imported before any of them, this lets a loader use the rules the page uses, without an
// install (F-569-6). Only a relative import from a file of packages/domain/src, and only to a .ts there.
import { registerHooks } from 'node:module';

const DOMAIN = new URL('../packages/domain/src/', import.meta.url).href;

registerHooks({
  resolve(specifier, context, next) {
    const inside = context.parentURL?.startsWith(DOMAIN) && /^\.\/[A-Za-z0-9]+$/.test(specifier);
    return next(inside ? `${specifier}.ts` : specifier, context);
  },
});
