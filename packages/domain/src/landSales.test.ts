import { describe, expect, it } from 'vitest';

import {
  landKeyPart,
  landKeysTownship,
  landKeyText,
  landKeyTownship,
  parseSaleNotice,
  parseSaleResults,
  placeParcel,
  placedByCorners,
  readSectionGeometry,
  readSectionOutline,
  saleDocumentLinks,
  saleDocumentPath,
  sectionCorners,
  sectionKey,
  sectionPartRing,
  surfaceAccess,
  type SectionCorners,
  type SectionInventory,
  type SectionOutline,
  type SectionSubdivided,
} from './landSales';

// Crown land sales (F-242). Made-up parcels, buyers and prices only.

describe('landKeyPart', () => {
  it('reads a whole section, a legal subdivision, a quarter and a half', () => {
    expect(landKeyPart('41203424')).toEqual({
      meridian: 4,
      range: 12,
      township: 34,
      section: 24,
      rect: [0, 0, 1, 1],
      lsd: null,
      part: '',
    });
    expect(landKeyPart('4140133301SW')).toMatchObject({ lsd: 1, part: 'SW' });
    expect(landKeyPart('41203424NE')).toMatchObject({ lsd: null, part: 'NE' });
    expect(landKeyPart('40303921SW')?.rect).toEqual([0, 0, 0.5, 0.5]);
    expect(landKeyPart('40303921NE')?.rect).toEqual([0.5, 0.5, 1, 1]);
    expect(landKeyPart('41400717S')?.rect).toEqual([0, 0, 1, 0.5]);
    expect(landKeyPart('41202620E')?.rect).toEqual([0.5, 0, 1, 1]);
  });

  it('places the sixteen legal subdivisions from the south-east, back and forth', () => {
    expect(landKeyPart('4140133301')?.rect).toEqual([0.75, 0, 1, 0.25]);
    expect(landKeyPart('4140133304')?.rect).toEqual([0, 0, 0.25, 0.25]);
    expect(landKeyPart('4140133305')?.rect).toEqual([0, 0.25, 0.25, 0.5]);
    expect(landKeyPart('4140133308')?.rect).toEqual([0.75, 0.25, 1, 0.5]);
    expect(landKeyPart('4140133313')?.rect).toEqual([0, 0.75, 0.25, 1]);
    expect(landKeyPart('4140133316')?.rect).toEqual([0.75, 0.75, 1, 1]);
  });

  it('reads a quarter or a half of a legal subdivision', () => {
    expect(landKeyPart('4060361514NW')?.rect).toEqual([0.25, 0.875, 0.375, 1]);
    expect(landKeyPart('4060361513S')?.rect).toEqual([0, 0.75, 0.25, 0.875]);
  });

  it('refuses what is not a land key', () => {
    for (const key of ['', '4120342', '31203424', '41203437', '4140133317', '41203424XX']) {
      expect(landKeyPart(key), key).toBeNull();
    }
  });
});

const SQUARE: SectionCorners = [
  [-116, 54],
  [-115.975, 54],
  [-115.975, 54.0145],
  [-116, 54.0145],
];

describe('sectionCorners and sectionPartRing', () => {
  it('finds the four corners of a section, whatever point its outline starts at', () => {
    const ring = [
      [-115.975, 54.0145],
      [-116, 54.0145],
      [-116, 54.007],
      [-116, 54],
      [-115.975, 54],
      [-115.975, 54.0145],
    ];
    expect(sectionCorners(ring)).toEqual(SQUARE);
    expect(sectionCorners([[1, 2]])).toBeNull();
    expect(sectionCorners('x')).toBeNull();
  });

  it('draws a part of a section as a closed ring', () => {
    expect(sectionPartRing(SQUARE, [0, 0, 0.5, 0.5])).toEqual([
      [-116, 54],
      [-115.9875, 54],
      [-115.9875, 54.00725],
      [-116, 54.00725],
      [-116, 54],
    ]);
  });
});

