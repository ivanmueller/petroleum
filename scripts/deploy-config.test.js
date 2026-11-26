// Tests of the deploy's configuration (scripts/deploy-config.js): node --test 'scripts/*.test.js'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { deployConfig } from './deploy-config.js';

const jsonc = readFileSync(new URL('../apps/api/wrangler.jsonc', import.meta.url), 'utf8');
const ID = 'a'.repeat(32);

describe("the deploy's configuration", () => {
  test('without the variable, only the oil and gas connection', () => {
    const staging = deployConfig(jsonc, '').env.staging;
    assert.equal(staging.name, 'petroleum');
    assert.deepEqual(
      staging.hyperdrive.map((b) => b.binding),
      ['PETROLEUM'],
    );
  });
  test('with it, the accounts connection beside the oil and gas one', () => {
    const staging = deployConfig(jsonc, ID).env.staging;
    assert.deepEqual(
      staging.hyperdrive.map((b) => [b.binding, b.id]),
      [
        ['PETROLEUM', 'b78486b05a3e4a7bab6037599af5c97b'],
        ['HYPERDRIVE', ID],
      ],
    );
  });
  test('refuses a malformed ID, or the oil and gas connection given as the accounts one', () => {
    assert.throws(() => deployConfig(jsonc, 'not-an-id'), /is not a Hyperdrive ID/);
    assert.throws(
      () => deployConfig(jsonc, 'b78486b05a3e4a7bab6037599af5c97b'),
      /is the oil and gas connection/,
    );
  });
});
