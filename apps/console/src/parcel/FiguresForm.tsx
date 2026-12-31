// Follows: docs/design/references/stripe/full-page-form-with-choices.jpg
// Follows: docs/design/references/macro/document-and-task-side-by-side.jpg
//
// The value's figures, to be changed (F-557-7; the owner, 2026-12-31): it slides in from the right as a
// source does, with the page beside it. Every field starts at its standard figure; nothing on the page
// follows until it is saved. The name over the field and the unit in it are Stripe's.

import { useMemo, useRef } from 'react';

import type { SaleParcel } from '../api/landSales';
import {
  FIGURES,
  mostText,
  ownOf,
  without,
  workOut,
  type FigureKey,
  type Typed,
  type Worked,
} from './figures';
import type { FirstYear } from './firstYear';
import { SidePanel } from './SourceView';

const GROUPS: readonly (readonly [string, readonly FigureKey[]])[] = [
  ['The oil', ['price', 'oil', 'fallSecond', 'fallAfter']],
  ['The costs', ['well', 'running', 'royalty', 'road']],
  ['The land', ['landPerWell']],
];

/** Where a standard figure comes from; the page opens it. */
const FROM: Readonly<Record<FigureKey, string>> = {
  price: 'Price bulletin',
  oil: 'Nearby wells',
  fallSecond: 'Nearby wells',
  fallAfter: 'Nearby wells',
  well: 'Company slides',
  running: 'Company slides',
  landPerWell: 'Company slides',
  royalty: 'Follows the other figures',
  road: 'Road, pad and pipe',
};

export function FiguresForm({
  parcel,
  first,
  starts,
  worked,
  draft,
  onDraft,
  onSave,
  onClose,
}: {
  parcel: SaleParcel;
  first: FirstYear | null;
  /** The standard figures; one with none is not there. */
  starts: Typed;
  /** What the page shows now. */
  worked: Worked;
  draft: Typed;
  onDraft: (draft: Typed) => void;
  onSave: () => void;
  /** Leaves it as it was. */
  onClose: () => void;
}) {
  const own = useMemo(() => ownOf(draft, starts), [draft, starts]);
  const next = useMemo(() => workOut(parcel, first, starts, own), [parcel, first, starts, own]);
  /** The royalty follows the others: what it would stand at, were it not typed. */
  const follows = useMemo(() => {
    return workOut(parcel, first, starts, without(own, 'royalty')).shown.royalty;
  }, [parcel, first, starts, own]);
  const form = useRef<HTMLFormElement>(null);
  const say = ({ middle }: Worked) => (middle ? mostText(middle) : '–');
  const [now, then] = [say(worked), say(next)];
  const field = (key: FigureKey) => {
    const figure = FIGURES.find((f) => f.key === key);
    if (!figure) return null;
    const { name, unit } = figure;
    const standard = key === 'royalty' ? follows : (starts[key] ?? '');
    const wrong = next.wrong.has(key);
    const id = `figure-${key}`;
    return (
      <div key={key}>
        <label htmlFor={id}>
          {name}
          {key === 'road' && <span>Optional</span>}
        </label>
        <span className={`value-field${own[key] === undefined ? '' : ' value-own'}`}>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            maxLength={12}
            placeholder={standard === '' ? '–' : standard}
            value={draft[key] ?? standard}
            aria-invalid={wrong}
            aria-describedby={`${id}-unit ${id}-note`}
            onChange={(e) => {
              onDraft({ ...draft, [key]: e.target.value });
            }}
          />
          <span id={`${id}-unit`}>{unit}</span>
        </span>
        <small id={`${id}-note`}>
          {wrong ? (
            <span className="value-wrong">Not a number it can be</span>
          ) : own[key] !== undefined && standard !== '' ? (
            <button
              type="button"
              className="link"
              aria-label={`Put ${name.toLowerCase()} back to ${standard}`}
              onClick={() => {
                onDraft(without(draft, key));
              }}
            >
              Put back {standard}
            </button>
          ) : standard === '' && key !== 'road' && key !== 'royalty' ? (
            'No standard figure here'
          ) : (
            FROM[key]
          )}
        </small>
      </div>
    );
  };
  return (
    <SidePanel
      name="Change your figures"
      title="Your figures"
      closing="Close without saving"
      onClose={onClose}
    >
      <form
        ref={form}
        className="value-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (next.wrong.size > 0)
            form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
          else onSave();
        }}
      >
        {GROUPS.map(([name, keys]) => (
          <fieldset key={name}>
            <legend>{name}</legend>
            <div>{keys.map(field)}</div>
          </fieldset>
        ))}
        <div className="value-foot">
          <p role="status">
            <span>Most you could pay</span>
            {now === then || !next.middle ? (
              <b>{then}</b>
            ) : (
              <>
                <s>{now}</s> <b>{then}</b>
              </>
            )}
          </p>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-main">
            Save
          </button>
        </div>
      </form>
    </SidePanel>
  );
}
