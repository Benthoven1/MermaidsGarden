// The artist's wheel (red, yellow, blue), in three rings: shades inside, pure hues, tints outside.
// It is the control as well as the chart. Press anywhere on it and drag; the colour follows the pointer, the
// harmony arms swing round with it, and on release the partners re-gather. Partner plants sit on an orbit
// at their own colours. Hovering one names it in the centre and lights it everywhere else on the page.
// Keyboard: the handle is a slider (left and right turn the hue, up and down change the ring).
import { useRef, useState } from "react";
import { analyze, contrastText, hslToHex, rybHueToRgb, type ColorInfo, type SchemeKey } from "../lib/color";

export interface Partner {
  id: string;
  name: string;
  hex: string;
}

const S = 340;
const C = S / 2;
const HUB = 52;
// Rings: [inner, outer, lightness, saturation]
const RINGS: [number, number, number, number][] = [
  [HUB + 10, 92, 0.32, 0.62],
  [92, 124, 0.5, 0.74],
  [124, 152, 0.72, 0.7],
];
const ORBIT = [160, 166];
export const OFFSETS: Record<SchemeKey, number[]> = {
  complementary: [180], split: [150, 210], analogous: [-30, 30, -60, 60], triadic: [120, 240], monochromatic: [], neutral: [],
};

const ringOf = (l: number) => (l < 0.41 ? 0 : l > 0.63 ? 2 : 1);
const mid = (ring: number) => (RINGS[ring][0] + RINGS[ring][1]) / 2;
const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
const at = (deg: number, r: number) => [C + r * Math.cos(rad(deg)), C + r * Math.sin(rad(deg))] as const;
export const swatchAt = (ryb: number, ring: number) => hslToHex({ h: rybHueToRgb(((ryb % 360) + 360) % 360), s: RINGS[ring][3], l: RINGS[ring][2] });