describe('readSectionGeometry (F-363)', () => {
  const ring = [
    [-115.975, 54.0145],
    [-116, 54.0145],
    [-116, 54],
    [-115.975, 54],
    [-115.975, 54.0145],
  ];
  const hole = [
    [-115.99, 54.005],
    [-115.98, 54.005],
    [-115.98, 54.01],
    [-115.99, 54.005],
  ];

  it('reads a polygon, and a multipolygon of one piece, by its ring', () => {
    expect(readSectionGeometry({ type: 'Polygon', coordinates: [ring] })).toEqual(SQUARE);
    expect(readSectionGeometry({ type: 'MultiPolygon', coordinates: [[ring]] })).toEqual(SQUARE);
  });

  it('does not read an outline with land cut out of it (F-363-R1-01)', () => {
    expect(readSectionGeometry({ type: 'Polygon', coordinates: [ring, hole] })).toBe('holes');
    expect(readSectionGeometry({ type: 'MultiPolygon', coordinates: [[ring, hole]] })).toBe(
      'holes',
    );
  });

  it('does not read an outline whose four corners enclose no area (F-363-R1-02)', () => {
    // A narrow diagonal outline: its south-west and south-east corners are one point, and its
    // north-east and north-west another, though the outline itself encloses some area.
    const narrow = [
      [-116, 54],
      [-115.9, 54.1],
      [-115.9505, 54.0505],
      [-116, 54],
    ];
    expect(readSectionGeometry({ type: 'Polygon', coordinates: [narrow] })).toBe('no-area');
  });

  it('does not read a section in several pieces (F-363-D1-01)', () => {
    const west: [number, number][] = [
      [-116, 54],
      [-115.998, 54],
      [-115.998, 54.0145],
      [-116, 54.0145],
      [-116, 54],
    ];
    const east = west.map(([x, y]) => [x + 0.023, y]);
    expect(readSectionGeometry({ type: 'MultiPolygon', coordinates: [[west], [east]] })).toBe(
      'pieces',
    );
  });

  it('does not read a ring enclosing no area: open, one point, a line (F-363-D1-02)', () => {
    const point = [-116, 54];
    expect(
      readSectionGeometry({ type: 'Polygon', coordinates: [[point, point, point, point]] }),
    ).toBe('no-area');
    expect(readSectionGeometry({ type: 'Polygon', coordinates: [ring.slice(0, 4)] })).toBe(
      'no-area',
    );
    const line = [
      [-116, 54],
      [-115.99, 54.00001],
      [-115.98, 54.00002],
      [-116, 54],
    ];
    expect(readSectionGeometry({ type: 'Polygon', coordinates: [line] })).toBe('no-area');
  });

  it('reads nothing else', () => {
    for (const geometry of [
      null,
      'x',
      {},
      { type: 'Point', coordinates: [-116, 54] },
      { type: 'Polygon' },
      { type: 'Polygon', coordinates: [] },
      { type: 'MultiPolygon', coordinates: [] },
      {
        type: 'Polygon',
        coordinates: [
          [
            [-116, 54],
            [-115.975, '54'],
            [-115.975, 54.0145],
            [-116, 54],
          ],
        ],
      },
      {
        type: 'Polygon',
        coordinates: [
          [
            [-116, 54],
            [Number.NaN, 54],
            [-115.975, 54.0145],
            [-116, 54],
          ],
        ],
      },
      { type: 'Polygon', coordinates: [[[-116, 54], [-115.975], [-115.975, 54.0145], [-116, 54]]] },
    ]) {
      expect(readSectionGeometry(geometry)).toBe('not-readable');
    }
  });
});

const NOTICE = `<?xml version="1.0" encoding="utf-8"?>
<PublicOfferingNotice xmlns="http://tempuri.org/PON.xsd">
  <MineralType>PETROLEUM AND NATURAL GAS</MineralType>
  <SaleDate>2026-12-02</SaleDate>
  <Schedule>
    <ContractType>LEASE</ContractType>
    <Region>
      <Name>PLAINS</Name>
      <Contract>
        <ContractNo>A0001</ContractNo>
        <Hectares>320</Hectares>
        <RestrictionCodeApplies>SHA009801</RestrictionCodeApplies>
        <Tract>
          <TractNo>0</TractNo>
          <LandDescription>
            <Land><LandKey>41203424</LandKey><Portion></Portion><MetesBoundsIndicator></MetesBoundsIndicator><MetesBounds></MetesBounds></Land>
            <Land><LandKey>40303921SW</LandKey><Portion></Portion><MetesBoundsIndicator>P</MetesBoundsIndicator><MetesBounds></MetesBounds></Land>
          </LandDescription>
          <ZoneDescription>
            <Line><Substance>PETROLEUM AND NATURAL GAS</Substance><Qualifier>BELOW THE BASE OF THE</Qualifier><ZoneName>EXAMPLE FM</ZoneName><DRRZDCode>D00013</DRRZDCode></Line>
            <Line><Qualifier>TO</Qualifier><ZoneName>BASEMENT</ZoneName></Line>
          </ZoneDescription>
        </Tract>
      </Contract>
    </Region>
  </Schedule>
  <Schedule>
    <ContractType>LICENCE</ContractType>
    <Region>
      <Name>NORTHERN</Name>
      <Contract>
        <ContractNo>B0018</ContractNo>
        <Hectares>139.28</Hectares>
        <Tract>
          <LandDescription>
            <Land><LandKey>50603419</LandKey><Portion></Portion><MetesBoundsIndicator></MetesBoundsIndicator><MetesBounds></MetesBounds></Land>
          </LandDescription>
          <ZoneDescription>
            <Line><Substance>PETROLEUM AND NATURAL GAS</Substance><Qualifier>IN THE</Qualifier><ZoneName>EXAMPLE &amp; SAMPLE FM</ZoneName></Line>
          </ZoneDescription>
        </Tract>
      </Contract>
    </Region>
  </Schedule>
  <AddendaAndContacts>
    <RestrictionDetail><AppliesTo><ContractType>LICENCE</ContractType><ContractNo>B0018</ContractNo>
      <RestrictionLandDescription><RestrictionLand><LandKey>50603419</LandKey></RestrictionLand></RestrictionLandDescription>
    </AppliesTo></RestrictionDetail>
  </AddendaAndContacts>
</PublicOfferingNotice>`;

