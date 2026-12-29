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
export function rightsText(published: string): string {
  return published
    .replace(/\bPETROLEUM AND NATURAL GAS\b/g, 'P&NG')
    .replace(/[A-Z][A-Z']+/g, (word, at: number, all: string) => {
      if (word === 'NG' && all.charAt(at - 1) === '&') return word;
      const small = word.toLowerCase();
      return PLAIN.has(small) && at > 0 ? small : word.charAt(0) + small.slice(1);
    });
}
