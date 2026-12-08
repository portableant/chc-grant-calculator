# Culture & Heritage Capital (CHC) Grant-Bid SCBA Calculator

A zero-backend, browser-based **Social Cost-Benefit Analysis (SCBA)** calculator and spatial heritage lookup tool for England, built on **HM Treasury *Green Book*** appraisal principles and the **DCMS / Historic England Culture and Heritage Capital (CHC)** Benefit Transfer framework.

Designed for volunteer heritage trusts, parish churches, local authorities, and community groups preparing defensible value-for-money appendices for UK grant bids (**National Lottery Heritage Fund (NLHF)**, **UKSPF / Local Authority Regeneration**, and **Architectural Heritage Fund / Charitable Trusts**).

---

## Key Features

### 1. Spatial Heritage Lookup & Interactive Map (Step 1)
- **Local NHLE GeoJSON Search:** Converts Historic England's `NHLE.csv` (378,957 listed buildings, OSGB36 Easting/Northing) into sharded RFC 7946 GeoJSON (`WGS84`) for instant client-side lookup by **List Entry Number**, **Asset Name**, or **OS Grid Reference**.
- **Live Historic England ArcGIS Integration:** Queries Historic England's open ArcGIS REST FeatureServices in parallel around the selected asset (100 m / 250 m / 500 m radius):
  - Listed Buildings (Polygons & Points, deduplicated by `ListEntry` and colour-coded by Grade I, II\*, II)
  - Scheduled Monuments, Registered Parks & Gardens, Registered Battlefields, World Heritage Sites
  - Conservation Areas
  - **Heritage at Risk Register 2026** (automatically ticks the Heritage at Risk flag when a matching entry is detected)
- **Interactive MapLibre GL JS Map:** Lazy-loaded map with prioritized click handling (individual properties always win over background Conservation Area polygons), toggleable layers, one-click asset switching, **GeoJSON bundle download** (for QGIS / appendices), and automatic **map snapshot capture** for the Step 4 PDF report.
- **CHC Archetype Auto-Suggestion:** Infers the most suitable DCMS/Historic England valuation proxy study from the NHLE designation layer and official asset title.

### 2. ONS Socioeconomic Grounding & Green Book Guardrails (Steps 2 & 3)
- **Live `postcodes.io` & ONS Census 2021 Enrichment:** Automatically resolves Local Authority District, LSOA, Region, **English Index of Multiple Deprivation (IMD) decile**, and exact **ONS Census 2021 Local Authority household counts** (via the open ONS Nomis API) to replace generic catchment estimates.
- **Methodological Guardrails:**
  - Enforces **additionality / deadweight** (only incremental visits, or retained + new visits for urgent rescue preventing closure).
  - Applies a **Marginal Intervention Factor ($\alpha \in [0.15, 1.0]$)** so minor fabric repairs cannot claim 100% of an asset's existence value.
  - Enforces a **0.25× double-counting cap** on optional secondary heritage functions.
  - Uprates historical proxy studies and HM Treasury **WELLBY** values (`£13,000` in 2019 prices) to 2026 GBP via HM Treasury GDP deflators.
  - Values delivery volunteer hours using standard **NLHF daily rates** (£150 general / £350 skilled / £500 professional).

### 3. Funder-Ready Reports, Option Appraisal & Persistence (Step 4)
- **Sensitivity Dashboard:** Conservative (Low), Central (Base), and Optimistic (High) PV Benefits, PV Costs, **NPSV**, and **BCR** using the Green Book `3.5%` Social Time Preference Rate and `+20% / +10% / 0%` CapEx optimism bias.
- **Tailored Executive Narratives:** One-click switcher for **NLHF**, **UKSPF / Local Authority**, and **Trusts / AHF**, weaving in Conservation Area setting, nearby designated assets, Heritage at Risk status, and IMD deprivation context.
- **Green Book Option Appraisal Comparison:** Pin a baseline scenario (e.g., *Routine Repair*) and compare against a preferred option (e.g., *Major Restoration*) side by side with incremental CapEx, NPSV, and BCR.
- **Exports & Persistence:** Clean `@media print` **PDF view** (with embedded map snapshot), **Markdown (`.md`)** report download, **GeoJSON** export, automatic `localStorage` draft saving, and **Save / Load Project (`.json`)**.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Convert NHLE.csv in the repo root into sharded GeoJSON + search index
npm run convert:nhle

# 3. Start the local dev server
npm run dev

# 4. Run unit tests (Vitest)
npm test

