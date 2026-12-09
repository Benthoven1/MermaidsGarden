// Plant filters for the map's "Plants" lens and the species lists.
//
// Growth form, botanical group and leaf habit are expressed as sets of
// iNaturalist taxa (see scripts/build_taxa.mjs). Seasonal behavior uses
// iNaturalist's phenology annotations. Lifespan has no taxonomic proxy, so it
// is resolved per species (see lib/traits.ts) and turned into a taxon list.
import taxaData from "../data/taxa.json";

interface TaxonRef {
  id: number;
  rank: string;
  ancestors: number[];
}
const TAXA = taxaData.taxa as Record<string, TaxonRef>;
const GROUPS = taxaData.groups as Record<string, string[]>;

export const PLANTAE_ID = 47126;
export const US_PLACE_ID = 1;

/** A set of taxa: everything under `include`, minus everything under `exclude`. */
export interface TaxonSet {
  include: number[];
  exclude: number[];
}

const ids = (...groups: string[]) =>
  [...new Set(groups.flatMap((g) => (GROUPS[g] ?? []).map((n) => TAXA[n]?.id).filter(Boolean) as number[]))];

const ANCESTORS = new Map<number, number[]>(Object.values(TAXA).map((t) => [t.id, t.ancestors]));

export type GrowthFormKey = "trees" | "shrubs" | "herbs" | "graminoids" | "vines" | "succulents";
export type GroupKey = "flowering" | "monocots" | "orchids" | "cone" | "ferns" | "lycophytes" | "mosses";
export type SeasonKey = "flowering" | "budding" | "fruiting" | "leafout" | "fallcolor" | "leafless" | "evergreen" | "deciduous";
export type LifespanKey = "annual" | "biennial" | "perennial";

interface Option<K extends string> {
  key: K;
  label: string;
  hint: string;
  icon: string;
}

export const GROWTH_FORMS: Option<GrowthFormKey>[] = [
  { key: "trees", label: "Trees", hint: "Oaks, maples, pines and other tree genera", icon: "🌳" },
  { key: "shrubs", label: "Shrubs", hint: "Woody plants with several stems", icon: "🌿" },
  { key: "herbs", label: "Herbs & wildflowers", hint: "Non-woody flowering plants (forbs)", icon: "🌼" },
  { key: "graminoids", label: "Grasses & sedges", hint: "Grasses, sedges, rushes, cattails", icon: "🌾" },
  { key: "vines", label: "Vines", hint: "Climbing and trailing plants", icon: "🍇" },
  { key: "succulents", label: "Cacti & succulents", hint: "Cacti, agaves, yuccas, stonecrops", icon: "🌵" },
];

export const GROUPS_OPTIONS: Option<GroupKey>[] = [
  { key: "flowering", label: "Flowering plants", hint: "Angiosperms: reproduce by flowers and seeds", icon: "🌸" },
  { key: "monocots", label: "Monocots", hint: "Grasses, lilies, irises, orchids, palms", icon: "🌷" },
  { key: "orchids", label: "Orchids", hint: "Orchidaceae", icon: "🪷" },
  { key: "cone", label: "Conifers & cone-bearers", hint: "Gymnosperms: seeds in cones, no flowers", icon: "🌲" },
  { key: "ferns", label: "Ferns", hint: "Reproduce by spores", icon: "🌱" },
  { key: "lycophytes", label: "Club mosses", hint: "Lycophytes: ancient spore plants", icon: "🪴" },
  { key: "mosses", label: "Mosses & liverworts", hint: "Bryophytes: no roots or vascular tissue", icon: "🟢" },
];

