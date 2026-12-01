import { useEffect, useState } from 'react';

import { apiJson } from '../lib/api';
import { addTonnes, type FracAnswer } from '../lib/wellRoyalty';
import { PanelTiles } from './MapPanel';

/**
 * A well's fracs on its panel (F-288): when it was fractured, its stages, water and proppant,
 * from the AER's frac data (Directive 059), the licence's well events together. The same answer
 * feeds the royalty's C* (WellRoyalty).
 */

/**
 * The requests in flight, by licence: the panel and the royalty estimate opened together share
 * one. An answer is not kept once it has arrived, so a panel opened again asks again and shows
 * the latest load (F-333-D1-03).
 */
const fracRead = new Map<string, Promise<FracAnswer>>();

/** For tests: forget the requests in flight. */
export function clearFrac() {
  fracRead.clear();
}

/** The licence's frac data: null while it loads, 'failed' when it could not be read. */
export function useFrac(
  organizationId: string,
  token: string,
  licence: string,
): FracAnswer | null | 'failed' {
  const key = `${organizationId}|${licence}`;
  const [state, setState] = useState<{ key: string; value: FracAnswer | 'failed' } | null>(null);
  useEffect(() => {
    let live = true;
    let read = fracRead.get(key);
    if (!read) {
      read = apiJson<FracAnswer>(
        `/petroleum/frac/v3/licence?${new URLSearchParams({ organization_id: organizationId, licence }).toString()}`,
        token,
      );
      fracRead.set(key, read);
      const asked = read;
      const forget = () => {
        if (fracRead.get(key) === asked) fracRead.delete(key);
      };
      read.then(forget, forget);
    }
    read
      .then((value) => {
        if (live) setState({ key, value });
      })
      .catch(() => {
        if (live) setState({ key, value: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [key, organizationId, token, licence]);
  return state?.key === key ? state.value : null;
}

const tonnes = (t: string) =>
  `${Number(t).toLocaleString('en-CA', { maximumFractionDigits: 0 })} t`;
const cubic = (m3: string) =>
  `${Number(m3).toLocaleString('en-CA', { maximumFractionDigits: 0 })} m³`;

const components = (n: number) => `${String(n)} component${n === 1 ? '' : 's'}`;

/**
 * The licence's proppant (F-360): each total only when nothing of it was left out (another unit,
 * or an amount that cannot be read), and only for rows loaded since that was recorded; otherwise
 * unknown, saying why, with the count beside the total it concerns. A row loaded before F-360 says
 * nothing of later fracs it may not have had.
 */
export function proppantOf(wells: FracAnswer['wells']) {
  const notRecorded = wells.some((w) => w.proppantUnknownComponents === null);
  const firstUnknown = wells.reduce((n, w) => n + (w.proppantUnknownComponents ?? 0), 0);
  const laterUnknown = wells.reduce((n, w) => n + (w.refracUnknownComponents ?? 0), 0);
  const all = (values: (string | null)[]) =>
    values.every((v): v is string => v !== null) ? addTonnes(values) : null;
  const first = notRecorded || firstUnknown > 0 ? null : all(wells.map((w) => w.proppantT));
  const hinted = first === null ? null : all(wells.map((w) => w.upgradeHintT));
  const later = notRecorded || laterUnknown > 0 ? null : all(wells.map((w) => w.refracProppantT));
  return {
    tile: notRecorded ? 'Not known' : first === null ? 'Unknown' : tonnes(first),
    hinted,
    note: notRecorded
      ? 'Proppant not known: loaded before left-out proppant was recorded.'
      : firstUnknown > 0
        ? `Proppant unknown: ${components(firstUnknown)} of the first completion left out (another unit, or an amount that cannot be read).`
        : null,
    refrac: notRecorded
      ? ''
      : laterUnknown > 0
        ? ` · re-fractured later, its proppant unknown (${components(laterUnknown)} left out)`
        : later !== null && later !== '0'
          ? ` · re-fractured later with ${tonnes(later)}`
          : '',
  };
}

/**
 * The licence's water, in words (F-333): the total only when every report of every leg gave a
 * volume; otherwise unknown, with how many reports gave none. A missing volume is never 0, and no
 * partial sum stands for the whole.
 */
export function waterText(wells: FracAnswer['wells']): string {
  if (wells.some((w) => w.waterUnknownReports === null)) {
    return 'Water not known: loaded before missing volumes were recorded';
  }
  const unknown = wells.reduce((n, w) => n + (w.waterUnknownReports ?? 0), 0);
  const known = wells.flatMap((w) => (w.waterM3 === null ? [] : [w.waterM3]));
  if (unknown > 0) {
    const reports = wells.reduce((n, w) => n + w.fracs, 0);
    return `Water unknown: ${String(unknown)} of ${String(reports)} reports give no volume`;
  }
  if (known.length < wells.length) return 'Water not known';
  return `Water ${cubic(addTonnes(known))}`;
}

export function WellFrac({
  organizationId,
  token,
  licence,
}: {
  organizationId: string;
  token: string;
  licence: string;
}) {
  const frac = useFrac(organizationId, token, licence);
  if (frac === 'failed') {
    return <p className="text-xs text-muted-foreground">The frac data could not be loaded.</p>;
  }
  if (frac === null) return <p className="text-xs text-muted-foreground">Frac: loading…</p>;
  if (!frac.source.loadedAt) {
    return (
      <p className="text-xs text-muted-foreground">
        The AER&rsquo;s frac data is not loaded yet: GitHub → Actions → Load frac data.
      </p>
    );
  }
  if (frac.wells.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No frac reported to the AER for this licence (reports from 2013 on).
      </p>
    );
  }
  const first = frac.wells.map((w) => w.firstFracDate).sort()[0] ?? '';
  const last =
    frac.wells
      .map((w) => w.lastFracDate)
      .sort()
      .at(-1) ?? '';
  const stages = frac.wells.reduce<number | null>(
    (sum, w) => (w.stages === null ? sum : (sum ?? 0) + w.stages),
    null,
  );
  const proppant = proppantOf(frac.wells);
  const hinted = proppant.hinted;
  const water = waterText(frac.wells);
  const suspect = frac.wells.some((w) => w.suspect);
  return (
    <div>
      <PanelTiles
        tiles={[
          {
            label: 'Fractured',
            value: first,
            title: last !== first ? `Last frac ${last}` : undefined,
          },
          { label: 'Stages', value: stages === null ? '—' : String(stages) },
          { label: 'Proppant', value: proppant.tile, title: water },
        ]}
      />
      <p className="mt-2 text-xs">
        {water}
        {proppant.refrac}
        {frac.wells.length > 1 ? ` · ${String(frac.wells.length)} legs reported` : ''}.
      </p>
      {proppant.note !== null && <p className="mt-1 text-xs">{proppant.note}</p>}
      {suspect && (
        <p className="mt-1 text-xs">
          The proppant reported is more than 1,000 t a stage, which reads as a reporting error.
        </p>
      )}
      {hinted !== null && hinted !== '0' && (
        <p className="mt-1 text-xs text-muted-foreground">
          {tonnes(hinted)} of it is named as coated or ceramic, which the royalty may count at more
          than sand (×1.5 or ×2.5) if the province accepted it; here every tonne counts as sand.
        </p>
      )}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
          More info
        </summary>
        <p className="mt-1 text-[0.6875rem] leading-snug text-muted-foreground">
          Source: Alberta Energy Regulator, Hydraulic Fracturing Summary Chemical and Water Use Data
          (Directive 059){frac.source.sourceDate ? `, file of ${frac.source.sourceDate}` : ''}; not
          an official version. The first completion is every frac within a year of the first.
        </p>
      </details>
    </div>
  );
}
