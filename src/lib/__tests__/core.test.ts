import { describe, expect, it } from "vitest";
import TAXA_JSON from "../../data/taxa.json";
import { analyze, hexToHsl, hslToHex, rgbHueToRyb, rybHueToRgb } from "../color";
import { buildInatParams, EMPTY_FILTERS } from "../filters";
import { textureClass, phLabel } from "../soil";
import { zoneFromIndex } from "../hardiness";
import { bedPlan, subjectFromPlant } from "../design";
import { PLANTS } from "../../data/plants";

const TAXA = (TAXA_JSON as { taxa: Record<string, { id: number }> }).taxa;

describe("hardiness", () => {
  it("maps half-zone indices to USDA labels and temperature bands", () => {
    expect(zoneFromIndex(1)).toMatchObject({ label: "1a", number: 1, minF: -60, maxF: -55 });
    expect(zoneFromIndex(10)).toMatchObject({ label: "5b", number: 5, minF: -15, maxF: -10 });
    expect(zoneFromIndex(26)).toMatchObject({ label: "13b", number: 13, minF: 65 });
  });
});

describe("soil", () => {
  it("classifies the USDA texture triangle", () => {
    expect(textureClass(40, 40, 20)).toBe("Loam");
    expect(textureClass(90, 5, 5)).toBe("Sand");
    expect(textureClass(30, 35, 35)).toBe("Clay loam");
    expect(textureClass(10, 30, 60)).toBe("Clay");
  });
  it("labels pH", () => {
    expect(phLabel(5.0).toLowerCase()).toContain("acid");
    expect(phLabel(8.2).toLowerCase()).toContain("alkaline");
  });
});

describe("color", () => {
  it("round-trips hex through HSL", () => {
    for (const hex of ["#b5508f", "#ffd23f", "#2e6b3a"]) expect(hslToHex(hexToHsl(hex))).toBe(hex);
  });
  it("uses the painter's (RYB) wheel, where yellow sits opposite violet", () => {
    expect(rgbHueToRyb(60)).toBe(120); // RGB yellow -> RYB 120
    expect(rybHueToRgb(rgbHueToRyb(200))).toBeCloseTo(200);
    expect(analyze("#ffd700").family).toMatch(/yellow/);
    expect(analyze("#7b3fa0").family).toMatch(/violet/);
    expect(analyze("#ffffff").kind).toBe("white");
  });
});

describe("map filters", () => {
  it("intersects growth form with botanical group via taxonomy (trees ∩ cone-bearing = conifer genera)", () => {
    const p = buildInatParams({ ...EMPTY_FILTERS, forms: ["trees"], groups: ["cone"] })!;
    const ids = p.get("taxon_id")!.split(",").map(Number);
    expect(ids).toContain(TAXA.Pinus.id);
    expect(ids).not.toContain(TAXA.Quercus.id);
    expect(p.get("native")).toBe("true");
  });
  it("returns null when filters cannot overlap (trees that are mosses)", () => {
    expect(buildInatParams({ ...EMPTY_FILTERS, forms: ["trees"], groups: ["mosses"] })).toBeNull();
  });
  it("adds iNaturalist phenology annotations for seasonal filters", () => {
    const p = buildInatParams({ ...EMPTY_FILTERS, seasons: ["flowering"], month: 6 })!;
    expect(p.get("term_id")).toBe("12");
    expect(p.get("term_value_id")).toBe("13");
    expect(p.get("month")).toBe("6");
  });
});

describe("design", () => {
  it("builds a bed plan with odd-numbered drifts around the subject", () => {
    const subject = subjectFromPlant(PLANTS.find((p) => p.scientific === "Echinacea purpurea")!);
    const plan = bedPlan(subject, { zone: 6 }, "complementary");
    expect(plan.items.length).toBeGreaterThan(2);
    for (const i of plan.items) expect(i.count % 2).toBe(1);
  });
});
