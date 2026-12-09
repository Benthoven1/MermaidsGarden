// On-device plant identification. No API key, no server, nothing generated:
// an image-classification model (Pl@ntNet's MobileNetV4, trained on PlantCLEF
// 2024, Apache-2.0) scores the photo against 7,806 species, then we re-rank
// using two published datasets: Kew's checklist of US flora and the species
// recorded on iNaturalist in the user's county.
import * as ort from "onnxruntime-web/wasm";
import { lifeformFor, type Lifeform } from "./traits";
import { placesAt, speciesCounts } from "./inat";

// Pl@ntNet MobileNetV4 Hybrid-M PlantCLEF 2024 (Apache-2.0), revision fea9046c on
// Hugging Face, compressed from 79 MB to 30 MB by scripts/compress_model.py.
export const MODEL_URL = "/models/plantnet-mnv4hm-pc24.onnx";
export const MODEL_MB = 30;
const SIZE = 512;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const CACHE = "mg-models-v3";
// Free the space used by earlier model versions, if a visitor has them cached.
if (typeof caches !== "undefined") for (const old of ["mg-models-v1", "mg-models-v2"]) caches.delete(old).catch(() => {});
/** How many of the model's top guesses are re-ranked. */
const POOL = 25;

let sessionPromise: Promise<ort.InferenceSession> | null = null;
let labelsPromise: Promise<string[]> | null = null;

export async function modelIsCached(): Promise<boolean> {
  if (!("caches" in window)) return false;
  return Boolean(await (await caches.open(CACHE)).match(MODEL_URL));
}

async function fetchModel(onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const cache = "caches" in window ? await caches.open(CACHE) : null;
  const hit = await cache?.match(MODEL_URL);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`Couldn't download the plant model (${res.status}).`);
  const total = Number(res.headers.get("content-length")) || MODEL_MB * 1e6;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const buf = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.length;
  }
  await cache?.put(MODEL_URL, new Response(buf, { headers: { "Content-Type": "application/octet-stream" } })).catch(() => {});
  return buf.buffer;
}

function loadSession(onProgress?: (loaded: number, total: number) => void) {
  sessionPromise ??= fetchModel(onProgress).then((buf) =>
    ort.InferenceSession.create(buf, { executionProviders: ["wasm"], graphOptimizationLevel: "all" }),
  );
  sessionPromise.catch(() => (sessionPromise = null));
  return sessionPromise;
}

function loadLabels() {
  labelsPromise ??= fetch("/data/plantnet-labels.json").then((r) => r.json()).then((j: { labels: string[] }) => j.labels);
  labelsPromise.catch(() => (labelsPromise = null));
  return labelsPromise;
}

