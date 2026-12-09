import { useEffect, useRef, useState } from "react";
import { identify, modelIsCached, MODEL_MB, type Candidate, type IdentifyOutput } from "../lib/identify";
import { searchTaxa, taxonDetails } from "../lib/inat";
import { PLANTS, type Plant } from "../data/plants";
import { careGuide } from "../lib/care";
import { subjectFromPlant, type DesignSubject } from "../lib/design";
import { LIFESPAN_OPTIONS } from "../lib/filters";
import type { SpotContext } from "./PlaceSheet";
import ZoneBar from "./ZoneBar";
import { Swatches } from "./PlantCard";

interface Props {
  spot: SpotContext | null;
  onDesign: (s: DesignSubject) => void;
  onOpenPlant: (p: Plant) => void;
}

type Status =
  | { kind: "idle" }
  | { kind: "download"; pct: number }
  | { kind: "run" }
  | { kind: "error"; message: string }
  | { kind: "done"; out: IdentifyOutput };

const FORM_LABEL = { tree: "Tree", shrub: "Shrub", vine: "Vine / climber", herb: "Herb / wildflower", epiphyte: "Epiphyte" };

export default function IdentifyView({ spot, onDesign, onOpenPlant }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [sel, setSel] = useState(0);
  const [cached, setCached] = useState<boolean | null>(null);

  useEffect(() => {
    modelIsCached().then(setCached).catch(() => setCached(false));
  }, [status.kind]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setImage(URL.createObjectURL(file));
    setSel(0);
    setStatus({ kind: "run" });
    try {
      const out = await identify(file, {
        nearbyPlaceId: spot?.inatPlaceId,
        onProgress: (stage, loaded, total) =>
          setStatus(stage === "download" ? { kind: "download", pct: Math.round(((loaded ?? 0) / (total ?? 1)) * 100) } : { kind: "run" }),
      });
      setStatus({ kind: "done", out });
    } catch (e) {
      setStatus({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  const busy = status.kind === "download" || status.kind === "run";
  const candidates = status.kind === "done" ? status.out.candidates : [];
  const top = candidates[sel];

  return (
    <div className="sheet-content identify">
      <div className="sheet-head">
        <div>
          <h2>Identify a plant</h2>
          <p className="muted small">
            Runs on your device: no account, no key, and your photo never leaves your phone.
            {spot?.zone ? ` Results are ranked using plants recorded near ${spot.place?.name ?? "your spot"}.` : " Tap your location on the map first to rank results by what grows nearby."}
          </p>
        </div>
      </div>

      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      <div className={`capture ${image ? "has-image" : ""}`} onClick={() => !busy && input.current?.click()} role="button" tabIndex={0}
        onKeyDown={(e) => e.key === "Enter" && input.current?.click()}>
        {image ? <img src={image} alt="Your photo" /> : (
          <div className="capture-empty">
            <span className="capture-icon">📷</span>
            <strong>Take or choose a photo</strong>
            <span className="muted small">Fill the frame with one plant; a flower or leaf close-up works best.</span>
            {cached === false && <span className="muted small">First use downloads a {MODEL_MB} MB plant model (once).</span>}
          </div>
        )}
        {status.kind === "download" && (
          <div className="capture-busy column">
            <span>Downloading plant model… {status.pct}%</span>
            <span className="progress"><span style={{ width: `${status.pct}%` }} /></span>
            <span className="small">One-time download; it then works offline.</span>
          </div>
        )}
        {status.kind === "run" && <div className="capture-busy"><span className="spinner" /> Identifying…</div>}
      </div>
      {image && !busy && <button className="secondary wide" onClick={() => input.current?.click()}>Try another photo</button>}
      {status.kind === "error" && <div className="callout warn">{status.message}</div>}

      {top && <Result c={top} spot={spot} onDesign={onDesign} onOpenPlant={onOpenPlant} />}

      {candidates.length > 1 && (
        <>
          <h3>Other possibilities</h3>
          <div className="alt-list">
            {candidates.map((c, i) => i === sel ? null : (
              <button key={c.name} className="alt" onClick={() => setSel(i)}>
                <span className="alt-name"><em>{c.name}</em></span>
                <span className="conf-bar"><span style={{ width: `${Math.max(3, c.modelScore * 100)}%` }} /></span>
                <span className="small muted">{Math.max(1, Math.round(c.modelScore * 100))}% match{c.seenNearby ? " · near you" : ""}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {status.kind === "done" && (
        <p className="muted small">
          Ranked by photo match, then by whether the species is recorded near you.
          Model: Pl@ntNet MobileNetV4 (PlantCLEF 2024, 7,806 species, strongest on European and widespread garden flora; some US natives are missing).
          {status.out.usedLocation ? " Ranked with iNaturalist records from your county" : " Ranked with"} and Kew's checklist of US plants.
          Don't eat or handle a plant based on a photo ID.
        </p>
      )}
    </div>
  );
}

function Result({ c, spot, onDesign, onOpenPlant }: { c: Candidate; spot: SpotContext | null; onDesign: (s: DesignSubject) => void; onOpenPlant: (p: Plant) => void }) {
  const [info, setInfo] = useState<{ common?: string; photo?: string; summary?: string; id?: number; attribution?: string } | null>(null);
  const [color, setColor] = useState("#b5508f");
  const library = PLANTS.find((p) => p.scientific.toLowerCase() === c.name.toLowerCase());
  const relatives = library ? [] : PLANTS.filter((p) => p.scientific.split(" ")[0] === c.name.split(" ")[0]);
  const zone = spot?.zone?.number;

  useEffect(() => {
    const ac = new AbortController();
    setInfo(null);
    searchTaxa(c.name, ac.signal)
      .then(async (list) => {
        const t = list.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
        if (!t) return setInfo({});
        const d = await taxonDetails(t.id, ac.signal);
        setInfo({ common: d.commonName, photo: d.photoLarge, summary: d.summary, id: d.id, attribution: d.photoAttribution });
      })
      .catch(() => !ac.signal.aborted && setInfo({}));
    return () => ac.abort();
  }, [c.name]);

  const lowConfidence = c.modelScore < 0.2;
  const common = library?.common ?? info?.common;

  return (
    <div className="id-result">
      <div className="id-head">
        <div>
          <h2 className="cap">{common ?? c.name}</h2>
          {common && <p className="sci">{c.name}</p>}
        </div>
        <span className={`conf ${lowConfidence ? "conf-low" : c.modelScore > 0.6 ? "conf-high" : "conf-medium"}`}>
          {Math.round(c.modelScore * 100)}% match
        </span>
      </div>
      {lowConfidence && <div className="callout warn">Low confidence. Try a sharper close-up of a flower or leaf, or compare with the other possibilities below.</div>}
      {info?.photo && (
        <figure className="taxon-photo">
          <img src={info.photo} alt={`Reference photo of ${common ?? c.name}`} />
          <figcaption>Reference photo · {info.attribution}</figcaption>
        </figure>
      )}
      <div className="badges">
        {c.seenNearby && <span className="tag ok">Recorded near you</span>}
        {c.lifeform && (c.lifeform.nativeUS ? <span className="tag native">Native to the US</span> : <span className="tag warn">Introduced in the US</span>)}
        {!c.lifeform && <span className="tag">Not in Kew's US checklist</span>}
        {c.lifeform?.form && <span className="tag">{FORM_LABEL[c.lifeform.form]}</span>}
        {c.lifeform?.lifespans.map((l) => <span key={l} className="tag">{LIFESPAN_OPTIONS.find((o) => o.key === l)?.label.replace(/s$/, "")}</span>)}
      </div>
      {library?.invasive && <div className="callout warn">⚠ {library.invasive}</div>}
      {info?.summary && <p className="small">{info.summary.length > 420 ? info.summary.slice(0, 420).replace(/\s\S*$/, "") + "…" : info.summary}</p>}
      {info?.id && <p className="small"><a href={`https://www.inaturalist.org/taxa/${info.id}`} target="_blank" rel="noreferrer">More on iNaturalist</a></p>}

      {library ? (
        <>
          <h3>Hardiness</h3>
          <ZoneBar min={library.zones[0]} max={library.zones[1]} here={zone} />
          <button className="primary wide" onClick={() => onDesign(subjectFromPlant(library))}>🎨 Design a garden with it</button>
          <h3>Care guide <Swatches colors={library.colors} /></h3>
          <div className="care">
            {careGuide(library, zone).map((s) => (
              <div key={s.title} className="care-row"><h4>{s.title}</h4><p>{s.text}</p></div>
            ))}
          </div>
        </>
      ) : (
        <div className="callout">
          <p><strong>Not in our curated care library yet.</strong> {relatives.length ? "Related plants we do cover:" : "Pick its main color to find planting partners:"}</p>
          {relatives.length > 0 && (
            <div className="chips">{relatives.map((p) => <button key={p.id} className="chip" onClick={() => onOpenPlant(p)}><Swatches colors={p.colors.slice(0, 1)} /> {p.common}</button>)}</div>
          )}
          <div className="row" style={{ marginTop: 8 }}>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Plant color" />
            <button className="primary" onClick={() => onDesign({
              name: common ?? c.name, scientific: c.name, colors: [{ name: "chosen color", hex: color }], months: [],
              sun: ["full", "part"], water: "medium", zones: zone ? [zone, zone] : [3, 9], ph: [5.5, 7.5],
              height: c.lifeform?.form === "tree" ? [15, 40] : c.lifeform?.form === "shrub" ? [4, 8] : [1.5, 3],
              spread: c.lifeform?.form === "tree" ? [15, 30] : c.lifeform?.form === "shrub" ? [4, 6] : [1, 2],
              woody: c.lifeform?.form === "tree" || c.lifeform?.form === "shrub",
            })}>🎨 Find color partners</button>
          </div>
        </div>
      )}
    </div>
  );
}
