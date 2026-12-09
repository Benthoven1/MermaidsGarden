// USDA plant hardiness zone lookup from the run-length grid built by
// scripts/build_hardiness.py (2023 PRISM/OSU data, resampled to ~1.8 km).

export const ZONE_COLORS = [
  "#d6d6ff", "#c4c4f2", "#ab9be6", "#8f7fd6", "#e0a3f0", "#cc85e0",
  "#a965d6", "#8a4fc7", "#3d5ad6", "#5a7ee8", "#3aa0e0", "#5cc1e8",
  "#2fae5e", "#62c46a", "#a0d468", "#c6df6e", "#e6e47a", "#f2d45c",
  "#f2b84b", "#ef9a3d", "#ea7b3a", "#e05a36", "#d8443c", "#c9304a",
  "#d9658c", "#e88fb0",
];

export interface Zone {
  /** e.g. "6b" */
  label: string;
  /** whole zone number 1-13 */
  number: number;
  /** 1-26 half-zone index */
  index: number;
  minF: number;
  maxF: number;
  color: string;
}

export function zoneFromIndex(index: number): Zone {
  const number = Math.floor((index - 1) / 2) + 1;
  const half = index % 2 === 1 ? "a" : "b";
  const minF = -60 + (index - 1) * 5;
  return { label: `${number}${half}`, number, index, minF, maxF: minF + 5, color: ZONE_COLORS[index - 1] };
}

export const ALL_ZONES = Array.from({ length: 26 }, (_, i) => zoneFromIndex(i + 1));

export const fToC = (f: number) => Math.round(((f - 32) * 5) / 9);

interface Region {
  id: string;
  ulx: number;
  uly: number;
  dx: number;
  dy: number;
  nrows: number;
  ncols: number;
  offset: number;
  bodyOffset: number;
}

let gridPromise: Promise<{ view: DataView; regions: Region[] }> | null = null;

function loadGrid() {
  gridPromise ??= fetch("/data/hardiness-grid.bin")
    .then((r) => {
      if (!r.ok) throw new Error("Hardiness grid unavailable");
      return r.arrayBuffer();
    })
    .then((buf) => {
      const view = new DataView(buf);
      const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
      if (magic !== "PHZ1") throw new Error("Bad hardiness grid");
      const len = view.getUint32(4, true);
      const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
      return { view, regions: header.regions as Region[] };
    });
  gridPromise.catch(() => (gridPromise = null));
  return gridPromise;
}

function sample(view: DataView, r: Region, lat: number, lon: number): number {
  if (r.id === "ak" && lon > 0) lon -= 360;
  const col = Math.round((lon - r.ulx) / r.dx);
  const row = Math.round((r.uly - lat) / r.dy);
  if (row < 0 || row >= r.nrows || col < 0 || col >= r.ncols) return 0;
  let pos = r.bodyOffset + view.getUint32(r.offset + row * 4, true);
  const runs = view.getUint16(pos, true);
  pos += 2;
  let c = 0;
  for (let i = 0; i < runs; i++) {
    const n = view.getUint16(pos, true);
    const v = view.getUint8(pos + 2);
    pos += 3;
    if (col < c + n) return v;
    c += n;
  }
  return 0;
}

/** Hardiness zone at a point, or null outside the mapped US (or over water). */
export async function zoneAt(lat: number, lon: number): Promise<Zone | null> {
  const { view, regions } = await loadGrid();
  for (const r of regions) {
    const v = sample(view, r, lat, lon);
    if (v) return zoneFromIndex(v);
  }
  return null;
}

/** Last spring / first fall frost, rough guide by whole zone (NOAA climate normals vary locally). */
export const FROST_DATES: Record<number, [string, string]> = {
  1: ["early Jun", "early Jul"], 2: ["late May", "late Aug"], 3: ["mid May", "mid Sep"],
  4: ["early May", "late Sep"], 5: ["late Apr", "mid Oct"], 6: ["mid Apr", "late Oct"],
  7: ["early Apr", "early Nov"], 8: ["late Mar", "mid Nov"], 9: ["mid Feb", "early Dec"],
  10: ["late Jan", "mid Dec"], 11: ["frost-free", "frost-free"], 12: ["frost-free", "frost-free"], 13: ["frost-free", "frost-free"],
};

/**
 * The zones a map view spans: samples an n×n grid across the bounds and counts each half-zone.
 * Cheap (the grid is local), so it can run on every map move.
 */
export async function zonesIn(b: { north: number; south: number; east: number; west: number }, n = 9): Promise<Map<number, number>> {
  const { view, regions } = await loadGrid();
  const counts = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const lat = b.south + ((b.north - b.south) * (i + 0.5)) / n;
      const lon = b.west + ((b.east - b.west) * (j + 0.5)) / n;
      for (const r of regions) {
        const v = sample(view, r, lat, lon);
        if (v) {
          counts.set(v, (counts.get(v) ?? 0) + 1);
          break;
        }
      }
    }
  }
  return counts;
}
