# Methodology & HM Treasury Green Book Guardrails

This document details the economic appraisal methodology implemented in `src/engine/scbaEngine.ts` and `src/data/`. Every calculation is executed purely in TypeScript and unit-tested in `src/engine/scbaEngine.test.ts`.

---

## 1. Core Appraisal Parameters

| Parameter | Value | Reference |
| :--- | :--- | :--- |
| Social Time Preference Rate ($r$) | `3.5%` p.a. (`0.035`) | HM Treasury *Green Book* (years 0–30) |
| Appraisal Period ($T$) | `10` or `30` years | 10 yrs (minor/access) or 30 yrs (major capital) |
| Price Base Year | `2026` GBP | Uprated via HM Treasury GDP deflators (`src/data/gdpDeflators.ts`) |
| WELLBY Base Value | `£13,000` (2019 prices) | HM Treasury *Wellbeing Guidance for Appraisal* |
| Default Annual WELLBY Uplift | `0.03` per participant/yr | Conservative sustained volunteering/engagement uplift |
| Secondary Archetype Cap | `0.25×` | Double-counting prevention guardrail |
| NLHF Volunteer Day Length | `7.5` hours | Standard National Lottery Heritage Fund guidance |
| NLHF Volunteer Daily Rates | £150 / £350 / £500 | General / Skilled / Professional (memo item) |

---

## 2. Core Equations

### Present Value of Costs ($PV_C$)
Year 0 capital expenditure is adjusted by the scenario's optimism bias multiplier, and ongoing net annual operating/maintenance costs are discounted over years $1 \dots T$:

$$PV_C = \text{CapEx}_0 \times (1 + \text{OptimismBias}) + \sum_{t=1}^{T} \frac{\text{AnnualOpEx}_t}{(1 + 0.035)^t}$$

### Annual Use Value ($U_t$)
Counts only **net additional** visits (or **retained + new** visits when an urgent rescue prevents permanent closure):

$$U_t = \text{NetAdditionalVisits}_t \times \text{ProxyVisitWTP}_{\text{uprated}}$$

### Annual Non-Use Value ($NU_t$)
Applied to catchment households and scaled by a **Marginal Intervention Factor** ($\alpha \in [0.15, 0.85]$) so routine repairs do not claim 100% of total asset existence value:

$$NU_t = \text{CatchmentHouseholds} \times \text{ProxyHouseholdWTP}_{\text{uprated}} \times \alpha$$

| Intervention Type | Marginal Factor ($\alpha$) | Additionality Rule |
| :--- | :---: | :--- |
| Urgent Rescue / Prevents Permanent Closure | `0.85` | Counts all projected visits (retained + new) |
| Major Restoration & Reopening Unused Spaces | `0.55` | Counts incremental visits (`projected - current`) |
| Access, Interpretation & Community Facilities Upgrade | `0.30` | Counts incremental visits (`projected - current`) |
| Routine Fabric Repair / Maintenance | `0.15` | Counts incremental visits (`projected - current`) |

### Annual Wellbeing Value ($W_t$)
$$W_t = \text{ActiveRegularParticipants} \times 0.03 \times \text{WELLBY}_{\text{uprated}}$$

### Present Value of Benefits ($PV_B$) & Headline Metrics
$$PV_B = \sum_{t=1}^{T} \frac{(U_t + NU_t + W_t) \times \text{BenefitMultiplier}}{(1 + 0.035)^t}$$

- **Net Present Social Value (NPSV):** $NPSV = PV_B - PV_C$
- **Benefit-Cost Ratio (BCR):** $BCR = \frac{PV_B}{PV_C}$ (returns `null` when $PV_C = 0$ to prevent `NaN`/`Infinity`)

---

## 3. Sensitivity Analysis Bounds

| Scenario | Benefit Multiplier | CapEx Optimism Bias | Purpose |
| :--- | :---: | :---: | :--- |
| **Conservative (Low)** | `0.65×` | `+20%` | Downside stress test |
| **Central (Base)** | `1.00×` | `+10%` | Primary Green Book headline case |
| **Optimistic (High)** | `1.25×` | `0%` | Upside potential |

---

## 4. Built-In Methodological Guardrails

