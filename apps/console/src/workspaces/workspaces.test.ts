// The open workspaces (F-456-14): pure state, no records at all.

import { DEFAULT_HOLES_LOOK, DEFAULT_LATERALS_LOOK } from '../wells/look';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  activeOf,
  addWorkspace,
  closeWorkspace,
  editLayers,
  initialWorkspaces,
  removeLayers,
  saveWorkspace,
  selectWorkspace,
  setPick,
  UNTITLED,
} from './workspaces';
import type { PickedOther } from '../map/ComingSoonPanel';
import type { PickedWell } from '../wells/WellPanel';

describe('the open workspaces', () => {
  it('start with one untitled workspace, not saved, every layer off (F-468)', () => {
    const s = initialWorkspaces();
    expect(s.list).toHaveLength(1);
    const w = activeOf(s);
    expect(w).toMatchObject({
      name: UNTITLED,
      saved: false,
      wellsOn: false,
      wellsHoles: true,
      wellsLaterals: false,
      wellsPlanned: true,
      wellsShade: true,
      pipesOn: false,
      salesOn: false,
      filters: [],
      picked: null,
      other: null,
    });
    // The Township grid is a map setting, not a workspace's layer (F-468).
    expect(w).not.toHaveProperty('gridOn');
  });

  it('a new one is in force, with every layer off, as the board (F-468)', () => {
    const s = addWorkspace(initialWorkspaces());
    expect(s.list).toHaveLength(2);
    expect(activeOf(s)).toMatchObject({
      id: s.list[1]?.id,
      wellsOn: false,
      filters: [],
      pipesOn: false,
      salesOn: false,
      saved: false,
    });
  });

  it('selects an open workspace; an unknown id changes nothing', () => {
    const s = addWorkspace(initialWorkspaces());
    const first = s.list[0]?.id ?? '';
    expect(selectWorkspace(s, first).active).toBe(first);
    expect(selectWorkspace(s, 'nope')).toBe(s);
  });

  it('closing the one in force hands over to the one before it', () => {
    let s = addWorkspace(addWorkspace(initialWorkspaces()));
    const [a, b, c] = s.list.map((w) => w.id);
    s = selectWorkspace(s, b ?? '');
    s = closeWorkspace(s, b ?? '');
    expect(s.list.map((w) => w.id)).toEqual([a, c]);
    expect(s.active).toBe(a);
  });

  it('closing the first one in force hands over to the next', () => {
    let s = addWorkspace(initialWorkspaces());
    const [a, b] = s.list.map((w) => w.id);
    s = selectWorkspace(s, a ?? '');
    s = closeWorkspace(s, a ?? '');
    expect(s.active).toBe(b);
  });

  it('closing one not in force leaves the one in force', () => {
    let s = addWorkspace(initialWorkspaces());
    const [a, b] = s.list.map((w) => w.id);
    s = closeWorkspace(s, a ?? '');
    expect(s.active).toBe(b);
    expect(s.list).toHaveLength(1);
    expect(closeWorkspace(s, 'nope')).toBe(s);
  });

  it('closing the last one opens a new untitled one, with an id never used before', () => {
    const s0 = initialWorkspaces();
    const first = activeOf(s0).id;
    const s = closeWorkspace(s0, first);
    expect(s.list).toHaveLength(1);
    expect(activeOf(s).id).not.toBe(first);
    expect(activeOf(s)).toMatchObject({
      name: UNTITLED,
      saved: false,
      wellsOn: false,
      pipesOn: false,
      salesOn: false,
    });
  });

  it('ids are never reused after a close and an add', () => {
    let s = addWorkspace(initialWorkspaces());
    const closed = s.list[1]?.id ?? '';
    s = closeWorkspace(s, closed);
    s = addWorkspace(s);
    expect(s.list.map((w) => w.id)).not.toContain(closed);
    expect(new Set(s.list.map((w) => w.id)).size).toBe(s.list.length);
  });

  it('a change to the layers marks only the one in force not saved', () => {
    let s = saveWorkspace(addWorkspace(saveWorkspace(initialWorkspaces())));
    s = editLayers(s, (w) => ({ pipesOn: !w.pipesOn }));
    expect(activeOf(s)).toMatchObject({ pipesOn: true, saved: false });
    expect(s.list[0]?.saved).toBe(true);
  });

  it('how the wells are drawn is kept with the workspace, and a change of it is not saved (F-475-3)', () => {
    let s = saveWorkspace(addWorkspace(saveWorkspace(initialWorkspaces())));
    s = editLayers(s, () => ({ wellsLaterals: true }));
    expect(activeOf(s)).toMatchObject({ wellsLaterals: true, wellsPlanned: true, saved: false });
    expect(s.list[0]).toMatchObject({ wellsHoles: true, wellsLaterals: false, saved: true });
    const saved = saveWorkspace(s);
    expect(activeOf(editLayers(saved, () => ({ wellsPlanned: false })))).toMatchObject({
      wellsPlanned: false,
      saved: false,
    });
    // A label alone is a change too (F-502-2c).
    const labelled = editLayers(saved, () => ({
      wellsLateralsLook: { ...DEFAULT_LATERALS_LOOK, label: 'uwi' },
    }));
    expect(activeOf(labelled).saved).toBe(false);
    // A new workspace starts with the defaults, whatever the one in force chose.
    expect(activeOf(addWorkspace(s))).toMatchObject({
      wellsHoles: true,
      wellsLaterals: false,
      wellsPlanned: true,
    });
  });

  it('the symbols switched off are kept with the workspace, none in a new one; a change is not saved (F-510-3b)', () => {
    const s = saveWorkspace(initialWorkspaces());
    expect(activeOf(s).wellsHiddenSymbols).toEqual([]);
    const off = editLayers(s, () => ({ wellsHiddenSymbols: ['oil'] }));
    expect(activeOf(off)).toMatchObject({ wellsHiddenSymbols: ['oil'], saved: false });
    // The same list again is no change.
    const same = saveWorkspace(off);
    expect(editLayers(same, () => ({ wellsHiddenSymbols: ['oil'] }))).toBe(same);
    expect(activeOf(addWorkspace(off)).wellsHiddenSymbols).toEqual([]);
  });

  it('the bottom holes are off, as a dot, in a new workspace; kept with the workspace, a change unsaved (F-512)', () => {
    const s = saveWorkspace(initialWorkspaces());
    expect(activeOf(s)).toMatchObject({ wellsBottoms: false, wellsBottomsLook: 'dot' });
    const on = editLayers(s, () => ({ wellsBottoms: true, wellsBottomsLook: 'grey' }));
    expect(activeOf(on)).toMatchObject({
      wellsBottoms: true,
      wellsBottomsLook: 'grey',
      saved: false,
    });
    const same = saveWorkspace(on);
    expect(editLayers(same, () => ({ wellsBottomsLook: 'grey' }))).toBe(same);
    expect(activeOf(editLayers(same, () => ({ wellsBottomsLook: 'small' }))).saved).toBe(false);
    expect(activeOf(addWorkspace(on))).toMatchObject({
      wellsBottoms: false,
      wellsBottomsLook: 'dot',
    });
  });

  it('the shading when zoomed out is on in a new workspace, kept with its workspace, a change unsaved (F-475-4)', () => {
    let s = saveWorkspace(addWorkspace(saveWorkspace(initialWorkspaces())));
    expect(activeOf(s)).toMatchObject({ wellsShade: true, saved: true });
    s = editLayers(s, () => ({ wellsShade: false }));
    expect(activeOf(s)).toMatchObject({ wellsShade: false, saved: false });
    expect(s.list[0]).toMatchObject({ wellsShade: true });
    expect(activeOf(addWorkspace(s))).toMatchObject({ wellsShade: true });
  });

  it('a change that changes nothing keeps it saved', () => {
    const s = saveWorkspace(initialWorkspaces());
    expect(editLayers(s, (w) => ({ wellsOn: w.wellsOn }))).toBe(s);
  });

  it('a pick is kept with the workspace and leaves it saved', () => {
    let s = saveWorkspace(initialWorkspaces());
    const other = {
      key: 'segment:1',
      kind: 'Pipeline segment',
      title: 'Made-up line',
      dates: [],
      note: null,
      madeUp: true,
      closeLabel: 'Close the segment',
    };
    s = setPick(s, { other });
    expect(activeOf(s)).toMatchObject({ saved: true, other });
    s = addWorkspace(s);
    expect(activeOf(s).other).toBeNull();
    s = selectWorkspace(s, s.list[0]?.id ?? '');
    expect(activeOf(s).other).toBe(other);
  });

  it('Save marks the one in force saved and records the first Save of the page', () => {
    const s0 = initialWorkspaces();
    expect(s0.savedOnce).toBe(false);
    const s = saveWorkspace(s0);
    expect(activeOf(s).saved).toBe(true);
    expect(s.savedOnce).toBe(true);
  });
});

