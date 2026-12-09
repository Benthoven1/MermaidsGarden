# Mermaid's Garden

A map of the United States for plants and flowers. It works like a street map, with layers for hardiness zones, soil and plant life in place of traffic and transit.

It is a static web app (installable on a phone as a PWA). It needs **no API keys and no accounts**, and **nothing in it is generative**: every answer comes from published datasets or a fixed, on-device image classifier.

## What it does

| | |
|---|---|
| **Explore** | Map, Satellite, Hybrid and Terrain base maps. Overlays: **USDA hardiness zones** (2023), **soil** (pH, clay, sand, organic carbon, or the SSURGO survey polygons), and **plants** (a heat map of where wild plants are recorded). Tap any point for its zone, frost dates, measured topsoil (texture, pH, drainage, organic matter) with a full horizon profile, and the native species recorded in that county. |
| **Filters** | The plant overlay and lists filter by **growth form** (trees, shrubs, herbs, grasses, vines, succulents), **lifespan and seasonal behavior** (annual, biennial, perennial; evergreen, deciduous; flowering, fruiting, leaf-out or fall color in a chosen month), and **botanical group** (flowering plants, monocots, orchids, conifers, ferns, lycophytes, mosses), plus a native-only switch. |
| **Identify** | Take a photo; an image classifier running in the browser names the plant. Candidates are re-ranked by whether the species is recorded in your county and whether it grows in the US, then paired with a care guide fitted to your zone. |
| **Design** | Pick a plant (or a color) and get color harmonies on the painter's (RYB) wheel, companion plants that share its light, water, zone and bloom window, a layered bed plan with odd-numbered drifts, and a bloom calendar. |
| **Plants** | A curated library of 129 garden plants (natives by region plus popular non-natives) with hardiness, sun, water, pH, soil, size, bloom colors and months. |

## How each feature is computed

- **Hardiness zones** come from PRISM Climate Group / Oregon State University grids of the 1991–2020 average annual extreme minimum temperature, the source of the 2023 USDA map. `scripts/build_hardiness.py` turns them into map tiles and a compact lookup grid. The resampled layer is **not the official USDA Plant Hardiness Zone Map**, and the app says so.
- **Soil at a point** comes from a live SQL query to USDA-NRCS Soil Data Access (SSURGO), which returns the surface horizon of the dominant components. Texture class is computed from the sand/silt/clay percentages with the USDA texture triangle. The soil map layers come from ISRIC SoilGrids (0–5 cm) and the SSURGO WMS.
- **Native plants** come from the iNaturalist species counts for the county, limited to research-grade records of taxa established as native.
- **Filters** run as taxonomy set operations. Growth forms are genus lists resolved to iNaturalist taxon IDs, and botanical groups are exact clades. Within a category the choices combine as a union; across categories they combine as an intersection, using known ancestry (for example, trees ∩ cone-bearing = conifer genera). Seasonal states use iNaturalist phenology annotations for the chosen month. Lifespan isn't in iNaturalist, so the app takes the most-recorded species in view and classifies them with Kew's World Checklist of Vascular Plants.
- **Photo identification** uses Pl@ntNet's MobileNetV4 model trained for PlantCLEF 2024 (7,806 species), run with ONNX Runtime Web. The model ships with the app, compressed from 50 MB to 15 MB (see below); it downloads on first use, is cached, and then works offline. Photos never leave the device. Location re-ranking uses iNaturalist county records and Kew's US checklist.
- **Color theory** maps each bloom color onto the RYB wheel and scores companions by six schemes: complementary, split-complementary, analogous, triadic, monochromatic and neutral. It then filters companions by growing conditions and staggers bloom times.

### Photo model compression

The original model is 50 MB, and 80% of that is the final layer that maps image features to 7,806 species. `scripts/compress_model.py` stores that layer as 8-bit integers and the rest as 16-bit floats, while all the math still runs at full 32-bit precision. The result is 15 MB (13 MB gzipped). Tested on 320 iNaturalist photos of 80 common US species, all in the model's species list:

| Model | Size | Correct #1 | Correct in top 5 | Same #1 as original | With the app's US ranking: #1 / in the 6 shown |
|---|---|---|---|---|---|
| Original (32-bit) | 49.9 MB | 28.7% | 59.4% | n/a | 36.9% / 72.8% |
| **Shipped (16-bit body, 8-bit classifier)** | **15.1 MB** | **28.7%** | **58.1%** | **99.1%** | **37.2% / 72.8%** |
| All 16-bit | 25.0 MB | 28.7% | 58.4% | 99.7% | n/a |
| All 8-bit | 12.7 MB | 25.6% | 55.9% | 84.7% | n/a |
| 16-bit body, 4-bit classifier | 11.3 MB | 28.1% | 57.2% | 87.5% | n/a |

In ONNX Runtime Web the compressed model loads about 12× faster and takes about 13 ms longer per photo (86 vs. 73 ms on a laptop CPU).

### Known limits

- The photo model was trained mostly on European and widespread garden flora. About half of common US native species, many oaks and maples among them, are not in its label set, and it can confuse close relatives (in testing it put *Rudbeckia amplexicaulis* above *R. hirta*). The app shows several candidates and their match scores, and warns when confidence is low.
- iNaturalist data reflects where people record plants, not a full census.
- Urban map units often have no soil lab data; the app says so and doesn't guess.

## Data sources and licenses

| Source | Used for | Terms |
|---|---|---|
| PRISM Climate Group, Oregon State University | Hardiness zones | Public data; "not the official USDA map" disclaimer shown |
| USDA-NRCS Soil Data Access / SSURGO | Point soil data, survey polygons | Public domain |
| ISRIC SoilGrids | Soil property layers | CC BY 4.0 |
| iNaturalist API | Native species, plant heat map, phenology, reference photos | Public API; photos carry their own licenses, shown in the app |
| Royal Botanic Gardens, Kew: WCVP | Lifespan, growth form, US native status | CC BY 4.0 |
| Pl@ntNet MobileNetV4 (PlantCLEF 2024) | On-device photo ID (compressed copy in `public/models`) | Apache-2.0; see `public/models/NOTICE.txt` |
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

`public/models/plantnet-mnv4s-pc24.onnx` is built from the original model with `scripts/compress_model.py` (instructions in the script).