/** Resize to 512×512 RGB and normalize into a CHW float tensor, as the model was trained. */
async function toTensor(file: Blob): Promise<ort.Tensor> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const plane = SIZE * SIZE;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) {
      out[c * plane + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  return new ort.Tensor("float32", out, [1, 3, SIZE, SIZE]);
}

export interface Candidate {
  name: string;
  /** Raw model probability. */
  modelScore: number;
  /** After location re-ranking, normalized over the re-ranked pool. */
  score: number;
  /** iNaturalist records of this species in the user's county (0 if none or no location). */
  nearbyCount: number;
  seenNearby: boolean;
  lifeform: Lifeform | null;
}

export type Confidence = "very-likely" | "likely" | "possible";

/**
 * Labels calibrated on 320 iNaturalist photos of common US plants (see README):
 * a combined score of 0.85+ was right about 90% of the time, 0.6-0.85 about 70%,
 * and below that about half the time.
 */
export function confidence(score: number): Confidence {
  return score >= 0.85 ? "very-likely" : score >= 0.6 ? "likely" : "possible";
}

export interface IdentifyOutput {
  candidates: Candidate[];
  /** The county used for ranking, if any. */
  place: { id: number; name: string } | null;
  /**
   * Set when the species is uncertain but the genus is not: the top genus and
   * its share of the combined score. On the test set, a genus share of 0.7+
   * with a species score under 0.5 had the genus right every time.
   */
  genus: { name: string; share: number } | null;
}

/** The model's top guesses for one photo; re-rank them with rank(). */
export interface Classification {
  names: string[];
  probs: number[];
}

/** Run the photo model. Slow part; do it once per photo. */
export async function classify(
  file: Blob,
  onProgress?: (stage: "download" | "run", loaded?: number, total?: number) => void,
): Promise<Classification> {
  const [session, labels] = await Promise.all([
    loadSession((l, t) => onProgress?.("download", l, t)),
    loadLabels(),
  ]);
  onProgress?.("run");
  const out = await session.run({ [session.inputNames[0]]: await toTensor(file) });
  const logits = out[session.outputNames[0]].data as Float32Array;
  let max = -Infinity;
  for (const v of logits) max = Math.max(max, v);
  let sum = 0;
  const probs = new Float64Array(logits.length);
  for (let i = 0; i < logits.length; i++) sum += probs[i] = Math.exp(logits[i] - max);
  const order = Array.from(probs.keys()).sort((a, b) => probs[b] - probs[a]).slice(0, POOL);
  return { names: order.map((i) => labels[i]), probs: order.map((i) => probs[i] / sum) };
}

/**
 * Location prior. Species recorded in the county get more weight the more often
 * they are recorded; absence from a well-sampled county (300+ species) is strong
 * evidence against. With no location, plants known in the US flora are favored.
 */
export function prior(count: number, inUS: boolean, place: { wellSampled: boolean } | null): number {
  if (!place) return inUS ? 1 : 0.25;
  if (count > 0) return 0.2 + 0.8 * Math.sqrt(Math.min(count, 50) / 50);
  if (!inUS) return 0.03;
  return place.wellSampled ? 0.1 : 0.3;
}

const nearbyCache = new Map<number, Promise<Map<string, number>>>();

function countsFor(placeId: number) {
  let p = nearbyCache.get(placeId);
  if (!p) {
    const params = new URLSearchParams({ place_id: String(placeId), taxon_id: "47126", per_page: "500", quality_grade: "research,needs_id" });
    p = speciesCounts(params).then((r) => new Map(r.results.map((x) => [x.taxon.name, x.count])));
    p.catch(() => nearbyCache.delete(placeId));
    nearbyCache.set(placeId, p);
  }
  return p;
}

/** The iNaturalist county (or, failing that, state) containing a point. */
export async function countyAt(lat: number, lon: number): Promise<{ id: number; name: string } | null> {
  const places = await placesAt(lat, lon);
  const pick = places.find((p) => p.adminLevel === 20) ?? places.find((p) => p.adminLevel === 10);
  // "Story County, US, IA" -> "Story County, IA"
  return pick ? { id: pick.id, name: pick.displayName.replace(/, US(?=,|$)/, "") } : null;
}

/** Re-rank the model's guesses for a place (or none). Fast; safe to call again when a location arrives. */
export async function rank(c: Classification, place: { id: number; name: string } | null): Promise<IdentifyOutput> {
  let counts: Map<string, number> | null = null;
  if (place) {
    try {
      counts = await countsFor(place.id);
    } catch {
      counts = null;
    }
  }
  const ctx = counts ? { wellSampled: counts.size >= 300 } : null;
  const raw = await Promise.all(
    c.names.map(async (name, i) => {
      const lifeform = await lifeformFor(name);
      const nearbyCount = counts?.get(name) ?? 0;
      return { name, modelScore: c.probs[i], adjusted: c.probs[i] * prior(nearbyCount, Boolean(lifeform), ctx), nearbyCount, lifeform };
    }),
  );
  const total = raw.reduce((a, r) => a + r.adjusted, 0) || 1;
  const all = raw
    .map((r) => ({ name: r.name, modelScore: r.modelScore, score: r.adjusted / total, nearbyCount: r.nearbyCount, seenNearby: r.nearbyCount > 0, lifeform: r.lifeform }))
    .sort((a, b) => b.score - a.score);

  return { candidates: all.slice(0, 6), place: counts ? place : null, genus: genusCall(all) };
}

/** Lead with the genus when the species is uncertain (< 0.5) but the genus holds 0.7+ of the score. */
export function genusCall(ranked: { name: string; score: number }[]): { name: string; share: number } | null {
  if (!ranked.length || ranked[0].score >= 0.5) return null;
  const g = ranked[0].name.split(" ")[0];
  const share = ranked.filter((x) => x.name.split(" ")[0] === g).reduce((a, x) => a + x.score, 0);
  return share >= 0.7 ? { name: g, share } : null;
}
