#!/usr/bin/env python3
"""
Score one or more ONNX photo models on the test set from fetch_eval_photos.py.
The first model is the reference for the "same #1" column.

    pip install onnxruntime numpy pillow
    python3 scripts/eval_photo_model.py eval/photos public/data/plantnet-labels.json original.onnx public/models/plantnet-mnv4s-pc24.onnx

Preprocessing matches the app and Pl@ntNet's reference code: bicubic resize to
512x512, ImageNet mean/std, CHW float32.
"""
import json, os, sys, time
import numpy as np, onnxruntime as ort
from PIL import Image

photos, labels_path, *models = sys.argv[1:]
labels = json.load(open(labels_path))["labels"]
index = {l: i for i, l in enumerate(labels)}
manifest = json.load(open(os.path.join(photos, "manifest.json")))
MEAN = np.array([0.485, 0.456, 0.406], np.float32)[:, None, None]
STD = np.array([0.229, 0.224, 0.225], np.float32)[:, None, None]
X = [((np.asarray(Image.open(os.path.join(photos, m["file"])).convert("RGB").resize((512, 512), Image.BICUBIC), np.float32)
       .transpose(2, 0, 1) / 255.0) - MEAN) / STD for m in manifest]
y = np.array([index[m["species"]] for m in manifest])

ref_top = None
print(f"{len(X)} photos, {len(set(y))} species")
print(f"{'model':40} {'MB':>6} {'top-1':>6} {'top-5':>6} {'same #1':>8} {'ms':>5}")
for path in models:
    s = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
    t0 = time.time()
    logits = np.stack([s.run(None, {s.get_inputs()[0].name: x[None]})[0][0] for x in X])
    ms = (time.time() - t0) / len(X) * 1000
    top5 = np.argsort(-logits, 1)[:, :5]
    if ref_top is None:
        ref_top = top5[:, 0]
    print(f"{os.path.basename(path):40} {os.path.getsize(path) / 1e6:6.1f} {(top5[:, 0] == y).mean():6.1%} "
          f"{(top5 == y[:, None]).any(1).mean():6.1%} {(top5[:, 0] == ref_top).mean():8.1%} {ms:5.0f}")
