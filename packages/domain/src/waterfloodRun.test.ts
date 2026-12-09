import { describe, expect, it } from 'vitest';

import {
  MONTHS_COLUMNS,
  WaterfloodRunError,
  draftWaterfloodFacts,
  prepareWaterfloodRun,
  readWaterfloodFacts,
  runQuantity,
  runWaterflood,
  textCell,
  thousandthsText,
  waterfloodRunFiles,
  type WaterfloodRunFacts,
} from './waterfloodRun';
import { waterfloodMonthIndex, waterfloodMonthOf } from './waterflood';

// Made-up records only: wells P1… and I1…, groups X and Y, months of an invented field.

type Row = Partial<Record<(typeof MONTHS_COLUMNS)[number], string>>;

const WELLS_HEADER =
  'uwi,membership,role_st37,Well_Name,Final_Drill_Date,Final_Total_Depth,Max_True_Vertical_Depth,Licence_Status,dist_m';

function monthsCsv(rows: Row[]): string {
  const lines = [MONTHS_COLUMNS.join(',')];
  for (const r of rows) lines.push(MONTHS_COLUMNS.map((c) => r[c] ?? '').join(','));
  return lines.join('\n') + '\n';
}

function wellsCsv(wells: { uwi: string; membership: string; role: string }[]): string {
  return (
    [
      WELLS_HEADER,
      ...wells.map((w) => `${w.uwi},${w.membership},${w.role},NAME,2000-01-01,1,1,Issued,0`),
    ].join('\n') + '\n'
  );
}

const range = (first: string, last: string) => {
  const out: string[] = [];
  for (let m = waterfloodMonthIndex(first) ?? 0; m <= (waterfloodMonthIndex(last) ?? 0); m++) {
    out.push(waterfloodMonthOf(m));
  }
  return out;
};

const producing = (uwi: string, month: string, oil = '10.5', membership = 'X_group'): Row => ({
  uwi,
  month,
  state: 'producing_reported',
  oil_m3: oil,
  gas_e3m3: '1.25',
  water_m3_incl_load_recovered: '3',
  membership,
  role_st37: 'producer',
});

const injecting = (uwi: string, month: string, inj = '100'): Row => ({
  uwi,
  month,
  state: 'injecting_reported',
  inj_water_m3: inj,
  membership: 'X_group',
  role_st37: 'injector',
});

/** A field: producers P1 and P2 from 2017 on, injector I1 producing until 2020-12, injecting from 2021-01. */
function field(edit: (rows: Row[]) => Row[] = (r) => r) {
  const rows: Row[] = [];
  for (const m of range('2017-01', '2022-06')) {
    rows.push(producing('P1', m, '30'));
    rows.push(producing('P2', m, '20'));
  }
  for (const m of range('2017-01', '2020-12'))
    rows.push({ ...producing('I1', m, '5'), role_st37: 'injector' });
  for (const m of range('2021-01', '2022-06')) rows.push(injecting('I1', m));
  for (const m of range('2017-01', '2022-06')) rows.push(producing('Q1', m, '7', 'Y_other'));
  return {
    months: monthsCsv(edit(rows)),
    wells: wellsCsv([
      { uwi: 'P1', membership: 'X_group', role: 'producer' },
      { uwi: 'P2', membership: 'X_group', role: 'producer' },
      { uwi: 'I1', membership: 'X_group', role: 'injector' },
      { uwi: 'Q1', membership: 'Y_other', role: 'producer' },
    ]),
  };
}

function facts(over: Partial<WaterfloodRunFacts> = {}): WaterfloodRunFacts {
  return {
    firstInjection: '2021-01',
    analysisStart: '2018-01',
    provisional: ['2022-06'],
    excluded: [],
    groups: { X: 'X_group', Y: 'Y_other' },
    injectionGroup: 'X',
    breaks: [],
    interventions: [{ well: 'I1', month: '2021-01', kind: 'converted_to_injector' }],
    ...over,
  };
}

