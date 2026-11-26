import { describe, expect, it } from 'vitest';

import { arcgisSquareUrl, crc32, pictureType, pictureUrl } from './map-layers';
import type { MapLayerSource } from './map-layers-db';

// The shared layer code's helpers (F-107): addresses built for outside services, and the check
// of a picture passed on. The layer routes themselves are tested in petroleum-layers.test.ts.
// Every service, address and value is synthetic.
const SERVICE = 'https://services.example.com/rest/services/Rail/FeatureServer/0';
const LAYER = '00000000-0000-4000-8000-0000000a1a01';
/** A real 1-pixel PNG. */
const ONE_PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const ONE_PIXEL_BYTES = Uint8Array.from(atob(ONE_PIXEL), (c) => c.charCodeAt(0));
const source: MapLayerSource = {
  id: LAYER,
  organizationId: 'org-a',
  kind: 'arcgis_features',
  url: SERVICE,
  wmsLayers: null,
  idField: 'OBJECTID',
  colourField: 'OWNER',
  alsoFields: [],
  onlyField: null,
  onlyValues: [],
  definitionExpression: null,
  tileLevels: null,
};

describe('addresses built for a map square', () => {
  it('asks ArcGIS for the square, simplified, with only the id and colour fields', () => {
    const url = new URL(arcgisSquareUrl(source, { z: 6, x: 12, y: 21 }));
    expect(url.origin + url.pathname).toBe(`${SERVICE}/query`);
    expect(url.searchParams.get('f')).toBe('geojson');
    expect(url.searchParams.get('outFields')).toBe('OBJECTID,OWNER');
    expect(url.searchParams.get('geometry')?.split(',')).toHaveLength(4);
    expect(url.searchParams.get('resultType')).toBe('tile');
  });

  it('asks an ArcGIS map, an image service and a WMS service for a picture', () => {
    const tile = { z: 1, x: 1, y: 1 };
    expect(
      pictureUrl(
        { ...source, kind: 'arcgis_image', url: 'https://m.example.ca/S/MapServer' },
        tile,
      ),
    ).toMatch(
      /^https:\/\/m\.example\.ca\/S\/MapServer\/export\?bbox=0\.00%2C-20037508\.34%2C20037508\.34%2C0\.00&/,
    );
    expect(
      pictureUrl(
        { ...source, kind: 'arcgis_image', url: 'https://m.example.ca/S/ImageServer' },
        tile,
      ),
    ).toContain('/ImageServer/exportImage?');
    const wms = new URL(
      pictureUrl(
        { ...source, kind: 'wms', url: 'https://m.example.ca/wms', wmsLayers: 'crops' },
        tile,
      ),
    );
    expect(wms.searchParams.get('LAYERS')).toBe('crops');
    expect(wms.searchParams.get('CRS')).toBe('EPSG:3857');
  });
});

