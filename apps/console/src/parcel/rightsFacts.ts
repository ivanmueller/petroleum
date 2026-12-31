// What stands across a parcel's Rights and geology (F-558-6): the zones the notice offers, who holds
// them now and what produces from them. What is not settled opens with a dash and says why: never a
// zero, never "nobody".

import { rightsLines } from '@grain/domain';

import { count } from '../home/model';
import { ordinary } from '../home/names';
import { NEAR_KM } from '../home/nearby';
import { commonName, FAILED, NO_SHAPE, offeredRows, WAITING, who, type Figure } from './glance';
import { companiesOf, type Holding, type Rights } from './ground';
import { byZone, wellsIn } from './overviewBoxes';
import type { WellsState } from './useAround';

type Phase = 'loading' | 'failed' | 'ready';
const said = (answer: string, ...detail: string[]): Figure => ({ answer, detail });
const waits = (phase: 'loading' | 'failed') => said(phase === 'loading' ? WAITING : FAILED);

/** Why the zones offered are not known, for each of the three figures; null when they are. */
function unknown(placed: boolean, layers: Phase, rights: Rights | null): Figure | null {
  if (!placed) return said(NO_SHAPE);
  if (rights === null)
    return layers === 'ready'
      ? said('– not known', 'The survey’s model of the ground is not loaded for this land')
      : waits(layers);
  if (rights.unread.length > 0)
    return said('– not settled', 'The notice’s words could not be set against the zones here');
  return null;
}

export function zonesFact(placed: boolean, layers: Phase, rights: Rights | null): Figure {
  const not = unknown(placed, layers, rights);
  if (not || rights === null) return not ?? said(WAITING);
  const offered = offeredRows(rights);
  const parts = offered.filter((r) => r.offered === 'part');
  const [part] = parts;
  const of = `${String(offered.length)} of ${String(rights.rows.length)}`;
  if (offered.length === 0) return said(of, 'No zone here is offered');
  if (!part) return said(of, offered.length === 1 ? 'All of it' : 'Each of them whole');
  return said(
    of,
    parts.length === 1
      ? `The ${commonName(part)} only in part`
      : `${parts.length === offered.length ? 'Each' : String(parts.length)} of them only in part`,
  );
}

export function heldFact(
  placed: boolean,
  phases: { layers: Phase; held: Phase },
  holdings: readonly Holding[] | null,
  rights: Rights | null,
): Figure {
  if (!placed) return said(NO_SHAPE);
  if (phases.held !== 'ready') return waits(phases.held);
  if (holdings === null) return said('– not known', 'The land held is not loaded whole here');
  // Nothing in force over the land at all: so in none of its zones, whichever are offered.
  if (holdings.length === 0) return said('Nobody listed', 'At any depth on this land');
  const over = `${count(holdings.length, 'agreement')} over this land`;
  const not = unknown(placed, phases.layers, rights);
  if (not || rights === null)
    return phases.layers === 'loading' ? said(WAITING) : said('– not settled', over);
  const offered = offeredRows(rights);
  if (offered.length === 0) return said('– no zone offered', over);
  const reaches = (h: Holding, zone: number) => (h.reach?.get(zone) ?? 'none') !== 'none';
  const inside = holdings.filter((h) => offered.some((r) => reaches(h, r.zone)));
  const unread = holdings.filter((h) => h.reach === null).length;
  const left =
    unread === 0 ? [] : [`${count(unread, 'agreement')} here whose zones could not be read`];
  if (inside.length === 0)
    return unread > 0
      ? said('– not settled', ...left)
      : said(
          'Nobody listed',
          offered.length === 1 ? 'In it' : `In any of the ${String(offered.length)}`,
        );
  const { names, notGiven } = companiesOf(inside);
  const zones = offered.filter((r) => inside.some((h) => reaches(h, r.zone))).length;
  return said(
    names.length === 0 ? 'Holder not given' : who(names),
    offered.length === 1 ? 'In it' : `In ${String(zones)} of the ${String(offered.length)}`,
    ...(names.length > 0 && notGiven > 0
      ? [`${count(notGiven, 'agreement')} more with no holder given`]
      : []),
    ...left,
  );
}

export function wellsFact(
  placed: boolean,
  layers: Phase,
  state: WellsState,
  rights: Rights | null,
): Figure {
  const not = unknown(placed, layers, rights);
  if (not || rights === null) return not ?? said(WAITING);
  if (state.phase !== 'ready') return waits(state.phase);
  const near = `Within ${String(NEAR_KM)} km`;
  const offered = offeredRows(rights);
  if (offered.length === 0) return said('– no zone offered');
  const total = wellsIn(offered);
  const all = offered.every((r) => r.counted);
  if (total === 0)
    return all
      ? said('None producing', near)
      : said('– not known', 'Not every well nearby is loaded with a zone we can settle');
  return said(
    `${all ? '' : 'At least '}${total.toLocaleString('en-CA')} producing`,
    `${near}. ${byZone(offered)}`,
  );
}

/** The notice's clauses in ordinary letters, one each: "Petroleum and natural gas in the Demo Fm". */
export const clausesOf = (words: readonly string[]): string[] =>
  // A tract is loaded with its lines joined by "; " (rightsDepths.ts).
  words.flatMap((text) => rightsLines(text.replace(/;(?=\s|$)/g, ' '))).map(ordinary);
