#!/usr/bin/env python3
"""
For each test photo from fetch_eval_photos.py, look up its iNaturalist county
and the plant species recorded there (top 500, as the app does), so
eval_photo_model.py can score the app's location ranking. Writes
<photos>/county.json. About 4 minutes at iNaturalist's 1 request/second.

    python3 scripts/fetch_eval_counties.py eval/photos
"""
man = json.load(open(f"{photos}/manifest.json"))
UA = {"User-Agent": "plant-model-eval/0.1"}
def get(url):
    for i in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r: return json.load(r)
        except Exception: time.sleep(3 * (i + 1))
    raise RuntimeError(url)
ids = [m["obs"] for m in man]; obs = {}
for i in range(0, len(ids), 100):
    for o in get("https://api.inaturalist.org/v1/observations?" + urllib.parse.urlencode({"id": ",".join(map(str, ids[i:i+100])), "per_page": 100}))["results"]:
        obs[o["id"]] = {"place_ids": o.get("place_ids", []), "month": (o.get("observed_on_details") or {}).get("month")}
    time.sleep(1.1)
allp = sorted({p for o in obs.values() for p in o["place_ids"]})
level = {}
for i in range(0, len(allp), 100):
    for p in get("https://api.inaturalist.org/v1/places/" + ",".join(map(str, allp[i:i+100])))["results"]:
        level[p["id"]] = p.get("admin_level")
    time.sleep(1.1)
counties = {}
for m in man:
    o = obs.get(m["obs"], {}); c = [p for p in o.get("place_ids", []) if level.get(p) == 20]
    m["county"] = c[0] if c else None; m["month"] = o.get("month")
need = sorted({m["county"] for m in man if m["county"]})
print(len(need), "counties", file=sys.stderr)
for n, c in enumerate(need):
    q = urllib.parse.urlencode({"place_id": c, "taxon_id": 47126, "per_page": 500, "quality_grade": "research,needs_id"})
    counties[c] = {r["taxon"]["name"]: r["count"] for r in get(f"https://api.inaturalist.org/v1/observations/species_counts?{q}")["results"]}
    time.sleep(1.1)
json.dump({"manifest": man, "counties": counties}, open(f"{photos}/county.json", "w"))
print("done", file=sys.stderr)
