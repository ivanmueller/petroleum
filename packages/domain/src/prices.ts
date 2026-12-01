// Alberta's royalty prices (F-285, docs/FEATURES_OIL_GAS.md): the gas reference price of every
// month since 1994, the reference and par prices of the gas liquids and sulphur from the monthly
// reference price calculations, and the oil par prices since January 2012. Read from the
// province's own pages and files by scripts/load-prices.js; prices stay decimal strings, never
// floats.

/** A price series: what the province calls it, and its unit. */
export interface PriceSeries {
  key: string;
  name: string;
  unit: RoyaltyPriceUnit;
}

export type RoyaltyPriceUnit = '$/GJ' | '$/m3' | '$/tonne';

/**
 * Every series kept. Older and newer names that may not mean the same are kept apart: the
 * "Propane Reference Price" of before July 2014 is not merged with the "Spec" price after it.
 */
export const PRICE_SERIES = [
  { key: 'gas_reference', name: 'Gas reference price', unit: '$/GJ' },
  // The rate of methane under both frameworks (F-285 part 4): every monthly sheet since 2009.
  { key: 'methane_isc_par', name: 'Methane ISC par price', unit: '$/GJ' },
  { key: 'ethane_reference', name: 'Ethane reference price', unit: '$/GJ' },
  { key: 'ethane_par', name: 'Ethane par price', unit: '$/GJ' },
  { key: 'propane_reference', name: 'Propane reference price', unit: '$/m3' },
  { key: 'propane_spec_reference', name: 'Propane spec reference price', unit: '$/m3' },
  { key: 'propane_mix_reference', name: 'Propane mix reference price', unit: '$/m3' },
  { key: 'propane_par', name: 'Propane par price', unit: '$/GJ' },
  { key: 'propane_floor', name: 'Propane floor price', unit: '$/m3' },
  { key: 'butanes_reference', name: 'Butanes reference price', unit: '$/m3' },
  { key: 'butanes_spec_reference', name: 'Butanes spec reference price', unit: '$/m3' },
  { key: 'butanes_mix_reference', name: 'Butanes mix reference price', unit: '$/m3' },
  { key: 'butanes_par', name: 'Butanes par price', unit: '$/GJ' },
  { key: 'butanes_floor', name: 'Butanes floor price', unit: '$/m3' },
  { key: 'pentanes_plus_reference', name: 'Pentanes plus reference price', unit: '$/m3' },
  { key: 'pentanes_plus_spec_reference', name: 'Pentanes plus spec reference price', unit: '$/m3' },
  { key: 'pentanes_plus_mix_reference', name: 'Pentanes plus mix reference price', unit: '$/m3' },
  { key: 'pentanes_plus_par', name: 'Pentanes plus par price', unit: '$/m3' },
  { key: 'sulphur_default', name: 'Sulphur default price', unit: '$/tonne' },
  { key: 'oil_light_par', name: 'Light oil par price', unit: '$/m3' },
  { key: 'oil_medium_par', name: 'Medium oil par price', unit: '$/m3' },
  { key: 'oil_heavy_par', name: 'Heavy oil par price', unit: '$/m3' },
  { key: 'oil_ultra_heavy_par', name: 'Ultra heavy oil par price', unit: '$/m3' },
] as const satisfies readonly PriceSeries[];

export type PriceSeriesKey = (typeof PRICE_SERIES)[number]['key'];

const SERIES_BY_KEY = new Map<string, PriceSeries>(PRICE_SERIES.map((s) => [s.key, s]));
export const priceSeries = (key: string): PriceSeries | undefined => SERIES_BY_KEY.get(key);

/** One price: its series, its production month (YYYY-MM) and the price as written. */
export interface PriceRow {
  series: PriceSeriesKey;
  month: string;
  price: string;
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const monthKey = (year: number, month: number) =>
  `${String(year)}-${String(month).padStart(2, '0')}`;

/** A month named in words ("January", 2012) as YYYY-MM; null when it is no month. */
export function monthOf(name: string, year: string | number): string | null {
  const m = MONTHS.indexOf(name.trim().toLowerCase());
  const y = Number(year);
  return m < 0 || !Number.isInteger(y) || y < 1980 || y > 2100 ? null : monthKey(y, m + 1);
}

// A price as written: digits with a point and up to four decimals, a sign allowed.
const PRICE = /^-?\d{1,6}(\.\d{1,4})?$/;
/**
 * A price as written, whole: one "$" at most, only before the digits (before or after a sign);
 * spaces only at the two ends, after the "$" and after the sign; the digits grouped by commas in
 * threes exactly ("1,234.50"), or not grouped (F-332-5). Anything inside the digits ("1 2.34",
 * "1$2.34") is no price, never joined (F-349). Matched on the trimmed text; each run of spaces
 * follows its own mark, so it reads in linear time.
 */
const WRITTEN =
  /^(?:\$\s*(?:([-\u2212\u2013])\s*)?|([-\u2212\u2013])\s*(?:\$\s*)?)?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)$/;
/**
 * A written price ("$1,234.50") as a decimal string ("1234.50"); null when it is none. A minus sign
 * (U+2212) or an en dash before the digits is a minus; commas only as thousands, so "1,23.40" is
 * none, never 123.40 (F-332-5).
 */
export function priceOf(text: string): string | null {
  const written = WRITTEN.exec(text.trim());
  if (!written) return null;
  const sign = (written[1] ?? written[2]) === undefined ? '' : '-';
  const digits = sign + (written[3] ?? '').replaceAll(',', '');
  return PRICE.test(digits) ? digits : null;
}

/** A decimal string with no trailing zeros after its point, and no sign on zero. */
function canonical(price: string): string {
  const [whole = '', fraction = ''] = price.replace(/^-/, '').split('.');
  const digits = whole.replace(/^0+(?=\d)/, '');
  const decimals = fraction.replace(/0+$/, '');
  const value = decimals === '' ? digits : `${digits}.${decimals}`;
  return price.startsWith('-') && /[1-9]/.test(value) ? `-${value}` : value;
}

/** Two written prices are the same amount (2.20 and 2.200 are; F-343-D1-03). */
export const samePrice = (a: string, b: string): boolean => canonical(a) === canonical(b);

/**
 * A cell's text. A tag is removed, so a year or a month written with inline markup still reads; in
 * a price cell (`tag` a space) it is a break instead: "1<br>2.34" is two pieces, never 12.34
 * (F-349-D1-03, R1-01).
 */
const cellText = (html: string, tag = '') => cellWords(html.replace(/<[^>]*>/g, tag));

