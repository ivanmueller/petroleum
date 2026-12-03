import { describe, expect, it } from 'vitest';

import {
  petrinexDecimal,
  petrinexFirstFreeMonth,
  petrinexMonth,
  petrinexMonths,
  PETRINEX_MOST_RECORD,
  PETRINEX_UNREAD,
  PetrinexRecordError,
  petrinexRecords,
  petrinexThousandths,
  petrinexWellUwi,
} from './petrinex';

// Made-up lines in the shape of Petrinex's public Conventional Volumetric Data file.
const HEADER =
  'ProductionMonth,OperatorBAID,OperatorName,ReportingFacilityID,SubmissionDate,ActivityID,ProductID,FromToID,FromToIDProvinceState,FromToIDType,FromToIDIdentifier,Volume,Energy,Hours,CCICode';
const line = (
  activity: string,
  product: string,
  type: string,
  id: string,
  volume: string,
  hours = '',
) =>
  `2026-08,0001,"EXAMPLE ENERGY, LTD.",ABBT0000001,2026-10-20,${activity},${product},AB${type}${id},AB,${type},${id},${volume},,${hours},`;

const WELL = '100112303027W402';
const UWI = '00/11-23-030-27W4/2';

describe('petrinexWellUwi', () => {
  it('writes a well identifier as the UWI the wells use', () => {
    expect(petrinexWellUwi('100020606503W400')).toBe('00/02-06-065-03W4/0');
    expect(petrinexWellUwi(WELL)).toBe(UWI);
    expect(petrinexWellUwi('1AA020606503W500')).toBe('AA/02-06-065-03W5/0');
  });

  it('refuses anything else', () => {
    for (const id of ['', '0051211', '200020606503W400', '100020606503W700', '100020606503W412']) {
      expect(petrinexWellUwi(id)).toBeNull();
    }
  });
});

describe('petrinexThousandths', () => {
  it('reads volumes exactly, and writes them back with three decimals', () => {
    expect(petrinexThousandths('12.5')).toBe(12500);
    expect(petrinexThousandths('0.001')).toBe(1);
    expect(petrinexThousandths('310')).toBe(310000);
    expect(petrinexDecimal(12500)).toBe('12.500');
    expect(petrinexDecimal(1)).toBe('0.001');
    expect(petrinexDecimal(100300 + 200600)).toBe('300.900');
  });

  it('refuses what is not a plain number', () => {
    for (const value of ['', ' ', '-1', '1.2345', '1e3', 'abc']) {
      expect(petrinexThousandths(value)).toBeNull();
    }
  });
});

