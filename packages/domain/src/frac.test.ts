import { describe, expect, it } from 'vitest';

import { fracWells, fromThousandths, isRealDay, LISTED_PROBLEMS, thousandths } from './frac';

// The AER's frac file read into one line per well event (F-288). Made-up wells; the layout is
// the AER's own (SummaryChemical-WaterUse.csv, pipe-delimited, disclaimer lines first).

const HEADER =
  'Well_Licence_Number|Last_Submission_Date|Licensee|field_centre|UWI|Well_Name|Number_Of_Stages|Bottom_Hole_Latitude|Bottom_Hole_Longitude|Production_Fluid_Type|Max_True_Vertical_Depth|Total_Water_Volume|Start_Date|End_Date|Component_Type|Component_Trade_Name|Component_Quantity_UOM|Total_Component_Volume_or_Weight|Component_Supplier_Name|Additive_Purpose|Ingredient_Name|CAS#_HMIRC#|Concentration_Component|Concentration_HFF';

interface Line {
  uwi?: string;
  submitted?: string;
  stages?: string;
  tvd?: string;
  water?: string;
  start?: string;
  end?: string;
  type?: string;
  name?: string;
  unit?: string;
  amount?: string;
  ingredient?: string;
}
const line = (l: Line) =>
  [
    '0999999',
    l.submitted ?? '2030-02-01 10:00:00.000',
    'Example Energy Ltd.',
    'Red Deer',
    l.uwi ?? '00/11-23-030-27W4/0',
    'EXAMPLE HZ',
    l.stages ?? '20',
    '53.3',
    '-113.6',
    'CRUDE OIL',
    l.tvd ?? '2233.00',
    l.water ?? '1000.000',
    `${l.start ?? '2030-01-02'} 00:00:00.000`,
    `${l.end ?? '2030-01-10'} 00:00:00.000`,
    l.type ?? 'Proppant',
    l.name ?? 'Sand 40/70',
    l.unit ?? 'Metric Tonnes',
    l.amount ?? '100.500',
    'Example Supplier',
    'NULL',
    l.ingredient ?? 'crystalline silica',
    '14808-60-7',
    '100',
    '10',
  ].join('|');

/** The closing lines of the AER's export, in the form of the file of 2026-11-16 (F-333-5). */
const footer = (rows: number) => [
  '',
  `(${String(rows)} rows affected)`,
  '',
  '',
  'Completion time: 2030-01-02T13:39:11.4122615-06:00',
  '',
];
const file = (...lines: string[]) => [
  `${String.fromCharCode(0xfeff)}AER||Hydraulic Fracturing Summary Chemical and Water Use Data|||`,
  'Disclaimer|||',
  HEADER,
  ...lines,
  ...footer(lines.filter((l) => l.trim() !== '').length),
];

describe('amounts', () => {
  it('reads three decimals exactly, as whole thousandths', () => {
    expect(thousandths('1376.520')).toBe(1376520);
    expect(thousandths('1,376.5')).toBe(1376500);
    expect(thousandths('NULL')).toBeNull();
    expect(thousandths('-1')).toBeNull();
    // Written cleanly or unreadable, never guessed (F-360-D1-01).
    expect(thousandths('1,234,567.5')).toBe(1234567500);
    expect(thousandths('0.000900')).toBeNull();
    expect(thousandths('1.123000')).toBe(1123);
    for (const t of ['2,50', '1,23', '0.0009', '1.1234', '1e3', '.5', '12,34.5', ''])
      expect(thousandths(t), t).toBeNull();
    expect(fromThousandths(1376520)).toBe('1376.52');
    expect(fromThousandths(5)).toBe('0.005');
    expect(fromThousandths(0)).toBe('0');
  });
});

