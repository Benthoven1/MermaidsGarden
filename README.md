# Mermaid's Garden

A map of the United States for plants and flowers. It works like a street map, with layers for hardiness zones, soil and plant life in place of traffic and transit.

It is a static web app (installable on a phone as a PWA). It needs **no API keys and no accounts**, and **nothing in it is generative**: every answer comes from published datasets or a fixed, on-device image classifier.

## What it does

| | |
|---|---|
| **Explore** | Map, Satellite, Hybrid and Terrain base maps (and a dark map at night). Overlays: **USDA hardiness zones** (2023), **soil** (pH, clay, sand, organic carbon, or the SSURGO survey polygons), and **plants** (where wild plants are recorded). Each overlay changes with zoom (see below), and the legend reads the view as you move. Tap any point for its zone, frost dates, measured topsoil (texture, pH, drainage, organic matter) with a full horizon profile, and the native species recorded in that county. Right-click or long-press for more; every screen is a shareable link. |
| **Filters** | The plant overlay and lists filter by **growth form** (trees, shrubs, herbs, grasses, vines, succulents), **lifespan and seasonal behavior** (annual, biennial, perennial; evergreen, deciduous; flowering, fruiting, leaf-out or fall color in a chosen month), and **botanical group** (flowering plants, monocots, orchids, conifers, ferns, lycophytes, mosses), plus a native-only switch. |
| **Identify** | Take a photo; an image classifier running in the browser names the plant. Candidates are re-ranked by how often each species is recorded in the county where the photo was taken, labeled by calibrated confidence, and led by the genus when only the genus is certain. Then they're paired with a care guide fitted to your zone. |
| **Design** | A studio around one colour. Drag on the painter's (RYB) wheel, in shades, pure hues and tints, and the harmony arms swing to the partner hues while the partner plants gather on the wheel at their own colours. Readings say how the colour behaves in a garden: warm or cool, tint or shade, whether it stands out against leaves, harmony strength, months in colour, and what still reads at dusk. A 60·30·10 palette, a 12 ft border plan, a bloom calendar and the partner list follow, all linked: hover a plant anywhere and it lights everywhere. |
| **Saved** | Places and plants saved in this browser; no account. |
| **Plants** | A curated library of 129 garden plants (natives by region plus popular non-natives) with hardiness, sun, water, pH, soil, size, bloom colors and months. |

## How each feature is computed

- **Zoom.** Each overlay is built in stages, so zooming in reveals finer data instead of a bigger blur. The hardiness and soil colours step back as you zoom (full strength to zoom 7, half by zoom 14), and over the street and terrain maps they multiply into the map, so roads, parcels and labels stay legible. Soil adds the measured SSURGO map-unit outlines from zoom 13. Plants trade the heat map for individual sightings from zoom 13.
- **The legend reads the view.** Zones: which zones the view spans (sampled on a 9×9 grid from the local lookup), the rest of the ramp dimmed; from zoom 7, the zone under the centre, its frost dates and how many library plants are hardy there. Soil: at street level, the measured soil under the centre (SSURGO). Plants: how many species are recorded in view and the four most recorded, each a link.

