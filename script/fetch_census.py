#!/usr/bin/env python3
"""
Fetch Census tract data (child poverty + births proxy) for Dallas, Oakland,
Spartanburg. Outputs CSV/JSON with ALL tracts (no filtering by poverty rate).
Use this CSV in your Google Sheet so the map has every tract and the slider
works correctly.

Usage: python fetch_census.py
"""

import csv
import json
import os
import urllib.parse
import urllib.request
from urllib.error import HTTPError
from typing import Optional

# Paste your Census API key here (get one at https://api.census.gov/data/key_signup.html)
CENSUS_API_KEY = ""

ACS_YEAR = 2022
BASE = f"https://api.census.gov/data/{ACS_YEAR}/acs/acs5"

# Child poverty: B17020_003E (under 6) + _004E (6-11) + _005E (12-17) = children in poverty
# Total children: above + B17020_011E + _012E + _013E (at or above poverty)
# Births proxy: B13002_002E = women who had a birth in past 12 months
# (state, county, tract are returned automatically with for=tract:* and in=state/county)
CENSUS_VARS = [
    "NAME",
    "B17020_003E", "B17020_004E", "B17020_005E",
    "B17020_011E", "B17020_012E", "B17020_013E",
    "B13002_002E",
]

COUNTIES = [
    {"state": "48", "county": "113", "city": "Dallas"},
    {"state": "06", "county": "001", "city": "Oakland"},
    {"state": "45", "county": "083", "city": "Spartanburg"},
]


def fetch_tracts(state: str, county: str) -> list:
    vars_str = ",".join(CENSUS_VARS)
    # Census API expects separate in=state:XX and in=county:XXX for tract-level
    params = [
        ("get", vars_str),
        ("for", "tract:*"),
        ("in", f"state:{state}"),
        ("in", f"county:{county}"),
        ("key", CENSUS_API_KEY),
    ]
    url = f"{BASE}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"User-Agent": "census-births/1.0"})
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode())
    except HTTPError as e:
        body = e.read().decode() if e.fp else ""
        raise RuntimeError(f"Census API error {e.code}: {body}") from e


def to_num(v) -> int:
    try:
        return int(v)
    except (ValueError, TypeError):
        return 0


def compute_rate(row: dict) -> Optional[float]:
    below = to_num(row.get("B17020_003E", 0)) + to_num(row.get("B17020_004E", 0)) + to_num(row.get("B17020_005E", 0))
    above = to_num(row.get("B17020_011E", 0)) + to_num(row.get("B17020_012E", 0)) + to_num(row.get("B17020_013E", 0))
    total = below + above
    if total == 0:
        return None
    return (below / total) * 100


def main():
    if not CENSUS_API_KEY or CENSUS_API_KEY == "your_key_here":
        print("Set CENSUS_API_KEY at the top of this script.")
        return 1

    script_dir = os.path.dirname(os.path.abspath(__file__))
    out_dir = os.path.join(script_dir, "..", "data")
    os.makedirs(out_dir, exist_ok=True)

    all_rows = []
    for co in COUNTIES:
        state, county, city = co["state"], co["county"], co["city"]
        print(f"Fetching {city} (state {state}, county {county})...")
        data = fetch_tracts(state, county)
        headers = data[0]
        for row in data[1:]:
            obj = dict(zip(headers, row))
            geoid = f"{obj['state']}{obj['county']}{obj['tract']}"
            rate = compute_rate(obj)
            births = to_num(obj.get("B13002_002E", 0))
            # Column names match Google Sheet / website (all tracts, no filter)
            all_rows.append({
                "county_label": city,
                "GEOID_TRACT": geoid,
                "NAME": obj.get("NAME", ""),
                "child_poverty_pct_est": f"{rate:.2f}" if rate is not None else "",
                "births_past12mo_proxy_est": births,
            })

    csv_path = os.path.join(out_dir, "tract_data.csv")
    fieldnames = ["county_label", "GEOID_TRACT", "NAME", "child_poverty_pct_est", "births_past12mo_proxy_est"]
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        w.writerows(all_rows)
    print(f"Wrote {len(all_rows)} rows to {csv_path}")

    json_path = os.path.join(out_dir, "tract_data.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(all_rows, f, indent=2)
    print(f"Wrote JSON to {json_path}")

    print("\nAll tracts written (no poverty filter). Import tract_data.csv into a Google Sheet tab so the map has full data.")
    return 0


if __name__ == "__main__":
    exit(main())
