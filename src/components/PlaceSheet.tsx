import { useEffect, useMemo, useState } from "react";
import { zoneAt, fToC, FROST_DATES, type Zone } from "../lib/hardiness";
import { soilAt, phLabel, type SoilReport } from "../lib/soil";
import { reverseGeocode, type Place } from "../lib/geocode";
import { placesAt, speciesCounts, type InatPlace, type SpeciesCount, type InatTaxon } from "../lib/inat";
import { buildInatParams, activeFilterCount, describeFilters, type PlantFilters } from "../lib/filters";
import { lifespansFor } from "../lib/traits";
import { picksForSpot } from "../lib/library";
import { STATE_REGIONS, REGION_NAMES, type Region, type Plant } from "../data/plants";
import { FilterPanel } from "./MapControls";
import { PlantCard } from "./PlantCard";

export interface SpotContext {
  lat: number;
  lon: number;
  place: Place | null;
  zone: Zone | null;
  soil: SoilReport | null;
  region?: Region[];
  /** iNaturalist place (county) for location-aware ranking. */
  inatPlaceId?: number;
}

interface Props {
  lat: number;
  lon: number;
  filters: PlantFilters;
  setFilters: (f: PlantFilters) => void;
  onContext: (c: SpotContext) => void;
  onOpenPlant: (p: Plant) => void;
  onOpenTaxon: (t: InatTaxon) => void;
  onClose: () => void;
}

type Load<T> = { state: "loading" } | { state: "done"; value: T } | { state: "error"; message: string };

