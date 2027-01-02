import { describe, expect, it } from 'vitest';

import {
  buildSt37Wells,
  ST37_FORMATIONS,
  st37CsvFields,
  st37Date,
  st37Fluid,
  st37FormationLicences,
  st37LsdCentres,
  st37Mode,
  st37PlanBottoms,
  st37Reach,
  st37Simplify,
  st37Simplify3d,
  st37StatusClass,
  st37Uwi,
  st37UwiLsd,
  type St37Feature,
  type St37StatusInput,
} from './st37';

// Made-up wells in the layout ogr2ogr writes from the AER's ST37 geodatabase (F-243 part 4).
const AREA = { west: -114, south: 53, east: -113, north: 54 };

const base: St37StatusInput = {
  licenceStatus: 'Issued',
  spudDate: '2023-09-03',
  finalDrillDate: '2023-09-20',
  mode: null,
  type: null,
};

describe('st37StatusClass', () => {
  it('reads the AER status modes', () => {
    expect(st37StatusClass({ ...base, mode: '11' })).toBe('producing');
    expect(st37StatusClass({ ...base, mode: '10' })).toBe('producing');
    expect(st37StatusClass({ ...base, mode: '01' })).toBe('suspended');
    expect(st37StatusClass({ ...base, mode: '02' })).toBe('abandoned');
    expect(st37StatusClass({ ...base, mode: '07' })).toBe('awaiting');
    expect(st37StatusClass({ ...base, mode: '09' })).toBe('inactive');
    expect(st37StatusClass({ ...base, mode: '15' })).toBe('drilling');
  });

  it('counts a service well in use as injecting', () => {
    expect(st37StatusClass({ ...base, mode: '00', type: 'Injection' })).toBe('producing');
    expect(st37StatusClass({ ...base, mode: '00', type: null })).toBe('awaiting');
  });

  it('puts an ended licence before any mode', () => {
    expect(st37StatusClass({ ...base, licenceStatus: 'RecCertified', mode: '11' })).toBe(
      'abandoned',
    );
    expect(st37StatusClass({ ...base, licenceStatus: 'Abandoned' })).toBe('abandoned');
  });

  it('places wells without a production string by their licence and dates', () => {
    expect(st37StatusClass({ ...base, licenceStatus: 'Suspension' })).toBe('suspended');
    expect(st37StatusClass({ ...base, spudDate: null, finalDrillDate: null })).toBe('licensed');
    expect(st37StatusClass({ ...base, finalDrillDate: null })).toBe('drilling');
    expect(st37StatusClass(base)).toBe('awaiting');
  });

  it('never guesses an unknown mode', () => {
    expect(st37StatusClass({ ...base, mode: '99' })).toBe('awaiting');
  });
});

describe('st37Date', () => {
  it('reads the three forms the layers use', () => {
    expect(st37Date('20230903')).toBe('2023-09-03');
    expect(st37Date('09/03/2023')).toBe('2023-09-03');
    expect(st37Date('2023-09-03T00:00:00Z')).toBe('2023-09-03');
  });

  it('refuses what is not a date', () => {
    expect(st37Date('20231340')).toBeNull();
    expect(st37Date('')).toBeNull();
    expect(st37Date(null)).toBeNull();
    expect(st37Date(20230903)).toBeNull();
  });
});

describe('st37Reach', () => {
  it('measures how far a path runs sideways', () => {
    // 0.01 degrees of latitude is about 1,106 m.
    expect(
      st37Reach([
        [-113.6, 53.3],
        [-113.6, 53.31],
      ]),
    ).toBeCloseTo(1105.7, 0);
    expect(st37Reach([[-113.6, 53.3]])).toBe(0);
  });
});

const surface = (licence: string, lon: number, lat: number): St37Feature => ({
  properties: {
    Well_Licence_Number: licence,
    SH_Actual_Longitude: lon,
    SH_Actual_Latitude: lat,
  },
  geometry: { type: 'Point', coordinates: [lon, lat] },
});

const bottom = (
  uwi: string,
  licence: string,
  lon: number,
  lat: number,
  extra = {},
): St37Feature => ({
  properties: {
    Well_UWI: uwi,
    Well_Licence_Number: licence,
    Well_Name: 'EXAMPLE HZ 1-2-3-4    ',
    Licensee: 'Example Energy Ltd.',
    Licence_Status: 'Issued',
    Spud_Date: '20230903',
    Final_Drill_Date: '20230920',
    Final_Total_Depth: 5846,
    Max_True_Vertical_Depth: 0,
    BH_Longitude: lon,
    BH_Latitude: lat,
    ...extra,
  },
  geometry: { type: 'Point', coordinates: [lon, lat] },
});

const string = (uwi: string, mode: string, fluid = 'CRUDE OIL     '): St37Feature => ({
  properties: {
    Prod_String_UWI: uwi,
    Status_Mode: mode,
    Status_Fluid: fluid,
    Status_Type: 'Not Applicable',
    Pool_Code: 336005,
  },
  geometry: null,
});

const path = (uwi: string, coords: number[][]): St37Feature => ({
  properties: { UWI_Label: uwi },
  geometry: { type: 'MultiLineString', coordinates: [coords] },
});