describe('petrinexMonth', () => {
  const uwis = new Set([UWI]);

  it("keeps a well's production by product, with the most hours reported", () => {
    const { wells, skipped } = petrinexMonth(
      [
        HEADER,
        line('PROD', 'OIL', 'WI', WELL, '310.5', '744'),
        line('PROD', 'GAS', 'WI', WELL, '120.25'),
        line('PROD', 'WATER', 'WI', WELL, '80', '600'),
        // Not its production, not a well, another well, a product not kept.
        line('FUEL', 'GAS', 'WI', WELL, '5'),
        line('PROD', 'GAS', 'BT', '0000002', '900'),
        line('PROD', 'OIL', 'WI', '100020606503W400', '77'),
        line('PROD', 'SAND', 'WI', WELL, '3'),
        '',
      ],
      '2026-08',
      uwis,
    );
    expect(skipped).toBe(0);
    expect([...wells.entries()]).toEqual([
      [UWI, { oil: 310500, gas: 120250, water: 80000, condensate: null, hours: 744 }],
    ]);
  });

  it('adds two lines of the same product', () => {
    const { wells, skipped, held } = petrinexMonth(
      [HEADER, line('PROD', 'COND', 'WI', WELL, '1.1'), line('PROD', 'COND', 'WI', WELL, '2.2')],
      '2026-08',
      uwis,
    );
    expect(wells.get(UWI)?.condensate).toBe(3300);
    expect(skipped).toBe(0);
    expect(held.size).toBe(0);
  });

  // F-331-D1-02: a well with an unreadable line is held, never loaded with what was readable.
  it('holds a well whose volume or hours cannot be read, and keeps the others', () => {
    const OTHER = '00/02-06-065-03W4/0';
    const both = new Set([UWI, OTHER]);
    const sole = petrinexMonth([HEADER, line('PROD', 'OIL', 'WI', WELL, 'n/a')], '2026-08', both);
    expect(sole.wells.has(UWI)).toBe(false);
    expect([...sole.held]).toEqual([UWI]);
    expect(sole.skipped).toBe(1);

    const partOfTotal = petrinexMonth(
      [
        HEADER,
        line('PROD', 'COND', 'WI', WELL, '1.1'),
        line('PROD', 'COND', 'WI', WELL, '2.2.2'),
        line('PROD', 'OIL', 'WI', '100020606503W400', '77', '700'),
      ],
      '2026-08',
      both,
    );
    expect(partOfTotal.wells.has(UWI)).toBe(false);
    expect([...partOfTotal.held]).toEqual([UWI]);
    expect(partOfTotal.wells.get(OTHER)?.oil).toBe(77000);

    for (const hours of ['7.5', '745', 'x']) {
      const read = petrinexMonth(
        [HEADER, line('PROD', 'OIL', 'WI', WELL, '1', hours)],
        '2026-08',
        both,
      );
      expect(read.wells.has(UWI)).toBe(false);
      expect([...read.held]).toEqual([UWI]);
    }
  });

  // F-331-2-R1-01: a record with fewer fields than the header was cut short; its volume may be cut
  // too, so its well's month is held, never loaded with a smaller figure.
  it('refuses a record cut short or too long, whoever it is, naming its line (F-379-5-D1-01)', () => {
    const OTHER = '00/02-06-065-03W4/0';
    const both = new Set([UWI, OTHER]);
    const whole = line('PROD', 'OIL', 'WI', WELL, '20');
    const fuel = line('FUEL', 'GAS', 'WI', WELL, '5');
    const elsewhere = line('PROD', 'OIL', 'WI', '100010101001W500', '9');
    const marker = 'MARKER';
    const cases = [
      // Cut after the first digit of the volume: 2 where the file said 20.
      whole.slice(0, whole.indexOf(',20,') + 2),
      // Not a looked-for well's production: refused all the same.
      fuel.slice(0, fuel.indexOf(',5,') + 2),
      elsewhere.slice(0, elsewhere.indexOf(',9,') + 2),
      `2026-08,0001,${marker},ABBT0000001,2026-10-20,PROD,OIL`,
      `${line('PROD', 'OIL', 'WI', WELL, '10')},${marker}`,
    ];
    for (const bad of cases) {
      const lines = [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), '', bad];
      expect(() => petrinexMonth(lines, '2026-08', both)).toThrow(
        "Line 4: a record without its header's fields.",
      );
      try {
        petrinexMonth(lines, '2026-08', both);
      } catch (error) {
        expect(error).toBeInstanceOf(PetrinexRecordError);
        expect((error as PetrinexRecordError).line).toBe(4);
        expect(String(error)).not.toContain(marker);
      }
    }
  });

  it('refuses a record it cannot rule out as production, naming its line (F-379-5-D1-02)', () => {
    const marker = '1MARKER';
    const refusals: [string, string][] = [
      [line('', 'OIL', 'WI', WELL, '5'), 'Line 3: a record without its activity.'],
      [line('', 'OIL', '', WELL, '5'), 'Line 3: a record without its activity.'],
      [line('', '', '', '', '5'), 'Line 3: a record without its activity.'],
      [line('', '', '', '', '', '744'), 'Line 3: a record without its activity.'],
      // A party or a quantity alone is enough to refuse it (F-379-5-R4-01).
      [
        '2026-08,0001,"EXAMPLE ENERGY, LTD.",ABBT0000001,2026-10-20,,,ABWI100112303027W402,,,,,5,,',
        'Line 3: a record without its activity.',
      ],
      [
        '2026-08,0001,"EXAMPLE ENERGY, LTD.",ABBT0000001,2026-10-20,,,,AB,,,,,,',
        'Line 3: a record without its activity.',
      ],
      [
        '2026-08,0001,"EXAMPLE ENERGY, LTD.",ABBT0000001,2026-10-20,,,,,,,,5,,',
        'Line 3: a record without its activity.',
      ],
      [
        '2026-08,0001,"EXAMPLE ENERGY, LTD.",ABBT0000001,2026-10-20,,,,,,,,,,X',
        'Line 3: a record without its activity.',
      ],
      [line('PROD', 'OIL', '', WELL, '5'), 'Line 3: production without its type.'],
      // A well identifier not in Petrinex's form may be a well looked for written another way.
      [line('PROD', 'OIL', 'WI', marker, '5'), "Line 3: a well's production whose well identifier"],
      [line('PROD', 'OIL', 'WI', '', '5'), "Line 3: a well's production whose well identifier"],
      [line('PROD', 'STEAM', 'WI', '100020606503W412', '5'), "Line 3: a well's production"],
    ];
    for (const [bad, message] of refusals) {
      const lines = [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), bad];
      expect(() => petrinexMonth(lines, '2026-08', uwis)).toThrow(message);
      expect(() => petrinexMonth(lines, '2026-08', uwis)).not.toThrow(marker);
    }
    // Another activity without a type, or of another type, is not a well's production.
    const passed = petrinexMonth(
      [
        HEADER,
        line('PROD', 'OIL', 'WI', WELL, '10'),
        line('DISP', 'OIL', '', '0051211', '5'),
        line('PROD', 'OIL', 'BT', 'ABBT0000001', '5'),
        // A facility's proration factor: no activity, and nothing moved (F-379-5-R4-01).
        '2026-08,0001,"EXAMPLE ENERGY, LTD.",ABBT0000001,2026-10-20,,,,,,,,,,',
      ],
      '2026-08',
      uwis,
    );
    expect(passed.wells.get(UWI)?.oil).toBe(10000);
    expect(passed.held.size).toBe(0);
  });

  it('reads a well identifier with its meridian in lower case as W, naming its line (F-379-5-R4-02)', () => {
    const lower = WELL.replace('W', 'w');
    const read = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('PROD', 'GAS', 'WI', lower, '5')],
      '2026-08',
      uwis,
    );
    expect(read.wells.get(UWI)?.gas).toBe(5000);
    expect(read.lowerCaseLines).toEqual([3]);
    expect(
      petrinexMonth([HEADER, line('PROD', 'OIL', 'WI', WELL, '10')], '2026-08', uwis)
        .lowerCaseLines,
    ).toEqual([]);
    // Any other letter in lower case, or another meridian, is not in the form: it refuses the file.
    for (const id of ['1a0112303027W402', '100112303027w702', '100112303027w40a']) {
      expect(() =>
        petrinexMonth([HEADER, line('PROD', 'GAS', 'WI', id, '5')], '2026-08', uwis),
      ).toThrow("Line 2: a well's production whose well identifier");
    }
  });

  it('marks a well month unknown on a production line without its product, naming its line', () => {
    const read = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('PROD', '', 'WI', WELL, '5')],
      '2026-08',
      uwis,
    );
    expect(read.wells.has(UWI)).toBe(false);
    expect([...read.held]).toEqual([UWI]);
    expect(read.unreadLines).toEqual([{ line: 3, kind: 'product_blank' }]);
    // Withheld and without a product, it cannot be told whose it is.
    expect(() =>
      petrinexMonth(
        [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('PROD', '', 'WI', '***', '5')],
        '2026-08',
        uwis,
      ),
    ).toThrow("Line 3: a well's production with its well withheld");
  });

  // F-340: each line that cannot be read is counted once, by why, and what is held does not change.
  it('counts each line that cannot be read by its kind', () => {
    const zero = Object.fromEntries(PETRINEX_UNREAD.map(([kind]) => [kind, 0]));
    const cases: [string, string][] = [
      ['volume_blank', line('PROD', 'OIL', 'WI', WELL, '')],
      ['volume_negative', line('PROD', 'OIL', 'WI', WELL, '-3.25')],
      ['volume_decimals', line('PROD', 'GAS', 'WI', WELL, '1.2345')],
      ['volume_large', line('PROD', 'WATER', 'WI', WELL, '12345678901')],
      ['volume_large', line('PROD', 'WATER', 'WI', WELL, '012345678901')],
      ['volume_padded', line('PROD', 'WATER', 'WI', WELL, '00000000001')],
      ['volume_padded', line('PROD', 'WATER', 'WI', WELL, '00000000001.5')],
      ['volume_other', line('PROD', 'COND', 'WI', WELL, '1e5')],
      ['volume_other', line('PROD', 'OIL', 'WI', WELL, '--5')],
      ['hours_decimal', line('PROD', 'OIL', 'WI', WELL, '1', '7.5')],
      ['hours_padded', line('PROD', 'OIL', 'WI', WELL, '1', '0001')],
      ['hours_over', line('PROD', 'OIL', 'WI', WELL, '1', '745')],
      ['hours_over', line('PROD', 'OIL', 'WI', WELL, '1', '0745')],
      ['hours_negative', line('PROD', 'OIL', 'WI', WELL, '1', '-0')],
      ['hours_negative', line('PROD', 'OIL', 'WI', WELL, '1', '-744')],
      ['hours_negative', line('PROD', 'OIL', 'WI', WELL, '1', '-7.5')],
      ['hours_plus', line('PROD', 'OIL', 'WI', WELL, '1', '+5')],
      ['hours_point', line('PROD', 'OIL', 'WI', WELL, '1', '7.')],
      ['hours_point', line('PROD', 'OIL', 'WI', WELL, '1', '.5')],
      ['hours_comma', line('PROD', 'OIL', 'WI', WELL, '1', '"7,5"')],
      ['hours_other', line('PROD', 'OIL', 'WI', WELL, '1', '"7,5,1"')],
      ['hours_space', line('PROD', 'OIL', 'WI', WELL, '1', '- 5')],
      ['hours_space', line('PROD', 'OIL', 'WI', WELL, '1', '"7 5"')],
      ['hours_letters', line('PROD', 'OIL', 'WI', WELL, '1', 'x')],
      ['hours_letters', line('PROD', 'OIL', 'WI', WELL, '1', 'N/A')],
      ['hours_letters', line('PROD', 'OIL', 'WI', WELL, '1', '-7h')],
      ['hours_other', line('PROD', 'OIL', 'WI', WELL, '1', '--5')],
      ['hours_other', line('PROD', 'OIL', 'WI', WELL, '1', '-.5')],
      ['hours_other', line('PROD', 'OIL', 'WI', WELL, '1', '+')],
      ['hours_other', line('PROD', 'OIL', 'WI', WELL, '1', '-')],
      ['hours_other', line('PROD', 'OIL', 'WI', WELL, '1', '.')],
      ['hours_other', line('PROD', 'OIL', 'WI', WELL, '1', 'é')],
      // Bad in both: counted once, as its volume.
      ['volume_blank', line('PROD', 'OIL', 'WI', WELL, '', 'x')],
      ['product_blank', line('PROD', '', 'WI', WELL, '5')],
    ];
    for (const [kind, bad] of cases) {
      const read = petrinexMonth(
        [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), bad],
        '2026-08',
        uwis,
      );
      expect(read.unread, kind).toEqual({ ...zero, [kind]: 1 });
      expect(read.skipped, kind).toBe(1);
      expect([...read.held], kind).toEqual([UWI]);
      expect(read.wells.has(UWI), kind).toBe(false);
      expect(read.unreadLines, kind).toEqual([{ line: 3, kind }]);
    }
    // A whole line of another product is passed over, not counted.
    const otherProduct = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('PROD', 'STEAM', 'WI', WELL, 'n/a')],
      '2026-08',
      uwis,
    );
    expect(otherProduct.unread).toEqual(zero);
    expect(otherProduct.wells.get(UWI)?.oil).toBe(10000);
  });

  // F-341: hours `***` are withheld: the volumes load, the month's hours are unknown.
  it('reads hours Petrinex withheld as unknown, and loads the volumes', () => {
    const OTHER = '00/02-06-065-03W4/0';
    const both = new Set([UWI, OTHER]);
    const read = petrinexMonth(
      [
        HEADER,
        line('PROD', 'OIL', 'WI', WELL, '10', '***'),
        line('PROD', 'GAS', 'WI', WELL, '2.5', ' *** '),
        line('PROD', 'OIL', 'WI', '100020606503W400', '77', '700'),
      ],
      '2026-08',
      both,
    );
    expect(read.wells.get(UWI)).toEqual({
      oil: 10000,
      gas: 2500,
      water: null,
      condensate: null,
      hours: null,
    });
    expect(read.wells.get(OTHER)?.hours).toBe(700);
    expect(read.withheld).toBe(2);
    expect([...read.withheldWells]).toEqual([UWI]);
    expect(read.skipped).toBe(0);
    expect(read.held.size).toBe(0);
    // Withheld on one line and given on another: the month's hours are unknown, never the given.
    const mixed = petrinexMonth(
      [
        HEADER,
        line('PROD', 'OIL', 'WI', WELL, '10', '500'),
        line('PROD', 'GAS', 'WI', WELL, '1', '***'),
      ],
      '2026-08',
      both,
    );
    expect(mixed.wells.get(UWI)?.hours).toBeNull();
    expect(mixed.wells.get(UWI)?.oil).toBe(10000);
    // Only exactly three asterisks: anything else still holds the month.
    for (const odd of ['**', '****', '*', '*5', '5*']) {
      const held = petrinexMonth(
        [HEADER, line('PROD', 'OIL', 'WI', WELL, '10', odd)],
        '2026-08',
        both,
      );
      expect(held.held.has(UWI), odd).toBe(true);
      expect(held.withheld, odd).toBe(0);
    }
    // A withheld volume is not read; nor is a blank volume beside withheld hours.
    const volume = petrinexMonth([HEADER, line('PROD', 'OIL', 'WI', WELL, '***')], '2026-08', both);
    expect(volume.held.has(UWI)).toBe(true);
    expect(volume.unread.volume_withheld).toBe(1);
    const blank = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '', '***')],
      '2026-08',
      both,
    );
    expect(blank.held.has(UWI)).toBe(true);
    expect(blank.unread.volume_blank).toBe(1);
    expect(blank.withheld).toBe(0);
    // A well held for another line: its withheld lines are not counted as loaded.
    const heldToo = petrinexMonth(
      [
        HEADER,
        line('PROD', 'OIL', 'WI', WELL, '10', '***'),
        line('PROD', 'GAS', 'WI', WELL, 'n/a'),
      ],
      '2026-08',
      both,
    );
    expect(heldToo.held.has(UWI)).toBe(true);
    expect(heldToo.withheld).toBe(0);
    expect(heldToo.withheldWells.size).toBe(0);
  });

  // F-341-R1-01: a well's production whose well is withheld refuses the file; a disposition so
  // masked (as in Petrinex's files) is passed over.
  it("refuses a well's production whose well is withheld, whole or cut short", () => {
    const masked = line('PROD', 'OIL', 'WI', '***', '10');
    const cut = masked.slice(0, masked.indexOf(',10,') + 2);
    for (const [bad, message] of [
      [masked, "Line 3: a well's production with its well withheld"],
      // Cut short, it is refused before its well is looked at (F-379-5-D1-01).
      [cut, "Line 3: a record without its header's fields."],
    ] as const) {
      expect(() =>
        petrinexMonth([HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), bad], '2026-08', uwis),
      ).toThrow(message);
    }
    const disposition = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('DISP', 'OIL', '', '***', '5')],
      '2026-08',
      uwis,
    );
    expect(disposition.wells.get(UWI)?.oil).toBe(10000);
    // Another product of a withheld well (not one read) is passed over.
    const steam = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('PROD', 'STEAM', 'WI', '***', '5')],
      '2026-08',
      uwis,
    );
    expect(steam.wells.get(UWI)?.oil).toBe(10000);
    // A product code that is a key every object inherits is no product (F-341-R2-01).
    for (const code of ['constructor', 'toString', '__proto__']) {
      const odd = petrinexMonth(
        [
          HEADER,
          line('PROD', 'OIL', 'WI', WELL, '10'),
          line('PROD', code, 'WI', '***', '5'),
          line('PROD', code, 'WI', WELL, '5'),
        ],
        '2026-08',
        uwis,
      );
      expect(odd.wells.get(UWI), code).toEqual({
        oil: 10000,
        gas: null,
        water: null,
        condensate: null,
        hours: null,
      });
    }
  });

  // F-331-2-D1-01: a production line whose activity is quoted or padded is read, never passed over.
  it('reads every production line, its activity quoted, padded or in the first column', () => {
    for (const activity of ['"PROD"', ' PROD ', '" PROD "']) {
      const { wells, skipped, held } = petrinexMonth(
        [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line(activity, 'OIL', 'WI', WELL, '20')],
        '2026-08',
        uwis,
      );
      expect(wells.get(UWI)?.oil).toBe(30000);
      expect(skipped).toBe(0);
      expect(held.size).toBe(0);
    }
    const first = petrinexMonth(
      [
        'ActivityID,ProductionMonth,ProductID,FromToIDType,FromToIDIdentifier,Volume,Hours',
        `PROD,2026-08,OIL,WI,${WELL},10,`,
        `"PROD",2026-08,OIL,WI,${WELL},20,`,
      ],
      '2026-08',
      uwis,
    );
    expect(first.wells.get(UWI)?.oil).toBe(30000);
    // A field that reads otherwise is not production: "PR""OD" is PR"OD.
    const other = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('"PR""OD"', 'OIL', 'WI', WELL, '20')],
      '2026-08',
      uwis,
    );
    expect(other.wells.get(UWI)?.oil).toBe(10000);
  });

  // F-339-D1-01: a record whose quoted field holds a line break is put together and read.
  it('reads a record that runs over several lines as one', () => {
    // The file's lines, as the loader hands them: split at every line break, each with its \r.
    const pieces = line('" \nPROD\n "', 'OIL', 'WI', WELL, '20').split('\n');
    expect(pieces).toHaveLength(3);
    const { wells, skipped, held } = petrinexMonth(
      [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), ...pieces.map((p) => `${p}\r`), ''],
      '2026-08',
      uwis,
    );
    expect(wells.get(UWI)?.oil).toBe(30000);
    expect(skipped).toBe(0);
    expect(held.size).toBe(0);
    // An operator's name over two lines, then a production line: both kept apart.
    const named = petrinexMonth(
      [
        HEADER,
        `2026-08,0001,"EXAMPLE`,
        `ENERGY",ABBT0000001,2026-10-20,PROD,OIL,ABWI${WELL},AB,WI,${WELL},10,,,`,
        line('PROD', 'OIL', 'WI', WELL, '20'),
      ],
      '2026-08',
      uwis,
    );
    expect(named.wells.get(UWI)?.oil).toBe(30000);
  });

  // F-339-R1-01: a quote inside an unquoted field joins nothing, so no line between is lost.
  it('takes a stray quote inside an unquoted field as a character', () => {
    const stray = (name: string) =>
      `2026-08,0001,${name},ABBT0000001,2026-10-20,FUEL,GAS,ABWI${WELL},AB,WI,${WELL},5,,,`;
    const { wells, skipped, held } = petrinexMonth(
      [
        HEADER,
        line('PROD', 'OIL', 'WI', WELL, '10'),
        stray('EXAMPLE 5" PIPE'),
        line('PROD', 'OIL', 'WI', WELL, '20'),
        stray('EXAMPLE "QUOTED'),
      ],
      '2026-08',
      uwis,
    );
    expect(wells.get(UWI)?.oil).toBe(30000);
    expect(skipped).toBe(0);
    expect(held.size).toBe(0);
  });

  it('names the line where a record it cannot take starts, blank lines counted (F-379-5-D1-03)', () => {
    const records = [...petrinexRecords(['a,b', '', 'c,"d', 'e",f', 'g,h'])];
    expect(records.map((r) => r.line)).toEqual([1, 3, 5]);
    // A quoted field over two lines, then text after its closing quote: named by its first line.
    expect(() => [...petrinexRecords(['a,b', '', 'c,"d', 'e"SECRET,f'])]).toThrow(
      'Line 3: a record with text after a closing quote.',
    );
    expect(() => [...petrinexRecords(['a,b', '', '', 'c,"d', 'e'])]).toThrow(
      'Line 4: a quote that never closes.',
    );
    expect(() => [
      ...petrinexRecords(['a,b', '', `c,"${'x'.repeat(PETRINEX_MOST_RECORD)}`]),
    ]).toThrow('Line 3: a record longer than any the reader takes.');
  });

  it('refuses text after a closing quote', () => {
    expect(() =>
      petrinexMonth(
        [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('"PROD"X', 'OIL', 'WI', WELL, '20')],
        '2026-08',
        uwis,
      ),
    ).toThrow(/text after a closing quote/);
  });

  it('refuses a quote that never closes, and a record longer than it takes', () => {
    expect(() =>
      petrinexMonth(
        [HEADER, line('PROD', 'OIL', 'WI', WELL, '10'), line('"PROD', 'OIL', 'WI', WELL, '20')],
        '2026-08',
        uwis,
      ),
    ).toThrow(/never closes/);
    const long = Array.from({ length: PETRINEX_MOST_RECORD / 64 + 1 }, () => 'x'.repeat(63));
    expect(() =>
      petrinexMonth([HEADER, `2026-08,"${long[0] ?? ''}`, ...long], '2026-08', uwis),
    ).toThrow(/longer than any the reader takes/);
  });

  // F-331-2-D1-04: no field of the file is ever put in a message.
  it('names the month asked for, never the field, when a record is of another month', () => {
    const odd = line('PROD', 'OIL', 'WI', WELL, '1').replace(/^2026-08/, 'MARKER-1234');
    let message = '';
    try {
      petrinexMonth([HEADER, odd], '2026-08', uwis);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/not of 2026-08/);
    expect(message).not.toMatch(/MARKER/);
  });

  it('refuses a file of another month, a file without its columns and an empty file', () => {
    expect(() =>
      petrinexMonth([HEADER, line('PROD', 'OIL', 'WI', WELL, '1')], '2026-07', uwis),
    ).toThrow(/not of 2026-07: the file is not the one asked for/);
    expect(() => petrinexMonth(['ProductionMonth,Volume'], '2026-08', uwis)).toThrow(
      /no column ActivityID/,
    );
    expect(() => petrinexMonth([], '2026-08', uwis)).toThrow(/empty/);
    // F-331-R1-02: a header and nothing else is not a month's file.
    expect(() => petrinexMonth([HEADER, '', '\r'], '2026-08', uwis)).toThrow(/no lines/);
  });
});

