// Sourcing shows its working: every layer and figure, where it comes from, and its terms.
import { ChevronLeft, Monitor, Moon, Sun } from "lucide-react";
import { IconButton, Options } from "../ui/kit";
import type { Theme } from "../lib/prefs";

const SOURCES: [string, string, string][] = [
  ["Hardiness zones", "PRISM Climate Group, Oregon State University: 1991 to 2020 average annual extreme minimum temperature, the data behind the 2023 USDA map. Resampled to about 1.8 km. Not the official USDA Plant Hardiness Zone Map.", "Public data"],
  ["Measured soil", "USDA-NRCS Soil Data Access, SSURGO: soil survey map units, components and surface horizons.", "Public domain"],
  ["Modelled soil", "ISRIC SoilGrids 250 m: pH, clay, sand and organic carbon in the top 5 cm.", "CC BY 4.0"],
  ["Plant records", "iNaturalist: research-grade observations, species counts, phenology, the heat map, reference photos and summaries.", "Public API; each photo carries its own licence"],
  ["Lifespan, growth form, US native status", "Royal Botanic Gardens, Kew: World Checklist of Vascular Plants.", "CC BY 4.0"],
  ["Photo identification", "Pl@ntNet MobileNetV4 Hybrid-M, trained on PlantCLEF 2024 (7,806 species). Runs on your device; compressed copy with notice in /models.", "Apache 2.0"],
  ["Base maps", "Esri ArcGIS Online: street, imagery, labels, topographic and dark canvas.", "Esri terms of use"],
  ["Place search", "OpenStreetMap Nominatim, about one request a second.", "ODbL"],
  ["Garden library", "Care, hardiness, colour and bloom data for the curated plants, compiled for this app from extension service ranges.", "Typical values; local conditions vary"],
];

export default function AboutView({ onBack, theme, setTheme }: { onBack: () => void; theme: Theme; setTheme: (t: Theme) => void }) {
  return (
    <article className="page" aria-label="Data and sources">
      <header className="page-head">
        <IconButton icon={ChevronLeft} label="Back" onClick={onBack} />
        <div>
          <h1>Data and sources</h1>
          <p className="sub">No account, no key, nothing generated. Every figure comes from a record.</p>
        </div>
      </header>
      <h3>Appearance</h3>
      <Options label="Appearance" size="s" value={theme} onChange={setTheme} options={[
        { key: "system", label: "System", icon: Monitor }, { key: "light", label: "Light", icon: Sun }, { key: "dark", label: "Dark", icon: Moon },
      ]} />
      <h3>Sources</h3>
      <dl className="sources">
        {SOURCES.map(([what, from, terms], i) => (
          <div key={what} style={{ "--i": i } as React.CSSProperties}>
            <dt>{what}</dt>
            <dd>{from}<span>{terms}</span></dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