describe('buildSt37Wells', () => {
  const H1 = '00/09-07-030-26W4/0';
  const H2 = '02/09-07-030-26W4/0';
  const V = '00/01-27-030-27W4/0';

  const layers = {
    surface: [surface('0509395', -113.6, 53.3), surface('0340721', -113.5, 53.2)],
    bottom: [
      bottom(H1, '0509395', -113.6, 53.32),
      bottom(H2, '0509395', -113.62, 53.3),
      bottom(V, '0340721', -113.5, 53.2, { Licence_Status: 'Abandoned' }),
      bottom('00/01-01-001-01W4/0', '0000001', -110.5, 49.1),
    ],
    strings: [string(H1, '11'), string(H1, '2', 'GAS'), string(H2, '1')],
    paths: [
      path(H1, [
        [-113.6, 53.3, 700],
        [-113.6, 53.3, 600],
        [-113.6, 53.32, 0],
      ]),
      path(H2, [
        [-113.6, 53.3],
        [-113.62, 53.3],
      ]),
      path(V, [
        [-113.5, 53.2],
        [-113.50001, 53.20001],
      ]),
    ],
  };
  const { wells, refused } = buildSt37Wells(layers, AREA);
  const at = (i: number) => {
    const w = wells[i];
    if (!w) throw new Error(`no well ${String(i)}`);
    return w;
  };

  it('keeps one well per UWI in the area, each leg its own', () => {
    expect(wells.map((w) => w.uwi)).toEqual([H1, H2, V]);
    expect(refused).toEqual([]);
  });

  it('places a well at its licence surface hole and its bottom hole', () => {
    const h1 = at(0);
    expect(h1.surface).toEqual([-113.6, 53.3]);
    expect(h1.bottom).toEqual([-113.6, 53.32]);
    expect(h1.licenceNumber).toBe('0509395');
  });

  it('shows the most active production string', () => {
    const h1 = at(0);
    expect(h1.statusClass).toBe('producing');
    expect(h1.statusFluid).toBe('Crude oil');
    expect(h1.statusMode).toBe('11');
    expect(at(1).statusClass).toBe('suspended');
    expect(at(2).statusClass).toBe('abandoned');
  });

  // F-558-8: production is counted by well, so a well with strings in two pools is in neither.
  it('gives no pool to a well whose strings name different pools, in either order', () => {
    const other = { ...string(H1, '2'), properties: { ...string(H1, '2').properties } };
    other.properties.Pool_Code = 728001;
    const poolOf = (strings: St37Feature[]) =>
      buildSt37Wells({ ...layers, strings }, AREA).wells[0]?.poolCode;
    expect(poolOf([string(H1, '11'), other])).toBeNull();
    expect(poolOf([other, string(H1, '11')])).toBeNull();
    expect(poolOf([string(H1, '11'), string(H1, '2')])).toBe(336005);
  });

  it('keeps a path that runs sideways, without repeated points, and none for a vertical well', () => {
    expect(at(0).path).toEqual([
      [-113.6, 53.3],
      [-113.6, 53.32],
    ]);
    expect(at(2).path).toBeNull();
  });

  it('keeps the depth along a path, also of a vertical well, and none from a flat layer (F-261)', () => {
    // Straight down 100 m, then out to the north: the bend stays.
    expect(at(0).path3d).toEqual([
      [-113.6, 53.3, 700],
      [-113.6, 53.3, 600],
      [-113.6, 53.32, 0],
    ]);
    expect(at(0).pathSurveyed).toBeNull();
    // A layer cut without elevations gives no path with depth.
    expect(at(1).path3d).toBeNull();
    expect(at(2).path3d).toBeNull();

    const deep = buildSt37Wells(
      {
        surface: [
          {
            properties: {
              Well_Licence_Number: '0340721',
              SH_Actual_Longitude: -113.5,
              SH_Actual_Latitude: 53.2,
              Ground_Elevation: 845.84,
            },
            geometry: null,
          },
        ],
        bottom: [bottom(V, '0340721', -113.5, 53.2, { Kelly_Bushing_Elevation: 850.12 })],
        strings: [],
        paths: [
          {
            properties: {
              UWI_Label: V,
              Well_Geometry_Source: 'Calculated',
              Kelly_Bushing_Elevation: 850.1,
            },
            geometry: {
              type: 'MultiLineString',
              coordinates: [
                [
                  [-113.5, 53.2, 850.12],
                  [-113.5, 53.2, 300],
                  [-113.5, 53.2, -289.04],
                ],
              ],
            },
          },
        ],
      },
      AREA,
    ).wells[0];
    // A vertical well: no flat path for the map, yet its path with depth, thinned to its ends.
    expect(deep?.path).toBeNull();
    expect(deep?.path3d).toEqual([
      [-113.5, 53.2, 850.1],
      [-113.5, 53.2, -289],
    ]);
    expect(deep?.pathSurveyed).toBe(false);
    expect(deep?.kbElevationM).toBe(850.1);
    expect(deep?.groundElevationM).toBe(845.8);
  });

  it('cleans the AER text and depths', () => {
    const h1 = at(0);
    expect(h1.wellName).toBe('EXAMPLE HZ 1-2-3-4');
    expect(h1.spudDate).toBe('2023-09-03');
    expect(h1.totalDepthM).toBe(5846);
    expect(h1.trueVerticalDepthM).toBeNull();
    expect(h1.poolCode).toBe(336005);
  });
});

describe('st37Simplify', () => {
  it('drops the vertices that lie on the line, and keeps a real bend and both ends', () => {
    // 0.0001 degrees of latitude is about 11 m: the third point is a bend, the second is not.
    const line: [number, number][] = [
      [-113.6, 53.3],
      [-113.6, 53.3001],
      [-113.6, 53.3002],
      [-113.6002, 53.3002],
    ];
    expect(st37Simplify(line, 2)).toEqual([
      [-113.6, 53.3],
      [-113.6, 53.3002],
      [-113.6002, 53.3002],
    ]);
    expect(st37Simplify(line.slice(0, 2), 2)).toEqual(line.slice(0, 2));
  });
});

