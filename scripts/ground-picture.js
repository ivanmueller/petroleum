// Finds cleared sites and roads on a Sentinel-2 satellite picture (F-557-5): bare ground stands out
// from forest, wide patches of it are cleared sites and thin lines of it are roads. Pure functions on
// rows of pixels, no file and no network: scripts/load-ground.js reads the picture and writes the load.
//
// It reads forest only. Harvested and ploughed fields are bare ground too, so where the land around
// is not mostly forest nothing is said to be found (`forest`, below); nor under cloud or its shadow.

/** What the picture must show, as reflectance (0 to 1) and as the plant index (NIR - red) / (NIR + red). */
const BARE = { index: 0.3, red: 0.12, swir: 0.22 };
const LINE = { brighter: 0.018, barer: 0.09, index: 0.45, swir: 0.12 };
const FOREST = { red: 0.05, index: 0.62 };
/** The share of forest within about a kilometre, below which the ground is not read. */
export const FOREST_SHARE = 0.5;
/** Sentinel-2's scene classes: nothing, cloud's shadow, cloud (likely, sure), thin cloud. */
const HIDDEN = new Set([0, 3, 8, 9, 10]);
/** A cleared site's size in hectares. */
const SITE = { least: 0.5, most: 8 };
/** Metres: a wellhead this near a cleared patch is on it; a road this near a mapped one is that one. */
const WELL_M = 120;
const MAPPED_M = 50;
const GAP_M = 80;
const ROAD_LEAST_M = 250;
const WATER_M = 90;

const disk = (r) => {
  const at = [];
  for (let y = -r; y <= r; y += 1)
    for (let x = -r; x <= r; x += 1) if (x * x + y * y <= r * r) at.push([x, y]);
  return at;
};
/** Grown by a disk: a pixel is on when any within `r` is. */
export function grow(mask, w, h, r) {
  const out = new Uint8Array(mask);
  const at = disk(r);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!mask[i]) continue;
      // Inside a patch every neighbour is on already.
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1)
        if (mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w]) continue;
      for (const [dx, dy] of at) {
        const [u, v] = [x + dx, y + dy];
        if (u >= 0 && u < w && v >= 0 && v < h) out[v * w + u] = 1;
      }
    }
  return out;
}
const not = (mask) => mask.map((v) => (v ? 0 : 1));
export const shrink = (mask, w, h, r) => not(grow(not(mask), w, h, r));
const both = (a, b) => a.map((v, i) => (v && b[i] ? 1 : 0));

/** The patches of a mask: each one's pixels' label, and its size, box and hidden share. */
export function patches(mask, w, h, corners = false) {
  const label = new Int32Array(w * h);
  const list = [null];
  const stack = new Int32Array(w * h);
  for (let s = 0; s < mask.length; s += 1) {
    if (!mask[s] || label[s]) continue;
    const n = list.length;
    const p = { n, size: 0, x0: w, x1: -1, y0: h, y1: -1, sx: 0, sy: 0 };
    let top = 0;
    stack[top++] = s;
    label[s] = n;
    while (top > 0) {
      const i = stack[--top];
      const x = i % w;
      const y = (i - x) / w;
      p.size += 1;
      p.sx += x;
      p.sy += y;
      if (x < p.x0) p.x0 = x;
      if (x > p.x1) p.x1 = x;
      if (y < p.y0) p.y0 = y;
      if (y > p.y1) p.y1 = y;
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          if ((dx === 0 && dy === 0) || (!corners && dx !== 0 && dy !== 0)) continue;
          const [u, v] = [x + dx, y + dy];
          if (u < 0 || u >= w || v < 0 || v >= h) continue;
          const j = v * w + u;
          if (mask[j] && !label[j]) {
            label[j] = n;
            stack[top++] = j;
          }
        }
    }
    list.push(p);
  }
  return { label, list };
}
const extent = (p) => Math.max(p.x1 - p.x0, p.y1 - p.y0) + 1;
const keep = ({ label, list }, test) => {
  const on = list.map((p) => (p !== null && test(p) ? 1 : 0));
  return Uint8Array.from(label, (n) => on[n]);
};

