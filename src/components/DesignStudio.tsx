// The studio. One anchor colour (from a plant, a photo or the wheel) and everything else answers it:
// the wheel shows the harmony and the partner plants, the readings say how the colour behaves in a garden,
// the palette proportions it 60, 30, 10, and the border plan, bloom calendar and planting table show the bed.
// Hover a plant anywhere and it lights everywhere (connection); turn the light to dusk to see what carries.
import { useMemo, useState } from "react";
import { CalendarDays, Leaf, Moon, Palette, Search, Sun, SunDim, Thermometer, X, Contrast, Sparkles } from "lucide-react";
import { PLANT_BY_ID, type Plant } from "../data/plants";
import { analyze, contrastText, hexToRgb, hueDistance, SCHEMES, type ColorInfo, type SchemeKey } from "../lib/color";
import { bedPlan, bestScheme, companions, designTips, monthRange, LAYER_INFO, type DesignSubject, type DesignContext, type BedPlan as Plan, type Layer } from "../lib/design";
import { searchLibrary } from "../lib/library";
import type { Design } from "../lib/url";
import type { SpotContext } from "./PlaceSheet";
import ColorWheel, { OFFSETS } from "./ColorWheel";
import { Figure } from "../ui/Figure";
import { IconButton, Options, Row, Swatches, Tile, ICON } from "../ui/kit";

interface Props {
  subject: DesignSubject | null;
  design: Design | null;
  onDesign: (d: Design) => void;
  spot: SpotContext | null;
  onOpenPlant: (p: Plant) => void;
}

const STARTERS = ["echinacea-purpurea", "lavandula-angustifolia", "hydrangea-macrophylla", "asclepias-tuberosa", "salvia-nemorosa", "cercis-canadensis"];
const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const LEAF = "#4f7a3a"; // data-color: a typical mid-green leaf, the ground every flower is seen against
const DEFAULT_HEX = "#b5508f"; // data-color: the wheel's resting colour before anything is chosen

function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** Scotopic weighting: at dusk the eye loses reds first and keeps blue-greens and pale colours. */
function duskLight(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return (0.05 * r + 0.55 * g + 0.4 * b) / 255;
}

const schemeName = (k: SchemeKey) => SCHEMES.find((s) => s.key === k)!.name;

