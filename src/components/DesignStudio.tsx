import { useMemo, useState } from "react";
import { PLANTS, PLANT_BY_ID, type Plant } from "../data/plants";
import {
  analyze, SCHEMES, schemeSwatches, rybHueToRgb, hslToHex, contrastText, type ColorInfo, type SchemeKey,
} from "../lib/color";
import {
  bedPlan, bestScheme, companions, designTips, monthRange, LAYER_INFO, type DesignSubject, type DesignContext,
  type BedPlan as Plan, type Layer,
} from "../lib/design";
import { searchLibrary } from "../lib/library";
import type { SpotContext } from "./PlaceSheet";
import { Swatches } from "./PlantCard";

interface Props {
  subject: DesignSubject | null;
  setSubject: (s: DesignSubject) => void;
  spot: SpotContext | null;
  onOpenPlant: (p: Plant) => void;
}

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

export default function DesignStudio({ subject, setSubject, spot, onOpenPlant }: Props) {
  const [q, setQ] = useState("");
  const [useSpot, setUseSpot] = useState(true);
  const [nativeOnly, setNativeOnly] = useState(false);
  const [colorIdx, setColorIdx] = useState(0);
  const ctx: DesignContext = useMemo(() => ({
    zone: useSpot ? spot?.zone?.number : undefined,
    region: useSpot ? spot?.region : undefined,
    soilPh: useSpot ? spot?.soil?.components[0]?.ph ?? undefined : undefined,
    nativeOnly: nativeOnly && useSpot && !!spot?.region,
  }), [useSpot, spot, nativeOnly]);

  // Design around the chosen color of the subject.
  const focus: DesignSubject | null = useMemo(() => {
    if (!subject) return null;
    const c = subject.colors[colorIdx] ?? subject.colors[0];
    return { ...subject, colors: [c, ...subject.colors.filter((x) => x !== c)] };
  }, [subject, colorIdx]);

  const [scheme, setScheme] = useState<SchemeKey | null>(null);
  const autoScheme = useMemo(() => (focus ? bestScheme(focus, ctx) : "complementary"), [focus, ctx]);
  const activeScheme = scheme ?? autoScheme;
  const info = focus ? analyze(focus.colors[0]?.hex ?? "#7a9a4b") : null;
  const results = useMemo(() => (focus ? companions(focus, ctx, activeScheme, 8) : []), [focus, ctx, activeScheme]);
  const plan = useMemo(() => (focus ? bedPlan(focus, ctx, activeScheme) : null), [focus, ctx, activeScheme]);

  const pick = (p: Plant) => {
    setSubject({
      name: p.common, scientific: p.scientific, plantId: p.id, colors: p.colors, months: p.months, sun: p.sun,
      water: p.water, zones: p.zones, ph: p.ph, height: p.height, spread: p.spread, woody: p.type === "shrub" || p.type === "tree",
    });
    setColorIdx(0);
    setScheme(null);
    setQ("");
  };

  const matches = searchLibrary(q);

  return (
    <div className="sheet-content design">
      <div className="sheet-head">
        <div>
          <h2>Garden design studio</h2>
          <p className="muted small">Color harmonies, companion plants and a layered bed plan built around one plant.</p>
        </div>
      </div>
      <div className="search-inline">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Choose a plant: coneflower, lavender, hydrangea…" aria-label="Search plants to design with" />
        {matches.length > 0 && (
          <ul className="dropdown">
            {matches.map((p) => (
              <li key={p.id}><button onClick={() => pick(p)}><Swatches colors={p.colors} /> {p.common} <em className="muted">{p.scientific}</em></button></li>
            ))}
          </ul>
        )}
      </div>
      {!subject && (
        <div className="starter">
          <p className="muted">Or start from one of these:</p>
          <div className="chips">
            {["echinacea-purpurea", "lavandula-angustifolia", "hydrangea-macrophylla", "asclepias-tuberosa", "salvia-nemorosa", "cercis-canadensis"].map((id) => {
              const p = PLANT_BY_ID.get(id)!;
              return <button key={id} className="chip" onClick={() => pick(p)}><Swatches colors={p.colors.slice(0, 1)} /> {p.common}</button>;
            })}
          </div>
        </div>
      )}

      {focus && info && plan && (
        <>
          <div className="subject">
            <div>
              <h3>{focus.name}</h3>
              {focus.scientific && <p className="sci">{focus.scientific}</p>}
              <p className="small muted">Zones {focus.zones[0]}–{focus.zones[1]} · {focus.height[0]}–{focus.height[1]} ft · {monthRange(focus.months)} · {focus.sun.join("/")} sun</p>
            </div>
            {subject!.colors.length > 1 && (
              <div className="color-tabs" aria-label="Color to design around">
                {subject!.colors.map((c, i) => (
                  <button key={c.hex} className={i === colorIdx ? "on" : ""} onClick={() => { setColorIdx(i); setScheme(null); }} style={{ background: c.hex, color: contrastText(c.hex) }}>{c.name}</button>
                ))}
              </div>
            )}
          </div>

          <div className="context-row">
            <label className="switch">
              <input type="checkbox" checked={useSpot} disabled={!spot?.zone} onChange={(e) => setUseSpot(e.target.checked)} />
              <span>{spot?.zone ? `Fit to ${spot.place?.name ?? "selected spot"} (zone ${spot.zone.label}${ctx.soilPh ? `, pH ${ctx.soilPh}` : ""})` : "Tap the map to fit picks to your zone and soil"}</span>
            </label>
            {spot?.region && useSpot && (
              <label className="switch">
                <input type="checkbox" checked={nativeOnly} onChange={(e) => setNativeOnly(e.target.checked)} />
                <span>Regional natives only</span>
              </label>
            )}
          </div>

          <div className="wheel-row">
            <ColorWheel info={info} scheme={activeScheme} partners={results.map((r) => r.partnerColor.hex)} />
            <div className="color-read">
              <div className="big-swatch" style={{ background: info.hex, color: contrastText(info.hex) }}>{focus.colors[0].name}</div>
              <p className="small"><strong>{info.kind === "chromatic" ? `${info.family[0].toUpperCase()}${info.family.slice(1)}` : info.family}</strong>
                {info.kind === "chromatic" ? ` · ${info.warm ? "warm" : "cool"} · ${info.hsl.l > 0.65 ? "tint (light)" : info.hsl.l < 0.35 ? "shade (dark)" : "pure hue"}` : " · neutral"}</p>
              <ul className="tips">
                {designTips(focus, info).map((t) => <li key={t}>{t}</li>)}
              </ul>
            </div>
          </div>

          <div className="scheme-tabs" role="tablist">
            {SCHEMES.map((s) => {
              const disabled = info.kind !== "chromatic" && s.key !== "neutral";
              return (
                <button key={s.key} role="tab" disabled={disabled} aria-selected={activeScheme === s.key}
                  className={activeScheme === s.key ? "on" : ""} onClick={() => setScheme(s.key)}>
                  <span className="mini-swatches">
                    <span style={{ background: info.hex }} />
                    {schemeSwatches(info, s).slice(0, 3).map((h) => <span key={h} style={{ background: h }} />)}
                  </span>
                  {s.name}{s.key === autoScheme && !scheme ? " ★" : ""}
                </button>
              );
            })}
          </div>
          {(() => {
            const s = SCHEMES.find((x) => x.key === activeScheme)!;
            return <p className="scheme-desc"><strong>{s.effect}</strong> {s.howTo}</p>;
          })()}

          <h3>Companion plants</h3>
          {!results.length && <p className="muted">No library plants fit this scheme and your growing conditions. Try another scheme or turn off the location fit.</p>}
          <div className="companions">
            {results.map((c) => (
              <button key={c.plant.id} className="companion" onClick={() => onOpenPlant(c.plant)}>
                <span className="pair">
                  <span style={{ background: c.baseColor.hex }} />
                  <span style={{ background: c.partnerColor.hex }} />
                </span>
                <span className="comp-main">
                  <span className="plant-name">{c.plant.common} <span className="score">{Math.round(c.score * 100)}</span></span>
                  <span className="small">{c.why}</span>
                  {c.fit.warnings.length > 0 && <span className="small warn-text">{c.fit.warnings.join("; ")}</span>}
                </span>
              </button>
            ))}
          </div>

          <h3>Planting plan <span className="muted small">(12 ft border, viewed from the front)</span></h3>
          <BedPlanView plan={plan} />
          <PlanTable plan={plan} />
          {plan.bloomGaps.length > 0 && <p className="small muted">No compatible plant found for {plan.bloomGaps.join(" and ")} interest; consider bulbs or evergreens.</p>}
          <h3>Bloom calendar</h3>
          <BloomCalendar plan={plan} />
          <p className="muted small">Library plants: {PLANTS.length}. Scores combine color harmony, matching growing conditions and overlapping bloom time.</p>
        </>
      )}
    </div>
  );
}