- **Hardiness zones** come from PRISM Climate Group / Oregon State University grids of the 1991–2020 average annual extreme minimum temperature, the source of the 2023 USDA map. `scripts/build_hardiness.py` turns them into map tiles and a compact lookup grid. The resampled layer is **not the official USDA Plant Hardiness Zone Map**, and the app says so.
- **Soil at a point** comes from a live SQL query to USDA-NRCS Soil Data Access (SSURGO), which returns the surface horizon of the dominant components. Texture class is computed from the sand/silt/clay percentages with the USDA texture triangle. The soil map layers come from ISRIC SoilGrids (0–5 cm) and the SSURGO WMS.
- **Native plants** come from the iNaturalist species counts for the county, limited to research-grade records of taxa established as native.
- **Filters** run as taxonomy set operations. Growth forms are genus lists resolved to iNaturalist taxon IDs, and botanical groups are exact clades. Within a category the choices combine as a union; across categories they combine as an intersection, using known ancestry (for example, trees ∩ cone-bearing = conifer genera). Seasonal states use iNaturalist phenology annotations for the chosen month. Lifespan isn't in iNaturalist, so the app takes the most-recorded species in view and classifies them with Kew's World Checklist of Vascular Plants.
- **Photo identification** uses Pl@ntNet's MobileNetV4 Hybrid-M model trained for PlantCLEF 2024 (7,806 species), run with ONNX Runtime Web. The model ships with the app, compressed from 79 MB to 30 MB (see below); it downloads on first use, is cached, and then works offline. Photos never leave the device.
- **Location ranking** finds the county where the plant is, using the GPS tag in the photo, then the spot picked on the map, then the device's location. It weights each candidate by how often iNaturalist records it there. With no location, plants in Kew's US checklist are favored. The app ranks immediately and re-ranks if a slow GPS fix arrives later.
- **Color theory** maps each bloom color onto the RYB wheel and scores companions by six schemes: complementary, split-complementary, analogous, triadic, monochromatic and neutral. It then filters companions by growing conditions and staggers bloom times.

### Photo ID accuracy

Measured on 320 iNaturalist photos of 80 common US species, all in the model's species list (`scripts/fetch_eval_photos.py`, `scripts/fetch_eval_counties.py`, `scripts/eval_photo_model.py`). For the county ranking, each photo is ranked with the plants recorded in its own county, minus the photo itself.

| Setup | Right species first | Right species in the 6 shown | Right genus first |
|---|---|---|---|
| Previous: Conv-S model, no location | 36.9% | 72.8% | 53.8% |
| Conv-S, county ranking | 59.7% | 81.2% | 69.7% |
| **Shipped: Hybrid-M, county ranking** | **69.1%** | **91.9%** | **81.9%** |
| Shipped model, no location available | 45.3% | 82.8% | 70.0% |
| Pl@ntNet's large ViT-B model, county ranking (too heavy for phones) | 78.4% | 95.6% | 90.3% |

**Confidence labels are calibrated on the same set.** Results scored 0.85 or higher ("Very likely") were right about 90% of the time; 0.6–0.85 ("Likely") about 70%; below that ("Possible match") about half the time. When the top species scored under 0.5 but its genus held 70% or more of the score, the genus was right in all 30 such photos, so the app leads with the genus in that case. Averaging each photo with its mirror image made no difference, so the app doesn't do it.

With 320 photos, treat these figures as accurate to about ±5 points.

### Photo model compression

80% of the original Conv-S model's 50 MB is the final layer that maps image features to 7,806 species. `scripts/compress_model.py` stores that layer as 8-bit integers and the convolutions as 16-bit floats, while all the math still runs at full 32-bit precision. The shipped Hybrid-M model goes from 79 MB to 30 MB and gives the same top answer as the original on 98.8% of test photos. Other options tested on Conv-S:

| Conv-S variant | Size | Correct #1 (model only) | Same #1 as original |
|---|---|---|---|
| Original (32-bit) | 49.9 MB | 28.7% | n/a |
| 16-bit body, 8-bit classifier | 15.1 MB | 28.7% | 99.1% |
| All 16-bit | 25.0 MB | 28.7% | 99.7% |
| All 8-bit | 12.7 MB | 25.6% | 84.7% |
| 16-bit body, 4-bit classifier | 11.3 MB | 28.1% | 87.5% |

In ONNX Runtime Web (single-threaded, laptop CPU), Hybrid-M takes about 480 ms per photo against 165 ms for Conv-S; expect 1–2 seconds on a phone.

### Known limits

- The photo model was trained mostly on European and widespread garden flora. About half of common US species, including red maple, white oak and flowering dogwood, aren't in its species list, so it can't name them; the accuracy figures above cover only species it knows. It also confuses close relatives (on one test photo it put *Rudbeckia amplexicaulis* above *R. hirta*), which the genus call and the list of alternatives are there to catch. Training on US photos is the way past this.
- Some browsers strip the GPS tag from photos chosen from the library; the app then falls back to the map spot or device location.
- iNaturalist data reflects where people record plants, not a full census.
- Urban map units often have no soil lab data; the app says so and doesn't guess.

