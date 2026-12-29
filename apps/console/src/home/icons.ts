// The home page's icons, drawn in 16 by 16, from the approved boards (F-539, F-541). Decorative: each
// control names itself.

import type { ChangeKind } from './nearby';

export const HOME_PATHS = {
  home: 'M2.5 7 8 2.5 13.5 7v6.5h-11zM6.5 13.5v-4h3v4',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM11 11l3 3',
  map: 'M2 4l4-1.5 4 1.5 4-1.5V12l-4 1.5L6 12l-4 1.5zM6 2.5V12M10 4v9.5',
  coming: 'M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3',
  company: 'M3 13.5v-11h6v11M9 6.5h4v7M1.5 13.5h13M5 5.5h2M5 8.5h2',
  land: 'M2.5 2.5h11v11h-11zM8 2.5v11M2.5 8h11',
  list: 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.1M2.5 8h.1M2.5 12h.1',
  alerts: 'M4 7a4 4 0 0 1 8 0c0 4 1.5 4.5 1.5 4.5h-11S4 11 4 7M6.5 13.5h3',
  settings:
    'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM8 1.8l1 1.9 2.1-.4.5 2.1 2 .9-.9 1.7.9 1.7-2 .9-.5 2.1-2.1-.4-1 1.9-1-1.9-2.1.4-.5-2.1-2-.9.9-1.7-.9-1.7 2-.9.5-2.1 2.1.4z',
  about:
    'M8 4c-1.5-1-3.5-1.2-5.5-1v9.5c2-.2 4 0 5.5 1 1.5-1 3.5-1.2 5.5-1V3c-2-.2-4 0-5.5 1Zm0 0v9.5',
  collapse: 'M2.5 3h11v10h-11zM6.5 3v10M11 6.5 9.5 8 11 9.5',
  expand: 'M2.5 3h11v10h-11zM6.5 3v10M9.5 6.5 11 8 9.5 9.5',
  folder: 'M2 12.5v-9h4l1.5 1.7H14v7.3z',
  pin: 'M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14ZM8 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  save: 'M4 2.5h8v11L8 10.5l-4 3z',
  find: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 .8v3M8 12.2v3M.8 8h3M12.2 8h3',
  menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
  plus: 'M8 3.5v9M3.5 8h9',
  close: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
  filter: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 5.5v5M5.5 8h5',
  unfilter: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM6 6l4 4M10 6l-4 4',
  export:
    'M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3',
  enlarge: 'M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9',
  shrink: 'M13.5 6.5h-4v-4M9.5 6.5l4-4M2.5 9.5h4v4M6.5 9.5l-4 4',
  held: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM5.5 8.2l1.8 1.8 3.4-3.6',
  next: 'M5 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  down: 'M3 6l5 5 5-5',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 7.5V11M8 5h.01',
  // Filled, a whole 4 px apart, so the three look alike at any zoom of the window.
  more: 'M2.75 8a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0M6.75 8a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0M10.75 8a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0',
} as const;

/** The kinds of change, in the order of their tabs: each its own shape, never its colour alone. */
export const CHANGE_KINDS = [
  // A derrick.
  { kind: 'rig', name: 'Rigs', one: 'Rig working', icon: 'M4 14 7 2h2l3 12M2.5 14h11M5.2 9.5h5.6' },
  // A sheet of paper with a folded corner.
  {
    kind: 'licence',
    name: 'Licences',
    one: 'New licence',
    icon: 'M3.5 2h6l3 3v9h-9zM9.5 2v3h3M6 8.5h4M6 11h4',
  },
  { kind: 'result', name: 'Sold', one: 'Parcel sold', icon: 'M3 8.5 6.5 12 13 4.5' },
] as const satisfies readonly { kind: ChangeKind; name: string; one: string; icon: string }[];

/** A saved view's mark in the menu (F-546), on the tints of the kinds of change: its shape tells it too. */
export const VIEW_KINDS = {
  coming: {
    name: 'a coming sale',
    mark: 'rig',
    icon: 'M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8 5v3l2 1.5',
  },
  held: { name: 'the last sale held', mark: 'result', icon: 'M3 8.5 6.5 12 13 4.5' },
  all: { name: 'every coming sale', mark: 'licence', icon: 'M3 4.5h10M3 8h10M3 11.5h10' },
} as const;
