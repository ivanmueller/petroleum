import {
  formatAlberta,
  LAND_RIGHTS,
  type Bbox,
  type MapAskAnswer,
  type MapSettings,
} from '@grain/domain';
import {
  Layers as LayersIcon,
  PanelLeftClose,
  PanelRight,
  Settings,
  TriangleAlert,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';

import { sendJson } from '../lib/api';
import { useKept } from '../lib/keptPick';
import { mergeWellLegs } from '../lib/st37Map';
import { useMapKeys } from '../lib/frameKeys';
import { useLetterKeys } from '../lib/letterKeys';
import { cn } from '../lib/utils';
import { mapStart } from '../lib/mapStarts';
import { useMediaQuery } from '../lib/useMediaQuery';
import { setSearchParams } from '../lib/router';
import { LayerApiContext, petroleumLayers } from '../lib/layerApi';
import {
  BASEMAPS,
  mapboxToken,
  type Basemap,
  type MapBounds,
  type MapboxToken,
} from '../lib/mapbox';
import { useTheme } from '../lib/theme';
import { OPERATOR_OTHER, topOperators } from '../lib/operatorColours';
import type { DirectorySession } from '../lib/session';
import { FrameTools } from './AppShell';
import { AskMapBar } from './AskMapBar';
import { AskSparkle } from './AskSparkle';
import type { St37Hover } from './FacilityMap';
import {
  MapLayersButton,
  MapLayersLegend,
  MapLayersPanel,
  PickedFeatureCard,
  useMapLayers,
} from './MapLayers';
import { MapLayerSettings } from './MapLayerSettings';
import { OperatorPicker } from './OperatorPicker';
import { Button } from './ui/button';
import { Callout } from './ui/callout';
import { useFacilities, type FacilitiesSnapshot } from './Facilities';
import { usePrices } from './Prices';
import { FacilityPanel, FacilityTip } from './FacilityPanel';
import { useFormations } from './Formations';
import { useGeologyMaps } from './GeologyMaps';
import { PipelinePanel, PipelineTip } from './PipelinePanel';
import { usePipelines, type PipelineEntry } from './Pipelines';
import { useLand, type LandPick } from './Land';
import { LandPanel, LandTip } from './LandPanel';
import { DetailsDock } from './MapPanel';
import { saleDay, useLandSales, type LandSalesSnapshot } from './LandSales';
import { Fold, LayerGroup, SIDE_LABEL } from './MapSide';
import { RigPanel, RigTip } from './RigPanel';
import { useRigs, type RigsSnapshot } from './Rigs';
import { St37Panel, St37Tip } from './St37Panel';
import { useSt37Wells } from './St37Wells';
import { GridPanel, useTownshipGrid } from './TownshipGrid';
import { Dialog, DialogContent, DialogTrigger } from './ui/dialog';
import { SegmentedControl } from './ui/segmented-control';

// Mapbox GL JS is large, so it is fetched only when a map is shown.
const FacilityMap = lazy(() => import('./FacilityMap'));

/**
 * The starting view: Canada from the Pacific to the Atlantic, up to 70°N. The Arctic islands
 * (to 83°N) are left out on purpose: on a Mercator map they would take most of the window and
 * shrink the provinces where oil and gas is produced to half their height (F-239-R1-01).
 */
export const CANADA: MapBounds = [-141, 41.7, -52.6, 70];

const NO_PINS = [] as const;

/**
 * Settings applied to the whole map at once (F-254): a request read by the Ask the map bar, or
 * the map as it was before it, for Undo (which also names one sale, the exact statuses and the
 * place the map showed).
 */
type MapApplied = Omit<MapSettings, 'open' | 'sales' | 'facilities' | 'rigs'> & {
  open?: SideSection | null | undefined;
  sales?: LandSalesSnapshot | undefined;
  facilities?: FacilitiesSnapshot | undefined;
  rigs?: RigsSnapshot | undefined;
  camera?: MapBounds | null | undefined;
};

/**
 * The map on its own page (F-238, map.torvenco.com), for the oil and gas side of the platform
 * (F-239): the map filling the window, one side card for everything on it (F-267), with map
 * styles and the oil and gas map layers (F-247 part 2), which are its own, kept in the oil and gas database: grain's map layers are neither
 * asked for nor offered here. Everyone switches layers on and off under Layers; admins add and
 * manage them under Settings, and choose which are on when the map opens.
 */
export function FullPageMap({
  session,
  mapbox = mapboxToken(),
}: {
  session: DirectorySession;
  mapbox?: MapboxToken;
}) {
  const organizationId = session.organization.id;
  const api = useMemo(() => petroleumLayers(organizationId), [organizationId]);
  return (
    <LayerApiContext value={api}>
      <OilAndGasMap session={session} mapbox={mapbox} />
    </LayerApiContext>
  );
}

function OilAndGasMap({ session, mapbox }: { session: DirectorySession; mapbox: MapboxToken }) {
  const [refused, setRefused] = useState(false);
  const [basemap, setBasemap] = useState<Basemap>('map');
  const [theme] = useTheme();
  const layers = useMapLayers(mapbox.status === 'ok' && !refused ? session : null);
  // The AER's new licences (F-243 part 2) are off the map for now (the owner, 2026-11-19); their
  // code and daily job stay. The ST37 wells take their place (F-243 part 4).
  const wells = useSt37Wells(session.organization.id, session.token);
  // The well or leg under the pointer: a box at the pointer with its simple lines (F-265).
  const [hover, setHover] = useState<St37Hover | null>(null);
  // A clicked well's panel stays open on the right, to choose a leg on it (F-258), while the
  // well is loaded.
  const [clicked, setClicked] = useState<St37Hover | null>(null);
  // Each click on a thing: a click shows its details again, the same thing too (F-440-2-R1-03).
  const [clicks, setClicks] = useState(0);
  // The wells it found, kept while it is chosen: a narrower or moved map can load an answer
  // without them (F-440-2-D1-01).
  const clickedId = clicked
    ? `${clicked.uwis.join(',')}@${String(clicked.x)},${String(clicked.y)}`
    : null;
  const keptWell = useKept(clickedId, clicked?.uwis ?? [], (uwi) => wells.byUwi.get(uwi));
  const clickedLicences = (clicked?.uwis ?? [])
    .map((uwi) => keptWell(uwi)?.licenceNumber)
    .filter((licence): licence is string => licence !== undefined);
  // A licence's legs: an answer for a smaller area can hold only some of them, so what came is
  // merged into what was found, never put in its place (F-440-2-R1-01).
  const keptLegs = useKept(
    clickedId,
    clickedLicences,
    (licence) => wells.legsOf.get(licence),
    mergeWellLegs,
  );
  const kept = clicked && keptWell(clicked.uwis[0] ?? '') ? clicked : null;
  const locked = kept ? (keptWell(kept.uwis[0] ?? '')?.licenceNumber ?? null) : null;
  // What the well's panel reads: only the wells of the click and the legs of their licences.
  const clickedWells = new Map(
    (clicked?.uwis ?? []).flatMap((uwi) => {
      const well = keptWell(uwi);
      return well ? [[uwi, well] as const] : [];
    }),
  );
  const clickedLegs = new Map(
    clickedLicences.flatMap((licence) => {
      const legs = keptLegs(licence);
      return legs ? [[licence, legs] as const] : [];
    }),
  );
  // Land held today, under the wells (F-241); a click on land with no well opens its card.
  const land = useLand(session.organization.id, session.token);
  const [landPick, setLandPick] = useState<LandPick | null>(null);
  // Crown land sales, over the land held (F-242); a clicked parcel leads the same card.
  const sales = useLandSales(session.organization.id, session.token);
  // The township grid (F-240, F-271): on by default, its switch in the legend.
  const grid = useTownshipGrid(session.organization.id, session.token);
  // The AER's facilities (F-278): their keys answer the pointer and the click as land does.
  const facilities = useFacilities(session.organization.id, session.token);
  // Alberta's royalty prices (F-285): a section of charts, nothing on the map.
  const prices = usePrices(session.organization.id, session.token);
  // The AER's pipelines (F-249), square by square: their keys answer after the facilities'.
  const pipelines = usePipelines(session.organization.id, session.token);
  // The segment a click opened, kept as it was: the map may move on past its square.
  const [pipelinePicked, setPipelinePicked] = useState<PipelineEntry | null>(null);
  // The formations' outlines (F-280), each switched by itself, not tied to the wells.
  const formations = useFormations();
  // A formation's depth or thickness (F-287 part 3), off when the map opens.
  const geology = useGeologyMaps(session.organization.id, session.token);
  // Rigs, all of Alberta (F-282): their keys answer the pointer and the click before the wells.
  const rigs = useRigs(session.organization.id, session.token);
  const pickLand = (pick: LandPick | null) => {
    if (pick) grid.clearPick();
    setLandPick(pick);
    land.setPicked(pick?.keys ?? []);
    sales.setPicked(pick?.keys ?? []);
    facilities.setPicked(pick?.keys.slice(0, 1) ?? []);
    pipelines.setPicked(pick?.keys.slice(0, 1) ?? []);
    rigs.setPicked(pick?.keys.slice(0, 1) ?? []);
    const first = pick?.keys[0];
    setPipelinePicked(first?.startsWith('pipeline:') ? (pipelines.byKey.get(first) ?? null) : null);
  };
  // A click whose topmost shape is a facility opens the facility's panel; a pipeline, the
  // pipeline's; else the land's.
  const facilityKey = landPick?.keys[0]?.startsWith('facility:') === true ? landPick.keys[0] : null;
  const keptFacility = useKept(facilityKey, facilityKey ? [facilityKey] : [], (key) =>
    facilities.byKey.get(key),
  );
  const facilityPicked = facilityKey ? (keptFacility(facilityKey) ?? null) : null;
  const pipelineOpen = landPick?.keys[0]?.startsWith('pipeline:') === true ? pipelinePicked : null;
  const rigPicked =
    landPick?.keys[0]?.startsWith('rig:') === true
      ? (rigs.byKey.get(landPick.keys[0]) ?? null)
      : null;
  // The land under the pointer, where no well is: a box at the pointer, and its outline.
  const [landHover, setLandHover] = useState<string | null>(null);
  const hoverShape = useMemo(() => {
    if (landHover === null) return null;
    return landHover.startsWith('sale:')
      ? (sales.parcels.get(landHover.slice(5))?.shape ?? null)
      : land.shapeOf(landHover);
  }, [landHover, sales.parcels, land]);
  const [fitTo, setFitTo] = useState<MapBounds | null>(null);
  // The map moves only when the bounds it is given change: a second click on a Zoom button,
  // after the map was moved away, hands it the same place a hair off, so it moves again.
  const goTo = useCallback((bounds: MapBounds) => {
    setFitTo((before) => {
      const [west, south, east, north] = bounds;
      return before?.join(',') === bounds.join(',') ? [west, south, east, north + 1e-9] : bounds;
    });
  }, []);
  // Where the map is, for Undo after a request moved it.
  const camera = useRef<Bbox | null>(null);
  const [before, setBefore] = useState<MapApplied | null>(null);
  const snapshot = (): MapApplied => {
    const at = camera.current;
    return {
      open: section,
      basemap,
      wells: wells.settings,
      sales: sales.settings,
      land: land.settings,
      facilities: facilities.settings,
      pipelines: pipelines.settings,
      rigs: rigs.settings,
      formations: formations.settings,
      prices: prices.settings,
      geology: geology.settings,
      grid: { on: grid.on },
      camera: at ? [at.west, at.south, at.east, at.north] : null,
    };
  };
  // One Operator box for the whole map (F-302): what is typed or picked fills the operator box
  // of Wells & licences, Facilities and Pipelines at once.
  const [operator, setOperator] = useState('');
  // Colour by operator (F-302 part 2, the owner, 2026-11-24): the ten operators with the most
  // wells, facilities and pipeline segments in view, a colour each on every layer, the rest grey.
  const [colourBy, setColourBy] = useState<'status' | 'operator'>('status');
  // The Ask the map panel, slid out beside the menu when its button is pressed (F-306).
  const [asking, setAsking] = useState(false);
  const byOperator = useMemo(
    () =>
      colourBy === 'operator'
        ? topOperators([
            wells.operatorsInView,
            facilities.operatorsInView,
            pipelines.operatorsInView,
            land.operatorsInView,
          ])
        : null,
    [
      colourBy,
      wells.operatorsInView,
      facilities.operatorsInView,
      pipelines.operatorsInView,
      land.operatorsInView,
    ],
  );
  const wellsView = useMemo(
    () => (wells.view && byOperator ? { ...wells.view, byOperator } : wells.view),
    [wells.view, byOperator],
  );
  const facilitiesView = useMemo(
    () => (facilities.view && byOperator ? { ...facilities.view, byOperator } : facilities.view),
    [facilities.view, byOperator],
  );
  // Crown land by its holder's name (part 3); the sales keep their prices' colours.
  const landView = useMemo(
    () => (land.view && byOperator ? { ...land.view, byOperator } : land.view),
    [land.view, byOperator],
  );
  const pipelinesView = useMemo(
    () => (pipelines.view && byOperator ? { ...pipelines.view, byOperator } : pipelines.view),
    [pipelines.view, byOperator],
  );
  const pickOperator = (text: string) => {
    setOperator(text);
    wells.apply({ operator: text });
    facilities.apply({ operator: text });
    pipelines.apply({ licensee: text });
    // Land by name only (part 3): the holder of Crown land, the buyer at a sale.
    land.apply({ holder: text });
    sales.apply({ buyer: text }, goTo);
  };
  const applyAll = (next: MapApplied) => {
    if (next.basemap) setBasemap(next.basemap);
    if (next.wells) wells.apply(next.wells);
    if (next.sales) sales.apply(next.sales, goTo);
    if (next.land) land.apply(next.land);
    if (next.facilities) facilities.apply(next.facilities);
    if (next.pipelines) pipelines.apply(next.pipelines);
    if (next.rigs) rigs.apply(next.rigs);
    if (next.formations) formations.apply(next.formations);
    if (next.prices) prices.apply(next.prices);
    if (next.geology) geology.apply(next.geology);
    if (next.grid?.on !== undefined) grid.setOn(next.grid.on);
    if (next.open !== undefined) setSection(next.open);
    if (next.goTo) {
      const play = wells.formations.find((f) => f.key === next.goTo);
      if (play) goTo([play.area.west, play.area.south, play.area.east, play.area.north]);
    }
    if (next.camera) goTo(next.camera);
  };
  const admin = session.organization.role === 'org_admin';
  const tone = theme === 'dark' || basemap === 'satellite' ? 'dark' : 'light';

  // The Layers panel (F-267, F-427): its sections open one at a time. On a narrow screen it
  // starts hidden, so the map is seen first.
  const [section, setSection] = useState<SideSection | null>('wells');
  const [folded, setFolded] = useState(startsFolded);
  // What is selected shows in a box over the map's right side from 768 px (F-440, drawn again
  // beside the map's anchor); with nothing selected the box is not there. Details (`]`) hides it
  // while the selection stays; a new selection shows it again.
  const docked = useMediaQuery('(min-width: 768px)', false);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [detailsHidden, setDetailsHidden] = useState(false);
  // Where the map's area is too narrow for both boxes and a map between them, the one opened
  // last stays (F-440-2-D1-02), on a resize too.
  const [lastOpened, setLastOpened] = useState<'legend' | 'details'>('details');
  const [area, setArea] = useState<HTMLElement | null>(null);
  const areaWidth = useWidth(area);
  // The Layers panel's groups (F-427): the ones the person opened, and the group of the section
  // open, whoever opened it (start, Ask, Jump to), so its filters are seen (F-427-D2-04).
  const [groupsOpen, setGroupsOpen] = useState<ReadonlySet<string>>(
    () => new Set([LAYER_GROUPS[0]?.title ?? '']),
  );
  const [referenceOpen, setReferenceOpen] = useState(true);
  // A section opened from elsewhere opens its group, and the group stays open after the section
  // closes (state adjusted during render, as React advises).
  const [seenSection, setSeenSection] = useState(section);
  if (section !== seenSection) {
    setSeenSection(section);
    const holder = LAYER_GROUPS.find((g) => section !== null && g.sections.includes(section));
    if (holder && !groupsOpen.has(holder.title))
      setGroupsOpen(new Set(groupsOpen).add(holder.title));
  }
  const groupShown = (group: LayerGroupDef) =>
    groupsOpen.has(group.title) || (section !== null && group.sections.includes(section));
  const toggleGroup = (group: LayerGroupDef) => {
    if (groupShown(group)) {
      const next = new Set(groupsOpen);
      next.delete(group.title);
      setGroupsOpen(next);
      if (section !== null && group.sections.includes(section)) setSection(null);
    } else {
      setGroupsOpen(new Set(groupsOpen).add(group.title));
    }
  };
  // A starting point from the home page (F-426): `?start=<key>` is read once, its settings
  // applied through applyAll as the Ask the map bar's are, and the parameter removed without a
  // new history entry, so a reload, Back or a copied address opens the map as it is by default
  // (F-426-D1-04). An unknown key is ignored. A move to a play waits for the plays to load with
  // the wells; if they come without it, the map stays where it is. Both are applied in a
  // microtask after the render that found them, as the Ask bar's answer is applied after its
  // render: the address is outside React, and the settings change many sections at once.
  const started = useRef(false);
  const startPlay = useRef<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('start')) return;
    const start = mapStart(params.get('start'));
    setSearchParams({ start: null });
    if (!start) return;
    const { goTo: play, ...rest } = start.settings;
    startPlay.current = play ?? null;
    queueMicrotask(() => {
      applyAll(rest);
    });
    // Once, on the first render: applyAll is a new function each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (startPlay.current === null || wells.formations.length === 0) return;
    const play = wells.formations.find((f) => f.key === startPlay.current);
    startPlay.current = null;
    if (play)
      queueMicrotask(() => {
        goTo([play.area.west, play.area.south, play.area.east, play.area.north]);
      });
  }, [wells.formations, goTo]);
  const openOnly = (name: SideSection) => () => {
    setSection((before) => (before === name ? null : name));
  };
  const updated =
    [
      wells.updated,
      land.updated,
      sales.updated,
      facilities.updated,
      pipelines.updated,
      rigs.updated,
    ]
      .filter((at): at is string => at !== null)
      .sort()
      .at(-1) ?? null;

  // What the right column shows, as one key: a new one shows the column again.
  const selection = kept
    ? `well:${clickedId ?? ''}`
    : landPick
      ? `pick:${landPick.keys.join(',')}`
      : grid.pick
        ? `grid:${String(grid.pick.lon)},${String(grid.pick.lat)}`
        : null;
  const shownFor = selection === null ? null : `${selection}#${String(clicks)}`;
  const [seenSelection, setSeenSelection] = useState(shownFor);
  if (shownFor !== seenSelection) {
    setSeenSelection(shownFor);
    if (shownFor !== null) {
      setDetailsHidden(false);
      setLastOpened('details');
    }
  }
  const [letters] = useLetterKeys();
  // The middle of the frame's top bar on a wide screen; null elsewhere (the tools' own row).
  const bar = useContext(FrameTools);
  const bothFit = areaWidth === null || areaWidth >= bothColumnsPx();
  const detailsWanted = docked && selection !== null && !detailsHidden;
  const squeezed = docked && !bothFit && detailsWanted && !folded;
  const legendShown = !folded && !(squeezed && lastOpened === 'details');
  const detailsShown = detailsWanted && !(squeezed && lastOpened === 'legend');
  const toggleLegend = () => {
    if (legendShown) {
      setFolded(true);
    } else {
      setFolded(false);
      setLastOpened('legend');
    }
  };
  const toggleDetails = () => {
    if (selection === null || !docked) return;
    if (detailsShown) {
      setDetailsHidden(true);
    } else {
      setDetailsHidden(false);
      setLastOpened('details');
    }
  };
  // Esc from the map or the page closes what is selected, as the panel's own Esc does
  // (F-440-2-R1-04); the panel's keys and a dialog's are their own.
  const closeSelection = (): boolean => {
    if (selection === null) return false;
    if (kept) setClicked(null);
    else if (landPick) pickLand(null);
    else grid.clearPick();
    document.getElementById('main')?.focus();
    return true;
  };
  useMapKeys(letters, (act) => {
    if (act === 'close') return closeSelection();
    if (act === 'legend') toggleLegend();
    else toggleDetails();
    return true;
  });

  if (mapbox.status !== 'ok' || refused) {
    const text = refused
      ? 'Mapbox refused the token. An administrator needs to check the token and the web addresses it allows (README, “Map”).'
      : 'The map is not set up yet: it needs a Mapbox public token (README, “Map”).';
    return (
      <div className="p-4">
        <Callout variant="warning" icon={TriangleAlert}>
          <p>{text}</p>
        </Callout>
      </div>
    );
  }

  // Coloured by operator, the wells', facilities' and pipelines' own colours mean nothing on
  // the map: their legends make way for the operators'.
  const ownColours = (name: SideSection) =>
    byOperator === null || !['wells', 'facilities', 'pipelines', 'land'].includes(name);
  // What a layer's colours mean, beneath its section in the Layers panel (F-427: the legend
  // lives with its layer, no box of its own). Prices draws nothing on the map, so has none.
  const legendOf = (name: SideSection): React.ReactNode =>
    name === 'sales'
      ? sales.legend()
      : name === 'land'
        ? land.legend()
        : name === 'facilities'
          ? facilities.legend()
          : name === 'pipelines'
            ? pipelines.legend()
            : name === 'rigs'
              ? rigs.legend()
              : name === 'formations'
                ? formations.legend(tone)
                : name === 'geology'
                  ? geology.legend()
                  : name === 'wells'
                    ? wells.legend(tone)
                    : null;
  const sectionOf = (name: SideSection): React.ReactNode => {
    const open = section === name;
    const onToggle = openOnly(name);
    switch (name) {
      case 'sales':
        return sales.section({ open, onToggle, goTo });
      case 'land':
        return land.section({ open, onToggle });
      case 'facilities':
        return facilities.section({ open, onToggle });
      case 'pipelines':
        return pipelines.section({ open, onToggle });
      case 'rigs':
        return rigs.section({ open, onToggle });
      case 'wells':
        return wells.section({ open, onToggle, tone, goTo });
      case 'formations':
        return formations.section({ open, onToggle, tone });
      case 'prices':
        return prices.section({ open, onToggle });
      case 'geology':
        return geology.section({ open, onToggle });
    }
  };
  const isOn = (name: SideSection): boolean => {
    switch (name) {
      case 'wells':
        return wells.on;
      case 'formations':
        return formations.settings.on === true;
      case 'sales':
        return sales.settings.on === true;
      case 'land':
        return land.settings.on === true;
      case 'facilities':
        return facilities.settings.on === true;
      case 'pipelines':
        return pipelines.settings.on === true;
      case 'rigs':
        return rigs.settings.on === true;
      case 'geology':
        return geology.settings.on === true;
      case 'prices':
        return prices.settings.on === true;
    }
  };
  // The map's tools (F-440): on a wide screen in the middle of the frame's top bar, as in the
  // map's anchor; elsewhere a row across the map's top, which wraps. The legend's switch first, so
  // it is never pushed off a narrow phone (F-440-2-D1-03); the map's style, the other services'
  // layers and Ask the map; last, the details' switch.
  const tools = (
    <div
      role="toolbar"
      aria-label="Map tools"
      className={cn(
        'flex items-center gap-1',
        !bar && 'min-h-10 shrink-0 flex-wrap border-b bg-card px-2 py-1',
      )}
    >
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={legendShown}
        aria-keyshortcuts={letters ? '[' : undefined}
        onClick={toggleLegend}
      >
        <LayersIcon aria-hidden="true" />
        Layers
      </Button>
      <SegmentedControl
        label="Map style"
        options={(Object.keys(BASEMAPS) as Basemap[]).map((key) => ({
          value: key,
          label: BASEMAPS[key].label,
        }))}
        value={basemap}
        onChange={setBasemap}
      />
      <MapLayersButton state={layers} label="More layers" />
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={asking}
        onClick={() => {
          setAsking((open) => !open);
        }}
      >
        <AskSparkle className="text-highlight" />
        Ask the map
      </Button>
      {docked && (
        <Button
          variant="ghost"
          size="sm"
          className={cn(!bar && 'ml-auto')}
          aria-pressed={detailsShown}
          aria-keyshortcuts={letters ? ']' : undefined}
          disabled={selection === null}
          onClick={toggleDetails}
        >
          <PanelRight aria-hidden="true" />
          Details
        </Button>
      )}
    </div>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <h1 className="sr-only">Alberta oil and gas map</h1>
      {bar ? createPortal(tools, bar) : tools}
      <div ref={setArea} className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* The legend (F-427's Layers panel; F-440, drawn again beside the map's anchor): each
              layer's section with its own legend beneath it, gathered into groups, in a box over
              the map's left side, as tall as what it holds and never over the base map's credit at
              the map's foot, which Mapbox's terms require. Folded, it stays mounted and is only
              hidden, so a legend asking the server for its picture is not cut off (F-427-D2-01). */}
        <aside
          aria-label="Layers"
          hidden={!legendShown}
          className="absolute top-3 left-3 z-20 flex max-h-[calc(100%-4.75rem)] w-layers max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-floating bg-popover text-popover-foreground shadow-md"
        >
          <div className="flex h-12 shrink-0 items-center gap-1 border-b pr-2 pl-4">
            <h2 className="grow text-base font-semibold">Layers</h2>
            {/* Admins only; the API refuses everyone else whatever the page shows. */}
            {admin && (
              <Dialog>
                <DialogTrigger asChild>
                  <Button size="icon-sm" variant="ghost" aria-label="Map settings">
                    <Settings aria-hidden="true" />
                  </Button>
                </DialogTrigger>
                <DialogContent
                  title="Map settings"
                  description="The layers of the oil and gas map. Only admins see this."
                  className="max-w-2xl"
                >
                  {/* The map reads its list again after each change (F-247-2-D1-03). */}
                  <MapLayerSettings session={session} onChanged={layers.reload} />
                </DialogContent>
              </Dialog>
            )}
            <Button size="icon-sm" variant="ghost" aria-label="Hide layers" onClick={toggleLegend}>
              <PanelLeftClose aria-hidden="true" />
            </Button>
          </div>
          <div className="flex min-h-0 grow flex-col overflow-y-auto">
            <div className="flex flex-col gap-3 px-4 py-3">
              <OperatorPicker
                organizationId={session.organization.id}
                token={session.token}
                value={operator}
                onChange={pickOperator}
              />
              <div className="flex items-center gap-2">
                <span className={`${SIDE_LABEL} grow`}>Colour by</span>
                <SegmentedControl
                  label="Colour by"
                  options={[
                    { value: 'status', label: 'Status' },
                    { value: 'operator', label: 'Operator' },
                  ]}
                  value={colourBy}
                  onChange={setColourBy}
                />
              </div>
              {byOperator !== null && (
                <div role="group" aria-label="Operators in view" className="text-xs">
                  <p className={SIDE_LABEL}>Operators in view</p>
                  {byOperator.length === 0 ? (
                    <p className="mt-1.5 text-muted-foreground">
                      None yet: switch on wells, facilities or pipelines, and zoom in.
                    </p>
                  ) : (
                    <ul className="mt-2 flex flex-col gap-1">
                      {[...byOperator, null].map((o) => (
                        <li key={o?.key ?? 'other'} className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: o?.colour ?? OPERATOR_OTHER }}
                          />
                          <span className="grow truncate">{o?.name ?? 'Every other operator'}</span>
                          {o && (
                            <span className="text-muted-foreground tabular-nums">
                              {o.count.toLocaleString('en-CA')}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {land.view !== null && (
                    <p className="mt-1.5 text-muted-foreground">
                      Crown land by its holder’s name, matched to the operators by name.
                    </p>
                  )}
                </div>
              )}
              <Fold label="Jump to">
                <div className="grid grid-cols-2 gap-2">
                  <JumpButton
                    title="Next sale"
                    note={
                      sales.nextSale
                        ? `${saleDay(sales.nextSale.date)}, ${sales.nextSale.parcels.toLocaleString('en-CA')} ${sales.nextSale.parcels === 1 ? 'parcel' : 'parcels'}`
                        : 'none posted'
                    }
                    disabled={sales.nextSale === null}
                    onClick={() => {
                      if (!sales.nextSale) return;
                      setSection('sales');
                      sales.showSale(sales.nextSale.date, goTo);
                    }}
                  />
                  <JumpButton
                    title="Last sale"
                    note={
                      sales.lastSale
                        ? `${saleDay(sales.lastSale.date)}, ${sales.lastSale.sold.toLocaleString('en-CA')} sold`
                        : 'none held'
                    }
                    disabled={sales.lastSale === null}
                    onClick={() => {
                      if (!sales.lastSale) return;
                      setSection('sales');
                      sales.showSale(sales.lastSale.date, goTo);
                    }}
                  />
                  {Object.values(LAND_RIGHTS).map((play) => (
                    <JumpButton
                      key={play.key}
                      title={play.name}
                      note="past year"
                      onClick={() => {
                        setSection('sales');
                        sales.showPastYear(play.key);
                        land.setRights(play.key);
                        const loaded = wells.formations.find((f) => f.key === play.key);
                        if (!loaded) return;
                        wells.choose(loaded.key);
                        const a = loaded.area;
                        goTo([a.west, a.south, a.east, a.north]);
                      }}
                    />
                  ))}
                </div>
              </Fold>
            </div>
            {LAYER_GROUPS.map((group) => (
              <LayerGroup
                key={group.title}
                title={group.title}
                open={groupShown(group)}
                onToggle={() => {
                  toggleGroup(group);
                }}
                on={group.sections.filter(isOn).length}
                of={group.sections.length}
              >
                {group.sections.map((name) => {
                  const legend = ownColours(name) ? legendOf(name) : null;
                  return (
                    <div key={name}>
                      {sectionOf(name)}
                      {legend !== null && legend !== undefined && legend !== false && (
                        <div className="px-4 pb-2 pl-13 text-xs">{legend}</div>
                      )}
                    </div>
                  );
                })}
              </LayerGroup>
            ))}
            {/* The township grid and the other services' layers that are on (F-271, F-139). */}
            <LayerGroup
              title="Reference"
              open={referenceOpen}
              onToggle={() => {
                setReferenceOpen((before) => !before);
              }}
              on={(grid.on ? 1 : 0) + layers.layers.filter((l) => layers.chosen.has(l.id)).length}
              of={1 + layers.layers.length}
            >
              <div className="flex flex-col gap-3 px-4 pt-1 pb-3 pl-10 text-xs">
                <div>{grid.legend()}</div>
                <MapLayersLegend state={layers} />
              </div>
            </LayerGroup>
          </div>
          {/* What each layer shows, how current it is and its warnings (F-307). No licence or
              terms wording (F-424). */}
          <div className="shrink-0 border-t px-4 py-2.5 text-xs">
            <Dialog>
              <DialogTrigger asChild>
                <button
                  type="button"
                  className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  About the data
                  {updated ? `, updated ${formatAlberta(updated, { weekday: false })}` : ''}
                </button>
              </DialogTrigger>
              <DialogContent
                title="About the map's data"
                description="What each layer shows, how current it is, and what to keep in mind."
                className="max-w-2xl"
              >
                <div className="flex max-h-[60vh] flex-col gap-1.5 overflow-y-auto text-xs text-muted-foreground">
                  {sales.about()}
                  {land.about()}
                  {wells.about()}
                  {facilities.about()}
                  {pipelines.about()}
                  {rigs.about()}
                  {formations.about()}
                  {grid.about()}
                  {prices.about()}
                  {geology.about()}
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </aside>
        {/* The map fills the page under the top bar (the anchor: the map to the window's edges).
            Its zoom buttons and distance bar sit at its foot on the right, moved clear of the
            details box by its width while it shows (`map-page`, base.css). */}
        <div
          className="map-page relative min-w-0 flex-1 overflow-hidden bg-muted"
          style={
            {
              '--map-right-inset': detailsShown ? 'calc(var(--spacing-details) + 0.75rem)' : '0px',
            } as CSSProperties
          }
        >
          <DetailsDock value={docked ? dock : null}>
            <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Loading map…</p>}>
              <FacilityMap
                token={mapbox.token}
                basemap={basemap}
                theme={theme}
                pins={NO_PINS}
                selectedId={null}
                start={CANADA}
                scale
                paper
                onSelect={() => undefined}
                overlays={layers.overlays}
                authToken={session.token}
                st37={wellsView}
                onSt37Hover={setHover}
                onSt37Click={(found) => {
                  if (found) {
                    grid.clearPick();
                    setClicks((n) => n + 1);
                  }
                  setClicked(found);
                }}
                st37Locked={locked}
                land={landView}
                landSales={sales.view}
                grid={grid.view}
                gridTownships={grid.townships}
                onEmptyClick={grid.identify}
                facilities={facilitiesView}
                pipelines={pipelinesView}
                rigs={rigs.view}
                formations={formations.view}
                geology={geology.view}
                geologyTipAt={geology.tipAt}
                onLandClick={(pick) => {
                  if (pick) setClicks((n) => n + 1);
                  pickLand(pick);
                }}
                onLandHover={setLandHover}
                landHover={hoverShape}
                hoverBox={
                  hover ? (
                    <St37Tip hover={hover} byUwi={wells.byUwi} legsOf={wells.legsOf} />
                  ) : landHover?.startsWith('facility:') ? (
                    <FacilityTip facility={facilities.byKey.get(landHover) ?? null} />
                  ) : landHover?.startsWith('pipeline:') ? (
                    <PipelineTip pipeline={pipelines.byKey.get(landHover) ?? null} />
                  ) : landHover?.startsWith('rig:') ? (
                    <RigTip move={rigs.byKey.get(landHover) ?? null} />
                  ) : (
                    <LandTip landKey={landHover} land={land} sales={sales} />
                  )
                }
                fitTo={fitTo}
                onViewChange={(bbox, zoom) => {
                  camera.current = bbox;
                  layers.onViewChange(bbox, zoom);
                  wells.onViewChange(bbox);
                  land.onViewChange(bbox, zoom);
                  sales.onViewChange(bbox, zoom);
                  grid.onViewChange(bbox, zoom);
                  facilities.onViewChange(bbox, zoom);
                  pipelines.onViewChange(bbox, zoom);
                  rigs.onViewChange(bbox, zoom);
                }}
                onOverlayClick={layers.setPicked}
                onLayersStale={layers.onStale}
                layersRetry={layers.retry}
                onTokenRefused={() => {
                  setRefused(true);
                }}
              />
            </Suspense>
            {/* The Ask the map panel (F-306): at the map's left edge, beside the legend. */}
            {asking && (
              <AskMapBar
                autoFocus
                // Its foot clear of the base map's logo and credit, which Mapbox's terms require
                // (F-427-R1-01).
                className="absolute top-3 bottom-16 left-3 z-30 w-96 max-w-[calc(100%-1.5rem)] animate-drawer-in"
                onClose={() => {
                  setAsking(false);
                }}
                askClaude={(text) =>
                  sendJson<MapAskAnswer>(
                    `/petroleum/ask?organization_id=${encodeURIComponent(session.organization.id)}`,
                    session.token,
                    'POST',
                    { text },
                  )
                }
                onApply={(settings, place) => {
                  setBefore(snapshot());
                  // A place named moves the map last, over a play's area.
                  applyAll(place ? { ...settings, camera: place.bounds } : settings);
                }}
                canUndo={before !== null}
                onUndo={() => {
                  if (before) applyAll(before);
                  setBefore(null);
                }}
              />
            )}
            <MapLayersPanel state={layers} side="right" />
            <LandPanel
              // A panel of its own for each click: it starts on the first piece of land under it.
              key={landPick ? `land:${landPick.keys.join(',')}` : 'land'}
              pick={kept || facilityPicked || pipelineOpen || rigPicked ? null : landPick}
              land={land}
              sales={sales}
              goTo={goTo}
              onClose={() => {
                pickLand(null);
              }}
            />
            {/* A square of the grid a click on nothing else named (F-271). */}
            {!kept && !landPick && (
              <GridPanel pick={grid.pick} goTo={goTo} onClose={grid.clearPick} />
            )}
            <FacilityPanel
              facility={kept ? null : facilityPicked}
              fileDate={facilities.fileDate}
              goTo={goTo}
              onClose={() => {
                pickLand(null);
              }}
            />
            <PipelinePanel
              key={pipelineOpen ? pipelineOpen.key : 'pipeline'}
              pipeline={kept ? null : pipelineOpen}
              member={{ organizationId: session.organization.id, token: session.token }}
              fileDate={pipelines.fileDate}
              goTo={goTo}
              onClose={() => {
                pickLand(null);
              }}
            />
            <RigPanel
              move={kept ? null : rigPicked}
              movesOf={rigs.movesOf}
              goTo={goTo}
              onClose={() => {
                pickLand(null);
              }}
            />
            <St37Panel
              // A panel of its own for each click: the leg clicked is the one it starts on (F-258).
              key={kept ? `${kept.uwis[0] ?? ''}@${String(kept.x)},${String(kept.y)}` : 'well'}
              pick={kept}
              onClose={() => {
                setClicked(null);
              }}
              byUwi={clickedWells}
              legsOf={clickedLegs}
              member={{ organizationId: session.organization.id, token: session.token }}
              goTo={goTo}
            />
            <PickedFeatureCard state={layers} token={session.token} className="left-3" />
          </DetailsDock>
        </div>
        {/* What is selected (F-440, drawn again beside the map's anchor): a box over the map's
            right side from 768 px, the panels drawn into it, as tall as what it holds. Not there
            while it holds nothing. */}
        <div className="pointer-events-none absolute top-3 right-3 bottom-3 z-30 hidden flex-col md:flex">
          <div
            ref={setDock}
            hidden={!detailsShown}
            className="pointer-events-auto flex max-h-full w-details flex-col overflow-hidden rounded-floating bg-popover text-popover-foreground shadow-md empty:hidden"
          />
        </div>
      </div>
    </div>
  );
}

/** The width an element has, watched; null where it cannot be watched. */
function useWidth(element: HTMLElement | null): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!element || typeof ResizeObserver !== 'function') return;
    const watcher = new ResizeObserver(() => {
      setWidth(element.clientWidth);
    });
    // It reports the first size as soon as it watches.
    watcher.observe(element);
    return () => {
      watcher.disconnect();
    };
  }, [element]);
  return width;
}

