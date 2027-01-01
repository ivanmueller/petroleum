import { ST37_FORMATIONS, type St37Formation } from '@grain/domain';

import type {
  PlayMonths,
  ProductionDatabase,
  ProductionLoad,
  ProductionNotRead,
} from './production-db';

/**
 * Monthly production by well on the oil and gas map (F-252 step 3; docs/FEATURES_OIL_GAS.md).
 * Petrinex's public data, used on the owner's decision (docs/DECISIONS.md, 2026-11-20):
 * non-commercial, members only, shown with its source and Crown copyright, never offered as a
 * download.
 */

/**
 * The oil and gas schema version production needs: the current versions of each well's months
 * (F-331, 20261216010000_petro_production_versions.sql), and the months not read (F-338,
 * 20261217010000_petro_production_not_read.sql).
 */
export const PRODUCTION_SCHEMA_VERSION = 28;

export const PRODUCTION_SOURCE_NAME =
  'Petrinex public data, Conventional Volumetric Data, © Government of Alberta';

/** The units of the volumes, as Petrinex's description of its file gives them. */
export const PRODUCTION_UNITS = { oil: 'm3', gas: 'e3m3', water: 'm3', condensate: 'm3' } as const;

const UWI = /^[0-9A-Z]{2}\/[0-9]{2}-[0-9]{2}-[0-9]{3}-[0-9]{2}W[4-6]\/[0-9A-Z]$/;

/** The UWI asked for, or a sentence saying what is wrong. */
export function parseUwi(raw: string | undefined): { uwi: string } | string {
  const uwi = raw?.trim() ?? '';
  return UWI.test(uwi) ? { uwi } : 'uwi must be a well identifier such as 00/11-23-030-27W4/2.';
}

/** The most wells one request may ask for (F-558-8). */
export const WELLS_MAX = 50;
/** Longer than WELLS_MAX encoded identifiers, each under its `uwi=`, and the organization's. */
const WELLS_QUERY_MAX = 2_500;

/** The wells asked for, each once, or a sentence saying what is wrong; `query` is the address's own. */
export function parseUwis(
  query: string,
  raw: readonly string[] | undefined,
): { uwis: string[] } | string {
  const refusal = `uwi must be given 1 to ${String(WELLS_MAX)} times, each a well identifier such as 00/11-23-030-27W4/2, and no well twice.`;
  if (query.length > WELLS_QUERY_MAX || !raw || raw.length === 0 || raw.length > WELLS_MAX)
    return refusal;
  const uwis = raw.flatMap((one) => {
    const asked = parseUwi(one);
    return typeof asked === 'string' ? [] : [asked.uwi];
  });
  return uwis.length === raw.length && new Set(uwis).size === uwis.length ? { uwis } : refusal;
}

/** A play loaded whole, by its key, or a sentence saying what is wrong. */
export function parsePlay(raw: string | undefined): { play: St37Formation } | string {
  const key = raw?.trim() ?? '';
  const play = Object.hasOwn(ST37_FORMATIONS, key) ? ST37_FORMATIONS[key] : undefined;
  return play ? { play } : `formation must be one of ${Object.keys(ST37_FORMATIONS).join(', ')}.`;
}

/** The play asked for ("duvernay"), or a sentence saying what is wrong. */
export function parseFormation(raw: string | undefined): { formation: string } | string {
  const formation = raw?.trim() ?? '';
  return /^[a-z][a-z_]{1,39}$/.test(formation)
    ? { formation }
    : 'formation must be the key of a play, such as duvernay.';
}

export function productionAnswer<M>(
  load: ProductionLoad | null,
  months: M[],
  notRead: readonly string[] = [],
) {
  return {
    source: {
      name: PRODUCTION_SOURCE_NAME,
      loadedAt: load?.loadedAt ?? null,
      // The months whose history is known (F-331): a well's earlier production is not in the
      // free files, or was not looked for.
      firstMonth: load?.firstMonth ?? null,
      lastMonth: load?.lastMonth ?? null,
      // The newest load, so answers of two loads are told apart (F-338-D1-01).
      revision: load?.revision ?? null,
    },
    units: PRODUCTION_UNITS,
    months,
    // Months whose line could not be read (F-338): not known, so never shown, added or zero.
    notRead: [...notRead],
  };
}

/** The well-months not read now, for the map (F-338). */
export function productionNotReadAnswer(found: ProductionNotRead) {
  return {
    source: {
      name: PRODUCTION_SOURCE_NAME,
      loadedAt: found.load?.loadedAt ?? null,
      revision: found.load?.revision ?? null,
    },
    /** How many well-months the newest load could not read; null for a load before F-338. */
    latestLoadNotRead: found.load?.notRead ?? null,
    total: found.total,
    items: found.items,
  };
}

/** Each well's own answer, as /production/well gives it, in the order asked (F-558-8). */
export function wellsProductionAnswer({
  revision,
  wells,
}: Awaited<ReturnType<ProductionDatabase['wellsProduction']>>) {
  return {
    revision,
    wells: wells.map(({ uwi, load, months, notRead }) => ({
      uwi,
      ...productionAnswer(load, months, notRead),
    })),
  };
}

/** A play's middle well by month on production: a calendar day's rate, month one first (F-558-8). */
export function playMonthsAnswer(play: St37Formation, { load, oil, gas }: PlayMonths) {
  return {
    source: {
      name: PRODUCTION_SOURCE_NAME,
      loadedAt: load?.loadedAt ?? null,
      revision: load?.revision ?? null,
    },
    formation: play.key,
    units: { oil: 'm3/d', gas: 'e3m3/d' },
    oil,
    gas,
  };
}