const refused = (f: () => unknown, re: RegExp) => {
  let err: unknown = null;
  try {
    f();
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(WaterfloodRunError);
  expect((err as Error).message).toMatch(re);
};

const groupOf = (p: ReturnType<typeof prepareWaterfloodRun>, label: string) => {
  const g = p.groups.find((x) => x.label === label);
  if (!g) throw new Error('no group');
  return g;
};

describe('the runner reads values exactly', () => {
  it('takes up to 3 decimals as exact thousandths and refuses anything else, never naming the value', () => {
    expect(runQuantity('12.345', 'w')).toBe(12345);
    expect(runQuantity('7', 'w')).toBe(7000);
    expect(runQuantity('0.1', 'w')).toBe(100);
    expect(runQuantity('', 'w')).toBeNull();
    for (const bad of [
      '1.2345',
      '-1',
      '1e3',
      ' 1',
      '1 ',
      '.5',
      '1,000',
      'NaN',
      '1549.6999999999998',
    ]) {
      expect(() => runQuantity(bad, 'months file, line 9, column oil_m3')).toThrow(
        /^months file, line 9, column oil_m3: not a volume of at most 3 decimals$/,
      );
    }
    expect(thousandthsText(1549700)).toBe('1549.700');
    expect(thousandthsText(5)).toBe('0.005');
    expect(thousandthsText(null)).toBe('');
  });

  it('refuses the whole table for one value with more than 3 decimals, naming its line and column', () => {
    const f = field((rows) => {
      rows[3] = { ...rows[3], water_m3_incl_load_recovered: '58.900000000000006' };
      return rows;
    });
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, facts()),
      /^months file, line 5, column water_m3_incl_load_recovered: not a volume/,
    );
  });

  it('reads a blank as unknown, never zero', () => {
    const f = field((rows) =>
      rows.map((r) => (r.uwi === 'P1' && r.month === '2019-03' ? { ...r, oil_m3: '' } : r)),
    );
    const p = prepareWaterfloodRun(f.months, f.wells, facts());
    const row = groupOf(p, 'X').input.rows.find((r) => r.well === 'P1' && r.month === '2019-03');
    expect(row?.oil).toEqual({ thousandths: null, why: 'blank' });
  });

  it('reads a zero_in_export_status_unknown row as unknown, even where it shows 0', () => {
    const f = field((rows) =>
      rows.map((r) =>
        r.uwi === 'P2' && r.month === '2019-05'
          ? {
              ...r,
              state: 'zero_in_export_status_unknown',
              oil_m3: '0',
              gas_e3m3: '0',
              water_m3_incl_load_recovered: '0',
            }
          : r,
      ),
    );
    const p = prepareWaterfloodRun(f.months, f.wells, facts());
    const row = groupOf(p, 'X').input.rows.find((r) => r.well === 'P2' && r.month === '2019-05');
    expect(row?.oil).toEqual({ thousandths: null, why: 'status_unknown' });
    expect(row?.gas).toEqual({ thousandths: null, why: 'status_unknown' });
    expect(row?.water).toEqual({ thousandths: null, why: 'status_unknown' });
    expect(p.counts.zeroStatusWithZero).toBe(1);
  });

  it('reads a shut-in row’s blank volumes as unknown', () => {
    const f = field((rows) =>
      rows.map((r) =>
        r.uwi === 'P1' && r.month === '2022-01'
          ? {
              uwi: 'P1',
              month: '2022-01',
              state: 'shutin_reported',
              membership: 'X_group',
              role_st37: 'producer',
            }
          : r,
      ),
    );
    const p = prepareWaterfloodRun(f.months, f.wells, facts());
    const row = groupOf(p, 'X').input.rows.find((r) => r.well === 'P1' && r.month === '2022-01');
    expect(row?.oil).toEqual({ thousandths: null, why: 'blank' });
  });

  it('checks the water total against its two parts, a blank load part counted as none', () => {
    const ok = field((rows) =>
      rows.map((r) =>
        r.uwi === 'P1' && r.month === '2021-01'
          ? {
              ...r,
              water_m3_incl_load_recovered: '15.3',
              water_m3_formation: '12.1',
              load_water_recovered_m3: '3.2',
            }
          : r.uwi === 'P1' && r.month === '2021-02'
            ? { ...r, water_m3_incl_load_recovered: '12.1', water_m3_formation: '12.1' }
            : r,
      ),
    );
    expect(prepareWaterfloodRun(ok.months, ok.wells, facts()).counts.waterParts).toBe(2);
    const bad = field((rows) =>
      rows.map((r) =>
        r.uwi === 'P1' && r.month === '2021-01'
          ? {
              ...r,
              water_m3_incl_load_recovered: '15.4',
              water_m3_formation: '12.1',
              load_water_recovered_m3: '3.2',
            }
          : r,
      ),
    );
    refused(
      () => prepareWaterfloodRun(bad.months, bad.wells, facts()),
      /water_m3_incl_load_recovered: not the formation water/,
    );
    const loadOnly = field((rows) =>
      rows.map((r) =>
        r.uwi === 'P1' && r.month === '2021-01'
          ? { ...r, water_m3_incl_load_recovered: '3.2', load_water_recovered_m3: '3.2' }
          : r,
      ),
    );
    refused(
      () => prepareWaterfloodRun(loadOnly.months, loadOnly.wells, facts()),
      /load water recovered but no formation water/,
    );
  });

  it('refuses an unknown state, injection outside an injecting row, and a produced volume in an injecting row', () => {
    const a = field((rows) => rows.map((r, i) => (i === 0 ? { ...r, state: 'producing' } : r)));
    refused(
      () => prepareWaterfloodRun(a.months, a.wells, facts()),
      /column state: not a known state/,
    );
    const b = field((rows) => rows.map((r, i) => (i === 0 ? { ...r, inj_water_m3: '1' } : r)));
    refused(
      () => prepareWaterfloodRun(b.months, b.wells, facts()),
      /injection in a row not injecting/,
    );
    const c = field((rows) =>
      rows.map((r) => (r.uwi === 'I1' && r.month === '2021-05' ? { ...r, oil_m3: '0' } : r)),
    );
    refused(
      () => prepareWaterfloodRun(c.months, c.wells, facts()),
      /a produced volume in an injecting row/,
    );
  });

  it('refuses a missing or doubled column, a duplicate row, and a well not in the wells file or differing from it', () => {
    const f = field();
    refused(
      () => prepareWaterfloodRun(f.months.replace('hours', 'hrs'), f.wells, facts()),
      /column hours missing/,
    );
    refused(
      () => prepareWaterfloodRun(f.months.replace('hours', 'state'), f.wells, facts()),
      /column state named twice/,
    );
    const lines = f.months.split('\n');
    refused(
      () =>
        prepareWaterfloodRun(
          [...lines.slice(0, 3), lines[2], ...lines.slice(3)].join('\n'),
          f.wells,
          facts(),
        ),
      /line 4: a second row for its well and month/,
    );
    refused(
      () => prepareWaterfloodRun(f.months, f.wells.replace(/\nQ1,[^\n]*/, ''), facts()),
      /a well not in the wells file/,
    );
    refused(
      () =>
        prepareWaterfloodRun(
          f.months,
          f.wells.replace('P2,X_group,producer', 'P2,X_group,injector'),
          facts(),
        ),
      /column role_st37: differs from the wells file/,
    );
  });
});

