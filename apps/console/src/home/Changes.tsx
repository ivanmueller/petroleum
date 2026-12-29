import { useState } from 'react';

import { Icon } from '../frame/icons';
import { CHANGE_KINDS, HOME_PATHS } from './icons';
import { shortDay } from './model';
import { NEAR_KM, type Change, type ChangeKind } from './nearby';
import { CutWarning, Head, Waiting } from './sections';
import { Sheet } from './Sheet';

/** How many changes stand beside the map. */
const CHANGES_BESIDE = 14;

const away = (c: Change) => (c.km < 1 ? '< 1 km' : `${c.km.toFixed(0)} km`);

/** The kinds that have any, in their order, each with its lines. */
const kindsOf = (changes: readonly Change[]) =>
  CHANGE_KINDS.map((kind) => ({
    ...kind,
    lines: changes.filter((c) => c.kind === kind.kind),
  })).filter(({ lines }) => lines.length > 0);

/** A kind's own icon on its tint; its name for the pointer and a screen reader. */
function Mark({ kind }: { kind: ChangeKind }) {
  const { one, icon } = CHANGE_KINDS.find((k) => k.kind === kind) ?? CHANGE_KINDS[0];
  return (
    <span className={`home-mark home-mark-${kind}`} title={one}>
      <Icon d={icon} size={12} />
      <span className="home-hidden">{one}: </span>
    </span>
  );
}

/**
 * What happened beside the coming parcels, the newest first (F-544, F-545): a row for each, as
 * Linear's list of projects, its marks joined by a line as in GitHub's and Linear's timelines. Beside
 * the map the newest; all of them on a sheet, as a table.
 */
export function Changes({
  phase,
  changes,
  cut,
  since,
  open,
  onOpen,
  onRetry,
  onPick,
}: {
  phase: 'loading' | 'failed' | 'ready';
  /** All of them, the newest first. */
  changes: readonly Change[];
  /** Some of the records near the parcels were left out of the answer. */
  cut: boolean;
  since: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  onRetry: () => void;
  /** Opens the coming parcel a change is nearest to. */
  onPick: (id: string) => void;
}) {
  const [only, setOnly] = useState<ChangeKind | null>(null);
  const kinds = kindsOf(changes);
  // A region chosen since may have none of the kind.
  const kind = kinds.some((k) => k.kind === only) ? only : null;
  const none = changes.length === 0 && (
    <p className="home-empty">
      Nothing {cut ? 'in the list ' : ''}within {NEAR_KM} km of a coming parcel since{' '}
      {shortDay(since)}.
    </p>
  );
  const shut = () => {
    onOpen(false);
  };
  return (
    <section aria-label="What changed">
      <Head title="What changed">
        <span className="quiet">Since {shortDay(since)}</span>
      </Head>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : (
        <>
          {cut && <CutWarning />}
          {none}
          <ul className="home-changes">
            {changes.slice(0, CHANGES_BESIDE).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="home-change"
                  onClick={() => {
                    onPick(c.parcel.id);
                  }}
                >
                  <Mark kind={c.kind} />
                  <span className="home-change-text" title={`${c.name}, ${c.what}`}>
                    <span className="home-strong">{c.name}</span>{' '}
                    <span className="quiet">{c.what}</span>
                  </span>
                  <span className="quiet home-change-near" title={`${away(c)} from the parcel`}>
                    {c.parcel.contractNo}
                  </span>
                  <span className="quiet home-change-day">{shortDay(c.day)}</span>
                </button>
              </li>
            ))}
          </ul>
          {changes.length > 0 && (
            <button
              type="button"
              className="home-link home-more"
              aria-haspopup="dialog"
              onClick={() => {
                onOpen(true);
              }}
            >
              View all changes
            </button>
          )}
          <Sheet open={open} side="right" label="All changes" onClose={shut}>
            <div className="home-sheet-head">
              <div>
                <h2 className="home-title">What changed</h2>
                <p className="quiet">
                  Within {NEAR_KM} km of a coming parcel since {shortDay(since)}
                </p>
              </div>
              <button type="button" className="home-icon" aria-label="Close" onClick={shut}>
                <Icon d={HOME_PATHS.close} />
              </button>
            </div>
            <div className="home-tabs" role="group" aria-label="Kind of change">
              {[{ kind: null, name: 'All', lines: changes }, ...kinds].map((tab) => (
                <button
                  key={tab.name}
                  type="button"
                  aria-pressed={tab.kind === kind}
                  onClick={() => {
                    setOnly(tab.kind);
                  }}
                >
                  {tab.name} <span className="quiet">{tab.lines.length}</span>
                </button>
              ))}
            </div>
            <div className="home-sheet-body">
              {cut && <CutWarning />}
              {none}
              <div className="home-table home-table-changes">
                <table>
                  <thead>
                    <tr>
                      <th data-column="name">Name</th>
                      <th data-column="what">Activity</th>
                      <th data-column="detail" className="home-wide-only">
                        Rig, zone or size
                      </th>
                      <th data-column="near">Parcel</th>
                      <th data-column="away" className="home-number home-wide-only">
                        Distance
                      </th>
                      <th data-column="day" className="home-number">
                        Latest
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes
                      .filter((c) => kind === null || c.kind === kind)
                      .map((c) => (
                        <tr key={c.id}>
                          <th scope="row" title={c.name}>
                            <span className="home-change-name">
                              <Mark kind={c.kind} />
                              <span>{c.name}</span>
                            </span>
                          </th>
                          <td title={c.what}>{c.what}</td>
                          <td className="home-wide-only" title={c.detail}>
                            {c.detail === '' ? '–' : c.detail}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="home-link"
                              aria-label={`Open parcel ${c.parcel.contractNo}, near ${c.name}`}
                              onClick={() => {
                                onPick(c.parcel.id);
                              }}
                            >
                              {c.parcel.contractNo}
                            </button>
                          </td>
                          <td className="home-number home-wide-only">{away(c)}</td>
                          <td className="home-number">{shortDay(c.day)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Sheet>
        </>
      )}
    </section>
  );
}
