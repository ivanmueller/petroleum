import { describe, expect, it, vi } from 'vitest';

import { askWhereIAm, WHERE_I_AM_NOTES, type WhereIAm } from './whereIAm';

type Ok = (position: GeolocationPosition) => void;
type Fail = (error: GeolocationPositionError) => void;

/** A browser's geolocation that answers as the test says. */
function geo(answer: (ok: Ok, fail: Fail) => void) {
  const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>((ok, fail) => {
    answer(ok, fail ?? (() => undefined));
  });
  return {
    geolocation: { getCurrentPosition } as unknown as Geolocation,
    getCurrentPosition,
  };
}
const at = (longitude: number, latitude: number) =>
  ({ coords: { longitude, latitude } }) as GeolocationPosition;
const error = (code: number) => ({ code }) as GeolocationPositionError;

function ask(geolocation: Geolocation | undefined, secure = true): WhereIAm[] {
  const answers: WhereIAm[] = [];
  askWhereIAm(geolocation, secure, (a) => answers.push(a));
  return answers;
}

describe('Show where I am asks the browser once (F-456-13)', () => {
  it('a position is handed on as it is, asked for once, coarse and at most a minute old', () => {
    const { geolocation, getCurrentPosition } = geo((ok) => {
      ok(at(-113.5, 53.5));
    });
    expect(ask(geolocation)).toEqual([{ kind: 'here', lon: -113.5, lat: 53.5 }]);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(getCurrentPosition.mock.calls[0]?.[2]).toEqual({
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 60_000,
    });
  });

  it('a refusal, and a position not found or timed out, say so', () => {
    expect(
      ask(
        geo((_, fail) => {
          fail(error(1));
        }).geolocation,
      ),
    ).toEqual([{ kind: 'refused' }]);
    expect(
      ask(
        geo((_, fail) => {
          fail(error(2));
        }).geolocation,
      ),
    ).toEqual([{ kind: 'not-found' }]);
    expect(
      ask(
        geo((_, fail) => {
          fail(error(3));
        }).geolocation,
      ),
    ).toEqual([{ kind: 'not-found' }]);
  });

  it('a position off the globe or not a number is not found', () => {
    for (const [lon, lat] of [
      [Number.NaN, 53],
      [-113, Number.POSITIVE_INFINITY],
      [-200, 53],
      [-113, 91],
    ] as const)
      expect(
        ask(
          geo((ok) => {
            ok(at(lon, lat));
          }).geolocation,
        ),
      ).toEqual([{ kind: 'not-found' }]);
  });

  it('no geolocation, a page not served securely, or a browser that throws: unsupported', () => {
    expect(ask(undefined)).toEqual([{ kind: 'unsupported' }]);
    const { geolocation, getCurrentPosition } = geo((ok) => {
      ok(at(-113, 53));
    });
    expect(ask(geolocation, false)).toEqual([{ kind: 'unsupported' }]);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    const throwing = {
      getCurrentPosition: () => {
        throw new Error('blocked');
      },
    } as unknown as Geolocation;
    expect(ask(throwing)).toEqual([{ kind: 'unsupported' }]);
  });

  it('a browser that answers twice is heard once', () => {
    const { geolocation } = geo((ok, fail) => {
      ok(at(-113, 53));
      fail(error(3));
    });
    expect(ask(geolocation)).toEqual([{ kind: 'here', lon: -113, lat: 53 }]);
  });

  it('each answer has its note', () => {
    expect(WHERE_I_AM_NOTES).toEqual({
      here: 'The map shows where you are.',
      refused: 'Your browser did not share your position.',
      'not-found': 'Your position could not be found.',
      unsupported: 'This browser cannot share your position.',
    });
  });
});
