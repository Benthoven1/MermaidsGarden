import { useEffect, useState } from "react";
import { taxonDetails, type InatTaxon } from "../lib/inat";
import { PLANTS, type Plant } from "../data/plants";

interface Props {
  taxon: InatTaxon;
  onOpenPlant: (p: Plant) => void;
  onDesignWithColor: (name: string, scientific: string, hex: string) => void;
  onBack: () => void;
}

export default function TaxonDetail({ taxon, onOpenPlant, onDesignWithColor, onBack }: Props) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof taxonDetails>> | null>(null);
  const [color, setColor] = useState("#b5508f");
  const libraryMatch = PLANTS.find((p) => p.scientific.toLowerCase() === taxon.name.toLowerCase());

  useEffect(() => {
    const ac = new AbortController();
    setInfo(null);
    taxonDetails(taxon.id, ac.signal).then(setInfo).catch(() => {});
    return () => ac.abort();
  }, [taxon.id]);

  return (
    <div className="sheet-content">
      <div className="sheet-head">
        <button className="icon-btn" onClick={onBack} aria-label="Back">←</button>
        <div className="grow">
          <h2>{taxon.commonName ?? taxon.name}</h2>
          <p className="sci">{taxon.name}</p>
        </div>
      </div>
      {(info?.photoLarge ?? taxon.photoLarge) && (
        <figure className="taxon-photo">
          <img src={info?.photoLarge ?? taxon.photoLarge} alt={taxon.commonName ?? taxon.name} />
          <figcaption>{info?.photoAttribution ?? taxon.photoAttribution}</figcaption>
        </figure>
      )}
      {info?.summary && <p>{info.summary}</p>}
      <p className="small">
        <a href={`https://www.inaturalist.org/taxa/${taxon.id}`} target="_blank" rel="noreferrer">iNaturalist</a>
        {info?.wikipediaUrl && <> · <a href={info.wikipediaUrl} target="_blank" rel="noreferrer">Wikipedia</a></>}
        {info && <> · {info.observations.toLocaleString()} observations</>}
      </p>
      {libraryMatch ? (
        <button className="primary wide" onClick={() => onOpenPlant(libraryMatch)}>View care guide & design ideas</button>
      ) : (
        <div className="callout">
          <p><strong>Design with this plant.</strong> It isn't in our curated library yet, so pick its main flower or foliage color:</p>
          <div className="row">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Plant color" />
            <button className="primary" onClick={() => onDesignWithColor(taxon.commonName ?? taxon.name, taxon.name, color)}>🎨 Find color partners</button>
          </div>
          <p className="muted small">For a full care guide, photograph it with Identify.</p>
        </div>
      )}
    </div>
  );
}
