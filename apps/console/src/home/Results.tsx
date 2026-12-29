import type { SaleParcel } from '../api/landSales';
import { count, hectares, isSold, named, shortDay, type Sale } from './model';
import { dollars } from './nearby';
import { areaText, companyName, zoneText } from './names';
import { Rising, TOP } from './Rising';

const price = (p: SaleParcel) => (p.dollarsPerHectare === null ? -1 : Number(p.dollarsPerHectare));

/** What the last sale's parcels went for, the dearest first, those not sold at the end (F-545). */
export function Results({
  sale,
  list,
  picked,
  onOpen,
  note,
}: {
  sale: Sale;
  /** Its parcels in the region in view. */
  list: readonly SaleParcel[];
  picked: string | null;
  onOpen: (id: string) => void;
  note: string | null;
}) {
  const name = `Results of the ${shortDay(sale.day)} sale`;
  const rows = [...list].sort(
    (a, b) => price(b) - price(a) || a.contractNo.localeCompare(b.contractNo),
  );
  return (
    <Rising
      name={name}
      all="All results"
      more={rows.length > TOP ? 'View all results' : null}
      note={note}
    >
      {(whole, shut) => (
        <>
          <div className="home-head">
            <h2 className="home-title">{name}</h2>
            <span className="quiet">
              {list.filter(isSold).length} of {count(list.length, 'parcel')} sold
            </span>
          </div>
          <div className="home-table home-table-results">
            <table>
              <thead>
                <tr>
                  <th scope="col" data-column="parcel">
                    Parcel
                  </th>
                  <th scope="col" className="home-wide-only" data-column="buyer">
                    Buyer
                  </th>
                  <th scope="col" className="home-wide-only" data-column="area">
                    Area
                  </th>
                  <th scope="col" className="home-wide-only">
                    Zone
                  </th>
                  <th scope="col" className="home-number home-wide-only" data-column="size">
                    Size (ha)
                  </th>
                  <th scope="col" className="home-number" data-column="price">
                    Price (C$/ha)
                  </th>
                  <th scope="col" className="home-number" data-column="paid">
                    Paid (C$)
                  </th>
                </tr>
              </thead>
              <tbody>
                {(whole ? rows : rows.slice(0, TOP)).map((p) => (
                  <tr key={p.id} className={p.id === picked ? 'home-picked' : undefined}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-pressed={p.id === picked}
                        onClick={() => {
                          shut();
                          onOpen(p.id);
                        }}
                      >
                        {p.contractNo}
                      </button>
                    </th>
                    <td className="home-wide-only">
                      <span className="home-zone" title={p.buyers ?? undefined}>
                        {p.buyers === null ? '–' : companyName(p.buyers)}
                      </span>
                    </td>
                    <td className="home-wide-only" title={p.land}>
                      {areaText(p.land) ?? '– not given'}
                    </td>
                    <td className="home-wide-only">
                      <span className="home-zone" title={p.zone ?? undefined}>
                        {p.zone === null ? '– not given' : zoneText(p.zone)}
                      </span>
                    </td>
                    <td className="home-number home-wide-only">
                      {p.hectares === null ? '– not given' : hectares(p.hectares)}
                    </td>
                    <td className="home-number">
                      {isSold(p)
                        ? p.dollarsPerHectare === null
                          ? '– not given'
                          : dollars(Number(p.dollarsPerHectare))
                        : `– ${p.status === null ? 'no result' : named(p.status).toLowerCase()}`}
                    </td>
                    <td className="home-number">
                      {p.bonus === null ? '–' : dollars(Number(p.bonus))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <p className="home-empty">No parcel of the last sale matches.</p>}
        </>
      )}
    </Rising>
  );
}