function useLoad<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[]): Load<T> {
  const [v, setV] = useState<Load<T>>({ state: "loading" });
  useEffect(() => {
    const ac = new AbortController();
    setV({ state: "loading" });
    fn(ac.signal)
      .then((value) => !ac.signal.aborted && setV({ state: "done", value }))
      .catch((e) => !ac.signal.aborted && setV({ state: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

export default function PlaceSheet({ lat, lon, filters, setFilters, onContext, onOpenPlant, onOpenTaxon, onClose }: Props) {
  const zone = useLoad(() => zoneAt(lat, lon), [lat, lon]);
  const place = useLoad((s) => reverseGeocode(lat, lon, s), [lat, lon]);
  const soil = useLoad((s) => soilAt(lat, lon, s), [lat, lon]);
  const inatPlaces = useLoad((s) => placesAt(lat, lon, s), [lat, lon]);
  const [tab, setTab] = useState<"native" | "picks">("native");
  const [showFilters, setShowFilters] = useState(false);

  const z = zone.state === "done" ? zone.value : null;
  const pl = place.state === "done" ? place.value : null;
  const sr = soil.state === "done" ? soil.value : null;
  const region = pl?.stateCode ? STATE_REGIONS[pl.stateCode] : undefined;
  // Use the dominant component that has lab data (urban land and water have none).
  const topSoil = sr?.components.find((c) => c.ph != null || c.texture != null);
  const dominant = sr?.components[0];

  const county: InatPlace | undefined = inatPlaces.state === "done" ? inatPlaces.value[0] : undefined;

  useEffect(() => {
    onContext({ lat, lon, place: pl, zone: z, soil: sr, region, inatPlaceId: county?.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, pl, z, sr, county?.id]);

  const species = useLoad<{ total: number; results: SpeciesCount[]; note?: string }>(
    async (signal) => {
      if (!county) return { total: 0, results: [] };
      const params = buildInatParams({ ...filters, lifespans: [] });
      if (!params) return { total: 0, results: [] };
      params.set("place_id", String(county.id));
      params.set("per_page", "60");
      const res = await speciesCounts(params, signal);
      if (!filters.lifespans.length) return res;
      try {
        const spans = await lifespansFor(res.results.map((r) => r.taxon.name));
        const kept = res.results.filter((r) => spans[r.taxon.name]?.some((l) => filters.lifespans.includes(l)));
        return { total: kept.length, results: kept, note: `Lifespan (from Kew's checklist) checked for the ${res.results.length} most-recorded species.` };
      } catch (e) {
        return { ...res, note: `${e instanceof Error ? e.message : "Lifespan data unavailable."} Showing all lifespans.` };
      }
    },
    [county?.id, JSON.stringify(filters)],
  );

  const picks = useMemo(
    () => picksForSpot({ zone: z?.number, ph: topSoil?.ph ?? null, region, filters }),
    [z?.number, topSoil?.ph, region?.join(), JSON.stringify(filters)],
  );

  const title = pl ? pl.name : place.state === "loading" ? "Loading place…" : `${lat.toFixed(3)}, ${lon.toFixed(3)}`;

  return (
    <div className="sheet-content">
      <div className="sheet-head">
        <div>
          <h2>{title}</h2>
          <p className="muted small">{pl?.detail || `${lat.toFixed(4)}, ${lon.toFixed(4)}`}</p>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
      </div>

      <div className="stat-row">
        <div className="stat zone-stat" style={{ borderColor: z?.color }}>
          <span className="stat-label">Hardiness zone</span>
          {zone.state === "loading" && <span className="skeleton" />}
          {zone.state === "error" && <span className="muted small">Unavailable</span>}
          {zone.state === "done" && !z && <span className="muted small">Outside mapped area</span>}
          {z && (
            <>
              <span className="stat-value"><span className="zone-chip" style={{ background: z.color }}>{z.label}</span></span>
              <span className="small">{z.minF} to {z.maxF} °F ({fToC(z.minF)} to {fToC(z.maxF)} °C) winter low</span>
              <span className="small muted">Frost: last ≈ {FROST_DATES[z.number][0]}, first ≈ {FROST_DATES[z.number][1]}</span>
            </>
          )}
        </div>
        <div className="stat">
          <span className="stat-label">Topsoil</span>
          {soil.state === "loading" && <span className="skeleton" />}
          {soil.state === "error" && <span className="muted small">Soil service unavailable</span>}
          {soil.state === "done" && !sr && <span className="muted small">No soil survey here (water, urban fill or unmapped)</span>}
          {sr && !topSoil && <span className="stat-value small">{dominant?.name}</span>}
          {sr && !topSoil && <span className="small muted">No lab data for this map unit</span>}
          {topSoil && (
            <>
              <span className="stat-value">{topSoil.texture ?? topSoil.name}</span>
              {topSoil !== dominant && <span className="small muted">{topSoil.name} soil ({topSoil.percent}% of area)</span>}
              {topSoil.ph != null && <span className="small">pH {topSoil.ph} · {phLabel(topSoil.ph)}</span>}
              <span className="small muted">{topSoil.drainage ?? ""}</span>
            </>
          )}
        </div>
      </div>

      {sr && (
        <details className="soil-details">
          <summary>Soil profile: {sr.mapUnit}</summary>
          <table className="soil-table">
            <thead>
              <tr><th>Soil</th><th>%</th><th>pH</th><th>OM %</th><th>Sand/Silt/Clay</th><th>Drainage</th></tr>
            </thead>
            <tbody>
              {sr.components.filter((c) => c.percent > 0).map((c, i) => (
                <tr key={i}>
                  <td>{c.name}{c.order ? <span className="muted small"> ({c.order})</span> : null}</td>
                  <td>{c.percent}</td>
                  <td>{c.ph ?? "—"}</td>
                  <td>{c.organicMatter ?? "—"}</td>
                  <td>{c.sand != null ? `${c.sand}/${c.silt}/${c.clay}` : "—"}</td>
                  <td>{c.drainage ?? "—"}{c.hydrologicGroup ? ` · HSG ${c.hydrologicGroup}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">Surface horizon values from USDA-NRCS SSURGO. Hydrologic soil group A drains fastest, D slowest. Confirm with a soil test before amending.</p>
        </details>
      )}

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "native"} className={tab === "native" ? "on" : ""} onClick={() => setTab("native")}>
          {filters.nativeOnly ? "Native plants" : "Plants recorded"} {county ? `in ${county.name}` : "here"}
        </button>
        <button role="tab" aria-selected={tab === "picks"} className={tab === "picks" ? "on" : ""} onClick={() => setTab("picks")}>
          Garden picks ({picks.length})
        </button>
      </div>

      <div className="list-tools">
        <span className="small muted">{describeFilters(filters)}</span>
        <button className="chip" onClick={() => setShowFilters((v) => !v)}>
          ⚲ Filters{activeFilterCount(filters) ? ` (${activeFilterCount(filters)})` : ""}
        </button>
      </div>
      {showFilters && <FilterPanel filters={filters} setFilters={setFilters} compact />}

      {tab === "native" && (
        <div>
          {species.state === "loading" && <div className="grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="taxon-card skeleton-card" />)}</div>}
          {species.state === "error" && <p className="muted">Couldn't load plant records: {species.message}</p>}
          {species.state === "done" && (
            <>
              <p className="small muted">
                {species.value.total.toLocaleString()} species with research-grade iNaturalist records
                {filters.nativeOnly ? " that are native here" : ""}. Sorted by number of records.
                {species.value.note ? ` ${species.value.note}` : ""}
              </p>
              <div className="grid">
                {species.value.results.map((r) => (
                  <button key={r.taxon.id} className="taxon-card" onClick={() => onOpenTaxon(r.taxon)}>
                    {r.taxon.photo ? <img src={r.taxon.photo} alt="" loading="lazy" /> : <span className="no-photo">✿</span>}
                    <span className="taxon-name">{r.taxon.commonName ?? r.taxon.name}</span>
                    <span className="taxon-sci">{r.taxon.name}</span>
                    <span className="taxon-count">{r.count} records</span>
                  </button>
                ))}
              </div>
              {!species.value.results.length && <p className="muted">No species match these filters here. Try clearing a filter or picking another month.</p>}
            </>
          )}
        </div>
      )}
      {tab === "picks" && (
        <div>
          <p className="small muted">
            Plants from our library that are hardy in {z ? `zone ${z.label}` : "this zone"}
            {topSoil?.ph != null ? ` and tolerate pH ${topSoil.ph}` : ""}
            {region ? `. Natives of the ${region.map((r) => REGION_NAMES[r]).join(" / ")} come first.` : "."}
          </p>
          <div className="plant-list">
            {picks.map((p) => <PlantCard key={p.id} plant={p} region={region} onClick={() => onOpenPlant(p)} />)}
          </div>
          {!picks.length && <p className="muted">No library plants match. Try turning off "Native to the US only" or clearing filters.</p>}
        </div>
      )}
    </div>
  );
}
