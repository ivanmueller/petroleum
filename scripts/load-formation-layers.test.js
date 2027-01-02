// Tests of scripts/load-formation-layers.js (F-261 part 2): the lattice around the wells, and
// the grids turned into one transaction that replaces the copy under the size guard. Made-up
// wells and grids only; the download and the cutting of the Survey's grids are tried by hand.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  emptyBoxes,
  keptCells,
  latticeOf,
  parcelBoxes,
  parcelCells,
  PARCEL_KM,
} from './load-formation-layers.js';

// What a loader workflow hands every write (F-323-2): the applied migrations' fingerprint.
process.env.PETRO_MIGRATIONS_APPLIED = 'a'.repeat(32);

const SCRIPT = fileURLToPath(new URL('./load-formation-layers.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'load-formation-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (...args) =>
  spawnSync(process.execPath, ['--experimental-strip-types', SCRIPT, ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });

// One well at a cell's own centre: column -7306, row 6043.
const wells = join(dir, 'wells.csv');
writeFileSync(wells, '-116.896,54.387,-116.896,54.387\nnot,a,well,line\n');
// No parcel on sale, and one 60 km east of the well.
const noParcels = join(dir, 'no-parcels.csv');
writeFileSync(noParcels, '');
const parcels = join(dir, 'parcels.csv');
writeFileSync(parcels, '-116.01,54.38,-115.97,54.4\n');
const URL_ = 'https://example.blob.core.windows.net/gfa/Modelled%20elevation%20surfaces.zip';

/** The lattice the script prints for the wells: its edges and its size. */
function lattice(land = noParcels) {
  const result = run('lattice', wells, land);
  assert.equal(result.status, 0, result.stderr);
  const [west, south, east, north, columns, rows] = result.stdout.trim().split(' ').map(Number);
  return { west, south, east, north, columns, rows };
}

/** Writes the 180 grids: every cell the same, from the tops and bases given by zone. */
function writeGrids(into, cells, layers, change = () => undefined) {
  for (let zone = 1; zone <= 90; zone += 1) {
    const [top, base] = layers[zone] ?? [-9999, -9999];
    for (const [kind, value] of [
      ['top', top],
      ['base', base],
    ]) {
      const grid = new Float32Array(cells).fill(value);
      change(kind, zone, grid);
      writeFileSync(
        join(into, `${kind}_${String(zone).padStart(2, '0')}.bil`),
        new Uint8Array(grid.buffer),
      );
    }
  }
}

// Sealed, as the model's zones are: each base is the top of the layer beneath.
const LAYERS = {
  1: [840.6, 830.2],
  3: [830.2, -2252.1],
  68: [-2252.1, -2722.3],
  90: [-2722.3, -6000],
};

describe('load-formation-layers', () => {
  test('prints the lattice that holds the wells with 10 km about them', () => {
    const { west, south, east, north, columns, rows } = lattice();
    // About 1 km a cell: 10 km each way and the well's own cell, edges half a cell beyond.
    assert.equal(columns, 21);
    assert.equal(rows, 23);
    assert.ok(Math.abs(west - (-7306 - 10.5) * 0.016) < 1e-6);
    assert.ok(Math.abs(east - (-7306 + 10.5) * 0.016) < 1e-6);
    assert.ok(Math.abs(south - (6043 - 11.5) * 0.009) < 1e-6);
    assert.ok(Math.abs(north - (6043 + 11.5) * 0.009) < 1e-6);
  });

  test('keeps the cells within 10 km, each zone in whole metres, absent zones empty', () => {
    const { columns, rows } = lattice();
    const grids = join(dir, 'grids');
    mkdirSync(grids);
    writeGrids(grids, columns * rows, LAYERS);
    const result = run('load', grids, wells, noParcels, URL_, '2026-11-02', '1000');
    assert.equal(result.status, 0, result.stderr);
    const sql = result.stdout;
    const rowsOut = sql.split('\n').filter((line) => /^-?\d+,\d+,"\{/.test(line));
    // A disc of 10 km on a lattice of about 1 km: some 300 cells, never the corners.
    assert.ok(rowsOut.length > 250 && rowsOut.length < columns * rows, String(rowsOut.length));
    assert.match(
      result.stderr,
      new RegExp(`${String(rowsOut.length)} cells within 10 km of 1 wells`),
    );
    assert.match(result.stderr, / 0 cells whose layers do not stack exactly/);
    // The well's own cell, with its four layers in whole metres and nothing between.
    const own = rowsOut.find((line) => line.startsWith('-7306,6043,'));
    assert.ok(own);
    const [tops, bases] = [...own.matchAll(/"\{([^}]*)\}"/g)].map((m) => m[1].split(','));
    assert.equal(tops.length, 90);
    assert.equal(bases.length, 90);
    assert.deepEqual([tops[0], bases[0]], ['841', '830']);
    assert.deepEqual([tops[2], bases[2]], ['830', '-2252']);
    assert.deepEqual([tops[67], bases[67]], ['-2252', '-2722']);
    assert.deepEqual([tops[89], bases[89]], ['-2722', '-6000']);
    assert.equal(tops.filter((value) => value === 'NULL').length, 86);
    // One transaction: the copy emptied, the load recorded, the size guard inside it.
    assert.match(
      sql,
      /^\\set ON_ERROR_STOP on\nbegin isolation level read committed;\nset local lock_timeout = '10min';\nselect pg_advisory_xact_lock\(732303230325\);\nselect pg_advisory_xact_lock_shared\(732303230323\);\ndo \$\$ begin if [^\n]+ is distinct from 'a{32}' then raise exception [^\n]+ end \$\$;/,
    );
    assert.ok(
      sql.indexOf('truncate petro.formation_cells;') < sql.indexOf('copy petro.formation_cells'),
    );
    assert.match(
      sql,
      /values \('https:\/\/example\.blob\.core\.windows\.net\/gfa\/Modelled%20elevation%20surfaces\.zip', '2026-11-02'::date, 'Geological Framework of Alberta, Version 4', 0\.016, 0\.009, \d+\);/,
    );
    assert.match(sql, /pg_database_size\(current_database\(\)\) \+ 1000 > 471859200/);
    assert.ok(sql.indexOf('raise exception') < sql.indexOf('commit;'));
  });

  test('counts a cell whose layers do not stack, and drops a zone with no thickness', () => {
    const { columns, rows } = lattice();
    const grids = join(dir, 'gap');
    mkdirSync(grids);
    const middle = 11 * columns + 10;
    writeGrids(grids, columns * rows, { ...LAYERS, 50: [100, 100] }, (kind, zone, grid) => {
      // In the well's own cell the third zone's base lies above the next layer's top.
      if (kind === 'base' && zone === 3) grid[middle] = -2000;
    });
    const result = run('load', grids, wells, noParcels, URL_, '-', '0');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, / 1 cells whose layers do not stack exactly/);
    const own = result.stdout.split('\n').find((line) => line.startsWith('-7306,6043,'));
    const [tops] = [...own.matchAll(/"\{([^}]*)\}"/g)].map((m) => m[1].split(','));
    assert.equal(tops[49], 'NULL');
    assert.match(result.stdout, /values \('https:[^']+', null, /);
  });

  test('refuses a missing grid, a grid of the wrong size and bad arguments', () => {
    const { columns, rows } = lattice();
    const grids = join(dir, 'short');
    mkdirSync(grids);
    let result = run('load', grids, wells, noParcels, URL_, '-', '0');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /top_01\.bil is missing/);
    writeGrids(grids, columns * rows - 1, LAYERS);
    result = run('load', grids, wells, noParcels, URL_, '-', '0');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /holds \d+ bytes, not \d+/);
    assert.equal(
      run('load', grids, wells, noParcels, 'http://example.test/x.zip', '-', '0').status,
      2,
    );
    assert.equal(run('load', grids, wells, noParcels, URL_, 'yesterday', '0').status, 2);
    assert.equal(run('load', grids, wells, noParcels, URL_, '-', '-5').status, 2);
    assert.equal(run().status, 2);
    // No well: nothing to build a lattice around.
    const none = join(dir, 'none.csv');
    writeFileSync(none, '');
    assert.equal(run('lattice', none, noParcels).status, 1);
    assert.equal(run('lattice', none, parcels).status, 1);
    assert.equal(run('lattice', wells).status, 2);
  });

  // F-574: the ground under the parcels on sale.
  test('keeps the cells around a parcel too, and those of the well as before', () => {
    const { columns, rows } = lattice(parcels);
    const grids = join(dir, 'parcel-grids');
    mkdirSync(grids);
    writeGrids(grids, columns * rows, LAYERS);
    const result = run('load', grids, wells, parcels, URL_, '-', '0');
    assert.equal(result.status, 0, result.stderr);
    const cells = result.stdout
      .split('\n')
      .filter((line) => /^-?\d+,\d+,"\{/.test(line))
      .map((line) => line.split(',', 2).map(Number));
    const own = parcelCells({ west: -116.01, south: 54.38, east: -115.97, north: 54.4 });
    const [there, near] = [[], []];
    for (const [x, y] of cells)
      (x >= own.x0 && x <= own.x1 && y >= own.y0 && y <= own.y1 ? there : near).push([x, y]);
    // The whole rectangle, its corners too; and the well's disc, nothing between the two.
    assert.equal(there.length, (own.x1 - own.x0 + 1) * (own.y1 - own.y0 + 1));
    assert.ok(near.length > 250 && near.length < 483);
    assert.ok(near.every(([x]) => Math.abs(x + 7306) <= 10));
    assert.match(result.stderr, /around 1 parcels on sale/);
    assert.match(result.stderr, /; 0 parcels with no cell in their own box/);
  });

  test('keeps every cell the page asks for, and a cell of both once', () => {
    const points = [[-116, 54]];
    const box = { west: -116.005, south: 54.001, east: -115.99, north: 54.01 };
    const found = latticeOf(points, [box]);
    const both = keptCells(points, [box], found);
    const { x0, x1, y0, y1 } = parcelCells(box);
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0; x <= x1; x += 1)
        assert.equal(both[(found.y1 - y) * found.columns + x - found.x0], 1);
    assert.deepEqual(keptCells(points, [], found), keptCells(points, [], latticeOf(points, [box])));
  });

  test('a parcel’s cells are those its page’s map asks the Worker for', () => {
    const source = (path) =>
      readFileSync(fileURLToPath(new URL(`../apps/${path}`, import.meta.url)), 'utf8');
    assert.match(
      source('console/src/parcel/landView.ts'),
      new RegExp(`^export const MAP_KM = ${String(PARCEL_KM)};$`, 'm'),
    );
    // The page's widening and the Worker's rounding, as they stand.
    const holders = source('console/src/parcel/holders.ts');
    const perDegree = Number(/^const KM_A_DEGREE = ([\d.]+);$/m.exec(holders)?.[1]);
    assert.match(holders, /const up = km \/ KM_A_DEGREE;/);
    assert.match(
      holders,
      /up \/ Math\.cos\(\(Math\.max\(Math\.abs\(box\.south\), Math\.abs\(box\.north\)\)/,
    );
    assert.match(source('console/src/api/around.ts'), /\.toFixed\(5\)/);
    const sent = (degrees) => Number(degrees.toFixed(5));
    const worker = source('api/src/formation.ts');
    for (const [edge, side, round, step] of [
      ['x0', 'west', 'floor', 'LON'],
      ['x1', 'east', 'ceil', 'LON'],
      ['y0', 'south', 'floor', 'LAT'],
      ['y1', 'north', 'ceil', 'LAT'],
    ])
      assert.ok(worker.includes(`${edge}: Math.${round}(box.${side} / FORMATION_${step}_STEP)`));
    const up = PARCEL_KM / perDegree;
    for (const north of [49.5, 54.0045, 59.9]) {
      const across = up / Math.cos((north * Math.PI) / 180);
      const box = { west: -117.301, south: north - 0.02, east: -117.25, north };
      assert.deepEqual(parcelCells(box), {
        x0: Math.floor(sent(box.west - across) / 0.016),
        x1: Math.ceil(sent(box.east + across) / 0.016),
        y0: Math.floor(sent(box.south - up) / 0.009),
        y1: Math.ceil(sent(north + up) / 0.009),
      });
    }
    // R1-01: 53.819998… is sent as 53.82, which is a row further.
    assert.equal(parcelCells({ west: -117, south: 53.7, east: -116.9, north: 53.73007 }).y1, 5981);
  });

  test('refuses a parcel it cannot read, without a word of it', () => {
    assert.deepEqual(parcelBoxes(''), []);
    assert.equal(parcelBoxes('-116,54,-116,54\n').length, 1);
    for (const line of [
      '-116,54,-115.9',
      '-116,54,-115.9,54.1,1',
      '-116,54,,54.1',
      '-116,54,x,54.1',
      '-115,54,-116,54.1',
      '-116,54.2,-115.9,54.1',
      '-121,54,-115.9,54.1',
      '-116,54,-109,54.1',
      '-116,40,-115.9,54.1',
      '-116,54,-115.9,61',
      '54,-116,54.1,-115.9',
    ]) {
      const bad = join(dir, 'bad.csv');
      writeFileSync(bad, `-116,54,-115.9,54.1\n${line}\n`);
      const out = run('lattice', wells, bad);
      assert.equal(out.status, 1, line);
      assert.equal(out.stderr, 'A parcel is not in the form expected; nothing was loaded.\n');
    }
  });

  test('counts the parcels with nothing in their own box', () => {
    const box = { west: -116, south: 54, east: -115.9, north: 54.1 };
    const at = { x: Math.round(-115.95 / 0.016), y: Math.round(54.05 / 0.009) };
    assert.equal(emptyBoxes([at], [box]), 0);
    assert.equal(emptyBoxes([{ ...at, x: at.x + 20 }], [box, box]), 2);
  });

  test('the workflow lists the parcels on sale, and stops at none where there are sales', () => {
    const workflow = readFileSync(
      fileURLToPath(new URL('../.github/workflows/load-formation-layers.yml', import.meta.url)),
      'utf8',
    );
    const rest = workflow.split('      - name: List the wells and parcels loaded\n')[1].split('\n');
    const body = [];
    for (const line of rest.slice(rest.indexOf('        run: |') + 1)) {
      if (line !== '' && !line.startsWith('          ')) break;
      body.push(line.slice(10));
    }
    let n = 0;
    const list = (land, sales) => {
      const root = join(dir, `step-${String((n += 1))}`);
      mkdirSync(join(root, 'bin'), { recursive: true });
      const psql = join(root, 'bin', 'psql');
      writeFileSync(
        psql,
        `#!/bin/bash
case "\${@: -1}" in
  *distinct*) exit 9 ;;
  *land_sale_parcels*"sale_date >= "*) printf -- '${land}' ;;
  *land_sale_loads*) echo ${sales} ;;
  *st37_wells*) echo '-116.896,54.387,-116.896,54.387' ;;
  *) exit 9 ;;
esac
`,
      );
      chmodSync(psql, 0o755);
      const env = join(root, 'env');
      writeFileSync(env, '');
      const out = spawnSync('bash', ['-e', '-c', body.join('\n')], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        encoding: 'utf8',
        env: {
          PATH: `${join(root, 'bin')}:${process.env.PATH}`,
          ...{ RUNNER_TEMP: root, GITHUB_ENV: env, PETROLEUM_STAGING_DB_URL: 'x' },
        },
      });
      return { ...out, env: readFileSync(env, 'utf8') };
    };
    const both = list('-116.01,54.38,-115.97,54.4\\n'.repeat(2), 3);
    assert.equal(both.status, 0, both.stderr);
    assert.match(both.stdout, /1 wells, 2 parcels on sale; the lattice is \d+ by \d+ cells/);
    assert.doesNotMatch(both.stdout + both.stderr, /54\.38/);
    const wide = Number(/^COLUMNS=(\d+)$/m.exec(both.env)?.[1]);
    const none = list('', 3);
    assert.equal(none.status, 1);
    assert.match(none.stdout, /No parcel whose sale is to come/);
    assert.equal(none.env, '');
    const empty = list('', 0);
    assert.equal(empty.status, 0, empty.stderr);
    assert.match(empty.env, /^COLUMNS=21$/m);
    assert.ok(wide > 60);
    assert.match(workflow, /wells\.csv" "\$RUNNER_TEMP\/gfa\/parcels\.csv" \\\n\s+"\$SOURCE_URL"/);
  });
});
