import { describe, expect, it } from 'vitest';

import type { Condition } from '../api/conditions';
import type { Surroundings } from '../home/useNearby';
import { madeUpHeld, madeUpLayers, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { wellsNear } from './around';
import {
  heldSaid,
  isUnknown,
  priceFigure,
  siteSaid,
  surfaceSaid,
  wellsSaid,
  worthFigure,
  zonesSaid,
  type Said,
} from './glance';
import { columnOf, holdingsOf, rightsOver } from './ground';
import type { SoldNear } from './sources';

const PNG = 'PETROLEUM AND NATURAL GAS';
const parcel = (extra = {}) => madeUpParcel(5, JAN_13, null, '256.0000', extra);
const text = ({ answer, detail }: Said) =>
  [answer, detail].map((l) => l.map((p) => (typeof p === 'string' ? p : `[${p.text}]`)).join(''));
const unknown = (said: Said) => isUnknown(text(said)[0] ?? '');

describe('the most to pay', () => {
  const worth = (most: string, mostPerHectare: string) =>
    ({ most, mostPerHectare }) as NonNullable<
      Parameters<typeof worthFigure>[0]['worked']['middle']
    >;
  const worked = {
    low: worth('0', '0'),
    middle: worth('12.1', '47331'),
    high: worth('13.6', '53020'),
  };
  const known = { worked, waits: false, own: false, partly: false };

  it('leads with the middle case, then its range and each hectare', () => {
    expect(worthFigure(known)).toEqual({
      answer: 'C$12.1 million',
      detail: ['Low nothing, high C$13.6 million', 'C$47,330/ha'],
    });
  });

  it('says whose figures it stands on, and when not every well was read', () => {
    expect(worthFigure({ ...known, own: true, partly: true }).detail[1]).toBe(
      'C$47,330/ha, with your figures, not every nearby well loaded',
    );
    const nothing = { ...worked, low: null, middle: worth('0', '0') };
    expect(worthFigure({ ...known, worked: nothing, own: true })).toEqual({
      answer: 'Nothing',
      detail: ['The middle case', 'With your figures'],
    });
  });

  it('is never a zero while it is not known', () => {
    const none = { low: null, middle: null, high: null };
    expect(worthFigure({ ...known, worked: none }).answer).toMatch(/^– /);
    expect(worthFigure({ ...known, worked: none, waits: true }).answer).toBe('…');
  });
});

describe('the past price', () => {
  const near = (cut = false) => ({ phase: 'ready', cut }) as Surroundings;
  const sold = (...prices: (string | null)[]) =>
    prices.map((dollarsPerHectare) => ({ sold: { dollarsPerHectare } })) as unknown as SoldNear;

  it('is the middle one, and what it comes to for this parcel', () => {
    expect(priceFigure(parcel(), near(), sold('300', '351.25', '400', null))).toEqual({
      answer: 'C$351.25/ha',
      detail: ['Middle of 3 sales in 5 years, 1 more with no price', 'C$89,920 for this parcel'],
    });
  });

  it('one sale is no middle, and a size not given is not a total', () => {
    expect(priceFigure(parcel({ hectares: null }), near(true), sold('300'))).toEqual({
      answer: 'C$300.00/ha',
      detail: ['1 sale in 5 years, of a list cut short'],
    });
  });

  it('says when nothing was sold, had a price, or was loaded', () => {
    expect(priceFigure(parcel(), near(), sold()).answer).toBe('No parcel sold');
    expect(priceFigure(parcel(), near(), sold(null))).toEqual({
      answer: '– no price given',
      detail: ['1 sale within 10 km in 5 years'],
    });
    for (const phase of ['loading', 'failed'] as const)
      expect(isUnknown(priceFigure(parcel(), { phase }, sold()).answer)).toBe(true);
  });
});

describe('the surface', () => {
  const [A, B] = ['51806001', '51806002'];
  const on = parcel({ land: `${A} ${B}`, restrictions: 'MCK1 MCK2 MCK3' });
  const condition = (code: string, access: string | null, extra = {}): Condition => ({
    ...{ code, says: `ALL LAND(S) IS/ARE WITHIN A MADE-UP AREA ${code}.`, access },
    ...{ all: false, land: [A], part: [] },
    ...extra,
  });
  const CLOSED = 'SURFACE ACCESS IS NOT PERMITTED';
  const LIMITED = 'SURFACE ACCESS IS SUBJECT TO SPECIFIC RESTRICTIONS';

  it('says what can stop a bid first, each with how much it covers', async () => {
    const { surfaceAccess } = await import('@grain/domain');
    expect([surfaceAccess(CLOSED), surfaceAccess(LIMITED)]).toEqual(['closed', 'limited']);
    const both = surfaceSaid(
      on,
      [condition('MCK1', LIMITED, { all: true }), condition('MCK2', CLOSED)],
      false,
    );
    expect(text(both)).toEqual([
      '[No surface access] on 1 of 2 sections',
      '[Access with limits] on all of it',
    ]);
    // Two that say different things cover the parcel together.
    const limits = [condition('MCK1', LIMITED), condition('MCK3', LIMITED, { land: [B] })];
    expect(text(surfaceSaid(on, limits, false))).toEqual([
      '[Access with limits] on all of it',
      '2 conditions in the sale’s notice',
    ]);
  });

  it('gives the codes while their meaning is not known, and none only when none is listed', () => {
    expect(text(surfaceSaid(on, null, false))).toEqual([
      'MCK1 MCK2 MCK3',
      'The notice’s codes: what they mean is not loaded',
    ]);
    expect(unknown(surfaceSaid(on, null, true))).toBe(true);
    expect(text(surfaceSaid({ ...on, restrictions: null }, null, false))[0]).toBe(
      'No condition listed',
    );
    expect(text(surfaceSaid(on, [condition('MCK1', 'SOMETHING NEW')], false))[0]).toBe(
      'Something new',
    );
  });
});

describe('the zones, and who holds them', () => {
  const deep = parcel({ zone: `${PNG} BELOW THE BASE OF THE CARDIUM FM(D3) TO BASEMENT` });
  const corner = deep.shape[0]?.[0]?.[0] ?? [0, 0];
  const column = columnOf(deep, madeUpLayers(corner));
  if (!column) throw new Error('no column');
  const present = new Set(column.zones.map((z) => z.zone));
  const held = madeUpHeld(corner);
  const said = (p = deep, land = held) =>
    text(heldSaid(true, 'ready', holdingsOf(p, land, present), rightsOver(p, column, land, null)));
  const only = (zone: string) => parcel({ zone });

  it('names the zones offered, and counts those past the fourth', () => {
    const rights = (p: typeof deep) => rightsOver(p, column, held, null);
    const [answer, detail] = text(zonesSaid(true, 'ready', rights(deep)));
    expect(answer).toBe('6 of 10 zones offered');
    expect(detail).toMatch(/^Bow Island \/ Viking, .+ and 2 more$/);
    const odd = rights(only(`${PNG} BELOW THE BASE OF THE SAMPLE FM TO BASEMENT`));
    expect(unknown(zonesSaid(true, 'ready', odd))).toBe(true);
    for (const phase of ['loading', 'failed', 'ready'] as const)
      expect(unknown(zonesSaid(true, phase, null))).toBe(true);
  });

  it('says who holds a zone offered, and nobody only when every zone offered is settled', () => {
    // The Leduc, offered here, is held on half of the parcel.
    expect(said()).toEqual(['Northfield Demo listed in the zones offered', '2 agreements over it']);
    const duvernay = only(`${PNG} IN THE DUVERNAY FM(D9)`);
    expect(said(duvernay)).toEqual([
      'Nobody listed in the zones offered',
      '2 companies hold other depths',
    ]);
    const odd = held.agreements.map((a, i) => (i === 1 ? { ...a, zone: 'WORDS NOT KNOWN' } : a));
    expect(said(duvernay, { ...held, agreements: odd })).toEqual([
      '2 agreements over it',
      'Held by 2 companies',
    ]);
  });

  it('without the ground’s model says only what lies over it, and never nobody unread', () => {
    const holdings = holdingsOf(deep, held, new Set());
    expect(text(heldSaid(true, 'ready', holdings, null))[0]).toBe('2 agreements over it');
    expect(text(heldSaid(true, 'ready', [], null))[0]).toBe('Nobody listed');
    expect(unknown(heldSaid(true, 'ready', null, null))).toBe(true);
    for (const phase of ['loading', 'failed'] as const)
      expect(unknown(heldSaid(true, phase, null, null))).toBe(true);
  });
});

describe('what is around', () => {
  const answer = madeUpWells({ wells: [madeUpWell(1), madeUpWell(2, { fluid: 'Gas' })] });
  const at = madeUpWell(1).surface;
  const state = {
    phase: 'ready' as const,
    ...{ answer, wells: wellsNear(at, answer), production: new Map(), failed: 0 },
  };

  it('counts the wells by what they make, and says what of them is missing', () => {
    expect(text(wellsSaid(true, state))).toEqual(['2 producing within 10 km', '[1 oil][1 gas]']);
    const cut = { ...state, answer: { ...answer, truncated: true }, failed: 2 };
    expect(text(wellsSaid(true, cut))[1]).toMatch(
      /Not every well could be listed; the production of 2 wells could not be loaded$/,
    );
    expect(unknown(wellsSaid(true, { phase: 'failed' }))).toBe(true);
    const none = { ...state, wells: [], answer: { ...answer, dates: new Map() } };
    expect(unknown(wellsSaid(true, none))).toBe(true);
    expect(text(wellsSaid(true, { ...state, wells: [] }))[0]).toBe(
      'No producing well loaded within 10 km',
    );
  });

  it('gives the nearest site by name and company, and says when the list stops short', () => {
    const site = {
      ...{ id: 'S1', name: 'MOCK BATTERY 1', operator: null, gathers: 'oil', at },
    } as const;
    const sites = (near: readonly unknown[], whole = true) =>
      ({ phase: 'ready', found: { near, all: near, whole } }) as Parameters<typeof siteSaid>[1];
    expect(text(siteSaid(true, sites([{ site, km: 5.31 }])))).toEqual([
      '5.3 km to an oil battery',
      'Mock Battery 1',
    ]);
    expect(text(siteSaid(true, sites([{ site, km: 5.31 }], false)))[1]).toBe(
      'Mock Battery 1, the nearest in the part loaded',
    );
    expect(unknown(siteSaid(true, sites([], false)))).toBe(true);
    expect(text(siteSaid(true, sites([])))[0]).toBe('No producing site within 10 km');
  });

  it('a parcel with no shape has nothing around it that is known', () => {
    const all = [
      heldSaid(false, 'ready', [], null),
      zonesSaid(false, 'ready', null),
      wellsSaid(false, state),
      siteSaid(false, { phase: 'loading' }),
    ];
    expect(all.every(unknown)).toBe(true);
  });
});
