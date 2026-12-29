// The layers column's rows in the column's order, its groups and their rows (F-491-2, F-495; the
// board "Layer groups and reordering (made-up records)"). One flat list, keyed by layer and group,
// so a row moved keeps its place in the page and its focus. Each row has a handle: dragged, it moves
// the row; with the arrow keys, it steps it. A group's name folds it on a click and is renamed on a
// double-click or F2. Each move is announced.

import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { LayerEye } from '../wells/LayerEye';
import { toneClass, toneOf, useSelection } from './selection';
import {
  LayerMovesContext,
  LayerRemoveContext,
  MoreIcon,
  PopMenu,
  type MenuItem,
} from '../wells/LayerMenu';
import {
  dropOnGroup,
  dropOnLayer,
  editGroup,
  groupOf,
  groupPlaceOf,
  hiddenByGroup,
  LAYER_NAMES,
  moveGroupBeside,
  moveLayerTo,
  moveOutOfGroup,
  placeOf,
  renameGroup,
  stepGroup,
  stepLayer,
  ungroup,
  type Column,
  type GroupNode,
  type LayerKey,
} from './column';

type Dragged = { kind: 'layer'; key: LayerKey } | { kind: 'group'; id: string };
type Where = 'above' | 'below' | 'into';
const END = 'end';
interface Over {
  /**
   * A layer's key, a group's id, `empty:<group id>` for an empty group's note, or `end` for the place
   * under an unfolded last group (F-495-R2-04).
   */
  target: string;
  where: Where;
}

const isLayerKey = (t: string): t is LayerKey => Object.hasOwn(LAYER_NAMES, t);

const KEY_OF_NAME = new Map(
  (Object.entries(LAYER_NAMES) as [LayerKey, string][]).map(([k, n]) => [n, k]),
);

/** Where on a row the pointer is: its top or bottom half; for a group, also its middle. */
function whereOn(e: DragEvent, middle: boolean): Where {
  const r = e.currentTarget.getBoundingClientRect();
  const y = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
  if (middle && y > 0.3 && y < 0.7) return 'into';
  return y < 0.5 ? 'above' : 'below';
}

/** The six dots of a row's handle. */
function GripIcon() {
  return (
    <svg width="8" height="12" viewBox="0 0 8 12" fill="currentColor" aria-hidden="true">
      <circle cx="2" cy="2" r="1.1" />
      <circle cx="6" cy="2" r="1.1" />
      <circle cx="2" cy="6" r="1.1" />
      <circle cx="6" cy="6" r="1.1" />
      <circle cx="2" cy="10" r="1.1" />
      <circle cx="6" cy="10" r="1.1" />
    </svg>
  );
}

function Grip({
  label,
  focusKey,
  onStep,
}: {
  label: string;
  focusKey: string;
  onStep: (step: -1 | 1) => void;
}) {
  return (
    <button
      type="button"
      className="hv grip"
      data-grip={focusKey}
      aria-label={label}
      title="Drag to change the order, or use the arrow keys"
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          onStep(e.key === 'ArrowUp' ? -1 : 1);
        }
      }}
    >
      <GripIcon />
    </button>
  );
}

