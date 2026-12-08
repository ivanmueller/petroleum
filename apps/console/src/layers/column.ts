// The layers column's order and its groups (F-491-2, F-495; the board "Layer groups and
// reordering (made-up records)"): a list from the top of the column down, each item a layer or a
// group holding layers; no group in a group. The top of the column is drawn on top of the map
// (stack.ts). Kept with the workspace and saved with it (the owner, 2026-12-07); this page's memory
// only, as every workspace is (workspaces.ts).

/** The four layers the console has. */
export type LayerKey = 'wells' | 'pipes' | 'forms' | 'sales';

export interface GroupNode {
  kind: 'group';
  /** Never reused within a workspace. */
  id: string;
  name: string;
  /** Unfolded: its layers' rows on show. */
  open: boolean;
  /** The group's eye: hidden, every layer in it is hidden, each keeping its own eye. */
  on: boolean;
  layers: readonly LayerKey[];
}

export type ColumnNode = { kind: 'layer'; key: LayerKey } | GroupNode;
export type Column = readonly ColumnNode[];

/** Where a layer can stand: at the top level (`group` null) or in a group, before item `at`. */
export interface Slot {
  group: string | null;
  at: number;
}

export const LAYER_NAMES: Record<LayerKey, string> = {
  wells: 'Wells',
  pipes: 'Pipelines',
  forms: 'Formations',
  sales: 'Land sales',
};

/**
 * A new workspace's column: empty, its layers added with "Add a layer" (F-481-1; the owner,
 * 2026-12-08). A layer not in the column is never drawn and asks for nothing (Workspace.tsx).
 */
export const NEW_COLUMN: Column = [];

/** Whether the layer is in the column, in a group or not. */
export function inColumn(column: Column, key: LayerKey): boolean {
  return column.some((n) => (n.kind === 'group' ? n.layers.includes(key) : n.key === key));
}

/**
 * The column with the layer added at its top, outside any group (the board); unchanged when the
 * layer is in it already, since a second copy of a layer is not built (F-497).
 */
export function addToColumn(column: Column, key: LayerKey): Column {
  return inColumn(column, key) ? column : [{ kind: 'layer', key }, ...column];
}

/** The layers from the top of the column down, those in groups included. */
export function layerOrder(column: Column): LayerKey[] {
  return column.flatMap((n) => (n.kind === 'group' ? [...n.layers] : [n.key]));
}

/** The group a layer is in, or null. */
export function groupOf(column: Column, key: LayerKey): GroupNode | null {
  for (const n of column) if (n.kind === 'group' && n.layers.includes(key)) return n;
  return null;
}

/** Whether a layer is hidden by its group's eye (its own eye apart). */
export function hiddenByGroup(column: Column, key: LayerKey): boolean {
  const g = groupOf(column, key);
  return g !== null && !g.on;
}

/** Where a layer stands, or null if it is not in the column. */
export function slotOf(column: Column, key: LayerKey): Slot | null {
  for (let i = 0; i < column.length; i++) {
    const n = column[i];
    if (!n) continue;
    if (n.kind === 'layer' && n.key === key) return { group: null, at: i };
    if (n.kind === 'group') {
      const k = n.layers.indexOf(key);
      if (k >= 0) return { group: n.id, at: k };
    }
  }
  return null;
}

/** The column without this layer. */
function without(column: Column, key: LayerKey): ColumnNode[] {
  return column
    .filter((n) => !(n.kind === 'layer' && n.key === key))
    .map((n) => (n.kind === 'group' ? { ...n, layers: n.layers.filter((k) => k !== key) } : n));
}

/** The layer put at this slot; a group it goes into is unfolded, so it stays in sight. */
function put(column: Column, key: LayerKey, slot: Slot): ColumnNode[] {
  if (slot.group === null) {
    const at = Math.max(0, Math.min(slot.at, column.length));
    return [...column.slice(0, at), { kind: 'layer', key }, ...column.slice(at)];
  }
  return column.map((n) =>
    n.kind === 'group' && n.id === slot.group
      ? {
          ...n,
          open: true,
          layers: [...n.layers.slice(0, slot.at), key, ...n.layers.slice(slot.at)],
        }
      : n,
  );
}