describe('adding a layer (F-481-1)', () => {
  it('a new workspace starts with no layer in its column', () => {
    expect(activeOf(initialWorkspaces()).column).toEqual([]);
    expect(activeOf(addWorkspace(initialWorkspaces())).column).toEqual([]);
  });

  it('puts the layer in the column, on, with its starting settings, and marks it not saved', () => {
    let s = saveWorkspace(initialWorkspaces());
    s = addLayer(s, 'forms');
    expect(activeOf(s)).toMatchObject({
      formsOn: true,
      formsShown: ['duvernay'],
      formsZones: true,
      saved: false,
      column: [{ kind: 'layer', key: 'forms' }],
    });
    s = addLayer(s, 'wells');
    expect(activeOf(s)).toMatchObject({
      wellsOn: true,
      filters: [],
      wellsHoles: true,
      wellsLaterals: false,
    });
    expect(activeOf(s).column.map((n) => (n.kind === 'layer' ? n.key : n.id))).toEqual([
      'wells',
      'forms',
    ]);
  });

  it('a layer in the column already changes nothing, its settings kept', () => {
    let s = addLayer(initialWorkspaces(), 'pipes');
    s = editLayers(s, () => ({ pipesOn: false }));
    s = saveWorkspace(s);
    expect(addLayer(s, 'pipes')).toBe(s);
  });
});

