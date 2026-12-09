// Search, as in a maps app: places and plants in one field, recent searches when it is empty, arrow keys to
// move, Enter to go, Escape to leave, "/" from anywhere to start typing.
import { useEffect, useId, useRef, useState } from "react";
import { History, LoaderCircle, MapPin, Search, X } from "lucide-react";
import { searchPlaces, type Place } from "../lib/geocode";
import { searchLibrary } from "../lib/library";
import { addRecent, recentSearches, type Recent } from "../lib/saved";
import type { Plant } from "../data/plants";
import { ICON, Swatches } from "../ui/kit";

interface Props {
  onPlace: (p: { name: string; lat: number; lon: number; bbox?: Place["bbox"] }) => void;
  onPlant: (p: Plant) => void;
}

type Item =
  | { kind: "recent"; r: Recent }
  | { kind: "place"; p: Place }
  | { kind: "plant"; p: Plant };

export default function SearchBar({ onPlace, onPlant }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (q.trim().length < 3) {
      setPlaces([]);
      setFailed(false);
      return;
    }
    const ac = new AbortController();
    // Debounced: Nominatim allows about one request a second.
    const t = window.setTimeout(() => {
      setBusy(true);
      searchPlaces(q, ac.signal)
        .then((r) => { setPlaces(r); setFailed(false); })
        .catch(() => !ac.signal.aborted && setFailed(true))
        .finally(() => !ac.signal.aborted && setBusy(false));
    }, 450);
    return () => {
      ac.abort();
      window.clearTimeout(t);
    };
  }, [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && !/input|textarea|select/i.test(el.tagName) && !el.isContentEditable) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const plants = q.trim().length >= 2 ? searchLibrary(q).slice(0, 4) : [];
  const items: Item[] = q.trim()
    ? [...places.slice(0, 5).map((p) => ({ kind: "place" as const, p })), ...plants.map((p) => ({ kind: "plant" as const, p }))]
    : recentSearches().map((r) => ({ kind: "recent" as const, r }));
  const shown = open && (items.length > 0 || (failed && q.trim().length >= 3));

  const choose = (it: Item | undefined) => {
    if (!it) return;
    setOpen(false);
    if (it.kind === "plant") {
      setQ("");
      onPlant(it.p);
      return;
    }
    const pl = it.kind === "place" ? it.p : it.r;
    addRecent({ name: pl.name, detail: pl.detail, lat: pl.lat, lon: pl.lon });
    setQ(pl.name);
    onPlace({ name: pl.name, lat: pl.lat, lon: pl.lon, bbox: it.kind === "place" ? it.p.bbox : undefined });
    input.current?.blur();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(items[active]); }
    else if (e.key === "Escape") { if (open) setOpen(false); else input.current?.blur(); }
  };

  const optId = (i: number) => `${id}-opt-${i}`;
  let i = -1;
  const row = (it: Item, key: string, glyph: React.ReactNode, title: React.ReactNode, meta?: React.ReactNode) => {
    i++;
    const n = i;
    return (
      <li key={key} id={optId(n)} role="option" aria-selected={active === n} className="search-opt"
        onPointerDown={(e) => e.preventDefault()} onClick={() => choose(it)} onPointerEnter={() => setActive(n)}>
        {glyph}
        <span className="t"><span>{title}</span>{meta && <span>{meta}</span>}</span>
      </li>
    );
  };

  return (
    <div className="search" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <div className="search-box">
        <Search {...ICON} aria-hidden />
        <input
          ref={input}
          id="search-input"
          type="search"
          role="combobox"
          aria-expanded={Boolean(shown)}
          aria-controls={`${id}-list`}
          aria-activedescendant={shown && items[active] ? optId(active) : undefined}
          aria-autocomplete="list"
          aria-label="Search places and plants"
          placeholder="Search a place or a plant"
          autoComplete="off"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => { setOpen(true); setActive(0); }}
          onKeyDown={onKey}
        />
        {busy && <LoaderCircle {...ICON} className="spin muted" aria-label="Searching" />}
        {q && (
          <button className="icon-btn" aria-label="Clear search" onClick={() => { setQ(""); setPlaces([]); input.current?.focus(); }}>
            <X {...ICON} aria-hidden />
          </button>
        )}
      </div>
      {shown && (
        <ul className="search-list" id={`${id}-list`} role="listbox" aria-label="Suggestions">
          {!q.trim() && <li className="search-group" role="presentation">Recent</li>}
          {items.map((it) =>
            it.kind === "recent" ? row(it, `r${it.r.name}`, <History {...ICON} aria-hidden />, it.r.name, it.r.detail)
              : it.kind === "place" ? row(it, `p${it.p.lat},${it.p.lon}`, <MapPin {...ICON} aria-hidden />, it.p.name, it.p.detail)
              : row(it, `l${it.p.id}`, <Swatches colors={it.p.colors.slice(0, 2)} size={12} />, it.p.common, <span className="sci">{it.p.scientific}</span>),
          )}
          {failed && !places.length && <li className="search-group" role="presentation">Place search is unavailable right now. Plants still search.</li>}
        </ul>
      )}
    </div>
  );
}
