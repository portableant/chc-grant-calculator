---
name: chc-grant-calculator
description: Build and maintain a static, accessible, HM Treasury Green Book-compliant Culture and Heritage Capital (CHC) Grant-Bid Social Cost-Benefit Analysis (SCBA) Calculator with NHLE GeoJSON lookup, live Historic England ArcGIS mapping, ONS Census 2021 / IMD enrichment, and funder-ready reporting using Vite, React, TypeScript, MapLibre GL JS, and Tailwind CSS.
---

# Culture & Heritage Capital (CHC) Grant-Bid SCBA Calculator

## Goal
Maintain and extend a standalone, 100% client-side web application that enables non-economists (volunteer heritage trusts, churches, local councils, community groups) to generate defensible, HM Treasury *Green Book*-compliant Social Cost-Benefit Analysis (SCBA) appendices for UK funding bids (e.g., National Lottery Heritage Fund, UKSPF, Architectural Heritage Fund).

The app translates Historic England & DCMS **Culture and Heritage Capital (CHC)** Benefit Transfer methodology into a plain-English 4-step wizard enriched with **National Heritage List for England (NHLE)** GeoJSON lookup, live **Historic England ArcGIS REST** spatial context, **postcodes.io** deprivation (IMD) data, and **ONS Census 2021** Local Authority household counts.

---