describe('the frac file', () => {
  it("counts a component's tonnes once however many ingredients it lists", () => {
    const { wells } = fracWells(
      file(
        line({ name: 'RCS 20/40', amount: '59.100', ingredient: 'aluminum oxide' }),
        line({ name: 'RCS 20/40', amount: '59.100', ingredient: 'silica crystalline' }),
        line({ amount: '100.500' }),
        line({ type: 'Carrier Fluid', name: 'Water', unit: 'm3', amount: '1000.000' }),
      ),
    );
    expect(wells).toEqual([
      {
        uwi: '00/11-23-030-27W4/0',
        licenceNumber: '0999999',
        firstFracDate: '2030-01-02',
        lastFracDate: '2030-01-10',
        fracs: 1,
        stages: 20,
        waterM3: '1000',
        waterUnknownReports: 0,
        proppantT: '159.6',
        upgradeHintT: '59.1',
        refracProppantT: '0',
        proppantUnknownComponents: 0,
        refracUnknownComponents: 0,
        maxTvdM: '2233',
        suspect: false,
      },
    ]);
  });

  it('a frac more than a year after the first is a re-frac, by its own date', () => {
    const { wells } = fracWells(
      file(
        line({ stages: '3', amount: '129.400' }),
        line({
          submitted: '2033-01-01 00:00:00.000',
          stages: '1',
          start: '2032-06-01',
          end: '2032-06-01',
          amount: '59.100',
        }),
        // The later report's water spans both fracs; it does not move the re-frac back.
        line({
          submitted: '2033-01-01 00:00:00.000',
          stages: '4',
          type: 'Carrier Fluid',
          start: '2030-01-02',
          end: '2032-06-01',
          water: '1088.674',
        }),
      ),
    );
    expect(wells[0]).toMatchObject({
      fracs: 2,
      stages: 3,
      proppantT: '129.4',
      refracProppantT: '59.1',
      lastFracDate: '2032-06-01',
      waterM3: '2088.674',
    });
  });

  it('keeps a water-only frac as fractured with no proppant', () => {
    const { wells } = fracWells(file(line({ type: 'Carrier Fluid', name: 'Water', unit: 'm3' })));
    expect(wells[0]).toMatchObject({ proppantT: '0', fracs: 1, firstFracDate: '2030-01-02' });
  });

  it('marks more than 1,000 t a stage as a likely reporting error', () => {
    const { wells } = fracWells(file(line({ stages: '2', amount: '2936632.600' })));
    expect(wells[0]?.suspect).toBe(true);
  });

  it('counts other units, and stops on a changed file', () => {
    const read = fracWells(file(line({}), line({ unit: 'Kilograms' })));
    expect(read.otherUnits).toBe(1);
    expect(() => fracWells(['Disclaimer', 'Well_Licence_Number|UWI'])).toThrow(/has changed/);
    expect(() => fracWells(['Disclaimer'])).toThrow(/no header/);
  });
});

describe('a water volume not given (F-333)', () => {
  const second = { submitted: '2031-01-01 00:00:00.000', start: '2030-06-01', end: '2030-06-02' };

  it("takes a report's volume from any of its lines that gives one", () => {
    const { wells } = fracWells(file(line({ water: 'NULL' }), line({ water: '120.500' })));
    expect(wells[0]).toMatchObject({ waterM3: '120.5', waterUnknownReports: 0 });
  });

  it('leaves the water unknown, never 0, when a report gives none', () => {
    for (const water of ['', 'NULL', ' ', '-5', '1e3', 'n/a']) {
      const { wells } = fracWells(file(line({ water })));
      expect(wells[0]).toMatchObject({ waterM3: null, waterUnknownReports: 1 });
    }
  });

  it('gives no partial sum when one report of several has no volume', () => {
    const { wells } = fracWells(
      file(line({ water: '1000.000' }), line({ ...second, water: 'NULL' })),
    );
    expect(wells[0]).toMatchObject({ fracs: 2, waterM3: null, waterUnknownReports: 1 });
  });

  it('keeps a written 0 as a known 0, and reads a volume with a thousands comma', () => {
    const { wells } = fracWells(
      file(line({ water: '0.000' }), line({ ...second, water: '12,345.6' })),
    );
    expect(wells[0]).toMatchObject({ waterM3: '12345.6', waterUnknownReports: 0 });
    expect(fracWells(file(line({ water: '0' }))).wells[0]).toMatchObject({
      waterM3: '0',
      waterUnknownReports: 0,
    });
  });
});

