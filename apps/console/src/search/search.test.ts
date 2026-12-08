import { describe, expect, it } from 'vitest';

import type { WellRow } from '../wells/answer';
import { QUERY_MAX } from '../wells/table';
import { hiddenWhy, OPERATORS_SHOWN, rank, search, WELLS_SHOWN } from './search';

// Made-up wells only: section 00, meridian W0, licences beginning with X.
const well = (n: number, over: Partial<WellRow> = {}): WellRow => ({
  uwi: `100/00-00-${String(n).padStart(3, '0')}-01W0/00`,
  licenceNumber: `X${String(10_000 + n).padStart(6, '0')}`,
  wellName: `Made-up ${String(n).padStart(3, '0')}`,
  licensee: 'Example Energy Ltd.',
  statusClass: 'producing',
  spudDate: '2020-05-01',
  totalDepthM: 1500,
  surface: [-114, 53],
  path: null,
  fieldName: null,
  poolName: null,
  bottom: null,
  plannedBottom: null,
  poolCode: null,
  ...over,
});

describe('rank', () => {
  it('is 0 for the whole text, 1 for its start, 2 inside it, null otherwise', () => {
    expect(rank('Demo Oil Ltd.', 'demo oil ltd.')).toBe(0);
    expect(rank('Demo Oil Ltd.', 'demo')).toBe(1);
    expect(rank('Demo Oil Ltd.', 'oil')).toBe(2);
    expect(rank('Demo Oil Ltd.', 'gas')).toBeNull();
    expect(rank(null, 'demo')).toBeNull();
    expect(rank('Demo', '')).toBeNull();
  });
});

describe('search (F-456-9)', () => {
  it('finds nothing for an empty or blank query', () => {
    expect(search([well(1)], '')).toEqual({
      wells: [],
      wellTotal: 0,
      operators: [],
      operatorTotal: 0,
    });
    expect(search([well(1)], '   ').wellTotal).toBe(0);
  });

  it('finds a well by its UWI, its licence or its name, in any case and with spaces around', () => {
    const w = well(7);
    expect(search([w], '100/00-00-007').wells).toEqual([w]);
    expect(search([w], '  x010007 ').wells).toEqual([w]);
    expect(search([w], 'MADE-UP 007').wells).toEqual([w]);
  });

  it('compares as NFKC, as the table does', () => {
    const w = well(1, { wellName: 'Made-up ﬁeld 001' });
    expect(search([w], 'field').wells).toEqual([w]);
  });

  it('never makes a well a result by its operator: the operator is its own result', () => {
    const r = search([well(1, { licensee: 'Demo Oil Ltd.' })], 'demo');
    expect(r.wells).toEqual([]);
    expect(r.operators).toEqual([{ name: 'Demo Oil Ltd.', wells: 1 }]);
  });

  it('lists the whole match, then a start, then inside, ties by UWI', () => {
    const inside = well(1, { wellName: 'Alder X010003 side' });
    const start = well(2, { wellName: 'X010003 east' });
    const whole = well(3);
    const r = search([inside, start, whole], 'X010003');
    expect(r.wells.map((w) => w.uwi)).toEqual([whole.uwi, start.uwi, inside.uwi]);
  });

  it('lists at most the cap and says the total', () => {
    const wells = Array.from({ length: 20 }, (_, i) => well(i + 1));
    const r = search(wells, 'made-up');
    expect(r.wells).toHaveLength(WELLS_SHOWN);
    expect(r.wellTotal).toBe(20);
    expect(r.wells[0]?.uwi).toBe(wells[0]?.uwi);
  });

  it('counts an operator’s wells over the whole layer, not only the wells found', () => {
    const r = search(
      [well(1, { licensee: 'Demo Oil Ltd.' }), well(2, { licensee: 'Demo Oil Ltd.' }), well(3)],
      'demo oil',
    );
    expect(r.operators).toEqual([{ name: 'Demo Oil Ltd.', wells: 2 }]);
    expect(r.operatorTotal).toBe(1);
  });

  it('lists at most the cap of operators, by name, and never a well with no operator named', () => {
    const names = Array.from({ length: 7 }, (_, i) => `Mock Operator ${String(7 - i)} Ltd.`);
    const r = search(
      [...names.map((licensee, i) => well(i + 1, { licensee })), well(9, { licensee: null })],
      'mock operator',
    );
    expect(r.operators.map((o) => o.name)).toEqual([...names].sort().slice(0, OPERATORS_SHOWN));
    expect(r.operatorTotal).toBe(7);
  });

  it('leaves out wells the layer cannot draw, as the table and the map do', () => {
    const r = search(
      [well(1, { surface: null }), well(2, { licensee: 'Demo Oil Ltd.', surface: null })],
      'made-up',
    );
    expect(r.wellTotal).toBe(0);
    expect(
      search([well(2, { licensee: 'Demo Oil Ltd.', surface: null })], 'demo').operators,
    ).toEqual([]);
  });

  it('reads at most the box’s longest query', () => {
    const w = well(1);
    expect(search([w], 'm'.repeat(QUERY_MAX) + 'made-up').wellTotal).toBe(0);
    expect(search([w], 'made-up' + 'x'.repeat(QUERY_MAX)).wellTotal).toBe(0);
    expect(search([w], 'Made-up 001'.padEnd(QUERY_MAX + 5, ' ')).wellTotal).toBe(1);
  });
});

describe('hiddenWhy (F-456-9-D1-02)', () => {
  const w = well(1, { licensee: 'Demo Oil Ltd.' });
  it('says the map cannot be shown, before anything else', () => {
    expect(hiddenWhy(w, [], false, true)).toBe('The map cannot be shown');
  });
  it('says the layer is off, before any filter', () => {
    expect(
      hiddenWhy(w, [{ kind: 'operator', values: ['Mock Exploration Ltd.'] }], false, false),
    ).toBe('The Wells layer is off');
  });
  it('names the group hiding the layer, its own eye on (F-495-D1-02)', () => {
    expect(hiddenWhy(w, [], false, false, 'Land and lines')).toBe(
      'Hidden with the group Land and lines',
    );
  });
  it('says a filter leaves it out, and nothing when it is drawn', () => {
    expect(
      hiddenWhy(w, [{ kind: 'operator', values: ['Mock Exploration Ltd.'] }], true, false),
    ).toBe('Hidden by the layer’s filters');
    expect(hiddenWhy(w, [{ kind: 'operator', values: ['Demo Oil Ltd.'] }], true, false)).toBeNull();
    expect(hiddenWhy(w, [], true, false)).toBeNull();
  });
  it('puts a well the limit to a formation hides down to them, never to a filter the person did not set (F-475-5b)', () => {
    const limit = {
      kind: 'limit' as const,
      parts: [{ formation: 'duvernay', outline: null, pools: ['7:1001'], zones: null }],
    };
    expect(hiddenWhy(w, [limit], true, false)).toBe(
      'Hidden by the limit to a formation under Formations',
    );
    expect(
      hiddenWhy(w, [{ kind: 'operator', values: ['Mock Exploration Ltd.'] }, limit], true, false),
    ).toBe('Hidden by the layer’s filters');
  });
});
