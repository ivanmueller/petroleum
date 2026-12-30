// The conditions a sale's notice puts on a parcel's surface, as the page says them (F-555): those
// of the same words and the same line on the surface are one, the hardest first. The words are the
// notice's, put in sentence case; the source shows them as published.

import { landKeyPart, landKeyText, surfaceAccess } from '@grain/domain';

import type { Condition } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import { count } from '../home/model';

export type Surface = ReturnType<typeof surfaceAccess>;
export interface ConditionRow {
  /** Its first sentence, in a few words, and the rest; null when the notice explains nothing. */
  name: string | null;
  more: string | null;
  surface: Surface;
  /** What the surface comes to, in the page's words. */
  means: string;
  codes: string[];
  /** How much of the parcel it covers. */
  covers: string;
}

const MEANS = {
  closed: 'No surface access',
  limited: 'Access with limits',
  undecided: 'Access not decided yet',
  unaffected: 'Access not affected',
} as const;
const ORDER: readonly Surface[] = ['closed', 'limited', 'undecided', null, 'unaffected'];

const KEPT = ['AER', 'ESRD', 'SAR', 'IL'];
const NAMES =
  /\b(alberta|crown|january|february|march|april|may(?= \d)|june|july|august|september|october|november|december)\b/g;
/** Published in capitals: read as a sentence. Words that already have small letters are left. */
export function sentence(words: string): string {
  if (/[a-z]/.test(words.replace(/\S*(?:www\.|https?:)\S*|\d(?:st|nd|rd|th)/g, ''))) return words;
  const low = words
    .replace(/\S+/g, (w) =>
      /www\.|https?:/i.test(w) || KEPT.includes(w.replace(/[^A-Z]/g, '')) ? w : w.toLowerCase(),
    )
    .replace(NAMES, (m) => m.charAt(0).toUpperCase() + m.slice(1));
  return low.charAt(0).toUpperCase() + low.slice(1);
}

const OPENING = /^ALL LAND\(S\) (?:IS\/ARE (?:WITHIN (?:AN? |THE )?)?)?/i;
function nameOf(says: string): { name: string; more: string | null } {
  const first = /^.*?[.](?= |$)/.exec(says)?.[0] ?? says;
  const more = says.slice(first.length).trim();
  return {
    name: sentence(first.replace(OPENING, '').replace(/\.$/, '')),
    more:
      more === ''
        ? null
        : more
            .split(/(?<=\.) /)
            .map(sentence)
            .join(' '),
  };
}

const sectionOf = (key: string) => key.slice(0, 8);
const keysOf = (parcel: SaleParcel) => [
  ...new Set(parcel.land.split(' ').filter((key) => key !== '')),
];

const EIGHTHS = 8;
/**
 * A key's land in sixty-fourths of its section, the quarters of a legal subdivision, so that a section
 * and its four quarters are the same land. A key not in the notices' form is only itself.
 */
function squaresOf(key: string): string[] {
  const part = landKeyPart(key);
  if (!part) return [key];
  const [west, south, east, north] = part.rect.map((n) => Math.round(n * EIGHTHS)) as [
    number,
    number,
    number,
    number,
  ];
  const squares: string[] = [];
  for (let x = west; x < east; x += 1)
    for (let y = south; y < north; y += 1)
      squares.push(`${sectionOf(key)}:${String(x)}:${String(y)}`);
  return squares;
}

/** How much of the parcel some land of it is: "All of it", "1 of 4 sections", "Part of 2 of 4 …". */
export function coverText(parcel: SaleParcel, land: readonly string[], part: readonly string[]) {
  const own = keysOf(parcel);
  const covered = new Set(land.flatMap(squaresOf));
  const whole = (key: string) => squaresOf(key).every((square) => covered.has(square));
  if (part.length === 0 && own.every(whole)) return 'All of it';
  const sections = new Set(own.map(sectionOf));
  const touched = new Set([...land, ...part].map(sectionOf));
  if (touched.size === 0) return '– not given';
  if (sections.size === 1) return 'Part of it';
  const full = part.length === 0 && own.every((key) => !touched.has(sectionOf(key)) || whole(key));
  const some = `${String(touched.size)} of ${String(sections.size)} sections`;
  return full ? some : `Part of ${some}`;
}

export function conditionRows(
  parcel: SaleParcel,
  conditions: readonly Condition[],
): ConditionRow[] {
  const groups = new Map<string, Condition[]>();
  for (const c of conditions) {
    const key = JSON.stringify([c.says, c.access]);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()]
    .flatMap((group) => {
      const [first] = group;
      if (!first) return [];
      const surface = surfaceAccess(first.access);
      const { name, more } = first.says === null ? { name: null, more: null } : nameOf(first.says);
      return [
        {
          ...{ name, more, surface },
          means:
            surface !== null
              ? MEANS[surface]
              : first.access === null
                ? '– not given'
                : sentence(first.access),
          codes: group.map((c) => c.code),
          covers: group.some((c) => c.all)
            ? 'All of it'
            : coverText(
                parcel,
                group.flatMap((c) => c.land),
                group.flatMap((c) => c.part),
              ),
        },
      ];
    })
    .sort((a, b) => ORDER.indexOf(a.surface) - ORDER.indexOf(b.surface));
}

/** The conditions in one line, the hardest thing first. */
export function conditionsLine(
  parcel: SaleParcel,
  conditions: readonly Condition[] | null,
): string {
  if (parcel.restrictions === null) return 'None listed';
  if (conditions === null) return parcel.restrictions;
  const rows = conditionRows(parcel, conditions);
  const shut = conditions.filter((c) => surfaceAccess(c.access) === 'closed');
  if (shut.length > 0) {
    const covers = shut.some((c) => c.all)
      ? 'All of it'
      : coverText(
          parcel,
          shut.flatMap((c) => c.land),
          shut.flatMap((c) => c.part),
        );
    return covers === '– not given'
      ? 'No surface access on some of it'
      : `No surface access on ${covers.charAt(0).toLowerCase()}${covers.slice(1)}`;
  }
  const [first] = rows;
  if (!first) return parcel.restrictions;
  return first.surface === 'limited'
    ? `Access with limits: ${count(rows.length, 'condition')}`
    : count(rows.length, 'condition');
}

/** The land one restriction covers, in the words the page uses for land. */
export function landText({ all, land, part }: Condition): string {
  const said = (key: string) => landKeyText(key) ?? key;
  if (all) return 'All of the parcel’s land';
  const says = [...land.map(said), ...part.map((key) => `part of ${said(key)}`)].join(', ');
  return says === '' ? '– not given' : says.charAt(0).toUpperCase() + says.slice(1);
}
