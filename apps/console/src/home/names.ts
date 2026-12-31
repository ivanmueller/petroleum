// Publishers' names and rights as a person reads them (F-541-2). The regulator prints most of them in
// capitals; only the letters' case, the company's legal ending and the usual short form of
// "petroleum and natural gas" change. The parcel's notice and its hover text keep the words as published.

const LEGAL = /[\s,]+(?:inc|ltd|limited|corp|corporation|ulc|llc|lp)\.?$/i;

/** "SAMPLE ENERGY LTD." as "Sample Energy". Three letters or fewer stay as they are: often initials. */
export function companyName(published: string): string {
  const name = published.trim().replace(LEGAL, '');
  if (name === '') return published;
  if (name !== name.toUpperCase()) return name;
  return name
    .split(' ')
    .map((word) => {
      if (/^(and|of|the)$/i.test(word)) return word.toLowerCase();
      if (/^(oil|gas|new|bay|red|big)$/i.test(word) || word.length > 3)
        return word.charAt(0) + word.slice(1).toLowerCase();
      return word;
    })
    .join(' ');
}

const PLAIN = new Set(
  (
    'a above all and any as at base basement below between but by deeper excepting except for from ' +
    'gas in into is natural not of oil only or petroleum sands section surface than the to top with ' +
    'within zone zones system'
  ).split(' '),
);

/** "PETROLEUM AND NATURAL GAS BELOW THE BASE OF THE DEMO FM" as "P&NG below the base of the Demo Fm". */
export const rightsText = (published: string): string =>
  ordinary(published.replace(/\bPETROLEUM AND NATURAL GAS\b/g, 'P&NG'));

/** A notice's capitals in ordinary letters, every word kept. */
export function ordinary(published: string): string {
  return published.replace(/[A-Z][A-Z']+/g, (word, at: number, all: string) => {
    if (word === 'NG' && all.charAt(at - 1) === '&') return word;
    const small = word.toLowerCase();
    return PLAIN.has(small) && at > 0 ? small : word.charAt(0) + small.slice(1);
  });
}

/** Where a parcel lies, as the industry says it: township, range and meridian, from its land. */
export function areaText(land: string): string | null {
  const found = land
    .trim()
    .split(/\s+/)
    .map((piece) => /^(\d)(\d{2})(\d{3})\d{2}/.exec(piece));
  if (found.includes(null)) return null;
  const areas = new Set(
    found.map((m) => `${String(Number(m?.[3]))}-${String(Number(m?.[2]))} W${m?.[1] ?? ''}`),
  );
  const [first] = areas;
  return areas.size > 1 ? `${first ?? ''} +${String(areas.size - 1)}` : (first ?? null);
}

/** A formation's name without "Fm", "Grp" and the like. */
const formation = (name: string) =>
  name
    .replace(/\s+(?:FM|GRP|MBR|SYSTEM)$/, '')
    .toLowerCase()
    .replace(
      /(^|[\s-])([a-z])/g,
      (_, before: string, letter: string) => before + letter.toUpperCase(),
    );

/** The rights are all to petroleum and natural gas, with nothing kept back for one of the two. */
const RIGHTS = 'PETROLEUM AND NATURAL GAS ';

/**
 * The depths of a parcel's rights in a few words: "Below Demo", "Surface to Demo", "All depths". A
 * parcel whose tracts differ is "Varies"; what is excepted is said, never dropped. Words it does not
 * know are given as `rightsText` has them.
 */
export function zoneText(published: string): string {
  // One statement a tract; one that follows EXCEPTING is part of the statement before it.
  const whole = published.trim();
  if (/(?<!EXCEPTING) PETROLEUM AND NATURAL GAS (?:FROM|BELOW|ABOVE|IN) /.test(whole))
    return 'Varies';
  if (!whole.startsWith(RIGHTS)) return rightsText(published);
  const [depths = '', ...excepted] = whole.slice(RIGHTS.length).split(' EXCEPTING ');
  const m =
    /^(?:FROM SURFACE|BELOW THE (BASE|TOP) OF THE (.+?)) TO (?:(BASEMENT)|THE (BASE|TOP) OF THE (.+))$/.exec(
      depths,
    );
  if (!m) return rightsText(published);
  const [, , from, basement, edge, to = ''] = m;
  const top = from === undefined ? null : formation(from) + (m[1] === 'TOP' ? ' top' : '');
  const bottom = basement ? null : formation(to) + (edge === 'TOP' ? ' top' : '');
  const zone =
    top === null
      ? bottom === null
        ? 'All depths'
        : `Surface to ${bottom}`
      : bottom === null
        ? `Below ${top}`
        : `Below ${top} to ${bottom}`;
  return excepted.length > 0 ? `${zone}, with exceptions` : zone;
}

/** "BELLY RIVER GROUP" as "Belly River": a zone without the word for its rank. */
export const zoneName = (published: string) =>
  published
    .trim()
    .replace(/\s+(?:FM|MBR|GRP|GROUP|SD|SS|SYSTEM)\.?$/i, '')
    .toLowerCase()
    .replace(/(?:^|[\s-])\S/g, (first) => first.toUpperCase());
