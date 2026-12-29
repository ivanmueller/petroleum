// The Wells layer's parts under its row in the layers column (F-512; the board "Wells: surface
// holes, laterals and bottom holes in the column"): Surface holes, folding open to the symbols'
// switches while they are drawn as symbols; Laterals; and, while the laterals are on, Bottom holes
// under them. Each with its eye, the same settings as the editor's switches, so one is never out of
// step with the other. The bottom holes' eye stays on show, crossed, while they are off, so they
// are switched on in one click.

import { LAYER_SWATCHES } from '../styles/tokens';
import type { WellRow } from './answer';
import { LayerEye } from './LayerEye';
import { colourName } from './LookSettings';
import { BOTTOMS_LOOKS, DEFAULT_HOLES_LOOK, DEFAULT_LATERALS_LOOK, bottomsLookOf } from './look';
import type { WellsDisplay } from './mapLayer';
import { SymbolSwitches } from './SymbolSwitches';

/** A part that folds open: the surface holes (to their switches), the laterals (to bottom holes). */
export type PartKey = 'holes' | 'laterals';

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? 'tree-chevron open' : 'tree-chevron'}
      width="9"
      height="9"
      viewBox="0 0 10 10"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 1.5 7.5 5 3 8.5z" />
    </svg>
  );
}

function PartRow({
  name,
  hint,
  on,
  onToggle,
  fold,
  sub = false,
}: {
  name: string;
  hint: string;
  on: boolean;
  onToggle: () => void;
  /** Its fold, where it has something under it. */
  fold?: { open: boolean; onFold: () => void } | undefined;
  /** Under another part (Bottom holes, under Laterals). */
  sub?: boolean;
}) {
  const lower = name.toLowerCase();
  return (
    <div className={`tree-row tree-part${sub ? ' sub' : ''}${on ? '' : ' off'}`}>
      {fold ? (
        <button
          type="button"
          className="ib ib-small tree-fold"
          aria-expanded={fold.open}
          aria-label={fold.open ? `Fold the ${lower}` : `Unfold the ${lower}`}
          onClick={fold.onFold}
        >
          <Chevron open={fold.open} />
        </button>
      ) : (
        <span className="tree-fold" />
      )}
      <span className="tree-name">
        <span className="tree-title">{name}</span>
        <span className="small quiet tree-summary">{hint}</span>
      </span>
      <LayerEye name={`the ${lower}`} on={on} onToggle={onToggle} />
    </div>
  );
}

export function PartsTree({
  display,
  onDisplay,
  wells,
  open,
  onFold,
}: {
  display: WellsDisplay;
  onDisplay: (next: WellsDisplay) => void;
  /** The wells the legend counts, for the switches' counts; null while there are none. */
  wells: readonly WellRow[] | null;
  /** The parts unfolded (this page's memory). */
  open: ReadonlySet<PartKey>;
  onFold: (part: PartKey) => void;
}) {
  const holes = display.holesLook ?? DEFAULT_HOLES_LOOK;
  const lat = display.lateralsLook ?? DEFAULT_LATERALS_LOOK;
  const symbols = holes.colour === 'symbol';
  const bottoms = display.bottoms === true;
  const bottomsName =
    BOTTOMS_LOOKS.find((b) => b.key === bottomsLookOf(display.bottomsLook))?.name ?? '';
  return (
    <div className="parts-tree" role="group" aria-label="Parts of Wells">
      <PartRow
        name="Surface holes"
        hint={colourName(holes.colour)}
        on={display.holes}
        onToggle={() => {
          onDisplay({ ...display, holes: !display.holes });
        }}
        fold={
          symbols
            ? {
                open: open.has('holes'),
                onFold: () => {
                  onFold('holes');
                },
              }
            : undefined
        }
      />
      {symbols && open.has('holes') && (
        <SymbolSwitches
          wells={wells}
          hidden={display.hiddenSymbols ?? []}
          onHidden={(hiddenSymbols) => {
            onDisplay({ ...display, hiddenSymbols });
          }}
          label="Surface holes by symbol, in the column"
          inTree
        />
      )}
      <PartRow
        name="Laterals"
        hint={lat.colour === 'one' ? LAYER_SWATCHES[lat.one].name : colourName(lat.colour)}
        on={display.laterals}
        onToggle={() => {
          onDisplay({ ...display, laterals: !display.laterals });
        }}
        fold={
          display.laterals
            ? {
                open: open.has('laterals'),
                onFold: () => {
                  onFold('laterals');
                },
              }
            : undefined
        }
      />
      {display.laterals && open.has('laterals') && (
        <PartRow
          name="Bottom holes"
          hint={bottoms ? bottomsName : 'Off'}
          on={bottoms}
          onToggle={() => {
            onDisplay({ ...display, bottoms: !bottoms });
          }}
          sub
        />
      )}
    </div>
  );
}
