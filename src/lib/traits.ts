// Lifespan, growth form and US nativity for any US plant species, from Kew's
// World Checklist of Vascular Plants (built by scripts/build_lifeforms.py).
import { buildInatParams, type LifespanLookup, type PlantFilters, type LifespanKey } from "./filters";
import { speciesCounts } from "./inat";

export interface Lifeform {
  lifespans: LifespanKey[];
  form: "tree" | "shrub" | "vine" | "herb" | "epiphyte" | null;
  /** Native somewhere in the US (vs. introduced only). */
  nativeUS: boolean;
}

const FORMS = { t: "tree", s: "shrub", v: "vine", h: "herb", e: "epiphyte" } as const;
const SPANS: Record<string, LifespanKey> = { a: "annual", b: "biennial", p: "perennial" };

let tablePromise: Promise<Record<string, string>> | null = null;
function loadTable() {
  tablePromise ??= fetch("/data/lifeforms.json")
    .then((r) => {
      if (!r.ok) throw new Error("Life-form data unavailable");
      return r.json();
    })
    .then((j: { species: Record<string, string> }) => j.species);
  tablePromise.catch(() => (tablePromise = null));
  return tablePromise;
}

function decode(code: string): Lifeform {
  const [span, form, status] = code.split("|");
  return {
    lifespans: [...span].map((c) => SPANS[c]).filter(Boolean),
    form: (FORMS as Record<string, Lifeform["form"]>)[form] ?? null,
    nativeUS: status === "n",
  };
}

/** Life-form for a species name (binomial), or null if it isn't in the US checklist. */
export async function lifeformFor(name: string): Promise<Lifeform | null> {
  const table = await loadTable();
  const code = table[name.split(" ").slice(0, name.includes("×") ? 3 : 2).join(" ")];
  return code ? decode(code) : null;
}

export async function lifespansFor(names: string[]): Promise<Record<string, LifespanKey[]>> {
  const table = await loadTable();
  const out: Record<string, LifespanKey[]> = {};
  for (const n of names) {
    const code = table[n];
    if (code) {
      const l = decode(code).lifespans;
      if (l.length) out[n] = l;
    }
  }
  return out;
}

export interface Bounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

/**
 * The map tiles can only be filtered by taxon, so the lifespan filter is
 * expressed as the list of matching species among the most-recorded in view.
 */
export async function lifespanLookup(
  bounds: Bounds,
  filters: PlantFilters,
  signal?: AbortSignal,
): Promise<LifespanLookup & { sampled: number; classified: number }> {
  const empty = { byLifespan: { annual: [], biennial: [], perennial: [] }, ancestors: new Map(), sampled: 0, classified: 0 };
  const params = buildInatParams({ ...filters, lifespans: [] });
  if (!params) return empty;
  params.set("nelat", String(bounds.north));
  params.set("nelng", String(bounds.east));
  params.set("swlat", String(bounds.south));
  params.set("swlng", String(bounds.west));
  params.set("per_page", "200");
  params.set("rank", "species");
  const [{ results }] = await Promise.all([speciesCounts(params, signal), loadTable()]);
  const spans = await lifespansFor(results.map((r) => r.taxon.name));
  const byLifespan: Record<LifespanKey, number[]> = { annual: [], biennial: [], perennial: [] };
  const ancestors = new Map<number, number[]>();
  let classified = 0;
  for (const r of results) {
    const l = spans[r.taxon.name];
    if (!l) continue;
    classified++;
    for (const k of l) byLifespan[k].push(r.taxon.id);
    ancestors.set(r.taxon.id, r.taxon.ancestorIds);
  }
  return { byLifespan, ancestors, sampled: results.length, classified };
}