describe('removing a layer (F-496)', () => {
  const keys = (s: ReturnType<typeof initialWorkspaces>) =>
    activeOf(s).column.map((n) => (n.kind === 'layer' ? n.key : n.id));
  const segment = { key: 'segment:1', kind: 'Pipeline segment' } as unknown as PickedOther;
  const well = { row: { uwi: 'made-up' } } as unknown as PickedWell;

  it('takes the layer out, its eye off and its settings back to the start, and marks it not saved', () => {
    let s = addLayer(addLayer(initialWorkspaces(), 'forms'), 'wells');
    s = editLayers(s, () => ({
      filters: [{ kind: 'operator', values: ['Made-up Energy'] }] as never,
      wellsLaterals: true,
      wellsShade: false,
      wellsHolesLook: { ...DEFAULT_HOLES_LOOK, colour: 'one', one: 'teal', label: 'name' },
      wellsLateralsLook: { ...DEFAULT_LATERALS_LOOK, auto: false, size: 5, opacity: 40 },
    }));
    s = saveWorkspace(s);
    s = removeLayers(s, ['wells']);
    expect(keys(s)).toEqual(['forms']);
    expect(activeOf(s)).toMatchObject({
      wellsOn: false,
      filters: [],
      wellsHoles: true,
      wellsLaterals: false,
      wellsShade: true,
      formsOn: true,
      saved: false,
    });
    // Added back, it starts fresh (the owner, 2026-12-08), its looks and labels too
    // (F-502-2b-D1-03, F-502-2c).
    s = addLayer(s, 'wells');
    expect(activeOf(s)).toMatchObject({
      wellsOn: true,
      filters: [],
      wellsHoles: true,
      wellsLaterals: false,
      wellsHolesLook: DEFAULT_HOLES_LOOK,
      wellsLateralsLook: DEFAULT_LATERALS_LOOK,
    });
  });

  it('the pipelines’ kinds switched off: a change to save; gone with the layer, fresh when added back (F-515-D1-04)', () => {
    let s = saveWorkspace(addLayer(initialWorkspaces(), 'pipes'));
    expect(activeOf(s).pipesHiddenKinds).toEqual([]);
    s = editLayers(s, () => ({ pipesHiddenKinds: ['gas', 'none'] }));
    expect(activeOf(s)).toMatchObject({ pipesHiddenKinds: ['gas', 'none'], saved: false });
    s = saveWorkspace(s);
    // The same kinds again is no change.
    expect(editLayers(s, () => ({ pipesHiddenKinds: ['gas', 'none'] }))).toBe(s);
    s = removeLayers(s, ['pipes']);
    expect(activeOf(s)).toMatchObject({ pipesOn: false, pipesHiddenKinds: [] });
    s = addLayer(s, 'pipes');
    expect(activeOf(s)).toMatchObject({ pipesOn: true, pipesHiddenKinds: [] });
  });

  it('the pipelines’ filters and colouring: a change to save; fresh when removed and added back (F-515-2)', () => {
    let s = saveWorkspace(addLayer(initialWorkspaces(), 'pipes'));
    expect(activeOf(s)).toMatchObject({
      pipesFilters: { statuses: ['Operating'], minSize: 0, licensee: '' },
      pipesColourBy: 'carries',
    });
    const filters = {
      statuses: ['Operating', 'unknown'] as const,
      minSize: 219.1 as const,
      licensee: 'x',
    };
    s = editLayers(s, () => ({ pipesFilters: { ...filters, statuses: [...filters.statuses] } }));
    expect(activeOf(s).saved).toBe(false);
    s = saveWorkspace(s);
    // The same filters, as a new object, is no change.
    expect(
      editLayers(s, () => ({ pipesFilters: { ...filters, statuses: [...filters.statuses] } })),
    ).toBe(s);
    s = editLayers(s, () => ({ pipesColourBy: 'one' }));
    expect(activeOf(s).saved).toBe(false);
    s = addLayer(removeLayers(s, ['pipes']), 'pipes');
    expect(activeOf(s)).toMatchObject({
      pipesFilters: { statuses: ['Operating'], minSize: 0, licensee: '' },
      pipesColourBy: 'carries',
    });
  });

  it('a layer not in the column changes nothing', () => {
    const s = addLayer(initialWorkspaces(), 'pipes');
    expect(removeLayers(s, ['sales'])).toBe(s);
  });

  it('drops what was picked from a removed layer only', () => {
    let s = addLayer(addLayer(initialWorkspaces(), 'pipes'), 'wells');
    s = setPick(s, { picked: well, other: segment });
    const noPipes = removeLayers(s, ['pipes']);
    expect(activeOf(noPipes)).toMatchObject({ picked: well, other: null });
    const noWells = removeLayers(s, ['wells']);
    expect(activeOf(noWells)).toMatchObject({ picked: null, other: segment });
  });

  it('removes a group with its layers, each back to its start', () => {
    let s = addLayer(addLayer(addLayer(initialWorkspaces(), 'sales'), 'pipes'), 'wells');
    s = editLayers(s, (w) => ({
      column: [
        { kind: 'layer', key: 'wells' },
        {
          kind: 'group',
          id: 'g1',
          name: 'Lines',
          open: true,
          on: false,
          layers: ['pipes', 'sales'],
        },
        ...w.column.filter((n) => n.kind === 'group'),
      ],
    }));
    s = removeLayers(s, [], 'g1');
    expect(keys(s)).toEqual(['wells']);
    expect(activeOf(s)).toMatchObject({ pipesOn: false, salesOn: false, wellsOn: true });
    expect(removeLayers(s, [], 'g1')).toBe(s);
  });

  it('touches only the workspace in force', () => {
    let s = addLayer(initialWorkspaces(), 'pipes');
    s = addLayer(addWorkspace(s), 'pipes');
    s = removeLayers(s, ['pipes']);
    expect(keys(s)).toEqual([]);
    expect(s.list[0]?.column).toEqual([{ kind: 'layer', key: 'pipes' }]);
  });
});