## Tech Stack & Architecture
- **Framework:** Vite + React 18 + TypeScript (strict mode)
- **Styling:** Tailwind CSS (WCAG 2.2 AA accessible UI + `@media print` PDF stylesheet)
- **Icons:** `lucide-react`
- **Spatial & Mapping:** `maplibre-gl` (v6, lazy-loaded via `React.lazy`, worker explicitly registered with Vite's `?url` import: `maplibre-gl/dist/maplibre-gl-worker.mjs?url`) over OpenStreetMap raster tiles
- **Data Pipeline:** Dependency-free Node.js streaming converter (`scripts/convert-nhle.mjs`) transforming `NHLE.csv` (OSGB36 Easting/Northing) into sharded RFC 7946 WGS84 GeoJSON (`public/data/nhle/by-id/*.geojson`) + compact search index (`names.tsv`)
- **Live Open APIs (Zero API Keys):**
  - Historic England ArcGIS REST FeatureServices (`services-eu1.arcgis.com/ZOdPfBS3aqqDYPUQ/ArcGIS/rest/services`)
  - `postcodes.io` (postcode geocoding/reverse-geocoding, Local Authority District, LSOA, English IMD rank/decile)
  - ONS Nomis API (`NM_2062_1` / Census 2021 TS044 Local Authority household counts)
- **Persistence & Export:** Automatic `localStorage` draft saving, `.json` project export/import, `.geojson` spatial bundle export, `.md` report download, clipboard narrative copy, and `@media print` PDF view (with embedded MapLibre canvas snapshot)
- **Deployment Target:** 100% static client-side bundle (`base: './'`; deployable to GitHub Pages with automatic live Esri fallback when local NHLE shards are omitted)
- **License:** MIT

---

## Core Domain Logic & Green Book Guardrails

All economic calculations live in a pure, unit-tested TypeScript module (`src/engine/scbaEngine.ts`). Never bury financial formulas inside React UI components.

### 1. HM Treasury Green Book Parameters
- **Social Discount Rate ($r$):** `3.5%` (`0.035`) per year for years $0 \dots 30$.
- **Appraisal Window ($T$):** User-selectable `10 years` (minor repairs/interpretation) or `30 years` (major capital restoration). Year `0` represents the primary capital outlay.
- **WELLBY Valuation:** `£13,000` (2019 base, uprated to 2026 prices via HM Treasury GDP deflator table) per Wellbeing-Adjusted Life Year (WELLBY) for sustained community participation/volunteering (default uplift `0.03`/yr).
- **Optimism Bias & Sensitivity Multipliers:**
  - **Conservative (Low):** `0.65x` on benefit flows, `+20%` optimism bias on CapEx.
  - **Central (Base):** `1.00x` on benefit flows, `+10%` optimism bias on CapEx.
  - **Optimistic (High):** `1.25x` on benefit flows, `0%` optimism bias on CapEx.

### 2. Core Equations
1. **Present Value of Costs ($PV_C$):**
   $$PV_C = \text{CapEx}_0 \times (1 + \text{OptimismBias}) + \sum_{t=1}^{T} \frac{\text{AnnualOpEx}_t}{(1 + 0.035)^t}$$
2. **Annual Use Value ($U_t$):**
   Counts only **incremental** visits (`max(0, projected - current)`), or **retained + new** visits when urgent rescue prevents closure:
   $$U_t = \text{NetAdditionalVisits}_t \times \text{ProxyVisitWTP}_{\text{adjusted}}$$
3. **Annual Non-Use Value ($NU_t$):**
   Scaled by a **Marginal Intervention Factor** ($\alpha \in [0.15, 0.85]$):
   $$NU_t = \text{CatchmentHouseholds} \times \text{ProxyHouseholdWTP}_{\text{adjusted}} \times \alpha$$
4. **Annual Wellbeing Value ($W_t$):**
   $$W_t = \text{ActiveRegularParticipants} \times 0.03 \times \text{WellbyUnitValue}$$
5. **Present Value of Benefits ($PV_B$) & Headline Metrics:**
   $$PV_B = \sum_{t=1}^{T} \frac{(U_t + NU_t + W_t) \times \text{SensitivityMultiplier}}{(1 + 0.035)^t}$$
   - $NPSV = PV_B - PV_C$
   - $BCR = \frac{PV_B}{PV_C}$ (`null` when $PV_C = 0$)

### 3. Double-Counting Prevention Rule
- Users select **one primary asset archetype** (auto-suggested from NHLE title/category via `src/data/archetypeSuggester.ts`).
- Optional secondary functions apply a **capped `0.25x` weighting** rather than summing two full WTP studies.

---

## Spatial Data & Open API Architecture (`src/services/` & `scripts/`)

### `scripts/convert-nhle.mjs` (`npm run convert:nhle`)
- Streams RFC 4180 CSV (handling quoted multi-line names) and transforms OSGB36 Easting/Northing to WGS84 `[lon, lat]` via Airy 1830 inverse Transverse Mercator + 7-parameter Helmert transform.
- Outputs 48 GeoJSON shards (`public/data/nhle/by-id/<3-digit-prefix>.geojson`), `names.tsv`, and `manifest.json`. Supports `--single` to also emit monolithic `NHLE.geojson`.

### `src/services/nhleLookup.ts`
- Fast exact List Entry lookups from cached GeoJSON shards; lazy-loaded multi-token name/NGR search ranked by Grade (`I > II* > II`).
- Automatic fallback to `searchNhleFromEsri` / `lookupNhleFromEsri` when local shards are not deployed.

### `src/services/historicEnglandEsri.ts`
- Parallel queries across 8 Historic England ArcGIS REST layers (Listed Building Polygons & Points deduplicated by `ListEntry`, Scheduled Monuments, Parks & Gardens, Battlefields, World Heritage Sites, Conservation Areas, Heritage at Risk Register 2026).
- `reverseGeocodeLocation` / `geocodePostcode` via `postcodes.io` (returning postcode, Local Authority District, LSOA, Region, and English IMD rank/decile).
- `fetchOnsDistrictHouseholds` via ONS Nomis Census 2021 (`NM_2062_1` / TS044).

### `src/components/HeritageAssetMap.tsx`
- Lazy-loaded MapLibre GL v6 map with `canvasContextAttributes: { preserveDrawingBuffer: true }` for Step 4 PDF map snapshots.
- Renders both polygons (`he-context`) and centroid markers (`he-context-markers`) so tiny ~2 m NHLE Listed Building polygon triangles remain clearly visible.
- Uses separate `he-conservation-line` (constant `line-dasharray: [4, 2]`) and `he-context-line` (solid) layers to satisfy MapLibre style validation.
- Single prioritized `map.on('click')` handler querying `he-context-points` (with 5 px tolerance) before `he-context-fill` so individual properties inside Conservation Areas are always selectable.

---

## UI / UX Specification (4-Step Wizard)

1. **Step 1: The Heritage Asset (`Step1Asset.tsx`)**
   - Live NHLE search bar (by name, List Entry #, or NGR), direct NHLE number **Look up**, and postcode **Locate** button.
   - Lazy-loaded **Heritage Context Map** with radius selector (100/250/500 m), toggleable layer key, click-to-select asset popups, Conservation Area & Heritage at Risk 2026 detection, and **GeoJSON** bundle download.
   - **Suggested from NHLE** archetype banner + 6 CHC proxy cards + optional `0.25x` secondary function.
2. **Step 2: What Changes? (`Step2Intervention.tsx`)**
   - Intervention Type ($\alpha = 0.85, 0.55, 0.30, 0.15$), Current vs Projected annual visits (additionality guardrail), Regular Participants (WELLBY), and Significance Reach selector with **ONS Census 2021 & IMD Context** banner + one-click **Use ONS figure**.
3. **Step 3: Project Costs & Timeframe (`Step3Costs.tsx`)**
   - CapEx (£), Ongoing Annual OpEx (£/yr), NLHF volunteer hours (£150/£350/£500 per 7.5-hr day), and 10 vs 30-year appraisal toggle.
4. **Step 4: Funder-Ready SCBA Report (`Step4Report.tsx` & `reportGenerator.ts`)**
   - Headline BCR, NPSV, sensitivity table, and breakdown bars.
   - Funder Narrative Switcher (**NLHF**, **UKSPF / Local Authority**, **Trusts / AHF**) incorporating Conservation Area, nearby designated assets, Heritage at Risk, and IMD deprivation evidence.
   - **Spatial & Statutory Heritage Context** card with embedded MapLibre snapshot.
   - **Green Book Option Appraisal Comparison** (pin baseline option and compare incremental CapEx, PV Benefits, NPSV, and BCR).
   - Exports: `Print / Save as PDF`, `Download Markdown (.md)`, `Copy Narrative`, plus `Save JSON` / `Load JSON` in `App.tsx`.

---

## Quality Checks & Testing
Run `npm test` and `npm run build` before finishing any change. Unit test suites (Vitest):
- `src/engine/scbaEngine.test.ts` — Green Book discounting, `0.25x` double-counting cap, sensitivity monotonicity, additionality, NLHF volunteer rates, zero-cost edge cases.
- `src/services/nhleLookup.test.ts` — OSGB36 → WGS84 accuracy, grade mapping, GeoJSON shard lookup, multi-token search ranking.
- `src/services/historicEnglandEsri.test.ts` — Esri JSON → GeoJSON conversion, polygon-over-point deduplication, live context / Heritage at Risk / Conservation Area detection, IMD decile math, ONS Nomis household parsing.
- `src/data/archetypeSuggester.test.ts` — NHLE designation and title keyword archetype suggestions.
