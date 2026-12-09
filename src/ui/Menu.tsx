// A menu at a point (right-click, long-press) or under a button. It grows from
// where it was opened (origin awareness), is keyboard-driven (arrows, Home,
// End, Enter, Escape) and closes on any outside press.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ICON } from "./kit";

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  checked?: boolean;
}

export interface MenuSpec {
  x: number;
  y: number;
  title?: string;
  items: (MenuItem | "sep")[];
}

export function Menu({ spec, onClose }: { spec: MenuSpec; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: spec.x, top: spec.y, origin: "top left" });

  useLayoutEffect(() => {
    const el = ref.current!;
    const { width, height } = el.getBoundingClientRect();
    const flipX = spec.x + width > window.innerWidth - 8;
    const flipY = spec.y + height > window.innerHeight - 8;
    setPos({
      left: Math.max(8, flipX ? spec.x - width : spec.x),
      top: Math.max(8, flipY ? spec.y - height : spec.y),
      origin: `${flipY ? "bottom" : "top"} ${flipX ? "right" : "left"}`,
    });
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [spec]);

  useEffect(() => {
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const onKey = (e: React.KeyboardEvent) => {
    const btns = Array.from(ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => { e.preventDefault(); btns[(n + btns.length) % btns.length]?.focus(); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(btns.length - 1);
    else if (e.key === "Tab") onClose();
  };

  return (
    <div ref={ref} className="menu" role="menu" aria-label={spec.title ?? "Menu"} onKeyDown={onKey}
      style={{ left: pos.left, top: pos.top, transformOrigin: pos.origin }}>
      {spec.title && <div className="menu-title">{spec.title}</div>}
      {spec.items.map((it, i) =>
        it === "sep" ? <div key={`s${i}`} className="menu-sep" role="separator" /> : (
          <button key={it.label} role={it.checked == null ? "menuitem" : "menuitemradio"} aria-checked={it.checked}
            disabled={it.disabled} className={`menu-item ${it.checked ? "is-on" : ""}`}
            onClick={() => { onClose(); it.onSelect(); }}>
            {it.icon ? <it.icon {...ICON} aria-hidden /> : <span className="menu-gap" />}
            <span>{it.label}</span>
          </button>
        ))}
    </div>
  );
}
