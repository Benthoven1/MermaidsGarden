import { useEffect, useRef, useState } from "react";
import {
  classify, confidence, countyAt, modelIsCached, MODEL_MB, rank,
  type Candidate, type Classification, type IdentifyOutput,
} from "../lib/identify";
import { photoLocation } from "../lib/exif";
import { searchTaxa, taxonDetails } from "../lib/inat";
import { PLANTS, type Plant } from "../data/plants";
import { LIFESPAN_OPTIONS } from "../lib/filters";
import type { Design } from "../lib/url";
import type { SpotContext } from "./PlaceSheet";
import ZoneBar from "./ZoneBar";
import { BookOpen, Camera, ExternalLink, ImagePlus, LocateFixed, MapPin, Palette, TriangleAlert } from "lucide-react";
import { bloom, Button, ErrorRow, Row, Swatches, ICON } from "../ui/kit";

interface Props {
  spot: SpotContext | null;
  onDesign: (d: Design) => void;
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
const CONF_LABEL = { "very-likely": "Very likely", likely: "Likely", possible: "Possible" };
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
  const pick = () => input.current?.click();

  return (
    <article className="page identify" aria-label="Identify">
      <header className="page-head">
        <div>
          <h1>Identify</h1>
          <p className="sub">On your device. No account, no key; the photo stays with you.</p>
        </div>
      </header>

      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      <div className={`capture ${image ? "has-image" : ""}`} onClick={() => !busy && !image && pick()} role={image ? undefined : "button"} tabIndex={image ? undefined : 0}
        aria-label={image ? undefined : "Take or choose a photo"} onKeyDown={(e) => !image && (e.key === "Enter" || e.key === " ") && pick()}>
        {image ? <img src={image} alt="Your photo" /> : (
          <div className="capture-empty">
            <Camera size={30} strokeWidth={1.5} aria-hidden />
            <strong>A flower or leaf, close up</strong>
            <span>One plant filling the frame works best.</span>
            {cached === false && <span>The first photo downloads a {MODEL_MB} MB plant model, once.</span>}
          </div>
        )}
        {status.kind === "download" && (
          <div className="capture-busy">
            <span>Downloading the plant model, {status.pct}%</span>
            <span className="progress"><span style={{ width: `${status.pct}%` }} /></span>
            <span className="small">Once only; it then works offline.</span>
          </div>
        )}
        {status.kind === "run" && <div className="capture-busy"><span>Identifying</span><span className="progress"><span className="indeterminate" /></span></div>}
      </div>
      {!image && <Button primary wide icon={ImagePlus} onClick={pick}>Take or choose a photo</Button>}
      {image && !busy && <Button wide icon={ImagePlus} onClick={pick}>Try another photo</Button>}
      {status.kind === "error" && <ErrorRow message={status.message} />}

      {image && <LocationLine loc={loc} onUseMyLocation={classification ? useMyLocation : undefined} />}

      {out?.genus && sel === 0 && <GenusBanner genus={out.genus.name} share={out.genus.share} />}
      {top && <Result key={top.name} c={top} spot={spot} onDesign={onDesign} onOpenPlant={onOpenPlant} hasGenus={Boolean(out?.genus) && sel === 0} />}

      {candidates.length > 1 && (
        <>
          <h3>Other possibilities</h3>
          <ul className="rows">
            {candidates.map((c, i) => (
              <Row key={c.name} i={i} active={i === sel} onClick={() => setSel(i)}
                title={<i>{c.name}</i>}
                meta={c.seenNearby ? `${c.nearbyCount} records nearby` : "Not recorded nearby"}
                figure={<><span className="meter"><span style={{ width: `${Math.max(3, c.score * 100)}%` }} /></span>{Math.max(1, Math.round(c.score * 100))}%</>} />
            ))}
          </ul>
        </>
      )}
      {out && (
        <p className="small muted">
          Scores combine the photo match with how often each species is recorded {out.place ? `in ${out.place.name}` : "in the US"} (iNaturalist{out.place ? "" : " and Kew's US checklist"}).
          Model: Pl@ntNet MobileNetV4 Hybrid-M, PlantCLEF 2024, 7,806 species; some US natives are not in it. Never eat or handle a plant on a photo ID.
        </p>
      )}
    </article>
  );
}

function LocationLine({ loc, onUseMyLocation }: { loc: Loc; onUseMyLocation?: () => void }) {
  if (loc.kind === "locating") return <p className="loc-line"><MapPin {...ICON} aria-hidden /><span>Finding the plants recorded near you</span></p>;
  if (loc.kind === "found") {
    return (
      <p className="loc-line">
        <MapPin {...ICON} aria-hidden />
        <span>Ranked for <strong>{loc.place.name}</strong>, from {SOURCE_LABEL[loc.source]}.
          {loc.source !== "device" && onUseMyLocation && <> <button className="link" onClick={onUseMyLocation}>Use my location instead</button></>}</span>
      </p>
    );
  }
  return (
    <div className="note t-watch">
      <TriangleAlert {...ICON} aria-hidden />
      <div>
        <p><strong>No location, so results are less accurate.</strong> {loc.kind === "unavailable" ? loc.reason : ""} Knowing what grows nearby lifts accuracy a lot.</p>
        {onUseMyLocation && <Button icon={LocateFixed} onClick={onUseMyLocation}>Use my location</Button>}
      </div>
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
    <div className="genus">
      <span>Genus, {Math.round(share * 100)}% likely</span>
      <strong className="cap">{common ? `${common} (${genus})` : genus}</strong>
      <span>The species is less certain. Compare the best match below with the other possibilities.</span>
    </div>
  );
}