# 5. Build static production bundle
npm run build
```

> **Note on `NHLE.csv`:** If `public/data/nhle/` shards are not generated or deployed (for example, to keep a GitHub Pages repository lightweight), the app automatically falls back to querying Historic England's live ArcGIS REST FeatureServices for both name search and List Entry lookups.

---

## Repository Structure

```text
├── NHLE.csv                              # Optional Historic England Listed Buildings CSV source
├── scripts/
│   ├── convert-nhle.mjs                  # Streaming CSV -> OSGB36-to-WGS84 sharded GeoJSON converter
│   └── convert-nhle.d.mts                # TypeScript declarations for converter utilities
├── public/
│   ├── .nojekyll                         # Prevents Jekyll interference on GitHub Pages
│   ├── guide/                            # Documentation portal served at /guide/ on the live site
│   │   ├── index.html                    # Interactive Markdown docs viewer
│   │   ├── methodology.md                # Green Book & CHC equations, guardrails, and proxy citations
│   │   ├── spatial-data-and-apis.md      # NHLE GeoJSON, Historic England Esri, postcodes.io & ONS Nomis
│   │   ├── user-guide.md                 # Plain-English guide for heritage grant applicants
│   │   └── deployment.md                 # Local setup, NHLE data refresh, and GitHub Pages deployment
│   └── data/nhle/                        # Local gitignored sharded GeoJSON (by-id/*.geojson, names.tsv)
├── docs/                                 # Production static bundle built by `npm run build` (GitHub Pages root)
├── src/
│   ├── App.tsx                           # Wizard state, localStorage drafts, JSON project import/export
│   ├── components/
│   │   ├── Header.tsx                    # Step indicator & live Central BCR preview pill
│   │   ├── Step1Asset.tsx                # NHLE lookup, archetype suggester, lazy-loaded map container
│   │   ├── HeritageAssetMap.tsx          # MapLibre GL JS map, Esri layers, popups, GeoJSON export
│   │   ├── Step2Intervention.tsx         # Marginal alpha, visits, WELLBY participants, ONS catchment
│   │   ├── Step3Costs.tsx                # CapEx, OpEx, NLHF volunteer rates, 10/30-year horizon
│   │   └── Step4Report.tsx               # BCR dashboard, narratives, spatial context, option comparison
│   ├── data/
│   │   ├── archetypeSuggester.ts         # NHLE title/category -> CHC archetype heuristic
│   │   ├── catchmentPresets.ts           # Significance reach presets & confirmation guardrails
│   │   ├── gdpDeflators.ts               # HM Treasury GDP deflator indices (2018–2026)
│   │   └── proxyStudies.ts               # DCMS / Historic England CHC proxy valuation studies
│   ├── engine/
│   │   ├── scbaEngine.ts                 # Pure Green Book discounting, WELLBY & sensitivity engine
│   │   └── reportGenerator.ts            # Funder narratives, spatial evidence & Markdown generator
│   └── services/
│       ├── nhleLookup.ts                 # Local GeoJSON shard lookup + live Esri fallback
│       └── historicEnglandEsri.ts        # Historic England ArcGIS REST, postcodes.io & ONS Nomis clients
└── .github/skills/chc-grant-calculator/
    └── SKILL.md                          # Agent skill specification for this project
```

---

## Documentation

Served directly off the live site at `/guide/` (source files in `public/guide/`):

- **[User Guide](public/guide/user-guide.md)** — Step-by-step walkthrough for preparing a grant-bid SCBA appendix.
- **[Methodology & Green Book Guardrails](public/guide/methodology.md)** — Core equations, discounting, WELLBY valuation, optimism bias, and CHC proxy study citations.
- **[Spatial Data & Open APIs](public/guide/spatial-data-and-apis.md)** — OSGB36 → WGS84 conversion, sharded GeoJSON format, Historic England ArcGIS endpoints, `postcodes.io`, and ONS Nomis Census 2021 integration.
- **[Deployment & Data Refresh](public/guide/deployment.md)** — Building into `docs/` for GitHub Pages, updating `NHLE.csv`, and exporting monolithic `NHLE.geojson` for QGIS.

---

## Caveats & Attribution

- **Indicative Appraisal Tool:** Outputs are based on rapid benefit-transfer proxy values and should be proportionate to project scale. Major capital projects (e.g., >£5m) should commission bespoke stated-preference or econometric valuation studies.
- **Open Data Attribution:**
  - Heritage data © Historic England (National Heritage List for England & Heritage at Risk Register, Open Government Licence v3.0).
  - Map tiles © OpenStreetMap contributors.
  - Postcode & IMD lookup via [postcodes.io](https://postcodes.io/).
  - Local Authority household counts via ONS Census 2021 / [Nomis](https://www.nomisweb.co.uk/) (Open Government Licence v3.0).

## License

MIT License.
