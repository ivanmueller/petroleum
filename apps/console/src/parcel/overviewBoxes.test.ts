import { describe, expect, it } from 'vitest';

import type { Condition } from '../api/conditions';
import type { Worked } from './figures';
import { madeUpHeld, madeUpLayers, madeUpMonths, madeUpWell, madeUpWells } from '../test/around';
import { JAN_13, madeUpParcel } from '../test/landSales';
import { priceFigure, worthFigure } from './glance';
import { columnOf, rightsOver } from './ground';
import { wellsNear } from './around';
import type { WellsState } from './useAround';
import {
  heldBox,
  noticePage,
  payBox,
  priceBox,
  rightsWords,
  sitesBox,
  surfaceWords,
  wellsBox,
} from './overviewBoxes';
import { heldSource, type SoldNear } from './sources';

const PNG = 'PETROLEUM AND NATURAL GAS';
const parcel = (extra = {}) => madeUpParcel(5, JAN_13, null, '256.0000', extra);

describe('the most to pay, worked out', () => {
  const value = (oneWell: string, wells: string, most: string) =>
    ({ oneWell, wells, most }) as NonNullable<Worked['middle']>;
  const worked = {
    low: value('10.2', '0.948', '9.6'),
    middle: value('12.8', '0.948', '12.13'),
    high: value('14.3', '0.948', '13.6'),
    road: null,
  } as unknown as Worked;

  it('ends at the figure on the page, and says its steps are rounded', () => {
    const box = payBox(worked, 'WHAT IT LEAVES OUT');
    // 12.8 times 0.95 would be 12.2: the page's figure holds.
    expect(box?.steps.map((s) => s.value)).toEqual(['C$12.8 million', '0.95', 'C$12.1 million']);
    expect(box?.steps.at(-1)?.value).toBe(
      worthFigure({ worked, waits: false, own: false, partly: false }).answer,
    );
    expect(box?.rounded).toMatch(/^Rounded here/);
    expect(box?.about).toBe('WHAT IT LEAVES OUT');
    expect(box?.list).toEqual([
      ['Weak', 'C$10.2 million', '0.95', 'C$9.6 million'],
      ['Middle', 'C$12.8 million', '0.95', 'C$12.1 million'],
      ['Strong', 'C$14.3 million', '0.95', 'C$13.6 million'],
    ]);
  });

  it('has the extra costs as a step when some were given, and "Nothing" for a loss', () => {
    const loss = { ...worked, road: '2', middle: value('1', '0.95', '-1.05') };
    const box = payBox(loss, '');
    expect(box?.steps.slice(2)).toEqual([
      { name: 'Less extra costs', value: 'C$2.0 million' },
      { name: 'Most you could pay', value: 'Nothing' },
    ]);
    expect(box?.head).toHaveLength(5);
    expect(box?.list.every((r) => r.length === 5)).toBe(true);
    expect(payBox({ ...worked, road: '0' }, '')?.steps).toHaveLength(3);
  });

  it('leaves out a case the wells do not give, and says so; nothing while not known', () => {
    const box = payBox({ ...worked, low: null, high: null }, '');
    expect([box?.of, box?.list.length, box?.note]).toEqual([
      '1 case',
      1,
      'The nearby wells give no weak or strong case',
    ]);
    expect(payBox({ ...worked, middle: null }, '')).toBeNull();
    // Beside all three cases, and beside the other warning.
    expect(payBox(worked, '', true)?.note).toBe('Not every nearby well loaded');
    expect(payBox({ ...worked, low: null }, '', true)?.note).toBe(
      'Not every nearby well loaded. The nearby wells give no weak or strong case',
    );
  });
});

