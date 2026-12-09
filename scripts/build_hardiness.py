#!/usr/bin/env python3
"""
Build hardiness-zone map tiles and a compact point-lookup grid from the
PRISM / Oregon State University 2023 USDA Plant Hardiness Zone GIS grids.

Download the three grid zips from https://prism.oregonstate.edu/phzm and unzip
them into one directory, then:

    python3 scripts/build_hardiness.py <phzm_dir> public/data

Outputs
  public/data/hardiness/{z}/{x}/{y}.png   XYZ tiles (z3-z7), palette PNG
  public/data/hardiness-grid.bin           run-length grid for lat/lon lookup

The output is resampled from the source grid, so per the PRISM terms of use the
app must state that the map is NOT the official USDA Plant Hardiness Zone Map.
"""
import json, math, os, struct, sys
import numpy as np
from PIL import Image

# 26 half zones, 1a (-60..-55 F) through 13b (65..70 F). Index 0 = no data.
PALETTE = [
    "#d6d6ff", "#c4c4f2", "#ab9be6", "#8f7fd6", "#e0a3f0", "#cc85e0",
    "#a965d6", "#8a4fc7", "#3d5ad6", "#5a7ee8", "#3aa0e0", "#5cc1e8",
    "#2fae5e", "#62c46a", "#a0d468", "#c6df6e", "#e6e47a", "#f2d45c",
    "#f2b84b", "#ef9a3d", "#ea7b3a", "#e05a36", "#d8443c", "#c9304a",
    "#d9658c", "#e88fb0",
]

REGIONS = ["us", "ak", "hi"]
MIN_Z, MAX_Z = 3, 8


def read_grid(d, region):
    base = os.path.join(d, f"phzm_{region}_grid_2023", f"phzm_{region}_grid_2023")
    hdr = {}
    for line in open(base + ".hdr"):
        k, v = line.split()
        hdr[k] = v
    nrows, ncols = int(hdr["NROWS"]), int(hdr["NCOLS"])
    a = np.fromfile(base + ".bil", dtype="<f4").reshape(nrows, ncols)
    idx = np.zeros(a.shape, dtype=np.uint8)
    valid = a > -9000
    z = np.floor((a[valid] + 60.0) / 5.0).astype(np.int32) + 1
    idx[valid] = np.clip(z, 1, 26)
    return {
        "region": region,
        "idx": idx,
        "ulx": float(hdr["ULXMAP"]), "uly": float(hdr["ULYMAP"]),
        "dx": float(hdr["XDIM"]), "dy": float(hdr["YDIM"]),
        "nrows": nrows, "ncols": ncols,
    }


def sample(g, lon, lat):
    """Nearest-neighbour sample of grid g at arrays lon/lat (ULX/ULY are cell centres)."""
    lon = np.where((g["region"] == "ak") & (lon > 0), lon - 360.0, lon)
    col = np.rint((lon - g["ulx"]) / g["dx"]).astype(np.int64)
    row = np.rint((g["uly"] - lat) / g["dy"]).astype(np.int64)
    ok = (col >= 0) & (col < g["ncols"]) & (row >= 0) & (row < g["nrows"])
    out = np.zeros(lon.shape, dtype=np.uint8)
    out[ok] = g["idx"][row[ok], col[ok]]
    return out


def bounds(g):
    w = g["ulx"] - g["dx"] / 2
    n = g["uly"] + g["dy"] / 2
    return w, n - g["nrows"] * g["dy"], w + g["ncols"] * g["dx"], n


