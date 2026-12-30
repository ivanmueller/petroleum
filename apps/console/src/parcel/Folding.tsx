// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg

import { useState, type ReactNode } from 'react';

import { Fold } from '../home/SavedViews';

/** A part of the left column that folds, after Stripe's Details. */
export function Folding({
  title,
  note,
  noteFolded,
  action,
  folded = false,
  children,
}: {
  title: string;
  /** Beside its name, folded or not. */
  note?: string;
  /** Beside its name while it is folded: what is in it. */
  noteFolded?: string;
  /** At the end of its line while it is open. */
  action?: ReactNode;
  /** How it starts. */
  folded?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!folded);
  return (
    <section aria-label={title}>
      <div className="parcel-fold">
        <h2>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
            }}
          >
            <Fold open={open} />
            {title} {note !== undefined && <span className="parcel-note">{note}</span>}
            {noteFolded !== undefined && !open && <span className="parcel-note">{noteFolded}</span>}
          </button>
        </h2>
        {open && action}
      </div>
      {open && children}
    </section>
  );
}