function ColorWheel({ info, scheme, partners }: { info: ColorInfo; scheme: SchemeKey; partners: string[] }) {
  const size = 200, c = size / 2, r1 = 92, r0 = 52;
  const seg = (i: number) => {
    const a0 = ((i * 30 - 15 - 90) * Math.PI) / 180, a1 = ((i * 30 + 15 - 90) * Math.PI) / 180;
    const p = (r: number, a: number) => `${c + r * Math.cos(a)},${c + r * Math.sin(a)}`;
    return `M${p(r0, a0)} L${p(r1, a0)} A${r1},${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 0 0 ${p(r0, a0)} Z`;
  };
  const pos = (ryb: number, r: number) => {
    const a = ((ryb - 90) * Math.PI) / 180;
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  };
  const sch = SCHEMES.find((s) => s.key === scheme)!;
  const targets = info.kind === "chromatic" ? (scheme === "monochromatic" ? [0] : sch.offsets) : [];
  const [bx, by] = pos(info.ryb, (r0 + r1) / 2);
  return (
    <svg className="wheel" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Artist's color wheel with the plant's color and its harmonies">
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d={seg(i)} fill={hslToHex({ h: rybHueToRgb(i * 30), s: 0.72, l: 0.52 })} opacity={0.9} />
      ))}
      {targets.map((o) => {
        const [x, y] = pos(info.ryb + o, (r0 + r1) / 2);
        return <line key={o} x1={bx} y1={by} x2={x} y2={y} stroke="#1d2a1f" strokeWidth={1.5} strokeDasharray="3 3" />;
      })}
      {targets.map((o) => {
        const [x, y] = pos(info.ryb + o, (r0 + r1) / 2);
        return <circle key={`t${o}`} cx={x} cy={y} r={7} fill="none" stroke="#1d2a1f" strokeWidth={2} />;
      })}
      {partners.map((h, i) => {
        const pi = analyze(h);
        if (pi.kind !== "chromatic") return null;
        const [x, y] = pos(pi.ryb, r0 - 12 - (i % 2) * 8);
        return <circle key={h + i} cx={x} cy={y} r={5} fill={h} stroke="#fff" strokeWidth={1.5} />;
      })}
      <circle cx={c} cy={c} r={r0 - 26} fill={scheme === "neutral" ? "#f7f5ee" : "#fff"} stroke="#d9dccf" />
      <text x={c} y={c + 4} textAnchor="middle" fontSize="11" fill="#4a5a4c">RYB wheel</text>
      {info.kind === "chromatic" && <circle cx={bx} cy={by} r={10} fill={info.hex} stroke="#fff" strokeWidth={3} />}
    </svg>
  );
}

