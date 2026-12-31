import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { contrast, deltaE2000, over, parseHex, simulate, VISIONS, type Srgb } from './colour';
import {
  AROUND_COLOURS,
  BASE_MAP_LIGHT,
  BASE_MAP_TERRAIN,
  CHANGE_TAGS,
  DATA_COLOURS,
  DATA_OTHER,
  GLASS_ALPHA,
  GLASS_ALPHA_NO_FILTER,
  GLASS_COLUMN_ALPHA,
  GLASS_PRESSED_ALPHA,
  GRID_COLOUR,
  GRID_DASH,
  GRID_SWATCH_EDGE,
  GRID_WIDTH,
  LAND_SALE_COLOUR,
  LAND_SALE_DOT_EDGE,
  LAND_SALE_FILL_OPACITY,
  MENU_THEMES,
  PARCEL_COLOURS,
  PIPELINE_COLOUR,
  PIPELINE_KIND_COLOURS,
  RAW,
  ROLES,
  SATELLITE_DARKEST,
  WELL_MARK_RINGS,
  WELL_STATUS_COLOURS,
  WELL_STATUS_TAGS,
  cssProperties,
  VIEW_COLOURS,
} from './tokens';
import { ST37_STATUS_CLASSES } from '@grain/domain';

// The checks "The palette" lists for the new app's tokens (docs/DESIGN_REFERENCES.md; F-443,
// F-455-D1-03), written with them (F-456-4).

/** The map's sheet and the shared parts', as the page reads them. */
const SHEETS = ['parts', 'app']
  .map((name) => readFileSync(`src/styles/${name}.css`, 'utf8'))
  .join('\n');

const hex = parseHex;
/** WCAG 2 AA: text 4.5:1; keyboard focus and other parts of a control 3:1. */
const TEXT = 4.5;
const NON_TEXT = 3;
/** CIEDE2000 difference under which two colours are taken as not told apart. */
const APART = 10;

const TEXT_ROLES = ['text', 'textQuiet'] as const;
const OPAQUE_GROUNDS = ['ground', 'panel', 'tint', 'selectedRow', 'selectedRowInner'] as const;

/**
 * What a glass panel's text actually sits on: the glass's white laid over the base map behind it.
 * The Light map's darkest parts are its colours as the board sets them (the blur spreads its thin
 * labels into the land around them); Satellite's darkest part is taken as black (F-469-D1-01). The
 * plain fill is the floor: the blur's brightening and the shine only add light, and a browser with
 * no backdrop filter shows the fill alone.
 */
const GLASS_BACKDROPS: { name: string; glass: Srgb }[] = [
  ...Object.entries(BASE_MAP_LIGHT).map(([name, colour]) => ({
    name: `glass over the Light map's ${name}`,
    glass: over(hex(ROLES.glass), GLASS_ALPHA.light, hex(colour)),
  })),
  {
    name: 'glass over the darkest of the Satellite picture',
    glass: over(hex(ROLES.glass), GLASS_ALPHA.satellite, hex(SATELLITE_DARKEST)),
  },
];

describe('text contrast (WCAG AA)', () => {
  for (const text of TEXT_ROLES)
    for (const ground of OPAQUE_GROUNDS)
      it(`${text} on ${ground}`, () => {
        expect(contrast(hex(ROLES[text]), hex(ROLES[ground]))).toBeGreaterThanOrEqual(TEXT);
      });

  it('the main button’s text on the main button', () => {
    expect(contrast(hex(ROLES.actionText), hex(ROLES.action))).toBeGreaterThanOrEqual(TEXT);
  });

  it('the account initials on their round', () => {
    expect(contrast(hex(ROLES.actionText), hex(ROLES.avatar))).toBeGreaterThanOrEqual(TEXT);
  });

  for (const { name, glass } of GLASS_BACKDROPS)
    for (const text of TEXT_ROLES)
      it(`${text} on ${name}`, () => {
        expect(contrast(hex(ROLES[text]), glass)).toBeGreaterThanOrEqual(TEXT);
      });
});

