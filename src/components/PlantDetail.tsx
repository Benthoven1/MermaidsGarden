import type { Plant, Region } from "../data/plants";
import { REGION_NAMES } from "../data/plants";
import { careGuide, plantFacts } from "../lib/care";
import ZoneBar from "./ZoneBar";
import { Swatches } from "./PlantCard";

interface Props {
  plant: Plant;
  zone?: number | null;
  region?: Region[];
  onDesign: () => void;
  onBack: () => void;
}

export default function PlantDetail({ plant: p, zone, region, onDesign, onBack }: Props) {
  const native = region && p.native.some((r) => region.includes(r));
  const fits = zone == null ? null : zone >= p.zones[0] && zone <= p.zones[1];
  return (
    <div className="sheet-content">
      <div className="sheet-head">
        <button className="icon-btn" onClick={onBack} aria-label="Back">←</button>
        <div className="grow">
          <h2>{p.common}</h2>
          <p className="sci">{p.scientific}</p>
        </div>
      </div>
      <div className="hero-colors">
        {p.colors.map((c) => (
          <div key={c.hex} className="hero-swatch" style={{ background: c.hex }}>
            <span>{c.name}</span>
          </div>
        ))}
      </div>
      <div className="badges">
        {native && <span className="tag native">Native to the {region!.map((r) => REGION_NAMES[r]).join(" / ")}</span>}
        {fits === true && <span className="tag ok">Hardy in your zone ({zone})</span>}
        {fits === false && <span className="tag warn">Not hardy in zone {zone}</span>}
        {p.wildlife.map((w) => <span key={w} className="tag">{w}</span>)}
      </div>
      {p.invasive && <div className="callout warn">⚠ {p.invasive}</div>}
      <ZoneBar min={p.zones[0]} max={p.zones[1]} here={zone} />
      <dl className="facts">
        {plantFacts(p).map((f) => (
          <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>
        ))}
        <div><dt>Sun</dt><dd>{p.sun.join(", ")}</dd></div>
        <div><dt>Water</dt><dd>{p.water}</dd></div>
        <div><dt>Soil pH</dt><dd>{p.ph[0]}–{p.ph[1]}</dd></div>
      </dl>
      <button className="primary wide" onClick={onDesign}>🎨 Design a garden with {p.common}</button>
      <h3>Care guide</h3>
      <div className="care">
        {careGuide(p, zone ?? undefined).map((s) => (
          <div key={s.title} className="care-row">
            <h4>{s.title}</h4>
            <p>{s.text}</p>
          </div>
        ))}
      </div>
      <p className="muted small">Colors: <Swatches colors={p.colors} /> Ranges are typical garden values; local conditions vary.</p>
    </div>
  );
}