/**
 * The least width for both boxes and a map between them: the legend's and the details' widths,
 * read from their tokens (17 and 20 rem as drawn, F-440-2-R1-05), each box's distance from the
 * map's edge (F-440-3-R1-03), and 22 rem of map.
 */
function bothColumnsPx(): number {
  const root = getComputedStyle(document.documentElement);
  const rem = parseFloat(root.fontSize) || 16;
  const width = (token: string, fallback: number) => {
    const value = root.getPropertyValue(token).trim();
    const number = parseFloat(value);
    if (!Number.isFinite(number)) return fallback * rem;
    return value.endsWith('px') ? number : number * rem;
  };
  return (
    width('--spacing-layers', 17) +
    width('--spacing-details', 20) +
    (2 * BOX_EDGE_REM + MAP_LEAST_REM) * rem
  );
}

/** How far each box sits from the map's edge: `left-3` and `right-3`. */
const BOX_EDGE_REM = 0.75;

/** The least width the map keeps between the two boxes. */
const MAP_LEAST_REM = 22;

type SideSection =
  | 'sales'
  | 'land'
  | 'facilities'
  | 'pipelines'
  | 'rigs'
  | 'wells'
  | 'formations'
  | 'prices'
  | 'geology';

interface LayerGroupDef {
  title: string;
  sections: SideSection[];
}

/** The Layers panel's groups, by subject (F-427; Felt: layers grouped and folded). */
export const LAYER_GROUPS: readonly LayerGroupDef[] = [
  { title: 'Wells and licences', sections: ['wells', 'formations'] },
  { title: 'Land', sections: ['sales', 'land'] },
  { title: 'Facilities and pipelines', sections: ['facilities', 'pipelines'] },
  { title: 'Drilling', sections: ['rigs'] },
  { title: 'Geology', sections: ['geology'] },
  { title: 'Prices', sections: ['prices'] },
];

/** Whether the Layers panel starts hidden: on a screen too narrow to show it beside the map. */
function startsFolded(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches;
}

/** A Jump to button: where it leads, and a few words of what is there. */
function JumpButton({
  title,
  note,
  disabled,
  onClick,
}: {
  title: string;
  note: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex flex-col items-start rounded-control border bg-card px-3 py-2 text-left transition-colors duration-(--duration-instant) hover:bg-accent disabled:opacity-60 disabled:hover:bg-card"
    >
      <span className="text-dense font-medium">{title}</span>
      <span className="text-xs text-muted-foreground">{note}</span>
    </button>
  );
}
