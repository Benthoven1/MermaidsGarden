// Apply the shared plant filters to the curated library.
import { PLANTS, type Plant, type Region, growthForm, lifespan, leafHabit, botanicalGroup } from "../data/plants";
import type { PlantFilters, GrowthFormKey, GroupKey, SeasonKey } from "./filters";

const FORM_MAP: Record<GrowthFormKey, (p: Plant) => boolean> = {
  trees: (p) => growthForm(p) === "tree",
  shrubs: (p) => growthForm(p) === "shrub",
  herbs: (p) => growthForm(p) === "herb",
  graminoids: (p) => growthForm(p) === "graminoid",
  vines: (p) => growthForm(p) === "vine",
  succulents: (p) => growthForm(p) === "succulent",
};

const GROUP_MAP: Record<GroupKey, (p: Plant) => boolean> = {
  flowering: (p) => ["dicot", "monocot"].includes(botanicalGroup(p)),
  monocots: (p) => botanicalGroup(p) === "monocot",
  orchids: () => false,
  cone: (p) => botanicalGroup(p) === "conifer",
  ferns: (p) => botanicalGroup(p) === "fern",
  lycophytes: () => false,
  mosses: () => false,
};

function seasonMatch(p: Plant, s: SeasonKey, month: number): boolean {
  const leaf = leafHabit(p);
  switch (s) {
    case "flowering":
    case "budding":
      return p.show === "flowers" && p.months.includes(s === "budding" ? (month % 12) + 1 : month);
    case "fruiting": return (p.show === "berries" || p.show === "seedheads") && p.months.includes(month);
    case "fallcolor": return leaf === "deciduous" && p.colors.some((c) => /fall|russet|red|orange|copper|burgundy/i.test(c.name));
    case "leafless": return leaf === "deciduous";
    case "leafout": return leaf === "deciduous" || leaf === "herbaceous" || leaf === "ephemeral";
    case "evergreen": return leaf === "evergreen" || leaf === "semi-evergreen";
    case "deciduous": return leaf === "deciduous";
  }
}

export function plantMatches(p: Plant, f: PlantFilters, region?: Region[]): boolean {
  if (f.forms.length && !f.forms.some((k) => FORM_MAP[k](p))) return false;
  if (f.groups.length && !f.groups.some((k) => GROUP_MAP[k](p))) return false;
  if (f.lifespans.length && !f.lifespans.includes(lifespan(p))) return false;
  if (f.seasons.length && !f.seasons.some((s) => seasonMatch(p, s, f.month))) return false;
  if (f.nativeOnly && !(region ? p.native.some((r) => region.includes(r)) : p.native.length > 0)) return false;
  return true;
}

export function searchLibrary(q: string): Plant[] {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  return PLANTS.filter((p) => p.common.toLowerCase().includes(t) || p.scientific.toLowerCase().includes(t)).slice(0, 8);
}

/** Library plants that suit a spot, natives first. */
export function picksForSpot(opts: { zone?: number; ph?: number | null; region?: Region[]; filters: PlantFilters }): Plant[] {
  return PLANTS.filter((p) => {
    if (opts.zone != null && (opts.zone < p.zones[0] || opts.zone > p.zones[1])) return false;
    if (opts.ph != null && (opts.ph < p.ph[0] - 0.3 || opts.ph > p.ph[1] + 0.3)) return false;
    return plantMatches(p, opts.filters, opts.region);
  }).sort((a, b) => {
    const na = opts.region && a.native.some((r) => opts.region!.includes(r)) ? 1 : 0;
    const nb = opts.region && b.native.some((r) => opts.region!.includes(r)) ? 1 : 0;
    return nb - na || a.common.localeCompare(b.common);
  });
}
