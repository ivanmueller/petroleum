// The menu's saved views and their folders (F-546), in the open page's memory only (the console's
// rule, F-456-4). A view is saved once, in one folder or in none.

import { ALL_SALES, LAST_SALE, regionName, shortDay, type View } from './model';

export interface Folder {
  id: number;
  name: string;
}
export interface SavedView {
  view: View;
  /** Null for one that stands by itself. */
  folder: number | null;
}
export interface Saved {
  views: readonly SavedView[];
  folders: readonly Folder[];
}

export const NOTHING_SAVED: Saved = { views: [], folders: [] };

export const sameView = (a: View, b: View) => a.sale === b.sale && a.region === b.region;

export const viewKey = (v: View) => `${v.sale}:${v.region ?? 'all'}`;

/** 'Jan 13, Plains': a saved view's name. */
export const viewName = (v: View) =>
  `${v.sale === ALL_SALES ? 'All sales' : v.sale === LAST_SALE ? 'Last sale' : shortDay(v.sale)}, ${v.region === null ? 'all regions' : regionName(v.region)}`;

export const hasView = (saved: Saved, view: View) =>
  saved.views.some((v) => sameView(v.view, view));

export const addView = (saved: Saved, view: View): Saved =>
  hasView(saved, view) ? saved : { ...saved, views: [...saved.views, { view, folder: null }] };

export const removeView = (saved: Saved, view: View): Saved => ({
  ...saved,
  views: saved.views.filter((v) => !sameView(v.view, view)),
});

/** Into a folder, or out of any with null; it goes to the end of its new place. */
export function moveView(saved: Saved, view: View, folder: number | null): Saved {
  const moved = saved.views.find((v) => sameView(v.view, view));
  if (!moved || moved.folder === folder) return saved;
  return {
    ...saved,
    views: [...saved.views.filter((v) => v !== moved), { view: moved.view, folder }],
  };
}

/** The next folder's number. */
export const nextFolder = (saved: Saved) => Math.max(0, ...saved.folders.map((f) => f.id)) + 1;

export const addFolder = (saved: Saved): Saved => ({
  ...saved,
  folders: [...saved.folders, { id: nextFolder(saved), name: 'New folder' }],
});

/** A name of spaces alone changes nothing. */
export const renameFolder = (saved: Saved, id: number, name: string): Saved =>
  name.trim() === ''
    ? saved
    : {
        ...saved,
        folders: saved.folders.map((f) => (f.id === id ? { ...f, name: name.trim() } : f)),
      };

/** The folder goes; the views in it stay, by themselves. */
export const removeFolder = (saved: Saved, id: number): Saved => ({
  views: saved.views.map((v) => (v.folder === id ? { ...v, folder: null } : v)),
  folders: saved.folders.filter((f) => f.id !== id),
});
