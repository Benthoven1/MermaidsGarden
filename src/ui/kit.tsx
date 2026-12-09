// The building blocks every screen is made of. Principles (after MulviumSOS):
// - One filled action per screen (Von Restorff): <Button primary> is used once.
// - Options are a glyph and a word, underlined when chosen: no pills, no boxes.
// - Figures are tiles: the word and its glyph on top, the number set left, what it is set against beneath.
// - Rows: a glyph in a square, a title and a meta line, the figure to the right.
// - Color only for meaning; containers are flat and separated by one tone step.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { LoaderCircle, RotateCcw } from "lucide-react";

export const ICON = { size: 18, strokeWidth: 1.75 } as const;

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  primary?: boolean;
  icon?: LucideIcon;
  pending?: boolean;
  wide?: boolean;
};

/** A button answers within a frame (Doherty): it presses in at once and shows its pending state. */
export function Button({ primary, icon: Icon, pending, wide, className = "", children, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      aria-busy={pending || undefined}
      className={`btn ${primary ? "btn-primary" : "btn-quiet"} ${wide ? "btn-wide" : ""} ${pending ? "is-pending" : ""} ${className}`}
    >
      {pending ? <LoaderCircle {...ICON} className="spin" aria-hidden /> : Icon && <Icon {...ICON} aria-hidden />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className = "", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button {...rest} className={`icon-btn ${className}`} aria-label={label} title={rest.title ?? label}>
      <Icon {...ICON} aria-hidden />
    </button>
  );
}

export interface Option<K extends string> {
  key: K;
  label: string;
  icon?: LucideIcon;
  hint?: string;
}

/** Underlined options: single choice (radiogroup) or several (toggle buttons). */
export function Options<K extends string>({
  options, value, onChange, label, multi, size,
}: {
  options: Option<K>[];
  value: K | K[];
  onChange: (v: K) => void;
  label: string;
  multi?: boolean;
  size?: "s";
}) {
  const on = (k: K) => (Array.isArray(value) ? value.includes(k) : value === k);
  return (
    <div className={`options ${size === "s" ? "options-s" : ""}`} role={multi ? "group" : "radiogroup"} aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.key}
          type="button"
          className={`option ${on(o.key) ? "is-on" : ""}`}
          role={multi ? undefined : "radio"}
          aria-checked={multi ? undefined : on(o.key)}
          aria-pressed={multi ? on(o.key) : undefined}
          title={o.hint}
          style={{ "--i": i } as React.CSSProperties}
          onClick={() => onChange(o.key)}
        >
          {o.icon && <o.icon {...ICON} aria-hidden />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Tile({ label, icon: Icon, value, unit, note, tone, swatch, onClick, i = 0 }: {
  label: string;
  icon?: LucideIcon;
  value: ReactNode;
  unit?: string;
  note?: ReactNode;
  tone?: "good" | "watch" | "bad";
  swatch?: string;
  onClick?: () => void;
  i?: number;
}) {
  const body = (
    <>
      <span className="tile-k">{Icon && <Icon size={15} strokeWidth={1.75} aria-hidden />}{label}</span>
      <span className={`tile-v ${tone ? `t-${tone}` : ""}`}>
        {swatch && <span className="tile-swatch" style={{ background: swatch }} aria-hidden />}
        {value}
        {unit && <span className="tile-u">{unit}</span>}
      </span>
      {note && <span className="tile-n">{note}</span>}
    </>
  );
  const style = { "--i": i } as React.CSSProperties;
  return onClick ? <button className="tile" style={style} onClick={onClick}>{body}</button> : <div className="tile" style={style}>{body}</div>;
}

export function Row({ glyph, title, meta, figure, onClick, i = 0, active }: {
  glyph?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  figure?: ReactNode;
  onClick?: () => void;
  i?: number;
  active?: boolean;
}) {
  const inner = (
    <>
      {glyph && <span className="row-g" aria-hidden>{glyph}</span>}
      <span className="row-t">
        <span className="row-title">{title}</span>
        {meta && <span className="row-meta">{meta}</span>}
      </span>
      {figure != null && <span className="row-f">{figure}</span>}
    </>
  );
  const style = { "--i": i } as React.CSSProperties;
  return (
    <li className={`row ${active ? "is-on" : ""}`} style={style}>
      {onClick ? <button className="row-btn" onClick={onClick}>{inner}</button> : <div className="row-btn">{inner}</div>}
    </li>
  );
}

/** Placeholder lines while something loads: flat tone blocks that breathe, no shimmer. */
export function Skeleton({ lines = 3, tiles }: { lines?: number; tiles?: number }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {tiles ? <div className="tiles">{Array.from({ length: tiles }, (_, i) => <span key={i} className="sk sk-tile" />)}</div> : null}
      {Array.from({ length: lines }, (_, i) => <span key={i} className="sk sk-line" style={{ width: `${92 - i * 13}%` }} />)}
    </div>
  );
}

export function ErrorRow({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-row" role="alert">
      <span>{message}</span>
      {onRetry && <Button icon={RotateCcw} onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** A plant's colors, as small circles. */
export function Swatches({ colors, size = 14 }: { colors: { hex: string; name: string }[]; size?: number }) {
  return (
    <span className="swatches">
      {colors.map((c) => <span key={c.hex + c.name} className="swatch" title={c.name} style={{ background: c.hex, width: size, height: size }} />)}
    </span>
  );
}

// ---- Toasts: one short line, announced to screen readers. ----
const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; key: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    setMsg({ text, key: Date.now() });
    timer.current = window.setTimeout(() => setMsg(null), 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toast-wrap" aria-live="polite">{msg && <div key={msg.key} className="toast">{msg.text}</div>}</div>
    </ToastCtx.Provider>
  );
}

/** Peak-end: a short bloom from an element when something is finished (saved, identified). */
export function bloom(el: Element | null) {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = el.getBoundingClientRect();
  const b = document.createElement("span");
  b.className = "bloom";
  b.style.left = `${r.left + r.width / 2}px`;
  b.style.top = `${r.top + r.height / 2}px`;
  document.body.appendChild(b);
  b.addEventListener("animationend", () => b.remove());
}

export async function share(url: string, title: string, toast: (m: string) => void) {
  if (navigator.share) {
    try {
      await navigator.share({ url, title });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch {
    toast("Couldn't copy the link");
  }
}
