import { useMemo, useState } from "react";
import { PLANTS, type Plant, type Region } from "../data/plants";
import { plantMatches } from "../lib/library";
import type { PlantFilters } from "../lib/filters";
import { FilterPanel } from "./MapControls";
import { PlantCard } from "./PlantCard";

interface Props {
  filters: PlantFilters;
  setFilters: (f: PlantFilters) => void;
  zone?: number;
  region?: Region[];
  onOpenPlant: (p: Plant) => void;
}

export default function LibraryView({ filters, setFilters, zone, region, onOpenPlant }: Props) {
  const [q, setQ] = useState("");
  const [zoneOnly, setZoneOnly] = useState(true);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return PLANTS.filter((p) => {
      if (t && !p.common.toLowerCase().includes(t) && !p.scientific.toLowerCase().includes(t)) return false;
      if (zoneOnly && zone != null && (zone < p.zones[0] || zone > p.zones[1])) return false;
      return plantMatches(p, filters, region);
    }).sort((a, b) => a.common.localeCompare(b.common));
  }, [q, filters, zone, zoneOnly, region]);

  return (
    <div className="sheet-content">
      <div className="sheet-head">
        <div>
          <h2>Plant library</h2>
          <p className="muted small">{PLANTS.length} curated garden plants with care, hardiness and color data.</p>
        </div>
      </div>
      <input className="text-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name…" aria-label="Search the library" />
      {zone != null && (
        <label className="switch">
          <input type="checkbox" checked={zoneOnly} onChange={(e) => setZoneOnly(e.target.checked)} />
          <span>Only plants hardy in zone {zone}</span>
        </label>
      )}
      <FilterPanel filters={filters} setFilters={setFilters} compact />
      <p className="small muted">{list.length} plants</p>
      <div className="plant-list">
        {list.map((p) => <PlantCard key={p.id} plant={p} region={region} onClick={() => onOpenPlant(p)} />)}
      </div>
    </div>
  );
}
