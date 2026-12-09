#!/usr/bin/env python3
"""
Score ONNX photo models on the test set from fetch_eval_photos.py, both on the
raw model output and through the app's ranking (src/lib/identify.ts):
US-flora ranking with no location, and county ranking when county.json from
fetch_eval_counties.py is present. The first model is the reference for
"same #1".

    pip install onnxruntime numpy pillow
    python3 scripts/eval_photo_model.py eval/photos public/data/plantnet-labels.json public/data/lifeforms.json \\
        public/models/plantnet-mnv4hm-pc24.onnx [other.onnx ...]

Preprocessing matches the app and Pl@ntNet's reference code: bicubic resize to
512x512, ImageNet mean/std, CHW float32.
"""
import json, os, sys, time
import numpy as np, onnxruntime as ort
from PIL import Image

photos, labels_path, lifeforms_path, *models = sys.argv[1:]
labels = json.load(open(labels_path))["labels"]
index = {l: i for i, l in enumerate(labels)}
in_us = np.array([l in json.load(open(lifeforms_path))["species"] for l in labels])
genus = np.array([l.split()[0] for l in labels])
county_file = os.path.join(photos, "county.json")
if os.path.exists(county_file):
    cj = json.load(open(county_file)); manifest, counties = cj["manifest"], cj["counties"]
else:
    manifest, counties = json.load(open(os.path.join(photos, "manifest.json"))), None
MEAN = np.array([0.485, 0.456, 0.406], np.float32)[:, None, None]
STD = np.array([0.229, 0.224, 0.225], np.float32)[:, None, None]
y = np.array([index[m["species"]] for m in manifest])


def load(m, size):
    im = Image.open(os.path.join(photos, m["file"])).convert("RGB").resize((size, size), Image.BICUBIC)
    return ((np.asarray(im, np.float32).transpose(2, 0, 1) / 255.0) - MEAN) / STD


def prior(count, us, place):  # mirrors prior() in src/lib/identify.ts
    if place is None: return 1.0 if us else 0.25
    if count > 0: return 0.2 + 0.8 * (min(count, 50) / 50) ** 0.5
    if not us: return 0.03
    return 0.1 if place["well_sampled"] else 0.3


def ranked(p, i, use_county):
    top = np.argsort(-p)[:25]
    place, c = None, {}
    if use_county and manifest[i].get("county") is not None:
        c = dict(counties.get(str(manifest[i]["county"]), {}))
        # The test photo is itself a record in its county: don't count it.
        if manifest[i]["species"] in c: c[manifest[i]["species"]] -= 1
        place = {"well_sampled": sum(1 for v in c.values() if v > 0) >= 300}
    s = np.array([p[t] * prior(c.get(labels[t], 0), in_us[t], place) for t in top])
    return top[np.argsort(-s)]


modes = [("model only", None), ("app, no location", False)] + ([("app, county", True)] if counties else [])
ref_top = None
print(f"{len(y)} photos, {len(set(y))} species")
print(f"{'model':32} {'MB':>5} {'ms':>4} {'ranking':17} {'#1':>6} {'top 6':>6} {'genus':>6} {'same #1':>8}")
for path in models:
    s = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
    size = s.get_inputs()[0].shape[-1] if isinstance(s.get_inputs()[0].shape[-1], int) else 512
    t0 = time.time()
    logits = np.stack([s.run(None, {s.get_inputs()[0].name: load(m, size)[None]})[0][0] for m in manifest])
    ms = (time.time() - t0) / len(y) * 1000
    P = np.exp(logits - logits.max(1, keepdims=True)); P /= P.sum(1, keepdims=True)
    if ref_top is None: ref_top = P.argmax(1)
    for label, use_county in modes:
        orders = [np.argsort(-p)[:25] if use_county is None else ranked(p, i, use_county) for i, p in enumerate(P)]
        t1 = np.mean([o[0] == t for o, t in zip(orders, y)])
        t6 = np.mean([t in o[:6] for o, t in zip(orders, y)])
        g1 = np.mean([genus[o[0]] == genus[t] for o, t in zip(orders, y)])
        same = np.mean(P.argmax(1) == ref_top)
        print(f"{os.path.basename(path):32} {os.path.getsize(path) / 1e6:5.1f} {ms:4.0f} {label:17} {t1:6.1%} {t6:6.1%} {g1:6.1%} {same:8.1%}")
