// The shell, after the big map apps: the map is the page. On a desktop a rail holds the five sections and a
// panel beside the map holds the open one; on a phone the panel is a sheet over the map and the sections are
// a tab bar. Every screen is a URL, so links reopen it and Back steps through it.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type L from "leaflet";
import {
  Bookmark, BookOpen, Camera, ChevronLeft, ChevronRight, Copy, Ellipsis, Flower2, Info, Keyboard, Layers, LocateFixed,
  Map as MapIcon, MapPin, Minus, Monitor, Moon, Palette, Plus, Share2, Snowflake, Sun, X, Crosshair,
} from "lucide-react";
import MapView, { type BaseStyle, type Lens, type SoilLayer } from "./components/MapView";
import { BASES, LayerPicker, LENS_OPTIONS } from "./components/MapControls";
import Legend, { type MapViewState } from "./components/Legend";
import PlaceSheet, { type SpotContext } from "./components/PlaceSheet";
import PlantDetail from "./components/PlantDetail";
import TaxonDetail from "./components/TaxonDetail";
import LibraryView from "./components/LibraryView";
import SavedView from "./components/SavedView";
import AboutView from "./components/AboutView";
import SearchBar from "./components/SearchBar";
import { PLANT_BY_ID, type Plant } from "./data/plants";
import type { InatTaxon } from "./lib/inat";
import { heatmapTiles, pointTiles } from "./lib/inat";
import { buildInatParams, type PlantFilters, type LifespanLookup } from "./lib/filters";
import { lifespanLookup } from "./lib/traits";
import { subjectFromPlant, type DesignSubject } from "./lib/design";
import { analyze } from "./lib/color";
import { decode, encode, isNavigation, type AppState, type Design, type Tab } from "./lib/url";
import type { SavedItem } from "./lib/saved";
import { useTheme, type Theme } from "./lib/prefs";
import { Button, IconButton, Options, Skeleton, ToastProvider, useToast, share, ICON } from "./ui/kit";
import { Menu, type MenuSpec } from "./ui/Menu";
import { Sheet, type Detent } from "./ui/Sheet";

// The photo identifier pulls in ONNX Runtime and the studio is the largest screen: load each when opened.
const IdentifyView = lazy(() => import("./components/IdentifyView"));
const DesignStudio = lazy(() => import("./components/DesignStudio"));

const TABS: { key: Tab; label: string; icon: typeof MapIcon }[] = [
  { key: "explore", label: "Explore", icon: MapIcon },
  { key: "identify", label: "Identify", icon: Camera },
  { key: "design", label: "Design", icon: Palette },
  { key: "library", label: "Plants", icon: BookOpen },
  { key: "saved", label: "Saved", icon: Bookmark },
];

const SHORTCUTS: [string, string][] = [
  ["/", "Search"], ["L", "Layers"], ["1  2  3", "Zones, soil, plants"], ["+  −", "Zoom, with the map focused"], ["Esc", "Close or go back"], ["?", "This list"],
];

function useIsPhone() {
  const q = "(max-width: 819px)";
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return m;
}

