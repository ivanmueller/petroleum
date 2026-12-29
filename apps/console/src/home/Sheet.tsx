import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * A panel over the blurred page (F-543): from the right as Stripe's drawer, or up from the foot as
 * Felt's table. The browser's own modal dialog: it keeps the keyboard inside, puts the page out of
 * reach and gives the focus back. Escape, a press outside, or another page opened shuts it, and it
 * leaves the way it came.
 */
export function Sheet({
  open,
  side,
  label,
  style,
  onClose,
  children,
}: {
  open: boolean;
  side: 'right' | 'foot';
  label: string;
  style?: CSSProperties | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  /** Still on show while it leaves. */
  const [kept, setKept] = useState(open);
  if (open && !kept) setKept(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (kept && dialog.current?.open === false) dialog.current.showModal();
  }, [kept]);

  useEffect(() => {
    const box = dialog.current;
    if (open || !kept || !box) return;
    let back = false;
    // None under the reduced-motion setting: it is gone at once.
    void Promise.allSettled(box.getAnimations().map((a) => a.finished)).then(() => {
      if (back) return;
      box.close();
      setKept(false);
    });
    return () => {
      back = true;
    };
  }, [open, kept]);

  useEffect(() => {
    if (!open) return;
    const leave = () => {
      close.current();
    };
    window.addEventListener('hashchange', leave);
    return () => {
      window.removeEventListener('hashchange', leave);
    };
  }, [open]);

  if (!kept) return null;
  return (
    <dialog
      ref={dialog}
      className={`home-sheet home-sheet-${side}`}
      aria-label={label}
      data-leaving={open ? undefined : ''}
      style={style}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // The browser may shut it by itself, on a second Escape.
      onClose={() => {
        setKept(false);
        onClose();
      }}
      onClick={(event) => {
        // The dialog itself is pressed only outside its content.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
