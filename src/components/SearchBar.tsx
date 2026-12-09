import { useEffect, useRef, useState } from "react";
import { searchPlaces, type Place } from "../lib/geocode";
import { searchLibrary } from "../lib/library";
import type { Plant } from "../data/plants";
import { Swatches } from "./PlantCard";

interface Props {
  onPlace: (p: Place) => void;
  onPlant: (p: Plant) => void;
  onLocate: () => void;
}

export default function SearchBar({ onPlace, onPlant, onLocate }: Props) {
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const plants = q.length >= 2 ? searchLibrary(q).slice(0, 4) : [];

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (q.trim().length < 3) {
      setPlaces([]);
      return;
    }
    const ac = new AbortController();
    // Debounced: Nominatim allows about one request per second.
    timer.current = window.setTimeout(() => {
      setBusy(true);
      searchPlaces(q, ac.signal).then(setPlaces).catch(() => {}).finally(() => setBusy(false));
    }, 650);
    return () => {
      ac.abort();
      window.clearTimeout(timer.current);
    };
  }, [q]);

  const choosePlace = (p: Place) => {
    setOpen(false);
    setQ(p.name);
    onPlace(p);
  };

  return (
    <div className="searchbar">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (places[0]) choosePlace(places[0]);
        }}
      >
        <span className="search-icon" aria-hidden>⌕</span>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search a town, ZIP, address or plant"
          aria-label="Search places and plants"
        />
        {busy && <span className="spinner small" />}
        {q && <button type="button" className="icon-btn" onClick={() => { setQ(""); setPlaces([]); }} aria-label="Clear">✕</button>}
        <button type="button" className="icon-btn" onClick={onLocate} title="Use my location" aria-label="Use my location">◎</button>
      </form>
      {open && (places.length > 0 || plants.length > 0) && (
        <ul className="dropdown">
          {places.map((p) => (
            <li key={`${p.lat},${p.lon}`}>
              <button onClick={() => choosePlace(p)}>
                <span aria-hidden>📍</span> <strong>{p.name}</strong> <span className="muted small">{p.detail}</span>
              </button>
            </li>
          ))}
          {plants.map((p) => (
            <li key={p.id}>
              <button onClick={() => { setOpen(false); onPlant(p); }}>
                <Swatches colors={p.colors.slice(0, 1)} /> <strong>{p.common}</strong> <em className="muted small">{p.scientific}</em>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