// Petrinex's Well Licence file, in its layout, with made-up licences (F-252).
const LICENCE_HEADER =
  'LicenceType,LicenceNumber,LicenceIssueDate,LicenceStatus,LicenceStatusDate,Licensee,LicenseeName,LicenceLocation,LicenceLegalSubdivision,LicenceSection,LicenceTownship,LicenceRange,LicenceMeridian,DrillingOperationType,WellPurpose,WellLicenceType,WellSubstance,ProjectedFormation,TerminatingFormation,ProjectedTotalDepth,AERClass,HeadLessor,WellCompletionType,TargetPool,OrphanWellFlg';
const licenceLine = (number: string, status: string, projected: string, depth = '5300.000000000') =>
  `WELL,${number},2026-11-19,${status},2026-11-19,X001,"EXAMPLE ENERGY, LTD.",01-09-043-06W5,1,9,43,6,5,HORIZONTAL,NEW WELL,PRODUCTION,GAS,${projected},DUVERNAY FM,${depth},DEVELOPMENT WELL,ALBERTA CROWN,,,N`;

describe('st37Simplify3d', () => {
  it('drops the points on the straight line in all three directions, and keeps a bend in depth', () => {
    // Down 1,000 m in a straight line, then level to the north: flat on the map, bent in depth.
    const line: [number, number, number][] = [
      [-113.6, 53.3, 900],
      [-113.6, 53.3, 400],
      [-113.6, 53.3, -100],
      [-113.6, 53.31, -100],
      [-113.6, 53.32, -100],
    ];
    expect(st37Simplify3d(line, 2)).toEqual([
      [-113.6, 53.3, 900],
      [-113.6, 53.3, -100],
      [-113.6, 53.32, -100],
    ]);
    expect(st37Simplify3d(line.slice(0, 2), 2)).toEqual(line.slice(0, 2));
  });
});

describe('st37FormationLicences', () => {
  const csv = [
    LICENCE_HEADER,
    licenceLine('0999001', 'ISSUED', 'DUVERNAY FM'),
    licenceLine('0999002', 'CANCELLED', 'DUVERNAY FM'),
    // Only passes through the Duvernay: aimed elsewhere.
    licenceLine('0999003', 'ISSUED', 'SPARKY MBR'),
    licenceLine('0999004', 'Amended', 'DUVERNAY FM', ''),
    '',
  ].join('\r\n');
  const duvernay = ST37_FORMATIONS.duvernay;
  if (!duvernay) throw new Error('no Duvernay');

  it('keeps the licences aimed at the formation, but for the cancelled ones', () => {
    const licences = st37FormationLicences(csv, duvernay);
    expect([...licences.keys()]).toEqual(['0999001', '0999004']);
    expect(licences.get('0999001')).toEqual({
      licenceDate: '2026-11-19',
      operation: 'Horizontal',
      formation: 'Duvernay Fm',
      depthM: 5300,
    });
    expect(licences.get('0999004')?.depthM).toBeNull();
  });

  it('refuses a file that is not the one expected', () => {
    expect(() => st37FormationLicences('a,b\n1,2', duvernay)).toThrow(/no LicenceType column/);
  });

  it('reads quoted fields', () => {
    expect(st37CsvFields('a,"b, ""c""",d')).toEqual(['a', 'b, "c"', 'd']);
  });
});

describe('planned bottom holes', () => {
  it('reads the legal subdivision in a UWI', () => {
    expect(st37UwiLsd('00/01-29-049-26W4/0')).toEqual({
      meridian: 4,
      range: 26,
      township: 49,
      section: 29,
      lsd: 1,
    });
    expect(st37UwiLsd('00/17-29-049-26W4/0')).toBeNull();
    expect(st37UwiLsd('bad')).toBeNull();
  });

  // A subdivision about 400 m square, 1.3 km north of the surface hole, as the grid answers.
  const grid = {
    features: [
      {
        properties: { M: 4, RGE: 26, TWP: 49, SEC: 29, LS: 1 },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-113.603, 53.31],
              [-113.597, 53.31],
              [-113.597, 53.314],
              [-113.603, 53.314],
              [-113.603, 53.31],
            ],
          ],
        },
      },
    ],
  };

  it("finds the centre of each subdivision in the grid's answer", () => {
    expect(st37LsdCentres(grid).get('4-26-49-29-1')).toEqual([-113.6, 53.312]);
    expect(() => st37LsdCentres({})).toThrow(/malformed/);
  });

  it('plans a licensed well with no path, from its licence, and no other', () => {
    const LICENSED = '00/01-29-049-26W4/0';
    const VERTICAL = '02/01-29-049-26W4/0';
    const DRILLED = '03/01-29-049-26W4/0';
    const undrilled = { Spud_Date: null, Final_Drill_Date: null };
    const { wells } = buildSt37Wells(
      {
        surface: [surface('0999001', -113.6, 53.3), surface('0999005', -113.6, 53.3)],
        bottom: [
          bottom(LICENSED, '0999001', -113.6, 53.3, undrilled),
          bottom(VERTICAL, '0999005', -113.6, 53.3, undrilled),
          bottom(DRILLED, '0999001', -113.6, 53.312),
        ],
        strings: [],
        paths: [],
      },
      AREA,
      new Map([
        [
          '0999001',
          {
            licenceDate: '2026-11-19',
            operation: 'Horizontal',
            formation: 'Duvernay Fm',
            depthM: 5300,
          },
        ],
        ['0999005', { licenceDate: null, operation: 'Vertical', formation: null, depthM: null }],
      ]),
    );
    expect(wells.map((w) => w.statusClass)).toEqual(['licensed', 'licensed', 'awaiting']);
    expect(wells[0]).toMatchObject({
      licenceDate: '2026-11-19',
      plannedOperation: 'Horizontal',
      plannedFormation: 'Duvernay Fm',
      plannedDepthM: 5300,
      plannedBottom: null,
    });

    expect(st37PlanBottoms(wells, st37LsdCentres(grid))).toBe(1);
    expect(wells.map((w) => w.plannedBottom)).toEqual([[-113.6, 53.312], null, null]);
    // A subdivision the grid did not find, or one at the surface hole, plans nothing.
    for (const w of wells) w.plannedBottom = null;
    expect(st37PlanBottoms(wells, new Map())).toBe(0);
    expect(st37PlanBottoms(wells, new Map([['4-26-49-29-1', [-113.6, 53.3005]]]))).toBe(0);
  });
});