describe('parseSaleNotice', () => {
  it('keeps each clause of the rights whole, once, over a contract of several tracts', () => {
    const line = (substance: string | null, qualifier: string, zone: string) =>
      `<Line>${substance ? `<Substance>${substance}</Substance>` : ''}<Qualifier>${qualifier}</Qualifier><ZoneName>${zone}</ZoneName></Line>`;
    const png = 'PETROLEUM AND NATURAL GAS';
    const tract = (lines: string) =>
      `<Tract><LandDescription><Land><LandKey>41203424</LandKey></Land></LandDescription><ZoneDescription>${lines}</ZoneDescription></Tract>`;
    const xml = NOTICE.replace(
      /<Contract>[\s\S]*?<\/Contract>/,
      `<Contract><ContractNo>A0001</ContractNo><Hectares>64</Hectares>${tract(
        line(png, 'FROM', 'SURFACE') + line(null, 'TO', 'BASEMENT'),
      )}${tract(
        line(png, 'FROM', 'SURFACE') + line(null, 'TO THE BASE OF THE', 'EXAMPLE FM'),
      )}${tract(line(png, 'FROM', 'SURFACE') + line(null, 'TO', 'BASEMENT'))}</Contract>`,
    );
    expect(parseSaleNotice(xml)?.parcels[0]?.zone).toBe(
      `${png} FROM SURFACE TO BASEMENT ${png} FROM SURFACE TO THE BASE OF THE EXAMPLE FM`,
    );
  });

  it('keeps the rights tract by tract as written, a wording once (F-276)', () => {
    const line = (substance: string | null, qualifier: string, zone: string, excepting = false) =>
      `<Line>${excepting ? '<Excepting>EXCEPTING</Excepting>' : ''}${substance ? `<Substance>${substance}</Substance>` : ''}<Qualifier>${qualifier}</Qualifier><ZoneName>${zone}</ZoneName></Line>`;
    const png = 'PETROLEUM AND NATURAL GAS';
    const tract = (lines: string) =>
      `<Tract><LandDescription><Land><LandKey>41203424</LandKey></Land></LandDescription><ZoneDescription>${lines}</ZoneDescription></Tract>`;
    const deep = line(png, 'BELOW THE BASE OF THE', 'EXAMPLE GRP') + line(null, 'TO', 'BASEMENT');
    const xml = NOTICE.replace(
      /<Contract>[\s\S]*?<\/Contract>/,
      `<Contract><ContractNo>A0001</ContractNo><Hectares>64</Hectares>${tract(
        // Two intervals in one tract: one entry, a line of the notice a part of it.
        line(png, 'FROM', 'SURFACE') + line(null, 'TO THE TOP OF THE', 'SAMPLE FM') + deep,
      )}${tract(deep)}${tract(
        // The notice leaves an empty line between two substances: not a part.
        line('NATURAL GAS', 'IN THE', 'SAMPLE FM') + line(null, ' ', ' ') + deep,
      )}${tract(deep)}${tract(deep + line(png, 'IN THE', 'OTHER FM', true))}</Contract>`,
    );
    expect(parseSaleNotice(xml)?.parcels[0]?.tractRights).toEqual([
      `${png} FROM SURFACE; TO THE TOP OF THE SAMPLE FM; ${png} BELOW THE BASE OF THE EXAMPLE GRP; TO BASEMENT`,
      `${png} BELOW THE BASE OF THE EXAMPLE GRP; TO BASEMENT`,
      `NATURAL GAS IN THE SAMPLE FM; ${png} BELOW THE BASE OF THE EXAMPLE GRP; TO BASEMENT`,
      // What a tract excepts keeps its word.
      `${png} BELOW THE BASE OF THE EXAMPLE GRP; TO BASEMENT; EXCEPTING ${png} IN THE OTHER FM`,
    ]);
  });

  it('keeps as many whole tract wordings as fit (F-276)', () => {
    const tract = (n: number) =>
      `<Tract><LandDescription><Land><LandKey>41203424</LandKey></Land></LandDescription><ZoneDescription><Line><Substance>PETROLEUM AND NATURAL GAS</Substance><Qualifier>IN THE</Qualifier><ZoneName>${'EXAMPLE '.repeat(20)}${String(n)} FM</ZoneName></Line></ZoneDescription></Tract>`;
    const xml = NOTICE.replace(
      /<Contract>[\s\S]*?<\/Contract>/,
      `<Contract><ContractNo>A0001</ContractNo><Hectares>64</Hectares>${Array.from(
        { length: 60 },
        (_, n) => tract(n),
      ).join('')}</Contract>`,
    );
    const kept = parseSaleNotice(xml)?.parcels[0]?.tractRights ?? [];
    expect(kept.length).toBeGreaterThan(10);
    expect(kept.length).toBeLessThan(40);
    expect(kept.join('').length).toBeLessThanOrEqual(4000);
    expect(kept.every((wording) => wording.endsWith(' FM'))).toBe(true);
  });

  it('reads what each restriction means and the land it covers, and never the contacts (F-555)', () => {
    const land = (key: string, portion = '') =>
      `<RestrictionLand><LandKey>${key}</LandKey><Portion></Portion><MetesBoundsIndicator>${portion}</MetesBoundsIndicator></RestrictionLand>`;
    const detail = (
      code: string,
      says: string,
      lands: string,
      access = 'SURFACE ACCESS IS NOT PERMITTED',
    ) =>
      `<RestrictionDetail><RestrictionCode>${code}</RestrictionCode>
        <AppliesTo><ContractNo>A0001</ContractNo><RestrictionLandDescription>${lands}</RestrictionLandDescription></AppliesTo>
        <RestrictionDescription>${says}</RestrictionDescription><SurfaceAccess>${access}</SurfaceAccess>
        <Contact><ContactName>EXAMPLE PERSON</ContactName></Contact></RestrictionDetail>`;
    const read = (...details: string[]) =>
      parseSaleNotice(
        `${NOTICE.split('<AddendaAndContacts>')[0] ?? ''}<AddendaAndContacts>${details.join('')}</AddendaAndContacts>`,
      );
    const whole = land('41203424') + land('41203424') + land('40303921SW', 'P');
    const sale = read(detail('SHA009801', 'WITHIN AN\n  EXAMPLE &amp; SAMPLE AREA.', whole));
    expect([...(sale?.conditions.values() ?? [])]).toEqual([
      {
        code: 'SHA009801',
        says: 'WITHIN AN EXAMPLE & SAMPLE AREA.',
        access: 'SURFACE ACCESS IS NOT PERMITTED',
      },
    ]);
    expect(sale?.parcels[0]?.conditionLands.get('SHA009801')).toEqual({
      land: ['41203424'],
      part: ['40303921SW'],
    });
    expect(sale?.parcels[1]?.conditionLands.size).toBe(0);
    // The same words twice are one meaning; two meanings, or no words, are none.
    const same = detail('SHA009801', 'ONE.', land('41203424'));
    expect(read(same, same)?.conditions.size).toBe(1);
    expect(read(same, detail('SHA009801', 'ANOTHER.', ''))?.conditions.size).toBe(0);
    expect(read(detail('SHA009801', '', ''))?.conditions.size).toBe(0);
    expect(
      read(same, detail('SHA009801', 'ONE.', land('41203425')))?.parcels[0]?.conditionLands.get(
        'SHA009801',
      )?.land,
    ).toEqual(['41203424', '41203425']);
  });

  it('knows the notices’ lines on the surface, and guesses at no other', () => {
    expect(
      [
        'SURFACE ACCESS IS NOT PERMITTED',
        'SURFACE ACCESS IS SUBJECT TO SPECIFIC RESTRICTIONS',
        'SURFACE ACCESS IS NOT AFFECTED',
        'SURFACE ACCESS NOT AFFECTED',
        'SURFACE ACCESS HAS YET TO BE DETERMINED',
        'SURFACE ACCESS IS NOT PERMITTED IN WINTER',
        null,
      ].map(surfaceAccess),
    ).toEqual(['closed', 'limited', 'unaffected', 'unaffected', 'undecided', null, null]);
  });

  it('keeps a clause that takes rights away as one, with its codes (F-265)', () => {
    const png = 'PETROLEUM AND NATURAL GAS';
    const xml = NOTICE.replace(
      /<Contract>[\s\S]*?<\/Contract>/,
      `<Contract><ContractNo>A0001</ContractNo><Hectares>64</Hectares>
        <RestrictionCodeApplies>SHA010301</RestrictionCodeApplies>
        <RestrictionCodeApplies>SHA010401</RestrictionCodeApplies>
        <RestrictionCodeApplies>not a code</RestrictionCodeApplies>
        <Tract><LandDescription><Land><LandKey>41203424</LandKey></Land></LandDescription><ZoneDescription>
        <Line><Substance>${png}</Substance><Qualifier>BELOW THE BASE OF THE</Qualifier><ZoneName>EXAMPLE GRP</ZoneName><DRRZDCode>D00004</DRRZDCode></Line>
        <Line><Qualifier>TO</Qualifier><ZoneName>BASEMENT</ZoneName></Line>
        <Line><Excepting>EXCEPTING</Excepting><Substance>${png}</Substance><Qualifier>IN THE</Qualifier><ZoneName>SAMPLE FM</ZoneName><DRRZDCode>D00009</DRRZDCode></Line>
        </ZoneDescription></Tract>
        <Tract><LandDescription><Land><LandKey>41203425</LandKey></Land></LandDescription><ZoneDescription>
        <Line><Substance>${png}</Substance><Qualifier>IN THE</Qualifier><ZoneName>EXAMPLE GRP</ZoneName><DRRZDCode>D00004</DRRZDCode></Line>
        </ZoneDescription></Tract>
        <Tract><LandDescription><Land><LandKey>41203426</LandKey></Land></LandDescription><ZoneDescription>
        <Line><Substance>${png}</Substance><Qualifier>BELOW THE BASE OF THE</Qualifier><ZoneName>EXAMPLE GRP</ZoneName><DRRZDCode>D00004</DRRZDCode></Line>
        <Line><Qualifier>TO</Qualifier><ZoneName>BASEMENT</ZoneName></Line>
        </ZoneDescription></Tract></Contract>`,
    );
    const parcel = parseSaleNotice(xml)?.parcels[0];
    expect(parcel?.zone).toBe(
      // The exception stays with its own clause; the same clause without one is another.
      `${png} BELOW THE BASE OF THE EXAMPLE GRP TO BASEMENT EXCEPTING ${png} IN THE SAMPLE FM ${png} IN THE EXAMPLE GRP ${png} BELOW THE BASE OF THE EXAMPLE GRP TO BASEMENT`,
    );
    expect(parcel?.restrictions).toEqual(['SHA010301', 'SHA010401']);
    // Each zone once, in the notice's order.
    expect(parcel?.reversionZones).toEqual(['D00004', 'D00009']);
  });

  it('knows the department\u2019s links to a notice or results as a PDF, and nothing else', () => {
    expect(saleDocumentPath('/download/?s=png&id=20260819PON&ft=.pdf')).toBe(true);
    expect(saleDocumentPath('/download/?s=png&id=20040107PSR&ft=.PDF&y=2004')).toBe(true);
    expect(saleDocumentPath('/download/?s=png&id=20260819PON&ft=.xml')).toBe(false);
    expect(saleDocumentPath('https://example.test/download/?s=png&id=20260819PON&ft=.pdf')).toBe(
      false,
    );
    expect(saleDocumentPath('/download/?s=png&id=20260819PON&ft=.pdf&next=//example.test')).toBe(
      false,
    );
    expect(saleDocumentPath(null)).toBe(false);
  });

  it('reads a page\u2019s links to each sale\u2019s notice and results as PDF files', () => {
    const html = `
      <a href='/download/?s=png&amp;id=20260819PON&amp;ft=.pdf'>Notice</a>
      <a href='/download/?s=png&amp;id=20260819PON&amp;ft=.xml'>Notice (XML)</a>
      <a href='/download/?s=png&amp;id=20260819PSR&amp;ft=.pdf'>Results</a>
      <a href="/download/?s=png&amp;id=20040107PON&amp;ft=.PDF&amp;y=2004">Notice</a>
      <a href='/download/?s=png&amp;id=20260819POC&amp;ft=.pdf'>Changes</a>
      <a href='https://example.test/download/?s=png&amp;id=20260902PON&amp;ft=.pdf&amp;x=1'>Elsewhere</a>`;
    expect(saleDocumentLinks(html)).toEqual({
      '2026-08-19': {
        notice: '/download/?s=png&id=20260819PON&ft=.pdf',
        results: '/download/?s=png&id=20260819PSR&ft=.pdf',
      },
      '2004-01-07': { notice: '/download/?s=png&id=20040107PON&ft=.PDF&y=2004' },
    });
    expect(saleDocumentLinks('<p>No sales.</p>')).toEqual({});
  });

  it('reads each contract with its land and its rights, and not the addenda', () => {
    expect(parseSaleNotice(NOTICE)).toEqual({
      saleDate: '2026-12-02',
      parcels: [
        {
          contractNo: 'A0001',
          contractType: 'LEASE',
          region: 'PLAINS',
          hectares: '320',
          zone: 'PETROLEUM AND NATURAL GAS BELOW THE BASE OF THE EXAMPLE FM TO BASEMENT',
          lands: ['41203424', '40303921SW'],
          portion: true,
          restrictions: ['SHA009801'],
          reversionZones: ['D00013'],
          tractRights: ['PETROLEUM AND NATURAL GAS BELOW THE BASE OF THE EXAMPLE FM; TO BASEMENT'],
          conditionLands: new Map(),
        },
        {
          contractNo: 'B0018',
          contractType: 'LICENCE',
          region: 'NORTHERN',
          hectares: '139.28',
          zone: 'PETROLEUM AND NATURAL GAS IN THE EXAMPLE & SAMPLE FM',
          lands: ['50603419'],
          portion: false,
          restrictions: [],
          reversionZones: [],
          tractRights: ['PETROLEUM AND NATURAL GAS IN THE EXAMPLE & SAMPLE FM'],
          conditionLands: new Map(),
        },
      ],
      conditions: new Map(),
    });
  });

  it('refuses a file that is not a notice of petroleum and natural gas rights', () => {
    expect(parseSaleNotice('<p>File not found.</p>')).toBeNull();
    expect(parseSaleNotice(NOTICE.replace('PETROLEUM AND NATURAL GAS', 'OIL SANDS'))).toBeNull();
    expect(parseSaleNotice(NOTICE.replace('2026-12-02', 'soon'))).toBeNull();
  });
});

