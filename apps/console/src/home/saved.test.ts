import { describe, expect, it } from 'vitest';

import type { View } from './model';
import {
  addFolder,
  addView,
  moveView,
  NOTHING_SAVED,
  removeFolder,
  removeView,
  renameFolder,
  viewName,
} from './saved';

const jan: View = { sale: '2027-01-13', region: 'PLAINS' };
const all: View = { sale: 'all', region: null };

describe('saved views and their folders (F-546)', () => {
  it('a view is saved once', () => {
    const saved = addView(addView(NOTHING_SAVED, jan), { ...jan });
    expect(saved.views).toEqual([{ view: jan, folder: null }]);
    expect(removeView(saved, { ...jan })).toEqual(NOTHING_SAVED);
  });

  it('a view goes into a folder and out again, never in two places', () => {
    const saved = addFolder(addView(addView(NOTHING_SAVED, jan), all));
    const moved = moveView(saved, jan, 1);
    expect(moved.views).toEqual([
      { view: all, folder: null },
      { view: jan, folder: 1 },
    ]);
    expect(moveView(moved, jan, 1)).toBe(moved);
    expect(moveView(moved, jan, null).views).toHaveLength(2);
  });

  it('removing a folder keeps the views in it', () => {
    const saved = moveView(addFolder(addView(NOTHING_SAVED, jan)), jan, 1);
    expect(removeFolder(saved, 1)).toEqual({ views: [{ view: jan, folder: null }], folders: [] });
  });

  it('a folder keeps its name when the new one is empty; a new one never takes another’s number', () => {
    const two = addFolder(addFolder(NOTHING_SAVED));
    expect(renameFolder(two, 2, '  ')).toBe(two);
    expect(renameFolder(two, 2, ' Results ').folders[1]).toEqual({ id: 2, name: 'Results' });
    expect(addFolder(removeFolder(two, 1)).folders.map((f) => f.id)).toEqual([2, 3]);
  });

  it('names a view by its sale and region', () => {
    expect(viewName(jan).replace(/\s/g, ' ')).toBe('Jan 13, Plains');
    expect(viewName(all)).toBe('All sales, all regions');
    expect(viewName({ sale: 'last', region: 'NORTHERN' })).toBe('Last sale, Northern');
  });
});
