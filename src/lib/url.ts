// Every screen is a link. The URL holds the map view, the dropped pin, the
// layers and filters, the open tab, and the open plant or species, so a link
// reopens exactly what was on screen and Back/Forward step through it.
import type { BaseStyle, Lens, SoilLayer } from "../components/MapView";
import { EMPTY_FILTERS, type PlantFilters } from "./filters";

export type Tab = "explore" | "identify" | "design" | "library" | "saved";
export type Detail = { kind: "plant"; id: string } | { kind: "taxon"; id: number } | { kind: "about" } | null;

export interface View {
  lat: number;
  lon: number;
  zoom: number;
}

export interface Design {
  plant?: string;
  hex?: string;
  name?: string;
  scientific?: string;
  form?: "tree" | "shrub" | "herb";
}

export interface AppState {
  tab: Tab;
  pin: { lat: number; lon: number } | null;
  detail: Detail;
  /**
   * Design anchor: a library plant, a colour, or a plant with one of its colours (or a colour dragged on the
   * wheel) chosen as the focus. `form` sizes a plant that is not in the library.
   */
  design: Design | null;
  base: BaseStyle;
  lens: Lens;
  soil: SoilLayer;
  filters: PlantFilters;
  view: View | null;
}

export const DEFAULT_STATE: AppState = {
  tab: "explore", pin: null, detail: null, design: null,
  base: "map", lens: "hardiness", soil: "ph", filters: EMPTY_FILTERS, view: null,
};

const TABS: Tab[] = ["explore", "identify", "design", "library", "saved"];
const BASES: BaseStyle[] = ["map", "satellite", "hybrid", "terrain"];
const LENSES: Lens[] = ["none", "hardiness", "soil", "plants"];
const SOILS: SoilLayer[] = ["ph", "clay", "sand", "soc", "survey"];

const num = (s: string | null) => (s == null || s === "" || Number.isNaN(Number(s)) ? null : Number(s));
const pair = (s: string | null) => {
  const [a, b] = (s ?? "").split(",").map(Number);
  return Number.isFinite(a) && Number.isFinite(b) && s ? { lat: a, lon: b } : null;
};
const list = <T extends string>(s: string | null, allowed?: readonly T[]) =>
  (s ? s.split(",").filter(Boolean) : []).filter((x) => !allowed || allowed.includes(x as T)) as T[];
const pick = <T extends string>(s: string | null, allowed: readonly T[], dflt: T) => (allowed.includes(s as T) ? (s as T) : dflt);
const fix = (n: number, d: number) => String(Number(n.toFixed(d)));

export function encode(s: AppState): string {
  const p = new URLSearchParams();
  if (s.view) p.set("v", `${fix(s.view.lat, 4)},${fix(s.view.lon, 4)},${fix(s.view.zoom, 1)}`);
  if (s.tab !== "explore") p.set("tab", s.tab);
  if (s.pin) p.set("pin", `${fix(s.pin.lat, 5)},${fix(s.pin.lon, 5)}`);
  if (s.detail?.kind === "plant") p.set("plant", s.detail.id);
  if (s.detail?.kind === "taxon") p.set("taxon", String(s.detail.id));
  if (s.detail?.kind === "about") p.set("about", "1");
  const d = s.design;
  if (d?.plant) p.set("design", d.plant);
  if (d?.hex) p.set("color", d.hex.replace("#", ""));
  if (d?.name) p.set("name", d.name);
  if (d?.scientific) p.set("sci", d.scientific);
  if (d?.form) p.set("dform", d.form);
  if (s.base !== "map") p.set("base", s.base);
  if (s.lens !== "hardiness") p.set("lens", s.lens);
  if (s.soil !== "ph") p.set("soil", s.soil);
  const f = s.filters;
  if (f.forms.length) p.set("form", f.forms.join(","));
  if (f.groups.length) p.set("group", f.groups.join(","));
  if (f.seasons.length) p.set("season", f.seasons.join(","));
  if (f.lifespans.length) p.set("life", f.lifespans.join(","));
  if (!f.nativeOnly) p.set("native", "0");
  if (f.seasons.length) p.set("month", String(f.month));
  const q = p.toString().replace(/%2C/g, ",");
  return q ? `?${q}` : location.pathname;
}

export function decode(search: string): AppState {
  const p = new URLSearchParams(search);
  const v = (p.get("v") ?? "").split(",").map(Number);
  const filters: PlantFilters = {
    forms: list(p.get("form"), ["trees", "shrubs", "herbs", "graminoids", "vines", "succulents"] as const),
    groups: list(p.get("group"), ["flowering", "monocots", "orchids", "cone", "ferns", "lycophytes", "mosses"] as const),
    seasons: list(p.get("season"), ["flowering", "budding", "fruiting", "leafout", "fallcolor", "leafless", "evergreen", "deciduous"] as const),
    lifespans: list(p.get("life"), ["annual", "biennial", "perennial"] as const),
    nativeOnly: p.get("native") !== "0",
    month: Math.min(12, Math.max(1, num(p.get("month")) ?? EMPTY_FILTERS.month)),
  };
  const taxon = num(p.get("taxon"));
  return {
    tab: pick(p.get("tab"), TABS, "explore"),
    pin: pair(p.get("pin")),
    detail: p.get("plant") ? { kind: "plant", id: p.get("plant")! } : taxon != null ? { kind: "taxon", id: taxon } : p.get("about") ? { kind: "about" } : null,
    design: decodeDesign(p),
    base: pick(p.get("base"), BASES, "map"),
    lens: pick(p.get("lens"), LENSES, "hardiness"),
    soil: pick(p.get("soil"), SOILS, "ph"),
    filters,
    view: v.length === 3 && v.every(Number.isFinite) ? { lat: v[0], lon: v[1], zoom: v[2] } : null,
  };
}

function decodeDesign(p: URLSearchParams): Design | null {
  const color = p.get("color");
  const hex = color && /^[0-9a-f]{6}$/i.test(color) ? `#${color.toLowerCase()}` : undefined;
  const plant = p.get("design") ?? undefined;
  if (!plant && !hex) return null;
  const form = p.get("dform");
  return {
    plant, hex, name: p.get("name") ?? undefined, scientific: p.get("sci") ?? undefined,
    form: form === "tree" || form === "shrub" || form === "herb" ? form : undefined,
  };
}

/** Changes that are places you can go back to (as opposed to map moves and layer tweaks). */
export function isNavigation(a: AppState, b: AppState) {
  return a.tab !== b.tab || JSON.stringify(a.pin) !== JSON.stringify(b.pin) || JSON.stringify(a.detail) !== JSON.stringify(b.detail)
    || JSON.stringify(a.design) !== JSON.stringify(b.design);
}