/**
 * Every place a layer could stand, from the top down: before each top-level item, in each unfolded
 * group before each of its layers and after its last, and at the bottom. A folded group's insides
 * are passed over, so a layer never goes where it cannot be seen.
 */
export function slots(column: Column): Slot[] {
  const out: Slot[] = [];
  column.forEach((n, i) => {
    out.push({ group: null, at: i });
    if (n.kind === 'group' && n.open)
      for (let k = 0; k <= n.layers.length; k++) out.push({ group: n.id, at: k });
  });
  out.push({ group: null, at: column.length });
  return out;
}

/** Moves a layer to a slot of the column as it stands without that layer. */
export function moveLayerTo(column: Column, key: LayerKey, slot: Slot): Column {
  return put(without(column, key), key, slot);
}

/**
 * One step up (-1) or down (1) through every place in turn (the arrow keys on a layer's handle, and
 * Move up and Move down in its menu): into an unfolded group at its edge, out of a group past its
 * first or last layer. Null where the layer is already at the top or the bottom.
 */
export function stepLayer(column: Column, key: LayerKey, step: -1 | 1): Column | null {
  const from = slotOf(column, key);
  if (!from) return null;
  const rest = without(column, key);
  const all = slots(rest);
  const i = all.findIndex((s) => s.group === from.group && s.at === from.at);
  const to = all[i + step];
  if (i < 0 || !to) return null;
  return put(rest, key, to);
}

/** A layer moved out of its group, to just below it. */
export function moveOutOfGroup(column: Column, key: LayerKey): Column {
  const g = groupOf(column, key);
  if (!g) return column;
  const rest = without(column, key);
  return put(rest, key, {
    group: null,
    at: rest.findIndex((n) => n.kind === 'group' && n.id === g.id) + 1,
  });
}

/** A layer dropped on another layer's row: just above it, or just below. */
export function dropOnLayer(
  column: Column,
  key: LayerKey,
  target: LayerKey,
  before: boolean,
): Column {
  if (key === target) return column;
  const rest = without(column, key);
  const at = slotOf(rest, target);
  if (!at) return column;
  return put(rest, key, { group: at.group, at: at.at + (before ? 0 : 1) });
}

/**
 * A layer dropped on a group's row: into it, first; or just above the group; or just below its row,
 * which is its first place inside where it is unfolded, and below the whole group where folded.
 */
export function dropOnGroup(
  column: Column,
  key: LayerKey,
  group: string,
  where: 'into' | 'above' | 'below',
): Column {
  const rest = without(column, key);
  const i = rest.findIndex((n) => n.kind === 'group' && n.id === group);
  const g = rest[i];
  if (g?.kind !== 'group') return column;
  if (where === 'into' || (where === 'below' && g.open)) return put(rest, key, { group, at: 0 });
  return put(rest, key, { group: null, at: where === 'above' ? i : i + 1 });
}

/** The index at the top level of an item: a group by its id, a top-level layer by its key. */
function topIndex(column: Column, id: string): number {
  return column.findIndex((n) => (n.kind === 'group' ? n.id === id : n.key === id));
}

/**
 * A group moved among the top level, just above or just below another top-level item (a group, or a
 * layer not in a group). A group never goes into a group.
 */
export function moveGroupBeside(
  column: Column,
  group: string,
  target: string,
  before: boolean,
): Column {
  if (group === target) return column;
  const g = column.find((n) => n.kind === 'group' && n.id === group);
  if (!g) return column;
  const rest = column.filter((n) => n !== g);
  const t = topIndex(rest, target);
  if (t < 0) return column;
  const at = t + (before ? 0 : 1);
  return [...rest.slice(0, at), g, ...rest.slice(at)];
}

/** A group one step up (-1) or down (1) among the top level; null at the top or the bottom. */
export function stepGroup(column: Column, group: string, step: -1 | 1): Column | null {
  const i = column.findIndex((n) => n.kind === 'group' && n.id === group);
  const j = i + step;
  if (i < 0 || j < 0 || j >= column.length) return null;
  const next = [...column];
  const [g] = next.splice(i, 1);
  if (!g) return null;
  next.splice(j, 0, g);
  return next;
}

