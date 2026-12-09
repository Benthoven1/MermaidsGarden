import { useEffect, useRef, useState } from "react";
import {
  classify, confidence, countyAt, modelIsCached, MODEL_MB, rank,
  type Candidate, type Classification, type IdentifyOutput,
} from "../lib/identify";
import { photoLocation } from "../lib/exif";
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

type LocSource = "photo" | "map" | "device";
type Loc =
  | { kind: "none" }
  | { kind: "locating" }
  | { kind: "found"; source: LocSource; place: { id: number; name: string } }
  | { kind: "unavailable"; reason: string };

const SOURCE_LABEL: Record<LocSource, string> = { photo: "where the photo was taken", map: "the spot you picked on the map", device: "your current location" };
const CONF_LABEL = { "very-likely": "Very likely", likely: "Likely", possible: "Possible match" };
const CONF_CLASS = { "very-likely": "conf-high", likely: "conf-medium", possible: "conf-low" };
const FORM_LABEL = { tree: "Tree", shrub: "Shrub", vine: "Vine / climber", herb: "Herb / wildflower", epiphyte: "Epiphyte" };

function deviceLocation(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Location isn't available in this browser."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? "Location permission was declined." : "Couldn't get your location.")),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 },
    );
  });
}

/**
 * Where the plant is, best source first: the photo's own GPS tag, then the spot
 * picked on the map, then the device's location (asks permission once).
 */
async function locate(file: File, spot: SpotContext | null, allowDevice: boolean): Promise<Loc> {
  const fromPhoto = await photoLocation(file);
  let point: { lat: number; lon: number } | null = fromPhoto;
  let source: LocSource = "photo";
  if (!point && spot) [point, source] = [{ lat: spot.lat, lon: spot.lon }, "map"];
  if (!point && allowDevice) {
    try {
      [point, source] = [await deviceLocation(), "device"];
    } catch (e) {
      return { kind: "unavailable", reason: e instanceof Error ? e.message : String(e) };
    }
  }
  if (!point) return { kind: "none" };
  try {
    const place = await countyAt(point.lat, point.lon);
    return place ? { kind: "found", source, place } : { kind: "unavailable", reason: "No plant records cover this location." };
  } catch {
    return { kind: "unavailable", reason: "Couldn't look up plants recorded near you (offline?)." };
  }
}

/** Wait for a promise, but no longer than ms; resolve undefined on timeout. */
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);

