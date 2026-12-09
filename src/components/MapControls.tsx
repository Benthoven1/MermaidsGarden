// The layer picker and the plant filters. Hick's law: the picker shows the base maps and the details;
// the options for a detail appear only once that detail is chosen.
import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { BaseStyle, Lens, SoilLayer } from "./MapView";
import { SOIL_LAYERS } from "./MapView";
import { activeFilterCount, describeFilters, EMPTY_FILTERS, type PlantFilters } from "../lib/filters";
import { IconButton, Options, type Option } from "../ui/kit";
import { FORM_OPTS, GROUP_OPTS, LENS_ICON, LIFE_OPTS, SEASON_OPTS } from "../ui/icons";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TILE = "https://server.arcgisonline.com/ArcGIS/rest/services";

export const BASES: { key: BaseStyle; label: string; thumb: string }[] = [
  { key: "map", label: "Map", thumb: `${TILE}/World_Street_Map/MapServer/tile/6/24/16` },
  { key: "satellite", label: "Satellite", thumb: `${TILE}/World_Imagery/MapServer/tile/6/24/16` },
  { key: "hybrid", label: "Hybrid", thumb: `${TILE}/World_Imagery/MapServer/tile/7/48/33` },
  { key: "terrain", label: "Terrain", thumb: `${TILE}/World_Topo_Map/MapServer/tile/6/24/16` },
];

export const LENS_OPTIONS: Option<Lens>[] = [
  { key: "hardiness", label: "Zones", icon: LENS_ICON.hardiness, hint: "USDA hardiness zones (2023 data)" },
  { key: "soil", label: "Soil", icon: LENS_ICON.soil, hint: "Soil pH, texture and carbon" },
  { key: "plants", label: "Plants", icon: LENS_ICON.plants, hint: "Where plants are recorded" },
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
  const soilOpts: Option<SoilLayer>[] = (Object.keys(SOIL_LAYERS) as SoilLayer[]).map((k) => ({ key: k, label: SOIL_LAYERS[k].label }));
  return (
    <div className="layer-picker surface" role="dialog" aria-label="Map layers">
      <div className="lp-head">
        <h2>Layers</h2>
        <IconButton icon={X} label="Close layers" onClick={p.onClose} />
      </div>
      <h3>Map type</h3>
      <div className="base-grid" role="radiogroup" aria-label="Map type">
        {BASES.map((b) => (
          <button key={b.key} role="radio" aria-checked={p.base === b.key} className={`base ${p.base === b.key ? "is-on" : ""}`} onClick={() => p.setBase(b.key)}>
            <span className="thumb" style={{ backgroundImage: `url(${b.thumb})` }} />
            <span>{b.label}</span>
          </button>
        ))}
      </div>
      <h3>Details</h3>
      <Options label="Map details" options={[...LENS_OPTIONS, { key: "none", label: "None", icon: LENS_ICON.none }]} value={p.lens} onChange={p.setLens} />
      {p.lens === "soil" && (
        <>
          <h3>Soil property</h3>
          <Options label="Soil property" size="s" options={soilOpts} value={p.soilLayer} onChange={p.setSoilLayer} />
          {p.soilLayer === "survey" && <p className="small muted">Survey outlines draw from street level (zoom 12) in. Tap one for its soil profile.</p>}
        </>
      )}
      {p.lens === "plants" && (
        <>
          <h3>Which plants</h3>
          <FilterPanel filters={p.filters} setFilters={p.setFilters} />
        </>
      )}
      {p.lens !== "none" && !(p.lens === "soil" && p.soilLayer === "survey") && (
        <label className="range">
          <span>Strength</span>
          <input type="range" min={0.2} max={1} step={0.05} value={p.opacity} onChange={(e) => p.setOpacity(Number(e.target.value))} />
          <output>{Math.round(p.opacity * 100)}%</output>
        </label>
      )}
    </div>
  );
}

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function FilterPanel({ filters: f, setFilters, compact }: { filters: PlantFilters; setFilters: (f: PlantFilters) => void; compact?: boolean }) {
  const [open, setOpen] = useState<string | null>(compact ? null : "form");
  const usesMonth = f.seasons.some((s) => s !== "evergreen" && s !== "deciduous");
  const section = (id: string, title: string, sub: string, count: number, body: React.ReactNode) => (
    <div className="filter-sec">
      <button className="filter-head" onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id}>
        <span className="t"><span>{title}</span><span>{sub}</span></span>
        {count > 0 && <span className="count">{count}</span>}
        <ChevronDown size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {open === id && <div className="filter-body">{body}</div>}
    </div>
  );
  const n = activeFilterCount(f);
  return (
    <div className="filters">
      <div className="filter-summary">
        <span>{describeFilters(f)}{f.nativeOnly ? ", native" : ""}</span>
        {n > 0 && <button className="link" onClick={() => setFilters({ ...EMPTY_FILTERS, nativeOnly: f.nativeOnly, month: f.month })}>Clear {n}</button>}
      </div>
      {section("form", "Growth form", "Trees, shrubs, wildflowers", f.forms.length,
        <Options multi size="s" label="Growth form" options={FORM_OPTS} value={f.forms} onChange={(k) => setFilters({ ...f, forms: toggle(f.forms, k) })} />)}
      {section("life", "Lifespan and season", "Annual or perennial, what it is doing now", f.lifespans.length + f.seasons.length, (
        <>
          <p className="filter-label">Lifespan</p>
          <Options multi size="s" label="Lifespan" options={LIFE_OPTS} value={f.lifespans} onChange={(k) => setFilters({ ...f, lifespans: toggle(f.lifespans, k) })} />
          <p className="filter-label">Seasonal behavior</p>
          <Options multi size="s" label="Seasonal behavior" options={SEASON_OPTS} value={f.seasons} onChange={(k) => setFilters({ ...f, seasons: toggle(f.seasons, k) })} />
          {usesMonth && (
            <label className="range">
              <span>Seen in</span>
              <select className="select" value={f.month} onChange={(e) => setFilters({ ...f, month: Number(e.target.value) })}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </label>
          )}
        </>
      ))}
      {section("group", "Botanical group", "Flowers, cones, spores", f.groups.length,
        <Options multi size="s" label="Botanical group" options={GROUP_OPTS} value={f.groups} onChange={(k) => setFilters({ ...f, groups: toggle(f.groups, k) })} />)}
      <label className="switch filter-sec">
        <span>Native to the US only</span>
        <input type="checkbox" checked={f.nativeOnly} onChange={(e) => setFilters({ ...f, nativeOnly: e.target.checked })} />
      </label>
    </div>
  );
}