describe('a row pressed or chosen on glass keeps its text (F-469-D1-02)', () => {
  // A search result picked with the arrows, a layer menu item, the editor's rows: lit, not darkened.
  for (const { name, glass } of GLASS_BACKDROPS)
    for (const text of TEXT_ROLES)
      it(`${text} on a pressed row on ${name}`, () => {
        const pressed = over(hex(ROLES.glass), GLASS_PRESSED_ALPHA, glass);
        expect(contrast(hex(ROLES[text]), pressed)).toBeGreaterThanOrEqual(TEXT);
        expect(contrast(hex(ROLES.focus), pressed)).toBeGreaterThanOrEqual(NON_TEXT);
      });

  it('the rows on glass use the lit highlight, not the dark one', () => {
    const css = SHEETS;
    for (const selector of [
      ".search-option[aria-selected='true']",
      '.menu.glass > button:focus-visible',
      '.tick:hover',
    ]) {
      const at = css.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      expect(css.slice(at, css.indexOf('}', at)), selector).toContain('var(--pressed-on-glass)');
    }
  });
});

describe('a hover on glass shows on glass gone white (F-469-R1-02)', () => {
  it('a pointer over a row on glass draws a hairline round it', () => {
    const css = SHEETS;
    const menu = css.indexOf('\n.menu.glass > button:hover {');
    expect(css.slice(menu, css.indexOf('}', menu))).toContain(
      'box-shadow: inset 0 0 0 1px var(--divider-on-glass)',
    );
    const at = css.lastIndexOf('.search-option:hover,\n');
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).toContain('.tick:hover');
    expect(rule).toContain('box-shadow: inset 0 0 0 1px var(--divider-on-glass)');
    expect(
      contrast(hex(ROLES.glass), over(hex(ROLES.text), 0.12, hex(ROLES.glass))),
    ).toBeGreaterThan(1.1);
  });
});

describe('the glass as built (F-469)', () => {
  const css = readFileSync('src/styles/app.css', 'utf8');
  const rule = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf('}', at));
  };

  it('is positioned and its own stacking context, so its rim sits on it', () => {
    expect(rule('.glass')).toContain('position: relative');
    expect(rule('.glass')).toContain('isolation: isolate');
    expect(rule('.glass::before')).toContain('z-index: -1');
  });

  it('takes its fill, filter and edge from the tokens', () => {
    expect(rule('.glass')).toContain('background: var(--glass)');
    expect(rule('.glass')).toContain('backdrop-filter: var(--glass-filter)');
    expect(rule('.sat .glass')).toContain('background: var(--glass-satellite)');
    const props = cssProperties();
    expect(props['--glass']).toContain(`${String(GLASS_ALPHA.light)})`);
    expect(props['--glass-satellite']).toContain(`${String(GLASS_ALPHA.satellite)})`);
  });
});

describe("the layers column's glass (F-491)", () => {
  const grounds = [
    ...Object.entries(BASE_MAP_LIGHT).map(([name, c]) => [name, c] as const),
    ['grid stroke', GRID_COLOUR.light] as const,
  ];
  // Checked with no blur at all, the hardest case: the map's sharp colours straight behind it.
  for (const [name, colour] of grounds)
    for (const text of TEXT_ROLES)
      it(`${text} on the column over the Light map's ${name}`, () => {
        const glass = over(hex(ROLES.glass), GLASS_COLUMN_ALPHA, hex(colour));
        expect(contrast(hex(ROLES[text]), glass)).toBeGreaterThanOrEqual(TEXT);
      });

  it('is as white as the floating panels, 70 % on Light (F-493), and on Satellite', () => {
    expect(GLASS_COLUMN_ALPHA).toBe(GLASS_ALPHA.light);
    expect(GLASS_ALPHA.light).toBe(0.7);
    expect(cssProperties()['--glass-column']).toContain(`${String(GLASS_COLUMN_ALPHA)})`);
    expect(cssProperties()['--glass-column-satellite']).toContain(
      `${String(GLASS_ALPHA.satellite)})`,
    );
  });
});

