// A drawn section's look in the Wells editor (F-502-2b; the layer editor's board): Colour by, with
// its key or its swatches, the size or line width with Auto, and the opacity. Every change goes
// through clampLook, so nothing outside the ranges reaches the map.

import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS } from '@grain/domain';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { LAYER_SWATCHES } from '../styles/tokens';
import type { WellRow } from './answer';
import { statusCounts } from './counts';
import { count } from './format';
import { StatusMark } from './legendParts';
import {
  LABELS,
  OPACITY_MIN,
  OPACITY_STEP,
  SWATCH_KEYS,
  clampLook,
  sizeRange,
  type ColourBy,
  type Look,
  type SizeRange,
} from './look';

/** The fields a section may be drawn by, in the board's groups; a section offers only its own. */
const COLOUR_GROUPS: { name: string; items: { key: ColourBy; name: string }[] }[] = [
  { name: 'Simple', items: [{ key: 'one', name: 'One colour' }] },
  {
    name: 'Well',
    items: [
      { key: 'symbol', name: 'Symbol' },
      { key: 'status', name: 'Status' },
    ],
  },
];

export const colourName = (c: ColourBy): string =>
  c === 'one' ? 'One colour' : c === 'symbol' ? 'Symbol' : 'Status';

export function LookSettings({
  title,
  look,
  fallback,
  range,
  colours,
  switches = null,
  sizeName,
  onLook,
  wells = null,
  status = null,
  keyOnly = false,
}: {
  /** The section's name: "Surface holes" or "Laterals". */
  title: string;
  look: Look;
  /** The section's default look, for a value the controls cannot give. */
  fallback: Look;
  range: SizeRange;
  /** What the section may be drawn by: the surface holes Symbol too (F-510-3b). */
  colours: readonly ColourBy[];
  /** Under Symbol, the symbols' switches (F-512); nothing under it otherwise. */
  switches?: ReactNode;
  /** "Size" for the surface holes, "Line width" for the laterals. */
  sizeName: string;
  onLook: (next: Look) => void;
  /** The wells past the filters, for the Status key's counts; null while there are none. */
  wells?: readonly WellRow[] | null;
  /** The editor's line when there are no counts or not all of them. */
  status?: string | null;
  /**
   * The statuses' colours and names alone, no figures: a well counted may have no line to draw, so
   * the Laterals key counts nothing (F-502-2a-R2-01).
   */
  keyOnly?: boolean;
}) {
  const set = (p: Partial<Look>) => {
    const next = { ...look, ...p };
    // A symbol takes its own size range (F-510-3b-D1-02); the size is clamped to the one it ends in.
    onLook(clampLook(next, sizeRange(next, range), fallback, colours));
  };
  const lower = title.toLowerCase();
  const symbols = colours.includes('symbol');
  const sizes = sizeRange(look, range);
  const idBase = useId();
  const counts = wells ? new Map(statusCounts(wells).map((c) => [c.status, c.count])) : null;
  return (
    <>
      <div className="sec-setting">
        {/* The surface holes are drawn by a symbol or a colour; a lateral only coloured. */}
        <span className="small quiet">{symbols ? 'Draw each well by' : 'Colour by'}</span>
        <Picker
          label={symbols ? `Draw ${lower} by` : `Colour ${lower} by`}
          groups={COLOUR_GROUPS.map((g) => ({
            name: g.name,
            items: g.items.filter((it) => colours.includes(it.key)),
          }))}
          value={look.colour}
          onPick={(colour) => {
            set({ colour });
          }}
        />
        {look.colour === 'symbol' ? (
          switches
        ) : look.colour === 'one' ? (
          <>
            <div className="swatches" role="group" aria-label={`${title} colour`}>
              {SWATCH_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  className="swatch"
                  aria-label={LAYER_SWATCHES[k].name}
                  title={LAYER_SWATCHES[k].name}
                  aria-pressed={look.one === k}
                  style={{ background: LAYER_SWATCHES[k].colour }}
                  onClick={() => {
                    set({ one: k });
                  }}
                />
              ))}
            </div>
            <span className="small quiet">
              Every {keyOnly ? 'lateral' : 'surface hole'} in one colour: the status is not shown by
              colour.
            </span>
          </>
        ) : (
          (keyOnly || wells !== null || status !== null) && (
            <>
              <ul
                className="legend-rows"
                // The Laterals key names the colours alone (F-502-2a-R3-01).
                aria-label={
                  keyOnly ? `${title} status colours` : `${title}: wells by status, in view`
                }
              >
                {ST37_STATUS_CLASSES.map((s) => (
                  <li key={s}>
                    <StatusMark status={s} />
                    <span>{ST37_STATUS_LABELS[s]}</span>
                    {!keyOnly && (
                      <span className="num quiet">{counts ? count(counts.get(s) ?? 0) : ''}</span>
                    )}
                  </li>
                ))}
              </ul>
              {status && <span className="small quiet">{status}</span>}
              <span className="small quiet">
                The status colours keep their meaning on every layer.
              </span>
            </>
          )
        )}
      </div>
      <div className="sec-setting">
        <div className="range-head">
          <span className="small quiet">{sizeName}</span>
          <span className="range-value">
            <span className="small num">{look.auto ? 'Auto' : `${String(look.size)} px`}</span>
            <label className="auto-check small">
              <input
                type="checkbox"
                checked={look.auto}
                aria-label={`${sizeName}: Auto`}
                onChange={() => {
                  set({ auto: !look.auto });
                }}
              />
              Auto
            </label>
          </span>
        </div>
        <input
          type="range"
          aria-label={sizeName}
          aria-valuetext={look.auto ? 'Auto' : `${String(look.size)} px`}
          min={sizes.min}
          max={sizes.max}
          step={1}
          value={Math.min(sizes.max, Math.max(sizes.min, look.size))}
          disabled={look.auto}
          onChange={(e) => {
            set({ size: Number(e.target.value) });
          }}
        />
      </div>
      <div className="sec-setting">
        <div className="range-head">
          <span className="small quiet">Opacity</span>
          <span className="small num">{look.opacity} %</span>
        </div>
        <input
          type="range"
          aria-label="Opacity"
          aria-valuetext={`${String(look.opacity)} %`}
          min={OPACITY_MIN}
          max={100}
          step={OPACITY_STEP}
          value={look.opacity}
          onChange={(e) => {
            set({ opacity: Number(e.target.value) });
          }}
        />
      </div>
      <div className="sec-setting">
        <span className="small quiet">Label</span>
        {/* Native radios, one name a section: arrows and Tab work as in any radio group. */}
        <div className="label-pills" role="radiogroup" aria-label={`${title} label`}>
          {LABELS.map((l) => (
            <label key={l.key} className="label-pill">
              <input
                type="radio"
                name={`${idBase}-label`}
                value={l.key}
                checked={look.label === l.key}
                onChange={() => {
                  set({ label: l.key });
                }}
              />
              <span>{l.name}</span>
            </label>
          ))}
        </div>
        {look.label !== 'none' && (
          <span className="small quiet">
            Labels show when zoomed in
            {look.label === 'name' || look.label === 'operator'
              ? `; a well with no ${look.label === 'name' ? 'well name' : 'operator'} has none.`
              : '.'}
          </span>
        )}
      </div>
    </>
  );
}

