// A species from iNaturalist (opened from the map, the place list or a link).
import { useState } from "react";
import { Bookmark, BookmarkCheck, ChevronLeft, ExternalLink, Palette, Share2, BookOpen } from "lucide-react";
import { taxonDetails } from "../lib/inat";
import { PLANTS, type Plant } from "../data/plants";
import { useSaved } from "../lib/saved";
import { useLoad } from "./PlaceSheet";
import { bloom, Button, ErrorRow, IconButton, Skeleton, useToast, share } from "../ui/kit";

interface Props {
  id: number;
  onOpenPlant: (p: Plant) => void;
  onDesignWithColor: (name: string, scientific: string, hex: string) => void;
  onBack: () => void;
}

export default function TaxonDetail({ id, onOpenPlant, onDesignWithColor, onBack }: Props) {
  const [info, retry] = useLoad((s) => taxonDetails(id, s), [id]);
  const [color, setColor] = useState("#b5508f"); // data-color: a starting flower colour
  const saved = useSaved();
  const toast = useToast();
  const t = info.state === "done" ? info.value : null;
  const name = t ? t.commonName ?? t.name : "Species";
  const library = t ? PLANTS.find((p) => p.scientific.toLowerCase() === t.name.toLowerCase()) : undefined;
  const key = `taxon:${id}`;
  const isSaved = saved.has(key);

  return (
    <article className="page" aria-label={name}>
      <header className="page-head">
        <IconButton icon={ChevronLeft} label="Back" onClick={onBack} />
        <div>
          {t ? <h1 className="cap">{name}</h1> : <h1>Species</h1>}
          {t && <p className="sci">{t.name}</p>}
        </div>
      </header>
      {info.state === "loading" && <Skeleton lines={4} />}
      {info.state === "error" && <ErrorRow message="Couldn't load this species from iNaturalist." onRetry={retry} />}
      {t && (
        <>
          <p className="lead"><strong>{t.observations.toLocaleString()}</strong> observations on iNaturalist.{library ? " It is in the care library." : ""}</p>
          <div className="actions">
            {library && <Button primary icon={BookOpen} onClick={() => onOpenPlant(library)}>Care guide</Button>}
            <Button icon={isSaved ? BookmarkCheck : Bookmark} className={isSaved ? "is-on" : ""} aria-pressed={isSaved}
              onClick={(e) => {
                const now = saved.toggle({ kind: "taxon", key, id, name, scientific: t.name, photo: t.photo, at: Date.now() });
                if (now) bloom(e.currentTarget);
                toast(now ? "Saved" : "Removed from saved");
              }}>{isSaved ? "Saved" : "Save"}</Button>
            <Button icon={Share2} onClick={() => share(location.href, name, toast)}>Share</Button>
          </div>
          {t.photoLarge && (
            <figure className="photo">
              <img src={t.photoLarge} alt={name} />
              <figcaption>{t.photoAttribution}</figcaption>
            </figure>
          )}
          {t.summary && <p className="prose">{t.summary}</p>}
          <p className="small">
            <a href={`https://www.inaturalist.org/taxa/${id}`} target="_blank" rel="noreferrer">iNaturalist <ExternalLink size={12} aria-hidden /></a>
            {t.wikipediaUrl && <> · <a href={t.wikipediaUrl} target="_blank" rel="noreferrer">Wikipedia <ExternalLink size={12} aria-hidden /></a></>}
          </p>
          {!library && (
            <>
              <h3>Design with it</h3>
              <p className="small muted">Not in the care library yet. Choose its main colour to find partners.</p>
              <div className="color-pick">
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Main flower or foliage colour" />
                <Button primary icon={Palette} onClick={() => onDesignWithColor(name, t.name, color)}>Find colour partners</Button>
              </div>
            </>
          )}
        </>
      )}
    </article>
  );
}
