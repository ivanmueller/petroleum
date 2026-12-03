import type { ReactNode } from 'react';

import { cn } from '../../lib/utils';
import { Badge, type BadgeVariant } from './badge';

/** The colour of a plain status's symbol, the tone's text role. */
const PLAIN_TONE: Record<BadgeVariant, string> = {
  neutral: 'text-muted-foreground',
  outline: 'text-foreground',
  info: 'text-info',
  success: 'text-success',
  caution: 'text-caution',
  warning: 'text-warning',
  danger: 'text-danger',
  bid: 'text-bid',
  offer: 'text-offer',
};

/**
 * A status: always a word and a symbol, colour only the second signal (F-425; Stripe: a status
 * is a word in a tag; Carbon: a status has a shape and a word as well as a colour). `tag` puts
 * it in a tinted tag, for a record's header or a table cell; `plain` is the symbol and the word
 * alone, for a dense list.
 */
export function StatusTag({
  tone = 'neutral',
  symbol,
  look = 'tag',
  className,
  children,
}: {
  /** The status role, as Badge's variants. */
  tone?: BadgeVariant;
  /** The symbol before the word; a dot in the tone's colour when none is given. */
  symbol?: ReactNode;
  look?: 'tag' | 'plain';
  className?: string;
  /** The status in words. */
  children: ReactNode;
}) {
  const mark = symbol ?? (
    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
  );
  if (look === 'plain')
    return (
      <span
        data-slot="status-tag"
        className={cn('inline-flex items-center gap-1.5 text-xs font-medium', className)}
      >
        <span className={cn('inline-flex', PLAIN_TONE[tone])}>{mark}</span>
        <span className="text-foreground">{children}</span>
      </span>
    );
  return (
    <Badge
      data-slot="status-tag"
      variant={tone}
      className={cn('gap-1.5 [&>svg]:size-2.5', className)}
    >
      {mark}
      {children}
    </Badge>
  );
}
