import { describe, expect, it } from 'vitest';

import {
  freezeCommitment,
  receiptMatches,
  type FreezeLedgerEntry,
  type FreezePlan,
} from './forecastFreeze';

// Made-up digests only (F-534-1).
/**
 * A stand-in for SHA-256 in these tests (the runner hashes with SHA-256): 64 hex digits from eight
 * seeded FNV-1a passes, so different texts give different digests.
 */
const h = (s: string) => {
  let out = '';
  for (let seed = 0; seed < 8; seed++) {
    let x = (0x811c9dc5 ^ seed) >>> 0;
    for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193) >>> 0;
    out += x.toString(16).padStart(8, '0');
  }
  return out;
};
const SEAL = h('made-up seal');
const plan: FreezePlan = {
  caseId: 'made-up case',
  sealDigest: SEAL,
  phase: 'primary',
  methods: ['M1', 'M2'],
};
const entry = (
  method: string,
  bundle: string,
  over: Partial<FreezeLedgerEntry> = {},
): FreezeLedgerEntry => ({
  caseId: 'made-up case',
  sealDigest: SEAL,
  phase: 'primary',
  method,
  bundleDigest: h(bundle),
  ...over,
});
/** The item at i of a fixture list, which the test built and knows is there. */
const at = <T>(xs: readonly T[], i: number): T => {
  const v = xs[i];
  if (v === undefined) throw new Error('fixture');
  return v;
};
const ledger = [entry('M1', 'bundle one'), entry('M2', 'bundle two')];
const bundles = { M1: h('bundle one'), M2: h('bundle two') };

/** What the runner does at scoring: the commitment's digest against the owner's receipt. */
const score = (
  l: FreezeLedgerEntry[],
  b: Record<string, string>,
  receipt: string | null,
  p = plan,
) => {
  const c = freezeCommitment(p, l, b);
  return 'text' in c ? receiptMatches(h(c.text), receipt) : c.refused;
};
const commitment = freezeCommitment(plan, ledger, bundles);
const RECEIPT = 'text' in commitment ? `${h(commitment.text)}\n` : '';

describe('freezeCommitment and the owner’s receipt', () => {
  it('matches the receipt the owner recorded before the outcomes were released', () => {
    expect(RECEIPT).toMatch(/^[0-9a-f]{64}\n$/);
    expect(score(ledger, bundles, RECEIPT)).toBe(true);
    // The order of the ledger's lines changes nothing.
    expect(score([...ledger].reverse(), bundles, RECEIPT)).toBe(true);
  });

  it('refuses a regenerated bundle with its rewritten ledger, though their digests match', () => {
    const rewritten = [
      entry('M1', 'bundle one'),
      entry('M2', 'bundle two, made after the outcomes'),
    ];
    const regenerated = { M1: h('bundle one'), M2: h('bundle two, made after the outcomes') };
    expect(score(rewritten, regenerated, RECEIPT)).toBe(false);
  });

  it('refuses an altered bundle, a missing, extra or twice-frozen forecast, and another seal', () => {
    expect(score(ledger, { ...bundles, M2: h('edited') }, RECEIPT)).toEqual(['bundle_altered']);
    expect(score([entry('M1', 'bundle one')], bundles, RECEIPT)).toEqual([
      'planned_forecast_missing',
    ]);
    expect(score([...ledger, entry('M3', 'x')], { ...bundles, M3: h('x') }, RECEIPT)).toEqual([
      'unplanned_forecast',
    ]);
    expect(score([...ledger, entry('M2', 'bundle two')], bundles, RECEIPT)).toEqual([
      'frozen_twice',
    ]);
    expect(
      score(
        [entry('M1', 'bundle one', { sealDigest: h('another seal') }), at(ledger, 1)],
        bundles,
        RECEIPT,
      ),
    ).toEqual(['another_seal']);
    expect(
      score([entry('M1', 'x', { bundleDigest: 'not hex' }), at(ledger, 1)], bundles, RECEIPT),
    ).toContain('not_a_digest');
  });

  it('needs a receipt of its own for the conditional phase', () => {
    const conditional = { ...plan, phase: 'conditional' as const };
    const cl = ledger.map((e) => ({ ...e, phase: 'conditional' as const }));
    expect(score(cl, bundles, RECEIPT, conditional)).toBe(false);
    const c = freezeCommitment(conditional, cl, bundles);
    expect('text' in c && score(cl, bundles, h(c.text), conditional)).toBe(true);
    // A primary ledger is not read for the conditional phase.
    expect(score(ledger, bundles, RECEIPT, conditional)).toEqual(['planned_forecast_missing']);
  });

  it('never matches a missing receipt or one with anything but the digest', () => {
    expect(score(ledger, bundles, null)).toBe(false);
    expect(score(ledger, bundles, `${RECEIPT}extra`)).toBe(false);
    expect(receiptMatches('short', 'short')).toBe(false);
  });
});
