import { type Plant, type Region, growthForm, GROWTH_FORM_LABEL, lifespan, LIFESPAN_LABEL } from "../data/plants";
import { monthRange } from "../lib/design";

export function Swatches({ colors, size = 14 }: { colors: { hex: string; name: string }[]; size?: number }) {
  return (
    <span className="swatches">
      {colors.map((c) => (
        <span key={c.hex + c.name} className="swatch" title={c.name} style={{ background: c.hex, width: size, height: size }} />
      ))}
    </span>
  );
}

export function PlantCard({ plant: p, region, onClick }: { plant: Plant; region?: Region[]; onClick: () => void }) {
  const native = region ? p.native.some((r) => region.includes(r)) : p.native.length > 0;
  return (
    <button className="plant-card" onClick={onClick}>
      <span className="plant-dot" style={{ background: p.colors[0].hex }} aria-hidden />
      <span className="plant-main">
        <span className="plant-name">{p.common} {native && <span className="tag native">Native</span>}{p.invasive && <span className="tag warn">Invasive risk</span>}</span>
        <span className="plant-sci">{p.scientific}</span>
        <span className="plant-meta">
          {GROWTH_FORM_LABEL[growthForm(p)]} · {LIFESPAN_LABEL[lifespan(p)]} · zones {p.zones[0]}–{p.zones[1]} · {p.height[0]}–{p.height[1]} ft · {monthRange(p.months)}
        </span>
      </span>
      <Swatches colors={p.colors} />
    </button>
  );
}