const RESULTS =
  '<ROOT xmlns:sql="urn:schemas-microsoft-com:xml-sql"><MineralType>PETROLEUM AND NATURAL GAS<SaleDate>2026/11/04' +
  '<Parcel><ParcelNumber>0001</ParcelNumber><Region>PLAINS REGION</Region><ContractFlag>A</ContractFlag><MRT>(4-14-013)</MRT><Status>ACCEPTED</Status><Bonus>2296.32</Bonus><DollarPerHectare>35.88</DollarPerHectare>' +
  '<Clients><ClientName>EXAMPLE LAND LTD.</ClientName><Percentage>60.0000000</Percentage></Clients><Clients><ClientName>SAMPLE &amp; CO.</ClientName><Percentage>40.0000000</Percentage></Clients></Parcel>' +
  '<Parcel><ParcelNumber>0059</ParcelNumber><Region>NORTHERN REGION</Region><ContractFlag>B</ContractFlag><Status>NO OFFERS</Status><Clients /></Parcel>' +
  '</SaleDate></MineralType></ROOT>';

describe('parseSaleResults', () => {
  it('reads each parcel’s status, money as text and buyers with their shares', () => {
    expect(parseSaleResults(RESULTS)).toEqual({
      saleDate: '2026-11-04',
      parcels: [
        {
          contractNo: 'A0001',
          status: 'ACCEPTED',
          bonus: '2296.32',
          dollarsPerHectare: '35.88',
          buyers: 'EXAMPLE LAND LTD. 60%; SAMPLE & CO. 40%',
        },
        {
          contractNo: 'B0059',
          status: 'NO OFFERS',
          bonus: null,
          dollarsPerHectare: null,
          buyers: null,
        },
      ],
    });
  });

  it('reads a sale date written with hyphens, as one of the department’s files has it (F-334)', () => {
    expect(parseSaleResults(RESULTS.replace('2026/11/04', '2026-11-04'))?.saleDate).toBe(
      '2026-11-04',
    );
    // Two marks mixed are no date.
    expect(parseSaleResults(RESULTS.replace('2026/11/04', '2026-11/04'))).toBeNull();
  });

  it('refuses a file that is not results', () => {
    expect(parseSaleResults('<p>File not found.</p>')).toBeNull();
  });
});

