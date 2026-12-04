// The design loop's measuring (F-453): what one piece of a screen is made of, and which of its
// values are not the design system's own. Pure, with no dependencies: the browser run
// (tests/e2e/design/design.spec.ts) collects each element's computed values and hands them here.
//
// The rule it serves (the owner, 2026-12-04): an anchor picture decides arrangement; our tokens
// decide every value. A size read from an anchor is snapped to our ladder, never written raw.
//
// It is a report for the person and the model designing, not a check of CI: nothing here holds a
// merge until step 6 of the front end plan protects the approved pictures.

/**
 * The spacing ladder (F-436; `docs/DESIGN_SYSTEM.md`, "Spacing"), in pixels. The style sheet holds
 * it only as Tailwind's 4 px multiplier and a comment, so this list is its one machine-readable
 * copy until the ladder becomes tokens (step 6).
 */
export const SPACING_LADDER = [2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64];
/** Heights of controls and table rows (scales.css): compact, regular, roomy. */
export const CONTROL_HEIGHTS = [28, 32, 40];
/** The three weights of the type face (F-436). */
export const FONT_WEIGHTS = [400, 500, 600];

const REM = 16;
/** Layout rounding only: a browser reports 12.8px for 0.8rem as 12.800000190734863. */
const TOLERANCE = 0.02;

/** `1.25rem`, `20px` or `0` in pixels; anything else (calc, max, var, %) is not a length here. */
export function lengthPx(value) {
  const text = String(value).trim();
  if (text === '0') return 0;
  const match = /^(-?\d*\.?\d+)(rem|px)$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * (match[2] === 'rem' ? REM : 1);
}

/** Every custom property declared in a style sheet's text, in order; a later one of a name wins. */
function declarations(css) {
  const found = new Map();
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of withoutComments.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;{}]+);/gi)) {
    found.set(match[1], match[2].trim().replace(/\s+/g, ' '));
  }
  return found;
}

/**
 * What the token style sheet (scales.css) allows: the type faces, type steps with their line heights, corner
 * radii, named layout sizes, and each colour role with the theme variable it stands for. A value
 * written as `var(--other)` takes that one's value; one that needs arithmetic (`calc`, `max`) is
 * listed under `skipped`, never guessed.
 */
export function parseTokens(css) {
  const all = declarations(css);
  const resolve = (value, depth = 0) => {
    const alias = /^var\((--[a-z0-9-]+)\)$/i.exec(value);
    if (!alias || depth > 8) return value;
    const target = all.get(alias[1]);
    return target === undefined ? value : resolve(target, depth + 1);
  };
  const type = [];
  const radii = [];
  const layout = [];
  const colours = [];
  const skipped = [];
  // The type faces (F-436): every family named in the interface's and the identifiers' stacks.
  const faces = ['--font-sans', '--font-mono'].flatMap((name) =>
    (all.get(name) ?? '')
      .split(',')
      .map((family) => family.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean),
  );
  for (const [name, raw] of all) {
    const value = resolve(raw);
    if (/^--text-[a-z0-9]+$/.test(name)) {
      const size = lengthPx(value);
      const line = lengthPx(resolve(all.get(`${name}--line-height`) ?? ''));
      if (size === null) skipped.push(name);
      else type.push({ name: name.slice(7), size, lineHeight: line });
    } else if (name.startsWith('--radius-')) {
      const px = lengthPx(value);
      if (px === null) skipped.push(name);
      else radii.push({ name: name.slice(9), px });
    } else if (/^--spacing-[a-z]/.test(name)) {
      const px = lengthPx(value);
      if (px === null) skipped.push(name);
      else layout.push({ name: name.slice(10), px });
    } else if (name.startsWith('--color-') && name !== '--color-*') {
      const alias = /^var\((--[a-z0-9-]+)\)$/i.exec(raw);
      if (alias) colours.push({ name: name.slice(8), variable: alias[1] });
      else skipped.push(name);
    }
  }
  return { type, radii, layout, colours, faces, skipped };
}

const near = (a, b) => Math.abs(a - b) <= TOLERANCE;
const round = (n) => Math.round(n * 100) / 100;

