/**
 * One-time download: fetch tract boundary GeoJSON for Dallas, Oakland, Spartanburg
 * from Census TIGERweb (no API key required). Writes data/tract_boundaries.json
 *
 * Usage: node download_boundaries.js
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const COUNTIES = [
  { state: '48', county: '113', city: 'Dallas' },
  { state: '06', county: '001', city: 'Oakland' },
  { state: '45', county: '083', city: 'Spartanburg' }
];

// Census Tracts layer (TIGERweb Tracts_Blocks, layer 0); returns GeoJSON with GEOID
const TIGER_QUERY = (state, county) => {
  const where = `STATE='${state}' AND COUNTY='${county}'`;
  return `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/0/query?where=${encodeURIComponent(where)}&outFields=GEOID,STATE,COUNTY,TRACT,NAME&returnGeometry=true&outSR=4326&f=geojson`;
};

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`${res.statusCode} ${url}`));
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

async function run() {
  const outDir = path.join(__dirname, '../data');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const allFeatures = [];
  for (const { state, county, city } of COUNTIES) {
    const url = TIGER_QUERY(state, county);
    console.log(`Fetching boundaries: ${city} (${state}/${county})...`);
    const geojson = await get(url);
    if (geojson.features && geojson.features.length) {
      geojson.features.forEach((f) => {
        f.properties = f.properties || {};
        f.properties.CITY = city;
        if (!f.properties.GEOID && f.properties.STATE)
          f.properties.GEOID = `${f.properties.STATE}${(f.properties.COUNTY || '').padStart(3, '0')}${(f.properties.TRACT || '').padStart(6, '0')}`;
        allFeatures.push(f);
      });
      console.log(`  ${geojson.features.length} tracts`);
    }
  }

  const merged = {
    type: 'FeatureCollection',
    features: allFeatures
  };
  const outPath = path.join(outDir, 'tract_boundaries.json');
  fs.writeFileSync(outPath, JSON.stringify(merged), 'utf8');
  console.log(`Wrote ${allFeatures.length} tract boundaries to ${outPath}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