/** A cell's words, its tags already taken out: its references read, its outer spaces trimmed. */
const cellWords = (text: string) =>
  text
    .replace(/&nbsp;/g, ' ')
    // A minus written as HTML is read as one (F-332-5-D1-03).
    .replace(/&minus;|&#8722;|&#x2212;/gi, '\u2212')
    .replace(/&ndash;|&#8211;|&#x2013;/gi, '\u2013')
    .trim();

/** A whole tag, quoted attributes included, so a quoted ">" does not end it (F-356-D1-02). */
const WHOLE_TAG = /<(?:"[^"]*"|'[^']*'|[^'">])*>/g;
/** A tag's name and attributes, or null for anything else (a comment, a declaration). */
const TAG_PARTS =
  /^<\s*(\/?)\s*([a-z][a-z0-9]*)((?:\s+[a-z][a-z0-9-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?\s*>$/i;
/** The links' attributes that change nothing shown (F-356-R1-01). */
const LINK_ATTRIBUTES = new Set(['href', 'target', 'rel', 'title']);
/**
 * Whether a tag may stand in a gas archive year (F-356; the owner, 2026-11-30): a link, with only
 * the attributes that show nothing (the province's page writes each year as a link, 2026-11-30),
 * or a bare span, strong, b, em or i. Any other tag, a break or a block of any kind, or an
 * attribute that could hide or move digits (`hidden`, `style`, `class`), refuses: a list of what
 * breaks could never be complete (D1-01, R1-01).
 */
function yearTag(tag: string): boolean {
  const parts = TAG_PARTS.exec(tag);
  if (!parts) return false;
  const name = (parts[2] ?? '').toLowerCase();
  const names = [
    ...(parts[3] ?? '').matchAll(/\s+([a-z][a-z0-9-]*)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/gi),
  ].map((a) => (a[1] ?? '').toLowerCase());
  if (name === 'a') return names.every((n) => LINK_ATTRIBUTES.has(n));
  return ['span', 'strong', 'b', 'em', 'i'].includes(name) && names.length === 0;
}

/** A character reference as its character: `&nbsp;`, decimal and hexadecimal (F-356-D1-03). */
function decodeReferences(text: string): string {
  return text.replace(/&(?:nbsp|#(\d{1,7})|#x([0-9a-f]{1,6}));/gi, (whole, dec, hex) => {
    if (dec === undefined && hex === undefined) return '\u00a0';
    const code = dec !== undefined ? Number(dec) : Number.parseInt(String(hex), 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/**
 * The year of a gas archive row's first cell (F-356): four ASCII digits with nothing but inline
 * tags and outer spaces around them; `none` for a cell with no digit (a heading); `refused` for
 * anything else with a digit in it: a break or a block tag, a space or a character between the
 * digits, a tag left open.
 */
function yearOf(html: string): { year: number } | 'none' | 'refused' {
  const other = (html.match(WHOLE_TAG) ?? []).some((tag) => !yearTag(tag));
  const text = decodeReferences(html.replace(WHOLE_TAG, '')).trim();
  if (!/\d/.test(text)) return 'none';
  return !other && /^\d{4}$/.test(text) ? { year: Number(text) } : 'refused';
}

/** A piece of a page, as the HTML standard's tokenizer splits it (F-359). */
type HtmlToken =
  | { kind: 'text'; start: number; end: number }
  | { kind: 'comment'; start: number; end: number }
  | { kind: 'raw'; start: number; end: number }
  | {
      kind: 'start' | 'end';
      name: string;
      attributes: string[];
      start: number;
      end: number;
    };

/** Elements whose content is text up to their own end tag, never markup (F-359). */
const RAW_TEXT = new Set([
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
]);
const isSpace = (c: string | undefined) =>
  c === ' ' || c === '\t' || c === '\n' || c === '\f' || c === '\r';
const isLetter = (c: string | undefined) =>
  c !== undefined && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'));
const asciiLower = (text: string) => text.replace(/[A-Z]/g, (c) => c.toLowerCase());

const NOT_WHOLE = 'the gas price archive is not written as whole tags';
const NOT_PLAIN = 'the gas price archive is not written as a plain table';
const HEADER = 'the gas price archive’s header is not the year and the twelve months in order';
const TABLE_IN_TABLE = 'the gas price archive holds a table inside its table';
const MARKUP = 'the gas price archive holds markup inside an attribute';

/**
 * The tag starting at `at` (its `<`), read by the HTML standard's tag and attribute states: a
 * quote opens a value only after `=`, and `>` inside a quoted value does not end the tag. Its end
 * (after its `>`), its name and its attributes' names, in lower case (ASCII only). A tag left
 * open refuses the page (F-359).
 */
function readTag(html: string, at: number): { end: number; name: string; attributes: string[] } {
  let i = html[at + 1] === '/' ? at + 2 : at + 1;
  const nameStart = i;
  while (i < html.length && !isSpace(html[i]) && html[i] !== '/' && html[i] !== '>') i++;
  const name = asciiLower(html.slice(nameStart, i));
  const attributes: string[] = [];
  for (;;) {
    while (i < html.length && (isSpace(html[i]) || html[i] === '/')) i++;
    if (i >= html.length) throw new PriceSheetError(NOT_WHOLE);
    if (html[i] === '>') return { end: i + 1, name, attributes };
    // An attribute's name: its first character may be anything but a space, `/` or `>`.
    const attributeStart = i++;
    while (i < html.length && !isSpace(html[i]) && !['/', '>', '='].includes(html[i] ?? '')) i++;
    attributes.push(asciiLower(html.slice(attributeStart, i)));
    while (i < html.length && isSpace(html[i])) i++;
    if (html[i] !== '=') continue;
    i++;
    while (i < html.length && isSpace(html[i])) i++;
    const quote = html[i];
    if (quote === '"' || quote === "'") {
      const close = html.indexOf(quote, i + 1);
      if (close < 0) throw new PriceSheetError(NOT_WHOLE);
      i = close + 1;
    } else {
      while (i < html.length && !isSpace(html[i]) && html[i] !== '>') i++;
    }
  }
}

/**
 * A page as text, whole tags, comments and raw text elements, left to right in one pass (F-359):
 * a subset of the HTML standard's tokenizer. Anything left open refuses the page, and so do a raw
 * text element holding `<!--` (the standard's escaped script states could move its end) and a
 * `plaintext` (it takes the rest of the page as text). Lazy: nothing after what the caller reads
 * is looked at.
 */
function* htmlTokens(html: string): Generator<HtmlToken> {
  let i = 0;
  let text = 0;
  for (;;) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    const next = html[lt + 1];
    const tag = isLetter(next) || (next === '/' && isLetter(html[lt + 2]));
    const other = next === '!' || next === '?' || (next === '/' && lt + 2 < html.length);
    if (!tag && !other) {
      // A `<` that starts nothing is text.
      i = lt + 1;
      continue;
    }
    if (lt > text) yield { kind: 'text', start: text, end: lt };
    let end: number;
    if (html.startsWith('<!--', lt)) {
      // `<!-->` and `<!--->` are empty comments, as in the standard.
      if (html[lt + 4] === '>') end = lt + 5;
      else if (html.startsWith('->', lt + 4)) end = lt + 6;
      else {
        // It ends at `-->` or at `--!>`, whichever comes first, as in the standard.
        const ending = /--!?>/g;
        ending.lastIndex = lt + 4;
        const close = ending.exec(html);
        if (!close) throw new PriceSheetError(NOT_WHOLE);
        end = close.index + close[0].length;
      }
      yield { kind: 'comment', start: lt, end };
    } else if (!tag) {
      // A declaration, a bogus comment or `</>`: to the first `>`.
      const close = html.indexOf('>', lt + 2);
      if (close < 0) throw new PriceSheetError(NOT_WHOLE);
      end = close + 1;
      yield { kind: 'comment', start: lt, end };
    } else {
      const closing = next === '/';
      const read = readTag(html, lt);
      end = read.end;
      if (!closing && read.name === 'plaintext') throw new PriceSheetError(NOT_WHOLE);
      if (!closing && RAW_TEXT.has(read.name)) {
        const ending = new RegExp(`</${read.name}(?=[\\t\\n\\f\\r />])`, 'gi');
        ending.lastIndex = end;
        const found = ending.exec(html);
        if (!found || html.slice(end, found.index).includes('<!--')) {
          throw new PriceSheetError(NOT_WHOLE);
        }
        end = readTag(html, found.index).end;
        yield { kind: 'raw', start: lt, end };
      } else {
        yield { ...read, kind: closing ? 'end' : 'start', start: lt, end };
      }
    }
    i = text = end;
  }
  if (html.length > text) yield { kind: 'text', start: text, end: html.length };
}

/** The tags of the table itself, and the attributes they may carry (F-359-D1-01, D1-02). */
const TABLE_PARTS = new Set([
  'table',
  'caption',
  'colgroup',
  'col',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
]);
const PART_ATTRIBUTES = new Set(['class', 'id', 'scope']);
/** The tags a header or price cell may hold, bare: they show their content as it is (D1-02). */
const PLAIN_TAGS = new Set(['span', 'strong', 'b', 'em', 'i', 'br']);
const HEADINGS = ['year', ...MONTHS];

/** A cell of the archive: the page's text inside it, and whether it holds only plain tags. */
interface Cell {
  html: string;
  /** Its text as the tokenizer read it, a space for each tag (F-359-R1-01). */
  text: string;
  plain: boolean;
}

/** Elements with no end tag, never open around anything (F-359-R1-02). */
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);
/** The index of the last item that matches, or -1. */
function lastIndex<T>(items: readonly T[], match: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i--) if (match(items[i] as T)) return i;
  return -1;
}

/** Elements whose content a browser does not show as it stands (F-359-R1-02). */
const HIDING = new Set([
  'template',
  'details',
  'dialog',
  'select',
  'datalist',
  'object',
  'svg',
  'math',
]);

/**
 * The rows of the gas archive's table, from its whole tags (F-359): the table its caption is in,
 * or the first after its heading ("Table 1."), found in the page's text only, never in an
 * attribute, a comment or a script. Every row and cell closed, nothing but the table's own tags
 * outside its cells, no comment, script or table inside it, or the archive is refused.
 */
function archiveRows(html: string): Cell[][] | null {
  const tokens: HtmlToken[] = [];
  const open: number[] = [];
  // The elements open before the archive, each with its token and whether it hides what it
  // holds, as far as end tags say. Nothing a browser would close by itself is closed here, and an
  // end tag never closes past an element that hides unless it names that element, so this errs
  // toward refusing (F-359-R1-02, R2-01).
  const elements: { name: string; at: number; hides: boolean }[] = [];
  let archive: number | undefined;
  let ancestors = 0;
  let depth = 0;
  let caption = false;
  for (const token of htmlTokens(html)) {
    tokens.push(token);
    if (
      !caption &&
      token.kind === 'text' &&
      html.slice(token.start, token.end).includes('Table 1.')
    ) {
      caption = true;
      archive = open.at(-1);
      if (archive !== undefined) {
        depth = 1;
        ancestors = lastIndex(elements, (e) => e.at === archive);
      }
      continue;
    }
    if (token.kind !== 'start' && token.kind !== 'end') continue;
    if (archive === undefined) {
      if (token.kind === 'end') {
        const at = lastIndex(elements, (e) => e.name === token.name);
        if (at >= 0 && !elements.slice(at + 1).some((e) => e.hides)) elements.length = at;
      }
      if (token.name === 'table' && token.kind === 'start' && caption) {
        archive = tokens.length - 1;
        ancestors = elements.length;
        depth = 1;
        continue;
      }
      if (token.kind === 'start' && !VOID.has(token.name)) {
        elements.push({
          name: token.name,
          at: tokens.length - 1,
          hides:
            HIDING.has(token.name) || token.attributes.some((a) => a === 'hidden' || a === 'style'),
        });
      }
      if (token.name === 'table') {
        if (token.kind === 'start') open.push(tokens.length - 1);
        else open.pop();
      }
      continue;
    }
    if (token.name !== 'table') continue;
    depth += token.kind === 'start' ? 1 : -1;
    if (depth === 0) break;
  }
  if (archive === undefined) return null;
  if (depth !== 0) throw new PriceSheetError('the gas price archive’s table does not end');
  // Nothing around the archive, nor its own tag, may hide it: a hidden draft before the table
  // shown is refused, never read (F-359-R1-02).
  const tag = (at: number) => {
    const token = tokens[at];
    return token?.kind === 'start' ? token : null;
  };
  const own = tag(archive);
  if (
    !own ||
    /[<>]/.test(html.slice(own.start + 1, own.end - 1)) ||
    !own.attributes.every((a) => PART_ATTRIBUTES.has(a)) ||
    elements.slice(0, ancestors).some((e) => e.hides)
  ) {
    throw new PriceSheetError(NOT_PLAIN);
  }

  const rows: Cell[][] = [];
  let row: Cell[] | null = null;
  let cell: { name: string; from: number; text: string; plain: boolean } | null = null;
  let inCaption = false;
  for (const token of tokens.slice(archive + 1, -1)) {
    if (token.kind === 'comment' || token.kind === 'raw') throw new PriceSheetError(NOT_PLAIN);
    if (token.kind === 'text') {
      if (cell) cell.text += html.slice(token.start, token.end);
      if (cell || inCaption || /^[\t\n\f\r ]*$/.test(html.slice(token.start, token.end))) continue;
      throw new PriceSheetError(NOT_PLAIN);
    }
    // A tag with markup in its quoted attributes: the cells' text is read with tags removed
    // (F-356-R1-02).
    if (/[<>]/.test(html.slice(token.start + 1, token.end - 1))) {
      throw new PriceSheetError(MARKUP);
    }
    if (token.name === 'table') throw new PriceSheetError(TABLE_IN_TABLE);
    const part = TABLE_PARTS.has(token.name);
    if (part && !token.attributes.every((a) => PART_ATTRIBUTES.has(a))) {
      throw new PriceSheetError(NOT_PLAIN);
    }
    if (cell) {
      if (!part) {
        cell.plain &&= PLAIN_TAGS.has(token.name) && token.attributes.length === 0;
        cell.text += ' ';
        continue;
      }
      if (token.kind !== 'end' || token.name !== cell.name) throw new PriceSheetError(NOT_PLAIN);
      row?.push({ html: html.slice(cell.from, token.start), text: cell.text, plain: cell.plain });
      cell = null;
      continue;
    }
    if (inCaption) {
      if (token.name === 'caption' && token.kind === 'end') inCaption = false;
      else if (part) throw new PriceSheetError(NOT_PLAIN);
      continue;
    }
    const opening = token.kind === 'start';
    if (token.name === 'tr') {
      if (opening === (row !== null)) throw new PriceSheetError(NOT_PLAIN);
      if (row) rows.push(row);
      row = opening ? [] : null;
    } else if (token.name === 'td' || token.name === 'th') {
      if (!opening || !row) throw new PriceSheetError(NOT_PLAIN);
      cell = { name: token.name, from: token.end, text: '', plain: true };
    } else if (token.name === 'caption' && opening && !row) {
      inCaption = true;
    } else if (!part || token.name === 'caption' || row) {
      throw new PriceSheetError(NOT_PLAIN);
    }
  }
  if (row || cell || inCaption) throw new PriceSheetError(NOT_PLAIN);
  return rows;
}

/** A header cell's words: its tags removed, its spaces made one, in lower case. */
const heading = (cell: Cell) =>
  decodeReferences(cell.text).replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The gas reference prices of the province's price archive (Table 1 of
 * https://www.alberta.ca/alberta-natural-gas-reference-price): one row a year, twelve months.
 * The table is read from whole tags (F-359). Its first row reads Year, then January to December,
 * in order, or the archive is refused (F-359-D1-01; the owner, 2026-12-01); every row after it is
 * a year row: its year written plainly and twelve months, or the archive is refused, naming the
 * row (F-356); a table inside the table refuses it too (D1-04). A header or price cell holds the
 * text and bare inline tags only (F-359-D1-02; the owner, 2026-12-01). Months not yet published
 * are blank and left out. Every year from 1994 to the last is there once, or the archive is
 * refused.
 */
export function gasReferenceTable(html: string): PriceRow[] {
  const table = archiveRows(html);
  if (table === null) return [];
  const [header, ...yearRows] = table;
  if (
    header?.length !== 13 ||
    !header.every((cell, i) => cell.plain && heading(cell) === HEADINGS[i])
  ) {
    throw new PriceSheetError(HEADER);
  }
  const rows: PriceRow[] = [];
  const years = new Set<number>();
  yearRows.forEach((raw, index) => {
    const position = index + 2;
    const found = raw[0] === undefined ? 'refused' : yearOf(raw[0].html);
    if (typeof found !== 'object' || raw.length !== 13) {
      throw new PriceSheetError(
        `row ${String(position)} of the gas price archive: its year is not written plainly, or it has not twelve months`,
      );
    }
    const year = found.year;
    if (year < 1994 || year > 2100) return;
    if (years.has(year)) {
      throw new PriceSheetError(`the gas price archive has two rows for ${String(year)}`);
    }
    years.add(year);
    raw.slice(1).forEach((cell, i) => {
      const month = monthKey(year, i + 1);
      // Its text as the tokenizer read it: a visible `<` stays in it (F-359-R1-01).
      const text = cellWords(cell.text);
      // A blank cell is a month not yet published; anything else is a price read exactly, or the
      // archive is refused, naming the month only (F-332-5-R1-02).
      if (cell.plain && text === '') return;
      const price = cell.plain ? priceOf(text) : null;
      if (price === null) {
        throw new PriceSheetError(
          `${month}: the gas reference price is not in a form the reader takes`,
        );
      }
      rows.push({ series: 'gas_reference', month, price });
    });
  });
  const last = Math.max(...years);
  for (let year = 1994; year < last; year++) {
    if (!years.has(year)) {
      throw new PriceSheetError(`the gas price archive has no row for ${String(year)}`);
    }
  }
  return rows;
}

/**
 * The production month of a monthly reference price calculation, from its file's name as the
 * province's open data site has it: rp199412.pdf, energy-rp201912.pdf,
 * energy-monthly-reference-price-calculations-1996-12.pdf,
 * 2016-01-monthly-reference-price-calculations-january-2016.pdf.
 */
export function sheetMonth(fileName: string): string | null {
  const name = fileName.toLowerCase();
  // "energy-rp201912.pdf" too: July to December 2019 (F-343).
  const short = /(?:^|-)rp(\d{4})(\d{2})\.pdf$/.exec(name);
  const long = /(?:^|-)(\d{4})-(\d{2})(?:-|\.pdf$)/.exec(name);
  const found = short ?? long;
  if (!found) return null;
  const year = Number(found[1]);
  const month = Number(found[2]);
  return year >= 1994 && year <= 2100 && month >= 1 && month <= 12 ? monthKey(year, month) : null;
}

// The liquids' and sulphur's lines of a monthly sheet, as `pdftotext -raw` gives them: the name
// at the start of a line, then the price, its unit after it or not at all (1998). A name in any
// case: four sheets of 1996 write them in capitals (F-354). No `u` flag, so no character above
// U+007F (the long s, the Kelvin sign) is taken for a letter of a name.
const SHEET_LINES: readonly [RegExp, PriceSeriesKey][] = [
  // On one line in the sheets checked of 2010, 2018 and 2022 to 2026; the December 2012 sheet
  // sets the name apart from its price, so such months stay missing (and block an estimate).
  [/^Methane ISC Par Price\b/i, 'methane_isc_par'],
  [/^Ethane Reference Price\b/i, 'ethane_reference'],
  [/^Ethane Par Price\b/i, 'ethane_par'],
  [/^Propane Reference Price\b/i, 'propane_reference'],
  [/^Propane Spec Reference Price\b/i, 'propane_spec_reference'],
  [/^Propane Mix Reference Price\b/i, 'propane_mix_reference'],
  [/^Propane Par Price\b/i, 'propane_par'],
  [/^Propane Floor Price\b/i, 'propane_floor'],
  // "Butane" in the sheets of the 1990s.
  [/^Butanes? Reference Price\b/i, 'butanes_reference'],
  [/^Butanes Spec Reference Price\b/i, 'butanes_spec_reference'],
  [/^Butanes Mix Reference Price\b/i, 'butanes_mix_reference'],
  [/^Butanes? Par Price\b/i, 'butanes_par'],
  [/^Butanes? Floor Price\b/i, 'butanes_floor'],
  [/^Pentanes(?: Plus)? Reference Price\b/i, 'pentanes_plus_reference'],
  [/^Pentanes Plus Spec Reference Price\b/i, 'pentanes_plus_spec_reference'],
  [/^Pentanes Plus Mix Reference Price\b/i, 'pentanes_plus_mix_reference'],
  [/^Pentanes(?: Plus)? Par Price\b/i, 'pentanes_plus_par'],
  [/^Sulphur Default Price\b/i, 'sulphur_default'],
];

// The price and its unit after a series' name: "$904.18/m3", "6.27 $/GJ", "84.22 /tonne", "123.06",
// or the unit written without "/" ("$3.45GJ", 2008; F-352). Any unit written is captured, and must
// then be one unitOf knows (F-343), so any other word after an amount refuses the sheet.
const AFTER_NAME =
  /^\s*\$?\s*([-\u2212\u2013]?[\d,]+(?:\.\d+)?)\s*(\$\s*)?(?:\/\s*(\S+)|([A-Za-z]\S*))?\s*$/;

// Every series' name where it starts anywhere in a line, in SHEET_LINES' order, so that a line
// holding two ("Ethane Reference Price 1.25 Ethane Par Price 1.30", 2000 and 2001; F-352) is cut
// into one piece for each.
const SHEET_NAMES = new RegExp(
  SHEET_LINES.map(([name]) => `(?:${name.source.replace(/^\^/, '\\b')})`).join('|'),
  'gi',
);

// A series' name as a heading of the sheet's own month ("Sulphur Default Price: November 2001"):
// not an amount (F-352).
const HEADING = /^\s*:\s*([A-Za-z]+)\s+(\d{4})\s*$/;

// The sulphur default price set in a sentence under that heading (2001-11 and 2001-12; F-352):
// "The sulphur default price for November 2001 is 1.25 $ / tonne".
const SULPHUR_SENTENCE = /^The sulphur default price for\b/i;
const SULPHUR_SENTENCE_WHOLE = /^The sulphur default price for ([A-Za-z]+) (\d{4}) is (.+?)\.?$/i;

/** The units the sheets write, 1994 to 2026: GJ, m3, m³, tonne, in any case (F-343). */
const UNITS: Readonly<Record<string, RoyaltyPriceUnit>> = {
  gj: '$/GJ',
  m3: '$/m3',
  'm³': '$/m3',
  tonne: '$/tonne',
};

/** A written unit as a series' unit; undefined when none is written; null when it is unknown. */
function unitOf(written: string | undefined): RoyaltyPriceUnit | null | undefined {
  if (written === undefined) return undefined;
  return UNITS[written.toLowerCase()] ?? null;
}

export class PriceSheetError extends Error {}
/**
 * A file listed for one month that is another month's (the listing is wrong): left out, and
 * recorded with the month it says (F-343; the owner, 2026-11-30). `month` is that month.
 */
export class WrongMonthError extends PriceSheetError {
  readonly month: string | null;
  constructor(message: string, month: string | null) {
    super(message);
    this.month = month;
  }
}
/** A letter linked for one month that is another month's: the page's link is wrong. */
export class LetterMonthError extends WrongMonthError {}
/** A sheet whose own headings name another month than its listing (F-343). */
export class SheetMonthError extends WrongMonthError {}
/**
 * A sheet with prices but no heading that says its month, or headings that disagree (F-343):
 * not read, its month left as it was. Not a PriceSheetError: it does not stop the run.
 */
export class SheetUnreadError extends Error {}
/** Two files for one month that disagree, or cannot both be read (F-343): the run stops. */
export class PriceConflictError extends PriceSheetError {}

const MONTH_WORDS =
  'January|February|March|April|May|June|July|August|September|October|November|December';
// The headings that say a sheet's production month, as every era writes them (checked against
// all 371 sheets listed, 1994 to 2026, on 2026-11-30): the month alone on its line ("December
// 1994"), which every sheet has among the first four lines of its first page, so only there; "Natural Gas Reference
// Price: June 1997"; and "Monthly Reference Price Calculations - June 2023". Any space between
// the words, a line break too, since the PDF tool can wrap a heading (F-343-R1-02).
const ALONE = new RegExp(`^[ \\t]*(${MONTH_WORDS})\\s+(\\d{4})[ \\t\\r]*$`, 'gim');
const TITLES = [
  new RegExp(
    `^[ \\t]*Natural\\s+Gas\\s+Reference\\s+Price:\\s*(${MONTH_WORDS})\\s+(\\d{4})[ \\t\\r]*$`,
    'gim',
  ),
  new RegExp(
    `^[ \\t]*Monthly\\s+Reference\\s+Price\\s+Calculations\\s*[-–—]\\s*(${MONTH_WORDS})\\s+(\\d{4})[ \\t\\r]*$`,
    'gim',
  ),
];
/** How many lines at the top of the first page a month alone on its line may stand in. */
const HEAD_LINES = 4;

/** The top of the first page: its first HEAD_LINES lines that are not blank, and the line after. */
function pageHead(page: string): string {
  const lines = page.split('\n');
  let seen = 0;
  let end = 0;
  while (end < lines.length && seen <= HEAD_LINES) {
    if ((lines[end] ?? '').trim() !== '') seen++;
    end++;
  }
  // The line after them is kept only so that a month wrapped from the last of them still reads.
  const head = lines.slice(0, end);
  const last = head.at(-1);
  if (seen > HEAD_LINES && last !== undefined && !/^\s*\d{4}\s*$/.test(last)) head.pop();
  return head.join('\n');
}

/** Every production month a sheet's headings name (YYYY-MM), each once, in order. */
export function sheetStatedMonths(rawText: string): string[] {
  const months = new Set<string>();
  const add = (m: RegExpMatchArray) => {
    const month = monthOf(m[1] ?? '', m[2] ?? '');
    if (month !== null) months.add(month);
  };
  // The first page only: a date at the top of a later page is not the sheet's (F-343-R2-01).
  for (const m of pageHead(rawText.split('\f')[0] ?? '').matchAll(ALONE)) add(m);
  for (const title of TITLES) for (const m of rawText.matchAll(title)) add(m);
  return [...months].sort();
}

/**
 * The liquids' and sulphur's prices of one monthly sheet. A price whose unit is not its series'
 * unit, a unit not known, or two different prices for one series refuse the sheet: the load
 * stops rather than keep a wrong price. A sheet whose headings name another month than `month`
 * (the listing's) is another month's file (SheetMonthError: left out, recorded). A sheet with
 * prices whose headings name no month, or more than one, is not read (SheetUnreadError).
 */
export function sheetPrices(rawText: string, month: string): PriceRow[] {
  const found = new Map<PriceSeriesKey, string>();
  // A unit refused is thrown only once the sheet is known to be this month's (F-343-R1-03).
  let refused: PriceSheetError | null = null;
  // One amount for one series, or the sheet refused (the reason kept until the sheet is known to
  // be this month's).
  const take = (series: PriceSeriesKey, rest: string, mustHave: boolean): void => {
    const after = AFTER_NAME.exec(rest);
    const price = after ? priceOf(after[1] ?? '') : null;
    if (!after || price === null) {
      // A name with no amount after it (alone, or with its unit only, as the older sheets set
      // it) is missing; an amount the reader cannot take exactly refuses the sheet (F-332-5). A
      // piece of a line holding several names must hold its amount (F-352-D1-01, R1-01).
      if (mustHave || /\d/.test(rest.replace(/\/\s*\S+\s*$/, ''))) {
        refused ??= new PriceSheetError(
          `${month}: ${series}: its price is not in a form the reader takes`,
        );
      }
      return;
    }
    const unit = unitOf(after[3] ?? after[4]);
    const expected = priceSeries(series)?.unit;
    if (unit === null) {
      refused ??= new PriceSheetError(`${month}: ${series} given in an unknown unit`);
      return;
    }
    if (unit !== undefined && unit !== expected) {
      refused ??= new PriceSheetError(
        `${month}: ${series} given in ${unit}, expected ${String(expected)}`,
      );
      return;
    }
    const before = found.get(series);
    if (before !== undefined && before !== price) {
      // The month and the series only: no amount reaches the log (F-332-2-D1-03).
      refused ??= new PriceSheetError(`${month}: ${series} given twice, at different amounts`);
      return;
    }
    found.set(series, price);
  };
  for (const line of rawText.split(/\r?\n/)) {
    const text = line.trim();
    if (SULPHUR_SENTENCE.test(text)) {
      const whole = SULPHUR_SENTENCE_WHOLE.exec(text);
      const said = whole ? monthOf(whole[1] ?? '', whole[2] ?? '') : null;
      if (!whole || said === null) {
        refused ??= new PriceSheetError(
          `${month}: sulphur_default: its price is not in a form the reader takes`,
        );
      } else if (said !== month) {
        refused ??= new PriceSheetError(`${month}: sulphur_default: a sentence for another month`);
      } else {
        take('sulphur_default', whole[3] ?? '', true);
      }
      continue;
    }
    // The line's names, the first at its start; text before it means the line is not read.
    const names = [...text.matchAll(SHEET_NAMES)];
    if (names[0]?.index !== 0) continue;
    names.forEach((name, i) => {
      const series = SHEET_LINES.find(([pattern]) => pattern.test(name[0]))?.[1];
      if (series === undefined) return;
      const next = names[i + 1];
      const rest = text.slice(name.index + name[0].length, next?.index ?? text.length);
      const heading = HEADING.exec(rest);
      if (heading && next === undefined) {
        // A heading of the sheet's own month holds no price; of another month, the sheet is
        // refused.
        if (monthOf(heading[1] ?? '', heading[2] ?? '') !== month) {
          refused ??= new PriceSheetError(`${month}: ${series}: a heading for another month`);
        }
        return;
      }
      // On a line holding several names, each holds its amount, the last too (F-352-R1-01).
      take(series, rest.replace(/^\s*:/, ''), names.length > 1);
    });
  }
  if (found.size === 0 && refused === null) return [];
  // Another month's sheet, by its own one heading, is set aside whatever it holds; otherwise a
  // price refused stops the run; then a sheet whose headings name no month, or several, is unread.
  const stated = sheetStatedMonths(rawText);
  if (stated.length === 1 && stated[0] !== month) {
    throw new SheetMonthError(`${month}: the sheet is for ${String(stated[0])}`, stated[0] ?? null);
  }
  if (refused !== null) throw refused;
  if (stated.length !== 1) {
    throw new SheetUnreadError(
      `${month}: the sheet's headings name ${stated.length === 0 ? 'no month' : 'more than one month'}`,
    );
  }
  return [...found].map(([series, price]) => ({ series, month, price }));
}

/** A par price letter linked from the province's oil par prices page, and its month. */
export interface ParLetterLink {
  month: string;
  url: string;
}

/**
 * The letters of https://www.alberta.ca/oil-par-prices: each month's link, named "January, 2012".
 * Their plain-http addresses are asked for over https (the province's server answers only there).
 */
export function parLetterLinks(html: string): ParLetterLink[] {
  // Every link, two for one month included: they are compared after both are read (F-343).
  const links: ParLetterLink[] = [];
  // One table a year, headed "2012 by month"; each link's text is its month. Where a link also
  // says "January, 2012", the two must agree.
  const tables = html.split(/(?=<th[^>]*>\s*\d{4} by month\s*<\/th>)/);
  for (const table of tables) {
    const year = /^<th[^>]*>\s*(\d{4}) by month/.exec(table)?.[1];
    if (year === undefined) continue;
    const pattern =
      /<a href="https?:\/\/inform\.energy\.gov\.ab\.ca\/(Documents\/Published\/IL-\d{4}-\d{1,3}\.pdf)"([^>]*)>([^<]*)<\/a>/g;
    for (const m of table.matchAll(pattern)) {
      const month = monthOf(cellText(m[3] ?? ''), year);
      const labelled = /aria-label="([A-Za-z]+),\s*(\d{4})"/.exec(m[2] ?? '');
      if (month === null) continue;
      if (labelled && monthOf(labelled[1] ?? '', labelled[2] ?? '') !== month) continue;
      links.push({ month, url: `https://inform.energy.gov.ab.ca/${m[1] ?? ''}` });
    }
  }
  return links.sort((a, b) => a.month.localeCompare(b.month) || a.url.localeCompare(b.url));
}

const OIL_SERIES: readonly PriceSeriesKey[] = [
  'oil_light_par',
  'oil_medium_par',
  'oil_heavy_par',
  'oil_ultra_heavy_par',
];

/**
 * A row's name in a letter's table, at the start of its line (F-350-R1-02): "Ultra Heavy" (a space
 * or a hyphen between) before "Heavy", so one is never taken for the other; any case.
 */
const OIL_ROW = /^[ \t]*(?:(ultra[\s-]+heavy)|(light)|(medium)|(heavy))\b/gim;

/**
 * What stands between a row's name and its price, its spaces and line breaks made one space: the
 * letters' own wording, nothing else (F-350-D1-01, R1-01). "Oil", then its density in kilograms per
 * cubic metre in whole numbers ("less than 850 …", "greater than or equal to 850 … and less than
 * 900 …"), each part optional, then a "$". A density cut by its price is not this wording.
 */
const OIL_ROW_TEXT =
  /^(?:oil)?(?: ?(?:less than|greater than or equal(?: to)?) \d{1,4} kilograms per cubic metres?(?: and less than \d{1,4} kilograms per cubic metres?)?)? ?\$?$/i;

/**
 * The four oil par prices of one letter (`pdftotext -raw`): its month from "Par Prices for
 * January 2026 Production Month" (or "Par Prices - January 2012 …"), which must be the month the
 * page linked it for; the prices from the table on its first page, between "$/M3" and "For further
 * information", each bound to its row's name (F-350): light, medium, heavy, ultra heavy, in any
 * order. Anything else refuses it, naming the month and a fixed reason only.
 */
export function parLetterPrices(rawText: string, month: string): PriceRow[] {
  // A hyphen or a dash, as the PDF tool gives it (poppler: "–"; xpdf: "-").
  const said = /Par Prices\s*(?:[-–—]|for)\s*([A-Za-z]+)\s+(\d{4})\s+Production Month/i.exec(
    rawText,
  );
  const letterMonth = said ? monthOf(said[1] ?? '', said[2] ?? '') : null;
  if (letterMonth !== month) {
    throw new LetterMonthError(`${month}: the letter is for ${String(letterMonth)}`, letterMonth);
  }
  // "$/M3", or "$/M" and its superscript 3 on the next line (poppler).
  const unit = /\$\/M\s*3/.exec(rawText);
  const end = rawText.search(/For further information/i);
  if (!unit || end < unit.index) throw new PriceSheetError(`${month}: no par price table`);
  const table = rawText.slice(unit.index + unit[0].length, end);
  // Each row's name exactly once (F-350): where it stands, and its series.
  const names: { at: number; end: number; series: number }[] = [];
  for (const m of table.matchAll(OIL_ROW)) {
    const series = [m[2], m[3], m[4], m[1]].findIndex((group) => group !== undefined);
    names.push({ at: m.index, end: m.index + m[0].length, series });
  }
  if (
    names.length !== OIL_SERIES.length ||
    new Set(names.map((name) => name.series)).size !== OIL_SERIES.length
  ) {
    throw new PriceSheetError(`${month}: a par price row missing or repeated`);
  }
  // A grade's word anywhere else ("Extra-Heavy Oil") is a row the reader cannot name: refused,
  // never read as one it knows (F-350-R1-02).
  let rest = table;
  for (const name of names) {
    rest = rest.slice(0, name.at) + ' '.repeat(name.end - name.at) + rest.slice(name.end);
  }
  if (/light|medium|heavy|ultra/i.test(rest)) {
    throw new PriceSheetError(`${month}: a par price row not in a form the reader takes`);
  }
  // Every number with a point, taken whole (F-332-5-D1-01): "1,234.56" is 1234.56, never 234.56.
  // Each must be a price exactly, with nothing like a sign before it, or the letter is refused:
  // oil par prices are not negative, and a dash there may be a separator; neither is guessed.
  const prices: (string | undefined)[] = [];
  for (const m of table.matchAll(/(?<![\d.,])\d[\d,]*\.\d+/g)) {
    const token = m[0];
    // The whole field: a letter or a digit right against it ("1.23E+2"), or a point and a digit
    // after it, is not a price written whole (F-332-5-R1-01).
    const next = table.slice(m.index + token.length, m.index + token.length + 2);
    const prior = table.slice(0, m.index).at(-1) ?? '';
    if (/^[A-Za-z_]/.test(next) || /^\.\d/.test(next) || /[A-Za-z_]/.test(prior)) {
      throw new PriceSheetError(`${month}: a par price not in a form the reader takes`);
    }
    const before =
      table
        .slice(0, m.index)
        .replace(/[\s$]+$/, '')
        .at(-1) ?? '';
    if ('-\u2212\u2013\u2014('.includes(before) && before !== '') {
      throw new PriceSheetError(`${month}: a par price with a sign or a dash before it`);
    }
    if (!/^(?:\d{1,3}(?:,\d{3})+|\d{1,4})\.\d{2}$/.test(token)) {
      throw new PriceSheetError(`${month}: a par price not in a form the reader takes`);
    }
    // Only where the letters put a price (F-350-D1-01): alone on its line, a "$" before it
    // allowed, or ending a row's line after its density ("… per cubic metre 111.11"). Any other
    // number with a point, a density written with one included, refuses the letter, so it is
    // never taken for a price that is missing.
    const lineStart = table.lastIndexOf('\n', m.index) + 1;
    const lineEnd = table.indexOf('\n', m.index);
    const lead = table.slice(lineStart, m.index);
    const tail = table.slice(m.index + token.length, lineEnd < 0 ? table.length : lineEnd);
    if (!/^\s*$/.test(tail) || !/(?:^|cubic metres?)\s*\$?\s*$/i.test(lead)) {
      throw new PriceSheetError(`${month}: a number where no par price stands`);
    }
    // The row it belongs to: the nearest name before it.
    const owner = names.filter((name) => name.at < m.index).at(-1);
    if (owner === undefined) {
      throw new PriceSheetError(`${month}: a par price before its row's name`);
    }
    if (prices[owner.series] !== undefined) {
      throw new PriceSheetError(`${month}: a par price row without exactly one price`);
    }
    // From its name to its price, the row's own wording only, so a density cut over lines is
    // never taken for its price (F-350-R1-01).
    if (!OIL_ROW_TEXT.test(table.slice(owner.end, m.index).replace(/\s+/g, ' ').trim())) {
      throw new PriceSheetError(`${month}: a par price row not in a form the reader takes`);
    }
    prices[owner.series] = token.replaceAll(',', '');
  }
  return OIL_SERIES.map((series, i) => {
    const price = prices[i];
    if (price === undefined) {
      throw new PriceSheetError(`${month}: a par price row without exactly one price`);
    }
    return { series, month, price };
  });
}

/** A price and the address of the file it was read from. */
export interface SourcedPrice extends PriceRow {
  source: string;
}

/**
 * Why a file the loader asked for was not read (F-351): not fetched (or its year's listing not
 * read); a scan (no price in its text, pictures in the file); no price in its text otherwise; no
 * month, or several, in its headings; another month's file by its own word; or a listed file that
 * names no month of its year, or is not at the province's address (it covers no month).
 */
export const UNREAD_REASONS = [
  'not-fetched',
  'scanned',
  'no-prices',
  'no-month',
  'other-month',
  'unlisted',
] as const;
export type UnreadReason = (typeof UNREAD_REASONS)[number];

/** Which of the province's files give a series: the gas archive, the monthly sheets or the oil letters. */
export function seriesSource(key: string): 'gas' | 'sheet' | 'letter' | null {
  if (!SERIES_BY_KEY.has(key)) return null;
  if (key === 'gas_reference') return 'gas';
  return key.startsWith('oil_') ? 'letter' : 'sheet';
}

/**
 * A file not read (F-351): its address, its kind, the months it is listed for (YYYY-MM, both
 * included; null for a file that covers no month) and why.
 */
export interface UnreadFile {
  url: string;
  kind: 'sheet' | 'letter';
  first: string | null;
  last: string | null;
  reason: UnreadReason;
}

/** What reading one fetched file gave: its prices, or why not, or the month it names itself. */
export interface FileOutcome {
  rows: PriceRow[] | null;
  reason?: UnreadReason;
  otherMonth?: string;
}

/**
 * Reads one fetched file (F-351): `text` gives its text (pdftotext), `read` its prices, `hasImages`
 * whether the file holds pictures (pdfimages). A file that gives no price, or whose text names no
 * month, is a scan when the file holds pictures and its text has no amount with a decimal point
 * (a scanned sheet's text is its page headings only; an ordinary sheet holds a logo too, and many
 * amounts). Another month's file, by its own word, gives that month; a sheet whose headings name no
 * month or several is `no-month`; a file the reader refuses (PriceSheetError) stops the run, as
 * before. Text that cannot be had is `no-prices`. No price is written in a reason.
 */
export function readOutcome(
  text: () => string,
  read: (raw: string) => PriceRow[],
  hasImages: () => boolean,
): FileOutcome {
  let raw: string;
  try {
    raw = text();
  } catch {
    return { rows: null, reason: 'no-prices' };
  }
  const scanned = () => !/\d[.,]\d/.test(raw) && hasImages();
  try {
    const rows = read(raw);
    if (rows.length > 0) return { rows };
    return { rows: null, reason: scanned() ? 'scanned' : 'no-prices' };
  } catch (error) {
    if (error instanceof WrongMonthError) {
      if (error.month !== null) return { rows: null, otherMonth: error.month };
      return { rows: null, reason: scanned() ? 'scanned' : 'no-month' };
    }
    if (error instanceof SheetUnreadError) return { rows: null, reason: 'no-month' };
    throw error;
  }
}

/** One file the loader asked for: its kind, its month, and its prices, or null when not read. */
export interface PriceFile {
  kind: 'sheet' | 'letter';
  month: string;
  url: string;
  rows: readonly PriceRow[] | null;
  /** Why it was not read, when `rows` is null (F-351); a file read with no price is `no-prices`. */
  reason?: UnreadReason;
  /**
   * The month the file names itself when that is another month (YYYY-MM): the listing is wrong,
   * so it is set aside and recorded after its address (`#for-1997-11`). Only a month the file
   * names; a file that names none is unread, and compared as such (F-343-R1-01).
   */
  otherMonth?: string;
}

/** Unread files in a fixed order: by address, then by the months they are listed for. */
export const byUnread = (a: UnreadFile, b: UnreadFile) =>
  a.url.localeCompare(b.url) || (a.first ?? '').localeCompare(b.first ?? '');

const byKey = (a: SourcedPrice, b: SourcedPrice) =>
  a.series.localeCompare(b.series) || a.month.localeCompare(b.month);

/**
 * The prices of every file read, one per series and month (F-343; the owner, 2026-11-30). A file
 * alone for its month: its prices, or, when it was not read or gave none, its address among the
 * unread (its month keeps what it had). A file that names another month itself (`otherMonth`) is
 * not compared with its listed month's: its address and that month are among the unread. Two or more files of one kind for one month must all be
 * read and give the same series at the same prices: then the prices of the lowest address, so the
 * result does not depend on which download finished first; anything else stops the run
 * (PriceConflictError). Prices given beside them (the gas table) are checked the same way. No
 * price is written in an error.
 */
export function reconcilePrices(
  files: readonly PriceFile[],
  given: readonly SourcedPrice[] = [],
): { rows: SourcedPrice[]; unread: UnreadFile[] } {
  const groups = new Map<string, PriceFile[]>();
  const unread: UnreadFile[] = [];
  for (const file of files) {
    // Another month's file, by its own word, is not this month's: set aside, recorded for the
    // month it is listed for.
    if (file.otherMonth !== undefined && file.otherMonth !== file.month) {
      unread.push({
        url: `${file.url}#for-${file.otherMonth}`,
        kind: file.kind,
        first: file.month,
        last: file.month,
        reason: 'other-month',
      });
      continue;
    }
    const key = `${file.kind}|${file.month}`;
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }
  const rows: SourcedPrice[] = [];
  for (const [key, group] of groups) {
    const sorted = [...group].sort((a, b) => a.url.localeCompare(b.url));
    if (sorted.length === 1) {
      const [file] = sorted;
      if (!file) continue;
      if (!file.rows || file.rows.length === 0) {
        unread.push({
          url: file.url,
          kind: file.kind,
          first: file.month,
          last: file.month,
          reason: file.reason ?? 'no-prices',
        });
      } else for (const row of file.rows) rows.push({ ...row, source: file.url });
      continue;
    }
    if (sorted.some((f) => !f.rows || f.rows.length === 0)) {
      throw new PriceConflictError(
        `${key}: ${String(sorted.length)} files listed, not all could be read`,
      );
    }
    const prices = sorted.map((f) => new Map((f.rows ?? []).map((r) => [r.series, r.price])));
    const [first, ...rest] = prices;
    for (const other of rest) {
      const same =
        other.size === first?.size &&
        [...first].every(([series, price]) => {
          const theirs = other.get(series);
          return theirs !== undefined && samePrice(price, theirs);
        });
      if (!same) {
        throw new PriceConflictError(
          `${key}: ${String(sorted.length)} files listed give different prices (${sorted.map((f) => f.url).join(', ')})`,
        );
      }
    }
    const chosen = sorted[0];
    for (const row of chosen?.rows ?? []) rows.push({ ...row, source: chosen?.url ?? '' });
  }
  // One price per series and month across kinds too.
  const seen = new Map<string, SourcedPrice>();
  for (const row of [...given, ...rows]) {
    const key = `${row.series}|${row.month}`;
    const before = seen.get(key);
    if (before === undefined) seen.set(key, row);
    else if (!samePrice(before.price, row.price)) {
      throw new PriceConflictError(`${key}: given twice, at different prices`);
    } else if (row.source < before.source) seen.set(key, row);
  }
  return { rows: [...seen.values()].sort(byKey), unread: unread.sort(byUnread) };
}

/** A year's list of monthly sheets on the open data site, as read (F-343). */
export type SheetListing =
  | { kind: 'not-published' }
  | { kind: 'unread' }
  | { kind: 'listed'; sheets: { month: string; url: string }[]; unread: string[] };

/**
 * A year's listing (package_show) by its answer. Not published only for the site's own answer
 * for a year it does not have (404, `success: false`, a "Not Found Error"); any other failure,
 * a body that is not the site's answer, or one with no list of files, is not read (F-332-D1-03,
 * F-343-D1-05). Every PDF listed is a sheet, two for one month included; one whose name gives no
 * month, a month of another year, or an address not the province's (`allowed`) is not read, and
 * one at a foreign address is recorded as the listing's own address with a mark, never fetched
 * (F-343-D1-06). Other files (the dataset's link back) are not sheets.
 */
export function sheetListing(
  status: number,
  body: string,
  year: number,
  listingUrl: string,
  allowed: (url: string) => boolean,
): SheetListing {
  let answer: unknown;
  try {
    answer = JSON.parse(body);
  } catch {
    return { kind: 'unread' };
  }
  const reply = (answer ?? {}) as {
    success?: unknown;
    error?: { __type?: unknown };
    result?: { resources?: unknown };
  };
  if (status === 404) {
    return reply.success === false && reply.error?.__type === 'Not Found Error'
      ? { kind: 'not-published' }
      : { kind: 'unread' };
  }
  if (status !== 200 || reply.success !== true || !Array.isArray(reply.result?.resources)) {
    return { kind: 'unread' };
  }
  const sheets: { month: string; url: string }[] = [];
  const unread: string[] = [];
  let foreign = 0;
  for (const resource of reply.result.resources as unknown[]) {
    const r = (resource ?? {}) as { url?: unknown; format?: unknown };
    const url = typeof r.url === 'string' ? r.url : '';
    const pdf =
      /\.pdf$/i.test(url) || (typeof r.format === 'string' && r.format.toUpperCase() === 'PDF');
    if (!pdf) continue;
    if (!allowed(url)) {
      foreign++;
      continue;
    }
    const month = sheetMonth(url.split('/').pop() ?? '');
    if (month?.startsWith(`${String(year)}-`)) sheets.push({ month, url });
    else unread.push(url);
  }
  if (foreign > 0) unread.push(`${listingUrl}#not-the-province:${String(foreign)}`);
  return { kind: 'listed', sheets, unread };
}
