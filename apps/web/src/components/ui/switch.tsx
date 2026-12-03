import { cn } from '../../lib/utils';

/**
 * An on and off switch (F-425; Carbon's toggle: its parts, sizes and states). A real button
 * with `role="switch"`, so Space and Enter flip it and a screen reader hears its name and
 * "on" or "off". Off, the track is outlined in the secondary text colour so it stands out from
 * the card (3:1); on, it is filled in the primary colour. Give it `label`, or `labelledBy` when
 * a visible label beside it names it.
 */
export function Switch({
  checked,
  onCheckedChange,
  label,
  labelledBy,
  disabled = false,
  size = 'md',
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  labelledBy?: string;
  disabled?: boolean;
  /** `sm` for a dense list (a layer row), `md` elsewhere. */
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      disabled={disabled}
      data-slot="switch"
      onClick={() => {
        onCheckedChange(!checked);
      }}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        'border-muted-foreground bg-card aria-checked:border-highlight aria-checked:bg-highlight',
        size === 'sm' ? 'h-4 w-7' : 'h-5 w-9',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute left-0.5 rounded-full bg-muted-foreground transition-transform motion-reduce:transition-none',
          checked && 'bg-highlight-foreground',
          size === 'sm' ? 'size-2.5' : 'size-3.5',
          checked && (size === 'sm' ? 'translate-x-3' : 'translate-x-4'),
        )}
      />
    </button>
  );
}