export const SEASON_OPTIONS: Option<SeasonKey>[] = [
  { key: "flowering", label: "In flower", hint: "Observed with open flowers", icon: "🌺" },
  { key: "budding", label: "In bud", hint: "Observed with flower buds", icon: "🫛" },
  { key: "fruiting", label: "Fruit & seed", hint: "Observed with fruits or seeds", icon: "🍒" },
  { key: "leafout", label: "Leafing out", hint: "Observed breaking leaf buds", icon: "🍃" },
  { key: "fallcolor", label: "Fall color", hint: "Observed with colored leaves", icon: "🍁" },
  { key: "leafless", label: "Dormant / leafless", hint: "Observed with no live leaves", icon: "🪵" },
  { key: "evergreen", label: "Evergreen", hint: "Keeps leaves all year (conifers, broadleaf evergreens)", icon: "🎄" },
  { key: "deciduous", label: "Deciduous", hint: "Woody plants that drop leaves in fall", icon: "🍂" },
];

export const LIFESPAN_OPTIONS: Option<LifespanKey>[] = [
  { key: "annual", label: "Annuals", hint: "Complete their life in one season", icon: "①" },
  { key: "biennial", label: "Biennials", hint: "Leaves in year one, flower and die in year two", icon: "②" },
  { key: "perennial", label: "Perennials", hint: "Live three years or more", icon: "∞" },
];

const WOODY_AND_OTHER = () => ids("trees", "shrubs", "vines", "graminoids", "succulents");

export function growthFormSet(k: GrowthFormKey): TaxonSet {
  switch (k) {
    case "trees": return { include: ids("trees"), exclude: [] };
    case "shrubs": return { include: ids("shrubs"), exclude: [] };
    case "vines": return { include: ids("vines"), exclude: [] };
    case "graminoids": return { include: ids("graminoids"), exclude: [] };
    case "succulents": return { include: ids("succulents"), exclude: [] };
    case "herbs": return { include: ids("angiosperms"), exclude: WOODY_AND_OTHER() };
  }
}

export function groupSet(k: GroupKey): TaxonSet {
  switch (k) {
    case "flowering": return { include: ids("angiosperms"), exclude: [] };
    case "monocots": return { include: ids("monocots"), exclude: [] };
    case "orchids": return { include: ids("orchids"), exclude: [] };
    case "cone": return { include: ids("gymnosperms"), exclude: [] };
    case "ferns": return { include: ids("ferns"), exclude: [] };
    case "lycophytes": return { include: ids("lycophytes"), exclude: [] };
    case "mosses": return { include: ids("bryophytes"), exclude: [] };
  }
}

function seasonSet(k: SeasonKey): TaxonSet | null {
  if (k === "evergreen") {
    return { include: [...ids("conifers"), ...ids("broadleafEvergreens")], exclude: ids("deciduousConifers") };
  }
  if (k === "deciduous") {
    return {
      include: [...ids("trees", "shrubs"), ...ids("deciduousConifers")],
      exclude: ids("broadleafEvergreens").concat(ids("conifers").filter((c) => !ids("deciduousConifers").includes(c))),
    };
  }
  return null;
}

/** iNaturalist annotation (term / value) for phenology filters. */
const PHENOLOGY: Partial<Record<SeasonKey, [number, number]>> = {
  flowering: [12, 13],
  fruiting: [12, 14],
  budding: [12, 15],
  leafout: [36, 37],
  fallcolor: [36, 39],
  leafless: [36, 40],
};

const isUnder = (taxon: number, clade: number) => taxon === clade || (ANCESTORS.get(taxon) ?? []).includes(clade);

/**
 * Intersect two taxon sets. Works because every ID comes from taxa.json, whose
 * ancestry we know: a taxon is kept if it sits under some taxon of the other set.
 * Taxa from outside taxa.json (e.g. species IDs from a lifespan lookup) carry
 * their ancestry in `extraAncestors`.
 */
export function intersect(a: TaxonSet, b: TaxonSet, extraAncestors?: Map<number, number[]>): TaxonSet {
  const under = (t: number, c: number) =>
    isUnder(t, c) || (extraAncestors?.get(t) ?? []).includes(c);
  const include = new Set<number>();
  for (const x of a.include) {
    for (const y of b.include) {
      if (under(x, y)) include.add(x);
      else if (under(y, x)) include.add(y);
    }
  }
  return { include: [...include], exclude: [...new Set([...a.exclude, ...b.exclude])] };
}

