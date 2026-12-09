// On-device plant identification. No API key, no server, nothing generated:
// an image-classification model (Pl@ntNet's MobileNetV4, trained on PlantCLEF
// 2024, Apache-2.0) scores the photo against 7,806 species, then we re-rank
// using two published datasets: Kew's checklist of US flora and the species
// recorded on iNaturalist near the user.
import * as ort from "onnxruntime-web/wasm";
import { lifeformFor, type Lifeform } from "./traits";
import { speciesCounts } from "./inat";


// Pl@ntNet MobileNetV4 PlantCLEF 2024 (Apache-2.0), revision 119d3f3b on Hugging Face,
// compressed from 50 MB to 15 MB by scripts/compress_model.py and served with the app.
export const MODEL_URL = "/models/plantnet-mnv4s-pc24.onnx";
export const MODEL_MB = 15;
const SIZE = 512;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const CACHE = "mg-models-v2";
// Free the space used by the earlier 50 MB model, if a visitor has it cached.
if (typeof caches !== "undefined") caches.delete("mg-models-v1").catch(() => {});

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
  /** After the location re-ranking, normalized over the candidates. */
  score: number;
  seenNearby: boolean;
  lifeform: Lifeform | null;
}

export interface IdentifyOutput {
  candidates: Candidate[];
  usedLocation: boolean;
}

export async function identify(
  file: Blob,
  opts: { nearbyPlaceId?: number; onProgress?: (stage: "download" | "run", loaded?: number, total?: number) => void } = {},
): Promise<IdentifyOutput> {
  const [session, labels] = await Promise.all([
    loadSession((l, t) => opts.onProgress?.("download", l, t)),
    loadLabels(),
  ]);
  opts.onProgress?.("run");
  const input = await toTensor(file);
  const out = await session.run({ [session.inputNames[0]]: input });
  const logits = out[session.outputNames[0]].data as Float32Array;

  // Softmax
  let max = -Infinity;
  for (const v of logits) max = Math.max(max, v);
  let sum = 0;
  const probs = new Float32Array(logits.length);
  for (let i = 0; i < logits.length; i++) sum += probs[i] = Math.exp(logits[i] - max);
  const order = Array.from(probs.keys()).sort((a, b) => probs[b] - probs[a]).slice(0, 25);

  // Species recorded near the user (county), for a location prior.
  let nearby: Set<string> | null = null;
  if (opts.nearbyPlaceId) {
    try {
      const p = new URLSearchParams({ place_id: String(opts.nearbyPlaceId), taxon_id: "47126", per_page: "500", quality_grade: "research,needs_id" });
      const res = await speciesCounts(p);
      nearby = new Set(res.results.map((r) => r.taxon.name));
    } catch {
      nearby = null;
    }
  }

  const raw = await Promise.all(
    order.map(async (i) => {
      const name = labels[i];
      const lifeform = await lifeformFor(name);
      const seenNearby = nearby?.has(name) ?? false;
      // Prior: recorded near you > known in US flora > not known in the US.
      // Absence from a well-sampled county (300+ species on record) is stronger evidence.
      const wellSampled = (nearby?.size ?? 0) >= 300;
      const prior = nearby ? (seenNearby ? 1 : lifeform ? (wellSampled ? 0.2 : 0.4) : 0.06) : lifeform ? 1 : 0.25;
      return { name, modelScore: probs[i] / sum, adjusted: (probs[i] / sum) * prior, seenNearby, lifeform };
    }),
  );
  const total = raw.reduce((a, r) => a + r.adjusted, 0) || 1;
  const candidates = raw
    .map((r) => ({ name: r.name, modelScore: r.modelScore, score: r.adjusted / total, seenNearby: r.seenNearby, lifeform: r.lifeform }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  return { candidates, usedLocation: Boolean(nearby) };
}
