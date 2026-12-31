// The dated satellite picture under a parcel's Access (F-557-6): the Worker's squares laid on one
// canvas, so that the map draws one image without seams. A square with no picture is left clear, and
// the map's own picture shows there.

import { useEffect, useState } from 'react';

import type { PictureSquare } from '../api/onGround';
import type { Point } from '../home/nearby';
import { placeOf } from './onGround';

const SIDE = 256;

export interface GroundPicture {
  url: string;
  /** Its corners from the north-west, clockwise, as the map takes them. */
  corners: [Point, Point, Point, Point];
}

/** Which squares wide and high a picture is, and where its corners lie. */
export function spanOf(squares: readonly PictureSquare[]) {
  const [xs, ys] = [squares.map((s) => s.x), squares.map((s) => s.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [right, bottom] = [Math.max(...xs) + 1, Math.max(...ys) + 1];
  return {
    ...{ x, y, across: right - x, down: bottom - y },
    corners: [
      placeOf([x, y]),
      placeOf([right, y]),
      placeOf([right, bottom]),
      placeOf([x, bottom]),
    ] as GroundPicture['corners'],
  };
}

async function stitched(squares: readonly PictureSquare[]): Promise<GroundPicture | null> {
  if (squares.length === 0) return null;
  const { x, y, across, down, corners } = spanOf(squares);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [across * SIDE, down * SIDE];
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  await Promise.all(
    squares.map(async (s) => {
      const image = new Image();
      image.src = `data:image/jpeg;base64,${s.jpeg}`;
      await image.decode();
      pen.drawImage(image, (s.x - x) * SIDE, (s.y - y) * SIDE);
    }),
  );
  const blob = await new Promise<Blob | null>((done) => {
    canvas.toBlob(done, 'image/webp', 0.9);
  });
  return blob && { url: URL.createObjectURL(blob), corners };
}

export type PictureState = GroundPicture | 'loading' | 'failed' | 'none';

/** `squares` null while there is nothing to lay. */
export function usePicture(squares: readonly PictureSquare[] | null): PictureState {
  const [picture, setPicture] = useState<PictureState>('loading');
  useEffect(() => {
    setPicture('loading');
    if (!squares) return;
    if (squares.length === 0) {
      setPicture('none');
      return;
    }
    let gone = false;
    let url: string | null = null;
    stitched(squares).then(
      (made) => {
        if (gone) {
          if (made) URL.revokeObjectURL(made.url);
          return;
        }
        url = made?.url ?? null;
        setPicture(made ?? 'failed');
      },
      () => {
        if (!gone) setPicture('failed');
      },
    );
    return () => {
      gone = true;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [squares]);
  return picture;
}
