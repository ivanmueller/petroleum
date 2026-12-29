import { useEffect, useRef, useState, type DragEvent, type RefObject } from 'react';

import { Icon } from '../frame/icons';
import { Dropdown } from './Dropdown';
import { HOME_PATHS, VIEW_KINDS } from './icons';
import { ALL_SALES, LAST_SALE, type View } from './model';
import {
  moveView,
  removeFolder,
  removeView,
  renameFolder,
  sameView,
  viewKey,
  viewName,
  type Folder,
  type Saved,
  type SavedView,
} from './saved';

const kindOf = (view: View) =>
  VIEW_KINDS[view.sale === ALL_SALES ? 'all' : view.sale === LAST_SALE ? 'held' : 'coming'];

/** A folder's name while it is written: Enter or leaving it keeps it, Escape does not. */
function NameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      ref={field}
      className="home-name-field"
      aria-label="Folder name"
      defaultValue={name}
      maxLength={60}
      onBlur={(event) => {
        finish(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') finish(event.currentTarget.value);
        if (event.key !== 'Escape') return;
        // Only this shuts, not the menu or the map behind it.
        event.stopPropagation();
        finish(null);
      }}
    />
  );
}

/**
 * The saved views, by themselves or in folders (F-546; Linear's favourites). A view is dragged into a
 * folder, or moved from the list behind its dots, which is the keyboard's and a phone's way.
 */
export function SavedViews({
  saved,
  view,
  naming,
  heading,
  onNaming,
  onSaved,
  onView,
}: {
  saved: Saved;
  /** What the page shows. */
  view: View | null;
  /** The folder whose name is being written. */
  naming: number | null;
  /** Where the focus goes when what had it is gone. */
  heading: RefObject<HTMLButtonElement | null>;
  onNaming: (folder: number | null) => void;
  onSaved: (saved: Saved) => void;
  onView: (view: View) => void;
}) {
  const [shut, setShut] = useState<readonly number[]>([]);
  const [dragged, setDragged] = useState<View | null>(null);
  /** The folder a dragged view is over; null for none of them. */
  const [over, setOver] = useState<number | null>(null);
  const change = (next: Saved) => {
    heading.current?.focus();
    onSaved(next);
  };
  const place = (folder: number | null) => ({
    onDragOver: (event: DragEvent) => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
      setOver(folder);
    },
    onDrop: (event: DragEvent) => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
      onSaved(moveView(saved, dragged, folder));
      setDragged(null);
      setOver(null);
    },
  });

  const row = ({ view: v, folder }: SavedView) => {
    const kind = kindOf(v);
    const name = viewName(v);
    return (
      <div
        className={folder === null ? 'home-saved' : 'home-saved home-saved-in'}
        key={viewKey(v)}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData('text/plain', name);
          event.dataTransfer.effectAllowed = 'move';
          setDragged(v);
        }}
        onDragEnd={() => {
          setDragged(null);
          setOver(null);
        }}
      >
        <button
          type="button"
          className="home-item"
          aria-pressed={view !== null && sameView(v, view)}
          title={`${name}: ${kind.name}`}
          onClick={() => {
            onView(v);
          }}
        >
          <span className={`home-view-mark home-mark-${kind.mark}`}>
            <Icon d={kind.icon} size={12} />
          </span>
          <span className="home-label">{name}</span>
        </button>
        <Dropdown
          className="home-remove"
          label={`Actions for ${name}`}
          title="Actions"
          group={`Actions for ${name}`}
          list="menu menu-right"
          button={<Icon d={HOME_PATHS.more} fill />}
        >
          {() => (
            <>
              {saved.folders
                .filter((f) => f.id !== folder)
                .map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      change(moveView(saved, v, f.id));
                    }}
                  >
                    <span className="home-label">Move to {f.name}</span>
                  </button>
                ))}
              {folder !== null && (
                <button
                  type="button"
                  onClick={() => {
                    change(moveView(saved, v, null));
                  }}
                >
                  Move out of the folder
                </button>
              )}
              <button
                type="button"
                className="menu-danger"
                onClick={() => {
                  change(removeView(saved, v));
                }}
              >
                Remove
              </button>
            </>
          )}
        </Dropdown>
      </div>
    );
  };

  const folderRow = (folder: Folder) => {
    const open = !shut.includes(folder.id);
    const inside = saved.views.filter((v) => v.folder === folder.id);
    return (
      <div
        key={folder.id}
        className={over === folder.id ? 'home-folder home-folder-over' : 'home-folder'}
        {...place(folder.id)}
      >
        {naming === folder.id ? (
          <span className="home-item">
            <Icon d={HOME_PATHS.folder} />
            <NameField
              name={folder.name}
              onDone={(name) => {
                onNaming(null);
                if (name !== null) onSaved(renameFolder(saved, folder.id, name));
              }}
            />
          </span>
        ) : (
          <div className="home-saved">
            <button
              type="button"
              className="home-item"
              aria-expanded={open}
              title={folder.name}
              onClick={() => {
                setShut(open ? [...shut, folder.id] : shut.filter((id) => id !== folder.id));
              }}
            >
              <Icon d={HOME_PATHS.folder} />
              <span className="home-label">{folder.name}</span>
              <Fold open={open} />
            </button>
            <Dropdown
              className="home-remove"
              label={`Actions for the folder ${folder.name}`}
              title="Actions"
              group={`Actions for the folder ${folder.name}`}
              list="menu menu-right"
              button={<Icon d={HOME_PATHS.more} fill />}
            >
              {(close) => (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onNaming(folder.id);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="menu-danger"
                    onClick={() => {
                      change(removeFolder(saved, folder.id));
                    }}
                  >
                    Remove, keep its views
                  </button>
                </>
              )}
            </Dropdown>
          </div>
        )}
        {open && inside.map(row)}
        {open && inside.length === 0 && (
          <p className="home-folder-empty">Drag a view here, or use its dots.</p>
        )}
      </div>
    );
  };

  return (
    <div {...place(null)}>
      {saved.views.filter((v) => v.folder === null).map(row)}
      {saved.folders.map(folderRow)}
      {dragged && saved.views.some((v) => v.folder !== null && sameView(v.view, dragged)) && (
        <p className="home-drop-out">Drop here to take it out</p>
      )}
    </div>
  );
}

/** The small arrow of what folds: down while it is open, to the right while it is not. */
export function Fold({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? 'home-fold' : 'home-fold home-fold-shut'}
      width="8"
      height="8"
      viewBox="0 0 8 8"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M1 2h6L4 6.5z" fill="currentColor" />
    </svg>
  );
}
