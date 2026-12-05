// The board's icons (docs/design/console/map-workspace-1796422605-a18d.dc.html), drawn in the
// current text colour. Decorative: each control names itself.

interface IconProps {
  d: string;
  size?: number;
  box?: number;
  fill?: boolean;
}

export function Icon({ d, size = 16, box = 16, fill = false }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${String(box)} ${String(box)}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={fill ? 'icon-filled' : undefined}
    >
      <path d={d} />
    </svg>
  );
}

export const PATHS = {
  home: 'M3 8.5 9 3.5l6 5V15H11v-4H7v4H3z',
  map: 'M2.5 4.5 7 3l4 1.5 4.5-1.5v10L11 14.5 7 13l-4.5 1.5zM7 3v10M11 4.5v10',
  wells: 'M9 2.5v13M6 15.5h6M9 6.5l-3 3M9 6.5l3 3',
  land: 'M3 3h12v12H3zM3 9h12M9 3v12',
  production: 'M3 15h12M5 12V8M9 12V4M13 12V9',
  prices: 'M3 12.5l4-4 3 3 5-6M11 5.5h4v4',
  lists: 'M6 5h9M6 9h9M6 13h9M3 5h.5M3 9h.5M3 13h.5',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.5 10.5 14 14',
  plus: 'M7 2v10M2 7h10',
  close: 'm2 2 6 6M8 2 2 8',
  workspaces: 'M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z',
  locate: 'M14 2 2 7.5l5.5 1L8.5 14z',
  zoomOut: 'M3 8h10',
  zoomIn: 'M3 8h10M8 3v10',
  select: 'M3.5 2.5l9 4.5-4 1.5-1.5 4z',
  area: 'M3 12.5 2.5 4 9 2.5l4.5 5-3 6z',
  measure: 'M2 11 11 2l3 3-9 9zM5 8l1.5 1.5M7.5 5.5 9 7M10 3l1.5 1.5',
  figures: 'M2.5 13.5h11M4.5 11V7M8 11V3.5M11.5 11V8.5',
  addLayer: 'm8 2 6 3.2-6 3.2-6-3.2zM2 8.5l6 3.2 2-1.1M12.5 10v4M10.5 12h4',
  mapType: 'M2 2h12v12H2zM2 10l4-3 3 2.5L14 6',
  table: 'M2 2.5h12v11H2zM2 6.5h12M6 6.5v7',
} as const;

/** The product's mark, as the board draws it. */
export function Mark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 20 20"
      aria-hidden="true"
      focusable="false"
      className="mark"
    >
      <rect width="20" height="20" rx="5" className="mark-ground" />
      <path
        d="M10 4.5c2.6 3.2 3.9 5.4 3.9 7.1a3.9 3.9 0 0 1-7.8 0c0-1.7 1.3-3.9 3.9-7.1z"
        className="mark-drop"
      />
    </svg>
  );
}