/** Each pixel's middle value of the square of `2 * r + 1` cells around it, on every `step`th pixel. */
export function middles(values, w, h, low, high, step = 4, r = 5) {
  const [cw, ch] = [Math.ceil(w / step), Math.ceil(h / step)];
  const BINS = 512;
  const bin = new Uint16Array(cw * ch);
  for (let y = 0; y < ch; y += 1)
    for (let x = 0; x < cw; x += 1) {
      const t = (values[y * step * w + x * step] - low) / (high - low);
      bin[y * cw + x] = Math.max(0, Math.min(BINS - 1, Math.floor(t * BINS)));
    }
  const out = new Float32Array(cw * ch);
  const seen = new Uint16Array(BINS);
  for (let y = 0; y < ch; y += 1) {
    seen.fill(0);
    let count = 0;
    let at = 0;
    let below = 0;
    const [y0, y1] = [Math.max(0, y - r), Math.min(ch - 1, y + r)];
    const column = (x, d) => {
      if (x < 0 || x >= cw) return;
      for (let v = y0; v <= y1; v += 1) {
        const b = bin[v * cw + x];
        seen[b] += d;
        count += d;
        if (b < at) below += d;
      }
    };
    for (let x = 0; x < r; x += 1) column(x, 1);
    for (let x = 0; x < cw; x += 1) {
      column(x + r, 1);
      column(x - r - 1, -1);
      const half = count / 2;
      while (below > half) below -= seen[--at];
      while (below + seen[at] <= half) below += seen[at++];
      out[y * cw + x] = low + ((at + 0.5) / BINS) * (high - low);
    }
  }
  return (i) => out[Math.floor(Math.floor(i / w) / step) * cw + Math.floor((i % w) / step)];
}

/** The mean over the square of `2 * r + 1` pixels around each pixel. */
export function means(values, w, h, r) {
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let row = 0;
    for (let x = 0; x < w; x += 1) {
      row += values[y * w + x];
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const [x0, x1] = [Math.max(0, x - r), Math.min(w, x + r + 1)];
      const [y0, y1] = [Math.max(0, y - r), Math.min(h, y + r + 1)];
      const at = (u, v) => sums[v * (w + 1) + u];
      out[y * w + x] =
        (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / ((x1 - x0) * (y1 - y0));
    }
  return out;
}

/** Thinned to lines one pixel wide (Zhang and Suen). */
export function thin(mask, w, h) {
  const m = new Uint8Array(mask);
  for (let x = 0; x < w; x += 1) m[x] = m[(h - 1) * w + x] = 0;
  for (let y = 0; y < h; y += 1) m[y * w] = m[y * w + w - 1] = 0;
  let live = [];
  m.forEach((v, i) => v && live.push(i));
  for (let changed = true; changed;) {
    changed = false;
    for (const second of [false, true]) {
      const gone = [];
      for (const i of live) {
        const p = [
          m[i - w],
          m[i - w + 1],
          m[i + 1],
          m[i + w + 1],
          m[i + w],
          m[i + w - 1],
          m[i - 1],
          m[i - w - 1],
        ];
        let on = 0;
        let turns = 0;
        for (let k = 0; k < 8; k += 1) {
          on += p[k];
          if (!p[k] && p[(k + 1) % 8]) turns += 1;
        }
        if (on < 2 || on > 6 || turns !== 1) continue;
        const [n, , e, , s, , o] = p;
        if (second ? n * e * o || n * s * o : n * e * s || e * s * o) continue;
        gone.push(i);
      }
      for (const i of gone) m[i] = 0;
      if (gone.length > 0) changed = true;
      live = live.filter((i) => m[i]);
    }
  }
  return m;
}

/** How much of the smallest outward-bent outline around a patch it fills: a neat pad does nearly all. */
function solidity(label, p, w) {
  const points = [];
  for (let y = p.y0; y <= p.y1; y += 1) {
    let [a, b] = [-1, -1];
    for (let x = p.x0; x <= p.x1; x += 1)
      if (label[y * w + x] === p.n) {
        if (a < 0) a = x;
        b = x;
      }
    points.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]);
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const side = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  const hull = [...side(points), ...side(points.toReversed())];
  let twice = 0;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    twice += a[0] * b[1] - a[1] * b[0];
  });
  return twice === 0 ? 0 : p.size / (Math.abs(twice) / 2);
}

/** A one-pixel line's runs, each from an end or a fork to the next, as pixel places. */
export function traced(line, w, h) {
  const near = (i) => {
    const x = i % w;
    const out = [];
    for (let dy = -1; dy <= 1; dy += 1)
      for (let dx = -1; dx <= 1; dx += 1) {
        const j = i + dy * w + dx;
        if ((dx || dy) && x + dx >= 0 && x + dx < w && j >= 0 && j < w * h && line[j]) out.push(j);
      }
    // Straight before slanting, so a step in a line is not a fork.
    return out.filter((j) => {
      const [dx, dy] = [(j % w) - x, Math.floor(j / w) - Math.floor(i / w)];
      return dx === 0 || dy === 0 || !(line[i + dx] || line[i + dy * w]);
    });
  };
  const done = new Set();
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  const runs = [];
  const walk = (from, to) => {
    const run = [from, to];
    done.add(key(from, to));
    for (let [last, at] = [from, to]; ;) {
      const next = near(at).filter((j) => j !== last);
      if (next.length !== 1 || done.has(key(at, next[0]))) break;
      done.add(key(at, next[0]));
      run.push(next[0]);
      [last, at] = [at, next[0]];
    }
    runs.push(run);
  };
  const on = [];
  line.forEach((v, i) => v && on.push(i));
  for (const ends of [true, false])
    for (const i of on) {
      const next = near(i);
      if (ends && next.length === 2) continue;
      for (const j of next) if (!done.has(key(i, j))) walk(i, j);
    }
  return runs.map((run) => run.map((i) => [(i % w) + 0.5, Math.floor(i / w) + 0.5]));
}

