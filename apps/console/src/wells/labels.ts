// The wells' labels (F-502-2c): the fields a label may show, carried on each drawn feature as the
// answer gives them, and the property a label reads. A missing value is left out, never replaced:
// a well without it draws no label.

import type { WellRow } from './answer';
import type { WellLabel } from './look';

/** The label's fields on a feature: present only when the well has the value. */
export interface LabelFields {
  lic?: string;
  name?: string;
  op?: string;
}

/** The feature's property each label reads; None reads none. */
export const LABEL_PROPERTY: Record<WellLabel, 'uwi' | keyof LabelFields | null> = {
  none: null,
  uwi: 'uwi',
  licence: 'lic',
  name: 'name',
  operator: 'op',
};

const given = (v: string | null | undefined): v is string => typeof v === 'string' && v !== '';

/** The row's label fields, exactly as the answer gives them; a null or empty one is left out. */
export function labelFields(w: WellRow): LabelFields {
  const out: LabelFields = {};
  if (given(w.licenceNumber)) out.lic = w.licenceNumber;
  if (given(w.wellName)) out.name = w.wellName;
  if (given(w.licensee)) out.op = w.licensee;
  return out;
}

/** The label's text: the chosen field, or nothing where the well has none (no symbol is drawn). */
export function labelText(label: WellLabel): unknown {
  const key = LABEL_PROPERTY[label];
  return key === null ? '' : ['coalesce', ['get', key], ''];
}
