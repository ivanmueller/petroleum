// "Show where I am" (F6; F-456-13). The browser is asked for the device's position only on a click
// of the button, once per click, never on load and never watched. The answer is used for one move
// of the map and then dropped: not kept, not stored, not logged, and never sent to the Worker. The
// map then loads Mapbox's tiles around it, as on any move: the owner's choice (2026-12-05).

/** What the browser answered. */
export type WhereIAm =
  | { kind: 'here'; lon: number; lat: number }
  | { kind: 'refused' }
  | { kind: 'not-found' }
  | { kind: 'unsupported' };

/** The zoom the map goes to: a township and its neighbours. Never zooms the map out. */
export const WHERE_I_AM_ZOOM = 11;

/** What the note says for each answer. */
export const WHERE_I_AM_NOTES: Record<WhereIAm['kind'], string> = {
  here: 'The map shows where you are.',
  refused: 'Your browser did not share your position.',
  'not-found': 'Your position could not be found.',
  unsupported: 'This browser cannot share your position.',
};

/** The browser's error code for a refusal (GeolocationPositionError.PERMISSION_DENIED). */
const PERMISSION_DENIED = 1;

const OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 };

/** A position the map can go to: finite, on the globe. */
function onTheGlobe(lon: number, lat: number): boolean {
  return (
    Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
  );
}

/**
 * Asks the browser for the position once. `done` is called once, with the answer. A browser with
 * no position to give, or a page not served securely, is answered at once as unsupported.
 */
export function askWhereIAm(
  geolocation: Geolocation | undefined,
  secure: boolean,
  done: (answer: WhereIAm) => void,
): void {
  if (!geolocation || !secure || typeof geolocation.getCurrentPosition !== 'function') {
    done({ kind: 'unsupported' });
    return;
  }
  let answered = false;
  const once = (answer: WhereIAm) => {
    if (answered) return;
    answered = true;
    done(answer);
  };
  try {
    geolocation.getCurrentPosition(
      (position) => {
        const lon = position.coords.longitude;
        const lat = position.coords.latitude;
        once(onTheGlobe(lon, lat) ? { kind: 'here', lon, lat } : { kind: 'not-found' });
      },
      (error) => {
        once(error.code === PERMISSION_DENIED ? { kind: 'refused' } : { kind: 'not-found' });
      },
      OPTIONS,
    );
  } catch {
    once({ kind: 'unsupported' });
  }
}
