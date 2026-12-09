// Saved places and plants, kept in this browser only (no account).
import { useEffect, useState } from "react";

export type SavedItem =
  | { kind: "place"; key: string; name: string; detail?: string; lat: number; lon: number; zone?: string; at: number }
  | { kind: "plant"; key: string; id: string; name: string; scientific: string; color?: string; at: number }
  | { kind: "taxon"; key: string; id: number; name: string; scientific: string; photo?: string; at: number };

const KEY = "mg.saved.v1";
const EVENT = "mg-saved";

function read(): SavedItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(items: SavedItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage full or blocked: saving silently does nothing */
  }
  window.dispatchEvent(new Event(EVENT));
}

export const placeKey = (lat: number, lon: number) => `place:${lat.toFixed(4)},${lon.toFixed(4)}`;

export function useSaved() {
  const [items, setItems] = useState<SavedItem[]>(read);
  useEffect(() => {
    const sync = () => setItems(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return {
    items,
    has: (key: string) => items.some((i) => i.key === key),
    toggle: (item: SavedItem) => {
      const cur = read();
      const exists = cur.some((i) => i.key === item.key);
      write(exists ? cur.filter((i) => i.key !== item.key) : [{ ...item, at: Date.now() }, ...cur]);
      return !exists;
    },
    remove: (key: string) => write(read().filter((i) => i.key !== key)),
  };
}

const RECENT = "mg.recent.v1";
export interface Recent { name: string; detail?: string; lat: number; lon: number }

export function recentSearches(): Recent[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? "[]");
  } catch {
    return [];
  }
}

export function addRecent(r: Recent) {
  const list = [r, ...recentSearches().filter((x) => x.name !== r.name)].slice(0, 6);
  try {
    localStorage.setItem(RECENT, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}