/** A line with the points that move it less than `tolerance` taken out (Douglas and Peucker). */
export function simpler(points, tolerance) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const long = Math.hypot(dx, dy);
  let [far, at] = [0, 0];
  points.forEach(([x, y], i) => {
    const d =
      long === 0
        ? Math.hypot(x - a[0], y - a[1])
        : Math.abs(dx * (y - a[1]) - dy * (x - a[0])) / long;
    if (d > far) [far, at] = [d, i];
  });
  if (far <= tolerance) return [a, b];
  return [
    ...simpler(points.slice(0, at + 1), tolerance).slice(0, -1),
    ...simpler(points.slice(at), tolerance),
  ];
}

function marked(places, w, h) {
  const mask = new Uint8Array(w * h);
  for (const [x, y] of places) {
    const [u, v] = [Math.floor(x), Math.floor(y)];
    if (u >= 0 && u < w && v >= 0 && v < h) mask[v * w + u] = 1;
  }
  return mask;
}
function drawn(lines, w, h) {
  const places = [];
  for (const line of lines)
    line.slice(1).forEach(([x, y], i) => {
      const [u, v] = line[i];
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x - u), Math.abs(y - v))));
      for (let k = 0; k <= n; k += 1) places.push([u + ((x - u) * k) / n, v + ((y - v) * k) / n]);
    });
  return marked(places, w, h);
}

/**
 * What a picture shows. `bands` are reflectances (red, green, nir, swir) and `scl` the scene's own
 * classes, all `w` by `h`; `metres` is a pixel's side; `wells` and `roads` are what is on record, in
 * pixels, reaching past the edges. Answers the cleared sites, the roads that no record has, and
 * `read`: 1 for each pixel whose ground could be read.
 */
