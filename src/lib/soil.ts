// Soil at a point from the USDA-NRCS Soil Data Access service (SSURGO).

export interface SoilComponent {
  name: string;
  percent: number;
  drainage: string | null;
  hydrologicGroup: string | null;
  order: string | null;
  ph: number | null;
  organicMatter: number | null;
  sand: number | null;
  silt: number | null;
  clay: number | null;
  texture: string | null;
}

export interface SoilReport {
  mapUnit: string;
  mukey: string;
  components: SoilComponent[];
}

const num = (v: string | null) => (v == null || v === "" ? null : Number(v));

/** USDA soil texture class from sand/silt/clay percentages. */
export function textureClass(sand: number, silt: number, clay: number): string {
  if (silt + 1.5 * clay < 15) return "Sand";
  if (silt + 1.5 * clay >= 15 && silt + 2 * clay < 30) return "Loamy sand";
  if ((clay >= 7 && clay < 20 && sand > 52 && silt + 2 * clay >= 30) || (clay < 7 && silt < 50 && silt + 2 * clay >= 30)) return "Sandy loam";
  if (clay >= 7 && clay < 27 && silt >= 28 && silt < 50 && sand <= 52) return "Loam";
  if ((silt >= 50 && clay >= 12 && clay < 27) || (silt >= 50 && silt < 80 && clay < 12)) return "Silt loam";
  if (silt >= 80 && clay < 12) return "Silt";
  if (clay >= 20 && clay < 35 && silt < 28 && sand > 45) return "Sandy clay loam";
  if (clay >= 27 && clay < 40 && sand > 20 && sand <= 45) return "Clay loam";
  if (clay >= 27 && clay < 40 && sand <= 20) return "Silty clay loam";
  if (clay >= 35 && sand > 45) return "Sandy clay";
  if (clay >= 40 && silt >= 40) return "Silty clay";
  return "Clay";
}

/** Map a texture class onto the coarse categories used by the plant library. */
export function textureCategory(texture: string | null): "clay" | "loam" | "sand" | null {
  if (!texture) return null;
  const t = texture.toLowerCase();
  if (t.includes("clay") && !t.includes("loam")) return "clay";
  if (t === "clay loam" || t === "silty clay loam" || t === "sandy clay loam") return "clay";
  if (t.includes("sand") && !t.includes("clay")) return "sand";
  return "loam";
}

export function phLabel(ph: number): string {
  if (ph < 4.5) return "extremely acidic";
  if (ph < 5.5) return "strongly acidic";
  if (ph < 6.5) return "moderately acidic";
  if (ph < 7.3) return "neutral";
  if (ph < 7.9) return "slightly alkaline";
  if (ph < 8.5) return "moderately alkaline";
  return "strongly alkaline";
}

export async function soilAt(lat: number, lon: number, signal?: AbortSignal): Promise<SoilReport | null> {
  const query = `
    SELECT TOP 5 mu.mukey, mu.muname, c.compname, c.comppct_r, c.drainagecl, c.hydgrp, c.taxorder,
      ch.ph1to1h2o_r, ch.om_r, ch.sandtotal_r, ch.silttotal_r, ch.claytotal_r
    FROM mapunit mu
    INNER JOIN component c ON c.mukey = mu.mukey
    LEFT JOIN chorizon ch ON ch.cokey = c.cokey AND ch.hzdept_r = 0
    WHERE mu.mukey IN (SELECT * FROM SDA_Get_Mukey_from_intersection_with_WktWgs84('point(${lon.toFixed(6)} ${lat.toFixed(6)})'))
    ORDER BY c.comppct_r DESC`;
  const res = await fetch("https://SDMDataAccess.sc.egov.usda.gov/Tabular/post.rest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format: "JSON+COLUMNNAME", query }),
    signal,
  });
  if (!res.ok) throw new Error(`Soil service error ${res.status}`);
  const json = (await res.json()) as { Table?: (string | null)[][] };
  const rows = json.Table?.slice(1) ?? [];
  if (!rows.length) return null;
  const components = rows.map((r) => {
    const sand = num(r[9]), silt = num(r[10]), clay = num(r[11]);
    return {
      name: r[2] ?? "Unnamed",
      percent: num(r[3]) ?? 0,
      drainage: r[4],
      hydrologicGroup: r[5],
      order: r[6],
      ph: num(r[7]),
      organicMatter: num(r[8]),
      sand, silt, clay,
      texture: sand != null && silt != null && clay != null ? textureClass(sand, silt, clay) : null,
    };
  });
  return { mapUnit: rows[0][1] ?? "", mukey: rows[0][0] ?? "", components };
}
