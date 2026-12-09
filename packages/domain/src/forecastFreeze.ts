/**
 * The forecast harness's proof of the freeze (F-534-1; F-534-D1-02, the owner's choice of
 * 2026-12-09): the owner keeps each case's outcomes and, before releasing them, records the digest
 * of a **commitment** to the frozen forecasts; scoring refuses a ledger that does not lead back to
 * that receipt. Pure: the runner (F-534-2) hashes the commitment's text with SHA-256 and reads the
 * receipt file.
 *
 * The commitment binds the case, the seal's digest, the phase (`primary`, or `conditional` with
 * its own receipt before production is released) and the complete planned set of forecasts, each
 * with its bundle's digest. A replacement ledger whose digests match regenerated bundles still
 * gives another commitment, so another digest, and is refused at the receipt. So is a missing,
 * extra or twice-frozen forecast, an altered bundle, and a receipt for another phase.
 */

export const FREEZE_COMMITMENT_VERSION = 'F-534 freeze commitment v1';

export type ForecastPhase = 'primary' | 'conditional';

/** One line of the append-only ledger. */
export interface FreezeLedgerEntry {
  caseId: string;
  sealDigest: string;
  phase: ForecastPhase;
  method: string;
  bundleDigest: string;
}

/** What was planned to be frozen for a phase, fixed before any forecast was made. */
export interface FreezePlan {
  caseId: string;
  sealDigest: string;
  phase: ForecastPhase;
  methods: readonly string[];
}

export type FreezeRefusal =
  | 'not_a_digest'
  | 'another_seal'
  | 'planned_forecast_missing'
  | 'unplanned_forecast'
  | 'frozen_twice'
  | 'bundle_altered';

const DIGEST = /^[0-9a-f]{64}$/;

/**
 * The commitment's canonical text for a phase, from the ledger and the bundles' digests as
 * recomputed now, or the refusals (sorted, each once). Entries of other cases or phases are not
 * read; an entry of this case and phase under another seal is refused.
 */
export function freezeCommitment(
  plan: FreezePlan,
  ledger: readonly FreezeLedgerEntry[],
  recomputed: Readonly<Record<string, string>>,
): { text: string } | { refused: FreezeRefusal[] } {
  const refused = new Set<FreezeRefusal>();
  if (!DIGEST.test(plan.sealDigest)) refused.add('not_a_digest');
  const mine = ledger.filter((e) => e.caseId === plan.caseId && e.phase === plan.phase);
  const byMethod = new Map<string, string>();
  for (const e of mine) {
    if (e.sealDigest !== plan.sealDigest) refused.add('another_seal');
    if (!DIGEST.test(e.bundleDigest)) refused.add('not_a_digest');
    if (byMethod.has(e.method)) refused.add('frozen_twice');
    byMethod.set(e.method, e.bundleDigest);
    if (!plan.methods.includes(e.method)) refused.add('unplanned_forecast');
  }
  for (const m of new Set(plan.methods)) {
    const frozen = byMethod.get(m);
    if (frozen === undefined) refused.add('planned_forecast_missing');
    else if (recomputed[m] !== frozen) refused.add('bundle_altered');
  }
  if (refused.size > 0) return { refused: [...refused].sort() };
  const bundles = [...byMethod.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    text: JSON.stringify([
      FREEZE_COMMITMENT_VERSION,
      plan.caseId,
      plan.sealDigest,
      plan.phase,
      bundles,
    ]),
  };
}

/**
 * The owner's receipt holds one line, the commitment's digest; anything else, or another digest,
 * does not match. A missing receipt is `null` and never matches.
 */
export function receiptMatches(commitmentDigest: string, receipt: string | null): boolean {
  if (receipt === null || !DIGEST.test(commitmentDigest)) return false;
  return receipt.replace(/\r?\n$/, '') === commitmentDigest;
}
