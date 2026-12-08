import { OFFICIAL_REFERENCE_URLS } from '../data/proxyStudies';
import {
  type ScbaInput,
  type ScbaOutput,
  INTERVENTION_OPTIONS,
  formatBcr,
  formatGbp,
} from './scbaEngine';

export type FunderProfileId = 'nlhf' | 'ukspf' | 'ahf';

export interface FunderProfile {
  id: FunderProfileId;
  name: string;
  shortName: string;
  emphasis: string;
}

export const FUNDER_PROFILES: readonly FunderProfile[] = [
  {
    id: 'nlhf',
    name: 'National Lottery Heritage Fund (NLHF)',
    shortName: 'NLHF',
    emphasis: 'Heritage at Risk, community wellbeing (WELLBY), and inclusive public access',
  },
  {
    id: 'ukspf',
    name: 'Local Authority / UKSPF / Regeneration',
    shortName: 'UKSPF / Local Authority',
    emphasis: 'Town centre vitality, local pride of place, and social value per £1 invested',
  },
  {
    id: 'ahf',
    name: 'Charitable Trust / Architectural Heritage Fund',
    shortName: 'Trusts / AHF',
    emphasis: 'Proportionate conservation value, sustainable stewardship, and community benefit',
  },
] as const;

export interface PinnedBaselineOption {
  label: string;
  interventionLabel: string;
  capexGbp: number;
  pvBenefits: number;
  pvCosts: number;
  npsv: number;
  bcr: number | null;
}

function buildSpatialEvidenceParagraph(input: ScbaInput, funder: FunderProfileId): string | null {
  const sc = input.spatialContext;
  if (!sc) return null;

  const parts: string[] = [];

  if (sc.conservationAreaName && sc.nearbyDesignatedCount && sc.nearbyDesignatedCount > 1) {
    parts.push(
      `The asset sits within the ${sc.conservationAreaName} Conservation Area alongside ${sc.nearbyDesignatedCount.toLocaleString('en-GB')} designated heritage assets within ${sc.contextRadiusMeters ?? 250} m, reinforcing its contribution to historic townscape and place-based regeneration.`,
    );
  } else if (sc.conservationAreaName) {
    parts.push(
      `The asset sits within the ${sc.conservationAreaName} Conservation Area, supporting wider historic townscape character.`,
    );
  } else if (sc.nearbyDesignatedCount && sc.nearbyDesignatedCount > 1) {
    parts.push(
      `Historic England spatial screening identifies ${sc.nearbyDesignatedCount.toLocaleString('en-GB')} designated heritage assets within ${sc.contextRadiusMeters ?? 250} m, situating the intervention within an established historic environment.`,
    );
  }

  if (sc.imdDecile) {
    const areaLabel = sc.adminDistrict ? `${sc.adminDistrict}` : 'its local authority';
    if (sc.imdDecile <= 3) {
      const emphasis =
        funder === 'ukspf'
          ? 'supporting HM Treasury Green Book distributional and local regeneration priorities'
          : 'directly aligning with NLHF inclusion and Green Book distributional weighting principles';
      parts.push(
        `Located in ${areaLabel} (English IMD Decile ${sc.imdDecile} of 10 — among the 30% most deprived neighbourhoods in England), the project delivers public heritage benefits in a high-need community, ${emphasis}.`,
      );
    } else if (sc.adminDistrict) {
      parts.push(
        `Located in ${areaLabel} (English IMD Decile ${sc.imdDecile} of 10${sc.districtHouseholds ? `; ONS Census 2021 district total: ${sc.districtHouseholds.toLocaleString('en-GB')} households` : ''}).`,
      );
    }
  }

  return parts.length > 0 ? parts.join(' ') : null;
}