// F-365-2: a record that cannot be read refuses the load, named by layer, position and reason.
describe('buildSt37Wells: records it cannot read', () => {
  const A = '00/06-12-053-13W4/0';
  const B = '00/07-12-053-13W4/0';
  const clean = () => ({
    surface: [surface('0900001', -113.5, 53.5), surface('0900002', -113.4, 53.5)],
    bottom: [bottom(A, '0900001', -113.5, 53.51), bottom(B, '0900002', -113.4, 53.51)],
    strings: [string(A, '11'), string(A, '2'), string(B, '1')],
    paths: [
      path(A, [
        [-113.5, 53.5],
        [-113.5, 53.51],
      ]),
      // A vertical well: one point, readable.
      path(B, [
        [-113.4, 53.5],
        [-113.4, 53.5],
      ]),
    ],
  });
  const refusedFor = (change: (l: ReturnType<typeof clean>) => void) => {
    const layers = clean();
    change(layers);
    return buildSt37Wells(layers, AREA).refused;
  };

  it('reads a clean set, a vertical path and the same surface point twice included', () => {
    const layers = clean();
    layers.surface.push(surface('0900001', -113.5, 53.5));
    const { wells, refused } = buildSt37Wells(layers, AREA);
    expect(refused).toEqual([]);
    expect(wells.map((w) => w.uwi)).toEqual([A, B]);
    expect(wells[1]?.path).toBeNull();
  });

  it('refuses a bottom hole without a UWI in the form, a licence or a point', () => {
    expect(refusedFor((l) => l.bottom.push(bottom('bad', '0900003', -113.5, 53.5)))).toEqual([
      { layer: 'bottom', record: 3, reason: 'uwi' },
    ]);
    const C = '00/08-12-053-13W4/0';
    expect(refusedFor((l) => l.bottom.push(bottom(C, '', -113.5, 53.5)))).toEqual([
      { layer: 'bottom', record: 3, reason: 'licence' },
    ]);
    expect(refusedFor((l) => l.bottom.push(bottom(C, '09-0001', -113.5, 53.5)))).toEqual([
      { layer: 'bottom', record: 3, reason: 'licence' },
    ]);
    expect(
      refusedFor((l) => l.bottom.unshift({ ...bottom(C, '0900003', -100, 40), geometry: null })),
    ).toEqual([{ layer: 'bottom', record: 1, reason: 'point' }]);
  });

  it('refuses a UWI given twice, even outside the area', () => {
    const far = '00/01-01-001-01W4/0';
    expect(
      refusedFor((l) => {
        l.bottom.push(bottom(far, '0900009', -110.5, 49.1));
        l.bottom.push(bottom(far, '0900009', -110.5, 49.1));
      }),
    ).toEqual([{ layer: 'bottom', record: 4, reason: 'repeated' }]);
    expect(refusedFor((l) => l.bottom.push(bottom(A, '0900001', -113.5, 53.51)))).toEqual([
      { layer: 'bottom', record: 3, reason: 'repeated' },
    ]);
  });

  it('refuses a surface hole without a licence or a point, or with a second point', () => {
    expect(refusedFor((l) => l.surface.push(surface(' ', -113.5, 53.5)))).toEqual([
      { layer: 'surface', record: 3, reason: 'licence' },
    ]);
    expect(
      refusedFor((l) => l.surface.push({ ...surface('0900003', -130, 53.5), geometry: null })),
    ).toEqual([{ layer: 'surface', record: 3, reason: 'point' }]);
    expect(refusedFor((l) => l.surface.push(surface('0900001', -113.51, 53.5)))).toEqual([
      { layer: 'surface', record: 3, reason: 'differs' },
    ]);
  });

  it('refuses a path without a UWI, a readable line, or given twice', () => {
    const line = [
      [-113.5, 53.5],
      [-113.5, 53.51],
    ];
    for (const uwi of ['', '00/08-12-053-13W4/0X', '0081205313W40']) {
      expect(
        refusedFor((l) => l.paths.push(path(uwi, line))),
        uwi,
      ).toEqual([{ layer: 'path', record: 3, reason: 'uwi' }]);
    }
    const C = '00/08-12-053-13W4/0';
    for (const geometry of [
      null,
      { type: 'Point', coordinates: [-113.5, 53.5] },
      { type: 'MultiLineString', coordinates: [] },
      { type: 'LineString', coordinates: [] },
      { type: 'LineString', coordinates: [[-113.5, 53.5]] },
      {
        type: 'MultiLineString',
        coordinates: [
          [
            [-113.5, 53.5],
            [-113.5, 53.6],
          ],
          [[-113.5, 53.6]],
        ],
      },
      { type: 'MultiLineString', coordinates: [[[-113.5, 'x']]] },
      {
        type: 'LineString',
        coordinates: [
          [-113.5, 53.5],
          [-100, 53.5],
        ],
      },
    ]) {
      expect(
        refusedFor((l) => l.paths.push({ properties: { UWI_Label: C }, geometry })),
        JSON.stringify(geometry),
      ).toEqual([{ layer: 'path', record: 3, reason: 'line' }]);
    }
    expect(
      refusedFor((l) =>
        l.paths.push(
          path(A, [
            [-113.5, 53.5],
            [-113.5, 53.52],
          ]),
        ),
      ),
    ).toEqual([{ layer: 'path', record: 3, reason: 'repeated' }]);
  });

  it('refuses a production string without a UWI', () => {
    for (const uwi of ['  ', `${A}X`, '0061205313W40']) {
      expect(
        refusedFor((l) => l.strings.unshift(string(uwi, '11'))),
        uwi,
      ).toEqual([{ layer: 'string', record: 1, reason: 'uwi' }]);
    }
  });

  it('lists every refusal, from each layer', () => {
    expect(
      refusedFor((l) => {
        l.strings.push(string('', '11'));
        l.bottom.push(bottom('bad', '0900003', -113.5, 53.5));
        l.surface.push(surface('', -113.5, 53.5));
      }).map((r) => r.layer),
    ).toEqual(['surface', 'string', 'bottom']);
  });

  it('makes a ground elevation given two ways unknown, in either order (R1-01)', () => {
    const at = (ground: number | null) => ({
      ...surface('0900001', -113.5, 53.5),
      properties: {
        ...surface('0900001', -113.5, 53.5).properties,
        ...(ground === null ? {} : { Ground_Elevation: ground }),
      },
    });
    const groundOf = (records: St37Feature[]) => {
      const layers = clean();
      layers.surface.splice(0, 1, ...records);
      const { wells, refused } = buildSt37Wells(layers, AREA);
      expect(refused).toEqual([]);
      return wells[0]?.groundElevationM;
    };
    expect(groundOf([at(800), at(900)])).toBeNull();
    expect(groundOf([at(900), at(800)])).toBeNull();
    expect(groundOf([at(800), at(null)])).toBe(800);
    expect(groundOf([at(null), at(800)])).toBe(800);
    expect(groundOf([at(800), at(800)])).toBe(800);
  });

  it('makes a value longer than its column unknown, never cut', () => {
    const layers = clean();
    layers.bottom[0] = bottom(A, '0900001', -113.5, 53.51, {
      Well_Name: 'X'.repeat(61),
      Licensee: 'Y'.repeat(101),
    });
    const { wells, refused } = buildSt37Wells(layers, AREA);
    expect(refused).toEqual([]);
    expect(wells[0]?.wellName).toBeNull();
    expect(wells[0]?.licensee).toBeNull();
    layers.bottom[0] = bottom(A, '0900001', -113.5, 53.51, { Well_Name: 'X'.repeat(60) });
    expect(buildSt37Wells(layers, AREA).wells[0]?.wellName).toBe('X'.repeat(60));
  });
});

