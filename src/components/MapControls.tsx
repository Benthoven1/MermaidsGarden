import { useState } from "react";
import type { BaseStyle, Lens, SoilLayer } from "./MapView";
import { SOIL_LAYERS, soilLegendUrl } from "./MapView";
import {
  GROWTH_FORMS, GROUPS_OPTIONS, SEASON_OPTIONS, LIFESPAN_OPTIONS, activeFilterCount, describeFilters,
  type PlantFilters,
} from "../lib/filters";
import { ALL_ZONES, fToC } from "../lib/hardiness";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const BASES: { key: BaseStyle; label: string; thumb: string }[] = [
  { key: "map", label: "Map", thumb: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/6/24/16" },
  { key: "satellite", label: "Satellite", thumb: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/6/24/16" },
  { key: "hybrid", label: "Hybrid", thumb: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/6/24/16" },
  { key: "terrain", label: "Terrain", thumb: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/6/24/16" },
];

const LENSES: { key: Lens; label: string; icon: string; desc: string }[] = [
  { key: "none", label: "None", icon: "∅", desc: "Base map only" },
  { key: "hardiness", label: "Hardiness", icon: "❄", desc: "USDA zones (2023)" },
  { key: "soil", label: "Soil", icon: "⛰", desc: "pH, texture, carbon" },
  { key: "plants", label: "Plants", icon: "✿", desc: "Where plants grow" },
];

interface PickerProps {
  base: BaseStyle;
  setBase: (b: BaseStyle) => void;
  lens: Lens;
  setLens: (l: Lens) => void;
  soilLayer: SoilLayer;
  setSoilLayer: (s: SoilLayer) => void;
  filters: PlantFilters;
  setFilters: (f: PlantFilters) => void;
  opacity: number;
  setOpacity: (o: number) => void;
  onClose: () => void;
}

export function LayerPicker(p: PickerProps) {
  return (
    <div className="layer-picker" role="dialog" aria-label="Map layers">
      <div className="lp-head">
        <h2>Map layers</h2>
        <button className="icon-btn" onClick={p.onClose} aria-label="Close">✕</button>
      </div>
      <h3>Map type</h3>
      <div className="base-grid">
        {BASES.map((b) => (
          <button key={b.key} className={`base-card ${p.base === b.key ? "on" : ""}`} onClick={() => p.setBase(b.key)}>
            <span className="thumb" style={{ backgroundImage: `url(${b.thumb})` }}>
              {b.key === "hybrid" && <span className="thumb-labels">Labels</span>}
            </span>
            <span>{b.label}</span>
          </button>
        ))}
      </div>
      <h3>Details</h3>
      <div className="lens-grid">
        {LENSES.map((l) => (
          <button key={l.key} className={`lens-card ${p.lens === l.key ? "on" : ""}`} onClick={() => p.setLens(l.key)}>
            <span className="lens-icon" aria-hidden>{l.icon}</span>
            <span className="lens-label">{l.label}</span>
            <span className="lens-desc">{l.desc}</span>
          </button>
        ))}
      </div>
      {p.lens === "soil" && (
        <>
          <h3>Soil property</h3>
          <div className="chips">
            {(Object.keys(SOIL_LAYERS) as SoilLayer[]).map((k) => (
              <button key={k} className={`chip ${p.soilLayer === k ? "on" : ""}`} onClick={() => p.setSoilLayer(k)}>
                {SOIL_LAYERS[k].label}
              </button>
            ))}
          </div>
          {p.soilLayer === "survey" && <p className="muted small">Soil survey outlines appear when you zoom in to street level (zoom 12+). Tap a spot for its soil profile.</p>}
        </>
      )}
      {p.lens === "plants" && <FilterPanel filters={p.filters} setFilters={p.setFilters} />}
      {p.lens !== "none" && !(p.lens === "soil" && p.soilLayer === "survey") && (
        <label className="opacity">
          <span>Layer opacity</span>
          <input type="range" min={0.2} max={1} step={0.05} value={p.opacity} onChange={(e) => p.setOpacity(Number(e.target.value))} />
        </label>
      )}
    </div>
  );
}

interface FilterProps {
  filters: PlantFilters;
  setFilters: (f: PlantFilters) => void;
  compact?: boolean;
}

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function FilterPanel({ filters: f, setFilters, compact }: FilterProps) {
  const [open, setOpen] = useState<string | null>(compact ? null : "form");
  const usesMonth = f.seasons.some((s) => s !== "evergreen" && s !== "deciduous");
  const section = (
    id: string,
    title: string,
    subtitle: string,
    count: number,
    body: React.ReactNode,
  ) => (
    <div className={`filter-sec ${open === id ? "open" : ""}`}>
      <button className="filter-sec-head" onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id}>
        <span>
          <strong>{title}</strong>
          <span className="muted small"> {subtitle}</span>
        </span>
        {count > 0 && <span className="badge">{count}</span>}
        <span className="chev" aria-hidden>{open === id ? "▾" : "▸"}</span>
      </button>
      {open === id && <div className="filter-sec-body">{body}</div>}
    </div>
  );
  const chips = <K extends string>(opts: { key: K; label: string; hint: string; icon: string }[], sel: K[], set: (v: K[]) => void) => (
    <div className="chips">
      {opts.map((o) => (
        <button key={o.key} title={o.hint} className={`chip ${sel.includes(o.key) ? "on" : ""}`} onClick={() => set(toggle(sel, o.key))}>
          <span aria-hidden>{o.icon}</span> {o.label}
        </button>
      ))}
    </div>
  );
  return (
    <div className="filters">
      <div className="filters-top">
        <span className="muted small">Showing: <strong>{describeFilters(f)}</strong></span>
        {activeFilterCount(f) > 0 && (
          <button className="link" onClick={() => setFilters({ ...f, forms: [], groups: [], seasons: [], lifespans: [] })}>Clear</button>
        )}
      </div>
      {section("form", "Growth form", "size & shape", f.forms.length,
        chips(GROWTH_FORMS, f.forms, (forms) => setFilters({ ...f, forms })))}
      {section("life", "Lifespan & seasons", "annual, perennial, seasonal behavior", f.lifespans.length + f.seasons.length, (
        <>
          <p className="filter-label">Lifespan</p>
          {chips(LIFESPAN_OPTIONS, f.lifespans, (lifespans) => setFilters({ ...f, lifespans }))}
          <p className="filter-label">Seasonal behavior</p>
          {chips(SEASON_OPTIONS, f.seasons, (seasons) => setFilters({ ...f, seasons }))}
          {usesMonth && (
            <label className="month-pick">
              <span>Observed in</span>
              <select value={f.month} onChange={(e) => setFilters({ ...f, month: Number(e.target.value) })}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </label>
          )}
        </>
      ))}
      {section("group", "Botanical group", "flowering, cones, spores", f.groups.length,
        chips(GROUPS_OPTIONS, f.groups, (groups) => setFilters({ ...f, groups })))}
      <label className="switch">
        <input type="checkbox" checked={f.nativeOnly} onChange={(e) => setFilters({ ...f, nativeOnly: e.target.checked })} />
        <span>Native to the US only</span>
      </label>
    </div>
  );
}

interface LegendProps {
  lens: Lens;
  soilLayer: SoilLayer;
  filters: PlantFilters;
  plantStatus: string | null;
  onOpenFilters: () => void;
}

export function Legend({ lens, soilLayer, filters, plantStatus, onOpenFilters }: LegendProps) {
  if (lens === "none") return null;
  if (lens === "hardiness") {
    return (
      <div className="legend">
        <div className="legend-title">USDA hardiness zones · avg. annual extreme low</div>
        <div className="zone-ramp">
          {ALL_ZONES.map((z) => (
            <span key={z.index} style={{ background: z.color }} title={`Zone ${z.label}: ${z.minF} to ${z.maxF} °F (${fToC(z.minF)} to ${fToC(z.maxF)} °C)`}>
              {z.label.endsWith("a") ? z.number : ""}
            </span>
          ))}
        </div>
        <div className="legend-ends"><span>−60 °F</span><span>+70 °F</span></div>
        <div className="legend-note">Derived from 2023 PRISM/Oregon State data. Not the official USDA Plant Hardiness Zone Map.</div>
      </div>
    );
  }
  if (lens === "soil") {
    const url = soilLegendUrl(soilLayer);
    return (
      <div className="legend">
        <div className="legend-title">{SOIL_LAYERS[soilLayer].label} {SOIL_LAYERS[soilLayer].unit && <span className="muted">({SOIL_LAYERS[soilLayer].unit}, top 5 cm)</span>}</div>
        {url ? <img className="soil-legend" src={url} alt={`${SOIL_LAYERS[soilLayer].label} legend`} /> : <div className="legend-note">USDA soil survey polygons, visible at zoom 12+.</div>}
        <div className="legend-note">{soilLayer === "survey" ? "Source: USDA-NRCS SSURGO" : "Source: ISRIC SoilGrids 250 m, modeled"}. Tap the map for measured local soil.</div>
      </div>
    );
  }
  return (
    <div className="legend">
      <div className="legend-title">{describeFilters(filters)}{filters.nativeOnly ? " · native" : ""}</div>
      <div className="heat-ramp" />
      <div className="legend-ends"><span>Few records</span><span>Many records</span></div>
      {plantStatus && <div className="legend-note">{plantStatus}</div>}
      <button className="link small" onClick={onOpenFilters}>Change filters ({activeFilterCount(filters)})</button>
    </div>
  );
}