export default function IdentifyView({ spot, onDesign, onOpenPlant }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const [image, setImage] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [loc, setLoc] = useState<Loc>({ kind: "none" });
  const [classification, setClassification] = useState<Classification | null>(null);
  const [sel, setSel] = useState(0);
  const [cached, setCached] = useState<boolean | null>(null);

  useEffect(() => {
    modelIsCached().then(setCached).catch(() => setCached(false));
  }, [status.kind]);

  async function rerank(c: Classification, l: Loc, id: number) {
    const out = await rank(c, l.kind === "found" ? l.place : null);
    if (run.current !== id) return;
    setSel(0);
    setStatus({ kind: "done", out });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const id = ++run.current;
    setImage(URL.createObjectURL(file));
    setSel(0);
    setClassification(null);
    setStatus({ kind: "run" });
    setLoc({ kind: "locating" });
    const locP = locate(file, spot, true).then((l) => {
      if (run.current === id) setLoc(l);
      return l;
    });
    try {
      const c = await classify(file, (stage, loaded, total) =>
        run.current === id && setStatus(stage === "download" ? { kind: "download", pct: Math.round(((loaded ?? 0) / (total ?? 1)) * 100) } : { kind: "run" }),
      );
      if (run.current !== id) return;
      setClassification(c);
      // Don't hold results back for a slow GPS fix: rank now, re-rank when it arrives.
      const early = await within(locP, 2500);
      await rerank(c, early ?? { kind: "locating" }, id);
      if (!early) rerank(c, await locP, id);
    } catch (e) {
      if (run.current === id) setStatus({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function useMyLocation() {
    if (!classification) return;
    const id = run.current;
    setLoc({ kind: "locating" });
    let l: Loc;
    try {
      const p = await deviceLocation();
      const place = await countyAt(p.lat, p.lon);
      l = place ? { kind: "found", source: "device", place } : { kind: "unavailable", reason: "No plant records cover this location." };
    } catch (e) {
      l = { kind: "unavailable", reason: e instanceof Error ? e.message : String(e) };
    }
    if (run.current !== id) return;
    setLoc(l);
    rerank(classification, l, id);
  }

  const busy = status.kind === "download" || status.kind === "run";
  const out = status.kind === "done" ? status.out : null;
  const candidates = out?.candidates ?? [];
  const top = candidates[sel];

  return (
    <div className="sheet-content identify">
      <div className="sheet-head">
        <div>
          <h2>Identify a plant</h2>
          <p className="muted small">
            Runs on your device: no account, no key, and your photo never leaves your phone.
            Results are ranked by the plants recorded where the photo was taken, so allow location when asked.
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

      {image && <LocationLine loc={loc} onUseMyLocation={classification ? useMyLocation : undefined} />}

      {out?.genus && sel === 0 && <GenusBanner genus={out.genus.name} share={out.genus.share} />}
      {top && <Result c={top} spot={spot} onDesign={onDesign} onOpenPlant={onOpenPlant} hasGenus={Boolean(out?.genus) && sel === 0} />}

      {candidates.length > 1 && (
        <>
          <h3>Other possibilities</h3>
          <div className="alt-list">
            {candidates.map((c, i) => i === sel ? null : (
              <button key={c.name} className="alt" onClick={() => setSel(i)}>
                <span className="alt-name"><em>{c.name}</em></span>
                <span className="conf-bar"><span style={{ width: `${Math.max(3, c.score * 100)}%` }} /></span>
                <span className="small muted">{Math.max(1, Math.round(c.score * 100))}%{c.seenNearby ? ` · ${c.nearbyCount} nearby` : ""}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {out && (
        <p className="muted small">
          Scores combine the photo match with how often each species is recorded {out.place ? `in ${out.place.name}` : "in the US"} (iNaturalist{out.place ? "" : " and Kew's US checklist"}).
          Model: Pl@ntNet MobileNetV4 Hybrid-M (PlantCLEF 2024, 7,806 species); some US natives aren't in it.
          Don't eat or handle a plant based on a photo ID.
        </p>
      )}
    </div>
  );
}

function LocationLine({ loc, onUseMyLocation }: { loc: Loc; onUseMyLocation?: () => void }) {
  if (loc.kind === "locating") return <p className="loc-line small muted"><span className="spinner small" /> Finding plants recorded near you…</p>;
  if (loc.kind === "found") {
    return (
      <p className="loc-line small">
        📍 Ranked for <strong>{loc.place.name}</strong>, from {SOURCE_LABEL[loc.source]}.
        {loc.source !== "device" && onUseMyLocation && <> <button className="link" onClick={onUseMyLocation}>Use my location instead</button></>}
      </p>
    );
  }
  return (
    <div className="callout warn small">
      <strong>No location, so results are less accurate.</strong> {loc.kind === "unavailable" ? loc.reason : ""} Knowing which plants grow nearby lifts accuracy a lot.
      {onUseMyLocation && <div style={{ marginTop: 6 }}><button className="secondary" onClick={onUseMyLocation}>📍 Use my location</button></div>}
    </div>
  );
}

function GenusBanner({ genus, share }: { genus: string; share: number }) {
  const [common, setCommon] = useState<string | undefined>();
  useEffect(() => {
    const ac = new AbortController();
    setCommon(undefined);
    searchTaxa(genus, ac.signal)
      .then((list) => setCommon(list.find((t) => t.rank === "genus" && t.name === genus)?.commonName))
      .catch(() => {});
    return () => ac.abort();
  }, [genus]);
  return (
    <div className="genus-banner">
      <span className="small muted">Genus · {Math.round(share * 100)}% likely</span>
      <strong className="cap">{common ? `${common} (${genus})` : genus}</strong>
      <span className="small">The species is less certain. The best match is below; compare it with the other possibilities.</span>
    </div>
  );
}

function Result({ c, spot, onDesign, onOpenPlant, hasGenus }: { c: Candidate; spot: SpotContext | null; onDesign: (s: DesignSubject) => void; onOpenPlant: (p: Plant) => void; hasGenus: boolean }) {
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

  const conf = confidence(c.score);
  const lowConfidence = c.score < 0.5 && !hasGenus;
  const common = library?.common ?? info?.common;

  return (
    <div className="id-result">
      <div className="id-head">
        <div>
          <h2 className="cap">{common ?? c.name}</h2>
          {common && <p className="sci">{c.name}</p>}
        </div>
        <span className={`conf ${CONF_CLASS[conf]}`} title={`Combined score ${Math.round(c.score * 100)}% (photo match ${Math.round(c.modelScore * 100)}%)`}>
          {CONF_LABEL[conf]} · {Math.round(c.score * 100)}%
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
        {c.seenNearby && <span className="tag ok">Recorded near you ({c.nearbyCount}×)</span>}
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