export function generateFunderNarrative(
  input: ScbaInput,
  output: ScbaOutput,
  funder: FunderProfileId,
): string {
  const assetLabel = input.assetName.trim() || 'the heritage asset';
  const locationSuffix = input.postcode.trim() ? ` (${input.postcode.trim()})` : '';
  const intervention =
    INTERVENTION_OPTIONS.find((o) => o.id === input.interventionTypeId)?.label ??
    'heritage capital intervention';

  const centralBcr = formatBcr(output.central.bcr);
  const lowBcr = formatBcr(output.conservative.bcr);
  const highBcr = formatBcr(output.optimistic.bcr);
  const npsv = formatGbp(output.central.npsv);
  const pvBenefits = formatGbp(output.central.pvBenefits);
  const pvCosts = formatGbp(output.central.pvCosts);
  const wellbyPv = formatGbp(output.central.pvWellbeingBenefits);
  const period = input.appraisalPeriodYears;

  const harSentence = input.onHeritageAtRiskRegister
    ? ` As a ${input.listingStatus} asset currently on the Heritage at Risk Register, timely intervention is critical to prevent irreversible loss of public value.`
    : ` As a ${input.listingStatus} heritage asset, the proposed works safeguard long-term public cultural value.`;

  const volunteerNote =
    output.volunteerInKind.totalValueGbp > 0
      ? ` In addition, community volunteers will contribute an estimated ${output.volunteerInKind.totalHours.toLocaleString('en-GB')} hours during delivery (valued at ${formatGbp(output.volunteerInKind.totalValueGbp)} in-kind using standard NLHF rates).`
      : '';

  const spatialParagraph = buildSpatialEvidenceParagraph(input, funder);

  if (funder === 'nlhf') {
    return [
      `An HM Treasury Green Book-compliant Social Cost-Benefit Analysis (SCBA) using the DCMS/Historic England Culture and Heritage Capital (CHC) framework demonstrates strong value for money for ${assetLabel}${locationSuffix}.${harSentence}`,
      `Over a ${period}-year appraisal period (discounted at 3.5% p.a. with +10% CapEx optimism bias), the ${intervention.toLowerCase()} is estimated to generate ${pvBenefits} in Present Value social benefits against ${pvCosts} in Present Value costs. This yields a Central Benefit-Cost Ratio (BCR) of ${centralBcr} (sensitivity range: ${lowBcr} Conservative to ${highBcr} Optimistic) and a Net Present Social Value (NPSV) of ${npsv}.`,
      `Crucially for NLHF Investment Principles, sustained community participation and volunteering (${input.activeRegularParticipants.toLocaleString('en-GB')} active participants) generates ${wellbyPv} in discounted wellbeing value (HM Treasury WELLBY methodology), alongside ${output.auditTrail.netAdditionalVisits.toLocaleString('en-GB')} net additional/retained annual visits.${volunteerNote}`,
      ...(spatialParagraph ? [spatialParagraph] : []),
    ].join('\n\n');
  }

  if (funder === 'ukspf') {
    return [
      `This Social Cost-Benefit Analysis (SCBA) evaluates the proposed ${intervention.toLowerCase()} at ${assetLabel}${locationSuffix} in accordance with HM Treasury Green Book and DCMS Culture and Heritage Capital (CHC) guidance.`,
      `For every £1 of discounted public and capital investment, the project delivers ${output.central.bcr !== null ? `£${output.central.bcr.toFixed(2)}` : 'positive'} in measurable social value (Central BCR ${centralBcr}; Conservative ${lowBcr} to Optimistic ${highBcr}), producing a Net Present Social Value of ${npsv} over ${period} years.`,
      `By strengthening local pride of place across ${input.catchmentHouseholds.toLocaleString('en-GB')} catchment households (scaled conservatively by a ${(output.auditTrail.marginalAlpha * 100).toFixed(0)}% marginal intervention factor) and supporting ${output.auditTrail.netAdditionalVisits.toLocaleString('en-GB')} net additional annual visits, the investment directly advances local regeneration, high street vitality, and community cohesion.${volunteerNote}`,
      ...(spatialParagraph ? [spatialParagraph] : []),
    ].join('\n\n');
  }

  return [
    `Using the HM Treasury Green Book and DCMS/Historic England Culture and Heritage Capital (CHC) Benefit Transfer methodology, the proposed ${intervention.toLowerCase()} at ${assetLabel}${locationSuffix} represents a proportionate and defensible charitable investment.${harSentence}`,
    `Over ${period} years (at the 3.5% social discount rate and +10% optimism bias on capital costs), the project delivers ${pvBenefits} in Present Value social benefits against ${pvCosts} in Present Value costs — a Central BCR of ${centralBcr} (range ${lowBcr} to ${highBcr}) and a Net Present Social Value of ${npsv}.`,
    `Methodological guardrails have been applied throughout: only incremental/retained visits are counted, non-use values are capped by a ${(output.auditTrail.marginalAlpha * 100).toFixed(0)}% marginal factor${output.auditTrail.secondaryCapApplied ? ', and secondary asset functions are capped at 0.25x to prevent double-counting' : ''}.${volunteerNote}`,
    ...(spatialParagraph ? [spatialParagraph] : []),
  ].join('\n\n');
}