def tile_range(z, w, s, e, n):
    def tx(lon): return int(math.floor((lon + 180) / 360 * 2 ** z))
    def ty(lat):
        r = math.radians(lat)
        return int(math.floor((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2 ** z))
    xs = range(tx(w), tx(e) + 1)
    ys = range(ty(n), ty(s) + 1)
    return xs, ys


def palette_bytes():
    pal = [0, 0, 0]
    for h in PALETTE:
        pal += [int(h[i:i + 2], 16) for i in (1, 3, 5)]
    return pal + [0] * (768 - len(pal))


def build_tiles(grids, out):
    pal = palette_bytes()
    n_tiles = 0
    px = (np.arange(256) + 0.5) / 256
    for z in range(MIN_Z, MAX_Z + 1):
        todo = set()
        for g in grids:
            w, s, e, n = bounds(g)
            xs, ys = tile_range(z, w, s, e, n)
            for x in xs:
                for y in ys:
                    todo.add((x % 2 ** z, y))
        for x, y in sorted(todo):
            lon = (x + px) / 2 ** z * 360 - 180
            my = (y + px) / 2 ** z
            lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * my))))
            LON, LAT = np.meshgrid(lon, lat)
            img = np.zeros(LON.shape, dtype=np.uint8)
            for g in grids:
                v = sample(g, LON, LAT)
                img = np.where(img == 0, v, img)
            if not img.any():
                continue
            im = Image.fromarray(img, mode="P")
            im.putpalette(pal)
            im.info["transparency"] = 0
            p = os.path.join(out, "hardiness", str(z), str(x))
            os.makedirs(p, exist_ok=True)
            im.save(os.path.join(p, f"{y}.png"), optimize=True, transparency=0)
            n_tiles += 1
    return n_tiles


def build_lookup(grids, out_file, step=2):
    """Run-length encoded grid, downsampled by `step`, with a row-offset table
    so the client can decode a single row on demand.

    Layout (little endian):
      magic 'PHZ1', uint32 header_len, header JSON (utf-8),
      per region: uint32 row_offsets[nrows] (relative to region data start),
                  rows of: uint16 n_runs, then n_runs * (uint16 length, uint8 value)
    """
    header = {"regions": []}
    blobs = []
    for g in grids:
        idx = g["idx"][::step, ::step]
        nrows, ncols = idx.shape
        offsets, body = [], bytearray()
        for r in range(nrows):
            row = idx[r]
            change = np.flatnonzero(np.diff(row)) + 1
            starts = np.concatenate(([0], change))
            ends = np.concatenate((change, [ncols]))
            offsets.append(len(body))
            body += struct.pack("<H", len(starts))
            for a, b in zip(starts, ends):
                ln = int(b - a)
                while ln > 65535:
                    body += struct.pack("<HB", 65535, int(row[a]))
                    ln -= 65535
                body += struct.pack("<HB", ln, int(row[a]))
        table = struct.pack(f"<{nrows}I", *offsets)
        header["regions"].append({
            "id": g["region"], "ulx": g["ulx"], "uly": g["uly"],
            "dx": g["dx"] * step, "dy": g["dy"] * step,
            "nrows": nrows, "ncols": ncols,
            "offset": None, "bodyOffset": None,
        })
        blobs.append((table, bytes(body)))
    # Compute absolute offsets once header size is fixed.
    for _ in range(2):
        hj = json.dumps(header, separators=(",", ":")).encode()
        pos = 8 + len(hj)
        for reg, (table, body) in zip(header["regions"], blobs):
            reg["offset"] = pos
            reg["bodyOffset"] = pos + len(table)
            pos += len(table) + len(body)
    hj = json.dumps(header, separators=(",", ":")).encode()
    with open(out_file, "wb") as f:
        f.write(b"PHZ1" + struct.pack("<I", len(hj)) + hj)
        for table, body in blobs:
            f.write(table)
            f.write(body)


def main():
    src, out = sys.argv[1], sys.argv[2]
    grids = [read_grid(src, r) for r in REGIONS]
    os.makedirs(out, exist_ok=True)
    n = build_tiles(grids, out)
    build_lookup(grids, os.path.join(out, "hardiness-grid.bin"))
    print(f"wrote {n} tiles and lookup grid to {out}")


if __name__ == "__main__":
    main()