// F-378: a kelly bushing or ground elevation of 0 is the AER's "not given" (the owner,
// 2026-12-02); made-up wells.
describe('buildSt37Wells: an elevation of 0 is not given (F-378)', () => {
  const W = '00/06-12-053-13W4/0';
  const surfaceAt = (ground?: unknown): St37Feature => ({
    ...surface('0900001', -113.5, 53.5),
    properties: {
      ...surface('0900001', -113.5, 53.5).properties,
      ...(ground === undefined ? {} : { Ground_Elevation: ground }),
    },
  });
  const pathOf = (kb: unknown, z = 0): St37Feature => ({
    properties: { UWI_Label: W, Kelly_Bushing_Elevation: kb },
    geometry: {
      type: 'MultiLineString',
      coordinates: [
        [
          [-113.5, 53.5, 820],
          [-113.5, 53.505, z],
          [-113.5, 53.51, -300],
        ],
      ],
    },
  });
  const well = (layers: {
    surface?: St37Feature[];
    paths?: St37Feature[];
    bottom?: Record<string, unknown>;
  }) => {
    const { wells, refused } = buildSt37Wells(
      {
        surface: layers.surface ?? [surfaceAt()],
        bottom: [bottom(W, '0900001', -113.5, 53.51, layers.bottom ?? {})],
        strings: [],
        paths: layers.paths ?? [],
      },
      AREA,
    );
    expect(refused).toEqual([]);
    const w = wells[0];
    if (!w) throw new Error('no well');
    return w;
  };

  it('stores 0, or what rounds to 0, as unknown when nothing else gives one', () => {
    for (const zero of [0, 0.04, -0.04]) {
      const w = well({ bottom: { Kelly_Bushing_Elevation: zero, Ground_Elevation: zero } });
      expect(w.kbElevationM).toBeNull();
      expect(w.groundElevationM).toBeNull();
    }
    const kept = well({ bottom: { Kelly_Bushing_Elevation: 0.05, Ground_Elevation: 812.34 } });
    expect(kept.kbElevationM).toBe(0.1);
    expect(kept.groundElevationM).toBe(812.3);
  });

  it("falls back to the surface hole's ground and the path's KB, never to 0", () => {
    const w = well({
      bottom: { Kelly_Bushing_Elevation: 0, Ground_Elevation: 0 },
      surface: [surfaceAt(812.3)],
      paths: [pathOf(820.1)],
    });
    expect(w.groundElevationM).toBe(812.3);
    expect(w.kbElevationM).toBe(820.1);
    const none = well({
      bottom: { Kelly_Bushing_Elevation: 0, Ground_Elevation: 0 },
      surface: [surfaceAt(0)],
      paths: [pathOf(0)],
    });
    expect(none.groundElevationM).toBeNull();
    expect(none.kbElevationM).toBeNull();
  });

  it('reads a surface record of 0 beside one of 812.3 as 812.3, in either order', () => {
    for (const records of [
      [surfaceAt(0), surfaceAt(812.3)],
      [surfaceAt(812.3), surfaceAt(0)],
    ]) {
      expect(well({ surface: records }).groundElevationM).toBe(812.3);
    }
  });

  it('keeps a point of the drilled path at sea level', () => {
    const w = well({ paths: [pathOf(820.1, 0)] });
    expect(w.path3d?.some((p) => p[2] === 0)).toBe(true);
  });
});

