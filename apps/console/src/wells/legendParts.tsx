// The status mark and the date line, shared by the legend and the layer's editor.

import type { St37StatusClass } from '@grain/domain';

import { WELL_MARK_RINGS, WELL_STATUS_COLOURS, WELL_SYMBOL_INK } from '../styles/tokens';
import { day, dayOf } from './format';
import { MARK_SHAPES } from './marks';
import type { WellSymbol } from './symbol';
import { SYMBOL_PARTS } from './symbolMarks';
import type { WellsState } from './useWells';

/**
 * A status's mark as the map draws it (wells/marks.ts), for the legend: in its colour, or in a
 * layer's one colour with its shape kept (F-502-2b).
 */
export function StatusMark({ status, colour: one }: { status: St37StatusClass; colour?: string }) {
  const colour = one ?? WELL_STATUS_COLOURS[status];
  const shape = MARK_SHAPES[status];
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="6.5" fill={WELL_MARK_RINGS.edge} />
      <circle cx="9" cy="9" r="5.5" fill={WELL_MARK_RINGS.inner} />
      {shape === 'ring' ? (
        <circle cx="9" cy="9" r="3.4" fill="none" stroke={colour} strokeWidth="1.7" />
      ) : (
        <circle cx="9" cy="9" r="4.25" fill={colour} />
      )}
      {shape === 'slash' && (
        <path
          d="M6.2 11.8 11.8 6.2"
          stroke={WELL_MARK_RINGS.inner}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

/**
 * A well's symbol as the map draws it (wells/symbolMarks.ts: the same parts), for the legend: in the
 * Light map's ink, on the legend's white glass, without the halo (F-510-3b).
 */
export function SymbolMark({ symbol }: { symbol: WellSymbol }) {
  const ink = WELL_SYMBOL_INK.light.ink;
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" overflow="visible">
      {SYMBOL_PARTS[symbol].map((p, i) =>
        p.kind === 'disc' ? (
          <circle key={i} cx="9" cy="9" r={p.r} fill={ink} />
        ) : p.kind === 'ring' ? (
          <circle key={i} cx="9" cy="9" r={p.r} fill="none" stroke={ink} strokeWidth={p.width} />
        ) : (
          <path
            key={i}
            d={`M${String(p.from[0])} ${String(p.from[1])} ${String(p.to[0])} ${String(p.to[1])}`}
            stroke={ink}
            strokeWidth={p.width}
            strokeLinecap="round"
          />
        ),
      )}
    </svg>
  );
}

/** The wells' date line: the publisher's file and the load, named apart (F-456-5-D1-05). */
export function wellsDate(state: WellsState, madeUp: boolean): string {
  if (state.phase !== 'ready') return '';
  const { sourceDate, loadedAt } = state.source;
  const loaded = `loaded ${dayOf(loadedAt)}`;
  const line = sourceDate ? `File of ${day(sourceDate)}, ${loaded}` : `Loaded ${dayOf(loadedAt)}`;
  return madeUp ? `${line} (made up)` : line;
}
