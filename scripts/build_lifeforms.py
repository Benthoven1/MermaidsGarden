#!/usr/bin/env python3
"""
Build a compact lifespan / growth-form / US-nativity table for US plants from
Kew's World Checklist of Vascular Plants (WCVP, CC BY 4.0).

Download and unzip https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip, then:

    python3 scripts/build_lifeforms.py <wcvp_dir> public/data/lifeforms.json

Output: {"v":1, "source": ..., "species": {"Genus species": "<code>"}}
  code = lifespan letters (a=annual, b=biennial, p=perennial; any combination)
         + "|" + form (t=tree, s=shrub, v=vine/climber, h=herb, e=epiphyte, "" unknown)
         + "|" + US status (n=native somewhere in the US, i=introduced only)
With --synonyms, synonyms are included and point at the accepted species' code.
"""
import csv, json, re, sys

csv.field_size_limit(10**9)
US_REGIONS = {"73", "74", "75", "76", "77", "78"}  # TDWG level-2 regions of the lower 48
US_AREAS = {"ASK", "HAW"}                           # Alaska, Hawaii


def lifespan(desc: str) -> str:
    d = desc.lower()
    if not d:
        return ""
    out = ""
    if "annual" in d:
        out += "a"
    if "biennial" in d:
        out += "b"
    if re.search(r"perennial|geophyte|tree|shrub|liana|bamboo|epiphyte|helophyte|lithophyte|succulent|climber|hydrosubshrub", d):
        out += "p"
    return out


def form(desc: str) -> str:
    d = desc.lower()
    if not d:
        return ""
    if "tree" in d and "shrub" not in d:
        return "t"
    if "climb" in d or "liana" in d or "scrambl" in d or d == "climber":
        return "v"
    if "shrub or tree" in d or "shrub" in d:
        return "s"
    if "epiphyt" in d:
        return "e"
    return "h"


def main():
    src, out = [a for a in sys.argv[1:] if not a.startswith("--")][:2]
    us_status = {}  # accepted plant_name_id -> "n" or "i"
    with open(f"{src}/wcvp_distribution.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="|"):
            if row["extinct"] == "1" or row["location_doubtful"] == "1":
                continue
            if row["region_code_l2"] in US_REGIONS or row["area_code_l3"] in US_AREAS:
                pid = row["plant_name_id"]
                native = row["introduced"] != "1"
                if native:
                    us_status[pid] = "n"
                else:
                    us_status.setdefault(pid, "i")

    accepted = {}   # id -> (name, code)
    synonyms = []   # (name, accepted_id)
    binomial = re.compile(r"^[A-Z][a-z-]+ [a-z-]+$")
    with open(f"{src}/wcvp_names.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="|"):
            if row["taxon_rank"] != "Species":
                continue
            name = row["taxon_name"]
            if not binomial.match(name):
                continue
            if row["taxon_status"] == "Accepted":
                pid = row["plant_name_id"]
                if pid not in us_status:
                    continue
                desc = row["lifeform_description"]
                accepted[pid] = (name, f"{lifespan(desc)}|{form(desc)}|{us_status[pid]}")
            elif row["accepted_plant_name_id"]:
                synonyms.append((name, row["accepted_plant_name_id"]))

    species = {name: code for name, code in accepted.values()}
    # iNaturalist follows Kew's (POWO) taxonomy for plants, so accepted names
    # match nearly everything. Pass --synonyms to include synonyms as well (~5x larger).
    if "--synonyms" in sys.argv:
        for name, acc in synonyms:
            if acc in accepted and name not in species:
                species[name] = accepted[acc][1]
    payload = {
        "v": 1,
        "source": "World Checklist of Vascular Plants (WCVP), Royal Botanic Gardens, Kew. CC BY 4.0.",
        "species": dict(sorted(species.items())),
    }
    with open(out, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)
    known = sum(1 for c in accepted.values() if c[1].split("|")[0])
    print(f"{len(accepted)} accepted US species ({known} with lifespan), {len(species)} names incl. synonyms")


if __name__ == "__main__":
    main()
