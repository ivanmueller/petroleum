// The open workspaces of the top bar (F3; F-456-14): their tabs, which one is in force, and whether
// each is saved. This page's memory only (the contract, G5): nothing here is stored in the browser,
// put in the address or sent anywhere; a reload or a sign-out loses them all, until workspaces are
// kept for the person's account (B-4).

import type { FormsLimit } from '../formations/limit';
import { NO_LIMIT } from '../formations/limit';
import {
  NEW_COLUMN,
  addToColumn,
  inColumn,
  removeGroup,
  removeLayer,
  type Column,
  type LayerKey,
} from '../layers/column';
import type { PickedOther } from '../map/ComingSoonPanel';
import type { WellFilter } from '../wells/filters';
import {
  DEFAULT_BOTTOMS_LOOK,
  DEFAULT_HOLES_LOOK,
  DEFAULT_LATERALS_LOOK,
  sameLook,
  type BottomsLook,
  type Look,
} from '../wells/look';
import type { PipelineKind } from '../pipelines/kinds';
import {
  sameFilters,
  START_FILTERS,
  type PipelineColourBy,
  type PipelineFilters,
} from '../pipelines/filters';
import type { WellSymbol } from '../wells/symbol';
import type { PickedWell } from '../wells/WellPanel';

/** A workspace's layers: what Save keeps, and what a change of marks as not saved. */
export interface WorkspaceLayers {
  wellsOn: boolean;
  filters: WellFilter[];
  /** The wells' surface holes, drawn (F-502-2a). */
  wellsHoles: boolean;
  /** The wells' laterals, each leg's line, drawn (F-502-2a). */
  wellsLaterals: boolean;
  /** With the laterals, the planned legs. */
  wellsPlanned: boolean;
  /** The shading when zoomed out (F-475-4), whatever else is drawn. */
  wellsShade: boolean;
  /** The surface holes' and the laterals' colour, size and opacity (F-502-2b). */
  wellsHolesLook: Look;
  wellsLateralsLook: Look;
  /** The symbols switched off in the legend (F-510-3b), in the legend's order. */
  wellsHiddenSymbols: readonly WellSymbol[];
  /** The bottom holes, with the laterals, and how they are drawn (F-512). */
  wellsBottoms: boolean;
  wellsBottomsLook: BottomsLook;
  pipesOn: boolean;
  /** What the pipelines carry, switched off in the column (F-515), in the column's order. */
  pipesHiddenKinds: readonly PipelineKind[];
  /** The pipelines' filters and colouring, from the layer's editor (F-515-2). */
  pipesFilters: PipelineFilters;
  pipesColourBy: PipelineColourBy;
  salesOn: boolean;
  /** The Formations layer (F-475-5a): its switch, the formations on (keys, in the catalogue's order) and its zones. */
  formsOn: boolean;
  formsShown: readonly string[];
  formsZones: boolean;
  /** The pools and zones ticked under each formation (F-475-5b): they limit the wells while it is on. */
  formsLimit: FormsLimit;
  /** The layers column's order and its groups (F-491-2, F-495): saved with the workspace. */
  column: Column;
}

/** What is picked in a workspace (the board's `sel`): kept with it, never a change to save. */
export interface WorkspacePick {
  picked: PickedWell | null;
  other: PickedOther | null;
}

export interface OpenWorkspace extends WorkspaceLayers, WorkspacePick {
  id: string;
  name: string;
  saved: boolean;
}

export interface Workspaces {
  list: OpenWorkspace[];
  active: string;
  /** The next id's number: ids are never reused within the page. */
  next: number;
  /** Whether Save was pressed before in this page (the note is shown on the first only). */
  savedOnce: boolean;
}

export const UNTITLED = 'Untitled workspace';

const NO_PICK: WorkspacePick = { picked: null, other: null };

function open(next: number, layers: WorkspaceLayers): OpenWorkspace {
  return { id: `w${String(next)}`, name: UNTITLED, saved: false, ...layers, ...NO_PICK };
}

/**
 * A new workspace, the page's first included (F-468; the owner, 2026-12-05): every layer off and none in the column (F-481-1), no
 * filters, nothing picked. The Township grid is not a layer but a map setting (Workspace.tsx).
 */