describe('the price land nearby sold for, worked out', () => {
  const sold = (...prices: (string | null)[]) =>
    prices.map((dollarsPerHectare, i) => ({
      sold: madeUpParcel(50 + i, '2025-05-01', null, i === 0 ? null : '64.0000', {
        dollarsPerHectare,
      }),
      km: 1,
    })) as SoldNear;
  const boxOf = (list: SoldNear, cut = false, own = parcel()) => {
    const near = { phase: 'ready', cut } as Parameters<typeof priceFigure>[1];
    const figure = priceFigure(own, near, list);
    return { box: priceBox(own, list, figure, cut, ''), figure };
  };

  it('ends at the figure on the page, over every priced sale', () => {
    const { box, figure } = boxOf(sold('100', '351.25', '900'));
    expect(box?.steps).toEqual([
      { name: 'Sales within 10 km, last 5 years', value: '3' },
      { name: 'The middle one', value: 'C$351.25/ha' },
      { name: 'For this parcel, 256 ha', value: figure.answer },
    ]);
    expect(figure.answer).toBe('C$89,920');
    expect([box?.of, box?.note, box?.rounded]).toEqual(['3 of 3', null, 'To the nearest C$10']);
    expect(box?.list[0]?.[2]).toBe('– not given');
  });

  it('says how many had a price, and that the list was cut short, in the pop-up too', () => {
    const { box } = boxOf(sold(null, '900', null), true);
    expect(box?.steps.slice(0, 3)).toEqual([
      { name: 'Sales within 10 km, last 5 years', value: '3' },
      { name: 'Of them with a price', value: '1' },
      { name: 'Its price', value: 'C$900.00/ha' },
    ]);
    expect([box?.of, box?.list.length]).toEqual(['1 of 3', 1]);
    expect(box?.note).toMatch(/cut short/);
  });

  it('stops at the price for each hectare without a size; nothing without a price', () => {
    const { box, figure } = boxOf(sold('100'), false, parcel({ hectares: null }));
    expect(box?.steps.at(-1)?.value).toBe(figure.answer);
    expect([figure.answer, box?.rounded]).toEqual(['C$100.00/ha', null]);
    expect(boxOf(sold(null)).box).toBeNull();
  });
});

describe('what the notice says', () => {
  const rightsOf = (own: ReturnType<typeof parcel>) => {
    const [x = 0, y = 0] = own.shape[0]?.[0]?.[0] ?? [];
    const column = columnOf(own, madeUpLayers([x, y]));
    return column && rightsOver(own, column, null, null);
  };
  const closed: Condition = {
    ...{ code: 'AB', says: 'A MADE-UP PARK', access: 'SURFACE ACCESS IS NOT PERMITTED' },
    ...{ all: true, land: [], part: [] },
  };
  const unsaid: Condition = { ...closed, code: 'CD', says: null, access: null };

  it('reads each wording by itself, as loaded, and gives none a number', () => {
    const own = parcel({
      tractRights: [`${PNG} IN THE LEDUC FM(D9)`, 'MADE-UP WORDS'],
      restrictions: 'AB CD',
    });
    const page = noticePage(own, null, [closed, unsaid], rightsOf(own));
    expect(page.day).toBe('2027 JANUARY 13');
    expect(page.entries.map((e) => [e.words, e.took?.name, e.took?.value])).toEqual([
      [`${PNG} IN THE LEDUC FM(D9)`, 'The Leduc offered', 'Every depth in it'],
      ['MADE-UP WORDS', 'Rights offered', 'Not set against the zones here'],
      [
        'AB A MADE-UP PARK SURFACE ACCESS IS NOT PERMITTED',
        'No surface access',
        'All of the parcel’s land',
      ],
      ['CD', '– not given', 'All of the parcel’s land'],
    ]);
    expect(JSON.stringify(page)).not.toMatch(/tract \d/i);
  });

  it('never says one substance alone is part of the depths', () => {
    const own = parcel({ tractRights: ['NATURAL GAS IN THE LEDUC FM(D9)'] });
    expect(noticePage(own, null, null, rightsOf(own)).entries[0]?.took).toEqual({
      name: 'The Leduc offered',
      value: 'Some of the rights in it',
    });
  });

  it('shows three wordings in the pop-up and counts the rest', () => {
    const own = parcel({ tractRights: ['A', 'B', 'C', 'D', 'E'] });
    const words = rightsWords(own, null);
    expect(words?.paper.map((p) => p.marked)).toEqual(['A', 'B', 'C']);
    expect([words?.more, words?.took]).toEqual([2, 'Not set against the zones here']);
    expect(rightsWords(parcel({ zone: null }), null)).toBeNull();
  });

  it('puts the hardest condition first, and shows bare codes while their meaning is not known', () => {
    const own = parcel({ restrictions: 'CD AB' });
    const words = surfaceWords(own, [unsaid, closed]);
    expect([words?.took, words?.entry]).toEqual(['No surface access', 'surface:AB']);
    expect(words?.paper[1]?.marked).toBe('– no words given');
    const bare = surfaceWords(own, null);
    expect(bare?.paper).toEqual([{ plain: null, marked: 'CD AB' }]);
    expect(noticePage(own, null, null, null).entries.map((e) => e.id)).toContain(bare?.entry);
    // None listed: the parcel's words, none of them marked.
    const none = surfaceWords(parcel({ tractRights: ['A'] }), null);
    expect(none?.paper).toEqual([{ plain: 'A', marked: null }]);
    expect(none?.took).toBe('No condition stands with these words');
  });
});

