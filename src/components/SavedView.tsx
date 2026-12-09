import { Bookmark, Flower2, MapPin, Trash2 } from "lucide-react";
import { useSaved, type SavedItem } from "../lib/saved";
import { IconButton, ICON } from "../ui/kit";

export default function SavedView({ onOpen }: { onOpen: (item: SavedItem) => void }) {
  const { items, remove } = useSaved();
  return (
    <article className="page" aria-label="Saved">
      <header className="page-head">
        <div>
          <h1>Saved</h1>
          <p className="sub">Places and plants, kept in this browser</p>
        </div>
      </header>
      {!items.length && (
        <div className="empty">
          <Bookmark size={28} strokeWidth={1.5} aria-hidden />
          <strong>Nothing saved yet</strong>
          <p>Save a place or a plant to find it here.</p>
        </div>
      )}
      <ul className="rows">
        {items.map((it, i) => (
          <li key={it.key} className="row" style={{ "--i": i } as React.CSSProperties}>
            <div className="row-btn saved-row">
              <button className="row-main" onClick={() => onOpen(it)}>
                <span className="row-g" aria-hidden>
                  {it.kind === "place" ? <MapPin {...ICON} /> : it.kind === "taxon" && it.photo ? <img src={it.photo} alt="" /> : it.kind === "plant" && it.color ? <span className="swatch" style={{ background: it.color, width: 16, height: 16 }} /> : <Flower2 {...ICON} />}
                </span>
                <span className="row-t">
                  <span className="row-title cap">{it.name}</span>
                  <span className="row-meta">{it.kind === "place" ? [it.zone && `Zone ${it.zone}`, it.detail].filter(Boolean).join(", ") : <i>{it.scientific}</i>}</span>
                </span>
              </button>
              <IconButton icon={Trash2} label={`Remove ${it.name}`} onClick={() => remove(it.key)} />
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}