const NEW_LAYERS: WorkspaceLayers = {
  wellsOn: false,
  filters: [],
  wellsHoles: true,
  wellsLaterals: false,
  wellsPlanned: true,
  wellsShade: true,
  wellsHolesLook: DEFAULT_HOLES_LOOK,
  wellsLateralsLook: DEFAULT_LATERALS_LOOK,
  wellsHiddenSymbols: [],
  wellsBottoms: false,
  wellsBottomsLook: DEFAULT_BOTTOMS_LOOK,
  pipesOn: false,
  pipesHiddenKinds: [],
  pipesFilters: START_FILTERS,
  pipesColourBy: 'carries',
  salesOn: false,
  formsOn: false,
  formsShown: ['duvernay'],
  formsZones: true,
  formsLimit: NO_LIMIT,
  column: NEW_COLUMN,
};

/**
 * The layers a new workspace starts with: none (F-481-1). Only the tests give the column rows, to
 * try the rows of a layer with no step of adding it; each layer is off either way.
 */
function newLayers(column: Column): WorkspaceLayers {
  return column === NEW_COLUMN ? NEW_LAYERS : { ...NEW_LAYERS, column };
}

/** The page's start: one untitled, empty workspace. */
export function initialWorkspaces(column: Column = NEW_COLUMN): Workspaces {
  const first = open(1, newLayers(column));
  return { list: [first], active: first.id, next: 2, savedOnce: false };
}

/** The workspace in force (the first, should the active id ever be missing). */
export function activeOf(s: Workspaces): OpenWorkspace {
  const found = s.list.find((w) => w.id === s.active) ?? s.list[0];
  if (!found) throw new Error('no workspace is open');
  return found;
}

export function addWorkspace(s: Workspaces, column: Column = NEW_COLUMN): Workspaces {
  const w = open(s.next, newLayers(column));
  return { ...s, list: [...s.list, w], active: w.id, next: s.next + 1 };
}

export function selectWorkspace(s: Workspaces, id: string): Workspaces {
  return s.list.some((w) => w.id === id) && s.active !== id ? { ...s, active: id } : s;
}

/**
 * Closes a workspace, as the board: the one before it takes over when it was in force; the last one
 * closed is replaced by a new one. A workspace not open changes nothing.
 */
export function closeWorkspace(s: Workspaces, id: string, column: Column = NEW_COLUMN): Workspaces {
  const at = s.list.findIndex((w) => w.id === id);
  if (at < 0) return s;
  const rest = s.list.filter((w) => w.id !== id);
  if (rest.length === 0) {
    const w = open(s.next, newLayers(column));
    return { ...s, list: [w], active: w.id, next: s.next + 1 };
  }
  if (s.active !== id) return { ...s, list: rest };
  const before = rest[Math.max(0, at - 1)] ?? rest[0];
  return { ...s, list: rest, active: before?.id ?? s.active };
}

function sameLayers(a: WorkspaceLayers, b: WorkspaceLayers): boolean {
  return (
    a.wellsOn === b.wellsOn &&
    a.filters === b.filters &&
    a.wellsHoles === b.wellsHoles &&
    a.wellsLaterals === b.wellsLaterals &&
    a.wellsPlanned === b.wellsPlanned &&
    a.wellsShade === b.wellsShade &&
    sameLook(a.wellsHolesLook, b.wellsHolesLook) &&
    sameLook(a.wellsLateralsLook, b.wellsLateralsLook) &&
    a.wellsHiddenSymbols.length === b.wellsHiddenSymbols.length &&
    a.wellsHiddenSymbols.every((s, i) => b.wellsHiddenSymbols[i] === s) &&
    a.wellsBottoms === b.wellsBottoms &&
    a.wellsBottomsLook === b.wellsBottomsLook &&
    a.pipesOn === b.pipesOn &&
    a.pipesHiddenKinds.length === b.pipesHiddenKinds.length &&
    a.pipesHiddenKinds.every((k, i) => b.pipesHiddenKinds[i] === k) &&
    sameFilters(a.pipesFilters, b.pipesFilters) &&
    a.pipesColourBy === b.pipesColourBy &&
    a.salesOn === b.salesOn &&
    a.formsOn === b.formsOn &&
    a.formsShown === b.formsShown &&
    a.formsZones === b.formsZones &&
    a.formsLimit === b.formsLimit &&
    a.column === b.column
  );
}

/** A change to the layers of the workspace in force: it is then not saved, unless nothing changed. */
export function editLayers(
  s: Workspaces,
  change: (w: OpenWorkspace) => Partial<WorkspaceLayers>,
): Workspaces {
  const w = activeOf(s);
  const next = { ...w, ...change(w) };
  if (sameLayers(w, next)) return s;
  return {
    ...s,
    list: s.list.map((x) => (x.id === w.id ? { ...next, saved: false } : x)),
  };
}

