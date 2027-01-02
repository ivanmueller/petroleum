import { describe, expect, it } from 'vitest';

import { FORMATION_ZONES } from './formationZones';
import { readRights, RIGHTS_FORMATIONS, RIGHTS_SCALE, zoneOfPool } from './rightsDepths';

const PNG = 'PETROLEUM AND NATURAL GAS';
// A made-up column: Belly River, Cardium, Viking, Mannville, Fernie, Banff, Duvernay, Leduc, Precambrian.
const HERE = new Set([16, 28, 39, 45, 50, 53, 64, 68, 69, 90]);
const reach = (zone: string | string[], present = HERE) => {
  const { zones, unread } = readRights([zone].flat(), present);
  const of = (r: string) => [...zones].filter(([, v]) => v === r).map(([n]) => n);
  return { all: of('all'), part: of('part'), unread };
};

describe('readRights', () => {
  it('reads a limit at a zone’s edge, down to the basement and not into it', () => {
    expect(reach(`${PNG} BELOW THE BASE OF THE CARDIUM FM(D3) TO BASEMENT`)).toEqual({
      all: [39, 45, 50, 53, 64, 68, 69],
      part: [],
      unread: [],
    });
    expect(reach(`${PNG} FROM SURFACE TO THE BASE OF THE MANNVILLE GRP(D4)`).all).toEqual([
      16, 28, 39, 45, 50,
    ]);
    expect(
      reach(`${PNG} BELOW THE TOP OF THE VIKING FM TO THE BASE OF THE BLUESKY - BULLHEAD`),
    ).toMatchObject({ all: [39, 45, 50], part: [] });
    expect(reach(`${PNG} IN THE DUVERNAY FM(D9)`).all).toEqual([68]);
  });

  it('a limit inside a zone the model does not divide leaves that zone in part', () => {
    expect(reach(`${PNG} BELOW THE BASE OF THE ROCK CREEK MBR TO BASEMENT`)).toMatchObject({
      all: [64, 68, 69],
      part: [53],
    });
    expect(reach(`${PNG} IN THE NORDEGG MBR`)).toMatchObject({ all: [], part: [53] });
  });

  it('what is excepted, one substance alone, or one tract of several, is in part', () => {
    const all = `${PNG} FROM SURFACE TO BASEMENT`;
    expect(reach(`${all} EXCEPTING NATURAL GAS IN THE CARDIUM FM`).part).toEqual([28]);
    const taken = reach(`${all} EXCEPTING ${PNG} IN THE CARDIUM FM`);
    expect([taken.part, taken.all.includes(28)]).toEqual([[], false]);
    expect(reach('NATURAL GAS IN THE VIKING FM')).toMatchObject({ all: [], part: [39] });
    expect(reach('PETROLEUM IN THE VIKING FM')).toMatchObject({ all: [], part: [39] });
    // Each exception takes its own substance, over its own interval only.
    const mixed = reach(
      `${all} EXCEPTING NATURAL GAS IN THE CARDIUM FM EXCEPTING ${PNG} IN THE VIKING FM`,
    );
    expect(mixed.part).toEqual([28]);
    expect(mixed.all).toEqual([16, 45, 50, 53, 64, 68, 69]);
    const both = `${all} EXCEPTING NATURAL GAS IN THE VIKING FM EXCEPTING PETROLEUM IN THE VIKING FM`;
    expect([reach(both).part, reach(both).all.includes(39)]).toEqual([[], false]);
    expect(reach('NATURAL GAS IN THE VIKING FM EXCEPTING NATURAL GAS IN THE VIKING FM')).toEqual({
      all: [],
      part: [],
      unread: [],
    });
    expect(reach('PETROLEUM IN THE VIKING FM NATURAL GAS IN THE VIKING FM').all).toEqual([39]);
    expect(reach('OIL SANDS IN THE VIKING FM').unread).toHaveLength(1);
    // Several clauses of one tract add up; what one excepts is not taken from another.
    const two = `${PNG} IN THE VIKING FM(D6) NATURAL GAS IN THE CARDIUM FM(D3)`;
    expect(reach(two)).toMatchObject({ all: [39], part: [28] });
    expect(
      reach(`${all} EXCEPTING NATURAL GAS IN THE CARDIUM FM ${PNG} IN THE CARDIUM FM`).part,
    ).toEqual([]);
    expect(reach([`${PNG} IN THE VIKING FM`, `${PNG} IN THE CARDIUM FM`]).part).toEqual([28, 39]);
    expect(reach([all, all]).part).toEqual([]);
  });

  it('reads a tract’s lines, joined by a semicolon inside a clause too, as the same clauses', () => {
    const same = (lines: string) => {
      const read = reach(lines);
      expect(read).toEqual(reach(lines.replaceAll('; ', ' ')));
      expect(read.unread).toEqual([]);
      return read;
    };
    expect(same(`${PNG} FROM SURFACE; TO BASEMENT`).all).toEqual([
      16, 28, 39, 45, 50, 53, 64, 68, 69,
    ]);
    expect(
      same(`${PNG} BELOW THE BASE OF THE CARDIUM FM(D3); TO THE BASE OF THE VIKING FM(D6)`),
    ).toMatchObject({ all: [39], part: [] });
    // Two clauses of one tract, the first on one line.
    expect(
      same(`${PNG} IN THE VIKING FM; ${PNG} BELOW THE BASE OF THE DUVERNAY FM; TO BASEMENT`).all,
    ).toEqual([39, 69]);
    // What is excepted stays with its own clause.
    const excepted = same(
      `${PNG} FROM SURFACE; TO THE BASE OF THE VIKING FM; EXCEPTING NATURAL GAS IN THE CARDIUM FM; EXCEPTING ${PNG} IN THE BELLY RIVER GRP`,
    );
    expect(excepted).toMatchObject({ all: [39], part: [28] });
    expect(
      same(
        `${PNG} FROM SURFACE; TO BASEMENT; EXCEPTING ${PNG} IN THE VIKING FM; ${PNG} IN THE VIKING FM`,
      ).all,
    ).toContain(39);
    // Several tracts, each wrapped.
    expect(
      reach([
        `${PNG} FROM SURFACE; TO BASEMENT`,
        `${PNG} FROM SURFACE; TO THE BASE OF THE VIKING FM`,
      ]),
    ).toEqual({ all: [16, 28, 39], part: [45, 50, 53, 64, 68, 69], unread: [] });
    // Still no guess.
    expect(reach(`${PNG} IN THE SAMPLE FM; ${PNG} FROM SURFACE; TO BASEMENT`).unread).toEqual([
      'SAMPLE FM',
    ]);
    expect(reach('TO BASEMENT').unread).toEqual(['TO BASEMENT']);
    expect(reach(`${PNG} FROM SURFACE`).unread).toHaveLength(1);
  });

  it('a zone’s offered part, all of it excepted, is not offered; another part of the zone stays', () => {
    const but = (upTo: string, excepted: string) =>
      reach(`${PNG} FROM SURFACE; TO THE BASE OF THE ${upTo}; EXCEPTING ${excepted}`).part;
    // The Bluesky, the Gething and the Cadomin lie inside zone 50, their order there not on the scale.
    expect(but('BLUESKY FM', `${PNG} IN THE BLUESKY FM`)).toEqual([]);
    expect(but('BLUESKY FM', `${PNG} IN THE MANNVILLE GRP`)).toEqual([]);
    expect(but('GETHING FM', `${PNG} IN THE BLUESKY FM`)).toEqual([50]);
    expect(but('GETHING FM', `${PNG} IN THE GETHING FM`)).toEqual([50]);
    expect(but('BLUESKY FM', 'NATURAL GAS IN THE BLUESKY FM')).toEqual([50]);
    expect(reach(`${PNG} IN THE ROCK CREEK MBR; EXCEPTING ${PNG} IN THE ROCK CREEK MBR`)).toEqual({
      all: [],
      part: [],
      unread: [],
    });
    expect(reach(`${PNG} IN THE ROCK CREEK MBR; EXCEPTING ${PNG} IN THE NORDEGG MBR`).part).toEqual(
      [53],
    );
  });

  it('says what it could not read, and then reads nothing: no guess', () => {
    const unknown = `${PNG} BELOW THE BASE OF THE SAMPLE FM(D1) TO BASEMENT`;
    expect(reach(unknown)).toEqual({ all: [], part: [], unread: ['SAMPLE FM'] });
    expect(reach([`${PNG} IN THE VIKING FM`, unknown]).unread).toEqual(['SAMPLE FM']);
    // Known, but not under this place.
    expect(reach(`${PNG} IN THE MONTNEY FM`).unread).toEqual(['MONTNEY FM']);
    expect(reach('WORDS OF ANOTHER KIND').unread).toEqual(['WORDS OF ANOTHER KIND']);
    expect(readRights([], HERE).unread).toEqual(['no rights given']);
  });

  it('reads the Edmonton and the Belly River where the Wapiti and the Brazeau are one zone (F-565)', () => {
    // Scollard, Battle, Wapiti / Brazeau, Lea Park, Cardium, Precambrian.
    const west = new Set([5, 6, 8, 21, 28, 90]);
    const settled = (words: string, here = west) => {
      const { all, part, unread } = reach(words, here);
      expect(unread).toEqual([]);
      return { all, part };
    };
    const [edmonton, belly] = ['THE EDMONTON GRP', 'THE BELLY RIVER GRP'];
    expect(settled(`${PNG} BELOW THE BASE OF ${edmonton} TO THE BASE OF ${belly}`)).toEqual({
      all: [],
      part: [8],
    });
    expect(settled(`${PNG} BELOW THE BASE OF ${belly} TO BASEMENT`)).toEqual({
      all: [21, 28],
      part: [],
    });
    expect(settled(`${PNG} BELOW THE BASE OF ${edmonton} TO BASEMENT`)).toEqual({
      all: [21, 28],
      part: [8],
    });
    expect(settled(`${PNG} FROM SURFACE TO THE BASE OF ${belly}`)).toEqual({
      all: [5, 6, 8],
      part: [],
    });
    expect(settled(`${PNG} IN ${edmonton}`)).toEqual({ all: [5, 6], part: [8] });
    expect(settled(`${PNG} IN ${belly}`)).toEqual({ all: [], part: [8] });
    expect(settled(`${PNG} FROM SURFACE TO BASEMENT; EXCEPTING ${PNG} IN ${belly}`)).toEqual({
      all: [5, 6, 21, 28],
      part: [8],
    });
    expect(
      settled(
        `${PNG} FROM SURFACE TO BASEMENT; EXCEPTING ${PNG} FROM SURFACE TO THE BASE OF ${belly}`,
      ),
    ).toEqual({ all: [21, 28], part: [] });
    // Two clauses that meet at one edge inside the zone have all of it, given or excepted.
    const [above, below] = [
      `FROM SURFACE TO THE BASE OF ${edmonton}`,
      `BELOW THE BASE OF ${edmonton} TO BASEMENT`,
    ];
    const cardium = `EXCEPTING ${PNG} IN THE CARDIUM FM`;
    expect(settled(`${PNG} ${above}; ${PNG} ${below}; ${cardium}`)).toEqual({
      all: [5, 6, 8, 21],
      part: [],
    });
    expect(settled(`${PNG} ${above}; ${PNG} ${below}; EXCEPTING ${PNG} IN ${belly}`).part).toEqual([
      8,
    ]);
    expect(
      settled(
        `${PNG} FROM SURFACE TO BASEMENT; EXCEPTING ${PNG} IN ${edmonton}; EXCEPTING ${PNG} ${below}`,
      ),
    ).toEqual({ all: [], part: [] });
    // The model's own Belly River zones under the undivided one.
    expect(settled(`${PNG} IN ${belly}`, new Set([...west, 16, 17, 18]))).toEqual({
      all: [16, 17, 18],
      part: [8],
    });
    // Divided at one point of the land and not at another: the edge is at neither's.
    const both = new Set([...west, 9]);
    expect(reach(`${PNG} IN ${edmonton}`, both).unread).toEqual(['EDMONTON GRP']);
    expect(reach(`${PNG} IN ${belly}`, both).unread).toEqual(['BELLY RIVER GRP']);
    expect(settled(`${PNG} BELOW THE BASE OF ${belly} TO BASEMENT`, both).all).toEqual([21, 28]);
    expect(reach(`${PNG} IN THE constructor`, west).unread).toHaveLength(1);
  });
});