/** `rgb(1, 2, 3)`, `rgba(1, 2, 3, 0.5)` and the space-separated forms, as `r,g,b` and an alpha. */
export function parseColour(value) {
  const text = String(value).trim();
  if (text === 'transparent') return { rgb: '0,0,0', alpha: 0 };
  const match = /^rgba?\(([^)]+)\)$/.exec(text);
  if (!match) return null;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const channel = parts.slice(0, 3).map((part) => Math.round(Number(part)));
  if (channel.some((n) => Number.isNaN(n))) return null;
  const last = parts[3];
  const alpha =
    last === undefined ? 1 : last.endsWith('%') ? Number(last.slice(0, -1)) / 100 : Number(last);
  return { rgb: channel.join(','), alpha: Number.isNaN(alpha) ? 1 : alpha };
}

/**
 * A corner's radius in pixels, as the browser computed it: a length, or a percentage of the box
 * (its first value, of the shorter side: a corner at or past half of that is round, "full").
 * A number is taken as pixels; anything else is not read.
 */
export function radiusPx(value, box) {
  if (typeof value === 'number') return value;
  const first = String(value).trim().split(/\s+/)[0] ?? '';
  const percent = /^(\d*\.?\d+)%$/.exec(first);
  if (percent) return (Number(percent[1]) / 100) * Math.min(box.width, box.height);
  return lengthPx(first);
}

/**
 * A shadow every layer of which is see-through draws nothing: the style sheet's ring and shadow
 * layers are always present in the computed value, empty until a class fills one.
 */
export function shadowIsNothing(value) {
  const colours = String(value).match(/rgba?\([^)]+\)|transparent/g);
  if (!colours) return false;
  return colours.every((colour) => parseColour(colour)?.alpha === 0);
}

/**
 * Sorts a piece's measurements into what is ours and what is raw.
 *
 * `elements`: one entry per measured element: `{ where, text?, control?, box, type?, spacing,
 * radii, colours, shadow }`, lengths in pixels as the browser computed them.
 * `allowed`: `parseTokens`' result, with `colourValues` (role name to the colour the browser
 * resolved it to) and `shadowValues` (the resolved `--shadow-*` values) added by the run.
 *
 * @returns {{
 *   elements: number,
 *   inUse: { family: string, value: string, count: number }[],
 *   raw: { family: string, value: string, note: string, count: number, where: string[] }[],
 * }}
 */
