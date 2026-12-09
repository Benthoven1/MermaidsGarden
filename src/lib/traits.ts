// Lifespan, growth form and US nativity for any US plant species, from Kew's
// World Checklist of Vascular Plants (built by scripts/build_lifeforms.py).
import type { LifespanKey } from "./filters";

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
