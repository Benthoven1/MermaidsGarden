#!/usr/bin/env python3
"""
Shrink a Pl@ntNet MobileNetV4 PlantCLEF 2024 photo model (Apache-2.0) for
in-browser use, without changing how it computes. The app ships Hybrid-M
(79 MB -> 30 MB); Conv-S (50 MB -> 15 MB) is also supported.

- Convolution weights (the feature extractor) are stored as float16 and cast
  back to float32 when the model loads.
- The species classifier (features x 7,806 species, ~10M params: 80% of
  Conv-S) is stored as int8 with one scale per species and dequantized on load.

All math still runs in float32, so it works on every ONNX Runtime backend.
Tested on 320 iNaturalist photos of 80 common US species, the compressed
models give the same top answer as the originals on 98.8% (Hybrid-M) and
99.1% (Conv-S) of photos, with the same accuracy (see README). Quantizing
the convolutions to int8, or the classifier to int4, changed the top answer
on 12-18% of photos, so neither is used.

    pip install onnx numpy
    curl -L -o model.onnx https://huggingface.co/PlantNet/mobilenetv4-hybrid-m-plantclef2024/resolve/fea9046c9d25d1dee13c6c429560426670991352/onnx/model.onnx
    python3 scripts/compress_model.py model.onnx public/models/plantnet-mnv4hm-pc24.onnx
"""
import hashlib, sys
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

# The pinned Pl@ntNet releases this script was tested on.
SOURCES = {
    "301324bef838157b8d5b56a98ce90e1210125c3ff2a20a9ce93844e8989987a2": "mobilenetv4-hybrid-m-plantclef2024 @ fea9046c",
    "46cc7ef8d1321a2e1458bfc7e2fa07d808149a7ffc515f3ef09fbbac1d02ceeb": "mobilenetv4-conv-s-plantclef2024 @ 119d3f3b",
}


def fp16_weight(name, arr):
    t = numpy_helper.from_array(arr.astype(np.float16), name + "_f16")
    return [t], [helper.make_node("Cast", [t.name], [name], to=TensorProto.FLOAT)]


def int8_per_row(name, arr):
    scale = np.maximum(np.abs(arr).max(1), 1e-12) / 127.0
    q = np.clip(np.round(arr / scale[:, None]), -127, 127).astype(np.int8)
    q_t = numpy_helper.from_array(q, name + "_q")
    s_t = numpy_helper.from_array(scale.astype(np.float32), name + "_scale")
    z_t = numpy_helper.from_array(np.zeros(arr.shape[0], np.int8), name + "_zero")
    return [q_t, s_t, z_t], [helper.make_node("DequantizeLinear", [q_t.name, s_t.name, z_t.name], [name], axis=0)]


def main(src, dst):
    digest = hashlib.sha256(open(src, "rb").read()).hexdigest()
    if digest not in SOURCES:
        sys.exit(f"Unexpected source model (sha256 {digest}); expected one of the pinned Pl@ntNet releases.")
    print(f"source: {SOURCES[digest]}")
    model = onnx.load(src)
    g = model.graph
    inits = {i.name for i in g.initializer}
    role = {}
    for n in g.node:
        if n.op_type == "Conv" and n.input[1] in inits:
            role[n.input[1]] = "conv"
        if n.op_type == "Gemm" and n.input[1] in inits:
            assert any(a.name == "transB" and a.i == 1 for a in n.attribute), "classifier expected as [classes, features]"
            role[n.input[1]] = "head"

    keep, added, nodes = [], [], []
    for init in g.initializer:
        r = role.get(init.name)
        if r is None:
            keep.append(init)
            continue
        arr = numpy_helper.to_array(init)
        new_inits, new_nodes = fp16_weight(init.name, arr) if r == "conv" else int8_per_row(init.name, arr)
        added += new_inits
        nodes += new_nodes
    del g.initializer[:]
    g.initializer.extend(keep + added)
    original = list(g.node)
    del g.node[:]
    g.node.extend(nodes + original)
    onnx.checker.check_model(model)
    onnx.save(model, dst)
    print(f"{dst}: {sum(1 for r in role.values() if r == 'conv')} conv weights -> fp16, classifier -> int8")


if __name__ == "__main__":
    main(*sys.argv[1:3])