describe('pictureType (Codex’s reviews of 4026e22, b9746f9 and aca667e)', () => {
  /** A minimal JPEG: start, a quantization table, a frame, a scan with two bytes of data, end. */
  const jpeg = new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xdb,
    0x00,
    0x43,
    0x00,
    ...Array.from({ length: 64 }, () => 1),
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    0x00,
    0x01,
    0x00,
    0x01,
    0x01,
    0x01,
    0x11,
    0x00,
    0xff,
    0xda,
    0x00,
    0x08,
    0x01,
    0x01,
    0x00,
    0x00,
    0x3f,
    0x00,
    0x12,
    0x34,
    0xff,
    0xd9,
  ]);

  /** A PNG chunk with its length and correct checksum. */
  function chunk(type: string, data: Uint8Array): number[] {
    const body = new Uint8Array([...new TextEncoder().encode(type), ...data]);
    const crc = crc32(body, 0, body.length);
    const n = data.length;
    return [
      n >>> 24,
      (n >>> 16) & 255,
      (n >>> 8) & 255,
      n & 255,
      ...body,
      crc >>> 24,
      (crc >>> 16) & 255,
      (crc >>> 8) & 255,
      crc & 255,
    ];
  }

  it('takes whole PNGs and JPEGs', async () => {
    expect(await pictureType(ONE_PIXEL_BYTES)).toBe('image/png');
    expect(await pictureType(jpeg)).toBe('image/jpeg');
    expect(await pictureType(new Uint8Array([...jpeg, 0, 0]))).toBe('image/jpeg');
  });

  it('refuses wrappers with a picture’s markers around anything else', async () => {
    const text = [...new TextEncoder().encode('<b>not a picture</b>')];
    // A PNG signature with IHDR and IEND where they would be, but no real chunks.
    const fakePng = new Uint8Array(57);
    fakePng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    fakePng.set([0x49, 0x48, 0x44, 0x52], 12);
    fakePng.set([0x49, 0x45, 0x4e, 0x44], 49);
    // A PNG whose checksum is wrong, cut short, or without an end.
    const wrongCrc = ONE_PIXEL_BYTES.slice();
    wrongCrc[29] = (wrongCrc[29] ?? 0) ^ 0xff;
    // A PNG of good chunks with text for its picture data (Codex's re-review of aca667e).
    const header = new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
    const textInside = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', header),
      ...chunk('IDAT', new Uint8Array(text)),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
    for (const bad of [
      fakePng,
      wrongCrc,
      textInside,
      ONE_PIXEL_BYTES.slice(0, ONE_PIXEL_BYTES.length - 12),
      new Uint8Array([0xff, 0xd8, 0xff, ...text, 0xff, 0xd9]),
      new Uint8Array([0xff, 0xd8, ...text, 0xff, 0xd9]),
      // Empty frame and scan headers (Codex's re-review of aca667e).
      new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x02, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]),
      // A JPEG without its quantization table, or with a non-zero byte after its end.
      jpeg.filter((_, k) => k < 2 || k > 70),
      new Uint8Array([...jpeg, 0x41]),
      new Uint8Array(0),
    ]) {
      expect(await pictureType(bad)).toBeNull();
    }
  });

  it('takes a PNG with real picture data built the same way', async () => {
    const { deflateSync } = await import('node:zlib');
    const header = new Uint8Array([0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    // One row: its filter byte and two RGB pixels.
    const pixels = deflateSync(new Uint8Array([0, 255, 0, 0, 0, 0, 255]));
    const png = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', header),
      ...chunk('IDAT', new Uint8Array(pixels)),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
    expect(await pictureType(png)).toBe('image/png');
    // The same with one pixel too few.
    const short = deflateSync(new Uint8Array([0, 255, 0, 0]));
    const tooShort = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', header),
      ...chunk('IDAT', new Uint8Array(short)),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
    expect(await pictureType(tooShort)).toBeNull();
    // Rows to spare after the last: refused at the first byte too many.
    const extra = deflateSync(new Uint8Array([0, 255, 0, 0, 0, 0, 255, 0, 1, 2, 3, 4, 5, 6]));
    const tooLong = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', header),
      ...chunk('IDAT', new Uint8Array(extra)),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
    expect(await pictureType(tooLong)).toBeNull();
    // Larger than any map square or legend picture: refused before unpacking.
    const big = new Uint8Array([0, 0, 2, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    const tooWide = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', big),
      ...chunk('IDAT', new Uint8Array(deflateSync(new Uint8Array(1 + 513 * 3)))),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
    expect(await pictureType(tooWide)).toBeNull();
  });

  it('refuses a PNG row filter PNG does not have, and empty JPEG tables (Codex’s re-review of d9477cc)', async () => {
    const { deflateSync } = await import('node:zlib');
    const header = new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    const filter255 = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', header),
      ...chunk('IDAT', new Uint8Array(deflateSync(new Uint8Array([255, 0, 0, 0])))),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
    expect(await pictureType(filter255)).toBeNull();
    // The same row with filter 1 (Sub) is a picture.
    const filter1 = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk('IHDR', header),
      ...chunk('IDAT', new Uint8Array(deflateSync(new Uint8Array([1, 0, 0, 0])))),
      ...chunk('IEND', new Uint8Array(0)),
    ]);
    expect(await pictureType(filter1)).toBe('image/png');
    // The minimal JPEG with an empty quantization table, or a quantization table cut short.
    const emptyTable = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x02, ...jpeg.slice(71)]);
    expect(await pictureType(emptyTable)).toBeNull();
    const cutTable = new Uint8Array([
      0xff,
      0xd8,
      0xff,
      0xdb,
      0x00,
      0x22,
      0x00,
      ...Array.from({ length: 32 }, () => 1),
      ...jpeg.slice(71),
    ]);
    expect(await pictureType(cutTable)).toBeNull();
    // A Huffman table of no codes.
    const emptyHuffman = new Uint8Array([
      ...jpeg.slice(0, 71),
      0xff,
      0xc4,
      0x00,
      0x13,
      0x00,
      ...Array.from({ length: 16 }, () => 0),
      ...jpeg.slice(71),
    ]);
    expect(await pictureType(emptyHuffman)).toBeNull();
    // A frame component with sampling factor 0.
    // Three one-bit codes where only two exist (Codex's re-review of 8306584).
    const huffman = (counts: number[]) => {
      const symbols = counts.reduce((n, c) => n + c, 0);
      const body = [0x00, ...counts, ...Array.from({ length: symbols }, (_, k) => k)];
      return new Uint8Array([
        ...jpeg.slice(0, 71),
        0xff,
        0xc4,
        0x00,
        body.length + 2,
        ...body,
        ...jpeg.slice(71),
      ]);
    };
    const pad = (counts: number[]) => [
      ...counts,
      ...Array.from({ length: 16 - counts.length }, () => 0),
    ];
    expect(await pictureType(huffman(pad([3])))).toBeNull();
    expect(await pictureType(huffman(pad([2])))).toBeNull();
    expect(await pictureType(huffman(pad([1, 1])))).toBe('image/jpeg');
    expect(await pictureType(huffman(pad([0, 3])))).toBe('image/jpeg');
    const badFrame = jpeg.slice();
    badFrame[82] = 0x00;
    expect(await pictureType(badFrame)).toBeNull();
  });
});
