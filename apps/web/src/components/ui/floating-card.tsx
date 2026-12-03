import { X } from 'lucide-react';
import { useId, type ComponentProps, type ReactNode } from 'react';

import { cn } from '../../lib/utils';

/**
 * A card that floats over the map or the page and closes (F-425; Felt: cards over the map,
 * each one thing). The caller places it. With a `title`, it is a labelled region with a header;
 * with `onClose`, the header has a close button. One card is never put inside another.
 */
export function FloatingCard({
  title,
  description,
  actions,
  onClose,
  closeLabel,
  className,
  children,
  ...props
}: Omit<ComponentProps<'section'>, 'title'> & {
  /** The card's heading, an <h2>. */
  title?: ReactNode;
  /** One quiet line under the heading. */
  description?: ReactNode;
  /** Buttons on the right of the header, before the close button. */
  actions?: ReactNode;
  /** Shows a close button that calls this. */
  onClose?: () => void;
  /** The close button's name for screen readers; by default "Close" and the title. */
  closeLabel?: string;
}) {
  const titleId = useId();
  const header = title !== undefined || actions !== undefined || onClose !== undefined;
  return (
    <section
      data-slot="floating-card"
      aria-labelledby={title !== undefined ? titleId : undefined}
      className={cn(
        'flex flex-col rounded-floating bg-popover text-popover-foreground shadow-md',
        className,
      )}
      {...props}
    >
      {header && (
        <div className="flex items-start gap-2 px-4 pt-3 pb-2">
          <div className="min-w-0 grow">
            {title !== undefined && (
              <h2 id={titleId} className="text-sm font-semibold">
                {title}
              </h2>
            )}
            {description !== undefined && (
              <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
            )}
          </div>
          {actions}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel ?? (typeof title === 'string' ? `Close ${title}` : 'Close')}
              className="-mt-1 -mr-2 inline-flex size-8 shrink-0 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      <div className={cn('min-h-0 grow px-4 pb-4', !header && 'pt-4')}>{children}</div>
    </section>
  );
}
