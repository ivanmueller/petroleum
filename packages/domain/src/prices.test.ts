import { describe, expect, it } from 'vitest';

import {
  LetterMonthError,
  PRICE_SERIES,
  PriceConflictError,
  PriceSheetError,
  SheetMonthError,
  SheetUnreadError,
  WrongMonthError,
  gasReferenceTable,
  monthOf,
  parLetterLinks,
  parLetterPrices,
  priceOf,
  readOutcome,
  reconcilePrices,
  samePrice,
  seriesSource,
  sheetListing,
  sheetMonth,
  sheetPrices,
  sheetStatedMonths,
} from './prices';

// Alberta's royalty prices (F-285): the province's pages and files read as the loader reads them.
// Every price here is made up; the layouts follow the province's own.

describe('the words of a price', () => {
  it('reads a month and a price, never as a float', () => {
    expect(monthOf('January', 2012)).toBe('2012-01');
    expect(monthOf(' december ', '1994')).toBe('1994-12');
    expect(monthOf('Smarch', 2012)).toBeNull();
    expect(priceOf('$1,234.50')).toBe('1234.50');
    expect(priceOf('0.00')).toBe('0.00');
    expect(priceOf('-11.76')).toBe('-11.76');
    expect(priceOf('')).toBeNull();
    expect(priceOf('n/a')).toBeNull();
    // F-332-5: a minus sign or an en dash is a minus; commas only as thousands.
    expect(priceOf('\u221211.76')).toBe('-11.76');
    expect(priceOf('\u2013 11.76')).toBe('-11.76');
    expect(priceOf('$-1,234.50')).toBe('-1234.50');
    expect(priceOf('1,23.40')).toBeNull();
    expect(priceOf('12,34')).toBeNull();
    expect(priceOf('1,234,567.5')).toBeNull();
  });

  it('takes a "$" once, before the digits, and spaces only at the ends or after a mark (F-349)', () => {
    for (const [text, price] of [
      ['$1.23', '1.23'],
      [' 1.23 ', '1.23'],
      [' 1.23 ', '1.23'],
      ['$ 1.23', '1.23'],
      ['-$1.23', '-1.23'],
      ['- $ 1.23', '-1.23'],
      ['$- 1.23', '-1.23'],
      ['- 1.23', '-1.23'],
    ] as const) {
      expect(priceOf(text), text).toBe(price);
    }
    for (const text of [
      '1$2.34',
      '1 2.34',
      '12.34$',
      '12.34 $',
      '1, 234.50',
      '1 ,234.50',
      '$$1.23',
      '$-$1.23',
      '1.2 3',
      '1 .23',
      '1. 23',
      '1 234.50',
      '-',
      '$',
      '--1.23',
      '- -1.23',
      '1.23-',
      '$1.23 4',
    ]) {
      expect(priceOf(text), text).toBeNull();
    }
  });

  it('reads long runs of spaces in linear time (F-349)', () => {
    const spaces = ' '.repeat(100_000);
    const started = Date.now();
    expect(priceOf(`$${spaces}x`)).toBeNull();
    expect(priceOf(`-${spaces}$${spaces}x`)).toBeNull();
    expect(priceOf(`${spaces}x${spaces}`)).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('gives each series one unit', () => {
    const keys = PRICE_SERIES.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('gasReferenceTable', () => {
  const row = (year: string, cells: string[]) =>
    `<tr><td><a href="https://open.alberta.ca/publications/x-${year}">${year}</a></td>${cells
      .map((c) => `<td class="goa-table-number">${c}</td>`)
      .join('')}</tr>`;
  // The header, as the province writes it (F-359-D1-01), and the years between 1994 and 2026,
  // blank (D1-04).
  const HEAD = `<tr><th>Year</th>${[
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ]
    .map((m) => `<th>${m}</th>`)
    .join('')}</tr>`;
  const blankYears = Array.from({ length: 31 }, (_, i) =>
    row(String(2025 - i), Array<string>(12).fill('&nbsp;')),
  ).join('\n');
  const html = `<p>Chart</p><table><tr><td>January</td><td>9.99</td></tr></table>
    <p><strong>Table 1.</strong>&nbsp;Monthly prices</p><table class="table"><thead>${HEAD}</thead><tbody>
    ${row('2026', ['1.11', '2.22', ...Array<string>(10).fill('&nbsp;')])}
    ${blankYears}
    ${row('1994', ['3.33', '4.44', '5.55', '6.66', '7.77', '8.88', '1.01', '1.02', '1.03', '1.04', '1.05', '1.06'])}
    </tbody></table><p><strong>Table 2.</strong></p><table><tr><td>1993</td></tr></table>`;

  it('reads every month of the archive, and leaves out the months not yet published', () => {
    const rows = gasReferenceTable(html);
    expect(rows).toHaveLength(14);
    expect(rows[0]).toEqual({ series: 'gas_reference', month: '2026-01', price: '1.11' });
    expect(rows.find((r) => r.month === '1994-12')?.price).toBe('1.06');
    // The chart's table before the archive is not read.
    expect(rows.some((r) => r.price === '9.99')).toBe(false);
  });

  // F-332-5-D1-03: a minus written as HTML is read; a blank month is still not published.
  it('reads a negative price written with an HTML minus', () => {
    const signed = html.replace(
      '<td class="goa-table-number">&nbsp;</td>',
      '<td class="goa-table-number">&minus;1.23</td>',
    );
    const rows = gasReferenceTable(signed);
    expect(rows.find((r) => r.month === '2026-03')?.price).toBe('-1.23');
    expect(rows.some((r) => r.month === '2026-04')).toBe(false);
    expect(gasReferenceTable(html.replace('2.22', '&#8722;2.22'))[1]?.price).toBe('-2.22');
  });

  // F-332-5-R1-02: a cell with something in it is a price, or the archive is refused.
  it('refuses a cell that is not a blank or a price, naming its month only', () => {
    let message = '';
    try {
      gasReferenceTable(html.replace('2.22', '2,2.22'));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('2026-02: the gas reference price is not in a form the reader takes');
  });

  // F-349: a space, a "$" or a tag inside the digits refuses the archive, never joined to 12.34.
  it('refuses a cell with a space, a "$" or a line break inside its digits', () => {
    for (const cell of ['1 2.34', '1$2.34', '1&nbsp;2.34', '1<br>2.34', '1<br/>2.34', '12.34$']) {
      expect(() => gasReferenceTable(html.replace('2.22', cell)), cell).toThrow(
        '2026-02: the gas reference price is not in a form the reader takes',
      );
    }
    // A year written with inline markup still reads; only a price cell takes a tag as a break
    // (F-349-R1-01).
    const marked = gasReferenceTable(html.replace('>2026</a>', '>20<span>26</span></a>'));
    expect(marked.filter((r) => r.month.startsWith('2026-')).map((r) => r.price)).toEqual([
      '1.11',
      '2.22',
    ]);
    // A tag around the whole price, or a "$" before it, still reads.
    expect(gasReferenceTable(html.replace('2.22', '<span>2.22</span>'))[1]?.price).toBe('2.22');
    expect(gasReferenceTable(html.replace('2.22', '$ 2.22'))[1]?.price).toBe('2.22');
  });

  it('reads nothing without the archive', () => {
    expect(gasReferenceTable('<p>No table</p>')).toEqual([]);
  });

  // F-356: a year written plainly, with inline tags only, or the archive is refused, naming the
  // row, never a price.
  describe('a year not written plainly (F-356)', () => {
    const refusal = (page: string) => {
      try {
        gasReferenceTable(page);
      } catch (error) {
        expect(error).toBeInstanceOf(PriceSheetError);
        return (error as Error).message;
      }
      return 'read';
    };
    const year = (cell: string) => html.replace('>2026</a>', `>${cell}</a>`);
    const ROW =
      'row 2 of the gas price archive: its year is not written plainly, or it has not twelve months';

    it('refuses a year split by a break, a block, a space or a character', () => {
      for (const cell of [
        '20<br>26',
        '20<br/>26',
        '20<BR class="x">26',
        '20</p><p>26',
        // Any block, not only the ones a list would name (F-356-D1-01).
        '20<section>26</section>',
        '20<pre>26</pre>',
        '20 26',
        '20&nbsp;26',
        '20\n26',
        // Encoded spaces (F-356-D1-03).
        '20&#32;26',
        '20&#160;26',
        '20&#xA0;26',
        '20&#x20;26',
        '20-26',
        '202',
        '20266',
        // Digits that could be hidden or moved (F-356-R1-01): only a bare inline tag, or a link.
        '<span hidden>20</span>26',
        '20<span style="display:none">99</span>26',
        '<span class="x">2026</span>',
        '<a hidden href="x">2026</a>',
        '<sup>2026</sup>',
      ]) {
        expect(refusal(year(cell)), cell).toBe(ROW);
      }
    });

    it('reads a year with inline tags, quoted attributes and outer spaces', () => {
      for (const cell of [
        '20<span>26</span>',
        '<strong>2026</strong>',
        ' 2026 ',
        '2026&nbsp;',
        '&#32;2026',
        '<a href="https://open.alberta.ca/x" target="_blank" rel="noopener" title="Year">2026</a>',
        '<a href="https://open.alberta.ca/x"><strong>2026</strong></a>',
      ]) {
        expect(gasReferenceTable(year(cell))[0], cell).toEqual({
          series: 'gas_reference',
          month: '2026-01',
          price: '1.11',
        });
      }
    });

    it('refuses the archive for markup inside an attribute, which could cut a row (F-356-R1-02)', () => {
      const MARKUP = 'the gas price archive holds markup inside an attribute';
      for (const cell of [
        '<a title="See </tr> markup">2026</a>',
        '20<span title="a > b">26</span>',
        '20<br title="a > b">26',
        // A tag left open runs into the next one.
        '20<span 26',
      ]) {
        expect(refusal(year(cell)), cell).toBe(MARKUP);
      }
    });

    it('finds the archive’s own table when its caption is inside it (F-356-R1-03)', () => {
      const captioned = html
        .replace(
          '<p><strong>Table 1.</strong>&nbsp;Monthly prices</p><table class="table">',
          '<table class="table"><caption>Table 1. Monthly prices</caption>',
        )
        .replace('<tr><td><a', '<tr class="r"><td><a');
      expect(gasReferenceTable(captioned)).toHaveLength(14);
      expect(
        refusal(captioned.replace('>2026</a>', '>20<table><tr><th>Note</th></tr></table>26</a>')),
      ).toBe('the gas price archive holds a table inside its table');
    });

    it('refuses a year row without twelve months, and a table inside the table', () => {
      expect(refusal(html.replace('<td class="goa-table-number">1.11</td>', ''))).toBe(ROW);
      // A table in a year cell, with rows before and after it (F-356-D1-04).
      expect(refusal(year('20<table><tbody><tr><td>26</td></tr></tbody></table>'))).toBe(
        'the gas price archive holds a table inside its table',
      );
    });

    // F-359-D1-01: after the header every row is a year row; a heading or a note is not read past.
    it('refuses a heading or note row after the header, and names no price in a refusal', () => {
      for (const extra of [
        '<tr><td><em>Year</em></td><td>Jan</td></tr>',
        '<tr><td><div>Note</div></td></tr>',
      ]) {
        expect(refusal(html.replace('<tbody>', `<tbody>${extra}`)), extra).toBe(ROW);
      }
      expect(refusal(year('20<br>26'))).not.toMatch(/1\.11|2\.22|2026/);
    });
  });

  // F-359: the table, its rows and cells are read from whole tags; what cannot be placed refuses.
  describe('read from whole tags (F-359)', () => {
    const refusal = (page: string) => {
      try {
        gasReferenceTable(page);
      } catch (error) {
        expect(error).toBeInstanceOf(PriceSheetError);
        return (error as Error).message;
      }
      return 'read';
    };
    const NOT_PLAIN = 'the gas price archive is not written as a plain table';
    const NOT_WHOLE = 'the gas price archive is not written as whole tags';
    const HEADER = 'the gas price archive’s header is not the year and the twelve months in order';
    const before = (markup: string) =>
      html.replace('<p><strong>Table 1.', `${markup}<p><strong>Table 1.`);

    it('refuses an end of table inside an attribute in the archive, never reads it short', () => {
      // Before F-359 the table ended inside this title: 1994 was dropped with no word.
      const cut = html.replace('>1995</a>', ' title="</table>">1995</a>');
      expect(refusal(cut)).toBe('the gas price archive holds markup inside an attribute');
      for (const quoted of ["title='</tr><tr>'", 'data-x="<td>"']) {
        expect(refusal(html.replace('>1995</a>', ` ${quoted}>1995</a>`)), quoted).toBe(
          'the gas price archive holds markup inside an attribute',
        );
      }
    });

    it('reads the archive whole past markup in an attribute, a comment or a script before it', () => {
      for (const markup of [
        '<p title="Table 1. </table><table><tr><td>1999</td>">x</p>',
        "<div data-x='</table>' class=a/b=c>y</div>",
        '<p x"y="</table>">z</p>',
        '<!-- Table 1. <table><tr><td>1999</td></tr> -->',
        // `<!-->` and `<!--->` are whole, empty comments.
        '<!--> <!---> <!-- Table 1. <table> -->',
        '<script>var s = "</table> Table 1. <table>";</script>',
        '<style>p::after { content: "</table>"; }</style>',
        '<?xml version="1.0"?><!DOCTYPE html></>',
        '<p>1 < 2</p>',
      ]) {
        expect(gasReferenceTable(before(markup)), markup).toHaveLength(14);
      }
    });

    it('reads tags in any case, and a year in a row heading', () => {
      const shouting = html
        .replaceAll('<td class="goa-table-number">', '<TD class="goa-table-number">')
        .replaceAll('</td>', '</TD >')
        .replaceAll('<tr>', '<Tr>')
        .replace('</tbody></table>', '</tbody></TABLE >');
      expect(gasReferenceTable(shouting)).toEqual(gasReferenceTable(html));
      const heading = html.replace(/<td>(<a [^>]*>2026<\/a>)<\/td>/, '<th scope="row">$1</th>');
      expect(gasReferenceTable(heading)).toEqual(gasReferenceTable(html));
    });

    it('refuses a table that is not written plainly', () => {
      for (const [name, page] of [
        ['a comment in a cell', html.replace('>2026</a>', '>20<!-- -->26</a>')],
        ['a comment between rows', html.replace('<tbody>', '<tbody><!-- note -->')],
        ['a script in a cell', html.replace('1.11', '1.11<script>x</script>')],
        ['a style', html.replace('<tbody>', '<tbody><style>td {}</style>')],
        ['a row left open', html.replace('1.11</td>', '1.11</td><tr>')],
        ['a cell left open', html.replace('1.11</td>', '1.11')],
        ['a cell outside a row', html.replace('<tbody>', '<tbody><td>x</td>')],
        ['an end of row with none open', html.replace('<tbody>', '<tbody></tr>')],
        ['a cell closed by another name', html.replace('<th>May</th>', '<th>May</td>')],
        ['text outside the cells', html.replace('<tbody>', '<tbody>x')],
        ['a block outside the cells', html.replace('<tbody>', '<tbody><div></div>')],
        ['a hidden row', html.replace('<tr><td><a', '<tr hidden><td><a')],
        [
          'a styled cell',
          html.replace('<td class="goa-table-number">1.11', '<td style="color:red">1.11'),
        ],
        [
          'a cell spanning two rows',
          html.replace('<td class="goa-table-number">1.11', '<td rowspan="2">1.11'),
        ],
        ['a caption in a row', html.replace('1.11</td>', '1.11</td><caption>x</caption>')],
      ] as const) {
        expect(refusal(page), name).toBe(NOT_PLAIN);
      }
    });

    it('refuses a page left open before the archive ends, or the archive with no end', () => {
      for (const [name, page] of [
        // No other single quote on the page: the value never ends.
        ['a tag', before("<p title='x>y")],
        ['a comment', before('<!-- x')],
        ['a script', before('<script>x')],
        ['a script with a comment in it', before('<script><!-- x</script>')],
        ['plain text to the end', before('<plaintext>')],
      ] as const) {
        expect(refusal(page.replace(/<\/tbody>[\s\S]*$/, '</tbody>' + '</table>')), name).toBe(
          NOT_WHOLE,
        );
      }
      expect(refusal(html.replace(/<\/tbody><\/table>[\s\S]*$/, '</tbody>'))).toBe(
        'the gas price archive’s table does not end',
      );
      // A comment ends at `--!>` too, as in a browser: the table after it is open at the caption.
      expect(refusal(before('<!-- x --!><table> -->'))).toBe(
        'the gas price archive’s table does not end',
      );
      // Anything left open after the archive is not read.
      expect(gasReferenceTable(`${html}<p title="x`)).toHaveLength(14);
    });

    // F-359-D1-01: months are placed by the header the province writes, or the archive refused.
    it('refuses a header that is not Year, then January to December in order', () => {
      for (const [name, page] of [
        [
          'two months swapped',
          html.replace('<th>January</th><th>February</th>', '<th>February</th><th>January</th>'),
        ],
        ['a month short', html.replace('<th>December</th>', '')],
        ['a month abbreviated', html.replace('<th>March</th>', '<th>Mar</th>')],
        ['a month hidden', html.replace('<th>April</th>', '<th><span hidden>April</span></th>')],
        [
          'a header below the years',
          html.replace(
            '<thead><tr><th>Year</th>',
            '<thead><tr><th>Note</th></tr><tr><th>Year</th>',
          ),
        ],
      ] as const) {
        expect(refusal(page), name).toBe(HEADER);
      }
      expect(refusal(html.replace('<th>June</th>', '<th colspan="2">June</th>'))).toBe(NOT_PLAIN);
      const written = html
        .replace('<th>January</th>', '<th> <strong>JANUARY</strong>&nbsp;</th>')
        .replace('<th>Year</th>', '<td class="h">year</td>');
      expect(gasReferenceTable(written)).toEqual(gasReferenceTable(html));
    });

    // F-359-D1-02: a price cell holds the number and bare inline tags only.
    it('refuses a price cell holding markup the page does not show as it is', () => {
      const blank = '<td class="goa-table-number">&nbsp;</td>';
      for (const cell of [
        '<template>7.25</template>',
        '<span hidden>7.25</span>',
        '<span class="x">7.25</span>',
        '<sup>7.25</sup>',
        '<div>7.25</div>',
        '<template></template>',
      ]) {
        expect(
          refusal(html.replace(blank, `<td class="goa-table-number">${cell}</td>`)),
          cell,
        ).toBe('2026-03: the gas reference price is not in a form the reader takes');
      }
      expect(gasReferenceTable(html.replace('1.11', '<b><i>1.11</i></b>'))[0]?.price).toBe('1.11');
    });

    // F-359-R1-01: a visible `<` in a cell stays in its text, so the cell is not read short.
    it('refuses a cell whose text holds a visible "<"', () => {
      expect(refusal(html.replace('1.11', '<span>1.11 < 2.50</span>'))).toBe(
        '2026-01: the gas reference price is not in a form the reader takes',
      );
      expect(refusal(html.replace('1.11', '1.11 < 2.50 >'))).toBe(
        '2026-01: the gas reference price is not in a form the reader takes',
      );
      expect(refusal(html.replace('<th>January</th>', '<th><b>January < 2020</b></th>'))).toBe(
        HEADER,
      );
    });

    // F-359-R1-02: a table hidden, or inside anything that hides it, is refused, never read.
    it('refuses an archive that is hidden, or inside what hides it', () => {
      const table = '<table class="table">';
      for (const [name, page] of [
        ['a hidden table', html.replace(table, '<table class="table" hidden>')],
        ['a styled table', html.replace(table, '<table style="display:none">')],
        ['in a hidden block', html.replace(table, `<div hidden><div class="x">${table}`)],
        ['in a styled block', html.replace(table, `<section style="display:none">${table}`)],
        ['in a template', html.replace(table, `<template>${table}`)],
        ['in closed details', html.replace(table, `<details><summary>x</summary>${table}`)],
        // An end tag inside a template does not close what is around it (F-359-R2-01).
        [
          'in a template past a stray end tag',
          html.replace(table, `<div><template></div>${table}`),
        ],
        [
          'in a hidden block past a stray end tag',
          html.replace(table, `<p><span hidden></p>${table}`),
        ],
        ['in a select', html.replace(table, `<select>${table}`)],
      ] as const) {
        expect(refusal(page), name).toBe(NOT_PLAIN);
      }
      // A hidden draft before the table shown is refused, not read in its place.
      const draft = html.replace(
        table,
        `<table hidden><thead>${HEAD}</thead><tbody></tbody></table>${table}`,
      );
      expect(refusal(draft)).toBe(NOT_PLAIN);
      // Hidden things closed before the archive are no part of it.
      expect(
        gasReferenceTable(
          before('<div hidden><p>x</p></div><template>y</template><br><img src=z>'),
        ),
      ).toHaveLength(14);
    });

    it('refuses a year given twice or missing, naming the year only', () => {
      expect(refusal(html.replace('>1995</a>', '>1996</a>'))).toBe(
        'the gas price archive has two rows for 1996',
      );
      expect(refusal(html.replace(/<tr><td><a [^>]*>2003<\/a><\/td>.*?<\/tr>/, ''))).toBe(
        'the gas price archive has no row for 2003',
      );
    });

    it('reads a large page in one pass', () => {
      const started = Date.now();
      expect(refusal(before(`<p title='${'<'.repeat(2_000_000)}`))).toBe(NOT_WHOLE);
      // A quote not after `=` is part of a name, never the start of a value.
      expect(gasReferenceTable(before(`<p ${'"a '.repeat(500_000)}>x</p>`))).toHaveLength(14);
      expect(gasReferenceTable(before(`<p ${'a=b '.repeat(100_000)}>x</p>`))).toHaveLength(14);
      expect(Date.now() - started).toBeLessThan(2000);
    });
  });
});

describe('sheetMonth', () => {
  it('finds the month in each of the names the open data site uses', () => {
    expect(sheetMonth('rp199412.pdf')).toBe('1994-12');
    expect(sheetMonth('energy-monthly-reference-price-calculations-1996-08.pdf')).toBe('1996-08');
    expect(sheetMonth('2016-01-monthly-reference-price-calculations-january-2016.pdf')).toBe(
      '2016-01',
    );
    expect(sheetMonth('em-monthly-reference-price-calculations-2024-13.pdf')).toBeNull();
    expect(sheetMonth('dataset?q=monthly')).toBeNull();
    // July to December 2019 (F-343).
    expect(sheetMonth('energy-rp203007.pdf')).toBe('2030-07');
    expect(sheetMonth('energyrp203007.pdf')).toBeNull();
  });
});

describe('sheetPrices', () => {
  it('reads the liquids of a recent sheet, spec and mix apart', () => {
    const text = [
      'Monthly Reference Price Calculations - January 2030',
      'Propane ISC Reference Price $9.99 /GJ',
      'Methane ISC Reference Price $1.01 /GJ',
      'Methane ISC Par Price $1.02 /GJ',
      'Methane ISC Par Price',
      'Ethane Reference Price $1.11 /GJ',
      'Ethane Par Price $1.12 /GJ',
      'Propane Spec Reference Price $222.22 /m³',
      'Propane Mix Reference Price $0.00 /m³',
      'Butanes Spec Reference Price $1,333.33 /m³',
      'Pentanes Plus Par Price $444.44 /m³',
      'Sulphur Default Price $5.55 /tonne',
    ].join('\n');
    expect(sheetPrices(text, '2030-01')).toEqual([
      { series: 'methane_isc_par', month: '2030-01', price: '1.02' },
      { series: 'ethane_reference', month: '2030-01', price: '1.11' },
      { series: 'ethane_par', month: '2030-01', price: '1.12' },
      { series: 'propane_spec_reference', month: '2030-01', price: '222.22' },
      { series: 'propane_mix_reference', month: '2030-01', price: '0.00' },
      { series: 'butanes_spec_reference', month: '2030-01', price: '1333.33' },
      { series: 'pentanes_plus_par', month: '2030-01', price: '444.44' },
      { series: 'sulphur_default', month: '2030-01', price: '5.55' },
    ]);
  });

  // F-352: the three layouts of 22 sheets that refused the first run (2000 to 2001, 2001-11 and
  // 2001-12, 2008-03 to 2008-06). Made-up prices.
  describe('three older layouts (F-352)', () => {
    const sheet = (month: string, ...lines: string[]) =>
      [`Monthly Reference Price Calculations - ${month}`, ...lines].join('\n');

    it('reads two series on one line, each under its own name', () => {
      expect(
        sheetPrices(
          sheet('May 2000', 'Ethane Reference Price 1.25 Ethane Par Price 1.30'),
          '2000-05',
        ),
      ).toEqual([
        { series: 'ethane_reference', month: '2000-05', price: '1.25' },
        { series: 'ethane_par', month: '2000-05', price: '1.30' },
      ]);
      expect(
        sheetPrices(
          sheet('May 2000', 'Ethane Par Price 1.30 Ethane Reference Price 1.25'),
          '2000-05',
        ),
      ).toHaveLength(2);
    });

    it('refuses a piece before another name that is not an amount', () => {
      for (const line of [
        // F-352-D1-01: a reference to another series, not a price of the first.
        'Ethane Reference Price See Ethane Par Price 1.25',
        'Ethane Reference Price Ethane Par Price 1.25',
        'Ethane Reference Price 1.25 Something 1.30',
      ]) {
        expect(() => sheetPrices(sheet('May 2000', line), '2000-05'), line).toThrow(
          /^2000-05: ethane_reference: its price is not in a form the reader takes$/,
        );
      }
      // F-352-R1-01: the last amount of such a line wrapped to the next is not passed over.
      expect(() =>
        sheetPrices(
          sheet('May 2000', 'Ethane Reference Price 1.25 Ethane Par Price', '1.30 $/GJ'),
          '2000-05',
        ),
      ).toThrow(/^2000-05: ethane_par: its price is not in a form the reader takes$/);
      expect(() =>
        sheetPrices(
          sheet('May 2000', 'Ethane Reference Price 1.25 Ethane Par Price $/GJ'),
          '2000-05',
        ),
      ).toThrow(/^2000-05: ethane_par: its price is not in a form the reader takes$/);
      // A word after the amount is taken as its unit, and refused as one it does not know.
      expect(() =>
        sheetPrices(
          sheet('May 2000', 'Ethane Reference Price 1.25 per Ethane Par Price 1.30'),
          '2000-05',
        ),
      ).toThrow(/^2000-05: ethane_reference given in an unknown unit$/);
      expect(() =>
        sheetPrices(sheet('May 2000', 'Ethane Par Price 1.25 Ethane Par Price 1.26'), '2000-05'),
      ).toThrow(/^2000-05: ethane_par given twice, at different amounts$/);
    });

    it('reads the sulphur default price from its sentence, under its heading', () => {
      for (const sentence of [
        'The sulphur default price for November 2001 is 1.25 $ / tonne',
        'The Sulphur Default Price for November 2001 is $1.25 /tonne.',
      ]) {
        expect(
          sheetPrices(
            sheet('November 2001', 'Sulphur Default Price: November 2001', sentence),
            '2001-11',
          ),
          sentence,
        ).toEqual([{ series: 'sulphur_default', month: '2001-11', price: '1.25' }]);
      }
      // The heading alone holds no price.
      expect(
        sheetPrices(
          sheet('November 2001', 'Sulphur Default Price: November 2001', 'Ethane Par Price 1.30'),
          '2001-11',
        ),
      ).toEqual([{ series: 'ethane_par', month: '2001-11', price: '1.30' }]);
    });

    it('refuses a heading or a sentence for another month, or a sentence of another shape', () => {
      const cases: [string[], RegExp][] = [
        [['Sulphur Default Price: October 2001'], /sulphur_default: a heading for another month$/],
        [
          ['The sulphur default price for October 2001 is 1.25 $ / tonne'],
          /sulphur_default: a sentence for another month$/,
        ],
        [
          ['The sulphur default price for November 2001 was about 1.25 $ / tonne'],
          /sulphur_default: its price is not in a form the reader takes$/,
        ],
        [
          ['The sulphur default price for November 2001 is 1.25 $ / GJ'],
          /sulphur_default given in \$\/GJ, expected \$\/tonne$/,
        ],
      ];
      for (const [lines, reason] of cases) {
        expect(() => sheetPrices(sheet('November 2001', ...lines), '2001-11'), lines[0]).toThrow(
          reason,
        );
      }
    });

    it('reads a unit written without its slash, and only a known one', () => {
      for (const line of ['Methane ISC Par Price $1.25GJ', 'Methane ISC Par Price 1.25 GJ']) {
        expect(sheetPrices(sheet('March 2008', line), '2008-03'), line).toEqual([
          { series: 'methane_isc_par', month: '2008-03', price: '1.25' },
        ]);
      }
      expect(() =>
        sheetPrices(sheet('March 2008', 'Methane ISC Par Price $1.25xyz'), '2008-03'),
      ).toThrow(/^2008-03: methane_isc_par given in an unknown unit$/);
      expect(() =>
        sheetPrices(sheet('March 2008', 'Methane ISC Par Price $1.25tonne'), '2008-03'),
      ).toThrow(/^2008-03: methane_isc_par given in \$\/tonne, expected \$\/GJ$/);
    });
  });

  it('reads the older names: no unit, "Butane", "Pentanes", units before the slash', () => {
    const text = [
      'June 1997',
      'Pentanes Reference Price 111.11',
      'Pentanes Par Price 112.22',
      'Propane Reference Price $/m3',
      'Butane Floor Price 33.33',
      'Butanes Par Price 6.66 $/GJ',
      'Sulphur Default Price 7.77 $ / tonne',
      'Pentanes Old 43.21860 %',
    ].join('\n');
    expect(sheetPrices(text, '1997-06')).toEqual([
      { series: 'pentanes_plus_reference', month: '1997-06', price: '111.11' },
      { series: 'pentanes_plus_par', month: '1997-06', price: '112.22' },
      { series: 'butanes_floor', month: '1997-06', price: '33.33' },
      { series: 'butanes_par', month: '1997-06', price: '6.66' },
      { series: 'sulphur_default', month: '1997-06', price: '7.77' },
    ]);
  });

  // F-354: four sheets of 1996 write the names in capitals. Made-up amounts.
  describe('a name in any case (F-354)', () => {
    it('reads a sheet written in capitals, its unit stated above', () => {
      const text = [
        'January 2030',
        'The following are the Natural Gas Liquids Reference Prices for',
        'January 2030 and are expressed in $/m3.',
        'PENTANES REFERENCE PRICE $111.11',
        'PENTANES PAR PRICE $112.22',
        'PROPANE REFERENCE PRICE $121.21',
        'PROPANE FLOOR PRICE $12.12',
        'BUTANE REFERENCE PRICE $33.33',
        'BUTANE FLOOR PRICE $13.13',
      ].join('\n');
      expect(sheetPrices(text, '2030-01')).toEqual([
        { series: 'pentanes_plus_reference', month: '2030-01', price: '111.11' },
        { series: 'pentanes_plus_par', month: '2030-01', price: '112.22' },
        { series: 'propane_reference', month: '2030-01', price: '121.21' },
        { series: 'propane_floor', month: '2030-01', price: '12.12' },
        { series: 'butanes_reference', month: '2030-01', price: '33.33' },
        { series: 'butanes_floor', month: '2030-01', price: '13.13' },
      ]);
    });

    it('reads mixed case as title case, and keeps the longer names apart', () => {
      const text = [
        'January 2030',
        'propane REFERENCE price $1.25 /m3',
        'PROPANE SPEC REFERENCE PRICE $2.25 /m3',
        'Butanes Mix reference Price $3.25 /m3',
      ].join('\n');
      expect(sheetPrices(text, '2030-01')).toEqual([
        { series: 'propane_reference', month: '2030-01', price: '1.25' },
        { series: 'propane_spec_reference', month: '2030-01', price: '2.25' },
        { series: 'butanes_mix_reference', month: '2030-01', price: '3.25' },
      ]);
    });

    it('cuts a line of two names in capitals into two series', () => {
      const text = 'January 2030\nETHANE REFERENCE PRICE 1.25 ETHANE PAR PRICE 1.30';
      expect(sheetPrices(text, '2030-01')).toEqual([
        { series: 'ethane_reference', month: '2030-01', price: '1.25' },
        { series: 'ethane_par', month: '2030-01', price: '1.30' },
      ]);
    });

    it('still refuses a name in capitals with a wrong unit or an amount it cannot take', () => {
      expect(() =>
        sheetPrices('January 2030\nPROPANE SPEC REFERENCE PRICE $2.22 /GJ', '2030-01'),
      ).toThrow(/^2030-01: propane_spec_reference given in \$\/GJ, expected \$\/m3$/);
      expect(() => sheetPrices('January 2030\nBUTANE PAR PRICE $1,23.40', '2030-01')).toThrow(
        /^2030-01: butanes_par: its price is not in a form the reader takes$/,
      );
    });

    it('takes no character above U+007F for a letter of a name', () => {
      // The long s (U+017F) and the Kelvin sign (U+212A) fold to "S" and "K" only under the u flag.
      expect(sheetPrices('January 2030\n\u017fULPHUR DEFAULT PRICE 7.77', '2030-01')).toEqual([]);
      expect(
        sheetPrices('January 2030\nPENTANES PLUS \u017fPEC REFERENCE PRICE 7.77', '2030-01'),
      ).toEqual([]);
    });
  });

  it('refuses a price in the wrong unit, or two prices for one series', () => {
    expect(() => sheetPrices('Propane Spec Reference Price $2.22 /GJ', '2030-01')).toThrow(
      PriceSheetError,
    );
    expect(() =>
      sheetPrices('Ethane Par Price $1.11 /GJ\nEthane Par Price $1.12 /GJ', '2030-01'),
    ).toThrow(PriceSheetError);
    // The same price twice is one price.
    expect(
      sheetPrices(
        'January 2030\nEthane Par Price $1.11 /GJ\nEthane Par Price $1.11 /GJ',
        '2030-01',
      ),
    ).toHaveLength(1);
  });

  // F-332-5: a price read exactly or the sheet refused; a name with its unit only stays missing.
  it('reads a minus, and refuses an amount it cannot take exactly', () => {
    expect(sheetPrices('January 2030\nEthane Par Price \u22120.0500 $/GJ', '2030-01')).toEqual([
      { series: 'ethane_par', month: '2030-01', price: '-0.0500' },
    ]);
    for (const line of [
      'Ethane Par Price 0.05xx $/GJ',
      'Ethane Par Price 1,23.40 $/GJ',
      'Ethane Par Price (0.05) $/GJ',
    ]) {
      expect(() => sheetPrices(`January 2030\n${line}`, '2030-01'), line).toThrow(
        /ethane_par: its price is not in a form the reader takes/,
      );
    }
    expect(sheetPrices('June 1997\nPropane Reference Price $/m3', '1997-06')).toEqual([]);
    expect(sheetPrices('June 1997\nPropane Reference Price', '1997-06')).toEqual([]);
  });

  // F-332-2-D1-03: a refusal names no amount, so none reaches the Actions log.
  it('names neither amount when one series is given two', () => {
    let message = '';
    try {
      sheetPrices(
        'January 2030\nEthane Par Price $1.11 /GJ\nEthane Par Price $1.12 /GJ',
        '2030-01',
      );
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('2030-01: ethane_par given twice, at different amounts');
  });

  it('reads nothing from a scanned sheet with no text', () => {
    expect(sheetPrices('\f\f', '2030-01')).toEqual([]);
  });

  // F-343: the units each era writes, exactly; anything else refuses the sheet.
  it('takes GJ, m3, m³ and tonne in any case, and refuses any other unit', () => {
    const sheet = (line: string) => `January 2030\n${line}`;
    expect(sheetPrices(sheet('Pentanes Plus Par Price 1.00 /M3'), '2030-01')).toHaveLength(1);
    expect(sheetPrices(sheet('Pentanes Plus Par Price 1.00 /m³'), '2030-01')).toHaveLength(1);
    expect(sheetPrices(sheet('Ethane Par Price 1.00 $/gj'), '2030-01')).toHaveLength(1);
    expect(sheetPrices(sheet('Sulphur Default Price 1.00 /Tonne'), '2030-01')).toHaveLength(1);
    for (const unit of ['/m2', '/m', '/bbl', '/m3x', '/GJs']) {
      expect(() => sheetPrices(sheet(`Pentanes Plus Par Price 1.00 ${unit}`), '2030-01')).toThrow(
        PriceSheetError,
      );
    }
  });

  // F-343: a sheet's month is the one its headings say, and it must be the listing's.
  it('refuses a sheet whose headings name another month, and leaves one that names none', () => {
    const line = 'Ethane Par Price $1.11 /GJ';
    expect(() => sheetPrices(`February 2030\n${line}`, '2030-01')).toThrow(SheetMonthError);
    try {
      sheetPrices(`February 2030\n${line}`, '2030-01');
    } catch (error) {
      expect(error).toBeInstanceOf(WrongMonthError);
      expect((error as WrongMonthError).month).toBe('2030-02');
    }
    expect(() => sheetPrices(line, '2030-01')).toThrow(SheetUnreadError);
    expect(() => sheetPrices(`January 2030\nFebruary 2030\n${line}`, '2030-01')).toThrow(
      SheetUnreadError,
    );
    // A heading wrapped by the PDF tool, then a deduction dated the listing's month: the heading
    // decides, so June's prices are never kept as May's (F-343-D1-02).
    expect(() =>
      sheetPrices(
        `Monthly Reference Price Calculations - June\n2030\n${line}\nTransport deduction for May 2030`,
        '2030-05',
      ),
    ).toThrow(SheetMonthError);
    expect(
      sheetPrices(
        `Monthly Reference Price Calculations - June\n2030\n${line}\nTransport deduction for May 2030`,
        '2030-06',
      ),
    ).toHaveLength(1);
    // The title's own words wrapped, and a later dated line standing alone: the title is read,
    // the later line is no heading, so June's prices are never May's (F-343-R1-02).
    const wrapped = [
      'Monthly Reference Price',
      'Calculations - June 2030',
      line,
      'Propane Par Price $2.22 /GJ',
      'Transport deduction for',
      'May 2030',
    ].join('\n');
    expect(() => sheetPrices(wrapped, '2030-05')).toThrow(SheetMonthError);
    expect(sheetPrices(wrapped, '2030-06')).toHaveLength(2);
    // With no title at all, a month alone low on the page decides nothing.
    expect(() =>
      sheetPrices(`x\ny\nz\n${line}\nTransport deduction for\nMay 2030`, '2030-05'),
    ).toThrow(SheetUnreadError);
  });

  it('takes no month from the top of a continuation page (F-343-R2-01)', () => {
    const text = 'Ethane Par Price $1.11 /GJ\nTransport deduction for\n\fMay 2030\n';
    expect(() => sheetPrices(text, '2030-05')).toThrow(SheetUnreadError);
  });

  it('sets a sheet of another month aside before refusing its units (F-343-R1-03)', () => {
    const other = (text: string) => `June 2030\n${text}`;
    expect(() => sheetPrices(other('Pentanes Plus Par Price 1.00 /bbl'), '2030-05')).toThrow(
      SheetMonthError,
    );
    expect(() =>
      sheetPrices(other('Ethane Par Price $1.11 /GJ\nEthane Par Price $1.12 /GJ'), '2030-05'),
    ).toThrow(SheetMonthError);
    // Its own month's: the unit still refuses it.
    expect(() => sheetPrices(other('Pentanes Plus Par Price 1.00 /bbl'), '2030-06')).toThrow(
      PriceSheetError,
    );
    expect(() => sheetPrices(other('Pentanes Plus Par Price 1.00 /bbl'), '2030-06')).not.toThrow(
      SheetMonthError,
    );
  });
});

describe('sheetStatedMonths', () => {
  it('reads the month of each era’s heading, and nothing else', () => {
    expect(sheetStatedMonths('December 2030\nDecember 2030 Reference Price 1.00 $/GJ')).toEqual([
      '2030-12',
    ]);
    expect(sheetStatedMonths('Natural Gas Reference Price: June 2031\n')).toEqual(['2031-06']);
    expect(sheetStatedMonths('Natural Gas\nReference Price: June\n2031\n')).toEqual(['2031-06']);
    // A month alone counts at the top of the first page only, not lower down, and not at the top
    // of a later page (F-343-R2-01).
    expect(sheetStatedMonths('a\nb\nc\nd\nMay 2030\n\fMay 2030\n')).toEqual([]);
    expect(sheetStatedMonths('May 2030\nb\n\fJune 2030\n')).toEqual(['2030-05']);
    expect(sheetStatedMonths('a\nb\nc\nd\nMay 2030\n')).toEqual([]);
    expect(sheetStatedMonths('a\nb\nc\nMay\n2030\n')).toEqual(['2030-05']);
    expect(
      sheetStatedMonths('Monthly Reference Price Calculations – september   2032\r\nx'),
    ).toEqual(['2032-09']);
    // A month inside a sentence, or of the year before 1980, is no heading.
    expect(sheetStatedMonths('The price for March 2030 is 1.00\nJanuary 1970')).toEqual([]);
    expect(sheetStatedMonths('February 2030\nJanuary 2030 GAS Adjusted Deduction')).toEqual([
      '2030-02',
    ]);
  });

  it('takes a long text of no headings in linear time', () => {
    const long = `${'May '.repeat(50_000)}\n${' '.repeat(50_000)}x`;
    const started = Date.now();
    expect(sheetStatedMonths(long)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('samePrice', () => {
  it('compares amounts, not how they are written', () => {
    expect(samePrice('2.20', '2.200')).toBe(true);
    expect(samePrice('2.2', '2.20')).toBe(true);
    expect(samePrice('02.20', '2.2')).toBe(true);
    expect(samePrice('0.00', '-0')).toBe(true);
    expect(samePrice('2.20', '2.21')).toBe(false);
    expect(samePrice('-2.20', '2.20')).toBe(false);
    expect(samePrice('20', '2')).toBe(false);
  });
});

describe('seriesSource (F-351)', () => {
  it('names the files that give each series', () => {
    expect(seriesSource('gas_reference')).toBe('gas');
    expect(seriesSource('oil_light_par')).toBe('letter');
    expect(seriesSource('propane_reference')).toBe('sheet');
    expect(seriesSource('sulphur_default')).toBe('sheet');
    expect(seriesSource('oil_unknown')).toBeNull();
  });
});

describe('readOutcome (F-351)', () => {
  const rows = [{ series: 'ethane_par' as const, month: '2030-07', price: '1.11' }];
  const heading = 'Monthly Reference Price Calculations\nJuly 2030\nPage 1';
  const never = () => {
    throw new Error('not asked');
  };

  it('gives the prices read, without asking for pictures', () => {
    expect(
      readOutcome(
        () => 'x',
        () => rows,
        never,
      ),
    ).toEqual({ rows });
  });

  it('calls a file with no price a scan only with pictures and no amount in its text', () => {
    expect(
      readOutcome(
        () => heading,
        () => [],
        () => true,
      ),
    ).toEqual({
      rows: null,
      reason: 'scanned',
    });
    expect(
      readOutcome(
        () => heading,
        () => [],
        () => false,
      ),
    ).toEqual({
      rows: null,
      reason: 'no-prices',
    });
    // An ordinary sheet in a layout the reader does not know: a logo, and amounts in its text.
    expect(
      readOutcome(
        () => `${heading}\nSomething 12.34`,
        () => [],
        () => true,
      ),
    ).toEqual({
      rows: null,
      reason: 'no-prices',
    });
  });

  it('reads a letter that names no month as a scan or as no-month (F-351-D1-03)', () => {
    const noMonth = () => {
      throw new LetterMonthError('2030-07: the letter is for null', null);
    };
    expect(
      readOutcome(
        () => 'Page 1',
        noMonth,
        () => true,
      ),
    ).toEqual({
      rows: null,
      reason: 'scanned',
    });
    expect(
      readOutcome(
        () => 'Page 1',
        noMonth,
        () => false,
      ),
    ).toEqual({
      rows: null,
      reason: 'no-month',
    });
  });

  it('gives another month named by the file itself, and no-month for a sheet unsure of its month', () => {
    const other = () => {
      throw new SheetMonthError('2030-07: the sheet is for 2031-07', '2031-07');
    };
    expect(readOutcome(() => 'x', other, never)).toEqual({ rows: null, otherMonth: '2031-07' });
    const unsure = () => {
      throw new SheetUnreadError('2030-07: the sheet’s headings name no month');
    };
    expect(readOutcome(() => 'x', unsure, never)).toEqual({ rows: null, reason: 'no-month' });
  });

  it('stops on a file the reader refuses, as before; text it cannot have is no-prices', () => {
    const refused = () => {
      throw new PriceSheetError('2030-07: no par price table');
    };
    expect(() => readOutcome(() => 'x', refused, never)).toThrow(PriceSheetError);
    expect(readOutcome(never, () => rows, never)).toEqual({ rows: null, reason: 'no-prices' });
  });
});

describe('reconcilePrices', () => {
  const A = 'https://open.alberta.ca/a/sheet-a.pdf';
  const B = 'https://open.alberta.ca/b/sheet-b.pdf';
  const row = (series: 'ethane_par' | 'propane_par', price: string) => ({
    series,
    month: '2030-07',
    price,
  });
  const sheet = (url: string, rows: ReturnType<typeof row>[] | null) => ({
    kind: 'sheet' as const,
    month: '2030-07',
    url,
    rows,
  });

  it('keeps a file alone for its month, and lists one not read as unread', () => {
    const result = reconcilePrices([
      sheet(A, [row('ethane_par', '1.11')]),
      { ...sheet(B, null), month: '2030-08' },
      { ...sheet('https://open.alberta.ca/c.pdf', []), month: '2030-09' },
    ]);
    expect(result.rows).toEqual([{ ...row('ethane_par', '1.11'), source: A }]);
    expect(result.unread).toEqual([
      { url: B, kind: 'sheet', first: '2030-08', last: '2030-08', reason: 'no-prices' },
      {
        url: 'https://open.alberta.ca/c.pdf',
        kind: 'sheet',
        first: '2030-09',
        last: '2030-09',
        reason: 'no-prices',
      },
    ]);
  });

  it('records why each file was not read, and its kind and month (F-351)', () => {
    const letter = { ...sheet(A, null), kind: 'letter' as const, reason: 'scanned' as const };
    const fetched = { ...sheet(B, null), month: '2030-08', reason: 'not-fetched' as const };
    // A file read with no price and no reason is no-prices.
    const empty = { ...sheet('https://open.alberta.ca/c.pdf', []) };
    expect(reconcilePrices([fetched, empty, letter]).unread).toEqual([
      { url: A, kind: 'letter', first: '2030-07', last: '2030-07', reason: 'scanned' },
      { url: B, kind: 'sheet', first: '2030-08', last: '2030-08', reason: 'not-fetched' },
      {
        url: 'https://open.alberta.ca/c.pdf',
        kind: 'sheet',
        first: '2030-07',
        last: '2030-07',
        reason: 'no-prices',
      },
    ]);
  });

  it('keeps one address listed for two months as two entries (F-351-D1-02)', () => {
    const one = { ...sheet(A, null), kind: 'letter' as const, reason: 'not-fetched' as const };
    const two = { ...one, month: '2030-08' };
    expect(reconcilePrices([two, one]).unread).toEqual([
      { url: A, kind: 'letter', first: '2030-07', last: '2030-07', reason: 'not-fetched' },
      { url: A, kind: 'letter', first: '2030-08', last: '2030-08', reason: 'not-fetched' },
    ]);
  });

  it('records why a file alone for its month was left out, when it is another month’s', () => {
    const wrong = { ...sheet(A, null), otherMonth: '2031-07' };
    const set = {
      url: `${A}#for-2031-07`,
      kind: 'sheet',
      first: '2030-07',
      last: '2030-07',
      reason: 'other-month',
    };
    expect(reconcilePrices([wrong]).unread).toEqual([set]);
    // Beside the month's own file, it is set aside, not compared with it.
    const own = sheet(B, [row('ethane_par', '1.11')]);
    expect(reconcilePrices([wrong, own])).toEqual({
      rows: [{ ...row('ethane_par', '1.11'), source: B }],
      unread: [set],
    });
  });

  it('takes two files for one month that agree as one, from the lowest address, in either order', () => {
    const one = sheet(A, [row('ethane_par', '1.10'), row('propane_par', '2.00')]);
    const two = sheet(B, [row('propane_par', '2.0'), row('ethane_par', '1.1')]);
    for (const files of [
      [one, two],
      [two, one],
    ]) {
      expect(reconcilePrices(files).rows).toEqual([
        { ...row('ethane_par', '1.10'), source: A },
        { ...row('propane_par', '2.00'), source: A },
      ]);
    }
  });

  it('stops on two files for one month that differ, or that cannot both be read', () => {
    const one = sheet(A, [row('ethane_par', '1.11')]);
    const cases = [
      sheet(B, [row('ethane_par', '1.12')]),
      sheet(B, null),
      sheet(B, []),
      // Read only in part: a series the other file has is missing.
      sheet(B, [row('propane_par', '2.00')]),
      sheet(B, [row('ethane_par', '1.11'), row('propane_par', '2.00')]),
    ];
    for (const other of cases) {
      expect(() => reconcilePrices([one, other])).toThrow(PriceConflictError);
      expect(() => reconcilePrices([other, one])).toThrow(PriceConflictError);
    }
  });

  it('compares a file that names no month as unread, never sets it aside (F-343-R1-01)', () => {
    const letter = (url: string, rows: ReturnType<typeof row>[] | null) => ({
      ...sheet(url, rows),
      kind: 'letter' as const,
    });
    // A blank letter beside a read one: no month of its own, so not another month's.
    expect(() =>
      reconcilePrices([letter(A, [row('ethane_par', '1.11')]), letter(B, null)]),
    ).toThrow(PriceConflictError);
    // Naming its own listed month is no reason to set it aside either.
    expect(() =>
      reconcilePrices([
        sheet(A, [row('ethane_par', '1.11')]),
        { ...sheet(B, null), otherMonth: '2030-07' },
      ]),
    ).toThrow(PriceConflictError);
  });

  it('never writes a price in its error', () => {
    expect(() =>
      reconcilePrices([
        sheet(A, [row('ethane_par', '1.11')]),
        sheet(B, [row('ethane_par', '7.77')]),
      ]),
    ).toThrow(/^(?!.*(1\.11|7\.77))/);
  });

  it('checks prices given beside the files, such as the gas table, the same way', () => {
    const gas = { series: 'ethane_par' as const, month: '2030-07', price: '9.99', source: B };
    expect(() => reconcilePrices([sheet(A, [row('ethane_par', '1.11')])], [gas])).toThrow(
      PriceConflictError,
    );
    expect(
      reconcilePrices([sheet(A, [row('ethane_par', '9.990')])], [gas]).rows.map((r) => r.source),
    ).toEqual([A]);
  });
});

describe('sheetListing', () => {
  const LIST = 'https://open.alberta.ca/api/3/action/package_show?id=monthly-2030';
  const allowed = (url: string) => url.startsWith('https://open.alberta.ca/');
  const listed = (resources: unknown) => JSON.stringify({ success: true, result: { resources } });
  const read = (status: number, body: string) => sheetListing(status, body, 2030, LIST, allowed);

  it('says not published only for the site’s own answer for a year it does not have', () => {
    const notFound = JSON.stringify({ success: false, error: { __type: 'Not Found Error' } });
    expect(read(404, notFound)).toEqual({ kind: 'not-published' });
    expect(read(404, '<html>Not found</html>')).toEqual({ kind: 'unread' });
    expect(read(404, JSON.stringify({ success: false }))).toEqual({ kind: 'unread' });
  });

  it('reads any other failure, or an answer without a list of files, as unread', () => {
    expect(read(500, listed([]))).toEqual({ kind: 'unread' });
    expect(read(200, 'not json')).toEqual({ kind: 'unread' });
    expect(read(200, JSON.stringify({ success: false }))).toEqual({ kind: 'unread' });
    expect(read(200, JSON.stringify({ success: true, result: {} }))).toEqual({ kind: 'unread' });
    expect(read(200, JSON.stringify({ success: true, result: { resources: 'x' } }))).toEqual({
      kind: 'unread',
    });
    expect(read(200, listed([]))).toEqual({ kind: 'listed', sheets: [], unread: [] });
  });

  it('keeps every sheet listed; one it cannot place is unread, one elsewhere is marked', () => {
    const body = listed([
      { url: 'https://open.alberta.ca/dataset?q=monthly', format: 'URI' },
      { url: 'https://open.alberta.ca/x/rp203007.pdf', format: 'PDF' },
      { url: 'https://open.alberta.ca/y/energy-rp203007.pdf', format: 'PDF' },
      { url: 'https://open.alberta.ca/z/notes.pdf', format: 'PDF' },
      { url: 'https://open.alberta.ca/z/rp202912.pdf', format: 'PDF' },
      { url: 'https://example.test/rp203008.pdf', format: 'PDF' },
      { format: 'PDF' },
    ]);
    expect(read(200, body)).toEqual({
      kind: 'listed',
      sheets: [
        { month: '2030-07', url: 'https://open.alberta.ca/x/rp203007.pdf' },
        { month: '2030-07', url: 'https://open.alberta.ca/y/energy-rp203007.pdf' },
      ],
      unread: [
        'https://open.alberta.ca/z/notes.pdf',
        'https://open.alberta.ca/z/rp202912.pdf',
        `${LIST}#not-the-province:2`,
      ],
    });
  });
});

describe('parLetterLinks', () => {
  const table = (year: string, links: string) =>
    `<table><thead><tr><th colspan="4">${year} by month</th></tr></thead><tbody><tr>${links}</tr></tbody></table>`;
  const link = (n: string, text: string, label = '') =>
    `<td><a href="http://inform.energy.gov.ab.ca/Documents/Published/IL-${n}.pdf" target="_blank"${label ? ` aria-label="${label}"` : ''}>${text}</a></td>`;

  it('takes each link’s month from its text and its year from the table, over https', () => {
    const html = `${table('2031', link('2030-43', 'January') + link('2030-46', 'February') + '<td>March&nbsp;</td>')}
      ${table('2030', link('2029-40', 'December', 'December, 2030') + link('2029-41', 'November', 'October, 2030'))}
      <a href="https://example.test/IL-2030-01.pdf">January</a>`;
    expect(parLetterLinks(html)).toEqual([
      {
        month: '2030-12',
        url: 'https://inform.energy.gov.ab.ca/Documents/Published/IL-2029-40.pdf',
      },
      {
        month: '2031-01',
        url: 'https://inform.energy.gov.ab.ca/Documents/Published/IL-2030-43.pdf',
      },
      {
        month: '2031-02',
        url: 'https://inform.energy.gov.ab.ca/Documents/Published/IL-2030-46.pdf',
      },
    ]);
  });
});

describe('parLetterLinks, two for one month', () => {
  it('returns both, to be compared once read (F-343)', () => {
    const cell = (n: string) =>
      `<td><a href="http://inform.energy.gov.ab.ca/Documents/Published/IL-${n}.pdf">January</a></td>`;
    const html = `<table><tr><th>2031 by month</th></tr><tr>${cell('2030-47')}${cell('2030-43')}</tr></table>`;
    expect(parLetterLinks(html).map((l) => l.url)).toEqual([
      'https://inform.energy.gov.ab.ca/Documents/Published/IL-2030-43.pdf',
      'https://inform.energy.gov.ab.ca/Documents/Published/IL-2030-47.pdf',
    ]);
  });
});

describe('parLetterPrices', () => {
  const letter = (heading: string, prices: string[]) =>
    [
      'INFORMATION LETTER 2030-43',
      heading,
      'Category of Crude Oil Density',
      'January 2031 Par Prices',
      '$/M3',
      `Light Oil less than 850 kilograms per cubic metre ${prices[0] ?? ''}`,
      'Medium Oil',
      'greater than or equal to 850 kilograms per',
      'cubic metre and less than 900 kilograms per cubic metre',
      prices[1] ?? '',
      'Heavy Oil',
      prices[2] ?? '',
      'Ultra Heavy Oil',
      'greater than or equal to 925 kilograms per',
      'cubic metre',
      prices[3] ?? '',
      'For further information, please contact:',
      'Light Par Price 999.99',
    ].join('\n');

  it('reads the four prices in order, a price of nothing among them', () => {
    const text = letter('Par Prices for January 2031 Production Month', [
      '$111.11',
      '$0.00',
      '$3.30',
      '$44.44',
    ]);
    expect(parLetterPrices(text, '2031-01')).toEqual([
      { series: 'oil_light_par', month: '2031-01', price: '111.11' },
      { series: 'oil_medium_par', month: '2031-01', price: '0.00' },
      { series: 'oil_heavy_par', month: '2031-01', price: '3.30' },
      { series: 'oil_ultra_heavy_par', month: '2031-01', price: '44.44' },
    ]);
    // As poppler's pdftotext gives the older letters: a dash, and the unit's 3 on its own line.
    const poppler = letter('Par Prices – January 2031 Production Month', [
      '1.11',
      '2.22',
      '3.33',
      '4.44',
    ]).replace('$/M3', '$/M\n3');
    expect(parLetterPrices(poppler, '2031-01').map((r) => r.price)).toEqual([
      '1.11',
      '2.22',
      '3.33',
      '4.44',
    ]);
    // The older heading.
    expect(
      parLetterPrices(
        letter('Par Prices - January 2031 Production Month', ['1.11', '2.22', '3.33', '4.44']),
        '2031-01',
      ),
    ).toHaveLength(4);
  });

  // F-332-5: each price taken whole and exactly, or the letter refused (F-332-2-D1-01, D1-01).
  it('reads a grouped price whole, and refuses a sign, a dash or an odd shape', () => {
    const heading = 'Par Prices for January 2031 Production Month';
    expect(
      parLetterPrices(letter(heading, ['$1,234.56', '$22.22', '$33.33', '$44.44']), '2031-01').map(
        (r) => r.price,
      ),
    ).toEqual(['1234.56', '22.22', '33.33', '44.44']);
    for (const first of ['-12.34', '\u221212.34', '\u2013 12.34', '($12.34)', '- $12.34']) {
      expect(
        () => parLetterPrices(letter(heading, [first, '2.22', '3.33', '4.44']), '2031-01'),
        first,
      ).toThrow(/a par price with a sign or a dash before it/);
    }
    for (const first of [
      '1,23.40',
      '12.345',
      '12345.67',
      '$1.23E+2',
      '1.23e2',
      'x1.23',
      '1.23.45',
    ]) {
      expect(
        () => parLetterPrices(letter(heading, [first, '2.22', '3.33', '4.44']), '2031-01'),
        first,
      ).toThrow(/a par price not in a form the reader takes/);
    }
  });

  // F-350: each price bound to its row's name, in whatever order the rows come (F-332-2-R1-01).
  it('reads each price under its own row, in any order', () => {
    const heading = 'Par Prices for January 2031 Production Month';
    const text = [
      heading,
      '$/M3',
      'MEDIUM OIL',
      '$22.22',
      'Ultra-Heavy Oil',
      'greater than or equal to 925 kilograms per cubic metre',
      '44.44',
      'Light less than 850 kilograms per cubic metre $11.11',
      'Heavy',
      '33.33',
      'For further information',
    ].join('\n');
    expect(parLetterPrices(text, '2031-01')).toEqual([
      { series: 'oil_light_par', month: '2031-01', price: '11.11' },
      { series: 'oil_medium_par', month: '2031-01', price: '22.22' },
      { series: 'oil_heavy_par', month: '2031-01', price: '33.33' },
      { series: 'oil_ultra_heavy_par', month: '2031-01', price: '44.44' },
    ]);
  });

  // F-350-D1-01: a number with a point counts only where a price stands, so a density written
  // with one is never taken for a missing price.
  it('refuses a number where no price stands, a density among them', () => {
    const heading = 'Par Prices for January 2031 Production Month';
    const density = letter(heading, ['', '2.22', '3.33', '4.44']).replace(
      'less than 850 kilograms',
      'less than 849.50 kilograms',
    );
    expect(() => parLetterPrices(density, '2031-01')).toThrow(
      /2031-01: a number where no par price stands$/,
    );
    const inline = letter(heading, ['1.11', '2.22', '3.33', '4.44']).replace(
      'Heavy Oil\n3.33',
      'Heavy Oil 3.33',
    );
    expect(() => parLetterPrices(inline, '2031-01')).toThrow(/a number where no par price stands/);
    const trailing = letter(heading, ['1.11', '2.22 per m3', '3.33', '4.44']);
    expect(() => parLetterPrices(trailing, '2031-01')).toThrow(
      /a number where no par price stands/,
    );
    // F-350-R1-01: a density cut over three lines, alone on its own, with the price missing.
    const wrapped = letter(heading, ['', '2.22', '3.33', '4.44']).replace(
      'Light Oil less than 850 kilograms per cubic metre ',
      'Light Oil less than\n849.50\nkilograms per cubic metre',
    );
    expect(() => parLetterPrices(wrapped, '2031-01')).toThrow(
      /2031-01: a par price row not in a form the reader takes$/,
    );
    // Any other wording between a name and its price.
    const worded = letter(heading, ['1.11', '2.22', '3.33', '4.44']).replace(
      'Heavy Oil\n3.33',
      'Heavy Oil\nposted\n3.33',
    );
    expect(() => parLetterPrices(worded, '2031-01')).toThrow(/a par price row not in a form/);
  });

  it('refuses a row missing, repeated or without exactly one price', () => {
    const heading = 'Par Prices for January 2031 Production Month';
    const text = letter(heading, ['1.11', '2.22', '3.33', '4.44']);
    const cases: [string, string, RegExp][] = [
      ['no medium row', text.replace('Medium Oil', 'Middle'), /row missing or repeated/],
      ['two light rows', text.replace('Heavy Oil\n', 'Light Oil\n'), /row missing or repeated/],
      ['ultra heavy as heavy', text.replace('Ultra Heavy Oil', 'Heavy Oil'), /missing or repeated/],
      ['a row with no price', letter(heading, ['1.11', '', '3.33', '4.44']), /exactly one price/],
      ['a row with two prices', text.replace('\n3.33\n', '\n3.33\n3.34\n'), /exactly one price/],
      [
        'a price before every name',
        text.replace('$/M3\n', '$/M3\n9.99\n'),
        /before its row's name/,
      ],
    ];
    for (const [what, letterText, reason] of cases) {
      expect(() => parLetterPrices(letterText, '2031-01'), what).toThrow(reason);
    }
    // The prices in a column after all four names: never guessed.
    const column = [
      heading,
      '$/M3',
      'Light Oil',
      'Medium Oil',
      'Heavy Oil',
      'Ultra Heavy Oil',
      '1.11',
      '2.22',
      '3.33',
      '4.44',
      'For further information',
    ].join('\n');
    expect(() => parLetterPrices(column, '2031-01')).toThrow(/exactly one price/);
    // A word holding a name is not one.
    expect(() =>
      parLetterPrices(text.replace('Medium Oil', 'Heavyweight crude'), '2031-01'),
    ).toThrow(/row missing or repeated/);
    // F-350-R1-02: a grade the reader does not know is never read as one it does.
    expect(() =>
      parLetterPrices(text.replace('\nHeavy Oil\n', '\nExtra-Heavy Oil\n'), '2031-01'),
    ).toThrow(/row missing or repeated/);
    expect(() =>
      parLetterPrices(text.replace('\n4.44', '\n4.44\nExtra-Heavy Oil'), '2031-01'),
    ).toThrow(/a par price row not in a form the reader takes/);
  });

  it('names no amount when it refuses a letter', () => {
    const heading = 'Par Prices for January 2031 Production Month';
    for (const text of [
      letter(heading, ['1.11', '2.22', '3.33', '4.44']).replace('\n3.33\n', '\n3.33\n7.77\n'),
      letter(heading, ['1.11', '2.22 x', '3.33', '4.44']),
    ]) {
      let message = '';
      try {
        parLetterPrices(text, '2031-01');
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/^2031-01: /);
      expect(message).not.toMatch(/\d\.\d/);
    }
  });

  it('refuses a letter for another month, or one without four prices', () => {
    const april = letter('Par Prices for April 2031 Production Month', [
      '1.11',
      '2.22',
      '3.33',
      '4.44',
    ]);
    expect(() => parLetterPrices(april, '2031-05')).toThrow(LetterMonthError);
    const short = letter('Par Prices for January 2031 Production Month', [
      '1.11',
      '2.22',
      '3.33',
      '',
    ]);
    expect(() => parLetterPrices(short, '2031-01')).toThrow(PriceSheetError);
    expect(() => parLetterPrices(short, '2031-01')).not.toThrow(LetterMonthError);
  });
});