export function readPicture({ bands, scl, w, h, metres, wells, roads }) {
  const { red, green, nir, swir } = bands;
  const px = (m) => Math.max(1, Math.round(m / metres));
  const all = w * h;
  const where = (test) => {
    const mask = new Uint8Array(all);
    for (let i = 0; i < all; i += 1) if (test(i)) mask[i] = 1;
    return mask;
  };
  const index = Float32Array.from(red, (r, i) => (nir[i] - r) / (nir[i] + r + 1e-6));

  const blank = where((i) => HIDDEN.has(scl[i]));
  const hidden = grow(grow(shrink(blank, w, h, 3), w, h, 3), w, h, px(80));
  const wet = where((i) => !hidden[i] && green[i] > nir[i]);
  // Of the land that can be seen: a lake or a cloud is not farmland.
  const land = where((i) => !hidden[i] && !wet[i]);
  const forested = where((i) => land[i] && red[i] < FOREST.red && index[i] > FOREST.index);
  const [some, of] = [forested, land].map((mask) => means(mask, w, h, px(1000)));
  const forest = some.map((v, i) => (of[i] < 0.1 ? 0 : v / of[i]));
  const read = where((i) => !hidden[i] && forest[i] >= FOREST_SHARE);

  const water = keep(patches(grow(wet, w, h, 1), w, h, true), (p) => extent(p) * metres >= 600);
  const shore = grow(water, w, h, px(WATER_M));

  const bare = where(
    (i) => !hidden[i] && index[i] < BARE.index && red[i] > BARE.red && swir[i] > BARE.swir,
  );
  const wide = both(grow(grow(shrink(bare, w, h, 2), w, h, 2), w, h, 1), bare);
  const found = patches(wide, w, h);
  const usual = middles(index, w, h, -0.2, 1);
  const usualRed = middles(red, w, h, 0, 0.4);

  const atWell = marked(wells, w, h);
  const nearWell = grow(atWell, w, h, px(WELL_M));
  const mapped = grow(drawn(roads, w, h), w, h, px(MAPPED_M));

  // Thin bare lines, brighter and barer than the ground around them.
  const lines = where(
    (i) =>
      bare[i] ||
      (!hidden[i] &&
        red[i] - usualRed(i) > LINE.brighter &&
        usual(i) - index[i] > LINE.barer &&
        index[i] < LINE.index &&
        swir[i] > LINE.swir),
  );
  const joined = shrink(grow(lines, w, h, 1), w, h, 1);
  const thinned = thin(
    keep(patches(joined, w, h, true), (p) => p.size > 25),
    w,
    h,
  );

  const hectares = (p) => (p.size * metres * metres) / 10_000;
  const share = (p, mask) => {
    let n = 0;
    for (let y = p.y0; y <= p.y1; y += 1)
      for (let x = p.x0; x <= p.x1; x += 1)
        if (found.label[y * w + x] === p.n && mask[y * w + x]) n += 1;
    return n / p.size;
  };
  // A cut block's ground is bare or young all around; a pad's is forest.
  const cut = where((i) => usual(i) < 0.38);
  const roadside = grow(thinned, w, h, 2).map((v, i) => (v || mapped[i] ? 1 : 0));
  // One that a cloud covers in part would be given too small a size.
  const cloudside = grow(hidden, w, h, 2);
  const sites = found.list.filter((p) => {
    if (p === null) return false;
    const ha = hectares(p);
    if (ha < SITE.least || ha > SITE.most || Math.min(p.x1 - p.x0, p.y1 - p.y0) + 1 < 5)
      return false;
    if (share(p, read) < 0.9 || share(p, water) > 0 || share(p, cloudside) > 0) return false;
    const neat = solidity(found.label, p, w);
    if (share(p, nearWell) > 0.2) return neat >= 0.6;
    const fills = p.size / ((p.x1 - p.x0 + 1) * (p.y1 - p.y0 + 1));
    return (
      neat >= 0.82 &&
      fills >= 0.62 &&
      share(p, shore) < 0.2 &&
      share(p, cut) < 0.5 &&
      share(p, roadside) > 0
    );
  });
  const onSite = new Uint8Array(found.list.length);
  for (const p of sites) onSite[p.n] = 1;
  const siteMask = Uint8Array.from(found.label, (n) => onSite[n]);
  // Bare patches too large or too rough to be a site: cut blocks, pits, bars of a river.
  const other = grow(
    keep(found, (p) => !onSite[p.n] && hectares(p) > SITE.least),
    w,
    h,
    3,
  );

  const crowd = means(thinned, w, h, 12);
  const free = where(
    (i) =>
      thinned[i] &&
      read[i] &&
      !mapped[i] &&
      !shore[i] &&
      !cut[i] &&
      !other[i] &&
      !siteMask[i] &&
      crowd[i] <= 0.08,
  );
  // Runs a gap apart are one road; a road must come from a site with a well, or lead to one found.
  const groups = patches(grow(free, w, h, px(GAP_M / 2)), w, h, true);
  const size = new Map();
  free.forEach((v, i) => {
    if (!v) return;
    const g = groups.label[i];
    const [x, y] = [i % w, Math.floor(i / w)];
    const b = size.get(g) ?? { x0: x, x1: x, y0: y, y1: y, n: 0 };
    size.set(g, {
      x0: Math.min(b.x0, x),
      x1: Math.max(b.x1, x),
      y0: Math.min(b.y0, y),
      y1: Math.max(b.y1, y),
      n: b.n + 1,
    });
  });
  const reached = new Set();
  const beside = grow(siteMask, w, h, px(60));
  groups.label.forEach((g, i) => g && beside[i] && reached.add(g));
  const kept = where((i) => {
    if (!free[i]) return false;
    const g = groups.label[i];
    const b = size.get(g);
    const long = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
    // A road goes somewhere: its pixels are few for the way it covers.
    return reached.has(g) && long * metres >= ROAD_LEAST_M && b.n < long * 2.2;
  });
  const long = (line) =>
    line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - line[i][0], y - line[i][1]), 0) *
    metres;
  const newRoads = traced(kept, w, h)
    .filter((line) => long(line) >= 60)
    .map((line) => simpler(line, 0.8));

  return {
    sites: sites.map((p) => {
      const [x, y] = [p.sx / p.size + 0.5, p.sy / p.size + 0.5];
      const ha = hectares(p);
      const reach = Math.max(WELL_M, Math.sqrt((ha * 10_000) / Math.PI) + 40) / metres;
      return {
        x,
        y,
        hectares: Math.round(ha * 10) / 10,
        box: [p.x0, p.y0, p.x1 + 1, p.y1 + 1],
        wells: wells.filter(([u, v]) => Math.hypot(u - x, v - y) <= reach).length,
      };
    }),
    roads: newRoads,
    // A speck the scene calls cloud is too small to widen, and often a bright pad: a site is still
    // looked for there, but the ground does not count as read.
    read: read.map((v, i) => (blank[i] ? 0 : v)),
  };
}
