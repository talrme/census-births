# Census Births – Dallas, Oakland, Spartanburg

**Live site:** [https://talrme.github.io/census-births](https://talrme.github.io/census-births)

Tract-level Census data (child poverty rate and births proxy) for three counties, plus one-time boundary download. Data is intended to be pasted or imported into a **Google Sheet** so a website can read from it.

---

## 1. Census API key

1. Get a key: [Census Bureau API Key Signup](https://api.census.gov/data/key_signup.html).
2. In the project root, copy the example env file and set your key:

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and set:

   ```
   CENSUS_API_KEY=your_actual_key
   ```

   Do not commit `.env` or put the key in the repo.

---

## 2. Run the data script

**Option A – Python (no install):** API key is in the script; edit `script/fetch_census.py` to change it.

```bash
cd census-births
python3 script/fetch_census.py
```

**Option B – Node:** Uses `.env` for the key (see section 1).

```bash
cd census-births
npm install
npm run fetch
```

This calls the Census API for:

- **Dallas** (Dallas County, TX)  
- **Oakland** (Alameda County, CA)  
- **Spartanburg** (Spartanburg County, SC)

It writes:

- **`data/tract_data.csv`** – one row per tract: `geoid`, `city`, `name`, `child_poverty_rate`, `births_proxy`
- **`data/tract_data.json`** – same data as JSON

**Variables used:**

- **Child poverty rate:** ACS table B17020 (children under 18 below poverty / total children under 18), expressed as 0–100.
- **Births proxy:** ACS table B13002 – women 15–50 who had a birth in the past 12 months (estimate B13002_002E).

---

## 3. Download tract boundaries (one time)

**Option A – Python (no npm needed):**

```bash
python3 script/download_boundaries.py
```

**Option B – Node:**

```bash
npm run boundaries
```

Either command fetches tract boundary GeoJSON from Census TIGERweb (no API key) for the same three counties and writes:

- **`data/tract_boundaries.json`** – one GeoJSON Feature Collection; each feature has `GEOID` and `CITY` in properties.

Use this file in your map (e.g. Leaflet) and join to `tract_data` by `geoid` / `GEOID`.

---

## 4. Google Sheet setup

1. Create a new Google Sheet (e.g. “Census Births – Tract Data”).
2. In the first row, add these column headers (exactly):

   | A     | B    | C    | D                  | E             |
   |-------|------|------|--------------------|----------------|
   | geoid | city | name | child_poverty_rate | births_proxy  |

3. Import or paste the data:
   - **Option A:** File → Import → Upload `data/tract_data.csv` (replace or insert as you prefer).
   - **Option B:** Open `data/tract_data.csv` in a text editor, copy all, then paste into the sheet starting at cell A2.

4. (Optional) To let a website read the sheet without logging in:
   - **Publish to web:** File → Share → Publish to web → choose “Entire document” or the data sheet, format “Comma-separated values (.csv)”. Copy the link. The site can `fetch` this CSV URL and parse it.
   - Or use an **Apps Script** Web App that reads the sheet and returns JSON (same idea as the group-trip project).

---

## 5. File layout

```
census-births/
  .env.example
  .env                    # your key (do not commit)
  .gitignore
  README.md
  package.json
  script/
    fetch_census.js       # Census API → CSV/JSON
    download_boundaries.js # TIGERweb → tract_boundaries.json
  data/
    tract_data.csv        # after npm run fetch
    tract_data.json
    tract_boundaries.json # after npm run boundaries
```

---

## 6. Run the website

1. **Backend config (one-time):** Copy `site/config.example.js` to `site/config.js` and set your sheet ID (and optional API key). The map uses this config automatically and loads data on open—no need to enter it in the UI each time. `config.js` is gitignored so your API key is not committed.

2. **Get tract boundaries** (one time), if you haven’t:
   ```bash
   python3 script/download_boundaries.py
   ```
   This writes `data/tract_boundaries.json`.

3. **Serve and open the map:**
   ```bash
   cd census-births
   python3 -m http.server 8000
   ```
   Then open **http://localhost:8000/site/** in your browser.  
   Or use `npx serve .` and open **http://localhost:3000/site/**.

4. **On the page:** The map loads data automatically from your `config.js`.  “Publish to web” Use the slider to show only tracts at or above the child poverty threshold (default 20%). Hover a tract for details; the totals panel shows births-proxy sums by area. Use **Change data source** to override sheet ID, tab name, or API key.
