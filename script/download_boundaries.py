#!/usr/bin/env python3
"""
One-time download: fetch tract boundary GeoJSON for Dallas, Oakland, Spartanburg
from Census TIGERweb (no API key required). Writes data/tract_boundaries.json

Usage: python3 script/download_boundaries.py
"""

import json
import os
import urllib.request
import urllib.parse

COUNTIES = [
    {"state": "48", "county": "113", "city": "Dallas"},
    {"state": "06", "county": "001", "city": "Oakland"},
    {"state": "45", "county": "083", "city": "Spartanburg"},
]


def tiger_url(state: str, county: str) -> str:
    where = f"STATE='{state}' AND COUNTY='{county}'"
    base = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/0/query"
    params = {
        "where": where,
        "outFields": "GEOID,STATE,COUNTY,TRACT,NAME",
        "returnGeometry": "true",
        "outSR": "4326",
        "f": "geojson",
    }
    return f"{base}?{urllib.parse.urlencode(params)}"


def fetch(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "census-births/1.0"})
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())


def main() -> int:
    script_dir = os.path.dirname(os.path.abspath(__file__))
    out_dir = os.path.join(script_dir, "..", "data")
    os.makedirs(out_dir, exist_ok=True)

    all_features = []
    for co in COUNTIES:
        state, county, city = co["state"], co["county"], co["city"]
        url = tiger_url(state, county)
        print(f"Fetching boundaries: {city} ({state}/{county})...")
        geojson = fetch(url)
        if geojson.get("features"):
            for f in geojson["features"]:
                f.setdefault("properties", {})
                f["properties"]["CITY"] = city
                p = f["properties"]
                if not p.get("GEOID") and p.get("STATE"):
                    st = str(p.get("STATE") or "")
                    co = str(p.get("COUNTY") or "").zfill(3)
                    tr = str(p.get("TRACT") or "").zfill(6)
                    p["GEOID"] = f"{st}{co}{tr}"
                all_features.append(f)
            print(f"  {len(geojson['features'])} tracts")

    merged = {"type": "FeatureCollection", "features": all_features}
    out_path = os.path.join(out_dir, "tract_boundaries.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(merged, f)
    print(f"Wrote {len(all_features)} tract boundaries to {out_path}")
    return 0


if __name__ == "__main__":
    exit(main())