export default function DesignStudio({ subject, design, onDesign, spot, onOpenPlant }: Props) {
  const [q, setQ] = useState("");
  const [useSpot, setUseSpot] = useState(true);
  const [nativeOnly, setNativeOnly] = useState(false);
  const [scheme, setScheme] = useState<SchemeKey | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [light, setLight] = useState<"noon" | "dusk">("noon");

  const ctx: DesignContext = useMemo(() => ({
    zone: useSpot ? spot?.zone?.number : undefined,
    region: useSpot ? spot?.region : undefined,
    soilPh: useSpot ? spot?.soil?.components[0]?.ph ?? undefined : undefined,
    nativeOnly: nativeOnly && useSpot && !!spot?.region,
  }), [useSpot, spot, nativeOnly]);

  const info: ColorInfo = analyze(subject?.colors[0]?.hex ?? DEFAULT_HEX);
  const autoScheme = useMemo(() => (subject ? bestScheme(subject, ctx) : "complementary"), [subject, ctx]);
  const active = scheme ?? autoScheme;
  const results = useMemo(() => (subject ? companions(subject, ctx, active, 8) : []), [subject, ctx, active]);
  const plan = useMemo(() => (subject ? bedPlan(subject, ctx, active) : null), [subject, ctx, active]);

  const pickPlant = (p: Plant) => {
    setScheme(null);
    setQ("");
    onDesign({ plant: p.id });
  };
  const pickHex = (hex: string) => {
    setScheme(null);
    if (design?.plant) onDesign({ plant: design.plant, hex });
    else onDesign({ hex, name: design?.name ?? "Your colour", scientific: design?.scientific, form: design?.form });
  };

  const matches = q.trim() ? searchLibrary(q).slice(0, 6) : [];
  const library = design?.plant ? PLANT_BY_ID.get(design.plant) : undefined;
  const customOnPlant = library && design?.hex && !library.colors.some((c) => c.hex.toLowerCase() === design.hex!.toLowerCase());

  // Readings.
  const chromatic = info.kind === "chromatic";
  const value = info.hsl.l > 0.63 ? "Tint" : info.hsl.l < 0.41 ? "Shade" : "Pure hue";
  const leafContrast = contrast(info.hex, LEAF);
  const leafHue = chromatic ? hueDistance(info.ryb, 180) : 0;
  const pops = info.kind === "white" || leafContrast >= 2.2 || leafHue >= 100;
  const months = plan ? new Set(plan.items.flatMap((i) => i.months)) : new Set<number>();
  const harmony = results.length ? Math.round((results.slice(0, 4).reduce((a, r) => a + r.colorFit, 0) / Math.min(4, results.length)) * 100) : null;
  // Carries at dusk: bright to rod vision (blue-green weighted), or pale enough to catch the last light.
  const duskKeep = plan ? plan.items.filter((i) => duskLight(i.color) > 0.5 || analyze(i.color).hsl.l > 0.78).map((i) => i.name) : [];

  // The palette, 60 / 30 / 10: the anchor dominates, two partners support, one accent.
  const palette = [
    { name: subject?.name ?? "Your colour", hex: info.hex, share: 60 },
    ...results.slice(0, 2).map((r) => ({ name: r.plant.common, hex: r.partnerColor.hex, share: 15 })),
    ...(results[2] ? [{ name: results[2].plant.common, hex: results[2].partnerColor.hex, share: 10 }] : []),
  ];

  return (
    <article className="page studio" aria-label="Design">
      <header className="page-head">
        <div>
          <h1>{subject ? subject.name : "Design"}</h1>
          {subject?.scientific ? <p className="sci">{subject.scientific}</p> : <p className="sub">{subject ? `${info.family}, ${value.toLowerCase()}` : "Colour, partners and a border plan"}</p>}
        </div>
      </header>

      <label className="field studio-search">
        <Search {...ICON} aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={subject ? "Design around another plant" : "Design around a plant"} aria-label="Design around a plant" />
        {q && <IconButton icon={X} label="Clear" onClick={() => setQ("")} />}
      </label>
      {matches.length > 0 && (
        <ul className="rows">
          {matches.map((p, i) => <Row key={p.id} i={i} onClick={() => pickPlant(p)} glyph={<Swatches colors={p.colors.slice(0, 2)} size={13} />} title={p.common} meta={<i>{p.scientific}</i>} />)}
        </ul>
      )}

      {library && library.colors.length > 1 && (
        <div className="options options-s anchor-colors" role="radiogroup" aria-label="Colour to design around">
          {library.colors.map((c, i) => {
            const on = c.hex.toLowerCase() === info.hex.toLowerCase();
            return (
              <button key={c.hex + c.name} role="radio" aria-checked={on} className={`option ${on ? "is-on" : ""}`} style={{ "--i": i } as React.CSSProperties}
                onClick={() => pickHex(c.hex)}>
                <span className="swatch" style={{ background: c.hex }} /> <span className="cap">{c.name}</span>
              </button>
            );
          })}
        </div>
      )}
      {customOnPlant && <p className="small muted">Designing around a custom {info.family}. <button className="link" onClick={() => onDesign({ plant: library!.id })}>Use its own colour</button></p>}

      <section className="studio-wheel" aria-label="Colour">
        <ColorWheel base={info} scheme={active} hot={hot} setHot={setHot}
          partners={results.map((r) => ({ id: r.plant.id, name: r.plant.common, hex: r.partnerColor.hex }))}
          onPick={pickHex} onOpenPartner={(id) => { const p = PLANT_BY_ID.get(id); if (p) onOpenPlant(p); }} />
        <div className="schemes" role="radiogroup" aria-label="Harmony">
          {SCHEMES.map((s, i) => {
            const disabled = !chromatic && s.key !== "neutral";
            return (
              <button key={s.key} role="radio" aria-checked={active === s.key} disabled={disabled}
                className={`option scheme-opt ${active === s.key ? "is-on" : ""}`} style={{ "--i": i } as React.CSSProperties}
                onClick={() => setScheme(s.key)} title={s.effect}>
                <SchemeGlyph k={s.key} />
                <span>{s.name}</span>
                {s.key === autoScheme && subject && <span className="best">best</span>}
              </button>
            );
          })}
        </div>
      </section>

      {(() => {
        const s = SCHEMES.find((x) => x.key === active)!;
        return <p className="scheme-note" key={active}><strong>{s.effect}</strong> {s.howTo}</p>;
      })()}

      {!subject && (
        <>
          <h3>Start from a plant</h3>
          <ul className="rows">
            {STARTERS.map((id, i) => {
              const p = PLANT_BY_ID.get(id)!;
              return <Row key={id} i={i} onClick={() => pickPlant(p)} glyph={<Swatches colors={p.colors.slice(0, 2)} size={13} />} title={p.common} meta={`${monthRange(p.months)}, zones ${p.zones[0]} to ${p.zones[1]}`} />;
            })}
          </ul>
        </>
      )}

      {subject && plan && (
        <>
          <div className="tiles tiles-3">
            <Tile i={0} label="Temperature" icon={Thermometer} value={chromatic ? (info.warm ? "Warm" : "Cool") : "Neutral"}
              note={chromatic ? (info.warm ? "Advances: reads from across the garden" : "Recedes: makes a small space feel bigger") : "Rests the eye between colours"} />
            <Tile i={1} label="Value" icon={SunDim} value={value}
              note={value === "Tint" ? "Glows at dusk; softens neighbours" : value === "Shade" ? "Needs a pale or silver backdrop" : "Full strength; let it lead"} />
            <Tile i={2} label="Against leaves" icon={Leaf} value={pops ? "Stands out" : "Blends in"} tone={pops ? "good" : "watch"}
              note={`${leafContrast.toFixed(1)}:1 light contrast with leaf green${pops ? "" : "; edge it with white"}`} />
            <Tile i={3} label="Harmony" icon={Sparkles} value={harmony != null ? `${harmony}%` : "None"} tone={harmony == null ? undefined : harmony >= 70 ? "good" : harmony >= 45 ? "watch" : "bad"}
              note={`${results.length} library plants fit ${schemeName(active).toLowerCase()}`} />
            <Tile i={4} label="In colour" icon={CalendarDays} value={`${months.size}`} unit="of 12 months" tone={months.size >= 6 ? "good" : months.size >= 3 ? "watch" : "bad"}
              note={plan.bloomGaps.length ? `No colour in ${plan.bloomGaps.join(" or ")}` : "Spring, summer and fall covered"} />
            <Tile i={5} label="At dusk" icon={Moon} value={`${duskKeep.length}`} unit={`of ${plan.items.length} carry`}
              note={duskKeep.length ? duskKeep.slice(0, 2).join(", ") : "Add white or pale yellow"} />
          </div>

          <div className="studio-context">
            <label className="switch">
              <span>{spot?.zone ? `Fit to ${spot.place?.name ?? "the dropped pin"}, zone ${spot.zone.label}${ctx.soilPh ? `, pH ${ctx.soilPh}` : ""}` : "Drop a pin on the map to fit to its zone and soil"}</span>
              <input type="checkbox" checked={useSpot && !!spot?.zone} disabled={!spot?.zone} onChange={(e) => setUseSpot(e.target.checked)} />
            </label>
            {spot?.region && useSpot && (
              <label className="switch">
                <span>Regional natives only</span>
                <input type="checkbox" checked={nativeOnly} onChange={(e) => setNativeOnly(e.target.checked)} />
              </label>
            )}
          </div>

          <div className="studio-light">
            <h3>Palette and border</h3>
            <Options size="s" label="Light" value={light} onChange={setLight} options={[{ key: "noon", label: "Noon", icon: Sun }, { key: "dusk", label: "Dusk", icon: Moon }]} />
          </div>
          <div className={`studio-preview ${light === "dusk" ? "is-dusk" : ""}`}>
            <Figure title="Palette, 60 30 10" name="palette" table={[["Plant", "Colour", "Share %"], ...palette.map((p) => [p.name, p.hex, p.share])]}>
              <div className="palette" role="img" aria-label={`Palette: ${palette.map((p) => `${p.name} ${p.share}%`).join(", ")}`}>
                {palette.map((p, i) => (
                  <span key={i} style={{ flexGrow: p.share, background: p.hex, color: contrastText(p.hex) }}
                    className={hot && hot !== p.name ? "is-dim" : ""} onPointerEnter={() => setHot(p.name)} onPointerLeave={() => setHot(null)}>
                    <b>{p.share}</b><span>{p.name}</span>
                  </span>
                ))}
              </div>
            </Figure>
            <Figure title="Border plan, 12 ft" name="border-plan"
              table={[["Layer", "Plant", "Role", "Plants", "Spacing in", "Colour"], ...plan.items.map((i) => [LAYER_INFO[i.layer].name, i.name, i.role, i.count, i.spacingIn, i.color])]}>
              <BedPlanView plan={plan} hot={hot} setHot={setHot} k={`${info.hex}${active}`} />
            </Figure>
            {light === "dusk" && (
              <p className="figure-note dusk-note">
                At dusk the eye loses reds and deep purples first. {duskKeep.length ? `${duskKeep.join(", ")} still read${duskKeep.length === 1 ? "s" : ""}.` : "Nothing here carries; add a white or pale yellow drift."}
              </p>
            )}
          </div>

          <Figure title="Bloom calendar" name="bloom-calendar"
            table={[["Plant", ...MONTHS.map((_, i) => String(i + 1))], ...plan.items.map((it) => [it.name, ...MONTHS.map((_, m) => (it.months.includes(m + 1) ? 1 : 0))])]}>
            <BloomCalendar plan={plan} hot={hot} setHot={setHot} />
          </Figure>

          <h3>Partners</h3>
          {!results.length && <div className="empty"><strong>No partners fit</strong><p>Try another harmony, or turn off the place fit.</p></div>}
          <ul className="rows">
            {results.map((c, i) => (
              <li key={c.plant.id} className={`row ${hot === c.plant.common ? "is-on" : ""}`} style={{ "--i": i } as React.CSSProperties}
                onPointerEnter={() => setHot(c.plant.common)} onPointerLeave={() => setHot(null)}>
                <button className="row-btn" onClick={() => onOpenPlant(c.plant)} onFocus={() => setHot(c.plant.common)} onBlur={() => setHot(null)}>
                  <span className="row-g pair" aria-hidden><span style={{ background: c.baseColor.hex }} /><span style={{ background: c.partnerColor.hex }} /></span>
                  <span className="row-t">
                    <span className="row-title">{c.plant.common}</span>
                    <span className="row-meta">{c.why}</span>
                  </span>
                  <span className="row-f">{Math.round(c.colorFit * 100)}%<span className="unit">fit</span></span>
                </button>
              </li>
            ))}
          </ul>

          <h3>Placing it</h3>
          <ul className="how">
            {designTips(subject, info).map((t, i) => <li key={t} style={{ "--i": i } as React.CSSProperties}><Palette {...ICON} aria-hidden /><span>{t}</span></li>)}
          </ul>
          <p className="small muted"><Contrast size={13} aria-hidden /> Scores combine colour harmony, matching growing conditions and overlapping bloom.</p>
        </>
      )}
    </article>
  );
}

