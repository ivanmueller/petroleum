import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page, type Request } from '@playwright/test';

import { classify, parseTokens, report } from '../../../scripts/design-lib.js';
import { noMapNotice, PIECES } from './pieces';

/**
 * The design loop (F-453): one piece of a screen drawn from the fixture view (made-up records,
 * every request to the API answered in the browser), measured, and set beside its anchor picture.
 * Run with `pnpm design [--strict] [piece ...]`. It asserts nothing about pixels: it fails when a
 * page does not draw, and under `--strict` while the piece holds a value that is not a token.
 *
 * What it writes goes to `tests/e2e/design-out/<commit>/<piece>/` and is never committed: the
 * picture beside the anchor holds the anchor's pixels, which stay out of the repository, a pull
 * request, a register and a log (`docs/DESIGN_REFERENCES.md`, "Pictures").
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const COMMIT = `${git('rev-parse', '--short=7', 'HEAD')}${git('status', '--porcelain', '--untracked-files=no') ? '-changed' : ''}`;
const OUT = resolve(HERE, '../design-out', COMMIT);
const STRICT = process.env.DESIGN_STRICT === '1';
const ASKED = (process.env.DESIGN_PIECES ?? '').split(',').filter(Boolean);

const TOKENS = parseTokens(
  readFileSync(resolve(ROOT, 'apps/web/src/styles/tokens/scales.css'), 'utf8'),
);

/** What Mapbox answered while the map was drawn, as look.spec.ts counts it (F-443). */
function watchMapbox(page: Page) {
  const seen = { style: 0, tiles: 0, pending: 0, failed: [] as string[] };
  const mapbox = (request: Request) => new URL(request.url()).hostname === 'api.mapbox.com';
  page.on('request', (request) => {
    if (mapbox(request)) seen.pending += 1;
  });
  page.on('requestfinished', (request) => {
    if (!mapbox(request)) return;
    seen.pending -= 1;
    void request.response().then((response) => {
      const path = new URL(request.url()).pathname;
      if (!response?.ok()) seen.failed.push(`${String(response?.status())} ${path}`);
      else if (path.startsWith('/styles/')) seen.style += 1;
      else if (/\.(?:mvt|pbf|png|jpg|webp)$/.test(path)) seen.tiles += 1;
    });
  });
  page.on('requestfailed', (request) => {
    if (!mapbox(request)) return;
    seen.pending -= 1;
    seen.failed.push(`failed ${new URL(request.url()).pathname}`);
  });
  return seen;
}

async function mapDrawn(page: Page, mapbox: ReturnType<typeof watchMapbox>): Promise<void> {
  await expect(page.locator('canvas.mapboxgl-canvas')).toBeVisible({ timeout: 20_000 });
  let quietSince = 0;
  await expect
    .poll(
      () => {
        const ready = mapbox.style > 0 && mapbox.tiles > 0 && mapbox.pending === 0;
        if (!ready) quietSince = 0;
        else quietSince ||= Date.now();
        return mapbox.failed.length > 0 || (ready && Date.now() - quietSince >= 500);
      },
      { message: "the base map's style and tiles", timeout: 30_000, intervals: [100] },
    )
    .toBe(true);
  expect(mapbox.failed, 'requests to Mapbox that failed').toEqual([]);
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        });
      }),
  );
}

/**
 * Runs in the page: every visible element of the piece with its computed values, and the colour
 * roles and shadows as this build resolves them. Colours are brought to 8-bit sRGB by painting
 * them, since the tokens are written in OKLCH and a browser reports them so.
 */