function Result({ c, spot, onDesign, onOpenPlant, hasGenus }: { c: Candidate; spot: SpotContext | null; onDesign: (d: Design) => void; onOpenPlant: (p: Plant) => void; hasGenus: boolean }) {
  const [info, setInfo] = useState<{ common?: string; photo?: string; summary?: string; id?: number; attribution?: string } | null>(null);
  const [color, setColor] = useState("#b5508f"); // data-color: a starting flower colour
  const library = PLANTS.find((p) => p.scientific.toLowerCase() === c.name.toLowerCase());
  const relatives = library ? [] : PLANTS.filter((p) => p.scientific.split(" ")[0] === c.name.split(" ")[0]);
  const zone = spot?.zone?.number;
  const head = useRef<HTMLDivElement>(null);
  const conf = confidence(c.score);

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

  // Peak-end: a confident answer lands with a bloom.
  useEffect(() => {
    if (conf === "very-likely") bloom(head.current);
  }, [conf, c.name]);

  const lowConfidence = c.score < 0.5 && !hasGenus;
  const common = library?.common ?? info?.common;
  const form = c.lifeform?.form === "tree" || c.lifeform?.form === "shrub" ? c.lifeform.form : "herb";

  return (
    <section aria-label="Best match">
      <div className="result-head" ref={head}>
        <div>
          <h2 className="cap">{common ?? c.name}</h2>
          {common && <p className="sci">{c.name}</p>}
        </div>
        <span className={`conf ${CONF_CLASS[conf]}`} title={`Photo match ${Math.round(c.modelScore * 100)}%`}>
          {CONF_LABEL[conf]}<small>{Math.round(c.score * 100)}% combined</small>
        </span>
      </div>
      <div className="states">
        {c.seenNearby && <span className="state t-good">{c.nearbyCount} records nearby</span>}
        {c.lifeform && (c.lifeform.nativeUS ? <span className="state t-good">Native to the US</span> : <span className="state t-watch">Introduced in the US</span>)}
        {!c.lifeform && <span className="state">Not in Kew's US checklist</span>}
        {c.lifeform?.form && <span className="state">{FORM_LABEL[c.lifeform.form]}</span>}
        {c.lifeform?.lifespans.map((l) => <span key={l} className="state">{LIFESPAN_OPTIONS.find((o) => o.key === l)?.label.replace(/s$/, "")}</span>)}
      </div>
      {lowConfidence && <div className="note t-watch"><TriangleAlert {...ICON} aria-hidden /><p>Low confidence. Try a sharper close-up of a flower or leaf, or compare the other possibilities.</p></div>}
      {library?.invasive && <div className="note t-bad"><TriangleAlert {...ICON} aria-hidden /><p>{library.invasive}</p></div>}

      <div className="actions">
        {library && <Button primary icon={Palette} onClick={() => onDesign({ plant: library.id })}>Design with it</Button>}
        {library && <Button icon={BookOpen} onClick={() => onOpenPlant(library)}>Care guide</Button>}
        {info?.id && <a className="btn" href={`https://www.inaturalist.org/taxa/${info.id}`} target="_blank" rel="noreferrer"><ExternalLink {...ICON} aria-hidden /><span>iNaturalist</span></a>}
      </div>

      {info?.photo && (
        <figure className="photo">
          <img src={info.photo} alt={`Reference photo of ${common ?? c.name}`} />
          <figcaption>Reference photo, {info.attribution}</figcaption>
        </figure>
      )}
      {info?.summary && <p className="prose">{info.summary.length > 420 ? info.summary.slice(0, 420).replace(/\s\S*$/, "") + "…" : info.summary}</p>}

      {library ? (
        <>
          <h3>Hardiness</h3>
          <ZoneBar min={library.zones[0]} max={library.zones[1]} here={zone} />
        </>
      ) : (
        <>
          <h3>Design with it</h3>
          {relatives.length > 0 && (
            <>
              <p className="small muted">Not in the care library. Its relatives are:</p>
              <ul className="rows">
                {relatives.map((p, i) => <Row key={p.id} i={i} onClick={() => onOpenPlant(p)} glyph={<Swatches colors={p.colors.slice(0, 2)} size={13} />} title={p.common} meta={<i>{p.scientific}</i>} />)}
              </ul>
            </>
          )}
          <p className="small muted">Choose its main colour to find planting partners.</p>
          <div className="color-pick">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Main flower or foliage colour" />
            <Button primary icon={Palette} onClick={() => onDesign({ hex: color, name: common ?? c.name, scientific: c.name, form })}>Find colour partners</Button>
          </div>
        </>
      )}
    </section>
  );
}