/** The column's rows. `rows` holds each layer's own row (its name, menu and eye). */
export function ColumnTree({
  column,
  onColumn,
  rows,
  renaming,
  onRenaming,
  onRemove,
  onNotBuilt,
}: {
  column: Column;
  /** A change of the column, and what to announce of it. */
  onColumn: (next: Column, said: string) => void;
  /**
   * Layers removed, or a group with its layers (F-496): out of the column, each one's settings back
   * to its start, in one change of the workspace.
   */
  onRemove: (removed: { layer: LayerKey } | { group: string }) => void;
  rows: Record<LayerKey, ReactNode>;
  /** The group whose name is being typed (a new group's at once), or null. */
  renaming: string | null;
  onRenaming: (group: string | null) => void;
  onNotBuilt: (text: string) => void;
}) {
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  const [said, setSaid] = useState('');
  // The group whose removal its menu is asking to confirm (the board; F-495-R2-02).
  const [confirming, setConfirming] = useState<string | null>(null);
  // The handle or name to give the focus back to once the moved row is drawn in its new place.
  const [focus, setFocus] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  // A selection no row shows any more (its layer removed or folded into its group, its filter
  // removed or folded, its operator no longer listed) is let go (F-502-1-D1-02).
  const sel = useSelection();
  const pressedInTree = useRef(false);
  useEffect(() => {
    if (!sel?.selected) return;
    if (!body.current?.querySelector('.select-name[aria-pressed="true"]')) sel.select(null);
  });
  useEffect(() => {
    if (focus === null) return;
    setFocus(null);
    body.current
      ?.querySelector<HTMLElement>(`[data-grip="${focus}"], [data-name="${focus}"]`)
      ?.focus();
  }, [focus]);

  const change = (next: Column | null, text: (c: Column) => string, refocus?: string) => {
    if (next === null || next === column) return;
    const line = text(next);
    setSaid(line);
    onColumn(next, line);
    if (refocus) setFocus(refocus);
  };
  const stepL = (key: LayerKey, step: -1 | 1) => {
    change(stepLayer(column, key, step), (c) => `Moved ${placeOf(c, key)}`, key);
  };
  // A removal takes the row away: the announcement is made, and the focus goes to the column's plus.
  // The same line twice running is told apart by a trailing no-break space, so the live region
  // changes and is read out again (F-496-R1-02).
  const removed = (line: string) => {
    setSaid((was) => (was === line ? `${line}\u00a0` : line));
    document.querySelector<HTMLElement>('.layers-column .column-add')?.focus();
  };
  const remove = (name: string) => {
    const key = KEY_OF_NAME.get(name);
    if (!key) return;
    onRemove({ layer: key });
    removed(`${name} removed`);
  };
  const stepG = (id: string, step: -1 | 1) => {
    change(stepGroup(column, id, step), (c) => `Moved ${groupPlaceOf(c, id)}`, `grip:${id}`);
  };

  const moves = (name: string): MenuItem[] => {
    const key = KEY_OF_NAME.get(name);
    if (!key) return [];
    const g = groupOf(column, key);
    const list: MenuItem[] = [];
    if (stepLayer(column, key, -1))
      list.push({
        name: 'Move up',
        quiet: true,
        keepFocus: true,
        act: () => {
          stepL(key, -1);
        },
      });
    if (stepLayer(column, key, 1))
      list.push({
        name: 'Move down',
        quiet: true,
        keepFocus: true,
        act: () => {
          stepL(key, 1);
        },
      });
    if (g)
      list.push({
        name: `Move out of ${g.name}`,
        quiet: true,
        keepFocus: true,
        act: () => {
          change(moveOutOfGroup(column, key), (c) => `Moved ${placeOf(c, key)}`, key);
        },
      });
    return list;
  };

  const endDrag = () => {
    setDragged(null);
    setOver(null);
  };
  const dropped = (e: DragEvent) => {
    e.preventDefault();
    const d = dragged;
    const o = over;
    endDrag();
    if (!d || !o) return;
    if (d.kind === 'layer') {
      const { key } = d;
      const said = (c: Column) => `Moved ${placeOf(c, key)}`;
      if (o.target === END)
        change(moveLayerTo(column, key, { group: null, at: column.length }), said);
      else if (o.target.startsWith('empty:'))
        change(dropOnGroup(column, key, o.target.slice(6), 'into'), said);
      else if (isLayerKey(o.target))
        change(dropOnLayer(column, key, o.target, o.where === 'above'), said);
      else change(dropOnGroup(column, key, o.target, o.where), said);
    } else {
      const { id } = d;
      const last = column.at(-1);
      const target =
        o.target === END && last ? (last.kind === 'group' ? last.id : last.key) : o.target;
      change(
        moveGroupBeside(column, id, target, o.target !== END && o.where === 'above'),
        (c) => `Moved ${groupPlaceOf(c, id)}`,
      );
    }
  };
  /** Whether what is dragged may land here: a group only beside a top-level item. */
  const mayLand = (target: string, topLevel: boolean) =>
    dragged !== null &&
    (dragged.kind === 'layer' ? dragged.key !== target : topLevel && dragged.id !== target);
  const overHandlers = (target: string, topLevel: boolean, middle: boolean) => ({
    onDragOver: (e: DragEvent) => {
      if (!mayLand(target, topLevel)) return;
      e.preventDefault();
      const where = whereOn(e, middle && dragged?.kind === 'layer');
      if (over?.target !== target || over.where !== where) setOver({ target, where });
    },
    onDrop: dropped,
  });
  const marks = (target: string) =>
    over?.target === target
      ? over.where === 'into'
        ? ' drop-into'
        : over.where === 'above'
          ? ' drop-above'
          : ' drop-below'
      : '';

  const layerRow = (key: LayerKey, inGroup: boolean) => (
    <div
      key={key}
      className={`layer-slot${toneClass(toneOf(sel?.selected ?? null, [key]))}${inGroup ? ' in-group' : ''}${hiddenByGroup(column, key) ? ' group-hidden' : ''}${dragged?.kind === 'layer' && dragged.key === key ? ' dragging' : ''}${marks(key)}`}
      draggable
      onPointerDown={(e) => {
        pressedInTree.current =
          e.target instanceof Element && e.target.closest('.filter-tree, .parts-tree') !== null;
      }}
      onDragStart={(e) => {
        // The browser starts the slot's drag wherever in it the press began: one begun in the
        // layer's filters is cancelled, so only the layer's own row moves it (F-502-1-D1-04).
        if (pressedInTree.current) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', LAYER_NAMES[key]);
        setDragged({ kind: 'layer', key });
      }}
      onDragEnd={endDrag}
      {...overHandlers(key, !inGroup, false)}
    >
      <Grip
        label={`Move ${LAYER_NAMES[key]}`}
        focusKey={key}
        onStep={(step) => {
          stepL(key, step);
        }}
      />
      {rows[key]}
    </div>
  );

  const groupRow = (g: GroupNode) => (
    <GroupRow
      key={g.id}
      group={g}
      renaming={renaming === g.id}
      className={`layer-slot group-slot${dragged?.kind === 'group' && dragged.id === g.id ? ' dragging' : ''}${marks(g.id)}`}
      dragProps={{
        draggable: renaming !== g.id,
        onDragStart: (e: DragEvent) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', g.name);
          setDragged({ kind: 'group', id: g.id });
        },
        onDragEnd: endDrag,
        ...overHandlers(g.id, true, true),
      }}
      onStep={(step) => {
        stepG(g.id, step);
      }}
      onFold={() => {
        // Not announced: the name's button says whether it is unfolded.
        onColumn(editGroup(column, g.id, { open: !g.open }), '');
      }}
      onEye={() => {
        change(editGroup(column, g.id, { on: !g.on }), () =>
          g.on ? `${g.name} hidden, with its layers` : `${g.name} shown`,
        );
      }}
      onStartRename={() => {
        onRenaming(g.id);
      }}
      onRename={(name, refocus) => {
        onRenaming(null);
        // Left by Tab or a click, the focus goes where the person sent it (F-495-R1-02).
        if (refocus) setFocus(g.id);
        change(renameGroup(column, g.id, name), () => `Renamed to ${name.trim()}`);
      }}
      onCancelRename={() => {
        onRenaming(null);
        setFocus(g.id);
      }}
      onMenuClose={() => {
        setConfirming((c) => (c === g.id ? null : c));
      }}
      menu={() => {
        if (confirming === g.id) {
          const n = g.layers.length;
          return [
            {
              name:
                n === 0
                  ? 'Yes, remove the group'
                  : `Yes, remove it and its ${n === 1 ? '1 layer' : `${String(n)} layers`}`,
              keepFocus: true,
              act: () => {
                onRemove({ group: g.id });
                removed(
                  n === 0
                    ? `${g.name} removed`
                    : `${g.name} removed with its ${n === 1 ? '1 layer' : `${String(n)} layers`}`,
                );
              },
            },
            { name: 'Cancel', quiet: true, act: () => undefined },
          ];
        }
        const i = column.indexOf(g);
        const list: MenuItem[] = [
          {
            name: 'Rename',
            keepFocus: true,
            act: () => {
              onRenaming(g.id);
            },
          },
          {
            name: 'Zoom to the group',
            quiet: true,
            act: () => {
              onNotBuilt('Zooming to a group is not built yet.');
            },
          },
        ];
        if (i > 0)
          list.push({
            name: 'Move up',
            quiet: true,
            keepFocus: true,
            act: () => {
              stepG(g.id, -1);
            },
          });
        if (i < column.length - 1)
          list.push({
            name: 'Move down',
            quiet: true,
            keepFocus: true,
            act: () => {
              stepG(g.id, 1);
            },
          });
        list.push({
          name: 'Ungroup',
          quiet: true,
          keepFocus: true,
          act: () => {
            const first = g.layers[0];
            change(ungroup(column, g.id), () => `${g.name} ungrouped; its layers stay`, first);
            if (!first) document.querySelector<HTMLElement>('.layers-column .column-add')?.focus();
          },
        });
        list.push({
          name: 'Remove the group and its layers',
          danger: true,
          quiet: true,
          stay: true,
          act: () => {
            setConfirming(g.id);
          },
        });
        return list;
      }}
    />
  );

  const list: ReactNode[] = [];
  for (const n of column) {
    if (n.kind === 'layer') {
      list.push(layerRow(n.key, false));
      continue;
    }
    list.push(groupRow(n));
    if (!n.open) continue;
    for (const key of n.layers) list.push(layerRow(key, true));
    if (n.layers.length === 0)
      list.push(
        <div
          key={`empty:${n.id}`}
          className={`group-empty${marks(`empty:${n.id}`)}`}
          {...overHandlers(`empty:${n.id}`, false, false)}
        >
          No layers in this group yet. Drag a layer here, or move one in with its arrow keys.
        </div>,
      );
  }

  // Under an unfolded last group, a place to drop at the bottom of the column, outside the group
  // (F-495-R2-04); shown while something is dragged. The keyboard's way is the arrow keys.
  const last = column.at(-1);
  if (dragged && last?.kind === 'group' && last.open)
    list.push(
      <div
        key={END}
        className={`column-end${over?.target === END ? ' drop-above' : ''}`}
        onDragOver={(e) => {
          if (dragged.kind === 'group' && dragged.id === last.id) return;
          e.preventDefault();
          if (over?.target !== END) setOver({ target: END, where: 'above' });
        }}
        onDrop={dropped}
      >
        Drop here for the bottom of the column
      </div>,
    );

  return (
    <LayerMovesContext.Provider value={moves}>
      <LayerRemoveContext.Provider value={remove}>
        <div className="layer-list" ref={body}>
          {list}
          <p className="visually-hidden" aria-live="polite">
            {said}
          </p>
        </div>
      </LayerRemoveContext.Provider>
    </LayerMovesContext.Provider>
  );
}