describe('a date that is not a real day (F-333)', () => {
  it('knows the calendar, four-digit years kept', () => {
    for (const day of ['2024-02-29', '2000-02-29', '2030-12-31', '0096-02-29', '0001-01-01'])
      expect(isRealDay(day), day).toBe(true);
    for (const day of [
      '2025-02-29',
      '1900-02-29',
      '2025-04-31',
      '2025-13-01',
      '2025-00-10',
      '2025-01-00',
      '0000-01-01',
      '2025-1-01',
    ])
      expect(isRealDay(day), day).toBe(false);
  });

  it('refuses the file, naming the line and the column only', () => {
    // Line 1 is the AER's title, 2 the disclaimer, 3 the header, 4 the first frac line.
    expect(() => fracWells(file(line({}), line({ end: '2030-02-30' })))).toThrow(
      'The frac file has 1 line that cannot be read: line 5 (End_Date not a real day).',
    );
    expect(() => fracWells(file(line({ start: '2031-02-29' })))).toThrow(
      /line 4 \(Start_Date not a real day\)/,
    );
  });
});

describe('a line that cannot be read refuses the file (F-333-4)', () => {
  const refusal = (...lines: string[]) => {
    try {
      fracWells(file(...lines));
    } catch (error) {
      return (error as Error).message;
    }
    return 'read';
  };

  it('names each column at fault, never its value', () => {
    expect(refusal(line({ uwi: 'XYZZY-WELL' }))).toBe(
      'The frac file has 1 line that cannot be read: line 4 (UWI).',
    );
    expect(refusal(line({ start: 'NULL' }))).toMatch(/line 4 \(Start_Date\)/);
    expect(refusal(line({ end: '' }))).toMatch(/line 4 \(End_Date\)/);
    expect(refusal(line({ submitted: 'XYZZY' }))).toMatch(/line 4 \(Last_Submission_Date\)/);
    expect(refusal(line({ submitted: '2030-02-30 10:00:00.000' }))).toMatch(
      /line 4 \(Last_Submission_Date not a real day\)/,
    );
    expect(refusal(line({ uwi: 'XYZZY-WELL', start: 'NULL' }))).toMatch(
      /line 4 \(UWI, Start_Date\)/,
    );
    expect(refusal(`${line({ uwi: 'XYZZY-WELL' })}|extra`)).toMatch(/line 4 \(field count\)/);
    expect(refusal(line({ uwi: 'XYZZY-WELL' }), line({ submitted: 'XYZZY' }))).not.toMatch(/XYZZY/);
  });

  it('never merges two reports whose submission dates cannot be read (F-333-4-D1-01)', () => {
    expect(
      refusal(
        line({ submitted: '', water: '100.000' }),
        line({ submitted: '', start: '2030-06-01', end: '2030-06-02', water: 'NULL' }),
      ),
    ).toMatch(/2 lines that cannot be read: line 4 \(Last_Submission_Date\), line 5/);
  });

  it('refuses a submission date with anything after its time, so two reports never share a key (F-333-4-R1-01)', () => {
    expect(
      refusal(
        line({ submitted: '2030-02-01 TBA', water: '100.000' }),
        line({
          submitted: '2030-02-01 TBA',
          start: '2030-06-01',
          end: '2030-06-02',
          water: 'NULL',
        }),
      ),
    ).toMatch(/2 lines that cannot be read: line 4 \(Last_Submission_Date\), line 5/);
    expect(refusal(line({ submitted: '2030-02-01 25:00:00.000' }))).toMatch(
      /\(Last_Submission_Date\)/,
    );
    expect(refusal(line({ submitted: '2030-02-01 10:00:00.000 x' }))).toMatch(
      /\(Last_Submission_Date\)/,
    );
    expect(refusal(line({ start: '2030-01-02 later' }))).toMatch(/\(Start_Date\)/);
    expect(refusal(line({ submitted: '2030-02-01T10:00:00' }))).toBe('read');
    expect(refusal(line({ submitted: '2030-02-01' }))).toBe('read');
  });

  it('lists the first lines in the error, and reports every one as found', () => {
    const bad = Array.from({ length: LISTED_PROBLEMS + 3 }, () => line({ uwi: 'x' }));
    const heard: number[] = [];
    expect(() =>
      fracWells(file(line({}), ...bad), (n, reasons) => {
        expect(reasons).toEqual(['UWI']);
        heard.push(n);
      }),
    ).toThrow(/23 lines that cannot be read: line 5 \(UWI\), .*line 24 \(UWI\), and 3 more\.$/);
    expect(heard).toHaveLength(LISTED_PROBLEMS + 3);
    expect(heard.at(-1)).toBe(27);
  });

  it('reads a bare date, and still ignores blank lines and the lines before the header', () => {
    const { wells } = fracWells([
      'Some title|with|bars',
      HEADER,
      '',
      line({}).replace('|2030-01-02 00:00:00.000|', '|2030-01-02|'),
      '   ',
      ...footer(1),
    ]);
    expect(wells[0]).toMatchObject({ firstFracDate: '2030-01-02', fracs: 1 });
  });
});