describe('the glass where no backdrop filter applies (F-473)', () => {
  const grounds = [
    ...Object.entries(BASE_MAP_LIGHT).map(([name, c]) => [name, c] as const),
    ['grid stroke', GRID_COLOUR.light] as const,
  ];
  for (const [name, colour] of grounds)
    for (const text of TEXT_ROLES)
      it(`${text} on the plain fill over the Light map's ${name}`, () => {
        const glass = over(hex(ROLES.glass), GLASS_ALPHA_NO_FILTER, hex(colour));
        expect(contrast(hex(ROLES[text]), glass)).toBeGreaterThanOrEqual(TEXT);
      });

  it('is more opaque than the filtered fill, and the sheet applies it only without the filter', () => {
    expect(GLASS_ALPHA_NO_FILTER).toBeGreaterThan(GLASS_ALPHA.light);
    expect(cssProperties()['--glass-no-filter']).toContain(`${String(GLASS_ALPHA_NO_FILTER)})`);
    const css = readFileSync('src/styles/app.css', 'utf8');
    const at = css.indexOf('@supports not ((backdrop-filter: blur(1px))');
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, css.indexOf('\n}\n', at))).toContain('background: var(--glass-no-filter)');
  });
});

describe('keyboard focus (3:1)', () => {
  for (const ground of OPAQUE_GROUNDS)
    it(`the focus outline on ${ground}`, () => {
      expect(contrast(hex(ROLES.focus), hex(ROLES[ground]))).toBeGreaterThanOrEqual(NON_TEXT);
    });
  for (const { name, glass } of GLASS_BACKDROPS)
    it(`the focus outline on ${name}`, () => {
      expect(contrast(hex(ROLES.focus), glass)).toBeGreaterThanOrEqual(NON_TEXT);
    });
});

describe('neighbouring data colours apart, with and without colour blindness', () => {
  const order = [...DATA_COLOURS, DATA_OTHER];
  for (const vision of VISIONS)
    for (let i = 0; i + 1 < order.length; i += 1) {
      const a = order[i] ?? '';
      const b = order[i + 1] ?? '';
      it(`${a} and ${b}, ${vision}`, () => {
        expect(deltaE2000(simulate(hex(a), vision), simulate(hex(b), vision))).toBeGreaterThan(
          APART,
        );
      });
    }
});

