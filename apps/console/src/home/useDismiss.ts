import { useEffect, type RefObject } from 'react';

/**
 * Closes an open panel on Escape (the focus inside it goes back to its button) or on a press outside
 * it, as the account menu of the map's top bar does (F-490-R1-02).
 */
export function useDismiss(
  open: boolean,
  box: RefObject<HTMLElement | null>,
  button: RefObject<HTMLElement | null>,
  close: () => void,
): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Only this shuts, not a sheet it stands in.
      event.preventDefault();
      if (box.current?.contains(document.activeElement)) button.current?.focus();
      close();
    };
    const onPointer = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, box, button, close]);
}