describe('placeParcel', () => {
  const sections = new Map([
    [sectionKey({ meridian: 4, range: 12, township: 34, section: 24 }), SQUARE],
  ]);

  it('draws the land that is on the grid, and says how much of the parcel that is', () => {
    const placed = placeParcel(['41203424SW', '4120342416', '50603419', 'nonsense'], sections);
    expect(placed?.placed).toBe(2);
    expect(placed?.of).toBe(4);
    expect(placed?.shape).toHaveLength(2);
    expect(placed?.shape[0]?.[0]?.[0]).toEqual([-116, 54]);
    expect(placed?.bounds).toEqual([-116, 54, -115.975, 54.0145]);
    expect(placed?.approximate).toBe(false);
  });

  it('gives nothing for a parcel with no land on the grid', () => {
    expect(placeParcel(['50603419'], sections)).toBeNull();
    expect(placeParcel([], sections)).toBeNull();
  });
});

describe('land keys for reading (F-265)', () => {
  it('writes a section, a quarter or half, and a legal subdivision as land is usually written', () => {
    expect(landKeyText('50103806')).toBe('6-38-1-W5');
    expect(landKeyText('50103718NE')).toBe('NE-18-37-1-W5');
    expect(landKeyText('41203424N')).toBe('N-24-34-12-W4');
    expect(landKeyText('4140133301')).toBe('LSD 1-33-13-14-W4');
    expect(landKeyText('4140133301SW')).toBe('SW of LSD 1-33-13-14-W4');
    expect(landKeyText('not a key')).toBeNull();
  });

  it('names the township a key lies in', () => {
    expect(landKeyTownship('50103718NE')).toBe('5-01-037');
    expect(landKeyTownship('')).toBeNull();
  });

  it('names the township a parcel is filed under: the lowest among its lands (F-276)', () => {
    // Range before township, as the department's results write it: (5-07-045).
    expect(landKeysTownship(['50904420', '50704507', '50804501', '50704606'])).toBe('5-07-045');
    expect(landKeysTownship(['50103718NE', 'not a key', '41203424'])).toBe('4-12-034');
    expect(landKeysTownship(['not a key'])).toBeNull();
    expect(landKeysTownship([])).toBeNull();
  });
});

