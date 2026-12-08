// Each well's symbol in the Symbol look (F-510-3a; approved board
// docs/design/console/map-well-symbols-1796764443-c902.dc.html). Pure: a row in, one of fifteen out.
//
// The words are the AER's own descriptions from its "Well Status Code" tables (General Well Data
// file layout, appendices "Fluid" and "Type"), as the loader keeps them. A value matches only as a
// whole, after lower case and with every space removed, so "Shale Gas & Other Sources" and
// "Shale gas&other sources" are one; anything else is not established, and a well whose fields do
// not establish its symbol is "Not classified", never guessed (AGENTS.md, rule 6).
//
// It trusts the production string the loader chose for the well; ties between strings of equal
// rank are the loader's to resolve (F-511) before the symbols show loaded records.

import type { WellRow } from './answer';

/** The fifteen symbols, in the approved legend's order: the legend and the map read this list. */
export const WELL_SYMBOLS = [
  { id: 'oil', label: 'Oil' },
  { id: 'oil-suspended', label: 'Suspended Oil' },
  { id: 'oil-abandoned', label: 'Abandoned Oil' },
  { id: 'gas', label: 'Gas' },
  { id: 'gas-suspended', label: 'Suspended Gas' },
  { id: 'gas-abandoned', label: 'Abandoned Gas' },
  { id: 'injection', label: 'Injection' },
  { id: 'injection-suspended', label: 'Suspended Injection' },
  { id: 'injection-abandoned', label: 'Abandoned Injection' },
  { id: 'source', label: 'Source' },
  { id: 'source-suspended', label: 'Suspended Source' },
  { id: 'source-abandoned', label: 'Abandoned Source' },
  { id: 'dry', label: 'Dry or Abandoned' },
  { id: 'location', label: 'Location' },
  { id: 'unclassified', label: 'Not classified' },
] as const;

export type WellSymbol = (typeof WELL_SYMBOLS)[number]['id'];

type Family = 'oil' | 'gas' | 'injection' | 'source';

/** The key a description is matched on: lower case, every whitespace character removed. */
export function symbolKey(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const key = value.toLowerCase().replace(/\s/g, '');
  return key === '' ? null : key;
}

const keys = (list: readonly string[]) => new Set(list.map((v) => symbolKey(v) ?? ''));

/** Fluids the AER describes as oil. */
export const OIL_FLUIDS = keys(['Crude Oil', 'Oil', 'Crude Bitumen', 'Crude Oil/BIT']);

/** Fluids the AER describes as gas. Condensate, synthetic crude and the liquids are not listed. */
export const GAS_FLUIDS = keys([
  'Gas',
  'Gas-Water',
  'Coalbed Methane-Coals & OTH Lith',
  'Coalbed Methane-Coals Only',
  'Shale Gas & Other Sources',
  'Shale Gas Only',
  'CBM & Shale & Other Sources',
]);

/** Types of a well that puts something into the ground. */
export const INJECTION_TYPES = keys(['Injection', 'Disposal', 'Storage', 'Disposal (CCS)']);

/** The water source well's type. */
export const SOURCE_TYPES = keys(['Source']);

/** Types under which the fluid decides (no type is one of them). Every other type is not established. */
export const FLUID_TYPES = keys(['Cyclical', 'Steam Assis Gravity Drain']);

/** Modes that show the whole wellbore abandoned: 02 Abandoned, 08 Junked & Abandoned, 14 Abandoned & Whipstocked. 03 is one zone only. */
export const WHOLE_WELL_ABANDONED_MODES = new Set(['02', '08', '14']);

type SymbolFields = Pick<WellRow, 'statusClass' | 'statusFluid' | 'statusType' | 'statusMode'>;

/** The AER's code 0, "Not Applicable": no type, the same as none given. */
const NO_TYPE = symbolKey('Not Applicable');

function family(row: SymbolFields): Family | null {
  const written = symbolKey(row.statusType);
  const type = written === NO_TYPE ? null : written;
  if (type !== null && INJECTION_TYPES.has(type)) return 'injection';
  if (type !== null && SOURCE_TYPES.has(type)) return 'source';
  if (type !== null && !FLUID_TYPES.has(type)) return null;
  const fluid = symbolKey(row.statusFluid);
  if (fluid === null) return null;
  if (OIL_FLUIDS.has(fluid)) return 'oil';
  if (GAS_FLUIDS.has(fluid)) return 'gas';
  return null;
}

/**
 * The well's symbol. Dry or Abandoned and Location are never given yet: no field of the answer is
 * positive evidence of either (F-511); a missing value is never evidence.
 */
export function wellSymbol(row: SymbolFields): WellSymbol {
  const f = family(row);
  if (f === null) return 'unclassified';
  switch (row.statusClass) {
    case 'producing':
    case 'awaiting':
    case 'drilling':
    case 'inactive':
      return f;
    case 'suspended':
      return `${f}-suspended`;
    case 'abandoned':
      return typeof row.statusMode === 'string' && WHOLE_WELL_ABANDONED_MODES.has(row.statusMode)
        ? `${f}-abandoned`
        : 'unclassified';
    default:
      return 'unclassified';
  }
}

/** Symbols as a list in the legend's order, each once; anything not a symbol is left out. */
export function orderedSymbols(list: readonly unknown[]): WellSymbol[] {
  return WELL_SYMBOLS.map((s) => s.id).filter((id) => list.includes(id));
}
