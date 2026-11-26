// Refuses to start the Worker with the copied staging configuration unless its sign-in and database
// point at this machine (Codex's review of 342c0cd). `apps/api/wrangler.jsonc` still names the other
// platform's hosted sign-in project for `--env staging` until step 2 repoints it, and a request with
// a token would otherwise be checked there. CI writes local values into apps/api/.dev.vars.staging
// before it starts the Worker; locally, `supabase start` gives them (README, "Quick start").
//
//   node scripts/require-local-auth.js [path to .dev.vars.staging]   exit 0, or 1 with the reason
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/** The reasons the variables in `text` (a .dev.vars file) are not all local; empty when they are. */
export function notLocal(text) {
  const vars = Object.fromEntries(
    text
      .split(/\r?\n/)
      .map((line) => /^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/.exec(line))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
  const reasons = [];
  for (const name of ['SUPABASE_URL', 'DATABASE_URL']) {
    if (!vars[name]) {
      reasons.push(`${name} is not set, so the copied staging value would be used.`);
      continue;
    }
    let host;
    try {
      host = new URL(vars[name]).hostname;
    } catch {
      reasons.push(`${name} is not an address.`);
      continue;
    }
    if (!LOCAL_HOSTS.has(host)) reasons.push(`${name} points at ${host}, not this machine.`);
  }
  return reasons;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path =
    process.argv[2] ?? fileURLToPath(new URL('../apps/api/.dev.vars.staging', import.meta.url));
  const reasons = existsSync(path)
    ? notLocal(readFileSync(path, 'utf8'))
    : [`${path} does not exist.`];
  if (reasons.length) {
    console.error(
      `Not starting the Worker: ${reasons.join(' ')} Write local values into apps/api/.dev.vars.staging first (README, "Quick start").`,
    );
    process.exit(1);
  }
}