function BedPlanView({ plan }: { plan: Plan }) {
  const W = 640, H = 250;
  const rows: { layer: Layer; y: number; h: number }[] = [
    { layer: "structure", y: 18, h: 52 },
    { layer: "back", y: 70, h: 56 },
    { layer: "middle", y: 126, h: 58 },
    { layer: "front", y: 184, h: 48 },
  ];
  // Deterministic jitter so drifts look organic but stable.
  const rand = (seed: number) => {
    const x = Math.sin(seed * 9301 + 49297) * 233280;
    return x - Math.floor(x);
  };
  return (
    <svg className="bedplan" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Planting plan diagram">
      <path d={`M20,${H - 10} C20,30 80,8 320,8 C560,8 620,30 620,${H - 10} Z`} fill="#e9e3d3" stroke="#c9bfa6" />
      {rows.map(({ layer, y, h }) => {
        const items = plan.items.filter((i) => i.layer === layer);
        if (!items.length) return null;
        // Repeat each drift so the plan reads as a rhythm: A B A B …
        const slots = Math.max(items.length * 2, layer === "structure" ? 2 : 4);
        return Array.from({ length: slots }, (_, s) => {
          const it = items[s % items.length];
          const inset = layer === "front" ? 60 : layer === "structure" ? 120 : 40;
          const cx = inset + ((W - inset * 2) / slots) * (s + 0.5);
          const n = Math.min(it.count, layer === "structure" ? 1 : 5);
          const r = layer === "structure" ? 24 : Math.max(8, Math.min(16, it.spacingIn / 2.5));
          return (
            <g key={`${layer}${s}`}>
              {Array.from({ length: n }, (_, k) => (
                <circle key={k}
                  cx={cx + (rand(s * 31 + k) - 0.5) * (W / slots) * 0.55}
                  cy={y + h / 2 + (rand(s * 17 + k * 7) - 0.5) * h * 0.45}
                  r={r} fill={it.color} fillOpacity={0.88}
                  stroke={it.isSubject ? "#1d2a1f" : "#fff"} strokeWidth={it.isSubject ? 2.5 : 1.5}>
                  <title>{it.name}</title>
                </circle>
              ))}
            </g>
          );
        });
      })}
      <text x={W - 26} y={H - 16} textAnchor="end" fontSize="11" fill="#6b6150">front ↓ (path / lawn)</text>
    </svg>
  );
}