/** App state lives in the URL. Navigation (tab, pin, open page, design) pushes; tweaks (layers, filters) replace. */
function useUrlState() {
  const [s, setS] = useState<AppState>(() => decode(location.search));
  const view = useRef(s.view);
  const prev = useRef(s);
  const popped = useRef(false);
  const initialView = useRef(s.view).current;
  useEffect(() => {
    const on = () => {
      popped.current = true;
      setS(decode(location.search));
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  useEffect(() => {
    if (popped.current) {
      popped.current = false;
    } else if (prev.current !== s) {
      const url = encode({ ...s, view: view.current });
      if (isNavigation(prev.current, s)) history.pushState(null, "", url);
      else history.replaceState(null, "", url);
    }
    prev.current = s;
  }, [s]);
  const update = useCallback((patch: Partial<AppState>) => setS((p) => ({ ...p, ...patch })), []);
  const setView = useCallback((v: AppState["view"]) => {
    view.current = v;
    history.replaceState(null, "", encode({ ...prev.current, view: v }));
  }, []);
  return { s, update, setView, initialView };
}

function subjectFrom(d: Design | null, zone?: number): DesignSubject | null {
  if (!d) return null;
  const p = d.plant ? PLANT_BY_ID.get(d.plant) : undefined;
  if (p) {
    const s = subjectFromPlant(p);
    if (d.hex) {
      const own = p.colors.find((c) => c.hex.toLowerCase() === d.hex!.toLowerCase());
      s.colors = own ? [own, ...p.colors.filter((c) => c !== own)] : [{ name: analyze(d.hex).family, hex: d.hex }, ...p.colors];
    }
    return s;
  }
  if (!d.hex) return null;
  const f = d.form ?? "herb";
  return {
    name: d.name ?? "Your colour", scientific: d.scientific, colors: [{ name: analyze(d.hex).family, hex: d.hex }], months: [],
    sun: ["full", "part"], water: "medium", zones: zone ? [zone, zone] : [3, 9], ph: [5.5, 7.5],
    height: f === "tree" ? [15, 40] : f === "shrub" ? [4, 8] : [1.5, 3], spread: f === "tree" ? [15, 30] : f === "shrub" ? [4, 6] : [1, 2], woody: f !== "herb",
  };
}

export default function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}

function Shell() {
  const { s, update, setView, initialView } = useUrlState();
  const { theme, setTheme, dark } = useTheme();
  const phone = useIsPhone();
  const toast = useToast();
  const map = useRef<L.Map | null>(null);
  const scroll = useRef<HTMLDivElement>(null);

  const [spot, setSpot] = useState<SpotContext | null>(null);
  const [view, setViewState] = useState<MapViewState | null>(null);
  const [opacity, setOpacity] = useState(0.72);
  const [layersOpen, setLayersOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [detent, setDetent] = useState<Detent>(s.pin || s.detail || s.tab !== "explore" ? "half" : "peek");
  const [menu, setMenu] = useState<MenuSpec | null>(null);
  const [help, setHelp] = useState(false);
  const [moving, setMoving] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [flyTo, setFlyTo] = useState<{ lat: number; lon: number; zoom?: number; key: number } | null>(
    s.pin && !s.view ? { ...s.pin, zoom: 12, key: 0 } : null,
  );
  const [lifespans, setLifespans] = useState<{ lookup: LifespanLookup | null; status: string | null }>({ lookup: null, status: null });

  // ---- Navigation ----
  const go = (tab: Tab) => {
    update({ tab, detail: null });
    if (phone) setDetent(tab === "explore" ? (s.pin ? "half" : "peek") : "full");
    setCollapsed(false);
  };
  const pick = useCallback((lat: number, lon: number) => {
    update({ pin: { lat, lon }, detail: null, tab: "explore" });
    setDetent((d) => (d === "full" ? "full" : "half"));
    setCollapsed(false);
    setMenu(null);
  }, [update]);
  const openPlant = (p: Plant) => {
    update({ detail: { kind: "plant", id: p.id } });
    setCollapsed(false);
    if (phone) setDetent("full");
  };
  const openTaxon = (t: InatTaxon) => {
    update({ detail: { kind: "taxon", id: t.id } });
    setCollapsed(false);
    if (phone) setDetent("full");
  };
  const design = (d: Design) => {
    update({ design: d, tab: "design", detail: null });
    if (phone) setDetent("full");
  };
  const back = () => update({ detail: null });
  const setFilters = (filters: PlantFilters) => update({ filters });
  const setLens = (lens: Lens) => update({ lens });

  const locate = () => {
    if (!navigator.geolocation) return toast("Location isn't available in this browser");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setFlyTo({ lat: p.coords.latitude, lon: p.coords.longitude, zoom: 13, key: Date.now() });
        pick(p.coords.latitude, p.coords.longitude);
      },
      () => toast("Couldn't get your location. Search for a place instead."),
      { timeout: 10000, maximumAge: 600000 },
    );
  };

  const openSaved = (it: SavedItem) => {
    if (it.kind === "place") {
      setFlyTo({ lat: it.lat, lon: it.lon, zoom: 13, key: Date.now() });
      pick(it.lat, it.lon);
    } else if (it.kind === "plant") {
      const p = PLANT_BY_ID.get(it.id);
      if (p) openPlant(p);
    } else {
      update({ detail: { kind: "taxon", id: it.id } });
    }
  };

  // ---- Map context menu: right-click, or a long press on touch. ----
  const onMapMenu = useCallback((lat: number, lon: number, x: number, y: number) => {
    const coords = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    setMenu({
      x, y, title: coords,
      items: [
        { label: "What's here", icon: MapPin, onSelect: () => pick(lat, lon) },
        { label: "Design for this spot", icon: Palette, onSelect: () => { pick(lat, lon); update({ tab: "design" }); } },
        "sep",
        { label: "Copy coordinates", icon: Copy, onSelect: () => navigator.clipboard.writeText(coords).then(() => toast("Coordinates copied"), () => toast("Couldn't copy")) },
        { label: "Share this spot", icon: Share2, onSelect: () => share(`${location.origin}${location.pathname}?pin=${lat.toFixed(5)},${lon.toFixed(5)}`, "A spot on Mermaid's Garden", toast) },
      ],
    });
  }, [pick, update, toast]);

  const onBounds = useCallback((b: L.LatLngBounds, zoom: number) => {
    const c = b.getCenter();
    setViewState({ north: b.getNorth(), south: b.getSouth(), east: b.getEast(), west: b.getWest(), zoom, lat: c.lat, lon: c.lng });
    setView({ lat: c.lat, lon: c.lng, zoom });
  }, [setView]);

  // Show the centre mark while the map moves, so the legend's "centre" has a place.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    let t: number | undefined;
    const start = () => { window.clearTimeout(t); setMoving(true); };
    const end = () => { t = window.setTimeout(() => setMoving(false), 1100); };
    m.on("movestart", start);
    m.on("moveend", end);
    return () => { m.off("movestart", start); m.off("moveend", end); window.clearTimeout(t); };
  }, [mapReady]);

  // ---- Keyboard ----
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (/input|textarea|select/i.test(el.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        if (menu || help) return;
        if (layersOpen) setLayersOpen(false);
        else if (s.detail) back();
        else if (s.pin) update({ pin: null });
      } else if (e.key === "?") setHelp(true);
      else if (e.key === "l" || e.key === "L") setLayersOpen((v) => !v);
      else if (e.key === "1") setLens(s.lens === "hardiness" ? "none" : "hardiness");
      else if (e.key === "2") setLens(s.lens === "soil" ? "none" : "soil");
      else if (e.key === "3") setLens(s.lens === "plants" ? "none" : "plants");
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  // ---- Lifespan filter: classify the most recorded species in view, debounced on map moves. ----
  const viewKey = view ? [view.north, view.south, view.east, view.west].map((v) => v.toFixed(2)).join() : "";
  useEffect(() => {
    if (s.lens !== "plants" || !s.filters.lifespans.length || !view) {
      setLifespans({ lookup: null, status: null });
      return;
    }
    const ac = new AbortController();
    setLifespans((x) => ({ ...x, status: "Matching species in view to lifespan data" }));
    const t = window.setTimeout(() => {
      lifespanLookup({ north: view.north, south: view.south, east: view.east, west: view.west }, s.filters, ac.signal)
        .then((lookup) => setLifespans({ lookup, status: `Lifespan, from Kew's checklist, applied to the ${lookup.classified} of ${lookup.sampled} most recorded species in view.` }))
        .catch((e) => !ac.signal.aborted && setLifespans({ lookup: null, status: `${e instanceof Error ? e.message : "Lifespan lookup failed."} Lifespan filter not applied.` }));
    }, 800);
    return () => { ac.abort(); window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.lens, viewKey, JSON.stringify(s.filters)]);

  const tiles = useMemo(() => {
    if (s.lens !== "plants") return { heat: null, points: null };
    const params = buildInatParams(s.filters, s.filters.lifespans.length ? lifespans.lookup ?? undefined : undefined);
    return params ? { heat: heatmapTiles(params), points: pointTiles(params) } : { heat: null, points: null };
  }, [s.lens, s.filters, lifespans.lookup]);
  const plantStatus = s.lens === "plants" && !tiles.heat ? "No plants match this combination of filters." : lifespans.status;

  const subject = useMemo(() => subjectFrom(s.design, spot?.zone?.number), [s.design, spot?.zone?.number]);

  // ---- The open page ----
  const pageKey = JSON.stringify([s.tab, s.detail, s.pin]);
  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
    const names: Record<Tab, string> = { explore: "Explore", identify: "Identify", design: "Design", library: "Plants", saved: "Saved" };
    document.title = `${s.detail?.kind === "about" ? "Data and sources" : names[s.tab]} · Mermaid's Garden`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  let page: React.ReactNode;
  const plant = s.detail?.kind === "plant" ? PLANT_BY_ID.get(s.detail.id) : undefined;
  if (plant) {
    page = <PlantDetail plant={plant} zone={spot?.zone?.number} region={spot?.region} onBack={back} onDesign={() => design({ plant: plant.id })} />;
  } else if (s.detail?.kind === "taxon") {
    page = <TaxonDetail id={s.detail.id} onBack={back} onOpenPlant={openPlant} onDesignWithColor={(name, scientific, hex) => design({ hex, name, scientific })} />;
  } else if (s.detail?.kind === "about") {
    page = <AboutView onBack={back} theme={theme} setTheme={setTheme} />;
  } else if (s.tab === "explore") {
    page = s.pin ? (
      <PlaceSheet key={`${s.pin.lat},${s.pin.lon}`} lat={s.pin.lat} lon={s.pin.lon} filters={s.filters} setFilters={setFilters}
        onContext={setSpot} onOpenPlant={openPlant} onOpenTaxon={openTaxon} onDesignHere={() => go("design")} onClose={() => update({ pin: null })} />
    ) : (
      <Welcome onLocate={locate} onAbout={() => update({ detail: { kind: "about" } })} />
    );
  } else if (s.tab === "identify") {
    page = <IdentifyView spot={spot} onDesign={design} onOpenPlant={openPlant} />;
  } else if (s.tab === "design") {
    page = <DesignStudio subject={subject} design={s.design} onDesign={design} spot={spot} onOpenPlant={openPlant} />;
  } else if (s.tab === "library") {
    page = <LibraryView filters={s.filters} setFilters={setFilters} zone={spot?.zone?.number} region={spot?.region} onOpenPlant={openPlant} />;
  } else {
    page = <SavedView onOpen={openSaved} />;
  }
  const body = <Suspense fallback={<Skeleton lines={6} />}><div key={pageKey}>{page}</div></Suspense>;
  const activeTab = s.detail ? null : s.tab;

  const railMenu = (x: number, y: number) => setMenu({
    x, y,
    items: [
      ...(["system", "light", "dark"] as Theme[]).map((t) => ({
        label: t === "system" ? "Match the system" : t === "light" ? "Light" : "Dark",
        icon: t === "system" ? Monitor : t === "light" ? Sun : Moon, checked: theme === t, onSelect: () => setTheme(t),
      })),
      "sep" as const,
      { label: "Data and sources", icon: Info, onSelect: () => update({ detail: { kind: "about" } }) },
      { label: "Keyboard shortcuts", icon: Keyboard, onSelect: () => setHelp(true) },
    ],
  });

  // The layers button previews the map you would switch to, as in the big map apps.
  const baseThumb = BASES.find((b) => b.key === (s.base === "map" ? "satellite" : "map"))!.thumb;
  const onPlace = (p: { lat: number; lon: number }) => { setFlyTo({ lat: p.lat, lon: p.lon, zoom: 12, key: Date.now() }); pick(p.lat, p.lon); };

  return (
    <div className={`app ${collapsed ? "is-collapsed" : ""}`}>
      {!phone && (
        <nav className="rail" aria-label="Sections">
          <span className="rail-mark" title="Mermaid's Garden"><Flower2 size={26} strokeWidth={1.6} aria-hidden /></span>
          {TABS.map((t) => (
            <button key={t.key} className={`rail-btn ${activeTab === t.key ? "is-on" : ""}`} aria-current={activeTab === t.key ? "page" : undefined} onClick={() => go(t.key)}>
              <t.icon {...ICON} aria-hidden />
              <span>{t.label}</span>
            </button>
          ))}
          <div className="rail-foot">
            <IconButton icon={Ellipsis} label="Appearance, sources and shortcuts" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); railMenu(r.right + 6, r.top); }} />
          </div>
        </nav>
      )}

      {!phone && (
        <aside className="panel" aria-label="Panel" inert={collapsed || undefined}>
          <div className="panel-inner">
            <div className="panel-top"><SearchBar onPlace={onPlace} onPlant={openPlant} /></div>
            <div className="panel-scroll" ref={scroll}>{body}</div>
          </div>
        </aside>
      )}
      {!phone && (
        <button className="panel-toggle" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Show the panel" : "Hide the panel"} aria-expanded={!collapsed}>
          {collapsed ? <ChevronRight size={16} aria-hidden /> : <ChevronLeft size={16} aria-hidden />}
        </button>
      )}

      <main className="map-wrap" aria-label="Map">
        <MapView base={s.base} dark={dark} initialView={initialView} lens={s.lens} soilLayer={s.soil} plantTiles={tiles.heat} pointTiles={tiles.points}
          opacity={opacity} marker={s.pin} flyTo={flyTo} onPick={pick} onBounds={onBounds} onContextMenu={onMapMenu}
          onMap={(m) => { map.current = m; setMapReady(true); }} padBottom={phone ? Math.round(window.innerHeight * 0.5) : 0} />
        {s.lens !== "none" && <Crosshair className={`crosshair ${moving ? "is-on" : ""}`} strokeWidth={1.5} aria-hidden />}

        <div className="map-top">
          {phone && <SearchBar onPlace={onPlace} onPlant={openPlant} />}
          <div className="lens-bar surface">
            <Options label="Map details" size="s" options={LENS_OPTIONS} value={s.lens} onChange={(k) => setLens(s.lens === k ? "none" : k)} />
          </div>
        </div>

        <div className="map-ctrls">
          <div className="surface zoom">
            <IconButton icon={Plus} label="Zoom in" onClick={() => map.current?.zoomIn()} />
            <IconButton icon={Minus} label="Zoom out" onClick={() => map.current?.zoomOut()} />
          </div>
          <div className="surface">
            <IconButton icon={LocateFixed} label="Show my location" onClick={locate} />
          </div>
        </div>

        <button className="layers-btn" style={{ backgroundImage: `url(${baseThumb})` }} onClick={() => setLayersOpen((v) => !v)} aria-expanded={layersOpen} aria-label="Layers">
          <span><Layers size={15} strokeWidth={2} aria-hidden /><span>Layers</span></span>
        </button>
        {layersOpen && (
          <LayerPicker base={s.base} setBase={(base: BaseStyle) => update({ base })} lens={s.lens} setLens={setLens}
            soilLayer={s.soil} setSoilLayer={(soil: SoilLayer) => update({ soil })} filters={s.filters} setFilters={setFilters}
            opacity={opacity} setOpacity={setOpacity} onClose={() => setLayersOpen(false)} />
        )}
        {!layersOpen && (
          <Legend lens={s.lens} soilLayer={s.soil} filters={s.filters} view={view} plantStatus={plantStatus}
            onOpenFilters={() => setLayersOpen(true)} onOpenTaxon={openTaxon} onPin={pick} />
        )}
      </main>

      {phone && <Sheet detent={detent} onDetent={setDetent} label="Details">{body}</Sheet>}
      {phone && (
        <nav className="tabbar" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.key} className={`rail-btn ${activeTab === t.key ? "is-on" : ""}`} aria-current={activeTab === t.key ? "page" : undefined} onClick={() => go(t.key)}>
              <t.icon {...ICON} aria-hidden />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      )}

      {menu && <Menu spec={menu} onClose={() => setMenu(null)} />}
      {help && (
        <>
          <div className="scrim" onClick={() => setHelp(false)} />
          <div className="dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onKeyDown={(e) => e.key === "Escape" && setHelp(false)}>
            <div className="dialog-head">
              <h2>Keyboard shortcuts</h2>
              <IconButton icon={X} label="Close" onClick={() => setHelp(false)} autoFocus />
            </div>
            <dl className="kv">
              {SHORTCUTS.map(([k, what]) => (
                <div key={k} style={{ display: "contents" }}>
                  <dt>{k.split("  ").map((x) => <kbd key={x}>{x}</kbd>)}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      )}
    </div>
  );
}

function Welcome({ onLocate, onAbout }: { onLocate: () => void; onAbout: () => void }) {
  const how: [typeof MapIcon, string, string][] = [
    [MapPin, "Any spot", "its hardiness zone, measured soil and the plants recorded there."],
    [Snowflake, "Layers", "zones, soil or plants, filtered by form, lifespan, season and group; each sharpens as you zoom."],
    [Camera, "Identify", "a plant from a photo, ranked by what grows near you."],
    [Palette, "Design", "a colour harmony, partner plants and a border plan around any plant."],
  ];
  return (
    <article className="page" aria-label="Mermaid's Garden">
      <header className="page-head">
        <div>
          <h1>Mermaid's Garden</h1>
          <p className="sub">A map of what grows where in the United States</p>
        </div>
      </header>
      <p className="lead">Click anywhere on the map, or search, for <strong>its zone, its soil and its plants</strong>.</p>
      <div className="actions"><Button primary icon={LocateFixed} onClick={onLocate}>Use my location</Button></div>
      <ul className="how">
        {how.map(([Icon, t, d], i) => <li key={t} style={{ "--i": i } as React.CSSProperties}><Icon {...ICON} aria-hidden /><span><strong>{t}</strong>: {d}</span></li>)}
      </ul>
      <p className="small muted">No account and no key; nothing is generated. <button className="link" onClick={onAbout}>Data and sources</button></p>
    </article>
  );
}