describe('a proppant left out makes its total unknown (F-360)', () => {
  const later = { submitted: '2033-01-01 00:00:00.000', start: '2032-06-01', end: '2032-06-01' };

  it('leaves out a component in another unit, or with an amount that cannot be read', () => {
    for (const l of [
      { unit: 'Kilograms', amount: '20000' },
      { amount: 'NULL' },
      { amount: '' },
      { amount: '2,50' },
      { amount: '0.0009' },
    ]) {
      const read = fracWells(file(line({ amount: '10.000' }), line({ name: 'Other', ...l })));
      expect(read.wells[0], JSON.stringify(l)).toMatchObject({
        proppantT: null,
        upgradeHintT: null,
        refracProppantT: '0',
        proppantUnknownComponents: 1,
        refracUnknownComponents: 0,
        suspect: false,
      });
    }
  });

  it('counts a component left out once however many ingredient lines repeat it', () => {
    const { wells, otherUnits } = fracWells(
      file(
        line({ unit: 'Kilograms', amount: '500', ingredient: 'silica' }),
        line({ unit: 'Kilograms', amount: '500', ingredient: 'alumina' }),
        line({ unit: 'Kilograms', amount: '500', ingredient: 'quartz' }),
      ),
    );
    expect(otherUnits).toBe(3);
    expect(wells[0]).toMatchObject({ proppantT: null, proppantUnknownComponents: 1 });
  });

  it('makes only the later fracs unknown when the component left out is a re-frac', () => {
    const { wells } = fracWells(
      file(line({ amount: '129.400' }), line({ ...later, amount: 'NULL' })),
    );
    expect(wells[0]).toMatchObject({
      proppantT: '129.4',
      upgradeHintT: '0',
      refracProppantT: null,
      proppantUnknownComponents: 0,
      refracUnknownComponents: 1,
    });
  });

  it('keeps both counts apart when both are left out', () => {
    const { wells } = fracWells(
      file(
        line({ amount: 'NULL' }),
        line({ ...later, amount: 'x' }),
        line({ ...later, name: 'Other', amount: 'y' }),
      ),
    );
    expect(wells[0]).toMatchObject({
      proppantT: null,
      refracProppantT: null,
      proppantUnknownComponents: 1,
      refracUnknownComponents: 2,
    });
  });

  it('a water-only frac still has a known 0 t', () => {
    const { wells } = fracWells(file(line({ type: 'Carrier Fluid', name: 'Water', unit: 'm3' })));
    expect(wells[0]).toMatchObject({ proppantT: '0', proppantUnknownComponents: 0 });
  });

  it('never lets a readable lower volume stand for a higher one it cannot read (F-360-R1-01)', () => {
    const { wells } = fracWells(file(line({ water: '1000.000' }), line({ water: '1200.0009' })));
    expect(wells[0]).toMatchObject({ waterM3: null, waterUnknownReports: 1 });
    // A blank or NULL line beside a volume still leaves it known, as before.
    expect(
      fracWells(file(line({ water: '1000.000' }), line({ water: 'NULL' }), line({ water: '' })))
        .wells[0],
    ).toMatchObject({ waterM3: '1000', waterUnknownReports: 0 });
  });

  it('never lets a readable shallower depth stand for a deeper one it cannot read (F-333-2-R2-01)', () => {
    expect(
      fracWells(file(line({ tvd: '2900.00' }), line({ tvd: '3000.1234' }))).wells[0]?.maxTvdM,
    ).toBeNull();
    expect(
      fracWells(file(line({ tvd: '2900.00' }), line({ tvd: 'NULL' }), line({ tvd: '' }))).wells[0]
        ?.maxTvdM,
    ).toBe('2900');
  });

  it('reads a water volume not written cleanly as unknown', () => {
    const { wells } = fracWells(file(line({ water: '1,00.5' })));
    expect(wells[0]).toMatchObject({ waterM3: null, waterUnknownReports: 1 });
  });
});