/** A small wheel with the scheme's partner positions: the option shows what it does. */
function SchemeGlyph({ k }: { k: SchemeKey }) {
  const dot = (deg: number, r = 7) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [9 + r * Math.cos(a), 9 + r * Math.sin(a)];
  };
  const pts = k === "monochromatic" ? [[9, 2], [9, 5.5]] : k === "neutral" ? [] : OFFSETS[k].map((o) => dot(o));
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="scheme-glyph">
      <circle cx="9" cy="9" r="7" className="sg-ring" />
      {k === "neutral" ? <circle cx="9" cy="9" r="3.5" className="sg-dot" /> : <circle cx={dot(0)[0]} cy={dot(0)[1]} r="2.4" className="sg-base" />}
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" className="sg-dot" />)}
    </svg>
  );
}

function runs(months: number[]) {
  const s = [...new Set(months)].sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const m of s) {
    const last = out[out.length - 1];
    if (last && m === last[1] + 1) last[1] = m;
    else out.push([m, m]);
  }
  return out;
}

function BloomCalendar({ plan, hot, setHot }: { plan: Plan; hot: string | null; setHot: (n: string | null) => void }) {
  const now = new Date().getMonth() + 1;
  const L = 128, W = 440, cw = (W - L) / 12, rh = 24, top = 18;
  const H = top + plan.items.length * rh + 34;
  const count = MONTHS.map((_, m) => plan.items.filter((i) => i.months.includes(m + 1)).length);
  const max = Math.max(1, ...count);
  return (
    <svg className="cal" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bloom calendar for ${plan.items.length} plants`}>
      {MONTHS.map((m, i) => (
        <g key={i}>
          <line className="cal-grid" x1={L + i * cw} x2={L + i * cw} y1={top - 4} y2={H - 4} />
          <text x={L + i * cw + cw / 2} y={11} textAnchor="middle" className={i + 1 === now ? "cal-now" : ""}>{m}</text>
        </g>
      ))}
      {plan.items.map((it, r) => (
        <g key={it.name} className={`cal-row ${hot && hot !== it.name ? "is-dim" : ""}`} onPointerEnter={() => setHot(it.name)} onPointerLeave={() => setHot(null)}>
          <rect x={0} y={top + r * rh} width={W} height={rh} className="cal-hit" />
          <text x={0} y={top + r * rh + 16} className="cal-name">{it.name.length > 18 ? `${it.name.slice(0, 17)}…` : it.name}</text>
          {runs(it.months).map(([a, b]) => (
            <rect key={a} className="cal-bar" style={{ "--i": r } as React.CSSProperties} x={L + (a - 1) * cw + 2} y={top + r * rh + 5} width={(b - a + 1) * cw - 4} height={rh - 10} rx={3} fill={it.color} />
          ))}
        </g>
      ))}
      {count.map((c, i) => (
        <rect key={i} className="cal-sum" x={L + i * cw + 6} width={cw - 12} y={H - 6 - (c / max) * 20} height={(c / max) * 20 + 0.5} rx={1.5} />
      ))}
      <text x={0} y={H - 8} className="cal-name">Plants in colour</text>
    </svg>
  );
}

function BedPlanView({ plan, hot, setHot, k }: { plan: Plan; hot: string | null; setHot: (n: string | null) => void; k: string }) {
  const W = 640, H = 250;
  const rows: { layer: Layer; y: number; h: number }[] = [
    { layer: "structure", y: 18, h: 52 }, { layer: "back", y: 70, h: 56 }, { layer: "middle", y: 126, h: 58 }, { layer: "front", y: 184, h: 48 },
  ];
  const rand = (seed: number) => {
    const x = Math.sin(seed * 9301 + 49297) * 233280;
    return x - Math.floor(x);
  };
  let n = 0;
  return (
    <div className="bed">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Border plan: ${plan.items.map((i) => `${i.count} ${i.name}`).join(", ")}`} key={k}>
        <path className="bed-ground" d={`M20,${H - 10} C20,30 80,8 320,8 C560,8 620,30 620,${H - 10} Z`} />
        {rows.map(({ layer, y, h }) => {
          const items = plan.items.filter((i) => i.layer === layer);
          if (!items.length) return null;
          // Repeat each drift so the border reads as a rhythm: A B A B.
          const slots = Math.max(items.length * 2, layer === "structure" ? 2 : 4);
          return Array.from({ length: slots }, (_, s) => {
            const it = items[s % items.length];
            const inset = layer === "front" ? 60 : layer === "structure" ? 120 : 40;
            const cx = inset + ((W - inset * 2) / slots) * (s + 0.5);
            const count = Math.min(it.count, layer === "structure" ? 1 : 5);
            const r = layer === "structure" ? 24 : Math.max(8, Math.min(16, it.spacingIn / 2.5));
            return (
              <g key={`${layer}${s}`} className={`bed-drift ${hot && hot !== it.name ? "is-dim" : ""} ${hot === it.name ? "is-hot" : ""}`}
                onPointerEnter={() => setHot(it.name)} onPointerLeave={() => setHot(null)}>
                {Array.from({ length: count }, (_, j) => (
                  <circle key={j} style={{ "--i": n++ } as React.CSSProperties}
                    cx={cx + (rand(s * 31 + j) - 0.5) * (W / slots) * 0.55} cy={y + h / 2 + (rand(s * 17 + j * 7) - 0.5) * h * 0.45}
                    r={r} fill={it.color} className={it.isSubject ? "bed-plant bed-subject" : "bed-plant"}>
                    <title>{it.name}</title>
                  </circle>
                ))}
              </g>
            );
          });
        })}
        <text x={W - 26} y={H - 16} textAnchor="end" className="bed-label">Front, path side</text>
        <text x={26} y={22} className="bed-label">Back</text>
      </svg>
    </div>
  );
}
