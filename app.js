(function () {
  const BOUNDARIES_PATH = 'data/tract_boundaries.json';
  const BOUNDARIES_PATH_ALT = '../data/tract_boundaries.json';
  const DEFAULT_SHEET_ID = '14M-8dIwfqfAD_0nKMZuDOKegwUx_9rwUG9pqpxUfAd8';
  const DEFAULT_SHEET_NAME = 'All tracts';

  const backendConfig = window.CENSUS_SHEET_CONFIG || {};
  function getSheetId() { return extractSheetId(backendConfig.sheetId || (document.getElementById('sheet-id') && document.getElementById('sheet-id').value) || DEFAULT_SHEET_ID); }
  function getApiKey() { return (backendConfig.apiKey != null && String(backendConfig.apiKey).trim() !== '' ? backendConfig.apiKey : (document.getElementById('api-key') && document.getElementById('api-key').value) || '').trim(); }
  function getSheetName() { return (backendConfig.sheetName || (document.getElementById('sheet-name') && document.getElementById('sheet-name').value) || DEFAULT_SHEET_NAME).trim() || DEFAULT_SHEET_NAME; }

  function extractSheetId(val) {
    if (!val || !val.trim()) return '';
    const s = val.trim();
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : s;
  }

  function extractGid(val) {
    if (!val || !val.trim()) return '0';
    const m = String(val).match(/[?&]gid=(\d+)/);
    return m ? m[1] : '0';
  }

  let map;
  let boundariesLayer;
  let tractData = [];
  let boundaries = null;

  function normalizeGeoid(val) {
    if (val == null) return '';
    const s = String(val).trim().replace(/\D/g, '');
    return s.padStart(11, '0').slice(-11);
  }

  function parseCSVLine(line) {
    const values = [];
    let current = '';
    let inQuotes = false;
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (c === '"') {
        inQuotes = !inQuotes;
      } else if (c === ',' && !inQuotes) {
        values.push(current.replace(/^"|"$/g, '').replace(/""/g, '"').trim());
        current = '';
      } else {
        current += c;
      }
    }
    values.push(current.replace(/^"|"$/g, '').replace(/""/g, '"').trim());
    return values;
  }

  function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    const header = parseCSVLine(lines[0]);
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const values = parseCSVLine(lines[i]);
      const row = {};
      header.forEach((h, idx) => { row[h] = values[idx] != null ? values[idx] : ''; });
      rows.push(row);
    }
    return rows;
  }

  function mapSheetRow(row) {
    const geoid = normalizeGeoid(row.GEOID_TRACT ?? row.geoid);
    const povertyCol = row.child_poverty_pct_est ?? row.child_poverty_rate;
    const poverty = povertyCol !== '' && !isNaN(parseFloat(povertyCol)) ? parseFloat(povertyCol) : null;
    const birthsCol = row.births_past12mo_proxy_est ?? row.births_proxy;
    const births = birthsCol !== '' && !isNaN(parseInt(birthsCol, 10)) ? parseInt(birthsCol, 10) : 0;
    const city = row.county_label ?? row.city ?? '';
    const name = row.NAME ?? row.name ?? '';
    return { geoid, city, name, childPovertyPct: poverty, birthsProxy: births };
  }

  async function fetchBoundaries() {
    let res = await fetch(BOUNDARIES_PATH);
    if (!res.ok) res = await fetch(BOUNDARIES_PATH_ALT);
    if (!res.ok) throw new Error('Boundaries file not found. Run: npm run boundaries from project root.');
    return res.json();
  }

  /** Fetch via Opensheet: no API key, no publish – sheet only needs "Anyone with the link can view". */
  async function fetchSheetDataViaOpensheet(sheetId, sheetName) {
    const id = extractSheetId(sheetId) || sheetId;
    const tab = (sheetName || 'Sheet1').trim() || '1';
    const path = /^\d+$/.test(tab) ? tab : encodeURIComponent(tab);
    const url = `https://opensheet.elk.sh/${id}/${path}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Could not load sheet via Opensheet. Share the sheet with "Anyone with the link can view" (no need to publish).');
    const json = await res.json();
    if (!Array.isArray(json) || !json.length) return [];
    const rows = json.map((obj) => {
      const row = {};
      for (const k of Object.keys(obj)) row[k] = obj[k] != null ? String(obj[k]).trim() : '';
      return row;
    });
    return rows.map(mapSheetRow).filter((r) => r.geoid);
  }

  async function fetchSheetDataViaExport(sheetId, gid) {
    const id = extractSheetId(sheetId) || sheetId;
    const g = gid || extractGid(document.getElementById('sheet-id').value || '');
    const url = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${g}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Could not load sheet. Use "Publish to web" (File → Share → Publish to web → CSV) for the data tab, or share with "Anyone with the link can view" (no key needed).');
    const text = await res.text();
    const rows = parseCSV(text);
    return rows.map(mapSheetRow).filter((r) => r.geoid);
  }

  async function fetchSheetDataViaApi(sheetId, apiKey, sheetName) {
    let name = (sheetName || 'Sheet1').trim() || 'Sheet1';
    if (name.includes(' ') || name.includes("'")) name = "'" + name.replace(/'/g, "''") + "'";
    const range = encodeURIComponent(name + '!A:ZZ');
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}?key=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) {
      const err = await res.text();
      throw new Error('Sheets API error: ' + (err || res.status) + '. Share the sheet with "Anyone with the link can view" and check your API key.');
    }
    const json = await res.json();
    const values = json.values;
    if (!values || !values.length) throw new Error('Sheet is empty or range not found. Check the tab name.');
    const header = values[0];
    const rows = [];
    for (let i = 1; i < values.length; i++) {
      const row = {};
      const cells = values[i];
      header.forEach((h, idx) => { row[h] = (cells && cells[idx] != null) ? String(cells[idx]).trim() : ''; });
      rows.push(row);
    }
    return rows.map(mapSheetRow).filter((r) => r.geoid);
  }

  function getColor(pct) {
    if (pct == null) return '#ccc';
    if (pct >= 50) return '#c00';
    if (pct >= 30) return '#e67e22';
    if (pct >= 20) return '#f1c40f';
    return '#27ae60';
  }

  function applyFilterAndStyle() {
    const threshold = parseInt(document.getElementById('poverty-slider').value, 10);
    document.getElementById('threshold-value').textContent = threshold;

    const dataByGeoid = {};
    tractData.forEach((r) => { dataByGeoid[r.geoid] = r; });

    const filteredByCity = {};

    if (!boundariesLayer || !boundaries) return;

    boundariesLayer.eachLayer((layer) => {
      const geoid = normalizeGeoid(layer.feature.properties.GEOID);
      const data = dataByGeoid[geoid];
      const pct = data ? data.childPovertyPct : null;
      const show = pct != null && pct >= threshold;
      layer.setStyle({
        fillColor: getColor(pct),
        fillOpacity: show ? 0.7 : 0,
        weight: show ? 1.5 : 0.5,
        color: '#333',
      });
      if (data && show) {
        const city = data.city || 'Unknown';
        filteredByCity[city] = (filteredByCity[city] || 0) + (data.birthsProxy || 0);
      }
    });

    const listEl = document.getElementById('totals-list');
    listEl.innerHTML = Object.entries(filteredByCity)
      .sort((a, b) => b[1] - a[1])
      .map(([city, sum]) => `<li><strong>${escapeHtml(city)}</strong>: ${sum.toLocaleString()}</li>`)
      .join('');
  }

  function escapeHtml(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function escapeCsvField(val) {
    const s = val == null ? '' : String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function downloadVisibleCsv() {
    const threshold = parseInt(document.getElementById('poverty-slider').value, 10);
    const visible = tractData.filter((r) => r.childPovertyPct != null && r.childPovertyPct >= threshold);
    const header = ['county_label', 'GEOID_TRACT', 'NAME', 'child_poverty_pct_est', 'births_past12mo_proxy_est'];
    const rows = visible.map((r) => [
      escapeCsvField(r.city),
      escapeCsvField(r.geoid),
      escapeCsvField(r.name),
      r.childPovertyPct != null ? String(r.childPovertyPct) : '',
      String(r.birthsProxy || 0),
    ]);
    const csv = [header.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'visible_tracts_poverty_' + threshold + 'pct.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const DEFAULT_VIEW = { lat: 32.7645, lng: -96.7463, zoom: 11 };

  function getViewFromHash() {
    const hash = window.location.hash.slice(1);
    const parts = hash.split('/');
    if (parts.length !== 3) return null;
    const zoom = parseInt(parts[0], 10);
    const lat = parseFloat(parts[1]);
    const lng = parseFloat(parts[2]);
    if (!Number.isFinite(zoom) || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (zoom < 0 || zoom > 20 || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { zoom, lat, lng };
  }

  function getInitialView() {
    const fromHash = getViewFromHash();
    return fromHash || DEFAULT_VIEW;
  }

  function updateHashFromMap() {
    const c = map.getCenter();
    const z = map.getZoom();
    const hash = z + '/' + c.lat.toFixed(4) + '/' + c.lng.toFixed(4);
    const newHash = '#' + hash;
    if (window.location.hash !== newHash) {
      window.history.replaceState(null, '', (window.location.pathname || '') + (window.location.search || '') + newHash);
    }
  }

  function initMap() {
    const view = getInitialView();
    map = L.map('map', { minZoom: 9, maxZoom: 18 }).setView([view.lat, view.lng], view.zoom);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap, &copy; CARTO',
    }).addTo(map);

    map.on('moveend', function () {
      updateHashFromMap();
      var view = getInitialView();
      if (map.getZoom() < view.zoom - 1) {
        map.setView([view.lat, view.lng], view.zoom, { animate: false });
      }
    });
    updateHashFromMap();

    const legend = L.control({ position: 'bottomright' });
    legend.onAdd = function () {
      const div = L.DomUtil.create('div', 'map-legend');
      div.innerHTML =
        '<strong>Child poverty rate</strong><br>' +
        '<span class="map-legend-item"><i style="background:#27ae60"></i> &lt; 20%</span><br>' +
        '<span class="map-legend-item"><i style="background:#f1c40f"></i> 20–30%</span><br>' +
        '<span class="map-legend-item"><i style="background:#e67e22"></i> 30–50%</span><br>' +
        '<span class="map-legend-item"><i style="background:#c00"></i> ≥ 50%</span><br>' +
        '<span class="map-legend-item"><i style="background:#ccc"></i> No data</span>';
      return div;
    };
    legend.addTo(map);
  }

  function addBoundaries(geojson) {
    if (boundariesLayer) {
      map.removeLayer(boundariesLayer);
    }
    boundaries = geojson;
    const dataByGeoid = {};
    tractData.forEach((r) => { dataByGeoid[r.geoid] = r; });
    const threshold = parseInt(document.getElementById('poverty-slider').value, 10);

    boundariesLayer = L.geoJSON(geojson, {
      style: (feature) => {
        const geoid = normalizeGeoid(feature.properties.GEOID);
        const data = dataByGeoid[geoid];
        const pct = data ? data.childPovertyPct : null;
        const show = pct != null && pct >= threshold;
        return {
          fillColor: getColor(pct),
          fillOpacity: show ? 0.7 : 0,
          weight: show ? 1.5 : 0.5,
          color: '#333',
        };
      },
      onEachFeature: (feature, layer) => {
        const geoid = normalizeGeoid(feature.properties.GEOID);
        const data = dataByGeoid[geoid];
        const name = feature.properties.NAME || data?.name || geoid;
        const city = data?.city || feature.properties.CITY || '';
        const pct = data?.childPovertyPct != null ? data.childPovertyPct.toFixed(1) + '%' : 'n/a';
        const births = data?.birthsProxy != null ? data.birthsProxy.toLocaleString() : 'n/a';
        layer.bindPopup(
          `<strong>${escapeHtml(name)}</strong><br>` +
          (city ? `${escapeHtml(city)}<br>` : '') +
          `Child poverty: ${pct}<br>Births proxy: ${births}`
        );
      },
    }).addTo(map);

    applyFilterAndStyle();
    const view = getInitialView();
    setTimeout(function () {
      map.setView([view.lat, view.lng], view.zoom, { animate: false });
    }, 200);
  }

  async function loadData() {
    const sheetId = getSheetId();
    const apiKey = getApiKey();
    const sheetName = getSheetName();

    if (!sheetId) {
      alert('Enter the Sheet ID or paste the full Google Sheet URL.');
      return;
    }

    const loadBtn = document.getElementById('load-btn');
    loadBtn.disabled = true;
    loadBtn.textContent = 'Loading…';

    try {
      const fetchDataPromise = apiKey
        ? fetchSheetDataViaApi(sheetId, apiKey, sheetName)
        : fetchSheetDataViaOpensheet(sheetId, sheetName).catch(() => fetchSheetDataViaExport(sheetId, null));
      const [data, geo] = await Promise.all([fetchDataPromise, fetchBoundaries()]);
      tractData = data;
      addBoundaries(geo);
    } catch (err) {
      alert(err.message);
    } finally {
      loadBtn.disabled = false;
      loadBtn.textContent = 'Load data';
    }
  }

  function init() {
    initMap();
    document.getElementById('poverty-slider').addEventListener('input', applyFilterAndStyle);
    const downloadBtn = document.getElementById('download-csv-btn');
    if (downloadBtn) downloadBtn.addEventListener('click', downloadVisibleCsv);
    const loadBtn = document.getElementById('load-btn');
    if (loadBtn) loadBtn.addEventListener('click', loadData);
    const sheetIdInput = document.getElementById('sheet-id');
    if (sheetIdInput && !sheetIdInput.value) sheetIdInput.value = backendConfig.sheetId || DEFAULT_SHEET_ID;
    const sheetNameInput = document.getElementById('sheet-name');
    if (sheetNameInput) sheetNameInput.value = backendConfig.sheetName || sheetNameInput.value || DEFAULT_SHEET_NAME;
    if (document.getElementById('api-key') && backendConfig.apiKey) document.getElementById('api-key').value = backendConfig.apiKey;
    const settingsToggle = document.getElementById('settings-toggle');
    const configWrap = document.getElementById('sheet-config-wrap');
    if (settingsToggle && configWrap) {
      settingsToggle.addEventListener('click', function () {
        const visible = !configWrap.hidden;
        configWrap.hidden = visible;
        settingsToggle.setAttribute('aria-expanded', !visible);
          settingsToggle.textContent = visible ? 'Change data source' : 'Hide settings';
      });
    }
    loadData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
