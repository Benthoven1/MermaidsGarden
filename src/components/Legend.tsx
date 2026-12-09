// The legend reads the view. It does more than explain the colours: it follows the map (secondary action)
// and says something new at each zoom.
// Zones: which zones this view spans (the rest of the ramp dims), then, closer in, the zone under the
//   centre, its frost dates and how many library plants are hardy there.
// Soil: the modelled layer's scale, then, at street level, the measured soil under the centre.
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Lens, SoilLayer } from "./MapView";
import { SOIL_LAYERS, soilLegendUrl } from "./MapView";
import { ALL_ZONES, FROST_DATES, fToC, zoneAt, zonesIn, type Zone } from "../lib/hardiness";
import { soilAt, phLabel } from "../lib/soil";
import { PLANTS } from "../data/plants";

export interface MapViewState {
  north: number;
  south: number;
  east: number;
  west: number;
  zoom: number;
  lat: number;
  lon: number;
}

interface Props {
  lens: Lens;
  soilLayer: SoilLayer;
  view: MapViewState | null;
  onPin: (lat: number, lon: number) => void;
}

type Reading =
  | { lens: "hardiness"; inView: Set<number>; here: Zone | null; span: [Zone, Zone] | null }
  | { lens: "soil"; measured: { name: string; ph: number | null; texture: string | null; drainage: string | null } | null | "none" };

export default function Legend(p: Props) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null);
  const v = p.view;
  const key = v ? [v.north, v.south, v.east, v.west].map((x) => x.toFixed(3)).join() + v.zoom : "";

  useEffect(() => {
    setReading((r) => (r && r.lens === p.lens ? r : null));
    if (!v || p.lens === "none") return;
    const ac = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        if (p.lens === "hardiness") {
          const [counts, here] = await Promise.all([zonesIn(v), zoneAt(v.lat, v.lon)]);
          const idx = [...counts.keys()].sort((a, b) => a - b);
          if (ac.signal.aborted) return;
          setReading({
            lens: "hardiness", inView: new Set(idx), here,
            span: idx.length ? [ALL_ZONES[idx[0] - 1], ALL_ZONES[idx[idx.length - 1] - 1]] : null,
          });
        } else if (p.lens === "soil") {
          if (v.zoom < 12) return setReading({ lens: "soil", measured: null });
          const r = await soilAt(v.lat, v.lon, ac.signal);
          const c = r?.components.find((x) => x.ph != null || x.texture != null);
          setReading({ lens: "soil", measured: c ? { name: c.name, ph: c.ph, texture: c.texture, drainage: c.drainage } : "none" });
        }
      } catch {
        /* a reading is a bonus; the layer and legend still stand without it */
      }
    }, p.lens === "hardiness" ? 120 : 650);
    return () => {
      ac.abort();
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.lens, p.soilLayer, key]);

  if (p.lens === "none") return null;
  const zoom = v?.zoom ?? 4;
  let head: string;
  let body: React.ReactNode;

  if (p.lens === "hardiness") {
    const r = reading?.lens === "hardiness" ? reading : null;
    const here = r?.here;
    head = !r?.span ? "Hardiness zones"
      : r.span[0].label === r.span[1].label ? `Zone ${r.span[0].label} across this view`
      : zoom >= 7 && here ? `Zone ${here.label} at the centre, ${r.span[0].label} to ${r.span[1].label} in view`
      : `This view spans zones ${r.span[0].label} to ${r.span[1].label}`;
    const hardy = here ? PLANTS.filter((pl) => here.number >= pl.zones[0] && here.number <= pl.zones[1]).length : 0;
    body = (
      <>
        <div className="legend-ramp" role="img" aria-label="Zone colours from 1a, coldest, to 13b, warmest; zones in view are bright">
          {ALL_ZONES.map((z) => (
            <span key={z.index} style={{ background: z.color }}
              className={`${r && !r.inView.has(z.index) ? "is-out" : ""} ${here?.index === z.index ? "is-here" : ""}`}
              title={`Zone ${z.label}: ${z.minF} to ${z.maxF} °F (${fToC(z.minF)} to ${fToC(z.maxF)} °C)`}>
              {z.label.endsWith("a") ? z.number : ""}
            </span>
          ))}
        </div>
        <div className="legend-ends"><span>−60 °F, coldest</span><span>+70 °F</span></div>
        {here && zoom >= 7 && (
          <div className="legend-reading">
            <span><strong>{here.minF} to {here.maxF} °F</strong> winter low. Last frost about {FROST_DATES[here.number][0]}, first about {FROST_DATES[here.number][1]}.</span>
            <span>{hardy} of {PLANTS.length} library plants are hardy here.</span>
            <button className="link" onClick={() => p.onPin(v!.lat, v!.lon)}>Open the centre spot</button>
          </div>
        )}
        <div className="legend-note">2023 PRISM and Oregon State data. Not the official USDA Plant Hardiness Zone Map.</div>
      </>
    );
  } else {
    const info = SOIL_LAYERS[p.soilLayer];
    const url = soilLegendUrl(p.soilLayer);
    const r = reading?.lens === "soil" ? reading : null;
    const m = r?.measured;
    head = m && m !== "none" ? `Measured here: ${m.texture ?? m.name}${m.ph != null ? `, pH ${m.ph}` : ""}` : `${info.label}${info.unit ? `, ${info.unit}` : ""}`;
    body = (
      <>
        {url ? <img src={url} alt={`${info.label} legend`} /> : <div className="legend-note">USDA soil survey map units.</div>}
        {zoom < 12 && <div className="legend-reading"><span>Modelled on a 250 m grid. Zoom in to street level to read the measured soil under the centre.</span></div>}
        {zoom >= 12 && m && m !== "none" && (
          <div className="legend-reading">
            <span><strong>{m.name}</strong>{m.texture ? `, ${m.texture.toLowerCase()}` : ""}{m.ph != null ? `, pH ${m.ph} (${phLabel(m.ph).toLowerCase()})` : ""}{m.drainage ? `, ${m.drainage.toLowerCase()}` : ""}.</span>
            {zoom >= 13 && info.wms && <span>Outlines are the soil survey's map units.</span>}
            <button className="link" onClick={() => p.onPin(v!.lat, v!.lon)}>Open the centre spot</button>
          </div>
        )}
        {zoom >= 12 && m === "none" && <div className="legend-reading"><span>No measured soil under the centre (water, urban fill or unmapped).</span></div>}
        <div className="legend-note">{p.soilLayer === "survey" ? "USDA-NRCS SSURGO" : "ISRIC SoilGrids 250 m, modelled; survey outlines from USDA-NRCS SSURGO"}.</div>
      </>
    );
  }

  return (
    <section className={`legend surface ${open ? "is-open" : ""}`} aria-label="Legend">
      <button className="legend-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span aria-live="polite">{head}</span>
        <ChevronDown size={16} strokeWidth={1.75} aria-hidden />
      </button>
      <div className="legend-body">{body}</div>
    </section>
  );
}
