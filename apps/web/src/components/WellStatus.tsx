import { ST37_STATUS_CLASSES, ST37_STATUS_LABELS, type St37StatusClass } from '@grain/domain';

import { ST37_COLOURS } from '../lib/st37Map';
import { cn } from '../lib/utils';
import { StatusTag } from './ui/status-tag';

/**
 * A well's status as the map draws it (F-425). The colours are the map's own (`ST37_COLOURS`,
 * the one definition FacilityMap paints with) and the words are the loader's
 * (`ST37_STATUS_LABELS`), so the symbol, the tag and the legend can never disagree with the map.
 * `tone` is the map's: `light` on the light map, `dark` on the dark or satellite one, and the
 * page's theme on a panel.
 */
export function WellStatusSymbol({
  status,
  tone,
  className,
}: {
  status: St37StatusClass;
  tone: 'light' | 'dark';
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 10 10"
      className={cn('size-2.5 shrink-0', className)}
      data-status={status}
    >
      <circle
        cx="5"
        cy="5"
        r="4.25"
        fill={ST37_COLOURS[tone][status]}
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="1"
      />
    </svg>
  );
}

/** A well's status in words with its map symbol: on a well's panel, in a table cell. */
export function WellStatusTag({
  status,
  tone,
  look = 'tag',
}: {
  status: St37StatusClass;
  tone: 'light' | 'dark';
  look?: 'tag' | 'plain';
}) {
  return (
    <StatusTag look={look} symbol={<WellStatusSymbol status={status} tone={tone} />}>
      {ST37_STATUS_LABELS[status]}
    </StatusTag>
  );
}

/**
 * The legend of wells by status, in the loader's order: each status's symbol, its words and,
 * when given, how many are in view. A status with no count given shows none (never a zero).
 */
export function WellStatusLegend({
  tone,
  statuses = ST37_STATUS_CLASSES,
  counts,
  className,
}: {
  tone: 'light' | 'dark';
  /** The statuses to list; all seven by default. */
  statuses?: readonly St37StatusClass[];
  counts?: Partial<Record<St37StatusClass, number>>;
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-col gap-1.5 text-sm', className)}>
      {statuses.map((status) => {
        const count = counts?.[status];
        return (
          <li key={status} className="flex items-center gap-2">
            <WellStatusSymbol status={status} tone={tone} />
            <span className="grow">{ST37_STATUS_LABELS[status]}</span>
            {count !== undefined && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {count.toLocaleString('en-CA')}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
