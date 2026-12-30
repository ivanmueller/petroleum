// Where each thing said on a parcel's page comes from (F-552), as the source opened at the left shows
// it. Two kinds: the sale's notice, in its words as loaded, the ones used marked; and a figure worked
// out, with its steps and the rows behind it. Nothing here is a record of its own, and nothing is said
// to be on a page of the notice: the loader does not keep the page.

import type { SaleParcel } from '../api/landSales';
import { count, fullDay, hectares } from '../home/model';
import { areaText, companyName, zoneText } from '../home/names';
import { dollars, median, NEAR_KM, PAST_YEARS, perHectare } from '../home/nearby';
import { GATHERS, latestRate, MIDDLE_OF, PRODUCTS, shortUwi, TYPE_NAMES } from './around';
import type { NearWell, soldNear, WellType } from './around';
import { monthName } from './months';
import type { SitesState, WellsState } from './useAround';
import { WELLS_ASKED } from './useAround';

export type SourceId = 'notice' | 'restrictions' | 'rate' | 'price' | 'site';

export type Source =
  | {
      kind: 'notice';
      title: string;
      /** The notice itself, on the department's site. */
      href: string | null;
      /** What the notice prints of the parcel, in its order; the marked ones are what was used. */
      lines: { name: string; words: readonly string[]; marked: boolean }[];
      took: { name: string; value: string }[];
    }
  | {
      kind: 'worked';
      title: string;
      steps: { name: string; how?: string; value: string }[];
      rows: { of: number; head: readonly string[]; list: string[][] } | null;
      how: string;
    };

const ROWS = 5;
const RIGHTS = 'PETROLEUM AND NATURAL GAS ';

/** The rights and depths of a parcel in a few words. */
export function rightsOf(parcel: SaleParcel): { rights: string; depths: string | null } {
  const { zone } = parcel;
  if (zone === null)
    return { rights: parcel.tractRights?.length ? 'By tract' : '– not given', depths: null };
  const depths = zoneText(zone);
  return zone.trim().startsWith(RIGHTS) && depths !== 'Varies'
    ? { rights: 'Petroleum and natural gas', depths }
    : { rights: depths, depths: null };
}

export function noticeSource(
  parcel: SaleParcel,
  href: string | null,
  marked: 'Rights' | 'Restrictions',
): Source {
  const words = parcel.tractRights ?? (parcel.zone === null ? [] : [parcel.zone]);
  const { rights, depths } = rightsOf(parcel);
  const line = (name: string, text: readonly string[]) => ({
    name,
    words: text,
    marked: name === marked,
  });
  return {
    kind: 'notice',
    title: `Sale notice, ${fullDay(parcel.saleDate)}`,
    href,
    lines: [
      line('Parcel', [parcel.contractNo]),
      ...(parcel.hectares === null ? [] : [line('Hectares', [parcel.hectares])]),
      line('Land', [parcel.land]),
      line('Rights', words),
      ...(parcel.reversionZones === null ? [] : [line('Reversion', [parcel.reversionZones])]),
      line('Restrictions', parcel.restrictions === null ? [] : [parcel.restrictions]),
    ],
    took:
      marked === 'Restrictions'
        ? [{ name: 'Restrictions', value: parcel.restrictions ?? 'None listed' }]
        : [
            { name: 'Rights', value: rights },
            ...(depths === null ? [] : [{ name: 'Depths', value: depths }]),
            {
              name: 'Size',
              value: parcel.hectares === null ? '– not given' : `${hectares(parcel.hectares)} ha`,
            },
            { name: 'Land', value: areaText(parcel.land) ?? parcel.land },
          ],
  };
}

const rateText = (rate: number, type: WellType) =>
  `${rate.toLocaleString('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${PRODUCTS[type].unit}`;

type ReadyWells = Extract<WellsState, { phase: 'ready' }>;

/**
 * The middle rate of the nearby wells of one kind, the kind more of them are: of the closest asked for,
 * those whose newest month is the last one loaded. Null under MIDDLE_OF of them, or while asked for.
 */
export function middleRate({ wells, production }: ReadyWells) {
  if (production === null) return null;
  const rated = wells.slice(0, WELLS_ASKED).flatMap((well) => {
    const months = production.get(well.uwi);
    const latest = months && well.type !== null ? latestRate(months, well.type) : null;
    return latest?.current && well.type !== null
      ? [{ well, type: well.type, month: latest.month, rate: latest.rate }]
      : [];
  });
  const of = (type: WellType) => rated.filter((r) => r.type === type);
  const [oil, gas] = [of('oil'), of('gas')];
  const [type, list] = gas.length > oil.length ? (['gas', gas] as const) : (['oil', oil] as const);
  const middle = list.length < MIDDLE_OF ? null : median(list.map((r) => r.rate));
  const month = list[0]?.month;
  return middle === null || month === undefined ? null : { type, middle, month, list };
}