1. **Double-Counting Prevention:** Selecting a secondary heritage archetype (e.g., a parish church operating an accredited museum) applies a strict **`0.25×` cap** to the secondary study's WTP rather than summing two full valuation studies. Duplicate primary/secondary selections are ignored.
2. **Additionality / Deadweight Enforcement:** Non-closure interventions only count incremental visitors above baseline (`max(0, projected - current)`).
3. **Catchment Reach Confirmation:** Selecting Regional (`450,000` hh) or National (`1,500,000` hh conservative subset) requires explicit user confirmation before advancing. Where available, exact **ONS Census 2021 Local Authority household counts** can replace the default district estimate.
4. **Green Book Option Comparison:** Applicants can pin a baseline option (e.g., *Do Minimum / Routine Repair*) in Step 4 and compare incremental CapEx, PV Benefits, NPSV, and BCR against a preferred capital option.

---

## 5. Bundled CHC Proxy Valuation Studies & Provenance

### Where Do the 2021–2022 Base Values Come From?
The base-year Willingness-to-Pay (WTP) values in `src/data/proxyStudies.ts` are **indicative benefit-transfer synthesis benchmarks** compiled from UK Culture and Heritage Capital (CHC) valuation literature published around 2020–2023 (including DCMS Rapid Evidence Assessments, Historic England *Heritage and the Economy* / High Street HAZ studies, and Natural England green space valuations), rebased to `2021` or `2022` GBP and then uprated to `2026` prices using HM Treasury GDP deflators (`src/data/gdpDeflators.ts`).

**Important Transparency Note:** These bundled figures are representative rapid-screening syntheses designed to help small heritage organisations produce proportionate, Green Book-structured indicative appraisals without hiring an economist. They are **not** verbatim single-row extracts from one DCMS spreadsheet. For formal HM Treasury Five Case Business Cases or major capital schemes (typically >£5m), practitioners should verify exact asset-class values directly against the official **DCMS Culture and Heritage Capital Portal & Evidence Bank** below or commission bespoke stated-preference valuation research.

| Archetype | Base Use WTP (/visit) | Base Non-Use WTP (/hh/yr) | Base Year | Confidence | Source Synthesis |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Historic Place of Worship / Cathedral / Parish Church | £7.80 | £12.40 | 2022 | High | [DCMS CHC Portal](https://www.gov.uk/guidance/culture-and-heritage-capital-portal) — Church/Cathedral Valuation Synthesis |
| Civic / Historic High Street & Public Building | £6.20 | £9.50 | 2022 | High | [Historic England Heritage Counts](https://historicengland.org.uk/research/heritage-counts/) / DCMS HSHAZ Evidence Bank |
| Local Museum, Gallery or Archive | £9.40 | £8.10 | 2021 | High | [DCMS CHC Portal](https://www.gov.uk/guidance/culture-and-heritage-capital-portal) — Museums & Galleries REA |
| Industrial Heritage / Historic Mill / Transport Site | £8.50 | £7.60 | 2022 | Medium-High | [DCMS CHC Portal](https://www.gov.uk/guidance/culture-and-heritage-capital-portal) — Industrial Heritage Benchmarks |
| Historic Park, Garden or Designed Landscape | £4.90 | £11.20 | 2022 | High | [DCMS CHC Portal](https://www.gov.uk/guidance/culture-and-heritage-capital-portal) — Natural England / DCMS Green Space Synthesis |
| Archaeological Monument / Scheduled Site | £6.80 | £8.90 | 2021 | Medium | [DCMS CHC Portal](https://www.gov.uk/guidance/culture-and-heritage-capital-portal) — Scheduled Monument Benchmarks |

---

## 6. Official Authoritative References

- **DCMS Culture and Heritage Capital Portal (Guidance, Framework & Evidence Bank):** [gov.uk/guidance/culture-and-heritage-capital-portal](https://www.gov.uk/guidance/culture-and-heritage-capital-portal)
- **HM Treasury *The Green Book* (Appraisal and Evaluation in Central Government):** [gov.uk/government/publications/the-green-book-appraisal-and-evaluation-in-central-government](https://www.gov.uk/government/publications/the-green-book-appraisal-and-evaluation-in-central-government)
- **HM Treasury *Wellbeing Guidance for Appraisal* (WELLBY Methodology):** [gov.uk/government/publications/green-book-supplementary-guidance-wellbeing](https://www.gov.uk/government/publications/green-book-supplementary-guidance-wellbeing)
- **HM Treasury *GDP Deflators at Market Prices*:** [gov.uk/government/collections/gdp-deflators-at-market-prices-and-money-gdp](https://www.gov.uk/government/collections/gdp-deflators-at-market-prices-and-money-gdp)
- **Historic England *Heritage Counts* & *Heritage and the Economy*:** [historicengland.org.uk/research/heritage-counts/](https://historicengland.org.uk/research/heritage-counts/)