describe('petrinexRecords', () => {
  const read = (lines: string[]) => [...petrinexRecords(lines)].map((r) => r.fields);

  it('splits fields, quoted or not, and keeps a quote inside an unquoted field', () => {
    expect(read(['﻿a,b', '', 'c,"d, e","say ""hi""",', 'x"y,z\r'])).toEqual([
      ['a', 'b'],
      ['c', 'd, e', 'say "hi"', ''],
      ['x"y', 'z'],
    ]);
  });

  it('runs a quoted field over its line breaks, blank lines included', () => {
    expect(read(['a,"b', '', 'c",d', 'e'])).toEqual([['a', 'b\n\nc', 'd'], ['e']]);
    expect([...petrinexRecords(['a,"b', 'c"'])][0]?.text).toBe('a,"b\nc"');
  });

  it('refuses a quote that never closes and text after a closing quote, naming no field', () => {
    expect(() => read(['a,"SECRET'])).toThrow(/never closes/);
    expect(() => read(['a,"b"SECRET,c'])).toThrow(/text after a closing quote/);
    for (const bad of [['a,"SECRET'], ['a,"b"SECRET,c']]) {
      expect(() => read(bad)).not.toThrow(/SECRET/);
    }
  });
});

describe('the months asked for', () => {
  it('lists every month between two, across years', () => {
    expect(petrinexMonths('2025-11', '2026-02')).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
    expect(petrinexMonths('2026-03', '2026-02')).toEqual([]);
    expect(() => petrinexMonths('2026-13', '2026-02')).toThrow(/Not a month/);
  });

  it('starts at January, four years before the current year', () => {
    expect(petrinexFirstFreeMonth(new Date('2026-11-20T12:00:00Z'))).toBe('2022-01');
  });
});