/** "Group <n>": the first number no group of the column is named with (the board; CARTO's way). */
export function newGroupName(column: Column): string {
  const names = new Set(column.flatMap((n) => (n.kind === 'group' ? [n.name] : [])));
  let n = column.filter((x) => x.kind === 'group').length + 1;
  while (names.has(`Group ${String(n)}`)) n++;
  return `Group ${String(n)}`;
}

/** A new, empty group at the bottom, unfolded and shown, with this id. */
export function addGroup(column: Column, id: string): Column {
  return [
    ...column,
    { kind: 'group', id, name: newGroupName(column), open: true, on: true, layers: [] },
  ];
}

/** The next group id of a column: one more than any number its groups' ids hold. */
export function nextGroupId(column: Column): string {
  const most = column.reduce(
    (m, n) => (n.kind === 'group' ? Math.max(m, Number(n.id.replace(/^g/, '')) || 0) : m),
    0,
  );
  return `g${String(most + 1)}`;
}

/** A change to one group. */
export function editGroup(
  column: Column,
  group: string,
  change: Partial<Pick<GroupNode, 'name' | 'open' | 'on'>>,
): Column {
  return column.map((n) => (n.kind === 'group' && n.id === group ? { ...n, ...change } : n));
}

/**
 * A group renamed: the name with its outer spaces trimmed; an empty name keeps the old one (null:
 * nothing changes).
 */
export function renameGroup(column: Column, group: string, name: string): Column | null {
  const next = name.trim();
  const g = column.find((n) => n.kind === 'group' && n.id === group);
  if (g?.kind !== 'group' || next === '' || next === g.name) return null;
  return editGroup(column, group, { name: next });
}

/**
 * Ungroup: the group goes, its layers stay where they were, at the top level. A layer the group's
 * eye hid keeps its own eye, so it may then be on show: the caller is told which were so hidden.
 */
export function ungroup(column: Column, group: string): Column {
  const i = column.findIndex((n) => n.kind === 'group' && n.id === group);
  const g = column[i];
  if (g?.kind !== 'group') return column;
  return [
    ...column.slice(0, i),
    ...g.layers.map((key): ColumnNode => ({ kind: 'layer', key })),
    ...column.slice(i + 1),
  ];
}

/** The column without this layer, taken out of its group if it is in one; the group stays (F-496). */
export function removeLayer(column: Column, key: LayerKey): Column {
  return inColumn(column, key) ? without(column, key) : column;
}

/**
 * A group removed with its layers (F-496; an empty group too, F-495): the column without it, and the
 * layers it held, whose settings the caller puts back to their start. Null if there is no such group.
 */
export function removeGroup(
  column: Column,
  group: string,
): { column: Column; layers: readonly LayerKey[] } | null {
  const g = column.find((n) => n.kind === 'group' && n.id === group);
  if (g?.kind !== 'group') return null;
  return { column: column.filter((n) => n !== g), layers: g.layers };
}

/** What a move is announced as: where the layer now stands. */
export function placeOf(column: Column, key: LayerKey): string {
  const s = slotOf(column, key);
  const name = LAYER_NAMES[key];
  if (!s) return name;
  if (s.group === null) return `${name}, ${String(s.at + 1)} of ${String(column.length)}`;
  const g = column.find((n) => n.kind === 'group' && n.id === s.group);
  const of = g?.kind === 'group' ? g : null;
  return `${name}, in ${of?.name ?? ''}, ${String(s.at + 1)} of ${String(of?.layers.length ?? 0)}`;
}

/** What a group's move is announced as. */
export function groupPlaceOf(column: Column, group: string): string {
  const i = column.findIndex((n) => n.kind === 'group' && n.id === group);
  const g = column[i];
  if (g?.kind !== 'group') return '';
  return `${g.name}, ${String(i + 1)} of ${String(column.length)}`;
}
