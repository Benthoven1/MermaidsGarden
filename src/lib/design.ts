// Companion planting and bed-layout engine.
import {
  PLANTS, type Plant, type Region, type Sun, type Swatch, type Water, growthForm, leafHabit,
} from "../data/plants";
import { analyze, schemeFit, SCHEMES, type ColorInfo, type Scheme, type SchemeKey } from "./color";

/** Anything we can design around: a library plant, or a plant identified from a photo. */
export interface DesignSubject {
  name: string;
  scientific?: string;
  plantId?: string;
  colors: Swatch[];
  months: number[];
  sun: Sun[];
  water: Water;
  zones: [number, number];
  ph: [number, number];
  height: [number, number];
  spread: [number, number];
  woody: boolean;
}

export interface DesignContext {
  zone?: number;
  region?: Region[];
  soilPh?: number;
  nativeOnly?: boolean;
}

export function subjectFromPlant(p: Plant): DesignSubject {
  const f = growthForm(p);
  return {
    name: p.common, scientific: p.scientific, plantId: p.id, colors: p.colors, months: p.months, sun: p.sun,
    water: p.water, zones: p.zones, ph: p.ph, height: p.height, spread: p.spread, woody: f === "tree" || f === "shrub",
  };
}

const WATER_N: Record<Water, number> = { low: 0, medium: 1, high: 2 };
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthRange(months: number[]): string {
  if (!months.length) return "";
  if (months.length === 12) return "year-round";
  const sorted = [...months].sort((a, b) => a - b);
  // Handle ranges that wrap the new year (e.g. Nov-Feb).
  let start = 0;
  for (let i = 0; i < sorted.length; i++) {
    const prev = sorted[(i - 1 + sorted.length) % sorted.length];
    if ((sorted[i] - prev + 12) % 12 !== 1) { start = i; break; }
  }
  const ordered = [...sorted.slice(start), ...sorted.slice(0, start)];
  return ordered.length === 1 ? MONTH[ordered[0] - 1] : `${MONTH[ordered[0] - 1]}–${MONTH[ordered[ordered.length - 1] - 1]}`;
}

const overlap = (a: [number, number], b: [number, number]) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);

export interface Fit {
  ok: boolean;
  /** 0-1 */
  score: number;
  reasons: string[];
  warnings: string[];
  sharedMonths: number[];
}

/** Can these two grow in the same bed? */
export function growingFit(s: DesignSubject, p: Plant, ctx: DesignContext): Fit {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const sun = s.sun.filter((x) => p.sun.includes(x));
  if (!sun.length) return { ok: false, score: 0, reasons, warnings, sharedMonths: [] };
  if (ctx.zone != null) {
    if (ctx.zone < p.zones[0] || ctx.zone > p.zones[1]) return { ok: false, score: 0, reasons, warnings, sharedMonths: [] };
  } else if (overlap(s.zones, p.zones) < 0) {
    return { ok: false, score: 0, reasons, warnings, sharedMonths: [] };
  }
  const wd = Math.abs(WATER_N[s.water] - WATER_N[p.water]);
  if (wd > 1) return { ok: false, score: 0, reasons, warnings, sharedMonths: [] };
  if (ctx.nativeOnly && ctx.region && !p.native.some((r) => ctx.region!.includes(r))) {
    return { ok: false, score: 0, reasons, warnings, sharedMonths: [] };
  }
  let score = 0.4;
  reasons.push(`both take ${sun.map((x) => (x === "full" ? "full sun" : x === "part" ? "part shade" : "shade")).join(" or ")}`);
  if (wd === 0) { score += 0.2; reasons.push(`same water needs (${p.water})`); }
  else { score += 0.08; warnings.push(`water needs differ (${s.water} vs ${p.water}); group them at the transition`); }
  const phOverlap = overlap(s.ph, p.ph);
  if (phOverlap >= 0.5) score += 0.15;
  else warnings.push(`pH preferences barely overlap (${s.ph.join("–")} vs ${p.ph.join("–")})`);
  if (ctx.soilPh != null && (ctx.soilPh < p.ph[0] - 0.3 || ctx.soilPh > p.ph[1] + 0.3)) {
    score -= 0.1;
    warnings.push(`your soil pH (${ctx.soilPh.toFixed(1)}) is outside its range`);
  }
  if (ctx.region && p.native.some((r) => ctx.region!.includes(r))) {
    score += 0.15;
    reasons.push("native to your region");
  }
  const sharedMonths = s.months.filter((m) => p.months.includes(m));
  return { ok: true, score: Math.max(0, Math.min(1, score)), reasons, warnings, sharedMonths };
}

export interface Companion {
  plant: Plant;
  scheme: SchemeKey;
  colorFit: number;
  fit: Fit;
  score: number;
  baseColor: Swatch;
  partnerColor: Swatch;
  why: string;
}

function bestColorPair(subject: DesignSubject, p: Plant, scheme: Scheme) {
  let best = { fit: 0, base: subject.colors[0], partner: p.colors[0] };
  for (const b of subject.colors) {
    const bi = analyze(b.hex);
    for (const c of p.colors) {
      const f = schemeFit(bi, analyze(c.hex), scheme);
      if (f > best.fit) best = { fit: f, base: b, partner: c };
    }
  }
  return best;
}

