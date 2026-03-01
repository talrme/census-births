# Sheet validation – Census Births Data

Your sheet: [Census Births Data](https://docs.google.com/spreadsheets/d/14M-8dIwfqfAD_0nKMZuDOKegwUx_9rwUG9pqpxUfAd8/edit?usp=sharing)

## Columns the website uses

| Your column               | Used as        | Notes |
|---------------------------|----------------|--------|
| `GEOID_TRACT` (B)         | Join to map    | Normalized to 11 digits (leading zeros) to match Census GEOID in boundaries |
| `county_label` (A)        | City/area name | Shown in hover and used for city totals |
| `child_poverty_pct_est` (D) | Child poverty % | Slider filters tracts ≥ this threshold (default 20%) |
| `births_past12mo_proxy_est` (M) | Births proxy  | Summed by county for totals; shown in hover |

Optional for hover: `NAME` (tract name).

## GEOID join

- **Boundaries** (from `npm run boundaries`): each feature has `properties.GEOID` (11-character FIPS: state 2 + county 3 + tract 6).
- **Sheet:** `GEOID_TRACT` may be 10 digits (e.g. `6001403501`) when state is 06. The site pads with a leading zero so `6001403501` → `06001403501` for joining.

## Using the sheet with the map

**No API key needed:** Share the sheet with **"Anyone with the link can view"**. On the map, paste the Sheet ID or full URL and leave the API key empty. The site uses [Opensheet](https://opensheet.elk.sh) to read the sheet — no "Publish to web" required. Set **Tab name** if your data is not on "Sheet1".

**With API key:** Alternatively, use a [Google Sheets API key](https://console.cloud.google.com/) (enable Google Sheets API, create API key). Enter the Sheet ID and API key on the map page.

## Counties in your sheet

From your snapshot, the sheet includes at least **Alameda County, CA** and **Bexar County, TX**. The map will show tracts for whichever counties you have in the sheet, as long as their boundaries are in `data/tract_boundaries.json`. Our boundary script currently fetches **Dallas (48/113), Alameda (06/001), Spartanburg (45/083)**. If you add Bexar or others, run the boundary script with the extra state/county or add boundaries for those counties to `tract_boundaries.json`.

## Checklist

- [x] Sheet has `GEOID_TRACT`, `child_poverty_pct_est`, `births_past12mo_proxy_est`, `county_label`
- [ ] Sheet shared with "Anyone with the link can view" (no publish needed when using Opensheet)
- [ ] `data/tract_boundaries.json` exists (run `python3 script/download_boundaries.py` or `npm run boundaries` if needed)
