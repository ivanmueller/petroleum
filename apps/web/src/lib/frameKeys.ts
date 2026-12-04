import { useEffect, useRef } from 'react';

/**
 * The frame's keys (F-444; the design record `docs/design/screens/frame.md`, part 4): what each
 * does, in the order the list of keys shows them. Only keys whose act is built are here; the
 * map's own are added with the map as each is built (F-440): its columns now, then draw, measure
 * and the table.
 */
export const FRAME_KEYS: readonly { keys: readonly string[]; does: string }[] = [
  { keys: ['/'], does: 'Search' },
  { keys: ['Ctrl', 'K'], does: 'Search, also while typing' },
  { keys: ['G', 'H'], does: 'Go to the home page' },
  { keys: ['G', 'M'], does: 'Go to the map' },
  { keys: ['?'], does: 'This list of keys' },
  { keys: ['Esc'], does: 'Close what is on top' },
  { keys: ['['], does: 'Fold the legend (on the map)' },
  { keys: [']'], does: 'Hide the details (on the map)' },
];

export type FrameAct = 'search' | 'keys' | 'home' | 'map';

/** How long after G the second key of "G then H" may come. */
export const SEQUENCE_MS = 1000;

/**
 * Where a key is not the frame's: typing in a text box is the person's text, and a dialog, a menu
 * or a list that has the focus takes its own keys (a dialog keeps the focus inside it).
 */
function keysBelongTo(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) {
    return true;
  }
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  // A box, a switch or a button-like input takes no text.
  const type = (target as HTMLInputElement).type;
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(
    type,
  );
}

/**
 * The act a key press asks for, or null. `afterG` is whether G was pressed alone within
 * SEQUENCE_MS before. Ctrl+K (Cmd+K on a Mac) works in a text box too; the other keys only outside
 * one and without Ctrl, Alt or Cmd, so typing and the browser's own keys are untouched. None works
 * while a dialog has the focus. With `letters` off, only Ctrl+K (the profile menu's Single-key
 * shortcuts switch, WCAG 2.1.4).
 */
export function frameAct(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>,
  afterG: boolean,
  letters = true,
): FrameAct | 'g' | null {
  const key = event.key;
  const control = event.ctrlKey || event.metaKey;
  if (control && !event.altKey && key.toLowerCase() === 'k') {
    // Not inside a dialog, which has the person's attention.
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('[role="dialog"], [role="alertdialog"]')) {
      return null;
    }
    return 'search';
  }
  if (control || event.altKey) return null;
  // The single-key shortcuts, unless the person turned them off (F-444-R1-02).
  if (!letters) return null;
  if (keysBelongTo(event.target)) return null;
  if (afterG) {
    if (key === 'h' || key === 'H') return 'home';
    if (key === 'm' || key === 'M') return 'map';
  }
  if (key === '/') return 'search';
  if (key === '?') return 'keys';
  if (key === 'g' || key === 'G') return 'g';
  return null;
}

/**
 * Listens for the frame's keys on the whole page while `enabled`. A key that a dialog, a menu or
 * the map has already handled (`defaultPrevented`) is left alone, and nothing is listened for
 * while one of the frame's own boxes is open (the caller turns `enabled` off).
 */
export function useFrameKeys(enabled: boolean, letters: boolean, onAct: (act: FrameAct) => void) {
  const act = useRef(onAct);
  useEffect(() => {
    act.current = onAct;
  });
  useEffect(() => {
    if (!enabled) return;
    let gAt = -Infinity;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      const afterG = event.timeStamp - gAt <= SEQUENCE_MS;
      const result = frameAct(event, afterG, letters);
      if (result === 'g') {
        gAt = event.timeStamp;
        return;
      }
      gAt = -Infinity;
      if (result === null) return;
      event.preventDefault();
      act.current(result);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [enabled, letters]);
}

/** The map page's own keys (F-440, part 2): fold the legend, hide or close the details. */
export type MapAct = 'legend' | 'details' | 'close';

/**
 * The map's act a key press asks for, or null: by the same rules as the frame's single keys
 * (never while typing, inside a dialog, a menu or a list, with Ctrl, Alt or Cmd, or with the
 * single-key shortcuts turned off; Esc works with them off).
 */
export function mapAct(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>,
  letters: boolean,
): MapAct | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (keysBelongTo(event.target)) return null;
  // Esc is no single-key shortcut: it works with them turned off.
  if (event.key === 'Escape') return 'close';
  if (!letters) return null;
  if (event.key === '[') return 'legend';
  if (event.key === ']') return 'details';
  return null;
}

/**
 * Listens for the map's keys on the whole page while the map page is shown. `onAct` says whether
 * it did something; a key that did nothing is left to the browser.
 */
export function useMapKeys(letters: boolean, onAct: (act: MapAct) => boolean) {
  const act = useRef(onAct);
  useEffect(() => {
    act.current = onAct;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      const result = mapAct(event, letters);
      if (result === null) return;
      if (act.current(result)) event.preventDefault();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [letters]);
}