function PlanTable({ plan }: { plan: Plan }) {
  return (
    <table className="plan-table">
      <thead><tr><th>Layer</th><th>Plant</th><th>Role</th><th>Qty / drift</th><th>Spacing</th></tr></thead>
      <tbody>
        {plan.items.map((i) => (
          <tr key={i.name} className={i.isSubject ? "subject-row" : ""}>
            <td>{LAYER_INFO[i.layer].name}</td>
            <td><span className="dot" style={{ background: i.color }} /> {i.name}</td>
            <td>{i.role}</td>
            <td>{i.count}</td>
            <td>{i.spacingIn >= 36 ? `${Math.round(i.spacingIn / 12)} ft` : `${i.spacingIn} in`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BloomCalendar({ plan }: { plan: Plan }) {
  const now = new Date().getMonth() + 1;
  return (
    <div className="calendar">
      <div className="cal-row cal-head">
        <span />
        {MONTHS.map((m, i) => <span key={i} className={i + 1 === now ? "now" : ""}>{m}</span>)}
      </div>
      {plan.items.map((it) => (
        <div key={it.name} className="cal-row">
          <span className="cal-name">{it.name}</span>
          {MONTHS.map((_, i) => (
            <span key={i} className="cal-cell" style={it.months.includes(i + 1) ? { background: it.color } : undefined} />
          ))}
        </div>
      ))}
    </div>
  );
}