export function rateSource(state: WellsState): Source | null {
  const middle = state.phase === 'ready' ? middleRate(state) : null;
  if (state.phase !== 'ready' || !middle) return null;
  const { type, month, list } = middle;
  const kind = TYPE_NAMES[type].toLowerCase();
  const asked = Math.min(state.wells.length, WELLS_ASKED);
  return {
    kind: 'worked',
    title: `${TYPE_NAMES[type]} from nearby wells`,
    steps: [
      { name: `Producing wells within ${String(NEAR_KM)} km`, value: String(state.wells.length) },
      ...(asked < state.wells.length
        ? [{ name: 'Whose production was read', how: 'The closest', value: String(asked) }]
        : []),
      {
        name: `${TYPE_NAMES[type]} wells with a figure for ${monthName(month)}`,
        how: 'The last month loaded',
        value: String(list.length),
      },
      {
        name: `Middle ${kind} well`,
        how: 'Half make more, half make less',
        value: rateText(middle.middle, type),
      },
    ],
    rows: {
      of: list.length,
      head: ['Well', 'Company', 'Rate'],
      list: list
        .slice(0, ROWS)
        .map(({ well, rate }: { well: NearWell; rate: number }) => [
          shortUwi(well.uwi),
          well.company ?? '– not given',
          rateText(rate, type),
        ]),
    },
    how: 'A well’s volume in the month, divided by the days in the month. A well with no figure for that month is left out, never counted as zero.',
  };
}

export type SoldNear = ReturnType<typeof soldNear>;

export const pricesOf = (sold: SoldNear) =>
  sold.flatMap(({ sold: p }) =>
    p.dollarsPerHectare === null ? [] : [Number(p.dollarsPerHectare)],
  );

export function priceSource(sold: SoldNear): Source | null {
  const priced = sold.filter((s) => s.sold.dollarsPerHectare !== null);
  const middle = median(pricesOf(sold));
  if (middle === null) return null;
  return {
    kind: 'worked',
    title: 'Past price nearby',
    steps: [
      {
        name: 'Parcels sold',
        how: `Last ${String(PAST_YEARS)} years, within ${String(NEAR_KM)} km`,
        value: String(sold.length),
      },
      ...(priced.length < sold.length
        ? [{ name: 'With a price in the results', value: String(priced.length) }]
        : []),
      priced.length === 1
        ? { name: 'Its price', value: perHectare(middle) }
        : {
            name: 'Middle price',
            how: 'Half sold for more, half for less',
            value: perHectare(middle),
          },
    ],
    rows: {
      of: priced.length,
      head: ['Parcel', 'Sold', 'C$/ha'],
      list: priced
        .slice(0, ROWS)
        .map(({ sold: p }) => [
          p.contractNo,
          fullDay(p.saleDate),
          dollars(Number(p.dollarsPerHectare)),
        ]),
    },
    how: 'From the department’s sale results. A price covers every depth sold in that parcel, which may not be the depths offered here.',
  };
}

export function siteSource(state: SitesState): Source | null {
  const found = state.phase === 'ready' ? state.found : null;
  const nearest = found?.near[0];
  if (state.phase !== 'ready' || !found || !nearest) return null;
  return {
    kind: 'worked',
    title: 'Nearest producing site',
    steps: [
      {
        name: `Producing sites within ${String(NEAR_KM)} km`,
        value: String(found.near.length),
      },
      { name: 'The nearest of them', value: `${nearest.km.toFixed(1)} km` },
    ],
    rows: {
      of: found.near.length,
      head: ['Site', 'Gathers', 'Away'],
      list: found.near
        .slice(0, ROWS)
        .map(({ site, km }) => [
          site.name === null ? '– not given' : companyName(site.name),
          GATHERS[site.gathers],
          `${km.toFixed(1)} km`,
        ]),
    },
    how: `A straight line from the parcel’s middle to the site, not the way by road. ${
      state.fileDate === null
        ? 'The regulator’s list came undated.'
        : `From the regulator’s list of ${fullDay(state.fileDate)}.`
    }`,
  };
}

/** "5 producing within 10 km, middle oil well 20.0 m³/d". */
export function wellsLine(state: ReadyWells): string {
  const n = state.wells.length;
  if (n === 0)
    return state.answer.dates.size === 0
      ? 'No wells have been loaded yet'
      : `No producing well is loaded within ${String(NEAR_KM)} km`;
  const middle = middleRate(state);
  return `${count(n, 'producing well')} within ${String(NEAR_KM)} km${
    middle
      ? `, middle ${TYPE_NAMES[middle.type].toLowerCase()} well ${rateText(middle.middle, middle.type)}`
      : ''
  }`;
}
