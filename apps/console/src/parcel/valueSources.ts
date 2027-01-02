// Where each figure of a parcel's value comes from, and how the value is worked out from them
// (F-552-6), as the source opened beside the page shows it.

import { BBL_PER_M3, DISCOUNT_PCT, VALUE_YEARS } from '@grain/domain';

import type { OilPrices } from '../api/prices';
import type { SaleParcel } from '../api/landSales';
import { fullDay, hectares } from '../home/model';
import { NEAR_KM } from '../home/nearby';
import { MIDDLE_OF, shortUwi } from './around';
import type { FirstYear } from './firstYear';
import { monthName } from './months';
import { BESIDE, DUVERNAY_FIGURES, type Slide } from './slides';
import type { Source, SourceId } from './sources';
import { WELLS_ASKED } from './chosen';
import { hectareText, isDuvernay, millions, mostText, newestPrice, perBarrel } from './figures';
import type { Worked } from './figures';

const ROWS = 5;
const barrels = (n: number) => `${Math.round(n).toLocaleString('en-CA')} bbl/d`;
const pct = (n: number | string) => `${Number(n).toFixed(1)}%`;

function slideSource(
  slide: Slide,
  took: { name: string; value: string }[],
  note: string,
): Extract<Source, { kind: 'notice' }> {
  return {
    kind: 'notice',
    title: `${slide.company}, page ${String(slide.page)}`,
    under: slide.deck,
    href: slide.href,
    lines: [{ name: `Page ${String(slide.page)}`, words: slide.words, marked: true }],
    took,
    note,
  };
}

/** The pages used of one company's slides, together: what Documents opens. */
function slidesSource(): Source {
  const { well, running, land } = DUVERNAY_FIGURES;
  const words = new Map<number, string[]>();
  for (const { slide } of [well, land, running])
    words.set(slide.page, [...(words.get(slide.page) ?? []), ...slide.words]);
  const pages = [...words].sort(([a], [b]) => a - b);
  return {
    kind: 'notice',
    title: `${well.slide.company}, pages ${pages.map(([page]) => String(page)).join(' and ')}`,
    under: well.slide.deck,
    href: well.slide.href,
    lines: pages.map(([page, said]) => ({
      name: `Page ${String(page)}`,
      words: said,
      marked: true,
    })),
    took: [
      { name: 'Cost of one well', value: `C$${well.value} million` },
      { name: 'Land each well needs', value: `${land.value} ha` },
      { name: 'Running cost', value: `C$${running.value} a barrel` },
    ],
    note: 'The company’s own figures, for its own land. The value starts from them until you save your own.',
  };
}

function firstSource(first: FirstYear): Source {
  const { wells, failed, middle, low, high, second, after } = first;
  const few = `– under ${String(MIDDLE_OF)} wells`;
  return {
    kind: 'worked',
    title: 'First-year oil and its fall',
    steps: [
      {
        name: 'Producing wells in the zones offered',
        how: first.started
          ? `The closest ${String(WELLS_ASKED)} at most within ${String(NEAR_KM)} km, started in the months loaded`
          : `Of the closest ${String(WELLS_ASKED)} within ${String(NEAR_KM)} km`,
        value: String(first.read),
      },
      ...(failed === 0
        ? []
        : [
            {
              name: 'Nearby wells that could not be loaded',
              how: 'Left out, whatever their zone',
              value: String(failed),
            },
          ]),
      {
        name: 'With a whole first year on file',
        how: 'The rest are too new, too old, or miss a month',
        value: String(wells.length),
      },
      {
        name: 'Middle well',
        how: 'Half made more, half made less',
        value: middle === null ? few : barrels(middle),
      },
      ...(low === null || high === null
        ? []
        : [
            { name: 'Weak', how: 'A quarter of the wells made less', value: barrels(low) },
            { name: 'Strong', how: 'A quarter of the wells made more', value: barrels(high) },
          ]),
      {
        name: 'Fall in year two',
        ...(second && { how: `The middle of ${String(second.of)} wells` }),
        value: second ? pct(second.pct) : few,
      },
      {
        name: 'Fall each year after',
        ...(after && { how: `The latest whole year of ${String(after.of)} wells` }),
        value: after ? pct(after.pct) : few,
      },
    ],
    rows:
      wells.length === 0
        ? null
        : {
            of: wells.length,
            head: ['Well', 'Whole years', 'First year'],
            list: wells
              .slice(0, ROWS)
              .map(({ well, years }) => [
                shortUwi(well.uwi),
                String(years.length),
                barrels(years[0] ?? 0),
              ]),
          },
    how: `Oil and condensate of the first twelve months added up, divided by the days in them. 1 m³ is ${BBL_PER_M3} barrels. A well with a month not known is left out, never counted as zero. The wells are not made the same length.`,
  };
}

const isProvinces = (url: string) => /^https:\/\/([a-z0-9-]+\.)*alberta\.ca\//.test(url);

function priceSource(prices: OilPrices): Source | null {
  const newest = newestPrice(prices);
  if (!newest) return null;
  const { months } = prices;
  return {
    kind: 'worked',
    title: 'Oil price',
    ...(isProvinces(newest.source) && { href: newest.source }),
    steps: [
      {
        name: `Light oil, ${monthName(newest.month)}`,
        how: newest.keptFrom
          ? `The province’s par price, last read on ${fullDay(newest.keptFrom)}: the latest load did not read it again`
          : 'The province’s par price, the last month loaded',
        value: `C$${newest.price}/m³`,
      },
      {
        name: 'A barrel',
        how: `Divided by ${BBL_PER_M3}`,
        value: `C$${perBarrel(newest.price)}`,
      },
    ],
    rows: {
      of: months.length,
      head: ['Month', 'C$/m³', 'C$/bbl'],
      list: months
        .slice(-ROWS)
        .reverse()
        .map((m) => [
          `${monthName(m.month)}${m.keptFrom ? `, read ${fullDay(m.keptFrom)}` : ''}`,
          m.price,
          perBarrel(m.price),
        ]),
    },
    how: 'The price the province sets each month to work out royalties on light oil. It is held level for every year. What one well’s oil or condensate sells for differs.',
  };
}