// F-526: the AER's file of 2026-12-03 writes a production string's UWI without punctuation;
// made-up identifiers.
describe('st37Uwi: both forms of a UWI (F-526)', () => {
  it('reads the bare form in its own order, every part different', () => {
    expect(st37Uwi('0534131206027')).toBe('02/06-12-053-13W4/7');
    expect(st37Uwi('0715092811A03')).toBe('A0/11-28-071-09W5/3');
    expect(st37Uwi('1126013616AAB')).toBe('AA/16-36-112-01W6/B');
  });

  it('reads the punctuated form as it stands', () => {
    for (const uwi of ['02/06-12-053-13W4/7', 'A0/11-28-071-09W5/3', 'AA/16-36-112-01W6/B']) {
      expect(st37Uwi(uwi)).toBe(uwi);
    }
  });

  it('reads padding around either form, and nothing else added', () => {
    expect(st37Uwi(' 0534131206027  ')).toBe('02/06-12-053-13W4/7');
    expect(st37Uwi(' 02/06-12-053-13W4/7  ')).toBe('02/06-12-053-13W4/7');
  });

  it('reads the first and last of every range', () => {
    expect(st37Uwi('0014010101000')).toBe('00/01-01-001-01W4/0');
    expect(st37Uwi('1266343616000')).toBe('00/16-36-126-34W6/0');
  });

  it.each([
    ['12 characters', '053413120602'],
    ['14 characters', '05341312060270'],
    ['lower case', '0534131206a20'],
    ['a space inside', '053413 206027'],
    ['two parts with a space between', '0534131206 027'],
    ['a letter in the township', 'A534131206027'],
    ['a letter in the subdivision', '05341312A6027'],
    ['meridian 3', '0533131206027'],
    ['meridian 7', '0537131206027'],
    ['township 000', '0004131206027'],
    ['township 127', '1274131206027'],
    ['range 00', '0534001206027'],
    ['range 35', '0534351206027'],
    ['section 00', '0534130006027'],
    ['section 37', '0534133706027'],
    ['subdivision 00', '0534131200027'],
    ['subdivision 17', '0534131217027'],
    ["the punctuated form's order without its punctuation", '0006120531340'],
    ['part of the punctuation', '02/06120531347'],
    ['a W for the meridian', '0005312W40600'],
    ['nothing', ''],
    ['null', null],
    ['a number', 1266343616000],
  ])('refuses %s', (_, value) => {
    expect(st37Uwi(value)).toBeNull();
  });

  it('gives the same UWI from either form, for every section and subdivision', () => {
    const two = (n: number) => String(n).padStart(2, '0');
    for (let section = 1; section <= 36; section += 1) {
      for (let lsd = 1; lsd <= 16; lsd += 1) {
        const bare = `0875${two((section % 34) + 1)}${two(section)}${two(lsd)}C02`;
        const uwi = `C0/${two(lsd)}-${two(section)}-087-${two((section % 34) + 1)}W5/2`;
        expect(st37Uwi(bare)).toBe(uwi);
        expect(st37Uwi(uwi)).toBe(uwi);
      }
    }
  });
});

