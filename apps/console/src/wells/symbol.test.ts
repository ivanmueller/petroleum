import { describe, expect, it } from 'vitest';

import type { St37StatusClass } from '@grain/domain';

import { MADE_UP_WELLS } from './madeUp';
import {
  FLUID_TYPES,
  GAS_FLUIDS,
  INJECTION_TYPES,
  OIL_FLUIDS,
  SOURCE_TYPES,
  WELL_SYMBOLS,
  orderedSymbols,
  symbolKey,
  wellSymbol,
  type WellSymbol,
} from './symbol';

const row = (
  statusClass: St37StatusClass,
  statusFluid: string | null,
  statusType: string | null = null,
  statusMode: string | null = null,
) => ({ statusClass, statusFluid, statusType, statusMode });

// Every description of the AER's "Well Status Code" Fluid and Type tables (General Well Data file
// layout), and what the Symbol look makes of it on its own (no type, producing; or as the type).
const FLUIDS: readonly [string, 'oil' | 'gas' | null][] = [
  ['Not Applicable', null],
  ['Crude Oil', 'oil'],
  ['Gas', 'gas'],
  ['Oil', 'oil'],
  ['Gas-Water', 'gas'],
  ['Undesignated', null],
  ['Water', null],
  ['Brine (Flow, Pump)', null],
  ['Waste', null],
  ['Solvent', null],
  ['Steam', null],
  ['Air', null],
  ['Synthetic Crude', null],
  ['Carbon Dioxide', null],
  ['Polymer', null],
  ['Nitrogen', null],
  ['Liquid Petroleum Gas', null],
  ['Crude Bitumen', 'oil'],
  ['Condensate', null],
  ['Oxygen', null],
  ['Acid Gas', null],
  ['Coalbed Methane-Coals & OTH Lith', 'gas'],
  ['Coalbed Methane-Coals Only', 'gas'],
  ['Shale Gas & Other Sources', 'gas'],
  ['Shale Gas Only', 'gas'],
  ['CBM & Shale & Other Sources', 'gas'],
  ['Helium', null],
  ['Anhydrous Ammonia', null],
  ['Crude Oil/BIT', 'oil'],
  ['Naphtha', null],
  ['Propane', null],
  ['Butanes', null],
  ['Ethane', null],
  ['Ethane Plus', null],
  ['Pentanes Plus', null],
  ['Diesel Oil', null],
  ['Alkaline Water', null],
  ['Micellar', null],
  ['Skim Oil', null],
  ['Skim Emulsion', null],
  ['Ammonium Nitrate', null],
  ['Source Water', null],
  ['Sand', null],
  ['Entrained Gas', null],
  ['Working Fluid', null],
  ['Brine Hosted', null],
  ['Miscellaneous', null],
];

const TYPES: readonly [string, 'injection' | 'source' | 'fluid' | null][] = [
  ['Not Applicable', 'fluid'],
  ['Reproducer', null],
  ['Storage', 'injection'],
  ['Injection', 'injection'],
  ['Disposal', 'injection'],
  ['Observation', null],
  ['Training', null],
  ['Experimental', null],
  ['Farm', null],
  ['Industrial', null],
  ['Cyclical', 'fluid'],
  ['Source', 'source'],
  ['Steam Assis Gravity Drain', 'fluid'],
  ['Linked to a Cavern', null],
  ['Geothermal Open-Loop Production', null],
  ['Geothermal Open-Loop Injection', null],
  ['Geothermal Closed-Loop Single', null],
  ['Geothermal Closed-Loop In-Multi', null],
  ['Geothermal Closed-Loop Out-Multi', null],
  ['Geothermal Other', null],
  ['Geothermal Observation', null],
  ['Minerals Production', null],
  ['Minerals Injection', null],
  ['Minerals Observation', null],
  ['Minerals Evaluation', null],
  ['Minerals Other', null],
  ['Disposal (CCS)', 'injection'],
];

describe('the list of symbols', () => {
  it('holds the fifteen of the approved legend, in its order, each once', () => {
    expect(WELL_SYMBOLS.map((s) => s.label)).toEqual([
      'Oil',
      'Suspended Oil',
      'Abandoned Oil',
      'Gas',
      'Suspended Gas',
      'Abandoned Gas',
      'Injection',
      'Suspended Injection',
      'Abandoned Injection',
      'Source',
      'Suspended Source',
      'Abandoned Source',
      'Dry or Abandoned',
      'Location',
      'Not classified',
    ]);
    expect(new Set(WELL_SYMBOLS.map((s) => s.id)).size).toBe(15);
  });
});

describe('symbolKey', () => {
  it('matches case and spacing variants of one description', () => {
    expect(symbolKey('Shale Gas & Other Sources')).toBe(symbolKey('Shale gas&other sources'));
    expect(symbolKey(' CRUDE OIL ')).toBe('crudeoil');
    expect(symbolKey('Crude\toil')).toBe('crudeoil');
  });

  it('reads null, absent and empty as not established', () => {
    expect(symbolKey(null)).toBeNull();
    expect(symbolKey(undefined)).toBeNull();
    expect(symbolKey('   ')).toBeNull();
  });
});