export interface PlantFilters {
  forms: GrowthFormKey[];
  groups: GroupKey[];
  seasons: SeasonKey[];
  lifespans: LifespanKey[];
  nativeOnly: boolean;
  /** 1-12; used with phenology filters. */
  month: number;
}

export const EMPTY_FILTERS: PlantFilters = {
  forms: [], groups: [], seasons: [], lifespans: [], nativeOnly: true, month: new Date().getMonth() + 1,
};

export function activeFilterCount(f: PlantFilters) {
  return f.forms.length + f.groups.length + f.seasons.length + f.lifespans.length;
}

function union(sets: TaxonSet[]): TaxonSet {
  return {
    include: [...new Set(sets.flatMap((s) => s.include))],
    // A union only keeps exclusions shared by every member.
    exclude: sets.length ? sets.map((s) => s.exclude).reduce((acc, e) => acc.filter((x) => e.includes(x))) : [],
  };
}

export interface LifespanLookup {
  /** Species IDs per lifespan, from the species in view. */
  byLifespan: Record<LifespanKey, number[]>;
  ancestors: Map<number, number[]>;
}

/**
 * Build iNaturalist query parameters for the filters. Within a category,
 * options are OR'd; across categories they're AND'd.
 * Returns null when the combination can't match anything.
 */
export function buildInatParams(f: PlantFilters, lifespans?: LifespanLookup): URLSearchParams | null {
  let set: TaxonSet = { include: [PLANTAE_ID], exclude: [] };
  const extra = lifespans?.ancestors;
  const apply = (s: TaxonSet) => {
    set = intersect(set, s, extra);
  };
  if (f.forms.length) apply(union(f.forms.map(growthFormSet)));
  if (f.groups.length) apply(union(f.groups.map(groupSet)));
  const seasonTaxa = f.seasons.map(seasonSet).filter(Boolean) as TaxonSet[];
  if (seasonTaxa.length) apply(union(seasonTaxa));
  if (f.lifespans.length && lifespans) {
    const speciesIds = [...new Set(f.lifespans.flatMap((l) => lifespans.byLifespan[l] ?? []))];
    // Species carry their own ancestry, so intersecting with them keeps the
    // species that fall within the other filters.
    apply({ include: speciesIds, exclude: [] });
  }
  if (!set.include.length) return null;

  const p = new URLSearchParams();
  p.set("taxon_id", set.include.join(","));
  // Only exclusions that sit under an included taxon matter.
  const ex = set.exclude.filter((e) => set.include.some((i) => isUnder(e, i) || (extra?.get(e) ?? []).includes(i)));
  if (ex.length) p.set("without_taxon_id", ex.join(","));
  const pheno = f.seasons.map((s) => PHENOLOGY[s]).filter(Boolean) as [number, number][];
  if (pheno.length) {
    // iNaturalist takes one annotation term per query. If the user mixes
    // flower and leaf states, the flower state wins.
    const term = pheno.find(([t]) => t === 12) ?? pheno[0];
    p.set("term_id", String(term[0]));
    p.set("term_value_id", pheno.filter(([t]) => t === term[0]).map(([, v]) => v).join(","));
    p.set("month", String(f.month));
  }
  if (f.nativeOnly) {
    p.set("native", "true");
    p.set("place_id", String(US_PLACE_ID));
  }
  return p;
}

export function describeFilters(f: PlantFilters): string {
  const parts: string[] = [];
  const names = <K extends string>(opts: Option<K>[], keys: K[]) =>
    keys.map((k) => opts.find((o) => o.key === k)?.label.toLowerCase()).join(" or ");
  if (f.lifespans.length) parts.push(names(LIFESPAN_OPTIONS, f.lifespans));
  if (f.forms.length) parts.push(names(GROWTH_FORMS, f.forms));
  if (f.groups.length) parts.push(names(GROUPS_OPTIONS, f.groups));
  if (f.seasons.length) parts.push(names(SEASON_OPTIONS, f.seasons));
  return parts.length ? parts.join(" · ") : "All plants";
}