export function companions(subject: DesignSubject, ctx: DesignContext, scheme: SchemeKey, limit = 8): Companion[] {
  const sch = SCHEMES.find((s) => s.key === scheme)!;
  const out: Companion[] = [];
  for (const p of PLANTS) {
    if (p.id === subject.plantId) continue;
    const fit = growingFit(subject, p, ctx);
    if (!fit.ok) continue;
    const pair = bestColorPair(subject, p, sch);
    if (pair.fit <= 0) continue;
    const together = fit.sharedMonths.length > 0;
    const score = pair.fit * 0.45 + fit.score * 0.35 + (together ? 0.2 : 0);
    const when = together
      ? `in color together ${monthRange(fit.sharedMonths)}`
      : `peaks ${monthRange(p.months)} (succession, not side by side)`;
    out.push({
      plant: p, scheme, colorFit: pair.fit, fit, score, baseColor: pair.base, partnerColor: pair.partner,
      why: `${cap(pair.partner.name)} with ${pair.base.name}; ${when}; ${fit.reasons.join(", ")}.`,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type Layer = "structure" | "back" | "middle" | "front";

export const LAYER_INFO: Record<Layer, { name: string; desc: string }> = {
  structure: { name: "Structure", desc: "Trees and shrubs that hold the bed together year-round" },
  back: { name: "Back", desc: "Tall perennials and grasses, 3½ ft and up" },
  middle: { name: "Middle", desc: "The main show, 1½–3½ ft" },
  front: { name: "Front edge", desc: "Low plants under 1½ ft that frame the bed" },
};

export function layerFor(height: [number, number], woody: boolean): Layer {
  const h = (height[0] + height[1]) / 2;
  if (woody && h > 4) return "structure";
  if (h >= 3.5) return "back";
  if (h >= 1.5) return "middle";
  return "front";
}

export interface PlanItem {
  layer: Layer;
  name: string;
  plantId?: string;
  color: string;
  colorName: string;
  months: number[];
  count: number;
  spacingIn: number;
  role: string;
  isSubject?: boolean;
}

export interface BedPlan {
  scheme: Scheme;
  items: PlanItem[];
  bloomGaps: string[];
}

/** Choose the scheme with the strongest set of companions. */
export function bestScheme(subject: DesignSubject, ctx: DesignContext): SchemeKey {
  const base = analyze(subject.colors[0]?.hex ?? "#7a9a4b");
  let best: { key: SchemeKey; score: number } = { key: "neutral", score: -1 };
  for (const s of SCHEMES) {
    if (s.key === "neutral") continue;
    if (base.kind !== "chromatic") break;
    const c = companions(subject, ctx, s.key, 5);
    const score = c.slice(0, 4).reduce((a, x) => a + x.score, 0);
    if (score > best.score) best = { key: s.key, score };
  }
  return best.key;
}

function plantCount(spread: [number, number], layer: Layer, bedLengthFt: number) {
  const s = Math.max(0.75, (spread[0] + spread[1]) / 2);
  if (layer === "structure") return 1;
  // A drift that covers roughly a fifth of the bed length, in odd numbers.
  const n = Math.max(1, Math.round((bedLengthFt / 5) / s));
  return n % 2 === 0 ? n + 1 : n;
}

/** Compose a layered planting plan around the subject plant. */
export function bedPlan(subject: DesignSubject, ctx: DesignContext, scheme: SchemeKey, bedLengthFt = 12): BedPlan {
  const sch = SCHEMES.find((s) => s.key === scheme)!;
  const picks = new Map<string, PlanItem>();
  const used = new Set<string>([subject.plantId ?? ""]);
  const subjectLayer = layerFor(subject.height, subject.woody);
  const items: PlanItem[] = [{
    layer: subjectLayer, name: subject.name, plantId: subject.plantId,
    color: subject.colors[0]?.hex ?? "#7a9a4b", colorName: subject.colors[0]?.name ?? "",
    months: subject.months, count: plantCount(subject.spread, subjectLayer, bedLengthFt),
    spacingIn: Math.round(((subject.spread[0] + subject.spread[1]) / 2) * 12), role: "Your plant", isSubject: true,
  }];

  const add = (c: Companion, role: string) => {
    const p = c.plant;
    const layer = layerFor(p.height, growthForm(p) === "tree" || growthForm(p) === "shrub");
    if (used.has(p.id)) return false;
    used.add(p.id);
    const item: PlanItem = {
      layer, name: p.common, plantId: p.id, color: c.partnerColor.hex, colorName: c.partnerColor.name,
      months: p.months, count: plantCount(p.spread, layer, bedLengthFt),
      spacingIn: Math.round(((p.spread[0] + p.spread[1]) / 2) * 12), role,
    };
    items.push(item);
    picks.set(p.id, item);
    return true;
  };

  const schemeMates = companions(subject, ctx, scheme, 30);
  const neutrals = companions(subject, ctx, "neutral", 20);
  const fillLayer = (layer: Layer, n: number, pool: Companion[], role: string) => {
    let added = 0;
    for (const c of pool) {
      if (added >= n) break;
      const woody = growthForm(c.plant) === "tree" || growthForm(c.plant) === "shrub";
      if (layerFor(c.plant.height, woody) !== layer) continue;
      if (add(c, role)) added++;
    }
    return added;
  };

  for (const layer of ["back", "middle", "front"] as Layer[]) {
    const want = layer === subjectLayer ? 1 : 2;
    const got = fillLayer(layer, want, schemeMates, `${sch.name} partner`);
    if (got < want) fillLayer(layer, want - got, neutrals, "Neutral foil");
  }

  // Structure: an evergreen or a shrub that suits the bed, chosen for conditions rather than color.
  const structurePool = PLANTS.filter((p) => {
    const f = growthForm(p);
    return (f === "shrub" || f === "tree") && !used.has(p.id) && growingFit(subject, p, ctx).ok && layerFor(p.height, true) === "structure";
  }).sort((a, b) => {
    const ev = (p: Plant) => (leafHabit(p) === "evergreen" ? 0.3 : 0);
    return growingFit(subject, b, ctx).score + ev(b) - (growingFit(subject, a, ctx).score + ev(a));
  });
  if (structurePool[0]) {
    const p = structurePool[0];
    add({ plant: p, scheme: "neutral", colorFit: 0, fit: growingFit(subject, p, ctx), score: 0, baseColor: subject.colors[0], partnerColor: p.colors[0], why: "" },
      leafHabit(p) === "evergreen" ? "Evergreen backbone" : "Shrub backbone");
  }

  // Fill seasonal gaps (spring, summer, fall) with any compatible plant whose color is harmonious or neutral.
  const seasons: [string, number[]][] = [["spring", [3, 4, 5]], ["summer", [6, 7, 8]], ["fall", [9, 10, 11]]];
  const gaps: string[] = [];
  for (const [name, months] of seasons) {
    if (items.some((i) => i.months.some((m) => months.includes(m)))) continue;
    const pool = [...schemeMates, ...neutrals, ...companions(subject, ctx, "analogous", 20), ...companions(subject, ctx, "monochromatic", 20)]
      .filter((c) => c.plant.months.some((m) => months.includes(m)));
    const c = pool.find((x) => !used.has(x.plant.id));
    if (c) add(c, `Fills the ${name} gap`);
    else gaps.push(name);
  }

  const order: Layer[] = ["structure", "back", "middle", "front"];
  items.sort((a, b) => order.indexOf(a.layer) - order.indexOf(b.layer));
  return { scheme: sch, items, bloomGaps: gaps };
}

/** Plain-language landscaping guidance for the subject plant. */
export function designTips(subject: DesignSubject, info: ColorInfo): string[] {
  const tips: string[] = [];
  const layer = layerFor(subject.height, subject.woody);
  const avgSpread = (subject.spread[0] + subject.spread[1]) / 2;
  const spacing = Math.round(avgSpread * 12);
  if (layer === "structure") {
    tips.push(`At ${subject.height[0]}–${subject.height[1]} ft this is a structural plant: site it first, then layer perennials in front of it. Allow ${Math.round(avgSpread)} ft for its mature spread.`);
  } else {
    tips.push(`Plant it in the ${LAYER_INFO[layer].name.toLowerCase()} layer (${LAYER_INFO[layer].desc.toLowerCase()}), about ${spacing} in. apart, in groups of 3, 5 or 7. Odd-numbered drifts look natural; singles look spotty.`);
    tips.push("Repeat the same drift two or three times along the bed; repetition is what makes a planting look designed.");
  }
  if (info.kind === "chromatic") {
    tips.push(info.warm
      ? `${cap(info.family)} is a warm color: it advances and reads from a distance. Use it as a focal point or at the far end of a view to pull the eye through the garden.`
      : `${cap(info.family)} is a cool color: it recedes, making a small garden feel larger. Place it near where you sit, or pair it with a warm accent so it doesn't fade into the green.`);
    if (info.hsl.l < 0.35) tips.push("Dark flowers disappear in shade and at dusk; set them against a lighter backdrop such as silver foliage or a pale wall.");
    if (info.hsl.s > 0.7 && info.hsl.l > 0.4 && info.hsl.l < 0.65) tips.push("This is a saturated color. A 'rest' of white flowers or green foliage between it and other bright colors keeps the bed from feeling chaotic.");
  } else if (info.kind === "white") {
    tips.push("White flowers glow at dusk (a 'moon garden' plant) and act as a buffer between colors that would otherwise clash.");
  } else {
    tips.push("Grown for foliage and texture: contrast it with plants of a different leaf size or shape so it stands out.");
  }
  if (subject.months.length && subject.months.length < 12) {
    tips.push(`Its main show is ${monthRange(subject.months)}. Pair it with plants that peak before and after so the bed always has something happening.`);
  }
  return tips;
}