// F-364: a made-up section, a quarter of a degree's tenth across, and its legal subdivisions.
const W = 0.025;
const H = 0.0145;
const r5 = (v: number): number => Math.round(v * 1e5) / 1e5;
const box = (w: number, s: number, e: number, n: number): [number, number][] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s],
];
/** Legal subdivision n's outline on the made-up section, from its place (numbered as the grid). */
function lsdRing(n: number): [number, number][] {
  const row = Math.floor((n - 1) / 4);
  const along = (n - 1) % 4;
  const column = row % 2 === 0 ? 3 - along : along;
  return box(
    r5(-116 + (column / 4) * W),
    r5(54 + (row / 4) * H),
    r5(-116 + ((column + 1) / 4) * W),
    r5(54 + ((row + 1) / 4) * H),
  );
}

describe('placedByCorners (F-364)', () => {
  const ring = box(-116, 54, -115.975, 54.0145);
  const outline = readSectionOutline({ type: 'Polygon', coordinates: [ring] }) as SectionOutline;
  const even: SectionInventory = {
    count: 16,
    lowest: 1,
    highest: 16,
    numberSum: 136,
    smallest: 160_000,
    largest: 162_000,
    area: 2_590_000,
  };
  const area = 2_590_000;

  it('places by corners a section of sixteen even subdivisions, as large as itself', () => {
    expect(placedByCorners(outline, area, even)).toBe(true);
  });

  it('places from its subdivisions a section with fewer, other or uneven ones', () => {
    expect(placedByCorners(outline, area, undefined)).toBe(false);
    expect(placedByCorners(outline, area, { ...even, count: 15 })).toBe(false);
    expect(placedByCorners(outline, area, { ...even, lowest: 2 })).toBe(false);
    expect(placedByCorners(outline, area, { ...even, highest: 15 })).toBe(false);
    // Sixteen numbered 1 to 16, one twice and one missing (5 and 5 for 4 and 6).
    expect(placedByCorners(outline, area, { ...even, numberSum: 137 })).toBe(false);
    expect(placedByCorners(outline, area, { ...even, smallest: Number.NaN })).toBe(false);
    expect(placedByCorners(outline, Number.NaN, even)).toBe(false);
  });

  it('holds its edges: the smallest subdivision at 95% of the largest, areas within 1%', () => {
    // F-364-D1-01: a rectangle clipped through its east column, 95% of a section.
    expect(placedByCorners(outline, area, { ...even, smallest: 0.95 * 162_000 })).toBe(true);
    expect(placedByCorners(outline, area, { ...even, smallest: 0.949 * 162_000 })).toBe(false);
    expect(placedByCorners(outline, area, { ...even, area: area * 1.01 })).toBe(true);
    expect(placedByCorners(outline, area, { ...even, area: area * 1.011 })).toBe(false);
    expect(placedByCorners(outline, area, { ...even, area: area * 0.989 })).toBe(false);
    // A section under 90% of a square mile (2,589,988 m²).
    const least = 0.9 * 2_589_988;
    expect(placedByCorners(outline, least, { ...even, area: least })).toBe(true);
    expect(placedByCorners(outline, least - 1, { ...even, area: least - 1 })).toBe(false);
  });

  it('places from its subdivisions an outline that is not its four corners: a corner cut', () => {
    // The north-east corner cut by a hundredth of each side: within 1% of its corners'
    // quadrilateral; by a twentieth, 2.4% more than it.
    const cut = (f: number): SectionOutline =>
      readSectionOutline({
        type: 'Polygon',
        coordinates: [
          [
            [-116, 54],
            [-115.975, 54],
            [-115.975, r5(54.0145 - f * H)],
            [r5(-115.975 - f * W), 54.0145],
            [-116, 54.0145],
            [-116, 54],
          ],
        ],
      }) as SectionOutline;
    expect(placedByCorners(cut(0.01), area, even)).toBe(true);
    expect(placedByCorners(cut(0.05), area, even)).toBe(false);
  });
});

