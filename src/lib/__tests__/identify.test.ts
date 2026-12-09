import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gpsFromJpeg } from "../exif";
import { confidence, genusCall, prior } from "../identify";

const fixture = (name: string) => {
  const b = readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

describe("photo GPS", () => {
  it("reads latitude and longitude from EXIF, with hemisphere signs", () => {
    const p = gpsFromJpeg(fixture("gps.jpg"))!;
    expect(p.lat).toBeCloseTo(42.03, 2);
    expect(p.lon).toBeCloseTo(-93.62, 2);
  });
  it("returns null without GPS or for non-JPEG data", () => {
    expect(gpsFromJpeg(fixture("nogps.jpg"))).toBeNull();
    expect(gpsFromJpeg(new Uint8Array([1, 2, 3, 4]).buffer)).toBeNull();
  });
});

describe("location ranking", () => {
  const county = { wellSampled: true };
  it("favors species recorded often in the county", () => {
    expect(prior(50, true, county)).toBeCloseTo(1);
    expect(prior(200, true, county)).toBeCloseTo(1);
    expect(prior(1, true, county)).toBeGreaterThan(prior(0, true, county));
    expect(prior(10, true, county)).toBeGreaterThan(prior(1, true, county));
  });
  it("treats absence from a well-sampled county as stronger evidence", () => {
    expect(prior(0, true, { wellSampled: true })).toBeLessThan(prior(0, true, { wellSampled: false }));
    expect(prior(0, false, county)).toBeLessThan(prior(0, true, county));
  });
  it("falls back to US-flora ranking with no location", () => {
    expect(prior(0, true, null)).toBe(1);
    expect(prior(0, false, null)).toBe(0.25);
  });
  it("labels calibrated confidence bands", () => {
    expect(confidence(0.92)).toBe("very-likely");
    expect(confidence(0.7)).toBe("likely");
    expect(confidence(0.4)).toBe("possible");
  });
  it("leads with the genus only when the species is uncertain and the genus is not", () => {
    const rudbeckias = [{ name: "Rudbeckia amplexicaulis", score: 0.43 }, { name: "Rudbeckia hirta", score: 0.35 }, { name: "Helianthus annuus", score: 0.1 }];
    expect(genusCall(rudbeckias)).toMatchObject({ name: "Rudbeckia" });
    expect(genusCall(rudbeckias)!.share).toBeCloseTo(0.78);
    expect(genusCall([{ name: "Echinacea purpurea", score: 0.97 }])).toBeNull();
    expect(genusCall([{ name: "Rudbeckia hirta", score: 0.4 }, { name: "Helianthus annuus", score: 0.35 }])).toBeNull();
  });
});