it('a pool is in the one zone its name begins with, or in none', () => {
  expect(zoneOfPool('Cardium A', HERE)).toBe(28);
  expect(zoneOfPool('DUVERNAY', HERE)).toBe(68);
  expect(zoneOfPool('MANNVILLE B', HERE)).toBeNull();
  expect(zoneOfPool('SAMPLE A', HERE)).toBeNull();
  expect(zoneOfPool('MONTNEY A', HERE)).toBeNull();
});

describe('a pool named otherwise than the rights are (F-569-2)', () => {
  it.each([
    ['CLEARWATER A', 47],
    ['CLEARWATER', 47],
    ['ELLERSLIE A2A', 49],
    ['OSTRACOD BBB', 49],
    ['FALHER A', 45],
    ['NOTIKEWIN 001', 45],
    ['PADDY A', 40],
    ['CADOTTE B', 40],
    ['D-1 A', 65],
    ['D-2 B', 66],
    ['D-3 A', 69],
    ['BLUERIDGE A', 66],
    ['UPPER VIKING A', 39],
    ['MIDDLE VIKING A', 39],
    ['LOWER VIKING A', 39],
    ['MAIN CARDIUM A', 28],
    ['MFP8599 D-3 A', 69],
  ])('%s is in zone %i', (name, zone) => {
    expect(zoneOfPool(name, RIGHTS_SCALE)).toBe(zone);
    // Only where the zone is under the place.
    expect(zoneOfPool(name, new Set([1]))).toBeNull();
  });

  it('is not settled by a place of the name, a pool of two formations, or several zones', () => {
    for (const name of [
      'CADOTTE LAKE',
      'ELLERSLIE-ROCK CK A',
      'D-2 & D-3 A',
      'D-3A',
      'UPPER MANNVILLE A',
      'BASAL QUARTZ A',
      'MONTNEY A',
    ])
      expect(zoneOfPool(name, RIGHTS_SCALE)).toBeNull();
  });

  it('leaves what a notice’s rights say as it was: these are names of pools only', () => {
    for (const name of ['CLEARWATER', 'CLEARWATER FM', 'D-3', 'FALHER MBR', 'ELLERSLIE MBR'])
      expect(
        readRights([`PETROLEUM AND NATURAL GAS IN THE ${name}`], RIGHTS_SCALE).unread,
      ).toHaveLength(1);
  });
});

