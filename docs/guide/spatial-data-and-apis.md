# Spatial Data Pipeline & Open APIs

This application combines **local sharded NHLE GeoJSON** (converted from Historic England's `NHLE.csv`) with **live open government APIs** — requiring zero backend servers and zero API keys.

---

## 1. Local NHLE CSV → GeoJSON Pipeline (`scripts/convert-nhle.mjs`)

Historic England distributes the National Heritage List for England (NHLE) Listed Buildings dataset as a CSV (`NHLE.csv`, ~378,957 rows, ~52 MB) using British National Grid coordinates (`Easting`, `Northing` in OSGB36 / EPSG:27700).

### Coordinate Transformation (OSGB36 → WGS84)
`scripts/convert-nhle.mjs` implements a dependency-free Airy 1830 inverse Transverse Mercator projection followed by a 7-parameter Helmert datum transformation to WGS84 (EPSG:4326), accurate to ~3–5 m across Great Britain and rounded to 6 decimal places.

### Why Sharded GeoJSON?
A single GeoJSON `FeatureCollection` containing 378,957 features is ~83 MB uncompressed and would stall mobile browsers if loaded eagerly. Instead, `npm run convert:nhle` produces:

- `public/data/nhle/by-id/<prefix>.geojson` — **48 RFC 7946 GeoJSON `FeatureCollection` files**, sharded by the first 3 digits of `ListEntry` (e.g., `125.geojson` for `1257242`). Exact List Entry lookups fetch only one ~1–1.8 MB shard and cache it in memory.
- `public/data/nhle/names.tsv` — Compact tab-separated search index (`listEntry\tname\tgrade\tngr`), lazily loaded only when a user searches by text.
- `public/data/nhle/manifest.json` — Build metadata (total asset count, grade breakdown, shard prefix list).

To also emit a single monolithic `NHLE.geojson` at the repository root for desktop GIS software (e.g., QGIS):

```bash
node scripts/convert-nhle.mjs --single
```

### Automatic Live Fallback
In `src/services/nhleLookup.ts`, if `public/data/nhle/` is not present (e.g., on a lightweight GitHub Pages deployment where large shards are omitted from Git), both List Entry lookups and name searches automatically fall back to Historic England's live ArcGIS REST FeatureServices (`lookupNhleFromEsri` and `searchNhleFromEsri`).

---

## 2. Live Historic England ArcGIS REST Endpoints (`src/services/historicEnglandEsri.ts`)

Base URL:
`https://services-eu1.arcgis.com/ZOdPfBS3aqqDYPUQ/ArcGIS/rest/services`

When an asset or postcode is located, the app queries the following layers in parallel within the chosen context radius (`100 m`, `250 m`, or `500 m`):

| Layer | ArcGIS Endpoint | Format | Map Colour | Notes |
| :--- | :--- | :---: | :---: | :--- |
| Listed Buildings (Polygons) | `National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/3` | `geojson` | Grade I `#9333ea`, II\* `#ea580c`, II `#d97706` | Priority 1 (deduplicated by `ListEntry`) |
| Listed Buildings (Points) | `National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/0` | `geojson` | Grade-coded | Priority 2 fallback |
| Scheduled Monuments | `National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/6` | `geojson` | `#dc2626` | Polygon extents |
| Registered Parks & Gardens | `National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/7` | `geojson` | `#059669` | Polygon extents |
| Registered Battlefields | `National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/8` | `geojson` | `#7c3aed` | Polygon extents |
| World Heritage Sites | `National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/10` | `geojson` | `#be185d` | Polygon extents |
| Conservation Areas | `Conservation_Areas/FeatureServer/0` | `geojson` | `#0284c7` | Dashed outline + light fill |
| Heritage at Risk 2026 | `Historic%20England%20Heritage%20at%20Risk%20Register%202026%20points/FeatureServer/0` | `json` | `#e11d48` | Converted from Esri JSON → GeoJSON; auto-flags Heritage at Risk |

---

## 3. MapLibre GL JS Visualisation (`src/components/HeritageAssetMap.tsx`)

- **Lazy-Loaded Chunk:** Imported via `React.lazy` in `Step1Asset.tsx`, keeping the initial application JS bundle at ~250 kB (~74 kB gzip).
- **MapLibre v6 Worker Handling:** Registers the external worker explicitly via Vite's `?url` import (`import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'; maplibregl.setWorkerUrl(maplibreWorkerUrl);`).
- **Centroid Markers for Listed Buildings:** Because Historic England's `FeatureServer/3` represents Listed Buildings as ~2 m symbol triangles, the map renders both polygons (`he-context`) and clickable centroid circle markers (`he-context-markers`).
- **Prioritized Click Handling:** A single `map.on('click')` handler queries `he-context-points` first (with a 5 px tolerance) before `he-context-fill` and ranks overlapping hits by specificity so individual properties inside Conservation Areas are always clickable.
- **PDF Map Snapshot & GeoJSON Export:** Enabled via `canvasContextAttributes: { preserveDrawingBuffer: true }` to capture a PNG snapshot for Step 4 PDFs, plus a **GeoJSON** button exporting the selected asset (`_role: "selected-asset"`) and all screened context features (`_role: "heritage-context"`).

---

## 4. `postcodes.io` & ONS Nomis Socioeconomic Enrichment

- **`postcodes.io`** (`reverseGeocodeLocation`, `geocodePostcode`): Resolves postcode, Local Authority District (`admin_district` + ONS code e.g. `E06000014`), LSOA (`lsoa21`), Region, Rural/Urban classification, and **English Index of Multiple Deprivation (IMD) rank** (converted to Decile 1–10 out of 32,844 English LSOAs).
- **ONS Nomis Census 2021** (`fetchOnsDistrictHouseholds`): Queries dataset `NM_2062_1` (TS044, `c2021_acctype_9=0`, `measures=20100`) by Local Authority code to retrieve the exact Census 2021 household count for Step 2 catchment grounding.
