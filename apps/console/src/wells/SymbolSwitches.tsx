// The symbols' switches (F-510-3b; F-512, the board "Wells: surface holes, laterals and bottom
// holes"): "Toggle all", then each symbol with its tick and its count of the wells in view. One
// setting, the workspace's hidden symbols, shown in three places: the legend, the editor under
// Symbol, and the layers column under Wells and Surface holes. A row switched off draws none of its
// wells and says Off.

import type { WellRow } from './answer';
import { symbolCounts } from './counts';
import { count } from './format';
import { SymbolMark } from './legendParts';
import { WELL_SYMBOLS, type WellSymbol } from './symbol';

export function SymbolSwitches({
  wells,
  hidden,
  onHidden,
  label,
  inTree = false,
}: {
  /**
   * The wells counted: those in view that pass the filters, as the legend counts them; null while
   * there are none to count, when no count is shown.
   */
  wells: readonly WellRow[] | null;
  hidden: readonly WellSymbol[];
  onHidden: (hidden: readonly WellSymbol[]) => void;
  /** The group's name, told apart where two places stand open at once. */
  label: string;
  /** In the layers column: rows indented under Surface holes, a little tighter. */
  inTree?: boolean;
}) {
  const counts = wells ? symbolCounts(wells) : null;
  const n = (k: number) => (counts ? count(k) : '');
  const off = new Set(hidden);
  const shown = WELL_SYMBOLS.reduce(
    (t, s) => t + (off.has(s.id) ? 0 : (counts?.get(s.id) ?? 0)),
    0,
  );
  const allOn = off.size === 0;
  return (
    <div className={inTree ? 'symbol-rows in-tree' : 'symbol-rows'} role="group" aria-label={label}>
      <button
        type="button"
        className="symbol-row symbol-all"
        aria-pressed={allOn ? 'true' : off.size === WELL_SYMBOLS.length ? 'false' : 'mixed'}
        onClick={() => {
          onHidden(allOn ? WELL_SYMBOLS.map((s) => s.id) : []);
        }}
      >
        <SymbolBox on={allOn} some={!allOn && off.size < WELL_SYMBOLS.length} />
        <span>Toggle all</span>
        <span className="num quiet">{n(shown)}</span>
      </button>
      {WELL_SYMBOLS.map((s) => {
        const on = !off.has(s.id);
        return (
          <button
            key={s.id}
            type="button"
            className={on ? 'symbol-row' : 'symbol-row off'}
            aria-pressed={on}
            onClick={() => {
              onHidden(on ? [...hidden, s.id] : hidden.filter((h) => h !== s.id));
            }}
          >
            <SymbolBox on={on} some={false} />
            <SymbolMark symbol={s.id} />
            <span>{s.label}</span>
            <span className="num quiet">{on ? n(counts?.get(s.id) ?? 0) : 'Off'}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A switch's box: ticked, part-ticked (Toggle all, some off) or empty. */
export function SymbolBox({ on, some }: { on: boolean; some: boolean }) {
  return (
    <span className={on || some ? 'symbol-box on' : 'symbol-box'} aria-hidden="true">
      {on && (
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor">
          <path
            d="M1.8 5.2 4 7.4 8.2 2.6"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {some && (
        <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor">
          <path d="M2 5H8" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}
