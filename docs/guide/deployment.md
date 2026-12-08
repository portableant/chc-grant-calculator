# Deployment & NHLE Data Refresh Guide

The CHC Grant Calculator compiles to a 100% static client-side bundle in **`docs/`** (`outDir: 'docs'` and `base: './'` in `vite.config.ts`), ready to publish directly on **GitHub Pages** from the `main` branch `/docs` folder without a backend.

The documentation portal (`public/guide/`) is automatically copied into `docs/guide/` on every build and served at `/guide/` off the live site.

---

## 1. Local Development

```bash
npm install
npm run dev
```

Run tests and production type-check + build:

```bash
npm test
npm run build
npm run preview
```

---

## 2. Refreshing `NHLE.csv` and Regenerating GeoJSON

Whenever Historic England publishes an updated National Heritage List for England Listed Buildings CSV:

1. Place the updated file at the repository root as `NHLE.csv` (expected columns: `ListEntry,Name,Grade,hyperlink,NGR,Easting,Northing`).
2. Run the converter script:

```bash
npm run convert:nhle
```

This regenerates `public/data/nhle/by-id/*.geojson` (48 RFC 7946 GeoJSON shards), `public/data/nhle/names.tsv`, and `public/data/nhle/manifest.json` in ~1–2 seconds.

### Optional CLI Flags

```bash
# Also emit a single monolithic NHLE.geojson at the repo root (for QGIS / desktop GIS)
node scripts/convert-nhle.mjs --single

# Specify custom input CSV and output directory
node scripts/convert-nhle.mjs --input /path/to/NHLE.csv --out-dir public/data/nhle
```

---

## 3. Deploying to GitHub Pages

You have two deployment options depending on how you want to manage repository size:

### Option A: Lightweight Deployment (Recommended for GitHub Pages)
Do **not** commit `NHLE.csv` (~52 MB) or `public/data/nhle/` (~103 MB) to Git. Add them to `.gitignore`:

```gitignore
NHLE.csv
NHLE.geojson
public/data/nhle/
```

When deployed without local shards, `src/services/nhleLookup.ts` automatically falls back to Historic England's live ArcGIS REST FeatureServices for both name searches and List Entry lookups, while keeping the Git repository and build artifacts tiny (~1.9 MB total in `dist/`).

### Option B: Offline-First Sharded GeoJSON Deployment
Include `public/data/nhle/` in your static host (e.g., Cloudflare Pages, Netlify, S3/CloudFront, or a local intranet server) for instantaneous local lookups of all 378,957 listed buildings without hitting Historic England's API for initial search.