describe('the rows behind a line that comes from a list', () => {
  const at = [0, 0] as [number, number];
  const answer = madeUpWells({
    dates: new Map([
      ['demo', null],
      ['b', '2026-11-04'],
    ]),
  });
  const wells = wellsNear(madeUpWell(0).surface, answer);
  const state = (extra = {}): WellsState => ({
    ...{ phase: 'ready', answer, wells, production: new Map(), failed: 0 },
    ...extra,
  });

  it('says of each well whether its rate was read, and waits for all of them', () => {
    const [one] = wells;
    const production = new Map([[one?.uwi ?? '', madeUpMonths('2026-10', [310])]]);
    const box = wellsBox(state({ production, failed: 4 }));
    expect(box?.list).toHaveLength(wells.length);
    expect(box?.list.map((r) => r.at(-1))).toEqual([
      '10.0 m³/d, Oct 2026',
      ...wells.slice(1).map(() => '– could not be loaded'),
    ]);
    expect(box?.note).toBe('The production of 4 wells could not be loaded');
    expect(box?.under.replaceAll('\u00a0', ' ')).toBe(
      'From the regulator’s list of wells of no given date and Nov 4, 2026',
    );
    expect(wellsBox(state({ production: null }))).toBeNull();
    expect(wellsBox({ phase: 'failed' })).toBeNull();
    // Two holes at one place are not one well.
    const twins = ['00/01-00-000-00W0/0', '02/01-00-000-00W0/0'].flatMap((uwi) =>
      one ? [{ ...one, uwi }] : [],
    );
    expect(wellsBox(state({ wells: twins }))?.list.map((r) => r[0])).toEqual(
      twins.map((w) => w.uwi),
    );
    // A well past the closest asked for is not one that failed.
    const many = Array.from({ length: 25 }, (_, i) => one && { ...one, uwi: `M${String(i)}` });
    expect(
      wellsBox(state({ wells: many }))
        ?.list.at(-1)
        ?.at(-1),
    ).toBe('– not read, further away');
  });

  it('says when the list of sites does not reach all of the land around', () => {
    const found = { whole: false, near: [], all: [] };
    const box = sitesBox({ phase: 'ready', fileDate: null, found });
    expect([box?.note, box?.list]).toEqual([
      'The list loaded does not reach all of the land around',
      [],
    ]);
    expect(sitesBox({ phase: 'ready', fileDate: null, found: null })).toBeNull();
    const site = { id: 'M', name: null, operator: null, gathers: 'oil' as const, at };
    const near = [{ site, km: 0.14 }];
    const one = sitesBox({
      phase: 'ready',
      fileDate: null,
      found: { whole: true, near, all: near },
    });
    expect([one?.note, one?.list]).toEqual([
      null,
      [['– not given', '– not given', 'Oil battery', '0.1 km']],
    ]);
  });

  it('counts the companies by their published names, and a holder not given as none', () => {
    const [agreement] = madeUpHeld(at).agreements;
    if (!agreement) throw new Error('none');
    const all = ['SAMPLE ENERGY LTD.', 'SAMPLE ENERGY INC.', 'SAMPLE ENERGY LTD.', null, null];
    const holdings = all.map((holder) => ({
      ...{ agreement: { ...agreement, holder }, share: 1, reach: null },
      company: holder === null ? '– not given' : 'Sample Energy',
    }));
    expect(heldBox(holdings, null, '').steps.map((s) => s.value)).toEqual(['5', '2', '2']);
    // The Land part's own source counts them the same way.
    const land = heldSource(holdings, null);
    expect(land.kind === 'worked' && land.steps.map((s) => s.value)).toEqual(['5', '2', '2']);
  });

  it('has each agreement with its company, rights, last day and share', () => {
    const [agreement] = madeUpHeld(at).agreements;
    if (!agreement) throw new Error('none');
    const box = heldBox([{ agreement, company: 'Mock', share: 0.5, reach: null }], null, 'ABOUT');
    expect(box.under).toBe('From the province’s list of agreements');
    expect(box.list[0]?.map((c) => c.replaceAll('\u00a0', ' '))).toEqual([
      ...['M0000001', 'Mock', expect.any(String) as string],
      ...['May 1, 2029', 'About 50%'],
    ]);
  });
});