## Design principles

The interface follows the principles of the MulviumSOS design system, adapted for a map:

- **Colour is meaning.** Paper and ink are the ground. One terracotta accent marks the chosen option, focus, and the single filled action on a screen. Green, amber and red mean good, watch and bad. Data (zones, soil, bloom colours) carries its own colours.
- **Flat surfaces.** Separated by one tone step or a hairline. No shadows, gradients, pills, glows or tinted chips. A border appears only where it is the affordance (a field, a surface floating over the map).
- **A screen answers one question first.** A place opens with one sentence (zone, soil, how many species), then figures as tiles, then lists as rows, then the full soil profile.
- **Type.** Source Serif 4 names things; Work Sans does the rest.
- **Motion.** Motion is applied by named principle in `src/styles.css`: staggered arrival, presses that give, a sheet with detents, rubber banding and follow-through, arcs for map flights, transitions (not keyframes) for state so motion can be interrupted, a bloom at the end of a save or a confident ID, and everything reduced when the system asks.
- **Every chart has a menu** (right-click or ⋯): export SVG, export CSV, copy the data.
- **Sourcing shows its working.** Data and sources (in the menu) lists every source and its terms.

### The proof bar

Each check exits non-zero on failure:

```bash
npm run check:design
```

`check:design` is a static check of the source. It looks for emoji used as icons, gradients, drop shadows, pill radii and hard-coded colours outside data.

```bash
npm run build && npm run preview
```

```bash
npm run e2e
```

`e2e` runs in a real browser against the build, on a desktop and an iPhone 13, across twelve screens. It checks:

- No serious or critical axe-core (WCAG 2 A/AA) violations.
- At most one filled action per screen.
- No headings ending in a period, no pills, no eyebrows, no emoji.
- No console errors.
- Deep links and Back work.
- A tap on the map opens the place in under 400 ms.

It needs Playwright (`npm i -D playwright && npx playwright install chromium`, once).

## Data sources and licenses

| Source | Used for | Terms |
|---|---|---|
| PRISM Climate Group, Oregon State University | Hardiness zones | Public data; "not the official USDA map" disclaimer shown |
| USDA-NRCS Soil Data Access / SSURGO | Point soil data, survey polygons | Public domain |
| ISRIC SoilGrids | Soil property layers | CC BY 4.0 |
| iNaturalist API | Native species, plant heat map, phenology, reference photos | Public API; photos carry their own licenses, shown in the app |
| Royal Botanic Gardens, Kew: WCVP | Lifespan, growth form, US native status | CC BY 4.0 |
| Pl@ntNet MobileNetV4 Hybrid-M (PlantCLEF 2024) | On-device photo ID (compressed copy in `public/models`) | Apache-2.0; see `public/models/NOTICE.txt` |
| Esri ArcGIS Online basemaps | Map, satellite, labels, terrain | Esri terms of use; attribution shown |
| OpenStreetMap Nominatim | Place search | ODbL; rate-limited to one request per second |

## Run it

Step-by-step instructions for your computer or phone are in [RUNNING.md](RUNNING.md).

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

`npm run build` writes a static site to `dist/`, which any static host can serve.

## Rebuild the bundled data

The generated files in `public/data` and `src/data/taxa.json` are committed. To regenerate them:

```bash
python3 scripts/build_hardiness.py <prism_phzm_dir> public/data
```

```bash
python3 scripts/build_lifeforms.py <wcvp_dir> public/data/lifeforms.json
```

```bash
node scripts/build_taxa.mjs
```

`public/data/plantnet-labels.json` is the class list of the Pl@ntNet model (species binomials in output order), taken from the model's Hugging Face repository (revision `119d3f3b`).

`public/models/plantnet-mnv4hm-pc24.onnx` is built from Pl@ntNet's Hybrid-M model with `scripts/compress_model.py` (instructions in the script).
