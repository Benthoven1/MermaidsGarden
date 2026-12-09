// The mobile bottom sheet, as in Apple and Google Maps: three resting heights
// (peek, half, full), dragged by its handle or header. It follows the finger,
// resists past its ends (rubber banding), and settles on the nearest height,
// or the next one in the direction of a flick, with a little overshoot
// (follow-through). The handle also works from the keyboard.
import { useEffect, useRef, useState, type ReactNode } from "react";

export type Detent = "peek" | "half" | "full";
const ORDER: Detent[] = ["peek", "half", "full"];

function heights() {
  const vh = window.innerHeight;
  const tab = 64;
  return { peek: 210, half: Math.round(vh * 0.5), full: vh - tab - 72 };
}

export function Sheet({ detent, onDetent, children, label }: {
  detent: Detent;
  onDetent: (d: Detent) => void;
  children: ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const drag = useRef<{ y0: number; h0: number; t0: number; y: number; t: number } | null>(null);
  const moved = useRef(false);
  const [h, setH] = useState<number | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    const r = () => force((n) => n + 1);
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);

  const H = heights();
  const target = H[detent];
  const height = h ?? target;

  const down = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    // Drag from the handle or the page header; in peek, from anywhere. The rest of the body scrolls.
    if (!t.closest(".sheet-handle") && !t.closest(".page-head") && detent !== "peek") return;
    if (t.closest("button:not(.sheet-handle), input, a, select, label")) return;
    moved.current = false;
    drag.current = { y0: e.clientY, h0: height, t0: performance.now(), y: e.clientY, t: performance.now() };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!moved.current && Math.abs(d.y0 - e.clientY) < 6) return;
    if (!moved.current) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    moved.current = true;
    let next = d.h0 + (d.y0 - e.clientY);
    // Rubber banding: past either end, movement is a third as strong.
    if (next > H.full) next = H.full + (next - H.full) / 3;
    if (next < H.peek) next = H.peek - (H.peek - next) / 3;
    d.y = e.clientY;
    d.t = performance.now();
    setH(next);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || h == null) return setH(null);
    const v = (d.y0 - d.y) / Math.max(1, d.t - d.t0); // px per ms, up is positive
    let best: Detent;
    if (Math.abs(v) > 0.5) {
      const i = ORDER.indexOf(detent);
      best = ORDER[Math.max(0, Math.min(2, i + (v > 0 ? 1 : -1)))];
      // A long, fast flick can skip a step.
      if (Math.abs(d.y0 - d.y) > H.half * 0.6) best = v > 0 ? "full" : "peek";
    } else {
      best = ORDER.reduce((a, b) => (Math.abs(H[b] - h) < Math.abs(H[a] - h) ? b : a));
    }
    setH(null);
    onDetent(best);
  };
  const key = (e: React.KeyboardEvent) => {
    const i = ORDER.indexOf(detent);
    if (e.key === "ArrowUp") { e.preventDefault(); onDetent(ORDER[Math.min(2, i + 1)]); }
    if (e.key === "ArrowDown") { e.preventDefault(); onDetent(ORDER[Math.max(0, i - 1)]); }
  };

  return (
    <section ref={ref} className={`sheet ${h != null ? "is-dragging" : ""}`} style={{ height }} aria-label={label}
      data-detent={detent} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <button className="sheet-handle" onKeyDown={key} onClick={() => !moved.current && onDetent(detent === "full" ? "half" : detent === "half" ? "full" : "half")}
        aria-label={`Panel size: ${detent}. Press to resize, or use the arrow keys`}>
        <span />
      </button>
      <div className="sheet-body">{children}</div>
    </section>
  );
}
