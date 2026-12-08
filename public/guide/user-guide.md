# User Guide: Preparing a Grant-Bid SCBA Appendix

This guide walks non-economist applicants (parish churches, heritage trusts, community groups, and local authorities) through creating an HM Treasury *Green Book*-compliant Social Cost-Benefit Analysis (SCBA) appendix in four steps.

---

## Step 1: Identify the Heritage Asset

1. **Search the NHLE:** Use the **Look up from NHLE** search bar to find your asset by **official name** (e.g., `York Minster`, `St Mary`), **NHLE List Entry Number** (e.g., `1257242`), or **OS Grid Reference** (e.g., `SE 59422`).
   - Alternatively, enter a UK **Postcode** and click the map-pin icon to jump the map to your area, then click any Listed Building, Scheduled Monument, or Registered Park on the map and choose **Use this asset**.
2. **Review Automatic Enrichments:**
   - **Asset Name**, **NHLE List Entry Number**, **Designation Status**, and **Postcode** populate automatically.
   - The **Heritage Context Map** loads live Historic England layers around your site (100 m / 250 m / 500 m radius). If a matching entry is found on the **Heritage at Risk Register 2026**, the checkbox ticks automatically.
   - Click **GeoJSON** in the map toolbar at any time to download a QGIS-ready GeoJSON bundle of your asset and its surrounding statutory heritage context.
3. **Choose a Primary Asset Archetype:**
   - If the tool recognises the building type from its NHLE title or designation, a **Suggested from NHLE** banner appears — click **Apply suggestion** or select any of the six CHC archetypes manually.
   - If the asset serves a distinct second function (e.g., a parish church housing an accredited museum), enable **Secondary Heritage Function** (automatically capped at `0.25×` to prevent double-counting).

---

## Step 2: Define What Changes (Intervention & Reach)

1. **Select the Intervention Type:** Choose the option that best matches your capital project. This sets the **Marginal Intervention Factor ($\alpha$)** from `0.15` (Routine Fabric Repair) to `0.85` (Urgent Rescue preventing closure).
2. **Enter Visitor & Participant Numbers:**
   - Provide realistic **Current** and **Projected** annual visits. For non-closure projects, only the net increase is valued.
   - Enter **Regular Participants / Volunteers** (people engaged in sustained volunteering, workshops, or community activity) to calculate HM Treasury **WELLBY** wellbeing benefits.
3. **Set Significance Reach (Catchment Households):**
   - Select the appropriate reach preset.
   - If an **ONS Census 2021** banner appears showing your Local Authority's exact household count and **IMD Deprivation Decile**, click **Use ONS figure** to anchor your non-use valuation in official ONS statistics.

---

## Step 3: Project Costs & Timeframe

1. **Capital Cost (CapEx £):** Enter total upfront capital cost (Year 0). Optimism bias (`+20%` Low / `+10%` Central / `0%` High) is added automatically.
2. **Annual Operating Cost Change (OpEx £/yr):** Enter any ongoing net maintenance/running cost increase (or `0` if covered by existing revenue).
3. **Volunteer Delivery Hours:** Optionally enter General, Skilled, and Professional volunteer hours contributed during project delivery — these are valued at standard NLHF daily rates and reported transparently as an in-kind memo item.
4. **Appraisal Window:** Choose **10 Years** (minor repairs / interpretation) or **30 Years** (major structural restoration).

---

## Step 4: Funder-Ready SCBA Report & Option Comparison

1. **Review Headline Metrics:** Check the **Central BCR**, **NPSV**, and Conservative–Optimistic sensitivity range.
2. **Tailor the Executive Narrative:** Switch between **NLHF**, **UKSPF / Local Authority**, and **Trusts / AHF** to generate copy-ready prose that weaves in your spatial context (Conservation Area, nearby designated assets, Heritage at Risk status, and IMD deprivation decile).
3. **Compare Green Book Options (Optional):**
   - Click **Pin Current as Baseline** (for example, after modelling a *Routine Repair* option).
   - Return to Steps 2–3, adjust to your *Preferred Capital Option*, and return to Step 4 to view the side-by-side **Green Book Option Appraisal Comparison** table.
4. **Export & Save:**
   - **Print / Save as PDF:** Produces a clean, print-formatted appendix including the captured map snapshot.
   - **Download Markdown (`.md`):** Full structured report with tables, spatial context, option comparison, and methodological audit trail.
   - **Copy Narrative:** Copies the executive narrative directly to your clipboard for grant portals.
   - **Save JSON / Load JSON** (in the footer): Save your draft locally or share it with colleagues — your work is also saved automatically in your browser's `localStorage`.