function GroupRow({
  group,
  renaming,
  className,
  dragProps,
  onStep,
  onFold,
  onEye,
  onStartRename,
  onRename,
  onCancelRename,
  menu,
  onMenuClose,
}: {
  group: GroupNode;
  renaming: boolean;
  className: string;
  dragProps: {
    draggable: boolean;
    onDragStart: (e: DragEvent) => void;
    onDragEnd: () => void;
    onDragOver: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
  };
  onStep: (step: -1 | 1) => void;
  onFold: () => void;
  onEye: () => void;
  onStartRename: () => void;
  /** The name typed; refocus when kept by Enter, not when the focus left the field. */
  onRename: (name: string, refocus: boolean) => void;
  onCancelRename: () => void;
  menu: () => readonly MenuItem[];
  onMenuClose: () => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    if (!renaming) return;
    done.current = false;
    input.current?.focus();
    input.current?.select();
  }, [renaming]);
  const count = group.layers.length === 1 ? '1 layer' : `${String(group.layers.length)} layers`;
  return (
    <div className={className} {...dragProps}>
      <Grip label={`Move the group ${group.name}`} focusKey={`grip:${group.id}`} onStep={onStep} />
      <div className="layer-row group-row">
        <div className="group-name">
          {renaming ? (
            <input
              ref={input}
              className="group-name-input"
              aria-label="Group name"
              defaultValue={group.name}
              maxLength={80}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  done.current = true;
                  onRename(e.currentTarget.value, true);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  done.current = true;
                  onCancelRename();
                }
              }}
              onBlur={(e) => {
                if (!done.current) onRename(e.currentTarget.value, false);
              }}
            />
          ) : (
            <button
              type="button"
              className="group-fold"
              data-name={group.id}
              aria-expanded={group.open}
              aria-labelledby={`group-title-${group.id}`}
              aria-describedby={`group-count-${group.id}`}
              title="Double-click to rename"
              onClick={onFold}
              onDoubleClick={onStartRename}
              onKeyDown={(e) => {
                if (e.key === 'F2') {
                  e.preventDefault();
                  onStartRename();
                }
              }}
            >
              <svg
                className="group-chevron"
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="currentColor"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M3 1.5 7.5 5 3 8.5z" />
              </svg>
              <span className="layer-text">
                <span id={`group-title-${group.id}`} className="group-title">
                  {group.name}
                </span>
                <span id={`group-count-${group.id}`} className="small quiet num">
                  {group.on ? count : `${count}, hidden`}
                </span>
              </span>
            </button>
          )}
        </div>
        <PopMenu
          id={`group-menu-${group.id}`}
          label={`More for the group ${group.name}`}
          opener={opener}
          items={menu}
          button={<MoreIcon />}
          onClose={onMenuClose}
        />
        <LayerEye name={`the group ${group.name}`} on={group.on} onToggle={onEye} />
      </div>
    </div>
  );
}
