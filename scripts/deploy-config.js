// Writes the Worker's configuration for a deploy (apps/api/wrangler.deploy.json, gitignored) from
// apps/api/wrangler.jsonc, adding the accounts database connection (the HYPERDRIVE binding, as
// app_api) when the repository variable ACCOUNTS_HYPERDRIVE_ID holds its ID. The owner creates that
// connection in Cloudflare once the first deploy has applied the migrations (docs/SETUP.md), so
// connecting sign-in is a setting, not a change to the code.
//
//   node scripts/deploy-config.js        reads ACCOUNTS_HYPERDRIVE_ID; exit 1 when it is malformed
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const HYPERDRIVE_ID = /^[0-9a-f]{32}$/;

/** The deploy's configuration: `jsonc` parsed, with the accounts binding when `id` is given. */
export function deployConfig(jsonc, id) {
  const parsed = ts.parseConfigFileTextToJson('wrangler.jsonc', jsonc);
  if (parsed.error) throw new Error('apps/api/wrangler.jsonc does not parse.');
  const config = parsed.config;
  const staging = config.env?.staging;
  if (!staging) throw new Error('apps/api/wrangler.jsonc has no env.staging.');
  const bindings = (staging.hyperdrive ?? []).filter((b) => b.binding !== 'HYPERDRIVE');
  if (id) {
    if (!HYPERDRIVE_ID.test(id))
      throw new Error('ACCOUNTS_HYPERDRIVE_ID is not a Hyperdrive ID (32 letters a-f and digits).');
    if (bindings.some((b) => b.id === id))
      throw new Error(
        'ACCOUNTS_HYPERDRIVE_ID is the oil and gas connection, not the accounts one.',
      );
    bindings.push({ binding: 'HYPERDRIVE', id });
  }
  staging.hyperdrive = bindings;
  return config;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = new URL('../apps/api/wrangler.jsonc', import.meta.url);
  const target = new URL('../apps/api/wrangler.deploy.json', import.meta.url);
  const id = (process.env.ACCOUNTS_HYPERDRIVE_ID ?? '').trim();
  try {
    const config = deployConfig(readFileSync(source, 'utf8'), id);
    writeFileSync(target, `${JSON.stringify(config, null, 2)}\n`);
    console.log(
      id
        ? 'Deploy configuration written, with the accounts connection.'
        : 'Deploy configuration written, without the accounts connection (ACCOUNTS_HYPERDRIVE_ID is not set yet): sign-in will not work until it is.',
    );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
