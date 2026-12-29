import { useState } from 'react';

import { Icon } from '../frame/icons';
import { CHANGE_NAMES, HOME_PATHS } from './icons';
import { shortDay } from './model';
import { NEAR_KM, type Change, type ChangeKind } from './nearby';
import { CutWarning, Head, Waiting } from './sections';
import { Sheet } from './Sheet';

/** How many changes stand beside the map. */
export const CHANGES_BESIDE = 8;

const away = (c: Change) => (c.km < 1 ? '< 1 km' : `${c.km.toFixed(0)} km`);

/** The kinds that have any, in their order. */
const groupsOf = (changes: readonly Change[]) =>
  CHANGE_NAMES.map((group) => ({
    ...group,
    lines: changes.filter((c) => c.kind === group.kind),
  })).filter((group) => group.lines.length > 0);

/** The newest of each kind in turn, so that a busy kind does not push the others out. */
export function newestOfEach(changes: readonly Change[], many: number): Set<string> {
  const groups = groupsOf(changes);
  const kept = new Set<string>();
  for (let n = 0; kept.size < Math.min(many, changes.length); n += 1)
    for (const { lines } of groups) {
      const line = lines[n];
      if (line && kept.size < many) kept.add(line.id);
    }
  return kept;
}

function GroupName({ kind, name, many }: { kind: ChangeKind; name: string; many: number }) {
  return (
    <>
      <span className={`home-tag home-tag-${kind}`}>{name}</span>{' '}
      <span className="quiet">{many}</span>
    </>
  );
}

/**
 * Who is at work beside the coming parcels (F-544): grouped by kind under a band with its count, as
 * Linear's list of issues. Beside the map the newest of each; all of them on a sheet, as a table.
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
  const groups = groupsOf(changes);
  const beside = newestOfEach(changes, CHANGES_BESIDE);
  // A region chosen since may have none of the kind.
  const kind = groups.some((g) => g.kind === only) ? only : null;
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
          {groups.map((group) => (
            <div key={group.kind} className="home-group">
              <h3>
                <GroupName {...group} many={group.lines.length} />
              </h3>
              <ul>
                {group.lines
                  .filter((c) => beside.has(c.id))
                  .map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="home-change"
                        onClick={() => {
                          onPick(c.parcel.id);
                        }}
                      >
                        <span className="home-strong" title={c.name}>
                          {c.name}
                        </span>
                        <span>{c.parcel.contractNo}</span>
                        <span className="quiet" title={c.detail}>
                          {c.what}, {shortDay(c.day)}
                        </span>
                        <span className="quiet">{away(c)}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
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
              {[{ kind: null, name: 'All', lines: changes }, ...groups].map((tab) => (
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
                  {groups
                    .filter((g) => kind === null || g.kind === kind)
                    .map((group) => (
                      <tbody key={group.kind}>
                        <tr className="home-band">
                          <th colSpan={6} scope="rowgroup">
                            <GroupName {...group} many={group.lines.length} />
                          </th>
                        </tr>
                        {group.lines.map((c) => (
                          <tr key={c.id}>
                            <th scope="row" title={c.name}>
                              {c.name}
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
                    ))}
                </table>
              </div>
            </div>
          </Sheet>
        </>
      )}
    </section>
  );
}