function measureInPage(input: {
  root: string | null;
  colours: { name: string; variable: string }[];
  shadows: string[];
}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const paint = (value: string): [number, number, number, number] | null => {
    if (!context) return null;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = '#000';
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a];
  };
  const cache = new Map<string, string>();
  const toRgb = (value: string): string => {
    const known = cache.get(value);
    if (known !== undefined) return known;
    let out = value;
    if (!CSS.supports('color', value)) out = value;
    else {
      const withAlpha = paint(value);
      const alpha = withAlpha ? Math.round((withAlpha[3] / 255) * 100) / 100 : 1;
      if (alpha === 0) out = 'transparent';
      else {
        // The same colour made opaque, so its channels are read exactly.
        const opaque = paint(`rgb(from ${value} r g b)`) ?? withAlpha;
        if (opaque)
          out = `rgba(${String(opaque[0])}, ${String(opaque[1])}, ${String(opaque[2])}, ${String(alpha)})`;
      }
    }
    cache.set(value, out);
    return out;
  };

  const probe = document.createElement('div');
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  document.body.appendChild(probe);
  const colourValues: Record<string, string> = {};
  for (const { name, variable } of input.colours) {
    probe.style.color = '';
    probe.style.color = `var(${variable})`;
    // A variable this build does not define leaves the declaration invalid: nothing to compare.
    if (getComputedStyle(document.documentElement).getPropertyValue(variable).trim() === '')
      continue;
    colourValues[name] = toRgb(getComputedStyle(probe).color);
  }
  const shadowValues: Record<string, string> = {};
  for (const name of input.shadows) {
    const variable = `--shadow-${name}`;
    if (getComputedStyle(document.documentElement).getPropertyValue(variable).trim() === '')
      continue;
    probe.style.boxShadow = `var(${variable})`;
    const value = getComputedStyle(probe).boxShadow;
    if (value !== 'none') shadowValues[name] = value;
  }
  probe.remove();

  const root = input.root
    ? document.querySelector(`[data-design-piece="${input.root}"]`)
    : document.body;
  if (!root) throw new Error('The piece is not in the page');
  const px = (value: string): number | null => {
    const n = Number.parseFloat(value);
    return Number.isNaN(n) ? null : n;
  };
  const label = (element: Element): string => {
    const tag = element.tagName.toLowerCase();
    const name = element.getAttribute('aria-label') ?? element.getAttribute('role');
    return name ? `${tag}[${name.slice(0, 30)}]` : tag;
  };
  const where = (element: Element): string => {
    const parts: string[] = [];
    let at: Element | null = element;
    while (at && at !== document.body && parts.length < 4) {
      parts.unshift(label(at));
      at = at.parentElement;
    }
    // Only made-up records are on the page (the fixture view); a few words place the element.
    const own = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim() ?? '')
      .join(' ')
      .trim();
    return own ? `${parts.join(' > ')} "${own.slice(0, 40)}"` : parts.join(' > ');
  };
  const CONTROLS = 'button, input, select, textarea, [role="button"], [role="tab"], tr';
  const elements = [];
  const all = [root, ...root.querySelectorAll('*')];
  for (const element of all) {
    if (!(element instanceof HTMLElement) && !(element instanceof SVGSVGElement)) continue;
    if (element.closest('.mapboxgl-map, [data-fixture-notice]')) continue;
    if (element.parentElement?.closest('svg')) continue;
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    // Text kept for screen readers only is a 1 px box: not part of what is seen.
    if (box.width <= 1 && box.height <= 1) continue;
    // `auto` is asked of the computed value: the used value would be the room left over.
    const computed = element.computedStyleMap();
    const margin = (side: string): number | null => {
      const value = computed.get(`margin-${side}`);
      return value instanceof CSSUnitValue && value.unit === 'px' ? value.value : null;
    };
    if (style.visibility !== 'visible' || style.display === 'none') continue;
    const hasText = [...element.childNodes].some(
      (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
    );
    const colours: Record<string, string> = { background: toRgb(style.backgroundColor) };
    if (hasText) colours.text = toRgb(style.color);
    for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
      const width = px(style.getPropertyValue(`border-${side.toLowerCase()}-width`));
      if (width && style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none')
        colours.border = toRgb(style.getPropertyValue(`border-${side.toLowerCase()}-color`));
    }
    elements.push({
      where: where(element),
      control: element.matches(CONTROLS),
      box: { width: box.width, height: box.height },
      type: hasText
        ? {
            size: px(style.fontSize) ?? 0,
            lineHeight: px(style.lineHeight),
            weight: Number(style.fontWeight),
            family: (style.fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, ''),
          }
        : undefined,
      spacing: {
        paddingTop: px(style.paddingTop),
        paddingRight: px(style.paddingRight),
        paddingBottom: px(style.paddingBottom),
        paddingLeft: px(style.paddingLeft),
        marginTop: margin('top'),
        marginRight: margin('right'),
        marginBottom: margin('bottom'),
        marginLeft: margin('left'),
        gapRow: px(style.rowGap),
        gapColumn: px(style.columnGap),
      },
      radii: [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
        style.borderBottomLeftRadius,
      ].map((value) => (value.includes('%') ? 9999 : px(value))),
      colours,
      shadow: style.boxShadow,
    });
  }
  return { elements, colourValues, shadowValues };
}