export function generateMarkdownReport(
  input: ScbaInput,
  output: ScbaOutput,
  funder: FunderProfileId,
  pinnedBaseline?: PinnedBaselineOption | null,
): string {
  const assetName = input.assetName.trim() || 'Untitled Heritage Asset';
  const narrative = generateFunderNarrative(input, output, funder);
  const { auditTrail } = output;
  const sc = input.spatialContext;

  const nhleLink = input.nhleNumber.trim()
    ? `[NHLE #${input.nhleNumber.trim()}](https://historicengland.org.uk/listing/the-list/list-entry/${encodeURIComponent(input.nhleNumber.trim())})`
    : null;

  const spatialLines: string[] = [];
  if (nhleLink) spatialLines.push(`- **Historic England Record:** ${nhleLink}`);
  if (input.nhleNgr) spatialLines.push(`- **OS Grid Reference:** ${input.nhleNgr}`);
  if (input.nhleCoordinates) {
    spatialLines.push(
      `- **Coordinates (WGS84):** ${input.nhleCoordinates[1].toFixed(5)}°N, ${input.nhleCoordinates[0].toFixed(5)}°E`,
    );
  }
  if (sc?.adminDistrict) {
    spatialLines.push(
      `- **Local Authority:** ${sc.adminDistrict}${sc.region ? ` (${sc.region})` : ''}${sc.districtHouseholds ? ` — ${sc.districtHouseholds.toLocaleString('en-GB')} households (ONS Census 2021)` : ''}`,
    );
  }
  if (sc?.imdDecile) {
    spatialLines.push(
      `- **Deprivation (English IMD):** Decile ${sc.imdDecile} of 10${sc.lsoaName ? ` (LSOA: ${sc.lsoaName})` : ''}`,
    );
  }
  if (sc?.conservationAreaName) {
    spatialLines.push(`- **Conservation Area:** ${sc.conservationAreaName}`);
  }
  if (sc?.nearbyDesignatedCount !== undefined) {
    const breakdownText = sc.nearbyBreakdown
      ? Object.entries(sc.nearbyBreakdown)
          .filter(([k]) => k !== 'Conservation Areas')
          .map(([k, v]) => `${k}: ${v}`)
          .join(', ')
      : '';
    spatialLines.push(
      `- **Nearby Designated Assets (${sc.contextRadiusMeters ?? 250} m radius):** ${sc.nearbyDesignatedCount}${breakdownText ? ` (${breakdownText})` : ''}`,
    );
  }

  const spatialSection =
    spatialLines.length > 0
      ? `\n---\n\n## Spatial & Statutory Heritage Context\n\n${spatialLines.join('\n')}\n`
      : '';

  const currentIntervention =
    INTERVENTION_OPTIONS.find((o) => o.id === input.interventionTypeId)?.label ??
    'Current Option';

  const comparisonSection = pinnedBaseline
    ? `\n---\n\n## Green Book Option Appraisal Comparison (Central Scenario)\n\n| Option | Intervention | CapEx | PV Benefits | PV Costs | NPSV | Central BCR |\n| :--- | :--- | :---: | :---: | :---: | :---: | :---: |\n| **Baseline (${pinnedBaseline.label})** | ${pinnedBaseline.interventionLabel} | ${formatGbp(pinnedBaseline.capexGbp)} | ${formatGbp(pinnedBaseline.pvBenefits)} | ${formatGbp(pinnedBaseline.pvCosts)} | ${formatGbp(pinnedBaseline.npsv)} | **${formatBcr(pinnedBaseline.bcr)}** |\n| **Preferred (Current)** | ${currentIntervention} | ${formatGbp(input.capexGbp)} | ${formatGbp(output.central.pvBenefits)} | ${formatGbp(output.central.pvCosts)} | ${formatGbp(output.central.npsv)} | **${formatBcr(output.central.bcr)}** |\n`
    : '';

  return `# Culture & Heritage Capital (CHC) Social Cost-Benefit Analysis

**Asset:** ${assetName}${input.postcode ? ` (${input.postcode})` : ''}  
**Designation:** ${input.listingStatus}${input.onHeritageAtRiskRegister ? ' — On Heritage at Risk Register' : ''}${nhleLink ? ` | ${nhleLink}` : ''}  
**Appraisal Window:** ${input.appraisalPeriodYears} years (HM Treasury Green Book 3.5% social discount rate, ${auditTrail.priceYear} GBP prices)

---

## Executive Summary (${FUNDER_PROFILES.find((f) => f.id === funder)?.name})

${narrative}
${spatialSection}
---

## Headline SCBA Metrics

| Scenario | Benefit Multiplier | CapEx Optimism Bias | PV Benefits | PV Costs | NPSV | BCR |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Conservative (Low) | 0.65x | +20% | ${formatGbp(output.conservative.pvBenefits)} | ${formatGbp(output.conservative.pvCosts)} | ${formatGbp(output.conservative.npsv)} | **${formatBcr(output.conservative.bcr)}** |
| **Central (Base)** | **1.00x** | **+10%** | **${formatGbp(output.central.pvBenefits)}** | **${formatGbp(output.central.pvCosts)}** | **${formatGbp(output.central.npsv)}** | **${formatBcr(output.central.bcr)}** |
| Optimistic (High) | 1.25x | 0% | ${formatGbp(output.optimistic.pvBenefits)} | ${formatGbp(output.optimistic.pvCosts)} | ${formatGbp(output.optimistic.npsv)} | **${formatBcr(output.optimistic.bcr)}** |

### Central Present Value Breakdown (${input.appraisalPeriodYears} Years)
- **Use Value (Visitors):** ${formatGbp(output.central.pvUseBenefits)}
- **Non-Use Value (Catchment Households):** ${formatGbp(output.central.pvNonUseBenefits)}
- **Wellbeing Value (WELLBY):** ${formatGbp(output.central.pvWellbeingBenefits)}
- **Discounted Capital Cost (incl. +10% Optimism Bias):** ${formatGbp(output.central.pvCapex)}
- **Discounted Ongoing OpEx:** ${formatGbp(output.central.pvOpex)}
- **In-Kind Volunteer Contribution (NLHF Rates, memo item):** ${formatGbp(output.volunteerInKind.totalValueGbp)} (${output.volunteerInKind.totalHours} hrs)
${comparisonSection}
---

## Methodological Audit Trail & Guardrails

- **Primary Proxy Study:** ${auditTrail.primaryStudy.name} — [${auditTrail.primaryStudy.sourceCitation}](${auditTrail.primaryStudy.sourceUrl}) (Confidence: ${auditTrail.primaryStudy.confidenceTier}, Base Year: ${auditTrail.primaryStudy.baseYear}, GDP Deflator Factor: ${auditTrail.primaryDeflatorFactor.toFixed(3)}x)
- **Secondary Archetype Double-Counting Control:** ${
    auditTrail.secondaryCapApplied && auditTrail.secondaryStudy
      ? `${auditTrail.secondaryStudy.name} included at capped 0.25x weighting to prevent double-counting.`
      : 'Single primary archetype selected (no secondary flow added).'
  }
- **Uprated WTP Values (${auditTrail.priceYear} prices):** Use Value = £${auditTrail.adjustedUseWtpPerVisit.toFixed(2)}/visit | Non-Use Value = £${auditTrail.adjustedNonUseWtpPerHousehold.toFixed(2)}/household/year
- **Marginal Intervention Factor (α):** ${(auditTrail.marginalAlpha * 100).toFixed(0)}%
- **Additionality:** ${auditTrail.netAdditionalVisits.toLocaleString('en-GB')} net additional/retained annual visits
- **WELLBY Valuation:** £${Math.round(auditTrail.wellbyUnitValueCurrentPrices).toLocaleString('en-GB')} per WELLBY (2019 base £13,000 uprated by ${auditTrail.wellbyDeflatorFactor.toFixed(3)}x) × ${auditTrail.wellbyUplift} uplift
- **Authoritative References:** [DCMS Culture & Heritage Capital Portal](${OFFICIAL_REFERENCE_URLS.dcmsChcPortal}) | [HM Treasury Green Book](${OFFICIAL_REFERENCE_URLS.greenBook}) | [HM Treasury WELLBY Guidance](${OFFICIAL_REFERENCE_URLS.wellbyGuidance}) | [HM Treasury GDP Deflators](${OFFICIAL_REFERENCE_URLS.gdpDeflators})
`;
}
