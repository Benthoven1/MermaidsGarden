import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { PLANTS, GROWTH_FORM_LABEL, growthForm, type Plant, type Region } from "../data/plants";
import { plantMatches } from "../lib/library";
import { monthRange } from "../lib/design";
import type { PlantFilters } from "../lib/filters";
import { FilterPanel } from "./MapControls";
import { IconButton, Row, Swatches, ICON } from "../ui/kit";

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
    <article className="page" aria-label="Plants">
      <header className="page-head">
        <div>
          <h1>Plants</h1>
          <p className="sub">{list.length} of {PLANTS.length} garden plants with care, hardiness and colour</p>
        </div>
      </header>
      <label className="field" style={{ marginTop: 12 }}>
        <Search {...ICON} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name" aria-label="Filter plants by name" />
        {q && <IconButton icon={X} label="Clear" onClick={() => setQ("")} />}
      </label>
      {zone != null && (
        <label className="switch">
          <span>Only plants hardy in zone {zone}</span>
          <input type="checkbox" checked={zoneOnly} onChange={(e) => setZoneOnly(e.target.checked)} />
        </label>
      )}
      <FilterPanel filters={filters} setFilters={setFilters} compact />
      <ul className="rows">
        {list.map((p, i) => {
          const native = region ? p.native.some((r) => region.includes(r)) : false;
          return (
            <Row key={p.id} i={i} onClick={() => onOpenPlant(p)} glyph={<Swatches colors={p.colors.slice(0, 2)} size={13} />}
              title={p.common} meta={`${GROWTH_FORM_LABEL[growthForm(p)]}, zones ${p.zones[0]} to ${p.zones[1]}, ${monthRange(p.months)}`}
              figure={p.invasive ? <span className="t-bad">Invasive risk</span> : native ? <span className="t-good">Native</span> : null} />
          );
        })}
      </ul>
      {!list.length && <div className="empty"><strong>No plants match</strong><p>Clear a filter or the zone switch.</p></div>}
    </article>
  );
}
