// The home page's icons, drawn in 16 by 16, from the approved board (F-539). Decorative: each control
// names itself.

import type { ChangeKind } from './model';

export const HOME_PATHS = {
  home: 'M2.5 7 8 2.5 13.5 7v6.5h-11zM6.5 13.5v-4h3v4',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM11 11l3 3',
  map: 'M2 4l4-1.5 4 1.5 4-1.5V12l-4 1.5L6 12l-4 1.5zM6 2.5V12M10 4v9.5',
  coming: 'M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3',
  company: 'M3 13.5v-11h6v11M9 6.5h4v7M1.5 13.5h13',
  land: 'M2.5 2.5h11v11h-11zM8 2.5v11M2.5 8h11',
  list: 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.1M2.5 8h.1M2.5 12h.1',
  alerts: 'M4 7a4 4 0 0 1 8 0c0 4 1.5 4.5 1.5 4.5h-11S4 11 4 7M6.5 13.5h3',
  view: 'M4 2.5h8v11l-4-3-4 3z',
  about: 'M8 4.5C6.5 3 4 3 2 3.5v9c2-.5 4.5-.5 6 1 1.5-1.5 4-1.5 6-1v-9C12 3 9.5 3 8 4.5ZM8 4.5v9',
  collapse: 'M2.5 3h11v10h-11zM6 3v10M10.5 6.5 9 8l1.5 1.5',
  plus: 'M8 3.5v9M3.5 8h9',
  close: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
  open: 'M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9',
  shut: 'M13 7H9V3M9 7l4.5-4.5M3 9h4v4M7 9l-4.5 4.5',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 7.5v3.5M8 5v.1',
} as const;

export const CHANGE_KINDS: Record<ChangeKind, { name: string; icon: string }> = {
  parcel: { name: 'New sale parcel', icon: HOME_PATHS.coming },
  licence: { name: 'New licence', icon: 'M4 2h5l3 3v9H4zM6 8h4M6 11h4' },
  expiring: { name: 'Expiring', icon: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 5v3l2 1.5' },
  rig: { name: 'Rig', icon: 'M4 14 8 2l4 12M5.3 10h5.4M6.4 6.5h3.2M2.5 14h11' },
  result: { name: 'Sale result', icon: HOME_PATHS.land },
};
