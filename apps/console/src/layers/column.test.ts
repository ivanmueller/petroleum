import { describe, expect, it } from 'vitest';

import {
  addGroup,
  dropOnGroup,
  dropOnLayer,
  editGroup,
  hiddenByGroup,
  layerOrder,
  moveGroupBeside,
  moveOutOfGroup,
  NEW_COLUMN,
  addToColumn,
  inColumn,
  newGroupName,
  nextGroupId,
  placeOf,
  removeGroup,
  removeLayer,
  renameGroup,
  stepGroup,
  stepLayer,
  ungroup,
  type Column,
} from './column';
import { FOUR_ROWS } from '../test/rows';

/** Wells; the group "Land and lines" holding Land sales and Pipelines; Formations. */
const grouped: Column = [
  { kind: 'layer', key: 'wells' },
  {
    kind: 'group',
    id: 'g1',
    name: 'Land and lines',
    open: true,
    on: true,
    layers: ['sales', 'pipes'],
  },
  { kind: 'layer', key: 'forms' },
];

/** The column, or the test fails. */
const sure = <T>(c: T | null): T => {
  if (c === null) throw new Error('no column');
  return c;
};

/** A short picture of a column: groups in brackets, folded ones marked. */
const show = (c: Column | null) =>
  c === null
    ? null
    : c
        .map((n) =>
          n.kind === 'layer'
            ? n.key
            : `${n.name}${n.open ? '' : '(folded)'}[${n.layers.join(',')}]`,
        )
        .join(' ');