describe('the seven well statuses (F-456-5-D1-06; the frozen board well-statuses-1796435451-7dc5)', () => {
  // Each class's colour as the owner approved it, named one by one.
  const APPROVED = {
    producing: '#1F9D6B',
    awaiting: '#1F4FB8',
    drilling: '#5ED1F0',
    inactive: '#F2C200',
    suspended: '#B42318',
    abandoned: '#4A4F57',
    licensed: '#9AA1AB',
  } as const;

  it('one colour for each of the Worker’s seven classes, and no other', () => {
    expect(Object.keys(WELL_STATUS_COLOURS).sort()).toEqual([...ST37_STATUS_CLASSES].sort());
  });

  for (const status of ST37_STATUS_CLASSES)
    it(`${status} is ${APPROVED[status]}`, () => {
      expect(WELL_STATUS_COLOURS[status]).toBe(APPROVED[status]);
    });

  it('the frozen board gives each class the same colour', () => {
    const board = readFileSync(
      '../../docs/design/console/well-statuses-1796435451-7dc5.dc.html',
      'utf8',
    );
    for (const status of ST37_STATUS_CLASSES) expect(board).toContain(`{ k: '${status}', name: `);
    for (const status of ST37_STATUS_CLASSES)
      expect(board).toMatch(new RegExp(`k: '${status}'[^}]*colour: '${APPROVED[status]}'`));
  });

  it('the rings are white inside a black edge', () => {
    expect(WELL_MARK_RINGS).toEqual({ inner: RAW.grey0, edge: RAW.grey950 });
  });

  for (const status of ST37_STATUS_CLASSES)
    it(`${status} stands at 3:1 or more against one of its two rings`, () => {
      const c = hex(WELL_STATUS_COLOURS[status]);
      const best = Math.max(
        contrast(c, hex(WELL_MARK_RINGS.inner)),
        contrast(c, hex(WELL_MARK_RINGS.edge)),
      );
      expect(best).toBeGreaterThanOrEqual(NON_TEXT);
    });

  it('the last figure on a production chart: white on the colour of its product', () => {
    for (const ground of [AROUND_COLOURS.oil, RAW.gasText])
      expect(contrast(hex(ROLES.panel), hex(ground))).toBeGreaterThanOrEqual(TEXT);
    for (const line of [AROUND_COLOURS.oil, AROUND_COLOURS.gas])
      expect(contrast(hex(line), hex(ROLES.panel))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  for (const status of ST37_STATUS_CLASSES)
    it(`${status}'s tag: its text on its ground, as the board draws it`, () => {
      const board = readFileSync(
        '../../docs/design/console/well-statuses-1796435451-7dc5.dc.html',
        'utf8',
      );
      const tag = WELL_STATUS_TAGS[status];
      expect(contrast(hex(tag.text), hex(tag.ground))).toBeGreaterThanOrEqual(TEXT);
      expect(board).toMatch(
        new RegExp(`k: '${status}'[^}]*bg: '${tag.ground}', fg: '${tag.text}'`),
      );
    });

  it('the Preliminary tag’s text on its tint', () => {
    // A source's marked words (F-552).
    expect(contrast(hex(ROLES.text), hex(ROLES.marked))).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(ROLES.preliminaryText), hex(ROLES.preliminaryTint))).toBeGreaterThanOrEqual(
      TEXT,
    );
  });
});

describe('the well’s oil chart (F-456-8): a bar’s shape at 3:1 on the glass', () => {
  for (const { name, glass } of GLASS_BACKDROPS)
    it(`a month's bar, and a preliminary bar's edge, on ${name}`, () => {
      expect(contrast(hex(ROLES.chartBar), glass)).toBeGreaterThanOrEqual(NON_TEXT);
      expect(contrast(hex(ROLES.chartPreliminaryEdge), glass)).toBeGreaterThanOrEqual(NON_TEXT);
    });
});

describe("the base map's land and water apart, with and without colour blindness", () => {
  // Borders are Mapbox's own on both maps: the board does not colour them (map/baseMap.ts).
  for (const vision of VISIONS)
    it(vision, () => {
      const land = simulate(hex(BASE_MAP_LIGHT.land), vision);
      const water = simulate(hex(BASE_MAP_LIGHT.water), vision);
      expect(deltaE2000(land, water)).toBeGreaterThan(APART);
    });
});

describe('the layers', () => {
  it('every role points at a raw value', () => {
    const raw = new Set<string>(Object.values(RAW));
    for (const [role, value] of Object.entries(ROLES)) expect(raw.has(value), role).toBe(true);
  });

  it('the selection’s blues are never a data or a status colour (F-502-1)', () => {
    const taken = new Set<string>([
      ...DATA_COLOURS,
      DATA_OTHER,
      ...Object.values(WELL_STATUS_COLOURS),
    ]);
    expect(taken.has(ROLES.selectedRow)).toBe(false);
    expect(taken.has(ROLES.selectedRowInner)).toBe(false);
  });

  it('a status colour is never a data colour', () => {
    const data = new Set<string>([...DATA_COLOURS, DATA_OTHER]);
    expect(data.has(ROLES.positive)).toBe(false);
  });

  it('every custom property is named and set', () => {
    for (const [name, value] of Object.entries(cssProperties())) {
      expect(name).toMatch(/^--[a-z-]+$/);
      expect(value).not.toBe('');
    }
  });

  it('no file of src/ but the tokens holds a colour value', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path);
      }
    };
    walk('src');
    const allowed = new Set([
      join('src', 'styles', 'tokens.ts'),
      join('src', 'styles', 'colour.ts'),
    ]);
    const colour = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
    const offenders = files.filter((f) => !allowed.has(f) && colour.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

describe('the Pipelines layer’s colour (F-456-10)', () => {
  it('is grey, as on the parcel page, one value for the map and the swatches (F-551)', () => {
    expect(PIPELINE_COLOUR).toBe(RAW.grey500);
    expect(PIPELINE_COLOUR).toBe(AROUND_COLOURS.pipeline);
    expect(cssProperties()['--pipeline-line']).toBe(PIPELINE_COLOUR);
  });

  it('a line stands at 3:1 on the Light map’s land', () => {
    expect(contrast(hex(PIPELINE_COLOUR), hex(BASE_MAP_LIGHT.land))).toBeGreaterThanOrEqual(
      NON_TEXT,
    );
  });
});

describe('the Land sales layer’s colours (F-456-11)', () => {
  it('is the board’s dark grey, its fill faint, one value for the map and the swatches', () => {
    expect(LAND_SALE_COLOUR).toBe(RAW.grey800);
    expect(LAND_SALE_FILL_OPACITY).toBeGreaterThan(0);
    expect(LAND_SALE_FILL_OPACITY).toBeLessThanOrEqual(0.1);
    expect(cssProperties()['--land-sale-edge']).toBe(LAND_SALE_COLOUR);
    expect(cssProperties()['--land-sale-fill']).toMatch(/^rgba\(/);
  });

  it('an edge stands at 3:1 on the Light map’s land, and a dot’s ring on the dot', () => {
    expect(contrast(hex(LAND_SALE_COLOUR), hex(BASE_MAP_LIGHT.land))).toBeGreaterThanOrEqual(
      NON_TEXT,
    );
    expect(contrast(hex(LAND_SALE_COLOUR), hex(LAND_SALE_DOT_EDGE))).toBeGreaterThanOrEqual(
      NON_TEXT,
    );
  });
});

describe('the Township grid’s line (F-456-12)', () => {
  it('is the board’s thin dashed line: light grey on the Light map, faint white on Satellite', () => {
    expect(GRID_COLOUR.light).toBe(RAW.mapGrid);
    expect(RAW.mapGrid).toBe('#BDC2B6');
    expect(GRID_COLOUR.satellite).toBe('rgba(255, 255, 255, 0.35)');
    expect(GRID_WIDTH).toBe(1);
    expect([...GRID_DASH]).toEqual([3, 4]);
    expect(GRID_SWATCH_EDGE).toBe(RAW.grey500);
    expect(cssProperties()['--grid-edge']).toBe(GRID_SWATCH_EDGE);
  });

  it('stays fainter than every layer’s own line on the Light map, so it lies under them', () => {
    const grid = contrast(hex(GRID_COLOUR.light), hex(BASE_MAP_LIGHT.land));
    expect(grid).toBeLessThan(contrast(hex(PIPELINE_COLOUR), hex(BASE_MAP_LIGHT.land)));
    expect(grid).toBeLessThan(contrast(hex(LAND_SALE_COLOUR), hex(BASE_MAP_LIGHT.land)));
  });
});

describe('the home page (F-539, F-541)', () => {
  for (const [name, t] of Object.entries(MENU_THEMES))
    it(`the ${name} menu’s text on its ground and on a row under the pointer`, () => {
      for (const text of [t.text, t.quiet, t.active])
        expect(contrast(hex(text), hex(t.ground))).toBeGreaterThanOrEqual(TEXT);
      for (const text of [t.text, t.quiet])
        expect(contrast(hex(text), hex(t.tint))).toBeGreaterThanOrEqual(TEXT);
    });

  it('its text, and its blue for what can be clicked, on a panel and under the pointer', () => {
    for (const ground of [ROLES.panel, ROLES.hover]) {
      expect(contrast(hex(ROLES.text), hex(ground))).toBeGreaterThanOrEqual(TEXT);
      expect(contrast(hex(ROLES.textQuiet), hex(ground))).toBeGreaterThanOrEqual(TEXT);
      expect(contrast(hex(ROLES.link), hex(ground))).toBeGreaterThanOrEqual(TEXT);
    }
    expect(contrast(hex(ROLES.link), hex(ROLES.panel))).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(ROLES.actionText), hex(ROLES.link))).toBeGreaterThanOrEqual(TEXT);
  });

  it('the main button’s words, and a link on a chosen row (F-551)', () => {
    for (const ground of [ROLES.action, ROLES.actionHover])
      expect(contrast(hex(ROLES.actionText), hex(ground))).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(ROLES.actionHover), hex(RAW.blue50))).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(ROLES.danger), hex(ROLES.panel))).toBeGreaterThanOrEqual(TEXT);
  });

  it('oil and gas wells have their pipelines’ colours (F-551)', () => {
    expect(AROUND_COLOURS.oil).toBe(PIPELINE_KIND_COLOURS.crude);
    expect(AROUND_COLOURS.gas).toBe(PIPELINE_KIND_COLOURS.gas);
  });

  it('and on a page’s map with hills: parcels on every land, wells by their white edge (F-562)', () => {
    const { wood, grass, open: fields, bare } = BASE_MAP_TERRAIN;
    // The home page's parcels have no white edge: each stands on every kind of land by itself.
    for (const c of Object.values(PARCEL_COLOURS))
      for (const land of [wood, grass, fields, bare])
        expect(contrast(hex(c), hex(land))).toBeGreaterThanOrEqual(NON_TEXT);
    // A parcel's wells do: over woods, fields and water they stand in it.
    for (const c of [PARCEL_COLOURS.own, ...Object.values(AROUND_COLOURS)]) {
      expect(contrast(hex(c), hex(bare))).toBeGreaterThanOrEqual(NON_TEXT);
      expect(contrast(hex(c), hex(VIEW_COLOURS.casing))).toBeGreaterThanOrEqual(NON_TEXT);
    }
    for (const vision of VISIONS)
      for (const land of [BASE_MAP_TERRAIN.wood, BASE_MAP_TERRAIN.open, BASE_MAP_TERRAIN.bare])
        expect(
          deltaE2000(simulate(hex(BASE_MAP_TERRAIN.water), vision), simulate(hex(land), vision)),
        ).toBeGreaterThan(APART);
  });

  it('its kinds of change: each word on its tint', () => {
    for (const { ground, text } of Object.values(CHANGE_TAGS))
      expect(contrast(hex(text), hex(ground))).toBeGreaterThanOrEqual(TEXT);
  });

  it('a parcel’s page: each tag’s word on its tint, and what is good at 3:1 (F-556)', () => {
    for (const [ground, text] of [
      [RAW.oilTint, RAW.oilText],
      [RAW.gasTint, RAW.gasText],
      [RAW.tagSuspendedGround, RAW.tagSuspendedText],
      [RAW.goodTint, RAW.goodText],
      [RAW.tagAbandonedGround, RAW.tagAbandonedText],
      [RAW.amberTint, RAW.amberText],
    ] as const)
      expect(contrast(hex(text), hex(ground))).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(hex(RAW.data3), hex(ROLES.panel))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('its map: a parcel in view and one that is not stand at 3:1 on the land and apart', () => {
    for (const c of Object.values(PARCEL_COLOURS))
      expect(contrast(hex(c), hex(BASE_MAP_LIGHT.land))).toBeGreaterThanOrEqual(NON_TEXT);
    expect(deltaE2000(hex(PARCEL_COLOURS.shown), hex(PARCEL_COLOURS.other))).toBeGreaterThan(APART);
    expect(deltaE2000(hex(BASE_MAP_LIGHT.water), hex(BASE_MAP_LIGHT.land))).toBeGreaterThan(APART);
  });
});
