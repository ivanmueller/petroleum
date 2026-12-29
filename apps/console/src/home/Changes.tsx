import { useEffect } from 'react';

import { Icon } from '../frame/icons';
import { CHANGE_KINDS } from './icons';
import { shortDay } from './model';
import { away, NEAR_KM, type Change, type ChangeKind } from './nearby';
import { CutWarning, Head, Waiting } from './sections';
import { Shrink, useWholeFocus } from './Whole';

/** How many changes stand beside the map. */
const CHANGES_BESIDE = 10;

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
 * What happened beside the coming parcels, the newest first (F-544, F-545): a row for each, as in
 * Linear's inbox: who, and under it what they did in a sentence (F-549); its marks joined by a line
 * as in GitHub's and Linear's timelines. Beside the map the newest; asked for all of them, it moves up
 * and goes on to the foot of the screen, the map as high beside it with the same marks on it (F-547).
 */
export function Changes({
  phase,
  changes,
  cut,
  since,
  until,
  whole,
  onWhole,
  kind,
  onKind,
  marked,
  onMark,
  onRetry,
  onPick,
}: {
  phase: 'loading' | 'failed' | 'ready';
  /** All of them, the newest first. */
  changes: readonly Change[];
  /** Some of the records near the parcels were left out of the answer. */
  cut: boolean;
  since: string;
  /** The day the regulator's lists reach. */
  until: string | null;
  whole: boolean;
  onWhole: (whole: boolean) => void;
  /** The one kind on show when it is whole; null for all. */
  kind: ChangeKind | null;
  onKind: (kind: ChangeKind | null) => void;
  marked: string | null;
  /** Goes to a change on the map. */
  onMark: (id: string) => void;
  onRetry: () => void;
  /** Opens the coming parcel a change is nearest to. */
  onPick: (id: string) => void;
}) {
  const section = useWholeFocus(whole);
  useEffect(() => {
    // Picked on the map, its row comes into sight.
    if (marked !== null)
      section.current
        ?.querySelector<HTMLElement>('[aria-pressed="true"].home-change')
        ?.scrollIntoView({ block: 'nearest' });
  }, [marked, section]);
  const listed = whole
    ? changes.filter((c) => kind === null || c.kind === kind)
    : changes.slice(0, CHANGES_BESIDE);
  return (
    <section ref={section} className="home-changed" aria-label="What changed">
      <Head title="What changed">
        <span className="quiet">
          Since {shortDay(since)}
          {whole && until !== null && `, lists to ${shortDay(until)}`}
        </span>
        {whole && (
          <Shrink
            onShrink={() => {
              onWhole(false);
            }}
          />
        )}
      </Head>
      {phase !== 'ready' ? (
        <Waiting phase={phase} onRetry={onRetry} />
      ) : (
        <>
          {whole && (
            <div className="home-tabs" role="group" aria-label="Kind of change">
              {[{ kind: null, name: 'All', lines: changes }, ...kindsOf(changes)].map((tab) => (
                <button
                  key={tab.name}
                  type="button"
                  aria-pressed={tab.kind === kind}
                  onClick={() => {
                    onKind(tab.kind);
                  }}
                >
                  {tab.name} <span className="quiet">{tab.lines.length}</span>
                </button>
              ))}
            </div>
          )}
          {cut && <CutWarning />}
          {changes.length === 0 && (
            <p className="home-empty">
              Nothing {cut ? 'in the list ' : ''}within {NEAR_KM} km of a coming parcel since{' '}
              {shortDay(since)}.
            </p>
          )}
          <ul className="home-changes">
            {listed.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="home-change"
                  aria-pressed={whole ? c.id === marked : undefined}
                  onClick={() => {
                    if (whole) onMark(c.id);
                    else onPick(c.parcel.id);
                  }}
                >
                  <Mark kind={c.kind} />
                  <span className="home-change-text home-strong" title={c.name}>
                    {c.name}
                  </span>
                  <span className="quiet home-change-near" title={`${away(c)} from the parcel`}>
                    {c.parcel.contractNo}
                  </span>
                  <span className="quiet home-change-day">{shortDay(c.day)}</span>
                  <span className="quiet home-change-text home-change-what" title={c.what}>
                    {c.what}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {changes.length > 0 && !whole && (
            <button
              type="button"
              className="home-link home-more"
              onClick={() => {
                onWhole(true);
              }}
            >
              View all changes
            </button>
          )}
        </>
      )}
    </section>
  );
}