/** Each layer's settings as it starts, taken from a new workspace's so the two cannot differ. */
function startingSettings(key: LayerKey): Partial<WorkspaceLayers> {
  const n = NEW_LAYERS;
  switch (key) {
    case 'wells':
      return {
        wellsOn: true,
        filters: n.filters,
        wellsHoles: n.wellsHoles,
        wellsLaterals: n.wellsLaterals,
        wellsPlanned: n.wellsPlanned,
        wellsShade: n.wellsShade,
        wellsHolesLook: n.wellsHolesLook,
        wellsLateralsLook: n.wellsLateralsLook,
        wellsHiddenSymbols: n.wellsHiddenSymbols,
        wellsBottoms: n.wellsBottoms,
        wellsBottomsLook: n.wellsBottomsLook,
      };
    case 'forms':
      return {
        formsOn: true,
        formsShown: n.formsShown,
        formsZones: n.formsZones,
        formsLimit: n.formsLimit,
      };
    case 'pipes':
      return {
        pipesOn: true,
        pipesHiddenKinds: n.pipesHiddenKinds,
        pipesFilters: n.pipesFilters,
        pipesColourBy: n.pipesColourBy,
      };
    case 'sales':
      return { salesOn: true };
  }
}

/**
 * "Add a layer" (F-481-1): the layer put at the top of the column of the workspace in force, on,
 * with its starting settings, in one change, so it is never in the column without its settings nor
 * drawn without its row. A layer in the column already changes nothing: a second copy is not built
 * (F-497).
 */
export function addLayer(s: Workspaces, key: LayerKey): Workspaces {
  if (inColumn(activeOf(s).column, key)) return s;
  return editLayers(s, (w) => ({ ...startingSettings(key), column: addToColumn(w.column, key) }));
}

/** A removed layer's settings: its starting settings with its own eye off, nothing of the old kept. */
function removedSettings(key: LayerKey): Partial<WorkspaceLayers> {
  const n = NEW_LAYERS;
  const start = startingSettings(key);
  switch (key) {
    case 'wells':
      return { ...start, wellsOn: n.wellsOn };
    case 'forms':
      return { ...start, formsOn: n.formsOn };
    case 'pipes':
      return { ...start, pipesOn: n.pipesOn };
    case 'sales':
      return { salesOn: n.salesOn };
  }
}

/** Whether what is picked came from one of these layers: a well, a segment or a parcel. */
const PICK_PREFIX: Partial<Record<LayerKey, string>> = { pipes: 'segment:', sales: 'parcel:' };

/**
 * Layers removed (F-496): out of the column of the workspace in force (and the group, where `group`
 * names one, with them), each layer's settings put back to its start with its eye off, in one
 * change, so it is never drawn with its old settings nor kept to come back with them (the owner,
 * 2026-12-08: "Fresh start"). What was picked from a removed layer is dropped with it.
 */
export function removeLayers(s: Workspaces, keys: readonly LayerKey[], group?: string): Workspaces {
  const w = activeOf(s);
  let column = w.column;
  let gone = keys.filter((k) => inColumn(column, k));
  if (group !== undefined) {
    const r = removeGroup(column, group);
    if (!r) return s;
    column = r.column;
    gone = [...r.layers];
  } else {
    for (const k of gone) column = removeLayer(column, k);
  }
  if (column === w.column) return s;
  const settings = Object.assign({}, ...gone.map(removedSettings)) as Partial<WorkspaceLayers>;
  const next = editLayers(s, () => ({ ...settings, column }));
  const dropWell = gone.includes('wells') && w.picked !== null;
  const other = w.other;
  const dropOther =
    other !== null &&
    gone.some((k) => {
      const prefix = PICK_PREFIX[k];
      return prefix !== undefined && other.key.startsWith(prefix);
    });
  if (!dropWell && !dropOther) return next;
  return setPick(next, {
    ...(dropWell ? { picked: null } : {}),
    ...(dropOther ? { other: null } : {}),
  });
}

/** What is picked in the workspace in force: kept with it, its saved state untouched. */
export function setPick(s: Workspaces, change: Partial<WorkspacePick>): Workspaces {
  const w = activeOf(s);
  return { ...s, list: s.list.map((x) => (x.id === w.id ? { ...x, ...change } : x)) };
}

/** Save: the workspace in force is marked saved, in this page only (B-4 keeps it on the server). */
export function saveWorkspace(s: Workspaces): Workspaces {
  const w = activeOf(s);
  return {
    ...s,
    savedOnce: true,
    list: s.list.map((x) => (x.id === w.id ? { ...x, saved: true } : x)),
  };
}

/** The note on the page's first Save: saving is in this page only (the owner, 2026-12-05). */
export const SAVED_IN_PAGE_NOTE =
  'Saved in this page only: a reload or sign-out loses it, until saving to your account is built.';
