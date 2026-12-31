import { describe, expect, it } from 'vitest';

import type { Condition } from '../api/conditions';
import { middleOf } from '../home/nearby';
import type { Surroundings } from '../home/useNearby';
import { madeUpHeld, madeUpLayers, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel, madeUpPast } from '../test/landSales';
import { boxAround, soldNear, wellsNear } from './around';
import {
  bidsFigure,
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
import { priceSource, type SoldNear } from './sources';

const PNG = 'PETROLEUM AND NATURAL GAS';
const parcel = (extra = {}) => madeUpParcel(5, JAN_13, null, '256.0000', extra);
const text = ({ answer, detail }: Said) => [answer, detail];
const unknown = (said: Said) => isUnknown(said.answer);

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

  it('leads with the middle case, then says it is an estimate and its range', () => {
    expect(worthFigure(known)).toEqual({
      answer: 'C$12.1 million',
      detail: ['Calculator estimate. Low nothing, high C$13.6 million'],
    });
  });

  it('says whose figures it stands on, and when not every well was read', () => {
    expect(worthFigure({ ...known, own: true, partly: true }).detail[1]).toBe(
      'With your figures, not every nearby well loaded',
    );
    const nothing = { ...worked, low: null, middle: worth('0', '0') };
    expect(worthFigure({ ...known, worked: nothing, own: true })).toEqual({
      answer: 'Nothing',
      detail: ['Calculator estimate. The nearby wells give no low or high', 'With your figures'],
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
      answer: 'C$89,920',
      detail: ['C$351.25/ha, the middle of 3 sales in 5 years, 1 more with no price'],
    });
  });

  it('rounds the total once, from the exact product, a half going up', () => {
    const total = (hectares: string, ...prices: string[]) =>
      priceFigure(parcel({ hectares }), near(), sold(...prices)).answer;
    // In binary fractions these come to 12,844.999… and to 5.
    expect(total('100.0000', '128.45')).toBe('C$12,850');
    expect(total('100.0000', '128.44')).toBe('C$12,840');
    // The middle of two, half a cent kept: 1,000 times 1.005.
    expect(total('1000.0000', '1.00', '1.01')).toBe('C$1,010');
    expect(total('1000', '1.00', '1.00')).toBe('C$1,000');
  });

  it('a size given is never said not to be, however little the total', () => {
    const small = priceFigure(parcel({ hectares: '0.0100' }), near(), sold('300'));
    expect(small).toEqual({
      answer: 'Under C$10',
      detail: ['C$300.00/ha, from 1 sale in 5 years'],
    });
  });

  it('one sale is no middle, and a size not given is not a total', () => {
    expect(priceFigure(parcel({ hectares: null }), near(true), sold('300'))).toEqual({
      answer: 'C$300.00/ha',
      detail: ['From 1 sale in 5 years, of a list cut short', 'This parcel’s size is not given'],
    });
  });

  it('worked out from one sale, calls it its price and never a middle', () => {
    const source = priceSource(soldNear(madeUpParcel(2, JAN_13, null, null), madeUpPast()));
    const said = JSON.stringify(source);
    expect(said).toContain('"Its price"');
    expect(said).toContain('C$900.00/ha');
    expect(said).not.toContain('Half sold for more');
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

describe('the day bids close', () => {
  const TODAY = '2027-01-04';
  const of = (saleDate: string, extra = {}) =>
    bidsFigure(madeUpParcel(5, saleDate, null, '256.0000', extra), TODAY);

  it('counts the days to it, the day itself included', () => {
    expect(of('2027-01-13')).toMatchObject({ name: 'Bids close', detail: ['In 9 days'] });
    expect(of('2027-01-13').answer).toMatch(/^Jan\s13, 2027$/);
    expect(of('2027-01-05').detail).toEqual(['In 1 day']);
    expect(of(TODAY)).toMatchObject({ name: 'Bids close', detail: ['Today'] });
  });

  it('once over says the price and the buyer, or what of them is not given', () => {
    const sold = { status: 'ACCEPTED', dollarsPerHectare: '300.25', bonus: '76864.00' };
    expect(of('2026-12-30', { ...sold, buyers: 'SAMPLE LAND LTD.' })).toMatchObject({
      name: 'Bids closed',
      detail: ['Sold for C$76,864.00, C$300.25/ha', 'Buyer: Sample Land'],
    });
    const bare = { ...sold, dollarsPerHectare: null, bonus: null, buyers: null };
    expect(of('2026-12-30', bare).detail).toEqual([
      'Sold, total not given, price per hectare not given',
      'Buyer not given',
    ]);
  });

  it('says how it ended when nothing sold, and never "closed" before the day', () => {
    expect(of('2026-12-30')).toMatchObject({ name: 'Bids closed', detail: ['No result yet'] });
    expect(of('2026-12-30', { status: 'NO OFFERS' }).detail).toEqual(['No Offers']);
    expect(of('2027-01-13', { status: 'WITHDRAWN' })).toMatchObject({
      name: 'Sale day',
      detail: ['Withdrawn'],
    });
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
      'No surface access on 1 of 2 sections',
      'Access with limits on all of it',
    ]);
    expect(both.mark).toBe('bad');
    // Two that say different things cover the parcel together.
    const limits = [condition('MCK1', LIMITED), condition('MCK3', LIMITED, { land: [B] })];
    expect(text(surfaceSaid(on, limits, false))).toEqual([
      'Access with limits on all of it',
      '2 conditions in the sale’s notice',
    ]);
    expect(surfaceSaid(on, limits, false).mark).toBe('flat');
  });

  describe('within one section', () => {
    const one = parcel({ land: A, restrictions: 'MCK1 MCK2' });
    const closed = (land: string[], extra = {}) => condition('MCK1', CLOSED, { land, ...extra });
    const limited = condition('MCK2', LIMITED, { all: true });
    const said = (...of: Condition[]) => text(surfaceSaid(one, of, false));

    it('counts whole quarters, and says of the rest only what the notice says of all of it', () => {
      expect(said(closed([`${A}NW`]), limited)).toEqual([
        'No surface access on 1 of 4 quarters',
        'The other three can be used, with limits',
      ]);
      // The west half, and the three quarters by name.
      expect(said(closed([`${A}W`]), limited)[0]).toBe('No surface access on 2 of 4 quarters');
      expect(said(closed([`${A}NW`, `${A}SW`, `${A}NE`]), limited)[1]).toBe(
        'The other one can be used, with limits',
      );
      expect(said(closed([`${A}NW`]))).toEqual([
        'No surface access on 1 of 4 quarters',
        '1 condition in the sale’s notice',
      ]);
      const some = condition('MCK2', LIMITED, { land: [`${A}NE`] });
      expect(said(closed([`${A}NW`]), some)[1]).toBe('Access with limits on part of it');
      expect(said(closed([A]), limited)[0]).toBe('No surface access on all of it');
    });

    it('never says the rest can be used while a condition is undecided or not known', () => {
      const undecided = condition('MCK3', 'SURFACE ACCESS HAS YET TO BE DETERMINED', { all: true });
      for (const odd of [undecided, condition('MCK3', 'SOMETHING NEW'), condition('MCK3', null)])
        expect(said(closed([`${A}NW`]), limited, odd)[1]).not.toMatch(/can be used/);
      expect(said(closed([`${A}NW`]), limited, condition('MCK3', 'SOMETHING NEW'))[1]).toBe(
        'Access with limits on all of it, 1 condition whose effect on the surface is not known',
      );
    });

    it('a part of a quarter, or land that cannot be read, is only "part of it"', () => {
      const PART = 'No surface access on part of it';
      expect(said(closed([`${A}01`]), limited)[0]).toBe(PART);
      expect(said(closed([], { part: [`${A}NW`] }), limited)[0]).toBe(PART);
      expect(said(closed([`${A}??`]), limited)[0]).toBe(PART);
    });
  });

  it('gives the codes while their meaning is not known, and none only when none is listed', () => {
    expect(text(surfaceSaid(on, null, false))).toEqual([
      'MCK1 MCK2 MCK3',
      'The notice’s codes: what they mean is not loaded',
    ]);
    expect(unknown(surfaceSaid(on, null, true))).toBe(true);
    expect(text(surfaceSaid({ ...on, restrictions: null }, null, false))[0]).toBe(
      'No surface condition is listed',
    );
    expect(surfaceSaid({ ...on, restrictions: null }, null, false).mark).toBe('good');
    expect(surfaceSaid(on, null, false).mark).toBe('flat');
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
    // Its wells are not loaded: no zone is put before the others.
    const [answer, detail] = text(zonesSaid(true, 'ready', rights(deep)));
    expect(answer).toBe('6 of 10 zones offered');
    expect(detail).toMatch(/^Bow Island \/ Viking, .+ and 2 more$/);
    expect(text(zonesSaid(true, 'ready', rights(only(`${PNG} IN THE DUVERNAY FM(D9)`))))).toEqual([
      '1 of 10 zones, the Duvernay',
      '',
    ]);
    const odd = rights(only(`${PNG} BELOW THE BASE OF THE SAMPLE FM TO BASEMENT`));
    expect(unknown(zonesSaid(true, 'ready', odd))).toBe(true);
    for (const phase of ['loading', 'failed', 'ready'] as const)
      expect(unknown(zonesSaid(true, phase, null))).toBe(true);
  });

  it('names the zone most wells produce from only when every one of them could be counted', () => {
    const pools = ['DUVERNAY A', 'DUVERNAY B', 'VIKING B'];
    const area = boxAround(middleOf(deep) ?? [0, 0]);
    const lead = (all: readonly (string | null)[], extra = {}) => {
      const answer = madeUpWells({
        ...{ rectangle: true, area },
        wells: all.map((poolName, i) => madeUpWell(i + 1, { poolName })),
        ...extra,
      });
      const around = { answer, wells: wellsNear(madeUpWell(1).surface, answer) };
      return text(zonesSaid(true, 'ready', rightsOver(deep, column, held, around)));
    };
    const [answer, detail] = lead(pools);
    expect(answer).toBe('6 of 10 zones, the Duvernay among them');
    expect(detail).toMatch(/^Bow Island \/ Viking, .+ and 1 more too$/);
    const NONE = '6 of 10 zones offered';
    // The list was cut short, a well's zone is not settled, only some plays are loaded, or a draw.
    expect(lead(pools, { truncated: true })[0]).toBe(NONE);
    expect(lead([...pools, 'NOT A ZONE KNOWN'])[0]).toBe(NONE);
    expect(lead(pools, { rectangle: false })[0]).toBe(NONE);
    expect(lead(['DUVERNAY A', 'VIKING B'])[0]).toBe(NONE);
    // The rectangle loaded lies elsewhere, reaches only some of the land around, or is not known.
    const { west, east } = area;
    for (const other of [
      { ...area, west: west + 9, east: east + 9 },
      { ...area, east: east - 0.01 },
      null,
    ])
      expect(lead(pools, { area: other })[0]).toBe(NONE);
  });

  it('says who holds a zone offered, and nobody only when every zone offered is settled', () => {
    // The Leduc, offered here, is held on half of the parcel.
    expect(said()).toEqual([
      'Northfield Demo is listed in the zones offered',
      '2 agreements over this land',
    ]);
    const duvernay = only(`${PNG} IN THE DUVERNAY FM(D9)`);
    expect(said(duvernay)).toEqual([
      'Nobody is listed as holding the zones offered',
      '2 companies hold other depths on this land',
    ]);
    const odd = held.agreements.map((a, i) => (i === 1 ? { ...a, zone: 'WORDS NOT KNOWN' } : a));
    expect(said(duvernay, { ...held, agreements: odd })).toEqual([
      '2 agreements over this land',
      'Held by 2 companies. Whether they reach the zones offered is not settled',
    ]);
  });

  it('never counts a holder not given as a company, nor two names shown alike as one', () => {
    const duvernay = only(`${PNG} IN THE DUVERNAY FM(D9)`);
    const named = (...holders: (string | null)[]) => ({
      ...held,
      agreements: held.agreements.slice(0, 2).map((a, i) => ({ ...a, holder: holders[i] ?? null })),
    });
    expect(said(duvernay, named(null, null))[1]).toBe(
      'Other depths on this land are held. 2 agreements have no holder given',
    );
    expect(said(duvernay, named('SAMPLE ENERGY LTD.', null))[1]).toBe(
      'Other depths on this land are held. Held by Sample Energy. 1 agreement has no holder given',
    );
    expect(said(duvernay, named('SAMPLE ENERGY LTD.', 'SAMPLE ENERGY INC.'))[1]).toBe(
      '2 companies hold other depths on this land',
    );
    // The same where they reach a zone offered: the Cardium's agreements, both of them.
    const cardium = only(`${PNG} IN THE CARDIUM FM(D3)`);
    const [first] = held.agreements;
    const inIt = (...holders: (string | null)[]) => {
      const land = named(...holders);
      const agreements = land.agreements.map((a) => ({ ...a, zone: first?.zone ?? null }));
      return said(cardium, { ...land, agreements });
    };
    const over = '2 agreements over this land';
    expect(inIt('SAMPLE ENERGY LTD.', 'SAMPLE ENERGY INC.')).toEqual([
      '2 companies are listed in the zones offered',
      over,
    ]);
    expect(inIt('SAMPLE ENERGY LTD.', null)).toEqual([
      'Sample Energy is listed in the zones offered',
      `${over}. 1 agreement has no holder given`,
    ]);
    expect(inIt(null, null)).toEqual([
      '2 agreements reach into the zones offered',
      'No holder given',
    ]);
    // Part of one zone of several is never "the zones offered are held".
    expect(said(deep, named('SAMPLE ENERGY LTD.', null))).toEqual([
      '1 agreement reaches into the zones offered',
      'No holder given',
    ]);
  });

  it('without the ground’s model says only what lies over it, and never nobody unread', () => {
    const holdings = holdingsOf(deep, held, new Set());
    expect(text(heldSaid(true, 'ready', holdings, null))[0]).toBe('2 agreements over this land');
    expect(text(heldSaid(true, 'ready', [], null))[0]).toBe(
      'Nobody is listed as holding this land',
    );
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
    expect(text(wellsSaid(true, state))).toEqual([
      '2 producing wells within 10 km',
      '1 oil and 1 gas',
    ]);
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