export function classify(elements, allowed) {
  const tally = new Map();
  const raw = new Map();
  const count = (family, value) => {
    const key = `${family}\t${value}`;
    tally.set(key, (tally.get(key) ?? 0) + 1);
  };
  const flag = (family, value, where, note) => {
    const key = `${family}\t${value}`;
    const entry = raw.get(key) ?? { family, value, note, count: 0, where: [] };
    entry.count += 1;
    if (entry.where.length < 5 && !entry.where.includes(where)) entry.where.push(where);
    raw.set(key, entry);
  };
  const roleOf = new Map();
  for (const [name, value] of Object.entries(allowed.colourValues ?? {})) {
    const colour = parseColour(value);
    if (colour && !roleOf.has(colour.rgb)) roleOf.set(colour.rgb, name);
  }
  const shadows = new Set(Object.values(allowed.shadowValues ?? {}));
  const spacingOk = (px) =>
    SPACING_LADDER.some((step) => near(step, px)) || allowed.layout.some((l) => near(l.px, px));

  for (const element of elements) {
    const { where } = element;
    if (element.type) {
      const { size, lineHeight, weight, family } = element.type;
      const step = allowed.type.find((t) => near(t.size, size));
      if (!step) flag('text size', `${round(size)}px`, where, 'not a step of the type ladder');
      else {
        count('text size', `${step.name} (${round(size)}px)`);
        // A line height that is not a length (`normal`) is the face's own, not a step's: reported.
        if (lineHeight === null)
          flag('line height', `not a length on ${step.name}`, where, 'for example `normal`');
        else if (step.lineHeight !== null && !near(step.lineHeight, lineHeight))
          flag(
            'line height',
            `${round(lineHeight)}px on ${step.name}`,
            where,
            `the step's own is ${String(step.lineHeight)}px`,
          );
      }
      if (FONT_WEIGHTS.includes(weight)) count('weight', String(weight));
      else flag('weight', String(weight), where, 'the face has 400, 500 and 600');
      if (allowed.faces.includes(family)) count('face', family);
      else flag('face', family, where, 'not one of the type faces');
    }
    for (const [side, px] of Object.entries(element.spacing ?? {})) {
      if (px === null || near(px, 0)) continue;
      const kind = side.startsWith('gap')
        ? 'gap'
        : side.startsWith('margin')
          ? 'margin'
          : 'padding';
      const size = Math.abs(px);
      if (spacingOk(size)) count(kind, `${round(size)}px`);
      else flag(kind, `${round(size)}px`, where, 'not a step of the spacing ladder');
    }
    if (element.control) {
      const height = element.box.height;
      if (CONTROL_HEIGHTS.some((h) => near(h, height)))
        count('control height', `${round(height)}px`);
      else flag('control height', `${round(height)}px`, where, 'controls are 28, 32 or 40 high');
    }
    const shorter = Math.min(element.box.width, element.box.height);
    for (const value of new Set(element.radii ?? [])) {
      const px = radiusPx(value, element.box);
      if (px === null) {
        flag('corner', String(value), where, 'not read as a length');
        continue;
      }
      if (near(px, 0)) continue;
      if (px >= shorter / 2 - TOLERANCE) count('corner', 'full');
      else {
        const radius = allowed.radii.find((r) => near(r.px, px));
        if (radius) count('corner', `${round(px)}px`);
        else flag('corner', `${round(px)}px`, where, 'not one of the corner sizes');
      }
    }
    for (const [use, value] of Object.entries(element.colours ?? {})) {
      const colour = parseColour(value);
      if (!colour) {
        flag('colour', `${use}: ${String(value)}`, where, 'not read as a colour');
        continue;
      }
      if (colour.alpha === 0) continue;
      const role = roleOf.get(colour.rgb);
      if (!role) flag('colour', `rgb(${colour.rgb})`, where, `${use}: not a colour role`);
      else if (colour.alpha < 1) count('colour at an opacity', `${role} at ${round(colour.alpha)}`);
      else count('colour', role);
    }
    if (element.shadow && element.shadow !== 'none' && !shadowIsNothing(element.shadow)) {
      if (shadows.has(element.shadow)) count('shadow', 'a shadow token');
      else flag('shadow', element.shadow.slice(0, 80), where, 'not a shadow token');
    }
  }
  const inUse = [...tally]
    .map(([key, n]) => {
      const [family, value] = key.split('\t');
      return { family, value, count: n };
    })
    .sort((a, b) => a.family.localeCompare(b.family) || b.count - a.count);
  const rawValues = [...raw.values()].sort(
    (a, b) => a.family.localeCompare(b.family) || b.count - a.count,
  );
  return { elements: elements.length, inUse, raw: rawValues };
}

const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/\s+/g, ' ');

/** The report a person reads: what the piece is made of, then every value that is not ours. */
export function report({ piece, anchor, commit, viewport, noMap, result, skipped }) {
  const lines = [
    `# ${piece}: measured at ${commit}`,
    '',
    `- Drawn from the fixture view (made-up records) at ${String(viewport.width)} by ${String(viewport.height)}.`,
    `- Anchor: ${anchor}`,
    noMap
      ? '- **The base map was not drawn** (no Mapbox token): this is not a picture to judge a map by.'
      : '- The base map was drawn.',
    `- Elements measured: ${String(result.elements)}. Hover, focus and open menus are not measured.`,
    '',
    `## Not our tokens: ${String(result.raw.length)}`,
    '',
  ];
  if (result.raw.length === 0) lines.push('None: every measured value is one of the tokens.');
  else {
    lines.push('| What | Value | Times | Why | Where (up to five) |', '|---|---|---|---|---|');
    for (const r of result.raw)
      lines.push(
        `| ${cell(r.family)} | ${cell(r.value)} | ${String(r.count)} | ${cell(r.note)} | ${r.where.map(cell).join('<br>')} |`,
      );
  }
  lines.push('', '## In use', '', '| What | Value | Times |', '|---|---|---|');
  for (const u of result.inUse)
    lines.push(`| ${cell(u.family)} | ${cell(u.value)} | ${String(u.count)} |`);
  if (skipped.length > 0)
    lines.push('', `Tokens not compared, their values need arithmetic: ${skipped.join(', ')}.`);
  return `${lines.join('\n')}\n`;
}

/** The pieces asked for by name; none asked means all. An unknown name is refused, with the list. */
export function choosePieces(names, asked) {
  if (asked.length === 0) return [...names];
  const unknown = asked.filter((name) => !names.includes(name));
  if (unknown.length > 0)
    throw new Error(`No such piece: ${unknown.join(', ')}. The pieces are: ${names.join(', ')}.`);
  return asked;
}