describe('the runner sets each well’s expected months', () => {
  it('splits a converted well at its first injecting row, a shut-in row taking the earlier role', () => {
    const f = field((rows) =>
      rows.map((r) =>
        r.uwi === 'I1' && r.month === '2020-12'
          ? {
              uwi: 'I1',
              month: '2020-12',
              state: 'shutin_reported',
              membership: 'X_group',
              role_st37: 'injector',
            }
          : r,
      ),
    );
    const p = prepareWaterfloodRun(f.months, f.wells, facts());
    expect(groupOf(p, 'X').input.spans.filter((s) => s.well === 'I1')).toEqual([
      { well: 'I1', role: 'producer', first: '2018-01', last: '2020-12' },
      { well: 'I1', role: 'injector', first: '2021-01', last: '2022-06' },
    ]);
  });

  it('counts a month with no row as not reported, unless the facts list it as a break', () => {
    const gap = (rows: Row[]) =>
      rows.filter((r) => !(r.uwi === 'P2' && ['2019-04', '2019-05'].includes(r.month ?? '')));
    const f = field(gap);
    const p = prepareWaterfloodRun(f.months, f.wells, facts());
    expect(groupOf(p, 'X').input.spans.filter((s) => s.well === 'P2')).toEqual([
      { well: 'P2', role: 'producer', first: '2018-01', last: '2022-06' },
    ]);
    expect(p.plans.get('P2')?.gaps).toEqual([{ first: 2019 * 12 + 3, last: 2019 * 12 + 4 }]);

    const withBreak = prepareWaterfloodRun(
      f.months,
      f.wells,
      facts({
        breaks: [{ well: 'P2', first: '2019-04', last: '2019-05', reason: 'suspended' }],
        interventions: [
          { well: 'I1', month: '2021-01', kind: 'converted_to_injector' },
          { well: 'P2', month: '2019-06', kind: 'reactivated' },
        ],
      }),
    );
    expect(groupOf(withBreak, 'X').input.spans.filter((s) => s.well === 'P2')).toEqual([
      { well: 'P2', role: 'producer', first: '2018-01', last: '2019-03' },
      { well: 'P2', role: 'producer', first: '2019-06', last: '2022-06' },
    ]);
  });

  it('keeps a well expected to the table’s last month unless an open-ended break says it stopped (F-523-2-D1-03)', () => {
    const f = field((rows) => rows.filter((r) => !(r.uwi === 'I1' && (r.month ?? '') > '2022-03')));
    const p = prepareWaterfloodRun(f.months, f.wells, facts());
    expect(
      groupOf(p, 'X').input.spans.find((s) => s.well === 'I1' && s.role === 'injector')?.last,
    ).toBe('2022-06');
    const [x] = runWaterflood(p);
    // The missing final injector months make injection unknown, so oil per m3 injected is unavailable.
    expect(x?.baseline.perInjected.perEstimate).toBeNull();
    const ended = prepareWaterfloodRun(
      f.months,
      f.wells,
      facts({ breaks: [{ well: 'I1', first: '2022-04', last: null, reason: 'stopped' }] }),
    );
    expect(
      groupOf(ended, 'X').input.spans.find((s) => s.well === 'I1' && s.role === 'injector')?.last,
    ).toBe('2022-03');
  });

  it('refuses a break with a row in it, one not just after a row, and one not ending just before a row', () => {
    const f = field((rows) =>
      rows.filter((r) => !(r.uwi === 'P2' && ['2019-04', '2019-05'].includes(r.month ?? ''))),
    );
    const brk = (first: string, last: string | null) =>
      facts({ breaks: [{ well: 'P2', first, last, reason: 'r' }] });
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, brk('2019-03', '2019-05')),
      /a month of the break has a row/,
    );
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, brk('2019-05', '2019-05')),
      /must begin just after a row/,
    );
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, brk('2019-04', '2019-04')),
      /must end just before a row/,
    );
  });

  it('refuses an injector returning to production, and a well whose rows are all shut in', () => {
    const f = field((rows) => [
      ...rows.filter((r) => !(r.uwi === 'I1' && r.month === '2022-06')),
      { ...producing('I1', '2022-06'), role_st37: 'injector' },
    ]);
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, facts()),
      /an injector returning to production/,
    );
    const g = field((rows) => [
      ...rows,
      {
        uwi: 'S1',
        month: '2020-01',
        state: 'shutin_reported',
        membership: 'X_group',
        role_st37: 'producer',
      },
    ]);
    refused(
      () =>
        prepareWaterfloodRun(
          g.months,
          g.wells + 'S1,X_group,producer,N,2000-01-01,1,1,Issued,0\n',
          facts(),
        ),
      /no row says whether the well produces or injects/,
    );
  });

  it('finds starts on every row before the analysis start drops earlier months (F-523-2-D1-04)', () => {
    // P1 reports from 2018; an analysis start at the lookback's first month must not make it a new well.
    const f = field();
    const p = prepareWaterfloodRun(f.months, f.wells, facts({ analysisStart: '2018-01' }));
    expect(p.plans.get('P1')?.events).toEqual([{ month: 2017 * 12, kind: 'new_well' }]);
    const later = field((rows) =>
      rows.filter((r) => !(r.uwi === 'P2' && (r.month ?? '') < '2019-01')),
    );
    refused(
      () => prepareWaterfloodRun(later.months, later.wells, facts()),
      /a new well from the lookback with no intervention listed/,
    );
    const listed = prepareWaterfloodRun(
      later.months,
      later.wells,
      facts({
        interventions: [
          { well: 'I1', month: '2021-01', kind: 'converted_to_injector' },
          { well: 'P2', month: '2019-01', kind: 'new_well' },
        ],
      }),
    );
    const [x] = runWaterflood(listed);
    expect(x?.baseline.outside.find((o) => o.well === 'P2')?.reason).toBe(
      'intervention_from_lookback',
    );
  });

  it('requires a reactivation after a break, and refuses an intervention the rows do not show', () => {
    const f = field((rows) =>
      rows.filter((r) => !(r.uwi === 'P2' && ['2020-04', '2020-05'].includes(r.month ?? ''))),
    );
    const brk = [{ well: 'P2', first: '2020-04', last: '2020-05', reason: 'suspended' }];
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, facts({ breaks: brk })),
      /a reactivated from the lookback/,
    );
    expect(() =>
      prepareWaterfloodRun(
        f.months,
        f.wells,
        facts({
          breaks: brk,
          interventions: [
            { well: 'I1', month: '2021-01', kind: 'converted_to_injector' },
            { well: 'P2', month: '2020-06', kind: 'reactivated' },
          ],
        }),
      ),
    ).not.toThrow();
    refused(
      () =>
        prepareWaterfloodRun(
          f.months,
          f.wells,
          facts({
            breaks: brk,
            interventions: [
              { well: 'I1', month: '2021-02', kind: 'converted_to_injector' },
              { well: 'P2', month: '2020-06', kind: 'reactivated' },
            ],
          }),
        ),
      /interventions\[0\]: the rows show no such event/,
    );
  });

  it('refuses a first injection the rows contradict', () => {
    const f = field();
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, facts({ firstInjection: '2021-02' })),
      /injection before the first injection/,
    );
    refused(
      () =>
        prepareWaterfloodRun(
          f.months,
          f.wells,
          facts({ firstInjection: '2020-12', analysisStart: '2017-06' }),
        ),
      /the injection group injects no water in that month/,
    );
  });
});

