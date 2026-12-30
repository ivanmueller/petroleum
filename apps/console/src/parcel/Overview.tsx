// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
//
// Page 1 of a parcel's page (F-552; the board "1. Overview"): what is known in one line each, after
// Stripe's Payments table, every line with its source and opening its own part; then what no record
// loaded can say. A line comes with the page that answers it: none stands here empty before that.

import type { SaleParcel } from '../api/landSales';
import { count } from '../home/model';
import { companyName } from '../home/names';
import { median, NEAR_KM, PAST_YEARS, perHectare } from '../home/nearby';
import type { Surroundings } from '../home/useNearby';
import { leadOf } from './lead';
import { SourceMark } from './SourceView';
import {
  pricesOf,
  rightsOf,
  wellsLine,
  type Source,
  type SoldNear,
  type SourceId,
} from './sources';
import { SITE_KINDS } from './around';
import type { SitesState, WellsState } from './useAround';

export type Part =
  'Overview' | 'Rights and geology' | 'Wells' | 'Land' | 'Access' | 'Value' | 'Documents';

const WAITING = '…';
const FAILED = '– could not be loaded';

function soldLine(near: Surroundings, sold: SoldNear): string {
  if (near.phase !== 'ready') return near.phase === 'loading' ? WAITING : FAILED;
  const cut = near.cut ? ', of a list cut short' : '';
  if (sold.length === 0) return `No parcel sold within ${String(NEAR_KM)} km in the sales loaded`;
  const prices = pricesOf(sold);
  const middle = median(prices);
  const among = `${count(sold.length, 'parcel')} sold in ${String(PAST_YEARS)} years${cut}`;
  if (middle === null) return `– no price given, ${among}`;
  return prices.length === 1
    ? `${perHectare(middle)}, ${among}`
    : `${perHectare(middle)}, the middle of ${among}`;
}

function siteLine(sites: SitesState): string {
  if (sites.phase !== 'ready') return sites.phase === 'loading' ? WAITING : FAILED;
  if (sites.found === null) return '– no list of sites has been loaded';
  const { near, whole } = sites.found;
  const [nearest] = near;
  if (!nearest)
    return whole
      ? `No producing site within ${String(NEAR_KM)} km in the list loaded`
      : '– the list of sites loaded does not reach all of the land around';
  const { name, gathers } = nearest.site;
  return `${nearest.km.toFixed(1)} km to the nearest ${SITE_KINDS[gathers].toLowerCase()}${
    name === null ? '' : `, ${companyName(name)}`
  }${whole ? '' : ', in the part loaded'}`;
}

const NOT_KNOWN = [
  ['Porosity and pressure', 'No survey of them is loaded'],
  ['Room in lines and plants', 'Not public. Ask the company that runs them'],
  ['Cost of a pad and pipe', 'No reliable public figure. Add your own under Value'],
  ['Who may use the roads', 'No road records are loaded'],
] as const;

/** A line's answer first and strong; no surface access on red, since it can end a bid. */
function Known({ text }: { text: string }) {
  const { lead, stops, rest } = leadOf(text);
  return (
    <>
      {lead !== '' && (stops ? <span className="tag tag-stop">{lead}</span> : <b>{lead}</b>)}
      {rest}
    </>
  );
}

export function Overview({
  parcel,
  conditions,
  placed,
  near,
  sold,
  wells,
  sites,
  zones,
  held,
  value,
  open,
  kindOf,
  onSource,
  onPart,
}: {
  parcel: SaleParcel;
  /** Its restrictions in one line; null while they are asked for. */
  conditions: string | null;
  /** It has a shape, so what is near it can be found. */
  placed: boolean;
  near: Surroundings;
  sold: SoldNear;
  wells: WellsState;
  sites: SitesState;
  /** What Rights and geology says in a line (F-552-2); null while it is asked for. */
  zones: string | null;
  held: string | null;
  /** The most that could be paid for it, in the middle case (F-552-6); null while it is worked out. */
  value: string | null;
  /** The source open at the left. */
  open: SourceId | null;
  /** Null when there is nothing to show for it. */
  kindOf: (id: SourceId) => Source['kind'] | null;
  onSource: (id: SourceId) => void;
  onPart: (part: Part) => void;
}) {
  const { rights, depths } = rightsOf(parcel);
  const around = (text: string) => (placed ? text : '– the parcel has no shape to look around');
  // In the order a bid is decided: what it is worth, what could stop it, then the rest (F-556).
  const lines: { name: string; text: string; source: SourceId; part: Part }[] = [
    { name: 'Most to pay', text: value ?? WAITING, source: 'value', part: 'Value' },
    { name: 'Past price', text: around(soldLine(near, sold)), source: 'price', part: 'Land' },
    {
      name: 'Restrictions',
      text: conditions ?? WAITING,
      source: 'restrictions',
      part: 'Access',
    },
    { name: 'Zones', text: around(zones ?? WAITING), source: 'depth', part: 'Rights and geology' },
    { name: 'Held now', text: around(held ?? WAITING), source: 'held', part: 'Rights and geology' },
    {
      name: 'Wells nearby',
      text: around(
        wells.phase === 'ready' ? wellsLine(wells) : wells.phase === 'loading' ? WAITING : FAILED,
      ),
      source: 'rate',
      part: 'Wells',
    },
    { name: 'Getting there', text: around(siteLine(sites)), source: 'site', part: 'Access' },
    {
      name: 'Rights',
      text:
        depths === null
          ? rights
          : depths.startsWith('P&NG')
            ? depths
            : `${rights}, ${depths.charAt(0).toLowerCase()}${depths.slice(1)}`,
      source: 'notice',
      part: 'Rights and geology',
    },
  ];
  return (
    <>
      <section aria-label="At a glance">
        <div className="home-head">
          <h2>At a glance</h2>
        </div>
        <div className="data-table parcel-glance">
          <table>
            <thead>
              <tr>
                <th scope="col" data-column="part">
                  Part
                </th>
                <th scope="col">What we know</th>
                <th scope="col" data-column="source">
                  Source
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map(({ name, text, source, part }) => {
                const kind = kindOf(source);
                return (
                  <tr
                    key={name}
                    className="parcel-goes"
                    onClick={() => {
                      onPart(part);
                    }}
                  >
                    <th scope="row">
                      {/* Its press goes up to the row. */}
                      <button type="button" title={`Opens ${part}`}>
                        {name}
                      </button>
                    </th>
                    <td className="parcel-known">
                      <Known text={text} />
                    </td>
                    <td>
                      {kind === null ? (
                        '–'
                      ) : (
                        <SourceMark
                          id={source}
                          kind={kind}
                          open={open}
                          onOpen={onSource}
                          about={name}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-label="Not known yet">
        <div className="home-head">
          <h2>Not known yet</h2>
        </div>
        <div className="data-table parcel-glance">
          <table>
            <thead>
              <tr>
                <th scope="col" data-column="what">
                  What
                </th>
                <th scope="col">Why</th>
              </tr>
            </thead>
            <tbody>
              {NOT_KNOWN.map(([what, why]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  <td>{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
