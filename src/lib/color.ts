// Color theory for planting design.
//
// Gardeners and painters use the RYB (red-yellow-blue) wheel, where purple's
// complement is yellow and blue's is orange. We convert screen (RGB) hues to
// RYB hues before measuring harmony, so pairings match the garden-design rules
// people know (e.g. purple coneflower + black-eyed Susan).

export interface HSL {
  h: number; // 0-360 (RGB hue)
  s: number; // 0-1
  l: number; // 0-1
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}

export function hexToHsl(hex: string): HSL {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s, l };
}

export function hslToHex({ h, s, l }: HSL): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

// Piecewise-linear map between RGB hue and RYB (artist's wheel) hue.
const RGB_RYB: [number, number][] = [
  [0, 0], [30, 60], [60, 120], [120, 180], [240, 240], [285, 300], [360, 360],
];

function interp(x: number, table: [number, number][], from: 0 | 1) {
  const to = from === 0 ? 1 : 0;
  x = ((x % 360) + 360) % 360;
  for (let i = 1; i < table.length; i++) {
    const a = table[i - 1], b = table[i];
    if (x <= b[from]) return a[to] + ((x - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
  }
  return x;
}

export const rgbHueToRyb = (h: number) => interp(h, RGB_RYB, 0);
export const rybHueToRgb = (h: number) => interp(h, RGB_RYB, 1);

export type ColorKind = "chromatic" | "white" | "neutral" | "green";

export interface ColorInfo {
  hex: string;
  hsl: HSL;
  ryb: number;
  kind: ColorKind;
  family: string;
  warm: boolean;
}

const FAMILIES: [number, string][] = [
  [15, "red"], [45, "red-orange"], [75, "orange"], [105, "yellow-orange"], [135, "yellow"],
  [165, "yellow-green"], [195, "green"], [225, "blue-green"], [255, "blue"], [285, "blue-violet"],
  [315, "violet"], [345, "red-violet"], [360, "red"],
];

export function analyze(hex: string): ColorInfo {
  const hsl = hexToHsl(hex);
  const ryb = rgbHueToRyb(hsl.h);
  let kind: ColorKind = "chromatic";
  if (hsl.l > 0.88 || (hsl.s < 0.25 && hsl.l > 0.8)) kind = "white";
  else if (hsl.s < 0.18) kind = "neutral";
  else if (ryb >= 150 && ryb <= 215 && hsl.s < 0.6) kind = "green";
  const family = kind === "white" ? "white" : kind === "neutral" ? (hsl.l > 0.6 ? "silver" : "bronze") : FAMILIES.find(([max]) => ryb < max)![1];
  // Warm half of the RYB wheel: red-violet through yellow.
  const warm = ryb < 150 || ryb >= 330;
  return { hex, hsl, ryb, kind, family, warm };
}

export const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

export type SchemeKey = "complementary" | "split" | "analogous" | "triadic" | "monochromatic" | "neutral";

export interface Scheme {
  key: SchemeKey;
  name: string;
  /** Target RYB hues relative to the base color. */
  offsets: number[];
  tolerance: number;
  effect: string;
  howTo: string;
}

export const SCHEMES: Scheme[] = [
  {
    key: "complementary", name: "Complementary", offsets: [180], tolerance: 28,
    effect: "Maximum contrast and energy. Each color makes the other look more saturated.",
    howTo: "Let one color dominate (about 70/30) so the pairing reads as bold rather than busy.",
  },
  {
    key: "split", name: "Split-complementary", offsets: [150, 210], tolerance: 18,
    effect: "Strong contrast with less tension than a straight complement.",
    howTo: "Use the base color in drifts and the two partners as smaller accents, ideally at different heights.",
  },
  {
    key: "analogous", name: "Analogous", offsets: [-30, 30, -60, 60], tolerance: 18,
    effect: "Calm and cohesive: neighbors on the wheel blend into a gradient.",
    howTo: "Run the colors in sequence along a border, e.g. yellow to orange to red, and repeat the sequence.",
  },
  {
    key: "triadic", name: "Triadic", offsets: [120, 240], tolerance: 22,
    effect: "Lively and balanced; reads as playful, cottage-garden color.",
    howTo: "Soften with lots of green and a white or silver plant to keep three strong hues from competing.",
  },
  {
    key: "monochromatic", name: "Monochromatic", offsets: [0], tolerance: 18,
    effect: "Sophisticated and serene; texture and form become the stars.",
    howTo: "Mix tints and shades of one hue, then vary leaf texture and flower shape (spikes, daisies, globes).",
  },
  {
    key: "neutral", name: "White, silver & green", offsets: [], tolerance: 0,
    effect: "Neutrals rest the eye and separate colors that would otherwise clash.",
    howTo: "Use white flowers and silver foliage as 'punctuation' between bold colors and to glow at dusk.",
  },
];

/** How well `candidate` fits a scheme relative to `base` (0-1, 0 = not at all). */
export function schemeFit(base: ColorInfo, candidate: ColorInfo, scheme: Scheme): number {
  if (scheme.key === "neutral") return candidate.kind === "white" || candidate.kind === "neutral" ? 1 : 0;
  if (base.kind !== "chromatic" || candidate.kind !== "chromatic") return 0;
  if (scheme.key === "monochromatic") {
    const d = hueDistance(base.ryb, candidate.ryb);
    if (d > scheme.tolerance) return 0;
    // Reward a visible difference in lightness or saturation.
    const contrast = Math.abs(base.hsl.l - candidate.hsl.l) + Math.abs(base.hsl.s - candidate.hsl.s) * 0.5;
    return Math.max(0.3, Math.min(1, 1 - d / scheme.tolerance / 2) * Math.min(1, 0.4 + contrast * 2));
  }
  let best = 0;
  for (const off of scheme.offsets) {
    const d = hueDistance(candidate.ryb, base.ryb + off);
    if (d <= scheme.tolerance) best = Math.max(best, 1 - d / (scheme.tolerance * 1.6));
  }
  return best;
}

/** Ideal partner swatches for a scheme (for the color wheel and palette strip). */
export function schemeSwatches(base: ColorInfo, scheme: Scheme): string[] {
  if (scheme.key === "neutral") return ["#f7f5ee", "#c5c9c0", "#6f8f5a"];
  if (scheme.key === "monochromatic") {
    return [0.3, 0.45, 0.6, 0.78].map((l) => hslToHex({ h: base.hsl.h, s: Math.max(0.35, base.hsl.s), l }));
  }
  return scheme.offsets.map((o) =>
    hslToHex({ h: rybHueToRgb(base.ryb + o), s: Math.max(0.55, base.hsl.s), l: Math.min(0.6, Math.max(0.45, base.hsl.l)) }),
  );
}

export function contrastText(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#1d2a1f" : "#ffffff";
}