describe('buildSt37Wells: the layers join whichever form each is in (F-526)', () => {
  const A = '00/06-12-053-13W4/0';
  const A_BARE = '0534131206000';
  const B = 'A2/07-12-053-13W4/2';
  const B_BARE = '0534131207A22';
  const line = [
    [-113.5, 53.5],
    [-113.5, 53.51],
  ];
  const build = (a: string, b: string, where: { bottom?: string; path?: string } = {}) =>
    buildSt37Wells(
      {
        surface: [surface('0900001', -113.5, 53.5), surface('0900002', -113.4, 53.5)],
        bottom: [
          bottom(where.bottom ?? A, '0900001', -113.5, 53.51),
          bottom(B, '0900002', -113.4, 53.51),
        ],
        strings: [string(a, '11'), string(b, '01', 'GAS')],
        paths: [path(where.path ?? A, line)],
      },
      AREA,
    );

  it('gives the same wells from bare strings as from punctuated ones', () => {
    const { wells, refused } = build(A_BARE, B_BARE);
    expect(refused).toEqual([]);
    expect(wells.map((w) => [w.uwi, w.statusClass, w.statusFluid, w.poolCode])).toEqual([
      [A, 'producing', 'Crude oil', 336005],
      [B, 'suspended', 'Gas', 336005],
    ]);
    expect(wells).toEqual(build(A, B).wells);
  });

  it('joins a bare bottom hole and a bare path too, and keeps the punctuated UWI', () => {
    expect(build(A, B, { bottom: A_BARE, path: A_BARE })).toEqual(build(A, B));
  });

  it('refuses a malformed bare string by its position', () => {
    expect(build(A_BARE, '0534131217A22').refused).toEqual([
      { layer: 'string', record: 2, reason: 'uwi' },
    ]);
  });

  it('refuses one well given in both forms as repeated', () => {
    const { refused } = buildSt37Wells(
      {
        surface: [],
        bottom: [bottom(A, '0900001', -113.5, 53.51), bottom(A_BARE, '0900001', -113.5, 53.51)],
        strings: [],
        paths: [path(A_BARE, line), path(A, line)],
      },
      AREA,
    );
    expect(refused).toEqual([
      { layer: 'path', record: 2, reason: 'repeated' },
      { layer: 'bottom', record: 2, reason: 'repeated' },
    ]);
  });
});

// F-526: the same file writes the mode in words and the fluid as a code, the other way round
// from before; the AER's own tables give both.
describe('st37Mode and st37Fluid: both forms (F-526)', () => {
  it.each([
    ['0', 'Not Applicable', '00'],
    ['01', 'SUSPENDED', '01'],
    ['02', 'ABANDONED', '02'],
    ['03', 'ABANDONED ZONE', '03'],
    ['04', 'ABANDONED & RE-ENTERED', '04'],
    ['05', 'CAPPED', '05'],
    ['06', 'POTENTIAL', '06'],
    ['07', 'DRILLED AND CASED', '07'],
    ['08', 'JUNKED & ABANDONED', '08'],
    ['09', 'CLOSED', '09'],
    ['10', 'FLOWING', '10'],
    ['11', 'PUMPING', '11'],
    ['12', 'GAS LIFT', '12'],
    ['13', 'TESTING', '13'],
    ['14', 'ABANDONED & WHIPSTOCKED', '14'],
    ['15', 'DRILLING AND COMPLETING', '15'],
    ['16', 'TEST COMPLETED', '16'],
    ['17', 'PRESET', '17'],
  ])('reads the mode %s and %s alike', (code, description, mode) => {
    expect(st37Mode(code)).toBe(mode);
    expect(st37Mode(description)).toBe(mode);
    expect(st37Mode(`${description.toLowerCase()}          `)).toBe(mode);
  });

  it.each([
    ['0', 'Not Applicable'],
    ['1', 'CRUDE OIL'],
    ['2', 'GAS'],
    ['3', 'OIL'],
    ['4', 'GAS-WATER'],
    ['5', 'UNDESIGNATED'],
    ['6', 'WATER'],
    ['7', 'BRINE'],
    ['8', 'WASTE'],
    ['9', 'SOLVENT'],
    ['10', 'STEAM'],
    ['11', 'AIR'],
    ['12', 'SYNTHETIC CRUDE'],
    ['13', 'CARBON DIOXIDE'],
    ['14', 'POLYMER'],
    ['15', 'NITROGEN'],
    ['16', 'LIQUID PETROLEUM GAS'],
    ['17', 'CRUDE BITUMEN'],
    ['18', 'CONDENSATE'],
    ['19', 'OXYGEN'],
    ['20', 'ACID GAS'],
    ['22', 'COALBED METHANE-COALS&OTH LITH'],
    ['23', 'COALBED METHANE-COALS ONLY'],
    ['24', 'SHALE GAS&OTHER SOURCES'],
    ['25', 'SHALE GAS ONLY'],
    ['26', 'CBM&SHALE&OTHER SOURCES'],
    ['31', 'HELIUM'],
    ['50', 'ANHYDROUS AMMONIA'],
    ['51', 'CRUDE OIL/BIT'],
    ['52', 'NAPHTHA'],
    ['53', 'PROPANE'],
    ['54', 'BUTANES'],
    ['55', 'ETHANE'],
    ['56', 'ETHANE PLUS'],
    ['57', 'PENTANES PLUS'],
    ['58', 'DIESEL OIL'],
    ['59', 'ALKALINE WATER'],
    ['60', 'MICELLAR'],
    ['61', 'SKIM OIL'],
    ['62', 'SKIM EMULSION'],
    ['63', 'AMMONIUM NITRATE'],
    ['64', 'SOURCE WATER'],
    ['65', 'SAND'],
    ['66', 'ENTRAINED GAS'],
    ['98', 'MISCELLANEOUS'],
  ])('reads the fluid %s and %s alike', (code, description) => {
    expect(st37Fluid(code)).toBe(description);
    expect(st37Fluid(` ${description}     `)).toBe(description);
  });

  it('reads a one-digit code with or without its zero', () => {
    expect(st37Mode('1')).toBe('01');
    expect(st37Fluid('01')).toBe('CRUDE OIL');
  });

  it.each([
    ['FLOWIN'],
    ['FLOWING WELL'],
    ['CRUDE OIL'],
    ['18'],
    ['99'],
    ['011'],
    ['1.0'],
    ['-1'],
    [''],
    ['  '],
    [11],
    [null],
    [undefined],
  ])('refuses %j as a mode', (value) => {
    expect(st37Mode(value)).toBeNull();
  });

  it.each([
    ['CRUDE'],
    ['FLOWING'],
    ['CR-OIL'],
    ['21'],
    ['27'],
    ['99'],
    ['001'],
    [''],
    ['  '],
    [1],
    [null],
    [undefined],
  ])('refuses %j as a fluid', (value) => {
    expect(st37Fluid(value)).toBeNull();
  });
});

