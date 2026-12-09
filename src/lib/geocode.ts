// Place search and reverse geocoding via OpenStreetMap Nominatim (US only).
// Nominatim's usage policy allows ~1 request/second; searches are debounced in the UI.

export interface Place {
  name: string;
  detail: string;
  lat: number;
  lon: number;
  state?: string;
  stateCode?: string;
  county?: string;
  bbox?: [number, number, number, number];
}

const BASE = "https://nominatim.openstreetmap.org";

interface NominatimResult {
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  boundingbox?: string[];
  address?: Record<string, string>;
}

function toPlace(r: NominatimResult): Place {
  const a = r.address ?? {};
  const iso = a["ISO3166-2-lvl4"];
  const name = r.name || a.city || a.town || a.village || a.hamlet || a.county || r.display_name.split(",")[0];
  const detail = [a.city || a.town || a.village, a.county, a.state].filter((x) => x && x !== name).join(", ");
  return {
    name,
    detail,
    lat: Number(r.lat),
    lon: Number(r.lon),
    state: a.state,
    stateCode: iso?.startsWith("US-") ? iso.slice(3) : undefined,
    county: a.county,
    bbox: r.boundingbox ? (r.boundingbox.map(Number) as [number, number, number, number]) : undefined,
  };
}

export async function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
  const url = `${BASE}/search?format=jsonv2&addressdetails=1&countrycodes=us&limit=6&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { signal, headers: { "Accept-Language": "en" } });
  if (!res.ok) throw new Error("Place search failed");
  return ((await res.json()) as NominatimResult[]).map(toPlace);
}

export async function reverseGeocode(lat: number, lon: number, signal?: AbortSignal): Promise<Place | null> {
  const url = `${BASE}/reverse?format=jsonv2&addressdetails=1&zoom=12&lat=${lat}&lon=${lon}`;
  const res = await fetch(url, { signal, headers: { "Accept-Language": "en" } });
  if (!res.ok) return null;
  const r = (await res.json()) as NominatimResult & { error?: string };
  if (r.error || r.address?.country_code !== "us") return null;
  return { ...toPlace(r), lat, lon };
}