describe('the facts file', () => {
  it('refuses a draft, a group label that could name a path, labels equal but for case, and a broken shape', () => {
    refused(() => readWaterfloodFacts({ ...facts(), draft: true }), /a draft/);
    for (const label of ['../x', 'a/b', 'A.B', '', 'x'.repeat(17), 'C:']) {
      refused(
        () =>
          readWaterfloodFacts({
            ...facts(),
            groups: { [label]: 'X_group' },
            injectionGroup: label,
          }),
        /1 to 16 letters or digits/,
      );
    }
    refused(
      () =>
        readWaterfloodFacts({
          ...facts(),
          groups: { a: 'X_group', A: 'Y_other' },
          injectionGroup: 'a',
        }),
      /the same but for case/,
    );
    refused(
      () => readWaterfloodFacts({ ...facts(), injectionGroup: 'Z' }),
      /injectionGroup: not a label/,
    );
    refused(
      () => readWaterfloodFacts({ ...facts(), firstInjection: '2021-13' }),
      /firstInjection: not a month/,
    );
    refused(
      () =>
        readWaterfloodFacts({
          ...facts(),
          interventions: [{ well: 'P1', month: '2021-01', kind: 'workover' }],
        }),
      /kind: not a kind/,
    );
    refused(() => readWaterfloodFacts([]), /not an object/);
  });

  it('refuses an analysis start after the longest baseline window begins', () => {
    const f = field();
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, facts({ analysisStart: '2018-02' })),
      /after the start of the longest baseline window/,
    );
  });
});