describe("buildSt37Wells: a string's mode and fluid (F-526)", () => {
  const A = '00/06-12-053-13W4/0';
  const B = '00/07-12-053-13W4/0';
  const C = '00/08-12-053-13W4/0';
  const build = (strings: St37Feature[]) =>
    buildSt37Wells(
      {
        surface: [],
        bottom: [
          bottom(A, '0900001', -113.5, 53.51),
          bottom(B, '0900002', -113.4, 53.51),
          bottom(C, '0900003', -113.3, 53.51),
        ],
        strings,
        paths: [],
      },
      AREA,
    );

  it('gives the same wells from the new edition as from the older ones', () => {
    const older = build([
      string(A, '11'),
      string(B, '01', 'SHALE GAS&OTHER SOURCES'),
      string(C, '07', 'Not Applicable'),
    ]);
    const newer = build([
      string('0534131206000', 'PUMPING             ', '1'),
      string('0534131207000', 'SUSPENDED           ', '24'),
      string('0534131208000', 'DRILLED AND CASED', '0'),
    ]);
    expect(newer).toEqual(older);
    expect(newer.refused).toEqual([]);
    expect(newer.wells.map((w) => [w.statusClass, w.statusMode, w.statusFluid])).toEqual([
      ['producing', '11', 'Crude oil'],
      ['suspended', '01', 'Shale gas&other sources'],
      ['awaiting', '07', null],
    ]);
  });

  it('refuses a string whose mode or fluid is in neither form, or missing', () => {
    const without = (key: string): St37Feature => {
      const s = string(A, '11');
      return {
        ...s,
        properties: Object.fromEntries(
          Object.entries(s.properties ?? {}).filter(([k]) => k !== key),
        ),
      };
    };
    expect(
      build([
        string(A, '99'),
        string(A, '11', 'MYSTERY'),
        string(A, '  '),
        string(A, '11', ''),
        without('Status_Mode'),
        without('Status_Fluid'),
        string('bad', '99', 'MYSTERY'),
      ]).refused.map((x) => [x.record, x.reason]),
    ).toEqual([
      [1, 'mode'],
      [2, 'fluid'],
      [3, 'mode'],
      [4, 'fluid'],
      [5, 'mode'],
      [6, 'fluid'],
      [7, 'uwi'],
    ]);
  });
});

// F-526-R1-01: each production string has its own UWI, which differs from its well's in the
// event; the well is named by the string's Well_UWI.
describe("buildSt37Wells: a well's several production strings (F-526)", () => {
  const WELL = '00/06-12-053-13W4/0';
  const OWN = '0534131206000';
  const SECOND = '0534131206002';
  const of = (
    uwi: string,
    well: unknown,
    { mode = 'PUMPING', fluid = '1', pool = 336005 } = {},
  ): St37Feature => {
    const s = string(uwi, mode, fluid);
    return { ...s, properties: { ...s.properties, Well_UWI: well, Pool_Code: pool } };
  };
  const build = (strings: St37Feature[]) =>
    buildSt37Wells(
      { surface: [], bottom: [bottom(WELL, '0900001', -113.5, 53.51)], strings, paths: [] },
      AREA,
    );
  const bothWays = (strings: St37Feature[]) =>
    [strings, [...strings].reverse()].map((list) => {
      const { wells, refused } = build(list);
      expect(refused).toEqual([]);
      const w = wells[0];
      return [w?.statusClass, w?.statusFluid, w?.poolCode];
    });

  it('gives no pool to a well whose strings name different pools, in either order', () => {
    const strings = [of(OWN, OWN), of(SECOND, OWN, { pool: 336006 })];
    for (const well of bothWays(strings)) expect(well).toEqual(['producing', 'Crude oil', null]);
  });

  it("takes the well's own string among equals, in either order", () => {
    const strings = [of(SECOND, OWN, { fluid: '2' }), of(OWN, OWN)];
    for (const well of bothWays(strings)) expect(well).toEqual(['producing', 'Crude oil', 336005]);
  });

  it('takes the most active string, the own one or not, in either order', () => {
    const strings = [of(OWN, OWN, { mode: 'SUSPENDED' }), of(SECOND, OWN, { fluid: '2' })];
    for (const well of bothWays(strings)) expect(well).toEqual(['producing', 'Gas', 336005]);
  });

  it('reads Well_UWI in both forms, and a string without one by its own UWI', () => {
    expect(build([of(SECOND, WELL)]).wells[0]?.statusClass).toBe('producing');
    for (const none of [null, undefined]) {
      expect(build([of(OWN, none)]).wells[0]?.statusClass).toBe('producing');
    }
  });

  it('refuses a Well_UWI that cannot be read', () => {
    for (const bad of ['', '0534131217000', 534131206000]) {
      expect(build([of(OWN, bad)]).refused).toEqual([
        { layer: 'string', record: 1, reason: 'uwi' },
      ]);
    }
  });
});