/** A picker's choices, in named groups. */
export type PickerGroups<K extends string> = readonly {
  name: string;
  items: readonly { key: K; name: string }[];
}[];

/**
 * "Colour by" and its kin (F-512: "Draw bottom holes as"): a button that opens a searchable list in
 * groups. Escape closes the list only and gives the focus back to the button; so does a pick. A
 * press outside closes it.
 */
export function Picker<K extends string>({
  label,
  groups: all,
  value,
  onPick,
}: {
  label: string;
  groups: PickerGroups<K>;
  value: K;
  onPick: (k: K) => void;
}) {
  const nameOf = (k: K) => all.flatMap((g) => g.items).find((it) => it.key === k)?.name ?? '';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const outside = (e: PointerEvent) => {
      if (box.current && e.target instanceof Node && !box.current.contains(e.target))
        setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    setQuery('');
    button.current?.focus();
  };
  const q = query.trim().toLowerCase();
  const groups = all
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => !q || it.name.toLowerCase().includes(q)),
    }))
    .filter((g) => g.items.length > 0);
  const options = () =>
    Array.from(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = options();
    if (all.length === 0) return;
    const at = all.findIndex((o) => o === document.activeElement);
    const next =
      e.key === 'ArrowDown'
        ? all[at < 0 ? 0 : Math.min(all.length - 1, at + 1)]
        : at <= 0
          ? null
          : all[at - 1];
    if (next) next.focus();
    else search.current?.focus();
  };
  return (
    <div className="colour-by" ref={box} onKeyDown={open ? onKeyDown : undefined}>
      <button
        ref={button}
        type="button"
        className="colour-by-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${nameOf(value)}`}
        onClick={() => {
          if (open) close();
          else setOpen(true);
        }}
      >
        <span>{nameOf(value)}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M1.5 3 5 7l3.5-4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      {open && (
        <div className="colour-by-list">
          <label className="add-layer-search">
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="7" cy="7" r="4.5" />
              <path d="m10.5 10.5 3.5 3.5" />
            </svg>
            <input
              ref={search}
              type="search"
              aria-label="Search the fields"
              placeholder="Search the fields"
              maxLength={100}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
          </label>
          <div role="listbox" aria-label={label} ref={list}>
            {groups.map((g) => (
              <div role="group" aria-label={g.name} key={g.name}>
                <span className="filter-group" aria-hidden="true">
                  {g.name}
                </span>
                {g.items.map((it) => (
                  <div
                    key={it.key}
                    role="option"
                    tabIndex={-1}
                    aria-selected={it.key === value}
                    className="colour-by-option"
                    onClick={() => {
                      onPick(it.key);
                      close();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onPick(it.key);
                        close();
                      }
                    }}
                  >
                    <span>{it.name}</span>
                    {it.key === value && (
                      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                        <path
                          d="m2 6.5 2.5 2.5L10 3.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                        />
                      </svg>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {groups.length === 0 && (
            <p className="small quiet colour-by-none">No field matches. Try another word.</p>
          )}
        </div>
      )}
    </div>
  );
}