function segment(i: number, r0: number, r1: number) {
  const a0 = i * 30 - 15 + 0.6, a1 = i * 30 + 15 - 0.6;
  const p = (r: number, a: number) => at(a, r).join(",");
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1},${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 0 0 ${p(r0, a0)} Z`;
}

/** Keep a rotation continuous (359° to 1° turns 2°, not back through 358°). */
function useContinuous() {
  const prev = useRef<Record<string, number>>({});
  return (key: string, deg: number) => {
    const p = prev.current[key];
    let d = deg;
    if (p != null) d = p + ((((deg - p) % 360) + 540) % 360) - 180;
    prev.current[key] = d;
    return d;
  };
}

export default function ColorWheel({ base, scheme, partners, hot, setHot, onPick, onOpenPartner }: {
  base: ColorInfo;
  scheme: SchemeKey;
  partners: Partner[];
  hot: string | null;
  setHot: (name: string | null) => void;
  onPick: (hex: string) => void;
  onOpenPartner: (id: string) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState<{ ryb: number; ring: number } | null>(null);
  const [ghost, setGhost] = useState<{ ryb: number; ring: number } | null>(null);
  const turn = useContinuous();
  const ryb = live?.ryb ?? base.ryb;
  const ring = live?.ring ?? ringOf(base.hsl.l);
  const liveHex = live ? swatchAt(live.ryb, live.ring) : base.hex;
  const liveInfo = live ? analyze(liveHex) : base;
  const chromatic = liveInfo.kind === "chromatic" || liveInfo.kind === "green";

  const read = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * S - C;
    const y = ((e.clientY - r.top) / r.height) * S - C;
    const d = Math.hypot(x, y);
    const deg = ((Math.atan2(y, x) * 180) / Math.PI + 90 + 360) % 360;
    const rg = d < RINGS[1][0] ? 0 : d < RINGS[2][0] ? 1 : 2;
    return { ryb: deg, ring: rg, d };
  };
  const down = (e: React.PointerEvent) => {
    const p = read(e);
    if (p.d < HUB || p.d > RINGS[2][1] + 4) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setGhost(null);
    setLive({ ryb: p.ryb, ring: p.ring });
  };
  const move = (e: React.PointerEvent) => {
    const p = read(e);
    if (live) setLive({ ryb: p.ryb, ring: p.ring });
    else setGhost(p.d >= HUB && p.d <= RINGS[2][1] + 4 && e.pointerType === "mouse" ? { ryb: Math.round(p.ryb / 30) * 30, ring: p.ring } : null);
  };
  const up = () => {
    if (!live) return;
    const hex = swatchAt(live.ryb, live.ring);
    setLive(null);
    onPick(hex);
  };
  const key = (e: React.KeyboardEvent) => {
    const r0 = ringOf(base.hsl.l);
    let next: [number, number] | null = null;
    if (e.key === "ArrowRight") next = [base.ryb + 15, r0];
    if (e.key === "ArrowLeft") next = [base.ryb - 15, r0];
    if (e.key === "ArrowUp") next = [base.ryb, Math.min(2, r0 + 1)];
    if (e.key === "ArrowDown") next = [base.ryb, Math.max(0, r0 - 1)];
    if (!next) return;
    e.preventDefault();
    onPick(swatchAt(next[0], next[1]));
  };

  const offs = chromatic ? OFFSETS[scheme] : [];
  const hotPartner = partners.find((p) => p.name === hot);
  const hubHex = hotPartner?.hex ?? liveHex;
  const hubInfo = analyze(hubHex);
  const ink = contrastText(hubHex);
  const handleDeg = turn("handle", ryb);
  const [, hy] = at(0, mid(ring));

  return (
    <div className={`wheel ${live ? "is-dragging" : ""}`}>
      <svg ref={svg} viewBox={`0 0 ${S} ${S}`} role="group" aria-label={`Colour wheel. Base colour ${liveInfo.family}; ${scheme} harmony`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setGhost(null)}>
        <g className="wheel-rings">
          {RINGS.map(([r0, r1, l, s], k) =>
            Array.from({ length: 12 }, (_, i) => (
              <path key={`${k}-${i}`} className="seg" d={segment(i, r0, r1)} fill={hslToHex({ h: rybHueToRgb(i * 30), s, l })} />
            )),
          )}
        </g>

        {/* Harmony: arms swing on a spring to each partner hue. Hidden slots fold back onto the base. */}
        {[0, 1, 2, 3].map((i) => {
          const on = i < offs.length;
          const deg = turn(`arm${i}`, ryb + (on ? offs[i] : 0));
          const [, ty] = at(0, mid(ring));
          return (
            <g key={i} className="arm" style={{ transform: `rotate(${deg}deg)`, opacity: on ? 1 : 0 }}>
              <line className="wheel-link" x1={C} y1={C - HUB} x2={C} y2={ty + 12} />
              <circle className="wheel-mark" cx={C} cy={ty} r={11} />
            </g>
          );
        })}
        {/* Monochromatic: the same hue on the other rings. */}
        <g className="arm" style={{ transform: `rotate(${turn("mono", ryb)}deg)`, opacity: chromatic && scheme === "monochromatic" ? 1 : 0 }}>
          {[0, 1, 2].filter((k) => k !== ring).map((k) => <circle key={k} className="wheel-mark" cx={C} cy={C - mid(k)} r={11} />)}
        </g>

        {ghost && <circle className="wheel-ghost" cx={at(ghost.ryb, mid(ghost.ring))[0]} cy={at(ghost.ryb, mid(ghost.ring))[1]} r={12} />}

        {/* Partner plants on the orbit, at their own colour's hue. */}
        <g className="partners">
          {partners.map((p, i) => {
            const info = analyze(p.hex);
            if (info.kind !== "chromatic" && info.kind !== "green") return null;
            const [x, y] = at(info.ryb, ORBIT[i % 2]);
            return (
              <g key={p.id + p.hex} className={`partner ${hot === p.name ? "is-hot" : ""} ${hot && hot !== p.name ? "is-dim" : ""}`}
                transform={`translate(${x} ${y})`} style={{ "--i": i } as React.CSSProperties}
                role="button" tabIndex={0} aria-label={`${p.name}, ${info.family}. Open`}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerEnter={() => setHot(p.name)} onPointerLeave={() => setHot(null)}
                onFocus={() => setHot(p.name)} onBlur={() => setHot(null)}
                onClick={() => onOpenPartner(p.id)} onKeyDown={(e) => e.key === "Enter" && onOpenPartner(p.id)}>
                <circle r={6.5} fill={p.hex} className="wheel-partner" />
              </g>
            );
          })}
        </g>

        {/* The base: a handle on its ring, turned by the same spring. */}
        <g className="handle" style={{ transform: `rotate(${handleDeg}deg)` }} role="slider" tabIndex={0}
          aria-label="Base colour" aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(((ryb % 360) + 360) % 360)}
          aria-valuetext={`${liveInfo.family}, ${["shade", "pure", "tint"][ring]}`} onKeyDown={key}>
          <circle className="wheel-halo" cx={C} cy={hy} r={19} />
          <circle className="wheel-base" cx={C} cy={hy} r={15} fill={liveHex} />
        </g>

        {/* The hub reads out whatever is in focus: the base, the colour under the pointer, or a partner. */}
        <circle className="wheel-hub" cx={C} cy={C} r={HUB - 4} />
        <circle className="hub-disc" cx={C} cy={C} r={HUB - 10} fill={hubHex} />
        <text x={C} y={C - 2} textAnchor="middle" className="hub-name" style={{ fill: ink }}>{(hotPartner?.name ?? hubInfo.family).slice(0, 16)}</text>
        <text x={C} y={C + 13} textAnchor="middle" className="hub-sub" style={{ fill: ink }}>{hotPartner ? hubInfo.family : hubHex.toUpperCase()}</text>
      </svg>
    </div>
  );
}
