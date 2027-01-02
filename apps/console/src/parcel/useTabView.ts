// Which picture the parcel's map shows for each part of the page (F-554; the owner, 2026-12-30: "the
// map not displaying the proper view for the tab selected"). Overview is the wells and the land that
// cannot be used, with its key under the map (F-558); Value and Documents are the parcel alone. Rights and geology is who holds a zone, or the rock; Wells the wells; Land who holds the
// land at any depth; Access the Satellite picture with the roads, the cleared sites and the reserves
// (F-557-6), and the wellheads and the pipelines when they are ticked.

import { useMemo, useState } from 'react';

import type { AskAround } from '../api/around';
import type { ParcelConditions } from '../api/conditions';
import type { SaleParcel } from '../api/landSales';
import { boundsOf } from '../home/model';
import { kilometres, NEAR_KM, type Point } from '../home/nearby';
import {
  AROUND_COLOURS,
  VIEW_COLOURS,
  WELL_LEFT,
  WELL_MIXED,
  WELL_MIXED_LINE,
} from '../styles/tokens';
import type { Box } from '../wells/answer';
import type { NearWell } from './around';
import type { Rights } from './ground';
import { widened } from './holders';
import { holdersOf, landView, MAP_KM, zoneKey, type Holders, type ZoneKey } from './landView';
import { groundNear, wasRead, type GroundNear } from './onGround';
import type { Part } from './Overview';
import { rockView, type RockMeasureKey } from './rockView';
import {
  showCleared,
  showHolding,
  showIdle,
  showMixed,
  showOffered,
  showReserve,
  showWell,
  wellId,
  type Shown,
} from './shown';
import { agreementRights, endsText } from './sources';
import type { WellsState } from './useAround';
import { useMapData, type MapData } from './useMapData';
import { usePicture, type PictureState } from './usePicture';
import type { View } from './viewLayer';
import { firstZone, zoneChoices, type ZoneChoice } from './zones';

export type RightsMode = 'held' | RockMeasureKey;
/** What the key of the map says and changes. */
export interface TabView {
  /** Which picture the map shows: the key of a zone, the rock or the wells is under it, the others' over it. */
  picture: 'zone' | 'rock' | 'wells' | 'land' | 'access' | null;
  view: View | null;
  data: MapData;
  mode: RightsMode;
  setMode: (mode: RightsMode) => void;
  zones: readonly ZoneChoice[];
  zone: number | null;
  setZone: (zone: number) => void;
  /** Who holds the zone in view; null while the land is not known. */
  key: ZoneKey | null;
  /** The pipelines are ticked. */
  piped: boolean;
  setPiped: (piped: boolean) => void;
  /** The wells are ticked: at first only where the ground was not read, and no pad shows them. */
  headed: boolean;
  setHeaded: (headed: boolean) => void;
  /** What is on the ground near the parcel; null while it is not known (F-557-6). */
  ground: GroundNear | null;
  /** The dated picture, and whether the map's own, closer one is asked for in its place. */
  dated: PictureState;
  closeUp: boolean;
  setCloseUp: (closeUp: boolean) => void;
  /** The wells' heads on the Satellite picture, whatever their state. */
  heads: number;
  /** The land with no surface access: null when none is known. */
  closed: ParcelConditions['closed'];
  /** What a press on the map finds, by its ID. */
  find: (id: string) => Shown | null;
  /** The companies the map gives a colour of their own; null while it is not known. */
  named: Holders['named'] | null;
}

const PICTURES: Partial<Record<Part, TabView['picture']>> = {
  Wells: 'wells',
  Land: 'land',
  Access: 'access',
};

