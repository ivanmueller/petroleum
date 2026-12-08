// The column with the four layers' rows, each off: the start a new workspace had before "Add a
// layer" (F-481-1), given to the tests that try a layer's row without adding it first.

import type { Column } from '../layers/column';

export const FOUR_ROWS: Column = [
  { kind: 'layer', key: 'wells' },
  { kind: 'layer', key: 'pipes' },
  { kind: 'layer', key: 'forms' },
  { kind: 'layer', key: 'sales' },
];