/** The anchor and our page in one picture, at one height, each with its caption. */
async function beside(
  page: Page,
  anchorFile: string,
  ours: Buffer,
  captions: { anchor: string; ours: string },
  path: string,
): Promise<void> {
  const sheet = await page.context().newPage();
  const anchor = readFileSync(anchorFile).toString('base64');
  await sheet.setViewportSize({ width: 2400, height: 900 });
  await sheet.setContent(
    `<body style="margin:0;padding:16px;background:#fff;font:14px sans-serif;display:flex;gap:16px;align-items:flex-start">
      <figure style="margin:0;flex:1"><figcaption id="a" style="padding-bottom:8px"></figcaption>
        <img style="width:100%;border:1px solid #999" src="data:image/jpeg;base64,${anchor}"></figure>
      <figure style="margin:0;flex:1"><figcaption id="o" style="padding-bottom:8px"></figcaption>
        <img style="width:100%;border:1px solid #999" src="data:image/png;base64,${ours.toString('base64')}"></figure>
    </body>`,
  );
  await sheet.locator('#a').evaluate((node, text) => (node.textContent = text), captions.anchor);
  await sheet.locator('#o').evaluate((node, text) => (node.textContent = text), captions.ours);
  await sheet.screenshot({ path, fullPage: true });
  await sheet.close();
}

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
  // Refused unless git ignores the folder: an anchor's pixels must never be committed.
  execFileSync('git', ['check-ignore', '-q', OUT], { cwd: ROOT });
});

for (const piece of PIECES) {
  test(`measures ${piece.name}`, async ({ page }) => {
    test.skip(ASKED.length > 0 && !ASKED.includes(piece.name), 'not asked for');
    const anchorFile = resolve(ROOT, 'docs/design/references', piece.anchor);
    expect(existsSync(anchorFile), `the anchor picture ${piece.anchor}`).toBe(true);

    await page.setViewportSize(piece.viewport);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    const mapbox = watchMapbox(page);
    await page.goto(piece.path);
    await piece.ready(page);
    await page.evaluate(() => document.fonts.ready);
    const noMap = piece.map && (await noMapNotice(page).count()) > 0;
    if (piece.map && !noMap) await mapDrawn(page, mapbox);

    const dir = resolve(OUT, `${piece.name}${noMap ? '-no-map' : ''}`);
    mkdirSync(dir, { recursive: true });
    const shot = { animations: 'disabled', caret: 'hide' } as const;
    const whole = await page.screenshot({ path: resolve(dir, 'page.png'), ...shot });

    let root: string | null = null;
    if (piece.piece) {
      const locator = piece.piece(page);
      await expect(locator, `${piece.name} marks exactly one element`).toHaveCount(1);
      await locator.screenshot({ path: resolve(dir, 'piece.png'), ...shot });
      root = piece.name;
      await locator.evaluate((node, name) => {
        node.setAttribute('data-design-piece', name);
      }, root);
    }

    const measured = await page.evaluate(measureInPage, {
      root,
      colours: TOKENS.colours.map((role) => ({
        name: String(role.name),
        variable: String(role.variable),
      })),
      shadows: ['xs', 'sm', 'md', 'lg', 'xl', 'selected'],
    });
    const result = classify(measured.elements, {
      ...TOKENS,
      colourValues: measured.colourValues,
      shadowValues: measured.shadowValues,
    });
    const text = report({
      piece: piece.name,
      anchor: piece.anchor,
      commit: COMMIT,
      viewport: piece.viewport,
      noMap,
      result,
      skipped: TOKENS.skipped,
    });
    writeFileSync(resolve(dir, 'measure.md'), text);
    writeFileSync(resolve(dir, 'measure.json'), `${JSON.stringify(result, null, 2)}\n`);
    await beside(
      page,
      anchorFile,
      whole,
      {
        anchor: `Anchor: ${piece.anchor}`,
        ours: `Ours: ${piece.name}, made-up records, at ${COMMIT}${noMap ? ' (the base map not drawn)' : ''}`,
      },
      resolve(dir, 'beside.png'),
    );

    console.log(
      `${piece.name}: ${String(result.elements)} elements, ${String(result.raw.length)} values that are not tokens. ${resolve(dir, 'measure.md')}`,
    );
    if (STRICT) {
      expect(noMap, 'a map piece is judged with the base map drawn').toBe(false);
      expect(
        result.raw.map((r) => `${r.family} ${r.value}`),
        'values that are not tokens',
      ).toEqual([]);
    }
  });
}
