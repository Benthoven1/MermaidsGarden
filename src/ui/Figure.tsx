// Every chart and figure has a menu (right-click, long-press, or its ⋯ mark):
// export the drawing as SVG, the numbers as CSV, or copy the numbers.
import { useRef, useState, type ReactNode } from "react";
import { Copy, Download, Ellipsis, Image } from "lucide-react";
import { Menu, type MenuSpec } from "./Menu";
import { useToast, ICON } from "./kit";

export type Table = (string | number)[][];

function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csv = (t: Table) => t.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(",")).join("\n");

/** Inline the computed colors so the exported SVG looks as it does on screen. */
function serialize(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = svg.querySelectorAll("*");
  clone.querySelectorAll("*").forEach((el, i) => {
    const cs = getComputedStyle(src[i]);
    for (const p of ["fill", "stroke", "stroke-width", "opacity", "font-family", "font-size", "font-weight"]) {
      (el as SVGElement).style.setProperty(p, cs.getPropertyValue(p));
    }
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(clone);
}

export function Figure({ title, name, table, children, className = "" }: {
  title: string;
  /** File name stem for exports. */
  name: string;
  /** The figure's numbers, header row first. */
  table?: Table;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuSpec | null>(null);
  const toast = useToast();
  const open = (x: number, y: number) => {
    const svg = ref.current?.querySelector("svg");
    setMenu({
      x, y, title,
      items: [
        { label: "Export as SVG", icon: Image, disabled: !svg, onSelect: () => svg && download(`${name}.svg`, "image/svg+xml", serialize(svg)) },
        { label: "Export as CSV", icon: Download, disabled: !table, onSelect: () => table && download(`${name}.csv`, "text/csv", csv(table)) },
        { label: "Copy data", icon: Copy, disabled: !table, onSelect: () => table && navigator.clipboard.writeText(table.map((r) => r.join("\t")).join("\n")).then(() => toast("Data copied"), () => toast("Couldn't copy")) },
      ],
    });
  };
  return (
    <figure ref={ref} className={`figure ${className}`} onContextMenu={(e) => { e.preventDefault(); open(e.clientX, e.clientY); }}>
      <figcaption className="figure-head">
        <h3>{title}</h3>
        <button className="icon-btn figure-more" aria-label={`${title}: export and copy`} title="Export and copy"
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); open(r.right, r.bottom); }}>
          <Ellipsis {...ICON} aria-hidden />
        </button>
      </figcaption>
      {children}
      {menu && <Menu spec={menu} onClose={() => setMenu(null)} />}
    </figure>
  );
}
