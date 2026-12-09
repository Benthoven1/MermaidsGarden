// A library plant: does it suit this place, then how to grow it.
import { Bookmark, BookmarkCheck, ChevronLeft, Droplets, FlaskConical, Leaf, Ruler, Shovel, Snowflake, Sun, TriangleAlert, Palette, Share2, Sprout, CalendarDays } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Plant, Region } from "../data/plants";
import { REGION_NAMES, GROWTH_FORM_LABEL, LIFESPAN_LABEL, growthForm, lifespan } from "../data/plants";
import { careGuide } from "../lib/care";
import { monthRange } from "../lib/design";
import { contrastText } from "../lib/color";
import { useSaved } from "../lib/saved";
import ZoneBar from "./ZoneBar";
import { bloom, Button, IconButton, Tile, useToast, share, ICON } from "../ui/kit";

const CARE_ICON: Record<string, LucideIcon> = {
  Light: Sun, Water: Droplets, Soil: FlaskConical, Planting: Shovel, Winter: Snowflake, "Gardener's tip": Sprout,
};

interface Props {
  plant: Plant;
  zone?: number | null;
  region?: Region[];
  onDesign: () => void;
  onBack: () => void;
}

export default function PlantDetail({ plant: p, zone, region, onDesign, onBack }: Props) {
  const saved = useSaved();
  const toast = useToast();
  const native = region ? p.native.some((r) => region.includes(r)) : null;
  const fits = zone == null ? null : zone >= p.zones[0] && zone <= p.zones[1];
  const key = `plant:${p.id}`;
  const isSaved = saved.has(key);
  return (
    <article className="page" aria-label={p.common}>
      <header className="page-head">
        <IconButton icon={ChevronLeft} label="Back" onClick={onBack} />
        <div>
          <h1>{p.common}</h1>
          <p className="sci">{p.scientific}</p>
        </div>
      </header>

      <div className="colors" aria-label="Flower and foliage colours">
        {p.colors.map((c) => <span key={c.hex + c.name} style={{ background: c.hex, color: contrastText(c.hex) }}>{c.name}</span>)}
      </div>

      <div className="states">
        {fits === true && <span className="state t-good">Hardy in zone {zone}</span>}
        {fits === false && <span className="state t-bad">Not hardy in zone {zone}</span>}
        {native === true && <span className="state t-good">Native to the {region!.map((r) => REGION_NAMES[r]).join(" and ")}</span>}
        {native === false && p.native.length > 0 && <span className="state">Native elsewhere in the US</span>}
        {p.invasive && <span className="state t-bad">Invasive risk</span>}
      </div>

      <div className="actions">
        <Button primary icon={Palette} onClick={onDesign}>Design with it</Button>
        <Button icon={isSaved ? BookmarkCheck : Bookmark} className={isSaved ? "is-on" : ""} aria-pressed={isSaved}
          onClick={(e) => {
            const now = saved.toggle({ kind: "plant", key, id: p.id, name: p.common, scientific: p.scientific, color: p.colors[0]?.hex, at: Date.now() });
            if (now) bloom(e.currentTarget);
            toast(now ? "Saved" : "Removed from saved");
          }}>{isSaved ? "Saved" : "Save"}</Button>
        <Button icon={Share2} onClick={() => share(location.href, p.common, toast)}>Share</Button>
      </div>

      {p.invasive && <div className="note t-bad"><TriangleAlert {...ICON} aria-hidden /><p>{p.invasive}</p></div>}

      <div className="tiles">
        <Tile i={0} label="Size" icon={Ruler} value={`${p.height[0]} to ${p.height[1]}`} unit="ft tall" note={`${p.spread[0]} to ${p.spread[1]} ft wide`} />
        <Tile i={1} label="In bloom" icon={CalendarDays} value={<span className="cap">{monthRange(p.months)}</span>} note={`${GROWTH_FORM_LABEL[growthForm(p)]}, ${LIFESPAN_LABEL[lifespan(p)].toLowerCase()}`} />
        <Tile i={2} label="Light and water" icon={Sun} value={<span className="cap">{p.sun.join(" or ")}</span>} note={`${p.water[0].toUpperCase()}${p.water.slice(1)} water`} />
        <Tile i={3} label="Soil pH" icon={FlaskConical} value={`${p.ph[0]} to ${p.ph[1]}`} note={p.soils.join(", ")} />
      </div>

      <h3>Hardiness</h3>
      <ZoneBar min={p.zones[0]} max={p.zones[1]} here={zone} />
      {p.wildlife.length > 0 && <p className="small muted">Supports {p.wildlife.join(", ").toLowerCase()}.</p>}

      <h3>Care</h3>
      <div className="care">
        {careGuide(p, zone ?? undefined).map((s, i) => {
          const Icon = CARE_ICON[s.title] ?? Leaf;
          return (
            <div key={s.title} className="care-row" style={{ "--i": i } as React.CSSProperties}>
              <Icon {...ICON} aria-hidden />
              <div><h4>{s.title}</h4><p>{s.text}</p></div>
            </div>
          );
        })}
      </div>
      <p className="small muted">Ranges are typical garden values; local conditions vary.</p>
    </article>
  );
}