describe('the AER tables, every description', () => {
  it.each(FLUIDS)('fluid %s', (fluid, expected) => {
    expect(wellSymbol(row('producing', fluid))).toBe(expected ?? 'unclassified');
    // The same words as the loader keeps them: sentence case.
    const sentence = fluid.charAt(0) + fluid.slice(1).toLowerCase();
    expect(wellSymbol(row('producing', sentence))).toBe(expected ?? 'unclassified');
  });

  it.each(TYPES)('type %s', (type, expected) => {
    const got = wellSymbol(row('producing', 'Crude oil', type));
    expect(got).toBe(expected === 'fluid' ? 'oil' : (expected ?? 'unclassified'));
  });

  it('lists only descriptions of the tables', () => {
    const fluids = new Set(FLUIDS.map(([f]) => symbolKey(f)));
    const types = new Set(TYPES.map(([t]) => symbolKey(t)));
    for (const k of [...OIL_FLUIDS, ...GAS_FLUIDS]) expect(fluids.has(k)).toBe(true);
    for (const k of [...INJECTION_TYPES, ...SOURCE_TYPES, ...FLUID_TYPES])
      expect(types.has(k)).toBe(true);
  });
});

describe('wellSymbol', () => {
  it('gives each family its symbol in each state', () => {
    const cases: [ReturnType<typeof row>, WellSymbol][] = [
      [row('producing', 'Crude oil'), 'oil'],
      [row('awaiting', 'Crude oil'), 'oil'],
      [row('drilling', 'Gas'), 'gas'],
      [row('inactive', 'Gas'), 'gas'],
      [row('suspended', 'Crude oil', null, '01'), 'oil-suspended'],
      [row('abandoned', 'Crude oil', null, '02'), 'oil-abandoned'],
      [row('suspended', 'Gas'), 'gas-suspended'],
      [row('abandoned', 'Gas', null, '08'), 'gas-abandoned'],
      [row('producing', 'Water', 'Injection'), 'injection'],
      [row('suspended', 'Water', 'Disposal'), 'injection-suspended'],
      [row('abandoned', 'Water', 'Storage', '14'), 'injection-abandoned'],
      [row('producing', 'Water', 'Source'), 'source'],
      [row('suspended', 'Water', 'Source'), 'source-suspended'],
      [row('abandoned', 'Water', 'Source', '02'), 'source-abandoned'],
    ];
    for (const [r, s] of cases) expect(wellSymbol(r)).toBe(s);
  });

  it('reads the type "Not Applicable" as no type, so the fluid decides (F-510-3a-R1-01)', () => {
    // As the loader's own made-up string writes it: crude oil, pumping, type Not Applicable.
    expect(wellSymbol(row('producing', 'CRUDE OIL', 'Not Applicable', '11'))).toBe('oil');
    expect(wellSymbol(row('suspended', 'Gas', 'NOT APPLICABLE', '01'))).toBe('gas-suspended');
    expect(wellSymbol(row('producing', 'Water', 'Not Applicable'))).toBe('unclassified');
  });

  it('lets the type decide over the fluid', () => {
    expect(wellSymbol(row('producing', 'Gas', 'Injection'))).toBe('injection');
    expect(wellSymbol(row('producing', 'Crude oil', 'Source'))).toBe('source');
    expect(wellSymbol(row('producing', 'Gas', 'Observation'))).toBe('unclassified');
  });

  it('never matches part of a description', () => {
    expect(wellSymbol(row('producing', 'Gas plant'))).toBe('unclassified');
    expect(wellSymbol(row('producing', 'Crude oil x'))).toBe('unclassified');
    expect(wellSymbol(row('producing', 'Oi'))).toBe('unclassified');
    expect(wellSymbol(row('producing', 'Crude oil', 'Injection well'))).toBe('unclassified');
  });

  it('gives an Abandoned symbol only when the mode shows the whole well abandoned', () => {
    for (const mode of ['02', '08', '14'])
      expect(wellSymbol(row('abandoned', 'Gas', null, mode))).toBe('gas-abandoned');
    // 03 is one zone abandoned; 04 abandoned and re-entered; a missing mode shows nothing.
    for (const mode of ['03', '04', '', null])
      expect(wellSymbol(row('abandoned', 'Gas', null, mode))).toBe('unclassified');
    expect(wellSymbol({ statusClass: 'abandoned', statusFluid: 'Gas' })).toBe('unclassified');
  });

  it('never gives Dry or Abandoned or Location (no positive field yet, F-511)', () => {
    expect(wellSymbol(row('abandoned', null, null, '02'))).toBe('unclassified');
    expect(wellSymbol(row('abandoned', null, null, null))).toBe('unclassified');
    expect(wellSymbol(row('licensed', null))).toBe('unclassified');
    expect(wellSymbol(row('licensed', 'Crude oil'))).toBe('unclassified');
  });

  it('reads a row with none of the three fields as not classified', () => {
    expect(wellSymbol({ statusClass: 'producing' })).toBe('unclassified');
  });
});

describe('the made-up wells', () => {
  it('show every symbol the rule can give, and some not classified', () => {
    const got = new Set(MADE_UP_WELLS.map((w) => wellSymbol(w)));
    for (const s of WELL_SYMBOLS) {
      if (s.id === 'dry' || s.id === 'location') expect(got.has(s.id)).toBe(false);
      else expect(got.has(s.id)).toBe(true);
    }
  });

  it('give a licensed well no string, and every other a mode', () => {
    for (const w of MADE_UP_WELLS) {
      if (w.statusClass === 'licensed') {
        expect([w.statusFluid, w.statusType, w.statusMode]).toEqual([null, null, null]);
      } else {
        expect(w.statusMode).toMatch(/^\d{2}$/);
      }
    }
  });
});

describe('orderedSymbols (F-510-3b)', () => {
  it('keeps the symbols once each, in the legend’s order, and nothing else', () => {
    expect(orderedSymbols(['unclassified', 'oil', 'oil', 'not-a-symbol', 3, null])).toEqual([
      'oil',
      'unclassified',
    ]);
    expect(orderedSymbols([])).toEqual([]);
  });
});
