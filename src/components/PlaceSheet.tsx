// A place: what grows here. The page answers in one sentence first (zone, soil, how many plants are
// recorded), then shows the figures, then the plants, then the measured soil profile.
import { useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkCheck, CalendarDays, Copy, Sprout, FlaskConical, Mountain, Palette, Share2, SlidersHorizontal, Snowflake, X } from "lucide-react";
import { zoneAt, fToC, FROST_DATES, type Zone } from "../lib/hardiness";
import { soilAt, phLabel, type SoilReport } from "../lib/soil";
import { reverseGeocode, type Place } from "../lib/geocode";
import { placesAt, speciesCounts, type InatPlace, type SpeciesCount, type InatTaxon } from "../lib/inat";
import { buildInatParams, activeFilterCount, describeFilters, type PlantFilters } from "../lib/filters";
import { lifespansFor } from "../lib/traits";
import { picksForSpot } from "../lib/library";
import { STATE_REGIONS, REGION_NAMES, GROWTH_FORM_LABEL, growthForm, type Region, type Plant } from "../data/plants";
import { monthRange } from "../lib/design";
import { placeKey, useSaved } from "../lib/saved";
import { FilterPanel } from "./MapControls";
import { bloom, Button, ErrorRow, IconButton, Options, Row, Skeleton, Swatches, Tile, useToast, share, ICON } from "../ui/kit";
import { Figure } from "../ui/Figure";
import { Flower2 } from "lucide-react";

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
  onDesignHere: () => void;
  onClose: () => void;
}

type Load<T> = { state: "loading" } | { state: "done"; value: T } | { state: "error"; message: string };

