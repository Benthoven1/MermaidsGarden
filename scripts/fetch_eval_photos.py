#!/usr/bin/env python3
"""
Download a labeled test set for the photo model: research-grade iNaturalist
photos (CC BY / CC BY-NC / CC0) of the most-recorded US plant species that are
in the model's species list. 80 species x 4 photos by default. For local
evaluation only; the photos are not redistributed.

    python3 scripts/fetch_eval_photos.py eval/photos public/data/plantnet-labels.json
"""
UA = {"User-Agent": "plant-model-eval/0.1"}
def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r: return json.load(r)
        except Exception as e: time.sleep(2 * (i + 1))
    raise RuntimeError(url)
# Most-observed vascular plant species in the US
species = []
for page in (1, 2, 3):
    q = urllib.parse.urlencode({"place_id": 1, "taxon_id": 211194, "rank": "species", "quality_grade": "research", "per_page": 200, "page": page})
    species += [r["taxon"] for r in get(f"https://api.inaturalist.org/v1/observations/species_counts?{q}")["results"]]
    time.sleep(1.1)
known = [t for t in species if t["name"] in labels]
print(f"top {len(species)} US species; {len(known)} in model labels", file=sys.stderr)
# Spread picks across the list (common and less common)
step = max(1, len(known) // 80); picks = known[::step][:80]
manifest = []
for t in picks:
    q = urllib.parse.urlencode({"taxon_id": t["id"], "place_id": 1, "quality_grade": "research", "photos": "true", "per_page": 30, "order_by": "id", "order": "desc", "photo_license": "cc-by,cc-by-nc,cc0"})
    obs = get(f"https://api.inaturalist.org/v1/observations?{q}")["results"]
    n = 0
    for o in obs:
        if n == 4: break
        url = o["photos"][0]["url"].replace("square", "medium")
        fn = f"{t['name'].replace(' ', '_')}__{o['id']}.jpg"
        try:
            urllib.request.urlretrieve(url, os.path.join(out, fn)); n += 1
            manifest.append({"file": fn, "species": t["name"], "obs": o["id"]})
        except Exception: pass
    time.sleep(1.1)
json.dump(manifest, open(os.path.join(out, "manifest.json"), "w"))
print(len(manifest), "photos of", len(picks), "species", file=sys.stderr)
