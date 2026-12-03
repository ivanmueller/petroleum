import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';

import { cn } from '../lib/utils';
import { Switch } from './ui/switch';

/**
 * The pieces of the oil and gas map's Layers panel (F-267, restyled on the design system by
 * F-427): each layer a section with its title, its switch and what it is narrowed to, sections
 * opening one at a time, gathered into groups by subject. Shared by every layer, so they read
 * alike.
 */

/** A small label over a field or a group of chips, in sentence case (F-427: no capitals). */
export const SIDE_LABEL = 'text-xs font-medium text-muted-foreground';

/** A field of the panel: a text box, or the list for the play chosen. */
export const SIDE_INPUT =
  'h-8 w-full rounded-control border border-input bg-card px-2.5 text-dense shadow-xs';
export const SIDE_SELECT =
  'h-8 w-full rounded-control border border-input bg-card px-2.5 text-dense font-medium shadow-xs';

/** An on and off switch: the design system's own (F-425), small for a layer's row. */
export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return <Switch size="sm" label={label} checked={checked} onCheckedChange={onChange} />;
}

/**
 * A group of layers by subject (F-427; Felt: layers grouped and folded, so thirty layers do
 * not make a wall). Its heading folds it and says how many of its layers are on. Folded, what
 * it holds stays mounted and is only hidden, so a legend that is asking the server for its
 * picture is not cut off (F-427-D2-01).
 */
export function LayerGroup({
  title,
  open,
  onToggle,
  on,
  of,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  /** How many of its layers are on, and how many it has. */
  on: number;
  of: number;
  children: React.ReactNode;
}) {
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <section aria-label={title} className="border-t">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex h-10 w-full items-center gap-2 px-4 text-left text-dense font-semibold transition-colors duration-(--duration-instant) hover:bg-accent"
      >
        <Arrow aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="grow truncate">{title}</span>
        <span className="text-xs font-normal text-muted-foreground tabular-nums">
          {on} of {of} on
        </span>
      </button>
      <div hidden={!open}>{children}</div>
    </section>
  );
}

/**
 * One section of the card: its title opens and closes it, the chip names the play it is
 * narrowed to (its × lets the play go), the sample shows its colours and the switch takes it
 * off the map, leading the row. It opens whether on or off, so its filters can be set first (F-304). Open, its
 * title and left edge are in the accent.
 */
export function MapSection({
  title,
  open,
  onToggle,
  on,
  onSwitch,
  chip,
  onClearChip,
  sample,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  on: boolean;
  onSwitch: (on: boolean) => void;
  chip?: string | null;
  onClearChip?: () => void;
  sample?: React.ReactNode;
  children: React.ReactNode;
}) {
  // Open whether on or off, so its filters can be set before the layer is switched on (F-304).
  const shown = open;
  const Arrow = shown ? ChevronDown : ChevronRight;
  return (
    <section aria-label={title} className="px-4">
      <div className="flex items-center gap-2 py-2">
        {/* The switch leads the row, as in the frame drawing (F-427). */}
        <Toggle label={title} checked={on} onChange={onSwitch} />
        <button
          type="button"
          aria-expanded={shown}
          onClick={onToggle}
          className="flex min-w-0 grow items-center gap-2 text-left text-sm font-medium"
        >
          <Arrow aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{title}</span>
        </button>
        {chip && on && (
          <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-badge border bg-card pr-1 pl-2 text-xs font-medium">
            {chip}
            {onClearChip && (
              <button
                type="button"
                aria-label={`${title}: every play`}
                onClick={onClearChip}
                className="rounded-xs text-muted-foreground hover:text-foreground"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            )}
          </span>
        )}
        {sample}
      </div>
      {shown && (
        <div className="flex flex-col gap-3 pb-3 pl-9">
          {!on && (
            <p className="text-xs text-muted-foreground">
              Off: choose the filters, then switch it on. The counts start once it is on.
            </p>
          )}
          {children}
        </div>
      )}
    </section>
  );
}

/** A chip that is on or off: a status shown, a period chosen. */
export function FilterChip({
  pressed,
  onClick,
  dot,
  plain = false,
  disabled,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  /** A dot in a status's colour, before the words. */
  dot?: string;
  /** No edge until it is chosen: the periods of a row of choices. */
  plain?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-control px-2 text-xs font-medium transition-colors duration-(--duration-instant) hover:bg-accent disabled:opacity-40 aria-pressed:bg-highlight-subtle aria-pressed:text-foreground',
        !plain && 'border bg-card aria-pressed:border-highlight',
      )}
    >
      {dot && (
        <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: dot }} />
      )}
      {children}
    </button>
  );
}

/**
 * A part of a section folded away until asked for: its name, and a few words beside it. With
 * `mountWhenOpen`, what it holds exists only while it is open, so each opening reads afresh
 * (F-338-R1-02: production is asked again each time it is opened).
 */
export function Fold({
  label,
  note,
  mountWhenOpen = false,
  children,
}: {
  label: string;
  note?: React.ReactNode;
  mountWhenOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="group border-t pt-2.5"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 select-none [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
        />
        <span className={cn(SIDE_LABEL, 'text-foreground')}>{label}</span>
        {note && <span className="ml-auto truncate text-xs text-muted-foreground">{note}</span>}
      </summary>
      <div className="mt-2.5 flex flex-col gap-2">{!mountWhenOpen || open ? children : null}</div>
    </details>
  );
}

/** A row with a switch of its own inside a section: a kind of land. */
export function SwitchRow({
  title,
  note,
  checked,
  onChange,
}: {
  title: string;
  note: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-control border bg-card px-3 py-1.5 text-dense">
      <span className="grow font-medium">{title}</span>
      <span className={SIDE_LABEL}>{note}</span>
      <Toggle label={title} checked={checked} onChange={onChange} />
    </div>
  );
}

/** A heading of the legend card. */
export function LegendTitle({ children }: { children: React.ReactNode }) {
  return <p className={SIDE_LABEL}>{children}</p>;
}
