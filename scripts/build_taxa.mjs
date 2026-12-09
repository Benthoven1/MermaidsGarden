#!/usr/bin/env node
// Resolve the plant groups used by the map filters to iNaturalist taxon IDs
// (with ancestry, so filters can be intersected). Writes src/data/taxa.json.
//   node scripts/build_taxa.mjs
import { writeFileSync } from "node:fs";

const PLANTAE = 47126;

// Groups are named lists of taxa. Each entry is "Name" or "Name:rank".
export const GROUPS = {
  // Botanical & reproductive groups (clades)
  angiosperms: ["Angiospermae:subphylum"],
  monocots: ["Liliopsida:class"],
  conifers: ["Pinopsida:class"],
  gymnosperms: ["Pinopsida:class", "Cycadopsida:class", "Gnetopsida:class", "Ginkgoopsida:class"],
  ferns: ["Polypodiopsida:class"],
  lycophytes: ["Lycopodiopsida:class"],
  bryophytes: ["Bryophyta:phylum", "Marchantiophyta:phylum", "Anthocerotophyta:phylum"],
  orchids: ["Orchidaceae:family"],
  // Growth forms (predominant form of the genus/family in the US flora)
  trees: [
    "Abies", "Acer", "Aesculus", "Ailanthus", "Albizia", "Alnus", "Arbutus", "Betula", "Calocedrus", "Carpinus",
    "Carya", "Castanea", "Catalpa", "Celtis", "Cercis", "Chamaecyparis", "Cladrastis", "Diospyros", "Fagus",
    "Fraxinus", "Ginkgo", "Gleditsia", "Gymnocladus", "Halesia", "Hesperocyparis", "Juglans", "Larix",
    "Liquidambar", "Liriodendron", "Maclura", "Magnolia", "Malus", "Metasequoia", "Morus", "Nyssa", "Ostrya",
    "Oxydendrum", "Parkinsonia", "Paulownia", "Persea", "Picea", "Pinus", "Platanus", "Populus", "Prosopis",
    "Pseudotsuga", "Pyrus", "Quercus", "Robinia", "Sabal", "Sassafras", "Sequoia", "Sequoiadendron", "Sorbus",
    "Taxodium", "Thuja", "Tilia", "Triadica", "Tsuga", "Ulmus", "Umbellularia", "Washingtonia", "Eucalyptus",
  ],
  shrubs: [
    "Rhododendron", "Kalmia", "Vaccinium", "Gaylussacia", "Viburnum", "Rosa", "Rubus", "Ribes", "Ceanothus",
    "Arctostaphylos", "Larrea", "Ericameria", "Chrysothamnus", "Purshia", "Cercocarpus", "Symphoricarpos",
    "Spiraea", "Physocarpus", "Hydrangea", "Lindera", "Cephalanthus", "Sambucus", "Corylus", "Hamamelis",
    "Aronia", "Clethra", "Itea", "Euonymus", "Berberis", "Ligustrum", "Lantana", "Callicarpa", "Baccharis",
    "Morella", "Comptonia", "Leucothoe", "Pieris", "Gaultheria", "Rhus", "Fallugia", "Encelia", "Frangula",
    "Cotoneaster", "Pyracantha", "Buxus", "Forsythia", "Syringa", "Philadelphus", "Weigela", "Elaeagnus",
    "Nandina", "Fothergilla", "Calycanthus", "Diervilla", "Shepherdia", "Amorpha", "Holodiscus", "Heteromeles",
    "Garrya", "Adenostoma", "Ilex", "Kalmia", "Hypericum", "Ageratina", "Fouquieria", "Krameria", "Atriplex",
  ],
  vines: [
    "Vitis", "Parthenocissus", "Toxicodendron", "Clematis", "Campsis", "Bignonia", "Wisteria", "Hedera",
    "Celastrus", "Smilax", "Passiflora", "Apios", "Dioscorea", "Gelsemium", "Menispermum", "Aristolochia",
    "Mikania", "Echinocystis", "Sicyos", "Pueraria", "Bougainvillea", "Calystegia", "Convolvulus", "Humulus",
    "Ampelopsis", "Lonicera", "Ipomoea",
  ],
  graminoids: ["Poaceae:family", "Cyperaceae:family", "Juncaceae:family", "Typhaceae:family"],
  succulents: ["Cactaceae:family", "Crassulaceae:family", "Aizoaceae:family", "Agave", "Yucca", "Hesperaloe", "Dasylirion"],
  // Leaf habit
  deciduousConifers: ["Larix", "Taxodium", "Metasequoia"],
  broadleafEvergreens: [
    "Kalmia", "Arctostaphylos", "Arbutus", "Umbellularia", "Larrea", "Heteromeles", "Gaultheria", "Leucothoe",
    "Pieris", "Buxus", "Sabal", "Washingtonia", "Ceanothus", "Persea", "Gelsemium", "Hedera", "Ilex", "Rhododendron",
    "Magnolia", "Morella", "Nandina", "Garrya", "Adenostoma", "Eucalyptus",
  ],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function resolve(entry) {
  const [name, rank = "genus"] = entry.split(":");
  const url = `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(name)}&rank=${rank}&is_active=true&per_page=10`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": "mermaids-garden-build" } });
    if (res.status === 429) { await sleep(2000 * (attempt + 1)); continue; }
    const json = await res.json();
    const hit = json.results.find(
      (t) => t.name === name && t.rank === rank && (t.ancestor_ids ?? []).includes(PLANTAE),
    );
    if (!hit) throw new Error(`No iNaturalist plant taxon for ${entry}`);
    return { id: hit.id, rank, ancestors: hit.ancestor_ids.filter((a) => a !== hit.id) };
  }
  throw new Error(`Rate limited resolving ${entry}`);
}

const taxa = {};
const unique = [...new Set(Object.values(GROUPS).flat())];
const missing = [];
for (const entry of unique) {
  const name = entry.split(":")[0];
  try {
    taxa[name] = await resolve(entry);
    process.stdout.write(".");
  } catch (err) {
    missing.push(entry);
    console.log(`\n${err.message}`);
  }
  await sleep(700); // iNaturalist asks for <= ~1 req/sec
}
const groups = Object.fromEntries(
  Object.entries(GROUPS).map(([k, list]) => [
    k,
    [...new Set(list.map((e) => e.split(":")[0]))].filter((n) => taxa[n]),
  ]),
);
if (missing.length) console.log(`skipped: ${missing.join(", ")}`);
writeFileSync(new URL("../src/data/taxa.json", import.meta.url), JSON.stringify({ taxa, groups }, null, 1) + "\n");
console.log(`\nresolved ${unique.length} taxa`);
