import { X } from 'lucide-react';

import { cn } from '../../lib/utils';

/**
 * One filter, read as a sentence and removed on its own (F-425; Linear: a filter is a row of
 * small tags, each field, how, value, with its own remove button). Nothing clips it, so the
 * buttons' focus outline shows whole. The value may be pressed to
 * change it when `onEdit` is given. A row of them sits in `FilterTags`.
 */
export function FilterTag({
  field,
  how = 'is',
  value,
  onEdit,
  onRemove,
  className,
}: {
  /** What is filtered, as the person knows it: "Status", "Operator". */
  field: string;
  /** "is", "is any of", "from", "after". */
  how?: string;
  /** The value or values in words: "Producing", "3 operators". */
  value: string;
  onEdit?: () => void;
  onRemove: () => void;
  className?: string;
}) {
  const sentence = `${field} ${how} ${value}`;
  return (
    <span
      data-slot="filter-tag"
      className={cn(
        'inline-flex h-7 max-w-full items-stretch rounded-control border bg-card text-xs shadow-xs',
        className,
      )}
    >
      <span className="flex items-center pl-2 font-medium text-foreground">{field}</span>
      <span className="flex items-center px-1 text-muted-foreground">{how}</span>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Change ${sentence}`}
          className="flex min-w-0 items-center pr-1.5 font-medium text-foreground hover:bg-accent"
        >
          <span className="truncate">{value}</span>
        </button>
      ) : (
        <span className="flex min-w-0 items-center pr-1.5 font-medium text-foreground">
          <span className="truncate">{value}</span>
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove filter: ${sentence}`}
        className="flex w-7 shrink-0 items-center justify-center rounded-r-control border-l text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}

/** A row of filter tags, with "Clear all" once there are two or more. */
export function FilterTags({
  label = 'Filters',
  onClearAll,
  className,
  children,
}: {
  /** Names the group for screen readers. */
  label?: string;
  /** Shown as "Clear all" when given. */
  onClearAll?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex flex-wrap items-center gap-1.5', className)}
    >
      {children}
      {onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          className="h-7 rounded-control px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          Clear all
        </button>
      )}
    </div>
  );
}
