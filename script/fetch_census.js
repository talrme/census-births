/**
 * One-time script: fetch Census tract data (child poverty + births proxy) for
 * Dallas, Oakland, Spartanburg. Outputs CSV for Google Sheet and optionally
 * triggers tract boundary download.
 *
 * Usage: node fetch_census.js
 * Requires: CENSUS_API_KEY in .env (see .env.example)
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

require('dotenv').config({ path: path.join(__dirname, '../.env') });

const CENSUS_KEY = process.env.CENSUS_API_KEY;
const ACS_YEAR = 2022;
const BASE = `https://api.census.gov/data/${ACS_YEAR}/acs/acs5`;

// Child poverty: B17020_003E (under 6) + _004E (6-11) + _005E (12-17) = children in poverty
// Total children: above + B17020_011E + _012E + _013E (at or above poverty)
// Births proxy: B13002_002E = women who had a birth in past 12 months
const CENSUS_VARS = [
  'NAME',
  'B17020_003E', 'B17020_004E', 'B17020_005E',
  'B17020_011E', 'B17020_012E', 'B17020_013E',
  'B13002_002E',
  'state', 'county', 'tract'
].join(',');

const COUNTIES = [
  { state: '48', county: '113', city: 'Dallas' },
  { state: '06', county: '001', city: 'Oakland' },
  { state: '45', county: '083', city: 'Spartanburg' }
];

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`${res.statusCode} ${body}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function fetchTracts(state, county) {
  const url = `${BASE}?get=${CENSUS_VARS}&for=tract:*&in=state:${state}+county:${county}&key=${CENSUS_KEY}`;
  return get(url);
}

function parseRow(row, headers) {
  const o = {};
  headers.forEach((h, i) => { o[h] = row[i]; });
  return o;
}

function toNum(v) {
  const n = parseInt(v, 10);
  return isNaN(n) ? 0 : n;
}

function computeRate(row) {
  const below = toNum(row.B17020_003E) + toNum(row.B17020_004E) + toNum(row.B17020_005E);
  const above = toNum(row.B17020_011E) + toNum(row.B17020_012E) + toNum(row.B17020_013E);
  const totalChildren = below + above;
  if (totalChildren === 0) return null;
  return (below / totalChildren) * 100;
}

function run() {
  if (!CENSUS_KEY || CENSUS_KEY === 'your_key_here') {
    console.error('Set CENSUS_API_KEY in .env (copy from .env.example)');
    process.exit(1);
  }

  (async () => {
    const outDir = path.join(__dirname, '../data');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

    const allRows = [];
    for (const { state, county, city } of COUNTIES) {
      console.log(`Fetching ${city} (state ${state}, county ${county})...`);
      const data = await fetchTracts(state, county);
      const headers = data[0];
      for (let i = 1; i < data.length; i++) {
        const row = parseRow(data[i], headers);
        const geoid = `${row.state}${row.county}${row.tract}`;
        const childPovertyRate = computeRate(row);
        const birthsProxy = toNum(row.B13002_002E);
        allRows.push({
          geoid,
          city,
          name: row.NAME || '',
          child_poverty_rate: childPovertyRate != null ? childPovertyRate.toFixed(2) : '',
          births_proxy: birthsProxy
        });
      }
    }

    const csvHeader = 'geoid,city,name,child_poverty_rate,births_proxy';
    const csvLines = allRows.map((r) =>
      [r.geoid, r.city, `"${(r.name || '').replace(/"/g, '""')}"`, r.child_poverty_rate, r.births_proxy].join(',')
    );
    const csv = [csvHeader, ...csvLines].join('\n');
    const csvPath = path.join(outDir, 'tract_data.csv');
    fs.writeFileSync(csvPath, csv, 'utf8');
    console.log(`Wrote ${allRows.length} rows to ${csvPath}`);

    const jsonPath = path.join(outDir, 'tract_data.json');
    fs.writeFileSync(jsonPath, JSON.stringify(allRows, null, 2), 'utf8');
    console.log(`Wrote JSON to ${jsonPath}`);

    console.log('\nNext: Import tract_data.csv into your Google Sheet (see README).');
    console.log('Then run: node download_boundaries.js to fetch tract GeoJSON.');
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

run();
