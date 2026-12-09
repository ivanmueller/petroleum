// The place a picked pipeline segment (F-456-10) or land sale parcel (F-456-11) opens, the well's
// panel's place at the map's top right. Neither panel is drawn yet: the owner's choice (2026-12-05)
// is that a click opens this place saying it is coming soon, each panel drawn later on a canvas.
// It asks nothing of any source: what it shows comes from the map's answer that drew the thing,
// with that answer's dates, which stay with it whatever the layer shows later (F-456-10-R1-01).
// Held by the workspace until the person closes it or picks something else.

import type { RefObject } from 'react';

import { Icon, PATHS } from '../frame/icons';

/** What a picked segment or parcel shows, as the map's answer gave it. */
export interface PickedOther {
  /** One per thing picked, e.g. "segment:1001" or "parcel:5001". */
  key: string;
  /** "Pipeline segment" or "Land sale parcel". */
  kind: string;
  /** Its identifier: the licence and line, or the contract number. */
  title: string;
  /** What the map's answer already gives of it, label and value (a segment's, F-515); none else. */
  rows?: readonly (readonly [string, string])[];
  /** The dates of the answer it came from. */
  dates: string[];
  /** A warning that stays with it (a parcel placed by its land), or null. */
  note: string | null;
  madeUp: boolean;
  /** The Close button's name ("Close the segment"). */
  closeLabel: string;
}

export function ComingSoonPanel({
  picked,
  headingRef,
  onClose,
  hidden = false,
}: {
  picked: PickedOther;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  /** Set aside while the layer's editor has the shared place (F-462; F-456-10-D1-03). */
  hidden?: boolean;
}) {
  return (
    <section
      className="well-panel glass"
      hidden={hidden}
      aria-labelledby="other-panel-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="well-panel-head">
        <div className="well-panel-title">
          <span className="small quiet">{picked.kind}</span>
          <h2 id="other-panel-title" className="mono" ref={headingRef} tabIndex={-1}>
            {picked.title}
          </h2>
          {picked.dates.map((d) => (
            <span key={d} className="small quiet">
              {d}
            </span>
          ))}
        </div>
        <button type="button" className="ib" aria-label={picked.closeLabel} onClick={onClose}>
          <Icon d={PATHS.close} size={14} box={10} />
        </button>
      </div>
      {picked.madeUp && (
        <div className="well-panel-tags">
          <span className="chip">Made-up records</span>
        </div>
      )}
      <div className="well-panel-body">
        {picked.note && <p className="small">{picked.note}</p>}
        {picked.rows && picked.rows.length > 0 ? (
          <dl className="well-facts">
            {picked.rows.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <>
            <p>Coming soon.</p>
            <p className="quiet">Its panel is being designed.</p>
          </>
        )}
      </div>
    </section>
  );
}
