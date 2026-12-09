import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type L from "leaflet";
import MapView, { type BaseStyle, type Lens, type SoilLayer } from "./components/MapView";
import { LayerPicker, Legend } from "./components/MapControls";
import PlaceSheet, { type SpotContext } from "./components/PlaceSheet";
import PlantDetail from "./components/PlantDetail";
import TaxonDetail from "./components/TaxonDetail";
import DesignStudio from "./components/DesignStudio";
import LibraryView from "./components/LibraryView";
import SearchBar from "./components/SearchBar";
import type { Plant } from "./data/plants";
import type { InatTaxon } from "./lib/inat";
import { heatmapTiles } from "./lib/inat";
import { buildInatParams, EMPTY_FILTERS, type PlantFilters, type LifespanLookup } from "./lib/filters";
import { lifespanLookup } from "./lib/traits";
import { subjectFromPlant, type DesignSubject } from "./lib/design";

// The photo identifier pulls in ONNX Runtime; load it only when the tab is opened.
const IdentifyView = lazy(() => import("./components/IdentifyView"));

type Tab = "explore" | "identify" | "design" | "library";
type Detail = { kind: "plant"; plant: Plant } | { kind: "taxon"; taxon: InatTaxon } | null;

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "explore", label: "Explore", icon: "🗺" },
  { key: "identify", label: "Identify", icon: "📷" },
  { key: "design", label: "Design", icon: "🎨" },
  { key: "library", label: "Plants", icon: "🌿" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("explore");
  const [base, setBase] = useState<BaseStyle>("map");
  const [lens, setLens] = useState<Lens>("hardiness");
  const [soilLayer, setSoilLayer] = useState<SoilLayer>("ph");
  const [opacity, setOpacity] = useState(0.7);
  const [showLayers, setShowLayers] = useState(false);
  const [filters, setFilters] = useState<PlantFilters>(EMPTY_FILTERS);
  const [point, setPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [spot, setSpot] = useState<SpotContext | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [subject, setSubject] = useState<DesignSubject | null>(null);
  const [flyTo, setFlyTo] = useState<{ lat: number; lon: number; zoom?: number; key: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [bounds, setBounds] = useState<L.LatLngBounds | null>(null);
  const [lifespans, setLifespans] = useState<{ lookup: LifespanLookup | null; status: string | null }>({ lookup: null, status: null });

  const pick = useCallback((lat: number, lon: number) => {
    setPoint({ lat, lon });
    setDetail(null);
    setTab("explore");
  }, []);

  // Lifespan filtering: classify the most-recorded species in view, debounced on map moves.
  const boundsKey = bounds ? [bounds.getNorth(), bounds.getSouth(), bounds.getEast(), bounds.getWest()].map((v) => v.toFixed(2)).join() : "";
  const lifespanTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (lens !== "plants" || !filters.lifespans.length || !bounds) {
      setLifespans({ lookup: null, status: null });
      return;
    }
    const ac = new AbortController();
    setLifespans((s) => ({ ...s, status: "Matching species in view to lifespan data…" }));
    window.clearTimeout(lifespanTimer.current);
    lifespanTimer.current = window.setTimeout(() => {
      lifespanLookup(
        { north: bounds.getNorth(), south: bounds.getSouth(), east: bounds.getEast(), west: bounds.getWest() },
        filters,
        ac.signal,
      )
        .then((lookup) => setLifespans({
          lookup,
          status: `Lifespan (Kew checklist) applied to the ${lookup.classified} of ${lookup.sampled} most-recorded species in this view. Pan or zoom to refresh.`,
        }))
        .catch((e) => !ac.signal.aborted && setLifespans({ lookup: null, status: `${e instanceof Error ? e.message : "Lifespan lookup failed."} Lifespan filter not applied.` }));
    }, 800);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lens, boundsKey, JSON.stringify(filters)]);

  const plantTiles = useMemo(() => {
    if (lens !== "plants") return null;
    const params = buildInatParams(filters, filters.lifespans.length ? lifespans.lookup ?? undefined : undefined);
    return params ? heatmapTiles(params) : null;
  }, [lens, filters, lifespans.lookup]);

  const plantStatus = lens === "plants" && !plantTiles ? "No plants match this combination of filters." : lifespans.status;

  const onIdentified = (s: DesignSubject) => {
    setSubject(s);
    setTab("design");
  };

  const locate = () => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        setFlyTo({ lat: pos.coords.latitude, lon: pos.coords.longitude, zoom: 12, key: Date.now() });
        pick(pos.coords.latitude, pos.coords.longitude);
      },
      () => alert("Couldn't get your location. Search for a place instead."),
    );
  };

  const openPlant = (p: Plant) => setDetail({ kind: "plant", plant: p });

  let panel: React.ReactNode;
  if (detail?.kind === "plant") {
    panel = (
      <PlantDetail plant={detail.plant} zone={spot?.zone?.number} region={spot?.region}
        onBack={() => setDetail(null)}
        onDesign={() => { setSubject(subjectFromPlant(detail.plant)); setDetail(null); setTab("design"); }} />
    );
  } else if (detail?.kind === "taxon") {
    panel = (
      <TaxonDetail taxon={detail.taxon} onBack={() => setDetail(null)} onOpenPlant={openPlant}
        onDesignWithColor={(name, scientific, hex) => {
          setSubject({
            name, scientific, colors: [{ name: "chosen color", hex }], months: [], sun: ["full", "part"], water: "medium",
            zones: spot?.zone ? [spot.zone.number, spot.zone.number] : [3, 9], ph: [5.5, 7.5], height: [1.5, 3], spread: [1, 2], woody: false,
          });
          setDetail(null);
          setTab("design");
        }} />
    );
  } else if (tab === "explore") {
    panel = point ? (
      <PlaceSheet key={`${point.lat},${point.lon}`} lat={point.lat} lon={point.lon} filters={filters} setFilters={setFilters}
        onContext={setSpot} onOpenPlant={openPlant} onOpenTaxon={(t) => setDetail({ kind: "taxon", taxon: t })}
        onClose={() => { setPoint(null); }} />
    ) : (
      <div className="sheet-content welcome">
        <h2>Mermaid's Garden</h2>
        <p>A map for plants and flowers across the United States.</p>
        <ul className="how">
          <li><strong>Tap anywhere</strong> to see its hardiness zone, measured soil (pH, texture, drainage) and the native plants recorded there.</li>
          <li><strong>Layers</strong> switches between Map, Satellite, Hybrid and Terrain, and overlays hardiness, soil or plants filtered by growth form, lifespan, season and botanical group.</li>
          <li><strong>Identify</strong> a plant from a photo for a care guide fitted to your zone.</li>
          <li><strong>Design</strong> color-harmonized plantings around any plant.</li>
        </ul>
        <button className="primary" onClick={locate}>◎ Use my location</button>
      </div>
    );
  } else if (tab === "identify") {
    panel = (
      <Suspense fallback={<div className="sheet-content muted">Loading identifier…</div>}>
        <IdentifyView spot={spot} onDesign={onIdentified} onOpenPlant={openPlant} />
      </Suspense>
    );
  } else if (tab === "design") {
    panel = <DesignStudio subject={subject} setSubject={setSubject} spot={spot} onOpenPlant={openPlant} />;
  } else {
    panel = <LibraryView filters={filters} setFilters={setFilters} zone={spot?.zone?.number} region={spot?.region} onOpenPlant={openPlant} />;
  }

  return (
    <div className={`app ${expanded ? "expanded" : ""}`}>
      <MapView base={base} lens={lens} soilLayer={soilLayer} plantTiles={plantTiles} opacity={opacity}
        marker={point} flyTo={flyTo} onPick={pick} onBounds={(b) => setBounds(b)} />

      <div className="top-bar">
        <SearchBar
          onPlace={(p) => { setFlyTo({ lat: p.lat, lon: p.lon, zoom: 11, key: Date.now() }); pick(p.lat, p.lon); }}
          onPlant={openPlant}
          onLocate={locate}
        />
        <div className="quick-lenses" role="group" aria-label="Map details">
          {([["hardiness", "❄ Zones"], ["soil", "⛰ Soil"], ["plants", "✿ Plants"]] as [Lens, string][]).map(([k, label]) => (
            <button key={k} className={`pill ${lens === k ? "on" : ""}`} onClick={() => setLens(lens === k ? "none" : k)}>{label}</button>
          ))}
        </div>
      </div>

      <button className="layers-btn" onClick={() => setShowLayers((v) => !v)} aria-label="Map layers">
        <span className="layers-icon" aria-hidden>◫</span>
        <span>Layers</span>
      </button>
      {showLayers && (
        <LayerPicker base={base} setBase={setBase} lens={lens} setLens={setLens} soilLayer={soilLayer} setSoilLayer={setSoilLayer}
          filters={filters} setFilters={setFilters} opacity={opacity} setOpacity={setOpacity} onClose={() => setShowLayers(false)} />
      )}
      <div className="legend-wrap">
        <Legend lens={lens} soilLayer={soilLayer} filters={filters} plantStatus={plantStatus} onOpenFilters={() => setShowLayers(true)} />
      </div>

      <aside className="panel" aria-label="Details">
        <button className="grabber" onClick={() => setExpanded((v) => !v)} aria-label={expanded ? "Collapse panel" : "Expand panel"}>
          <span />
        </button>
        <div className="panel-scroll">{panel}</div>
      </aside>

      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key && !detail ? "on" : ""} onClick={() => { setDetail(null); setTab(t.key); }}>
            <span aria-hidden>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