function royaltySource({ royalty, used }: Worked): Source | null {
  if (!royalty || !used) return null;
  const { after } = royalty;
  return {
    kind: 'worked',
    title: 'Royalty',
    steps: [
      { name: 'Until its sales reach the cost of the well', value: '5%' },
      {
        name: 'After that',
        how: 'By the price and by how much the well makes',
        value:
          after === null
            ? '– never reached'
            : after.high === after.low
              ? pct(after.high)
              : `${pct(after.high)} to ${pct(after.low)}`,
      },
      {
        name: 'Share of all its sales',
        how: `Over ${String(VALUE_YEARS)} years, used for every year`,
        value: pct(royalty.pct),
      },
    ],
    rows: null,
    how: 'Alberta’s rules for wells drilled since 2017, for oil alone. The province works out where the 5% ends from a well’s depth, length and sand; for a well not drilled yet, its cost stands in for that. It follows your other figures until you save your own.',
  };
}

function landSource(): Source {
  const { sections, wells, value, slide } = DUVERNAY_FIGURES.land;
  return {
    kind: 'worked',
    title: 'Land each well needs',
    href: slide.href,
    steps: [
      {
        name: `Duvernay land ${slide.company} reports`,
        how: `${slide.deck}, page ${String(slide.page)}`,
        value: `${String(sections)} sections`,
      },
      {
        name: 'Wells it says fit on it',
        how: 'The slide says over 700',
        value: String(wells),
      },
      { name: 'For each well', how: 'A section is 259 ha', value: `${value} ha` },
    ],
    rows: null,
    how: 'Land divided by wells. The company’s own estimate, for wells 3,600 m long and 450 m apart on its own land. A parcel’s shape can fit fewer.',
  };
}

function valueSource(worked: Worked, parcel: SaleParcel): Source | null {
  const { used, middle, road } = worked;
  if (!used || !middle || parcel.hectares === null) return null;
  const thousand = Math.round(Number(middle.barrels) / 1000).toLocaleString('en-CA');
  return {
    kind: 'worked',
    title: 'Most you could pay, middle case',
    steps: [
      {
        name: 'Oil from one well',
        how: `Over ${String(VALUE_YEARS)} years`,
        value: `${thousand} thousand bbl`,
      },
      { name: 'Sales', how: `At C$${used.price} a barrel`, value: millions(middle.sales) },
      {
        name: 'Royalty and running cost',
        value: millions(String(Number(middle.royalty) + Number(middle.running))),
      },
      {
        name: 'What is left, in today’s money',
        how: `Less ${DISCOUNT_PCT}% for each year waited`,
        value: millions(middle.today),
      },
      { name: 'The well', value: millions(middle.well) },
      { name: 'One well, after its cost', value: millions(middle.oneWell) },
      {
        name: 'Wells that fit',
        how: `${hectares(parcel.hectares)} ha, ${used.landPerWell} ha each`,
        value: Number(middle.wells).toFixed(2),
      },
      {
        name: 'Extra costs',
        how: 'Road, pad and pipe',
        value: road === null ? '– none given' : millions(road),
      },
      { name: 'Most you could pay', value: mostText(middle) },
      { name: 'For each hectare', value: hectareText(middle) },
    ],
    rows: null,
    how: `At that price you would earn ${DISCOUNT_PCT}% a year on your money and nothing more. Every well is taken to be drilled at once. Gas sold with the oil, income tax, rent, plugging the well at the end, and oil after ${String(VALUE_YEARS)} years are not counted.`,
  };
}

/** The sources of the value's figures; one with nothing to show is null. */
export function valueSources(
  parcel: SaleParcel,
  first: FirstYear | null,
  prices: OilPrices | null,
  worked: Worked,
): Partial<Record<SourceId, Source | null>> {
  const { well, running } = DUVERNAY_FIGURES;
  const theirs = isDuvernay(parcel);
  return {
    value: valueSource(worked, parcel),
    first: first && firstSource(first),
    oilprice: prices && priceSource(prices),
    royalty: royaltySource(worked),
    ...(theirs && {
      slides: slidesSource(),
      spacing: landSource(),
      wellcost: slideSource(
        well.slide,
        [{ name: 'Cost of one well', value: `C$${well.value} million` }],
        'DCET is drilling, completing, equipping and tying in the well. The company’s own figure, for a well 3,600 m long: a shorter one costs less and makes less.',
      ),
      running: slideSource(
        running.slide,
        [{ name: 'Running cost', value: `C$${running.value} a barrel` }],
        'The company counts gas as barrels too (boe). Here only oil is counted, for sales and for cost, so both are lower than the whole well’s.',
      ),
      beside: slideSource(
        BESIDE.slide,
        [
          { name: 'Cost of one well', value: `C$${BESIDE.well} million` },
          { name: 'Pays for itself in', value: `${BESIDE.paidIn} years` },
        ],
        'The company’s own figures for its oil and condensate wells in the Montney and the Duvernay together. Its wells are paid by their gas as well, and its price of oil is another.',
      ),
    }),
  };
}