describe('the column (F-491-2, F-495)', () => {
  it('starts in the order the map drew its layers in', () => {
    expect(NEW_COLUMN).toEqual([]);
    expect(layerOrder(FOUR_ROWS)).toEqual(['wells', 'pipes', 'forms', 'sales']);
  });

  it('lists the layers from the top down, those in groups included', () => {
    expect(layerOrder(grouped)).toEqual(['wells', 'sales', 'pipes', 'forms']);
  });

  it('steps a layer through every place: into a group at its edge, out past its last', () => {
    let c: Column | null = grouped;
    c = stepLayer(c, 'forms', -1);
    expect(show(c)).toBe('wells Land and lines[sales,pipes,forms]');
    c = stepLayer(sure(c), 'forms', -1);
    expect(show(c)).toBe('wells Land and lines[sales,forms,pipes]');
    c = stepLayer(sure(c), 'forms', -1);
    c = stepLayer(sure(c), 'forms', -1);
    expect(show(c)).toBe('wells forms Land and lines[sales,pipes]');
    c = stepLayer(sure(c), 'forms', -1);
    expect(show(c)).toBe('forms wells Land and lines[sales,pipes]');
    expect(stepLayer(sure(c), 'forms', -1)).toBeNull();
    expect(stepLayer(grouped, 'forms', 1)).toBeNull();
  });

  it('passes over a folded group, so a layer never goes where it cannot be seen', () => {
    const folded = editGroup(grouped, 'g1', { open: false });
    expect(show(stepLayer(folded, 'forms', -1))).toBe(
      'wells forms Land and lines(folded)[sales,pipes]',
    );
  });

  it('moves a layer out of its group, to just below it', () => {
    expect(show(moveOutOfGroup(grouped, 'sales'))).toBe('wells Land and lines[pipes] sales forms');
  });

  it('drops a layer above or below another, in that one’s group', () => {
    expect(show(dropOnLayer(grouped, 'wells', 'pipes', false))).toBe(
      'Land and lines[sales,pipes,wells] forms',
    );
    expect(show(dropOnLayer(grouped, 'pipes', 'wells', true))).toBe(
      'pipes wells Land and lines[sales] forms',
    );
    expect(dropOnLayer(grouped, 'wells', 'wells', true)).toBe(grouped);
  });

  it('drops a layer on a group: into it, first; above it; below its row', () => {
    expect(show(dropOnGroup(grouped, 'forms', 'g1', 'into'))).toBe(
      'wells Land and lines[forms,sales,pipes]',
    );
    expect(show(dropOnGroup(grouped, 'forms', 'g1', 'above'))).toBe(
      'wells forms Land and lines[sales,pipes]',
    );
    expect(show(dropOnGroup(grouped, 'forms', 'g1', 'below'))).toBe(
      'wells Land and lines[forms,sales,pipes]',
    );
    const folded = editGroup(grouped, 'g1', { open: false });
    expect(show(dropOnGroup(folded, 'wells', 'g1', 'below'))).toBe(
      'Land and lines(folded)[sales,pipes] wells forms',
    );
  });

  it('unfolds a group a layer goes into', () => {
    const folded = editGroup(grouped, 'g1', { open: false });
    expect(show(dropOnGroup(folded, 'forms', 'g1', 'into'))).toBe(
      'wells Land and lines[forms,sales,pipes]',
    );
  });

  it('moves a group only among the top level', () => {
    expect(show(moveGroupBeside(grouped, 'g1', 'wells', true))).toBe(
      'Land and lines[sales,pipes] wells forms',
    );
    expect(show(moveGroupBeside(grouped, 'g1', 'forms', false))).toBe(
      'wells forms Land and lines[sales,pipes]',
    );
    // A layer in a group is not a place for a group.
    expect(moveGroupBeside(grouped, 'g1', 'sales', true)).toBe(grouped);
    expect(show(stepGroup(grouped, 'g1', -1))).toBe('Land and lines[sales,pipes] wells forms');
    expect(stepGroup(sure(stepGroup(grouped, 'g1', -1)), 'g1', -1)).toBeNull();
  });

  it('hides a group’s layers by its eye, each keeping its own', () => {
    const off = editGroup(grouped, 'g1', { on: false });
    expect(hiddenByGroup(off, 'sales')).toBe(true);
    expect(hiddenByGroup(off, 'wells')).toBe(false);
    expect(hiddenByGroup(grouped, 'sales')).toBe(false);
  });

  it('adds a group at the bottom as "Group <n>", empty, unfolded and shown', () => {
    expect(newGroupName(NEW_COLUMN)).toBe('Group 1');
    expect(newGroupName(grouped)).toBe('Group 2');
    const c = addGroup(grouped, nextGroupId(grouped));
    expect(c.at(-1)).toEqual({
      kind: 'group',
      id: 'g2',
      name: 'Group 2',
      open: true,
      on: true,
      layers: [],
    });
    // A name already taken is passed over.
    expect(newGroupName(sure(renameGroup(c, 'g1', 'Group 3')))).toBe('Group 4');
  });

  it('renames a group with the name trimmed; an empty or unchanged name changes nothing', () => {
    expect(show(renameGroup(grouped, 'g1', '  Wells I watch '))).toBe(
      'wells Wells I watch[sales,pipes] forms',
    );
    expect(renameGroup(grouped, 'g1', '   ')).toBeNull();
    expect(renameGroup(grouped, 'g1', 'Land and lines')).toBeNull();
  });

  it('ungroups, the layers staying where they were', () => {
    expect(show(ungroup(grouped, 'g1'))).toBe('wells sales pipes forms');
  });

  it('removes a layer, from the top level or from its group, the group staying (F-496)', () => {
    expect(show(removeLayer(grouped, 'wells'))).toBe('Land and lines[sales,pipes] forms');
    expect(show(removeLayer(grouped, 'pipes'))).toBe('wells Land and lines[sales] forms');
    const once = removeLayer(removeLayer(grouped, 'pipes'), 'sales');
    expect(show(once)).toBe('wells Land and lines[] forms');
    // A layer not in the column changes nothing.
    expect(removeLayer(once, 'sales')).toBe(once);
  });

  it('removes a group with its layers, and an empty group (F-496, F-495)', () => {
    const r = sure(removeGroup(grouped, 'g1'));
    expect(show(r.column)).toBe('wells forms');
    expect(r.layers).toEqual(['sales', 'pipes']);
    const c = addGroup(grouped, 'g2');
    const empty = sure(removeGroup(c, 'g2'));
    expect(show(empty.column)).toBe(show(grouped));
    expect(empty.layers).toEqual([]);
    expect(removeGroup(grouped, 'g9')).toBeNull();
  });

  it('says where a moved layer now stands', () => {
    expect(placeOf(grouped, 'pipes')).toBe('Pipelines, in Land and lines, 2 of 2');
    expect(placeOf(grouped, 'forms')).toBe('Formations, 3 of 3');
  });
});

describe('adding a layer to the column (F-481-1)', () => {
  it('puts it at the top, outside any group; a layer in the column already changes nothing', () => {
    expect(inColumn(NEW_COLUMN, 'wells')).toBe(false);
    const one = addToColumn(NEW_COLUMN, 'pipes');
    expect(one).toEqual([{ kind: 'layer', key: 'pipes' }]);
    const grouped = [
      {
        kind: 'group' as const,
        id: 'g1',
        name: 'Group 1',
        open: true,
        on: true,
        layers: ['sales' as const],
      },
      ...one,
    ];
    expect(inColumn(grouped, 'sales')).toBe(true);
    expect(addToColumn(grouped, 'sales')).toBe(grouped);
    expect(addToColumn(grouped, 'pipes')).toBe(grouped);
    expect(layerOrder(addToColumn(grouped, 'wells'))).toEqual(['wells', 'sales', 'pipes']);
  });
});
