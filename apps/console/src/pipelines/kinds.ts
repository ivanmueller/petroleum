// What the map draws a pipeline by (F-515; the old map, apps/web/src/lib/pipelinesMap.ts, with the
// missing values put right, the owner's answer 3): its kind, from what it carries; its status's
// class and strength; its size's class. A value the file does not give is never drawn as a real
// one: no substance is "Not stated", not "Other"; no status, or a word that is not one of the five,
// is "Status not given", drawn dotted rather than as abandoned; no size is the thinnest width, and
// said so in the panel.

import { PIPELINE_STATUSES, PIPELINE_SUBSTANCES, pipelineSubstanceOf } from '@grain/domain';

/** The eight kinds, in the column's and the legend's order. */
export const PIPELINE_KINDS = [
  ...PIPELINE_SUBSTANCES.map((s) => ({ key: s.key, name: s.name })),
  { key: 'none', name: 'Not stated' },
] as const;
export type PipelineKind = (typeof PIPELINE_KINDS)[number]['key'];

const KIND_KEYS = new Set<string>(PIPELINE_KINDS.map((k) => k.key));

/** Whether a value (a saved workspace's, say) names a kind. */
export function isPipelineKind(v: unknown): v is PipelineKind {
  return typeof v === 'string' && KIND_KEYS.has(v);
}

/** A line's kind: blank or missing is Not stated; any other word its group, Other if none. */
export function kindOf(substance: string | null): PipelineKind {
  if (substance === null || substance.trim() === '') return 'none';
  return pipelineSubstanceOf(substance);
}

export type PipelineStatusClass = (typeof PIPELINE_STATUSES)[number] | 'unknown';

/** A line's status's class: one of the five as the file words them, else unknown. */
export function statusClassOf(status: string | null): PipelineStatusClass {
  return (PIPELINE_STATUSES as readonly string[]).includes(status ?? '')
    ? (status as PipelineStatusClass)
    : 'unknown';
}

/** How each class is drawn: its strength (an opacity factor) and its dashes. */
export const STATUS_LOOK: Record<
  PipelineStatusClass,
  { strength: number; dash: 'solid' | 'dashed' | 'dotted'; name: string }
> = {
  Operating: { strength: 1, dash: 'solid', name: 'Operating' },
  Permitted: { strength: 1, dash: 'dashed', name: 'Permitted, dashed' },
  Discontinued: { strength: 0.5, dash: 'solid', name: 'Discontinued, faint' },
  Abandoned: { strength: 0.25, dash: 'solid', name: 'Abandoned, fainter' },
  Removed: { strength: 0.25, dash: 'solid', name: 'Removed, fainter' },
  unknown: { strength: 0.5, dash: 'dotted', name: 'Status not given, dotted' },
};

/** The status classes in the legend's order. */
export const STATUS_CLASSES: readonly PipelineStatusClass[] = [...PIPELINE_STATUSES, 'unknown'];

/** A diameter the map can use: a finite number above 0, else null (not given). */
export function diameterOf(mm: unknown): number | null {
  return typeof mm === 'number' && Number.isFinite(mm) && mm > 0 ? mm : null;
}

/** The size classes, largest first: 20-inch and up, 8-inch and up, 4-inch and up, smaller. */
export type SizeClass = 0 | 1 | 2 | 3;

/** A line's size class; not given is the smallest, the thinnest line. */
export function sizeClassOf(mm: number | null): SizeClass {
  if (mm === null) return 3;
  return mm >= 508 ? 0 : mm >= 219.1 ? 1 : mm >= 114.3 ? 2 : 3;
}

/** A pipe's outside diameter and its nominal size (the standard schedule, ASME B36.10M). */
const NOMINAL: Readonly<Record<string, string>> = {
  '21.3': '½',
  '26.7': '¾',
  '33.4': '1',
  '42.2': '1¼',
  '48.3': '1½',
  '60.3': '2',
  '73': '2½',
  '88.9': '3',
  '101.6': '3½',
  '114.3': '4',
  '141.3': '5',
  '168.3': '6',
  '219.1': '8',
  '273.1': '10',
  '323.9': '12',
  '355.6': '14',
  '406.4': '16',
  '457': '18',
  '508': '20',
  '559': '22',
  '610': '24',
  '660': '26',
  '711': '28',
  '762': '30',
  '813': '32',
  '864': '34',
  '914': '36',
  '1067': '42',
  '1219': '48',
};

/** "323.9 mm (12-inch)", "300 mm" when it has no nominal size, "Size not given" when missing. */
export function sizeText(mm: number | null): string {
  if (mm === null) return 'Size not given';
  const nominal = NOMINAL[String(mm)];
  return nominal === undefined ? `${String(mm)} mm` : `${String(mm)} mm (${nominal}-inch)`;
}