describe('the run', () => {
  it('analyses each group apart, a group without injectors getting no oil per m3 injected', () => {
    const f = field();
    const results = runWaterflood(prepareWaterfloodRun(f.months, f.wells, facts()));
    expect(results.map((r) => [r.group.label, r.group.wells])).toEqual([
      ['X', ['I1', 'P1', 'P2']],
      ['Y', ['Q1']],
    ]);
    expect(results[0]?.baseline.group).toEqual(['P1', 'P2']);
    expect(results[1]?.baseline.perInjected.injectedThousandths).toBe(0);
  });

  it('writes every group on one calendar, a month with no well expected written as such (F-523-2-D1-05)', () => {
    // Group Y's only well stops reporting before the table's last month.
    const f = field((rows) => rows.filter((r) => !(r.uwi === 'Q1' && (r.month ?? '') > '2022-03')));
    const p = prepareWaterfloodRun(
      f.months,
      f.wells,
      facts({ breaks: [{ well: 'Q1', first: '2022-04', last: null, reason: 'stopped' }] }),
    );
    const files = waterfloodRunFiles(p, runWaterflood(p));
    const x = (files.get('X_group_months.csv') ?? '').trim().split('\n');
    const y = (files.get('Y_group_months.csv') ?? '').trim().split('\n');
    expect(x.length).toBe(y.length);
    expect(y.at(-1)).toMatch(/^2022-06,no,,/);
    const yInc = (files.get('Y_incremental.csv') ?? '').trim().split('\n');
    expect(yInc.at(-1)).toMatch(/^2022-06,outside_coverage,/);
    expect(files.get('Y_summary.json')).toContain('"incrementalLast": "2022-03"');
  });

  it('writes volumes as exact decimals, unknown as an empty cell with its reason, and the same bytes twice', () => {
    const f = field((rows) =>
      rows.map((r) => (r.uwi === 'P1' && r.month === '2019-03' ? { ...r, oil_m3: '' } : r)),
    );
    const p = prepareWaterfloodRun(f.months, f.wells, facts());
    const files = waterfloodRunFiles(p, runWaterflood(p));
    const wells = files.get('X_well_months.csv') ?? '';
    expect(wells).toContain('P1,2019-03,producer,no,,blank,');
    expect(wells).toContain('P2,2019-03,producer,no,20.000,,');
    expect([...files.keys()].sort()).toEqual([
      'X_fits.csv',
      'X_group_months.csv',
      'X_incremental.csv',
      'X_summary.json',
      'X_well_months.csv',
      'Y_fits.csv',
      'Y_group_months.csv',
      'Y_incremental.csv',
      'Y_summary.json',
      'Y_well_months.csv',
      'comparability.csv',
      'report.md',
    ]);
    const again = waterfloodRunFiles(
      p,
      runWaterflood(prepareWaterfloodRun(f.months, f.wells, facts())),
    );
    expect([...again.entries()]).toEqual([...files.entries()]);
    expect(files.get('report.md')).toContain('not a reservoir voidage ratio');
  });

  it('translates a refusal of the calculations back to the months file’s line', () => {
    const f = field();
    refused(
      () =>
        runWaterflood(
          prepareWaterfloodRun(
            f.months,
            f.wells,
            facts({
              excluded: [
                { first: '2019-01', last: '2019-03', reason: 'a' },
                { first: '2019-03', last: '2019-04', reason: 'b' },
              ],
            }),
          ),
        ),
      /^group X, excluded\[1\]: refused by the calculations: /,
    );
  });
});