describe("the AER's closing lines and its own row count (F-333-5)", () => {
  const head = (...lines: string[]) => ['Disclaimer|||', HEADER, ...lines];
  const refusal = (lines: string[]) => {
    try {
      fracWells(lines);
    } catch (error) {
      return (error as Error).message;
    }
    return 'read';
  };

  it('reads the closing lines as the file of 2026-11-16 has them, and counts its rows', () => {
    const read = fracWells(head(line({}), line({ water: '5' }), ...footer(2)));
    expect(read.rows).toBe(2);
    expect(read.wells).toHaveLength(1);
    expect(
      refusal(head(line({}), '(1 row affected)', '', 'Completion time: 2030-01-02T00:00:00+00:00')),
    ).toBe('read');
  });

  it('refuses a file whose rows do not match its count, counts only', () => {
    expect(refusal(head(line({}), line({}), ...footer(3)))).toBe(
      'The frac file says it has 3 rows but 2 were read.',
    );
  });

  it('refuses a file with no count at its end: one cut short (F-333-5-D1-01)', () => {
    expect(refusal(head(line({}), line({})))).toMatch(/does not end with its row count/);
    // Cut after the count, before the completion time (F-333-5-R1-01).
    expect(refusal(head(line({}), '(1 row affected)'))).toMatch(/does not end with its row count/);
    expect(refusal(head(line({}), '(1 row affected)', ''))).toMatch(
      /does not end with its row count/,
    );
    expect(refusal(head(line({}), 'Completion time: 2030-01-02T00:00:00+00:00'))).toMatch(
      /line 4 \(field count\)/,
    );
  });

  it('refuses anything after the count but one completion time and blank lines', () => {
    for (const after of [
      line({}),
      '(1 rows affected)',
      'Completion time: 2030-01-02T00:00:00+00:00',
      'Done.',
    ]) {
      expect(
        refusal(
          head(line({}), '(1 rows affected)', 'Completion time: 2030-01-02T00:00:00+00:00', after),
        ),
        after.slice(0, 20),
      ).toMatch(/line 6 \(after the closing lines\)/);
    }
    // A count in the middle of the data: the rows after it refuse.
    expect(refusal(head(line({}), '(1 rows affected)', line({})))).toMatch(
      /line 5 \(after the closing lines\)/,
    );
  });

  it('refuses a completion time without its clock, or a count written otherwise (F-333-5-D1-02)', () => {
    expect(
      refusal(head(line({}), '(1 rows affected)', 'Completion time: 2030-01-01T:+00:00')),
    ).toMatch(/after the closing lines/);
    expect(refusal(head(line({}), '(1,000 rows affected)'))).toMatch(/line 4 \(field count\)/);
  });
});