export function useTabView({
  tab,
  parcel,
  box,
  middle,
  ask,
  rights,
  around,
  coming,
  closed,
  seen = null,
  compared = null,
  mixed = null,
}: {
  tab: Part;
  parcel: SaleParcel;
  box: Box | null;
  middle: Point | null;
  ask: AskAround;
  rights: Rights | null;
  around: WellsState;
  coming: readonly SaleParcel[];
  closed: ParcelConditions['closed'];
  /** The corners of the land in view on the map. */
  seen?: readonly Point[] | null;
  /** On Wells, the wells of the zone compared: every other is grey (F-558-9). */
  compared?: ReadonlySet<string> | null;
  /** On Wells, those that mix zones: rings (F-569-5c). */
  mixed?: ReadonlySet<string> | null;
}): TabView {
  const [mode, setMode] = useState<RightsMode>('held');
  const [chosen, setZone] = useState<number | null>(null);
  const [piped, setPiped] = useState(false);
  const [ticked, setHeaded] = useState<boolean | null>(null);
  const [closeUp, setCloseUp] = useState(false);
  const picture =
    tab === 'Rights and geology' ? (mode === 'held' ? 'zone' : 'rock') : (PICTURES[tab] ?? null);
  const data = useMapData(ask, box, {
    // Documents says the date of each.
    land: picture === 'zone' || picture === 'land' || tab === 'Documents',
    rock: picture === 'rock',
    // The page lists the nearest of them whether the map draws them or not (F-552-5).
    pipes: picture === 'access' || tab === 'Documents',
    ground: picture === 'access' || tab === 'Documents',
    picture: picture === 'access',
  });

  const zones = useMemo(() => {
    const choices = zoneChoices(parcel, rights);
    const row = rights?.rows.find((r) => r.zone === chosen);
    // One picked from the whole table joins the ones listed.
    return row && !choices.some((c) => c.zone === chosen)
      ? [
          ...choices,
          {
            zone: row.zone,
            name: row.name,
            offered: row.offered === 'all' || row.offered === 'part',
          },
        ].sort((a, b) => a.zone - b.zone)
      : choices;
  }, [parcel, rights, chosen]);
  const zone = zones.some((z) => z.zone === chosen) ? chosen : firstZone(zones);

  const land = data.land.phase === 'ready' ? data.land.answer : null;
  const holders = useMemo(
    () =>
      land && box
        ? holdersOf(box, land, rights && new Set(rights.column.zones.map((z) => z.zone)))
        : null,
    [land, box, rights],
  );
  const inZone = useMemo(
    () =>
      picture === 'zone' && holders && middle
        ? {
            ...landView(
              ...([holders, zone, middle] as const),
              new Set(rights?.holdings?.map((h) => h.agreement.id)),
            ),
            // The legend names them.
            names: [],
          }
        : null,
    [picture, holders, middle, zone, rights],
  );
  const key = useMemo(
    () =>
      inZone && holders && land && seen && box
        ? zoneKey(holders, inZone, land, seen, widened(box, MAP_KM))
        : null,
    [inZone, holders, land, seen, box],
  );
  const anyDepth = useMemo(
    () => (picture === 'land' && holders && middle ? landView(holders, null, middle) : null),
    [picture, holders, middle],
  );
  const model = data.rock.phase === 'ready' ? data.rock.answer : null;
  const rock = useMemo(
    () => (mode !== 'held' && model && zone !== null ? rockView(model, zone, mode) : null),
    [mode, model, zone],
  );
  const offered = useMemo(() => {
    if (!box) return [];
    const wide = widened(box, MAP_KM);
    return coming.filter((p) => {
      const there = p.id === parcel.id || p.status !== null ? null : boundsOf([p]);
      return (
        there !== null &&
        there.west <= wide.east &&
        there.east >= wide.west &&
        there.south <= wide.north &&
        there.north >= wide.south
      );
    });
  }, [box, coming, parcel]);
  const wells = around.phase === 'ready' ? around : null;
  const producing = useMemo(
    () => (wells?.wells ?? []).map((w) => ({ ...drawnAs(w), id: showWell(w).id })),
    [wells],
  );
  const ofZone = useMemo(
    () =>
      (wells?.wells ?? [])
        .map((w) => ({
          ...drawnAs(w),
          id: showWell(w).id,
          ...(mixed?.has(w.uwi)
            ? { colour: WELL_MIXED_LINE, ring: WELL_MIXED }
            : compared?.has(w.uwi)
              ? {}
              : { colour: WELL_LEFT }),
        }))
        // The grey ones lie under the others, the rings next.
        .sort((a, b) => over(a) - over(b)),
    [wells, compared, mixed],
  );
  const heads = useMemo(
    () =>
      (wells?.answer.wells ?? []).flatMap((w) =>
        // One only licensed has no wellhead yet.
        w.statusClass === 'licensed' || !middle || kilometres(middle, w.surface) > NEAR_KM
          ? []
          : [
              {
                id: wellId(w.uwi),
                at: w.surface,
                path: null,
                colour: VIEW_COLOURS.casingSatellite,
              },
            ],
      ),
    [wells, middle],
  );
  const pipes =
    data.pipes.phase === 'ready' && data.pipes.answer !== 'none' ? data.pipes.answer : null;
  const onGround =
    data.ground.phase === 'ready' && data.ground.answer !== 'none' ? data.ground.answer : null;
  const ground = useMemo(() => onGround && groundNear(parcel, onGround), [parcel, onGround]);
  const drawnGround = useMemo(
    () =>
      onGround &&
      ground && {
        roads: onGround.roads,
        sites: [...ground.sites.listed, ...ground.sites.unlisted],
        reserves: ground.reserves,
      },
    [onGround, ground],
  );
  const dated = usePicture(data.picture.phase === 'ready' ? data.picture.answer : null);
  const under = !closeUp && typeof dated === 'object' ? dated : null;
  const headed = ticked ?? (data.ground.phase !== 'loading' && !wasRead(ground?.around ?? 0));
  const view = useMemo((): View | null => {
    if (picture === 'zone')
      return { satellite: false, land: inZone, soft: true, notCrown: land?.notCrown ?? [] };
    if (picture === 'land')
      return { satellite: false, land: anyDepth, notCrown: land?.notCrown ?? [], offered };
    if (picture === 'rock') return { satellite: false, rock };
    if (picture === 'wells') return { satellite: false, wells: ofZone };
    if (picture === 'access')
      return {
        satellite: true,
        wells: headed ? heads : [],
        ground: drawnGround,
        picture: under,
        pipes: piped ? (pipes?.lines ?? []) : [],
        closed: closed?.shape ?? null,
      };
    if (tab === 'Overview')
      return { satellite: false, wells: producing, closed: closed?.shape ?? null };
    return null;
  }, [
    tab,
    picture,
    inZone,
    anyDepth,
    land,
    offered,
    rock,
    producing,
    ofZone,
    heads,
    headed,
    drawnGround,
    under,
    piped,
    pipes,
    closed,
  ]);

  const find = (id: string): Shown | null => {
    const well = wells?.wells.find((w) => showWell(w).id === id);
    if (well) return picture === 'wells' && mixed?.has(well.uwi) ? showMixed(well) : showWell(well);
    const idle = wells?.answer.wells.find((w) => wellId(w.uwi) === id);
    if (idle && middle) return showIdle(idle, kilometres(middle, idle.surface));
    const site = drawnGround?.sites.find((s) => s.id === id);
    if (site) return showCleared(site);
    const reserve = drawnGround?.reserves.find((r) => r.id === id);
    if (reserve) return showReserve(reserve);
    const parcelThere = offered.find((p) => `offered:${p.id}` === id);
    if (parcelThere) return showOffered(parcelThere);
    const lease = holders?.leases.find((l) => `held:${l.agreement.id}` === id);
    if (!lease) return null;
    const { zone: rightsHeld, ends } = lease.agreement;
    const until = ends !== null && /^\d/.test(ends) ? `runs to ${endsText(ends)}` : endsText(ends);
    return {
      ...showHolding(lease.agreement, lease.company, 'On this land'),
      what: `${agreementRights(rightsHeld)}, ${until}`,
    };
  };
  return {
    ...{ picture, view, data, mode, setMode, zones, zone, setZone, key },
    ...{ headed, setHeaded, ground, dated, closeUp, setCloseUp },
    ...{ piped, setPiped, heads: heads.length, closed, find, named: holders?.named ?? null },
  };
}

const over = ({ colour }: { colour: string }) =>
  colour === WELL_LEFT ? 0 : colour === WELL_MIXED_LINE ? 1 : 2;
const drawnAs = (w: NearWell) => ({
  at: w.at,
  path: w.path,
  colour: AROUND_COLOURS[w.type ?? 'other'],
});