describe('placeParcel on a section placed from its subdivisions (F-364)', () => {
  // The east half of a section: legal subdivisions 1, 2, 7, 8, 9, 10, 15 and 16.
  const half: SectionSubdivided = {
    outline: box(-115.9875, 54, -115.975, 54.0145),
    lsds: new Map([1, 2, 7, 8, 9, 10, 15, 16].map((n) => [n, lsdRing(n)])),
  };
  const sections = new Map([
    [sectionKey({ meridian: 4, range: 12, township: 34, section: 24 }), half],
  ]);

  it('draws a quarter as the grid draws each of its subdivisions', () => {
    const placed = placeParcel(['41203424NE'], sections);
    expect(placed?.shape).toEqual([9, 10, 15, 16].map((n) => [lsdRing(n)]));
    expect(placed?.placed).toBe(1);
    expect(placed?.of).toBe(1);
    expect(placed?.approximate).toBe(false);
    expect(placed?.bounds).toEqual([-115.9875, 54.00725, -115.975, 54.0145]);
  });

  it('places nothing of a quarter the grid has none of: the parcel is not wholly placed', () => {
    const placed = placeParcel(['41203424NW', '4120342401'], sections);
    expect(placed?.shape).toEqual([[lsdRing(1)]]);
    expect(placed?.placed).toBe(1);
    expect(placed?.of).toBe(2);
    expect(placeParcel(['41203424NW'], sections)).toBeNull();
    expect(placeParcel(['4120342404'], sections)).toBeNull();
  });

  it('draws the whole section as its own outline, and a half as its subdivisions', () => {
    expect(placeParcel(['41203424'], sections)?.shape).toEqual([[half.outline]]);
    expect(placeParcel(['41203424E'], sections)?.shape).toEqual(
      [1, 2, 7, 8, 9, 10, 15, 16].map((n) => [lsdRing(n)]),
    );
    expect(placeParcel(['41203424S'], sections)?.shape).toEqual(
      [1, 2, 7, 8].map((n) => [lsdRing(n)]),
    );
  });

  it('works out a part of a subdivision on its corners, and says so', () => {
    const placed = placeParcel(['4120342401SW'], sections);
    expect(placed?.approximate).toBe(true);
    // The south-west quarter of the subdivision, on its own four corners.
    const lsd1 = readSectionOutline({
      type: 'Polygon',
      coordinates: [lsdRing(1)],
    }) as SectionOutline;
    expect(lsd1.corners).toEqual(lsdRing(1).slice(0, 4));
    expect(placed?.shape).toEqual([[sectionPartRing(lsd1.corners, [0, 0, 0.5, 0.5])]]);
    // On a subdivision the grid does not have: not placed.
    expect(placeParcel(['4120342404SW'], sections)).toBeNull();
  });

  it('places a section given by its corners as before, beside one from its subdivisions', () => {
    const both = new Map<string, SectionCorners | SectionSubdivided>([
      ...sections,
      [sectionKey({ meridian: 4, range: 12, township: 34, section: 23 }), SQUARE],
    ]);
    const placed = placeParcel(['41203423SW', '4120342301'], both);
    expect(placed?.shape).toEqual(
      placeParcel(['41203423SW', '4120342301'], new Map([['4-12-34-23', SQUARE]]))?.shape,
    );
    expect(placed?.shape[0]?.[0]).toEqual(sectionPartRing(SQUARE, [0, 0, 0.5, 0.5]));
  });
});
