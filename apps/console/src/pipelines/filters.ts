// The Pipelines layer's filters (F-515-2; the board "Pipelines: the old map's look"): the statuses
// shown, the smallest size and a licensee's name. Applied to the lines loaded for the view: a line
// that fails them is neither drawn nor found, nor counted. A value the file does not give is never
// taken for one it gives (rule 6): a status not given is its own class, ticked or not; a line with
// no size passes only "Any size"; a line with no licensee passes only an empty search.

import { diameterOf, STATUS_CLASSES, statusClassOf, type PipelineStatusClass } from './kinds';
import type { PipelineLine } from './lines';

/** The smallest sizes offered: the outside diameters (mm) the old map's classes start at. */
export const SIZE_FLOORS = [
  { mm: 0, name: 'Any size' },
  { mm: 114.3, name: '114.3 mm (4-inch)' },
  { mm: 219.1, name: '219.1 mm (8-inch)' },
  { mm: 323.9, name: '323.9 mm (12-inch)' },
  { mm: 508, name: '508 mm (20-inch)' },
] as const;
export type SizeFloor = (typeof SIZE_FLOORS)[number]['mm'];

/** The longest licensee search kept. */
export const LICENSEE_MAX = 100;

export interface PipelineFilters {
  /** The status classes shown, in the legend's order. */
  statuses: readonly PipelineStatusClass[];
  minSize: SizeFloor;
  licensee: string;
}

/** The layer's start: operating lines only, as the old map started; any size; any licensee. */
export const START_FILTERS: PipelineFilters = { statuses: ['Operating'], minSize: 0, licensee: '' };

/** How the lines are coloured: by what each carries, or all in the layer's one colour. */
export type PipelineColourBy = 'carries' | 'one';

export function sameFilters(a: PipelineFilters, b: PipelineFilters): boolean {
  return (
    a.minSize === b.minSize &&
    a.licensee === b.licensee &&
    a.statuses.length === b.statuses.length &&
    a.statuses.every((s, i) => b.statuses[i] === s)
  );
}

/** The statuses with one switched, kept in the legend's order. */
export function withStatus(
  statuses: readonly PipelineStatusClass[],
  status: PipelineStatusClass,
  on: boolean,
): PipelineStatusClass[] {
  return STATUS_CLASSES.filter((s) => (s === status ? on : statuses.includes(s)));
}

export function passesStatus(line: PipelineLine, f: PipelineFilters): boolean {
  return f.statuses.includes(statusClassOf(line.status));
}

export function passesSize(line: PipelineLine, f: PipelineFilters): boolean {
  if (f.minSize === 0) return true;
  const mm = diameterOf(line.diameterMm);
  return mm !== null && mm >= f.minSize;
}

export function passesLicensee(line: PipelineLine, f: PipelineFilters): boolean {
  const q = f.licensee.trim().toLocaleLowerCase();
  if (q === '') return true;
  return [line.licensee?.name, line.licensee?.code].some(
    (w) => typeof w === 'string' && w.toLocaleLowerCase().includes(q),
  );
}

export function passes(line: PipelineLine, f: PipelineFilters): boolean {
  return passesStatus(line, f) && passesSize(line, f) && passesLicensee(line, f);
}