it('each formation at a zone’s edge is named by that zone in the model’s own table', () => {
  // The groups whose zones the model names one by one, and the names the province writes its own way.
  const GROUPS = /EDMONTON|MANNVILLE|BLAIRMORE|BULLHEAD|TRIASSIC|JURASSIC|BEAVERHILL|ELK POINT/;
  const OWN = new Map([
    ['BADHEART', 'Bad Heart'],
    ['GLAUCONITIC', 'Glauconitic'],
  ]);
  for (const [name, [top, base]] of RIGHTS_FORMATIONS) {
    expect(base).toBeGreaterThanOrEqual(top);
    if (GROUPS.test(name) || !Number.isInteger(top)) continue;
    const zones = FORMATION_ZONES.slice(top, Math.ceil(base)).map((z) => z.name.toUpperCase());
    const first = (name.split(/[-]| (?:FM|GRP|MBR|SS)$/)[0] ?? '').trim();
    const word = (OWN.get(first) ?? first).toUpperCase();
    expect(
      zones.some((z) => z.includes(word)),
      name,
    ).toBe(true);
  }
});

it('reads every formation of the table on the scale alone, but the Wapiti', () => {
  const unread = [...RIGHTS_FORMATIONS.keys()].filter(
    (name) =>
      readRights([`PETROLEUM AND NATURAL GAS IN THE ${name}`], RIGHTS_SCALE).unread.length > 0,
  );
  expect(unread).toEqual(['WAPITI GRP']);
});
