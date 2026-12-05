// The pipeline segment's panel (F-456-10), in the well's panel's place at the map's top right.
// The segment's own panel is not drawn yet: the owner's choice (2026-12-05) is that a click on a
// line opens this place saying it is coming soon, and the panel is drawn next, on a canvas first.
// It asks nothing of any source: what it shows is the line's identifier from the map's answer.
// Held by the workspace until the person closes it or picks a well or another segment.

import type { RefObject } from 'react';

import { Icon, PATHS } from '../frame/icons';
import type { PipelineLoad } from './answer';
import { loadDate } from './LayerParts';

/** The picked segment, as the map's answer gave it. */
export interface PickedSegment {
  id: number;
  /** Its licence and line ("X1234-1"). */
  line: string;
  madeUp: boolean;
  /** The load the line was drawn from: its date stays with it (F-456-10-R1-01). */
  load: PipelineLoad;
}

export function SegmentPanel({
  picked,
  headingRef,
  onClose,
  hidden = false,
}: {
  picked: PickedSegment;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  /** Set aside while the layer's editor has the shared place (F-462; F-456-10-D1-03). */
  hidden?: boolean;
}) {
  return (
    <section
      className="well-panel glass"
      hidden={hidden}
      aria-labelledby="segment-panel-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="well-panel-head">
        <div className="well-panel-title">
          <span className="small quiet">Pipeline segment</span>
          <h2 id="segment-panel-title" className="mono" ref={headingRef} tabIndex={-1}>
            {picked.line}
          </h2>
          <span className="small quiet">{loadDate(picked.load, picked.madeUp)}</span>
        </div>
        <button type="button" className="ib" aria-label="Close the segment" onClick={onClose}>
          <Icon d={PATHS.close} size={14} box={10} />
        </button>
      </div>
      {picked.madeUp && (
        <div className="well-panel-tags">
          <span className="chip">Made-up records</span>
        </div>
      )}
      <div className="well-panel-body">
        <p>Coming soon.</p>
        <p className="quiet">The segment’s panel is being designed.</p>
      </div>
    </section>
  );
}