export function useLoad<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[]): [Load<T>, () => void] {
  const [v, setV] = useState<Load<T>>({ state: "loading" });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    setV({ state: "loading" });
    fn(ac.signal)
      .then((value) => !ac.signal.aborted && setV({ state: "done", value }))
      .catch((e) => !ac.signal.aborted && setV({ state: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);
  return [v, () => setNonce((n) => n + 1)];
}

const phTone = (ph: number) => (ph >= 6 && ph <= 7.3 ? "good" : ph < 5 || ph > 8 ? "bad" : "watch");

export default function PlaceSheet({ lat, lon, filters, setFilters, onContext, onOpenPlant, onOpenTaxon, onDesignHere, onClose }: Props) {
  const [zone] = useLoad(() => zoneAt(lat, lon), [lat, lon]);
  const [place] = useLoad((s) => reverseGeocode(lat, lon, s), [lat, lon]);
  const [soil, retrySoil] = useLoad((s) => soilAt(lat, lon, s), [lat, lon]);
  const [inatPlaces, retryPlaces] = useLoad((s) => placesAt(lat, lon, s), [lat, lon]);
  const [tab, setTab] = useState<"recorded" | "picks">("recorded");
  const [showFilters, setShowFilters] = useState(false);
  const saved = useSaved();
  const toast = useToast();

  const z = zone.state === "done" ? zone.value : null;
  const pl = place.state === "done" ? place.value : null;
  const sr = soil.state === "done" ? soil.value : null;
  const region = pl?.stateCode ? STATE_REGIONS[pl.stateCode] : undefined;
  // The dominant component with lab data (urban land and water have none).
  const topSoil = sr?.components.find((c) => c.ph != null || c.texture != null);
  const county: InatPlace | undefined = inatPlaces.state === "done" ? inatPlaces.value[0] : undefined;

  useEffect(() => {
    onContext({ lat, lon, place: pl, zone: z, soil: sr, region, inatPlaceId: county?.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, pl, z, sr, county?.id]);

  const [species, retrySpecies] = useLoad<{ total: number; results: SpeciesCount[]; note?: string }>(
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
        return { total: kept.length, results: kept, note: `Lifespan, from Kew's checklist, checked for the ${res.results.length} most recorded species.` };
      } catch (e) {
        return { ...res, note: `${e instanceof Error ? e.message : "Lifespan data unavailable."} Showing all lifespans.` };
      }
    },
    [county?.id, JSON.stringify(filters)],
  );

  const picks = useMemo(
    () => picksForSpot({ zone: z?.number, ph: topSoil?.ph ?? null, region, filters }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [z?.number, topSoil?.ph, region?.join(), JSON.stringify(filters)],
  );

  const title = pl ? pl.name : place.state === "loading" ? "Finding this place" : "Dropped pin";
  const coords = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  const key = placeKey(lat, lon);
  const isSaved = saved.has(key);
  const url = location.href;
  const n = species.state === "done" ? species.value.total : null;
  const loadingLead = zone.state === "loading" || soil.state === "loading";

  return (
    <article className="page" aria-label={title}>
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="sub">{pl?.detail || coords}</p>
        </div>
        <IconButton icon={X} label="Close place" onClick={onClose} />
      </header>

      {loadingLead ? <Skeleton lines={2} /> : (
        <p className="lead">
          {z ? <>Zone <strong>{z.label}</strong></> : "Outside the mapped zones"}
          {topSoil ? <> with <strong>{phLabel(topSoil.ph ?? 7)}</strong> {(topSoil.texture ?? topSoil.name).toLowerCase()}</> : sr === null && soil.state === "done" ? ", with no surveyed soil" : ""}.
          {n != null && county ? <> <strong>{n.toLocaleString()}</strong> {filters.nativeOnly ? "native " : ""}species are recorded in {county.name}.</> : null}
        </p>
      )}

      <div className="actions">
        <Button icon={isSaved ? BookmarkCheck : Bookmark} className={isSaved ? "is-on" : ""} aria-pressed={isSaved}
          onClick={(e) => {
            const now = saved.toggle({ kind: "place", key, name: title, detail: pl?.detail, lat, lon, zone: z?.label, at: Date.now() });
            if (now) bloom(e.currentTarget);
            toast(now ? "Saved" : "Removed from saved");
          }}>{isSaved ? "Saved" : "Save"}</Button>
        <Button icon={Share2} onClick={() => share(url, title, toast)}>Share</Button>
        <Button icon={Palette} onClick={onDesignHere}>Design here</Button>
        <Button icon={Copy} onClick={() => navigator.clipboard.writeText(coords).then(() => toast("Coordinates copied"), () => toast("Couldn't copy"))}>Copy</Button>
      </div>

      {zone.state === "loading" || soil.state === "loading" ? <Skeleton tiles={4} lines={0} /> : (
        <div className="tiles">
          <Tile i={0} label="Zone" icon={Snowflake} swatch={z?.color} value={z?.label ?? "None"}
            note={z ? `${z.minF} to ${z.maxF} °F (${fToC(z.minF)} to ${fToC(z.maxF)} °C) winter low` : "Outside the mapped area"} />
          <Tile i={1} label="Last frost" icon={CalendarDays} value={z ? FROST_DATES[z.number][0] : "Unknown"}
            note={z ? `First fall frost about ${FROST_DATES[z.number][1]}` : undefined} />
          <Tile i={2} label="Soil pH" icon={FlaskConical} value={topSoil?.ph ?? "None"} tone={topSoil?.ph != null ? phTone(topSoil.ph) : undefined}
            note={topSoil?.ph != null ? `${phLabel(topSoil.ph)}; most garden plants like 6 to 7.3` : soil.state === "error" ? "Soil service unavailable" : "No lab data here"} />
          <Tile i={3} label="Texture" icon={Mountain} value={<span className="cap">{topSoil?.texture ?? topSoil?.name ?? "None"}</span>}
            note={topSoil?.drainage ? <span className="cap">{topSoil.drainage}</span> : undefined} />
        </div>
      )}
      {soil.state === "error" && <ErrorRow message="Couldn't reach the soil survey." onRetry={retrySoil} />}

      <div className="tabs-row">
        <Options label="Plant lists" value={tab} onChange={setTab} options={[
          { key: "recorded", label: "Recorded here", icon: Flower2 },
          { key: "picks", label: "Garden picks", icon: Sprout },
        ]} />
        <Button icon={SlidersHorizontal} aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
          {activeFilterCount(filters) ? `Filters, ${activeFilterCount(filters)}` : "Filters"}
        </Button>
      </div>
      {showFilters && <FilterPanel filters={filters} setFilters={setFilters} compact />}

      {tab === "recorded" && (
        <section aria-label="Plants recorded here">
          {inatPlaces.state === "error" && <ErrorRow message="Couldn't reach iNaturalist." onRetry={retryPlaces} />}
          {species.state === "loading" && <Skeleton lines={5} />}
          {species.state === "error" && <ErrorRow message="Couldn't load the plant records." onRetry={retrySpecies} />}
          {species.state === "done" && (
            <>
              <p className="small muted">
                {describeFilters(filters)}{filters.nativeOnly ? ", native here" : ""}; research-grade iNaturalist records, most recorded first.
                {species.value.note ? ` ${species.value.note}` : ""}
              </p>
              <ul className="rows">
                {species.value.results.map((r, i) => (
                  <Row key={r.taxon.id} i={i} onClick={() => onOpenTaxon(r.taxon)}
                    glyph={r.taxon.photo ? <img src={r.taxon.photo} alt="" loading="lazy" /> : <Flower2 {...ICON} />}
                    title={<span className="cap">{r.taxon.commonName ?? r.taxon.name}</span>}
                    meta={<i>{r.taxon.name}</i>}
                    figure={<>{r.count.toLocaleString()}<span className="unit">records</span></>} />
                ))}
              </ul>
              {!species.value.results.length && <div className="empty"><strong>No species match here</strong><p>Clear a filter or choose another month.</p></div>}
            </>
          )}
        </section>
      )}
      {tab === "picks" && (
        <section aria-label="Garden picks">
          <p className="small muted">
            Library plants hardy in {z ? `zone ${z.label}` : "this zone"}{topSoil?.ph != null ? ` that take pH ${topSoil.ph}` : ""}
            {region ? `; natives of the ${region.map((r) => REGION_NAMES[r]).join(" and ")} first.` : "."}
          </p>
          <ul className="rows">
            {picks.map((p, i) => {
              const native = region ? p.native.some((r) => region.includes(r)) : false;
              return (
                <Row key={p.id} i={i} onClick={() => onOpenPlant(p)} glyph={<Swatches colors={p.colors.slice(0, 2)} size={13} />}
                  title={p.common} meta={`${GROWTH_FORM_LABEL[growthForm(p)]}, zones ${p.zones[0]} to ${p.zones[1]}, ${monthRange(p.months)}`}
                  figure={native ? <span className="t-good">Native</span> : null} />
              );
            })}
          </ul>
          {!picks.length && <div className="empty"><strong>No library plants match</strong><p>Turn off native only, or clear a filter.</p></div>}
        </section>
      )}

      {sr && (
        <Figure title={`Soil profile, ${sr.mapUnit}`} name="soil-profile"
          table={[["Soil", "Share %", "pH", "Organic matter %", "Sand/silt/clay %", "Drainage", "Hydrologic group"],
            ...sr.components.filter((c) => c.percent > 0).map((c) => [c.name, c.percent, c.ph ?? "", c.organicMatter ?? "", c.sand != null ? `${c.sand}/${c.silt}/${c.clay}` : "", c.drainage ?? "", c.hydrologicGroup ?? ""])]}>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Soil</th><th>Share</th><th>pH</th><th>OM</th><th>Sand/silt/clay</th><th>Drainage</th></tr></thead>
              <tbody>
                {sr.components.filter((c) => c.percent > 0).map((c, i) => (
                  <tr key={i}>
                    <td>{c.name}{c.order ? <span className="muted small"> {c.order}</span> : null}</td>
                    <td>{c.percent}%</td>
                    <td>{c.ph ?? "None"}</td>
                    <td>{c.organicMatter ?? "None"}</td>
                    <td>{c.sand != null ? `${c.sand}/${c.silt}/${c.clay}` : "None"}</td>
                    <td>{c.drainage ?? "None"}{c.hydrologicGroup ? `, group ${c.hydrologicGroup}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="figure-note">Surface horizon from USDA-NRCS SSURGO. Hydrologic group A drains fastest, D slowest. Test before you amend.</p>
        </Figure>
      )}
    </article>
  );
}
