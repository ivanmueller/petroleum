import type { ReactNode } from 'react';

import { Icon } from '../frame/icons';
import { HOME_PATHS } from './icons';
import {
  ALL_SALES,
  count,
  daysUntil,
  fullDay,
  isSold,
  LAST_SALE,
  shortDay,
  type Sale,
} from './model';
import { middlePrices, perHectare, type Ranked } from './nearby';

/** How many sales the last one's price is set beside. */
const SALES_BACK = 8;
/** A parcel of this many points or more is counted on its sale's card. */
const HIGH = 50;

interface Bar {
  key: string;
  size: number;
  /** What the pointer reads over it. */
  tip: string;
  strong: boolean;
}

/** A few bars at a card's right and the one figure they lead to: a glance, the detail is below. */
function Figure({
  says,
  figure,
  unit = '',
  bars,
}: {
  says: string;
  figure: string;
  /** Left out where the boxes are narrow; `says` keeps it. */
  unit?: string;
  bars: readonly Bar[];
}) {
  const most = Math.max(...bars.map((b) => b.size), 0);
  if (most === 0) return null;
  return (
    <span className="home-figure" title={says}>
      <span className="home-columns" aria-hidden="true">
        {bars.map((b) => (
          <span key={b.key} title={b.tip} className={b.strong ? 'home-column-strong' : undefined}>
            <span style={{ height: `${String(Math.round((b.size / most) * 100))}%` }} />
          </span>
        ))}
      </span>
      <span className="quiet">
        {figure}
        {unit !== '' && <span className="home-figure-unit"> {unit}</span>}
      </span>
    </span>
  );
}

function Card({
  icon,
  title,
  when,
  line,
  chosen,
  onChoose,
  children,
}: {
  icon?: ReactNode;
  title: string;
  when?: string;
  line: string;
  chosen: boolean;
  onChoose: () => void;
  children?: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={chosen} onClick={onChoose}>
      <span className="home-card-text">
        <span className="home-card-title">
          {icon}
          <span className="home-strong">{title}</span>
          {when !== undefined && <span className="quiet"> {when}</span>}
        </span>
        <span className="quiet"> {line}</span>
      </span>
      {children}
    </button>
  );
}

const inDays = (day: string, today: string) => {
  const left = daysUntil(day, today);
  return left === 0 ? 'today' : `in ${count(left, 'day')}`;
};

/** How the sale's parcels spread over the points, in tens, and how many are high. */
function Spread({ day, ranks }: { day: string; ranks: readonly Ranked[] }) {
  const points = ranks.filter((r) => r.parcel.saleDate === day).map((r) => r.points);
  const high = points.filter((p) => p >= HIGH).length;
  return (
    <Figure
      says={`The parcels by points, 0 to 100: ${count(high, 'parcel')} at ${String(HIGH)} or more`}
      figure={`${String(high)} at ${String(HIGH)}+`}
      unit="points"
      bars={Array.from({ length: 10 }, (_, i) => {
        const from = i * 10;
        const to = i === 9 ? 100 : from + 9;
        const size = points.filter((p) => p >= from && p <= to).length;
        return {
          key: String(from),
          size,
          tip: `${String(from)} to ${String(to)} points: ${count(size, 'parcel')}`,
          strong: from >= HIGH,
        };
      })}
    />
  );
}

/**
 * The sales to choose from (F-545): the last one held, the next, the one after, and every coming one.
 * Each with a small chart of its own, as Stripe's overview sets a figure beside its line.
 */
export function Sales({
  sales,
  last,
  past,
  ranks,
  chosen,
  today,
  onChoose,
}: {
  sales: readonly Sale[];
  last: Sale | null;
  /** The past sales' parcels and the points; empty until they are in, and the charts wait. */
  past: Parameters<typeof middlePrices>[0];
  ranks: readonly Ranked[];
  chosen: string;
  today: string;
  onChoose: (sale: string) => void;
}) {
  const prices = middlePrices(past, SALES_BACK);
  const newest = prices.at(-1);
  const parcels = sales.reduce((n, s) => n + s.parcels.length, 0);
  return (
    <div className="home-sale-cards">
      {last && (
        <Card
          icon={<Icon d={HOME_PATHS.held} />}
          title="Last sale"
          line={`${shortDay(last.day)} · ${String(last.parcels.filter(isSold).length)} sold`}
          chosen={chosen === LAST_SALE}
          onChoose={() => {
            onChoose(LAST_SALE);
          }}
        >
          {newest?.day === last.day && (
            <Figure
              says={`The middle price paid per hectare at the last ${count(prices.length, 'sale')}`}
              figure={perHectare(newest.price)}
              bars={prices.map(({ day, price }) => ({
                key: day,
                size: price,
                tip: `${fullDay(day)}: middle price ${perHectare(price)}`,
                strong: day === last.day,
              }))}
            />
          )}
        </Card>
      )}
      {sales.slice(0, 2).map(({ day, parcels: offered }, i) => (
        <Card
          key={day}
          icon={i === 0 && <Icon d={HOME_PATHS.next} fill />}
          title={i === 0 ? 'Next sale' : fullDay(day)}
          when={inDays(day, today)}
          line={`${i === 0 ? `${shortDay(day)} · ` : ''}${count(offered.length, 'parcel')}`}
          chosen={day === chosen}
          onChoose={() => {
            onChoose(day);
          }}
        >
          <Spread day={day} ranks={ranks} />
        </Card>
      ))}
      {sales.length > 1 && (
        <Card
          title="All sales"
          line={`${count(sales.length, 'sale')} · ${count(parcels, 'parcel')}`}
          chosen={chosen === ALL_SALES}
          onChoose={() => {
            onChoose(ALL_SALES);
          }}
        >
          <Figure
            says="How many parcels each coming sale offers"
            figure={`to ${shortDay(sales.at(-1)?.day ?? '')}`}
            bars={sales.map((s) => ({
              key: s.day,
              size: s.parcels.length,
              tip: `${fullDay(s.day)}: ${count(s.parcels.length, 'parcel')}`,
              strong: true,
            }))}
          />
        </Card>
      )}
    </div>
  );
}
