// iNaturalist: native species near a place, taxon details and map tiles.
const API = "https://api.inaturalist.org/v1";

export interface InatTaxon {
  id: number;
  name: string;
  commonName?: string;
  rank: string;
  photo?: string;
  photoLarge?: string;
  photoAttribution?: string;
  wikipediaUrl?: string;
  ancestorIds: number[];
  iconic?: string;
}

export interface SpeciesCount {
  count: number;
  taxon: InatTaxon;
}

interface RawTaxon {
  id: number;
  name: string;
  preferred_common_name?: string;
  rank: string;
  ancestor_ids?: number[];
  iconic_taxon_name?: string;
  wikipedia_url?: string;
  default_photo?: { square_url?: string; medium_url?: string; attribution?: string };
}

const toTaxon = (t: RawTaxon): InatTaxon => ({
  id: t.id,
  name: t.name,
  commonName: t.preferred_common_name,
  rank: t.rank,
  photo: t.default_photo?.square_url,
  photoLarge: t.default_photo?.medium_url,
  photoAttribution: t.default_photo?.attribution,
  wikipediaUrl: t.wikipedia_url,
  ancestorIds: t.ancestor_ids ?? [],
  iconic: t.iconic_taxon_name,
});

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API}${path}`, { signal });
  if (!res.ok) throw new Error(`iNaturalist error ${res.status}`);
  return res.json() as Promise<T>;
}

export interface InatPlace {
  id: number;
  name: string;
  /** e.g. "Story County, US, IA" */
  displayName: string;
  adminLevel: number | null;
}

/** Smallest standard place (county, then state) containing the point. */
export async function placesAt(lat: number, lon: number, signal?: AbortSignal): Promise<InatPlace[]> {
  const d = 0.0005;
  const json = await get<{ results: { standard: { id: number; name: string; display_name?: string; admin_level: number | null }[] } }>(
    `/places/nearby?nelat=${lat + d}&nelng=${lon + d}&swlat=${lat - d}&swlng=${lon - d}&per_page=20`,
    signal,
  );
  return json.results.standard
    .filter((p) => p.admin_level != null && p.admin_level >= 10)
    .map((p) => ({ id: p.id, name: p.name, displayName: p.display_name ?? p.name, adminLevel: p.admin_level }))
    .sort((a, b) => (b.adminLevel ?? 0) - (a.adminLevel ?? 0));
}

export async function speciesCounts(
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<{ total: number; results: SpeciesCount[] }> {
  const p = new URLSearchParams(params);
  if (!p.has("quality_grade")) p.set("quality_grade", "research");
  p.set("locale", "en");
  const json = await get<{ total_results: number; results: { count: number; taxon: RawTaxon }[] }>(
    `/observations/species_counts?${p}`,
    signal,
  );
  return { total: json.total_results, results: json.results.map((r) => ({ count: r.count, taxon: toTaxon(r.taxon) })) };
}

export async function taxonDetails(id: number, signal?: AbortSignal) {
  const json = await get<{ results: (RawTaxon & { wikipedia_summary?: string; observations_count?: number })[] }>(
    `/taxa/${id}?locale=en`,
    signal,
  );
  const t = json.results[0];
  return {
    ...toTaxon(t),
    summary: t.wikipedia_summary?.replace(/<[^>]+>/g, "") ?? "",
    observations: t.observations_count ?? 0,
  };
}

export async function searchTaxa(q: string, signal?: AbortSignal): Promise<InatTaxon[]> {
  const json = await get<{ results: RawTaxon[] }>(
    `/taxa/autocomplete?q=${encodeURIComponent(q)}&taxon_id=47126&per_page=8&locale=en`,
    signal,
  );
  return json.results.map(toTaxon);
}

/** Heatmap tile URL template for Leaflet. */
export function heatmapTiles(params: URLSearchParams): string {
  const p = new URLSearchParams(params);
  p.set("quality_grade", "research,needs_id");
  return `${API}/colored_heatmap/{z}/{x}/{y}.png?${p}`;
}

/** Points tile URL template (individual observations at high zoom). */
export function pointTiles(params: URLSearchParams): string {
  const p = new URLSearchParams(params);
  p.set("color", "#2e7d4f");
  return `${API}/points/{z}/{x}/{y}.png?${p}`;
}