describe('the full review’s findings (F-523-2-R1)', () => {
  const shutBeforeInjection = (rows: Row[]) =>
    rows.map((r) =>
      r.uwi === 'P1' && r.month === '2020-12'
        ? {
            uwi: 'P1',
            month: '2020-12',
            state: 'shutin_reported',
            membership: 'X_group',
            role_st37: 'producer',
          }
        : r,
    );

  it('lets the owner list a return from shut-in as a reactivation, which keeps the well out of the baseline (F-523-2-R1-01)', () => {
    const f = field(shutBeforeInjection);
    const kept = prepareWaterfloodRun(f.months, f.wells, facts());
    expect(kept.plans.get('P1')?.returns).toEqual([2021 * 12]);
    expect(runWaterflood(kept)[0]?.baseline.group).toContain('P1');
    expect(waterfloodRunFiles(kept, runWaterflood(kept)).get('report.md')).toContain(
      '- P1, 2021-01: not listed: kept as it is',
    );
    const listed = prepareWaterfloodRun(
      f.months,
      f.wells,
      facts({
        interventions: [
          { well: 'I1', month: '2021-01', kind: 'converted_to_injector' },
          { well: 'P1', month: '2021-01', kind: 'reactivated' },
        ],
      }),
    );
    const [x] = runWaterflood(listed);
    expect(x?.baseline.group).not.toContain('P1');
    expect(x?.baseline.outside.find((o) => o.well === 'P1')?.reason).toBe(
      'intervention_from_lookback',
    );
    expect(draftWaterfloodFacts(f.months, f.wells).returnsToConfirm).toEqual([
      { well: 'P1', month: '2021-01', kind: 'reactivated', rowBefore: 'shutin_reported' },
    ]);
  });

  it('makes text from the inputs inert in a spreadsheet, numbers keeping their sign (F-523-2-R1-03)', () => {
    const f = field();
    const wells = f.wells.replace(
      'P1,X_group,producer,NAME',
      'P1,X_group,producer,"=HYPERLINK(""x"")"',
    );
    const p = prepareWaterfloodRun(
      f.months,
      wells,
      facts({ excluded: [{ first: '2019-02', last: '2019-02', reason: '+cmd' }] }),
    );
    const files = waterfloodRunFiles(p, runWaterflood(p));
    expect(files.get('comparability.csv')).toContain(`"'=HYPERLINK(""x"")"`);
    expect(files.get('X_group_months.csv')).toContain(",'+cmd,");
    expect(files.get('X_incremental.csv')).toMatch(/,-\d/);
  });

  it('makes a formula inert after leading spaces or control characters too (F-523-2-R2-02)', () => {
    for (const v of ['\n=1+1', ' =1', '\t@x', '\r+1', '\u0001-1', '\nplain', '=A1', '-2']) {
      expect(textCell(v)).toBe(`'${v}`);
    }
    for (const v of ['plain', 'A=1', '12.5', '', 'shut in']) expect(textCell(v)).toBe(v);
    const f = field();
    const p = prepareWaterfloodRun(
      f.months,
      f.wells,
      facts({ excluded: [{ first: '2019-02', last: '2019-02', reason: '\n=1+1' }] }),
    );
    expect(waterfloodRunFiles(p, runWaterflood(p)).get('X_group_months.csv')).toContain(
      `,"'\n=1+1",`,
    );
  });

  it('writes a month with no well expected as such, inside the series or before it, every line as long as the header (F-523-2-R1-04)', () => {
    const f = field((rows) =>
      rows.filter(
        (r) => !(r.uwi === 'Q1' && (r.month === '2019-04' || (r.month ?? '') < '2018-06')),
      ),
    );
    const p = prepareWaterfloodRun(
      f.months,
      f.wells,
      facts({
        breaks: [{ well: 'Q1', first: '2019-04', last: '2019-04', reason: 'suspended' }],
        interventions: [
          { well: 'I1', month: '2021-01', kind: 'converted_to_injector' },
          { well: 'Q1', month: '2018-06', kind: 'new_well' },
          { well: 'Q1', month: '2019-05', kind: 'reactivated' },
        ],
      }),
    );
    const files = waterfloodRunFiles(p, runWaterflood(p));
    for (const [name, text] of files) {
      if (!name.endsWith('.csv')) continue;
      const [header, ...lines] = text.trim().split('\n');
      const width = (header ?? '').split(',').length;
      for (const l of lines) expect(l.split(',').length, name).toBe(width);
    }
    const y = (files.get('Y_group_months.csv') ?? '').split('\n');
    expect(y.find((l) => l.startsWith('2019-04,'))).toMatch(/^2019-04,no,,+$/);
    expect(y.find((l) => l.startsWith('2018-01,'))).toMatch(/^2018-01,no,,+$/);
  });

  it('refuses an injecting row in a group other than the injection group (F-523-2-R1-05)', () => {
    const f = field((rows) => [
      ...rows.filter((r) => !(r.uwi === 'Q1' && r.month === '2022-06')),
      { ...injecting('Q1', '2022-06'), membership: 'Y_other', role_st37: 'producer' },
    ]);
    refused(
      () => prepareWaterfloodRun(f.months, f.wells, facts()),
      /an injecting row in a group other than the injection group/,
    );
  });
});

describe('the draft facts file', () => {
  it('proposes every gap as a break and every start, restart and switch from the lookback, marked to confirm', () => {
    const f = field((rows) =>
      rows.filter((r) => !(r.uwi === 'P2' && ['2020-04', '2020-05'].includes(r.month ?? ''))),
    );
    const d = draftWaterfloodFacts(f.months, f.wells);
    expect(d.draft).toBe(true);
    expect(d.firstInjection).toBe('2021-01');
    expect(d.groups).toEqual({ X: 'X_group', Y: 'Y_other' });
    expect(d.breaks).toEqual([
      expect.objectContaining({
        well: 'P2',
        first: '2020-04',
        last: '2020-05',
        rowBefore: 'producing_reported',
      }),
    ]);
    expect(d.interventions).toEqual([
      { well: 'I1', month: '2021-01', kind: 'converted_to_injector' },
      { well: 'P2', month: '2020-06', kind: 'reactivated' },
    ]);
    refused(() => readWaterfloodFacts(d), /a draft/);
  });
});
