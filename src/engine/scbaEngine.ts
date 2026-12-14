import {
  CURRENT_PRICE_YEAR,
  getDeflatorFactor,
  uprateToCurrentPrices,
} from '../data/gdpDeflators';
import {
  type AssetArchetypeId,
  type CustomArchetypeConfig,
  type ProxyStudy,
  getProxyStudyById,
  resolveProxyStudy,
} from '../data/proxyStudies';
import type { CatchmentPresetId } from '../data/catchmentPresets';

/**
 * HM Treasury Green Book core constants.
 * Reference: HM Treasury, The Green Book: Central Government Guidance on Appraisal and Evaluation.
 */
export const GREEN_BOOK_CONSTANTS = {
  /** Social Time Preference Rate (STPR) for years 0–30 */
  SOCIAL_DISCOUNT_RATE: 0.035,
  /** Base WELLBY valuation in 2019 GBP prices (HM Treasury Wellbeing Guidance for Appraisal) */
  WELLBY_BASE_VALUE_2019: 13_000,
  /** Default annual WELLBY uplift per sustained active participant/volunteer */
  DEFAULT_WELLBY_UPLIFT: 0.03,
  /** Maximum weighting applied to a secondary asset archetype to prevent double-counting */
  SECONDARY_ARCHETYPE_CAP: 0.25,
  /** Standard NLHF volunteer day length in hours */
  NLHF_HOURS_PER_DAY: 7.5,
  /** Standard NLHF daily volunteer valuation rates (GBP/day) */
  NLHF_DAILY_RATES: {
    general: 150,
    skilled: 350,
    professional: 500,
  },
} as const;

export type ListingStatus =
  | 'Grade I'
  | 'Grade II*'
  | 'Grade II'
  | 'Scheduled Monument'
  | 'Locally Listed / Unlisted';

export type InterventionTypeId =
  | 'urgent-rescue'
  | 'major-restoration'
  | 'access-interpretation'
  | 'routine-repair';

export interface InterventionOption {
  id: InterventionTypeId;
  label: string;
  description: string;
  /** Marginal Intervention Factor (alpha in [0.15, 1.0]) */
  alpha: number;
}

export const INTERVENTION_OPTIONS: readonly InterventionOption[] = [
  {
    id: 'urgent-rescue',
    label: 'Urgent Rescue / Prevents Permanent Closure',
    description:
      'Critical structural intervention preventing imminent loss, dereliction, or permanent closure of the heritage asset.',
    alpha: 0.85,
  },
  {
    id: 'major-restoration',
    label: 'Major Restoration & Reopening Unused Spaces',
    description:
      'Comprehensive capital restoration bringing disused or at-risk spaces back into active public and heritage use.',
    alpha: 0.55,
  },
  {
    id: 'access-interpretation',
    label: 'Access, Interpretation & Community Facilities Upgrade',
    description:
      'Improving physical/intellectual access, exhibitions, learning spaces, or community amenities within an open asset.',
    alpha: 0.3,
  },
  {
    id: 'routine-repair',
    label: 'Routine Fabric Repair / Maintenance',
    description:
      'Targeted conservation repairs (e.g. roof, masonry, drainage) maintaining existing condition and preventing decay.',
    alpha: 0.15,
  },
] as const;

export type AppraisalPeriodYears = 10 | 30;

export interface ScenarioParameters {
  key: 'conservative' | 'central' | 'optimistic';
  label: string;
  benefitMultiplier: number;
  capexOptimismBias: number;
}

export const SCENARIOS: Record<ScenarioParameters['key'], ScenarioParameters> = {
  conservative: {
    key: 'conservative',
    label: 'Conservative (Low)',
    benefitMultiplier: 0.65,
    capexOptimismBias: 0.2,
  },
  central: {
    key: 'central',
    label: 'Central (Base)',
    benefitMultiplier: 1.0,
    capexOptimismBias: 0.1,
  },
  optimistic: {
    key: 'optimistic',
    label: 'Optimistic (High)',
    benefitMultiplier: 1.25,
    capexOptimismBias: 0.0,
  },
};

export interface SpatialContext {
  adminDistrict?: string;
  adminDistrictCode?: string;
  lsoaName?: string;
  region?: string;
  ruralUrban?: string;
  /** English Index of Multiple Deprivation rank (1 = most deprived, 32,844 = least deprived) */
  imdRank?: number;
  /** IMD decile (1 = most deprived 10%, 10 = least deprived 10%) */
  imdDecile?: number;
  /** ONS Census 2021 Local Authority household count (Nomis TS044) */
  districtHouseholds?: number;
  /** Conservation Area name if inside one (Historic England ArcGIS) */
  conservationAreaName?: string;
  /** Count of nearby designated heritage assets within contextRadiusMeters */
  nearbyDesignatedCount?: number;
  /** Counts by Historic England layer category */
  nearbyBreakdown?: Record<string, number>;
  /** Context screening radius in metres */
  contextRadiusMeters?: number;
  /** True when a Heritage at Risk 2026 record was matched near the asset */
  heritageAtRiskDetected?: boolean;
}

export interface ScbaInput {
  // Step 1: Asset
  assetName: string;
  postcode: string;
  nhleNumber: string;
  nhleNgr?: string;
  /** WGS84 [longitude, latitude] resolved from NHLE GeoJSON */
  nhleCoordinates?: [number, number];
  /** Enriched spatial & ONS socioeconomic context */
  spatialContext?: SpatialContext;
  primaryArchetypeId: AssetArchetypeId | null;
  secondaryArchetypeId: AssetArchetypeId | null;
  /** Optional bespoke WTP & citation used when primaryArchetypeId === 'custom-other' */
  customArchetype?: CustomArchetypeConfig;
  listingStatus: ListingStatus;
  onHeritageAtRiskRegister: boolean;

  // Step 2: Intervention & Reach
  interventionTypeId: InterventionTypeId;
  /** Current annual visitors */
  currentAnnualVisits: number;
  /** Projected annual visitors after project completion */
  projectedAnnualVisits: number;
  /**
   * For urgent rescue preventing closure, current visits are retained rather than lost.
   * When true, net additional visits = projectedAnnualVisits (retained + new).
   * Otherwise, net additional visits = max(0, projectedAnnualVisits - currentAnnualVisits).
   */
  preventsClosure: boolean;
  /** Active regular community participants / volunteers benefiting from sustained engagement */
  activeRegularParticipants: number;
  /** Optional override for WELLBY uplift (defaults to 0.03) */
  wellbyUplift?: number;
  /** Optional explicit override for marginal factor alpha (in [0.15, 0.85]), e.g. accepted from CHC counterfactual drawer */
  customAlphaOverride?: number;
  catchmentPresetId: CatchmentPresetId;
  catchmentHouseholds: number;

  // Step 3: Costs & Timeframe
  /** Year 0 capital expenditure (GBP) */
  capexGbp: number;
  /** Ongoing net annual operating/maintenance cost change (GBP/year, years 1..T) */
  annualOpexGbp: number;
  /** In-kind volunteer hours during project delivery */
  volunteerHoursGeneral: number;
  volunteerHoursSkilled: number;
  volunteerHoursProfessional: number;
  appraisalPeriodYears: AppraisalPeriodYears;
}

export interface YearlyCashflow {
  year: number;
  discountFactor: number;
  undiscountedCost: number;
  discountedCost: number;
  undiscountedBenefit: number;
  discountedBenefit: number;
}

export interface ScenarioResult {
  key: ScenarioParameters['key'];
  label: string;
  benefitMultiplier: number;
  capexOptimismBias: number;
  /** Present Value of Costs (PV_C) */
  pvCosts: number;
  /** Present Value of CapEx (including optimism bias) */
  pvCapex: number;
  /** Present Value of OpEx (years 1..T) */
  pvOpex: number;
  /** Present Value of Total Benefits (PV_B) */
  pvBenefits: number;
  /** Present Value of Use Benefits */
  pvUseBenefits: number;
  /** Present Value of Non-Use Benefits */
  pvNonUseBenefits: number;
  /** Present Value of Wellbeing (WELLBY) Benefits */
  pvWellbeingBenefits: number;
  /** Net Present Social Value (NPSV = PV_B - PV_C) */
  npsv: number;
  /**
   * Benefit-Cost Ratio (BCR = PV_B / PV_C).
   * Returns `null` when PV_C <= 0 to avoid NaN/Infinity.
   */
  bcr: number | null;
  yearlyCashflows: YearlyCashflow[];
}

export interface ScbaAuditTrail {
  priceYear: number;
  discountRate: number;
  appraisalPeriodYears: AppraisalPeriodYears;
  primaryStudy: ProxyStudy;
  primaryDeflatorFactor: number;
  secondaryStudy: ProxyStudy | null;
  secondaryDeflatorFactor: number | null;
  secondaryCapApplied: boolean;
  adjustedUseWtpPerVisit: number;
  adjustedNonUseWtpPerHousehold: number;
  wellbyUnitValueCurrentPrices: number;
  wellbyDeflatorFactor: number;
  wellbyUplift: number;
  marginalAlpha: number;
  netAdditionalVisits: number;
}

export interface VolunteerInKindSummary {
  generalValueGbp: number;
  skilledValueGbp: number;
  professionalValueGbp: number;
  totalValueGbp: number;
  totalHours: number;
}

export interface ScbaOutput {
  conservative: ScenarioResult;
  central: ScenarioResult;
  optimistic: ScenarioResult;
  /** Annual undiscounted central flows (before sensitivity multiplier) */
  annualUseValue: number;
  annualNonUseValue: number;
  annualWellbeingValue: number;
  annualTotalBenefit: number;
  volunteerInKind: VolunteerInKindSummary;
  auditTrail: ScbaAuditTrail;
}

/**
 * Computes the HM Treasury Green Book discount factor for year `t`:
 *   DF_t = 1 / (1 + r)^t
 * where r = 3.5% (0.035) for years 0..30.
 */
export function getDiscountFactor(
  year: number,
  discountRate: number = GREEN_BOOK_CONSTANTS.SOCIAL_DISCOUNT_RATE,
): number {
  if (year < 0) {
    throw new Error(`Year must be >= 0, received ${year}`);
  }
  return 1 / Math.pow(1 + discountRate, year);
}

/**
 * Computes the annuity present value factor for a constant annual flow
 * occurring in years t = 1 .. T at discount rate r.
 */
export function getAnnuityFactor(
  years: number,
  discountRate: number = GREEN_BOOK_CONSTANTS.SOCIAL_DISCOUNT_RATE,
): number {
  let sum = 0;
  for (let t = 1; t <= years; t++) {
    sum += getDiscountFactor(t, discountRate);
  }
  return sum;
}

/**
 * Computes in-kind volunteer contribution value using standard NLHF daily rates.
 */
export function calculateVolunteerInKind(
  generalHours: number,
  skilledHours: number,
  professionalHours: number,
): VolunteerInKindSummary {
  const safeGeneral = Math.max(0, generalHours);
  const safeSkilled = Math.max(0, skilledHours);
  const safeProf = Math.max(0, professionalHours);

  const { NLHF_HOURS_PER_DAY, NLHF_DAILY_RATES } = GREEN_BOOK_CONSTANTS;
  const generalValueGbp = (safeGeneral / NLHF_HOURS_PER_DAY) * NLHF_DAILY_RATES.general;
  const skilledValueGbp = (safeSkilled / NLHF_HOURS_PER_DAY) * NLHF_DAILY_RATES.skilled;
  const professionalValueGbp = (safeProf / NLHF_HOURS_PER_DAY) * NLHF_DAILY_RATES.professional;

  return {
    generalValueGbp,
    skilledValueGbp,
    professionalValueGbp,
    totalValueGbp: generalValueGbp + skilledValueGbp + professionalValueGbp,
    totalHours: safeGeneral + safeSkilled + safeProf,
  };
}

/**
 * Runs the full HM Treasury Green Book-compliant Culture & Heritage Capital (CHC)
 * Social Cost-Benefit Analysis (SCBA) across Conservative, Central, and Optimistic scenarios.
 */
export function calculateScba(input: ScbaInput): ScbaOutput {
  const r = GREEN_BOOK_CONSTANTS.SOCIAL_DISCOUNT_RATE;
  const T = input.appraisalPeriodYears;

  const primaryStudy = resolveProxyStudy(input.primaryArchetypeId, input.customArchetype);
  const primaryDeflatorFactor = getDeflatorFactor(primaryStudy.baseYear, CURRENT_PRICE_YEAR);

  // Enforce double-counting prevention: secondary archetype cannot duplicate primary,
  // and is strictly capped at 0.25x weighting.
  const hasDistinctSecondary =
    input.secondaryArchetypeId !== null &&
    input.secondaryArchetypeId !== input.primaryArchetypeId;

  const secondaryStudy = hasDistinctSecondary
    ? getProxyStudyById(input.secondaryArchetypeId!)
    : null;
  const secondaryDeflatorFactor = secondaryStudy
    ? getDeflatorFactor(secondaryStudy.baseYear, CURRENT_PRICE_YEAR)
    : null;

  const primaryUseWtp = uprateToCurrentPrices(primaryStudy.useWtpPerVisit, primaryStudy.baseYear);
  const primaryNonUseWtp = uprateToCurrentPrices(
    primaryStudy.nonUseWtpPerHousehold,
    primaryStudy.baseYear,
  );

  const secondaryUseWtp = secondaryStudy
    ? uprateToCurrentPrices(secondaryStudy.useWtpPerVisit, secondaryStudy.baseYear) *
      GREEN_BOOK_CONSTANTS.SECONDARY_ARCHETYPE_CAP
    : 0;
  const secondaryNonUseWtp = secondaryStudy
    ? uprateToCurrentPrices(secondaryStudy.nonUseWtpPerHousehold, secondaryStudy.baseYear) *
      GREEN_BOOK_CONSTANTS.SECONDARY_ARCHETYPE_CAP
    : 0;

  const adjustedUseWtpPerVisit = primaryUseWtp + secondaryUseWtp;
  const adjustedNonUseWtpPerHousehold = primaryNonUseWtp + secondaryNonUseWtp;

  const intervention =
    INTERVENTION_OPTIONS.find((opt) => opt.id === input.interventionTypeId) ??
    INTERVENTION_OPTIONS[1];
  const marginalAlpha =
    typeof input.customAlphaOverride === 'number' && Number.isFinite(input.customAlphaOverride)
      ? Math.min(0.85, Math.max(0.15, input.customAlphaOverride))
      : intervention.alpha;

  // Additionality / deadweight guardrail:
  // Only count incremental visits, unless the intervention prevents permanent closure
  // (in which case retained visitors would otherwise be lost).
  const safeCurrentVisits = Math.max(0, input.currentAnnualVisits);
  const safeProjectedVisits = Math.max(0, input.projectedAnnualVisits);
  const netAdditionalVisits =
    input.preventsClosure || input.interventionTypeId === 'urgent-rescue'
      ? safeProjectedVisits
      : Math.max(0, safeProjectedVisits - safeCurrentVisits);

  const safeHouseholds = Math.max(0, input.catchmentHouseholds);
  const safeParticipants = Math.max(0, input.activeRegularParticipants);
  const wellbyUplift = input.wellbyUplift ?? GREEN_BOOK_CONSTANTS.DEFAULT_WELLBY_UPLIFT;
  const wellbyDeflatorFactor = getDeflatorFactor(2019, CURRENT_PRICE_YEAR);
  const wellbyUnitValueCurrentPrices = uprateToCurrentPrices(
    GREEN_BOOK_CONSTANTS.WELLBY_BASE_VALUE_2019,
    2019,
  );

  // Annual undiscounted central benefit flows (years 1..T)
  const annualUseValue = netAdditionalVisits * adjustedUseWtpPerVisit;
  const annualNonUseValue = safeHouseholds * adjustedNonUseWtpPerHousehold * marginalAlpha;
  const annualWellbeingValue = safeParticipants * wellbyUplift * wellbyUnitValueCurrentPrices;
  const annualTotalBenefit = annualUseValue + annualNonUseValue + annualWellbeingValue;

  const safeCapex = Math.max(0, input.capexGbp);
  const safeOpex = Math.max(0, input.annualOpexGbp);
  const annuityFactor = getAnnuityFactor(T, r);

  const buildScenario = (params: ScenarioParameters): ScenarioResult => {
    const pvCapex = safeCapex * (1 + params.capexOptimismBias);
    const pvOpex = safeOpex * annuityFactor;
    const pvCosts = pvCapex + pvOpex;

    const pvUseBenefits = annualUseValue * params.benefitMultiplier * annuityFactor;
    const pvNonUseBenefits = annualNonUseValue * params.benefitMultiplier * annuityFactor;
    const pvWellbeingBenefits = annualWellbeingValue * params.benefitMultiplier * annuityFactor;
    const pvBenefits = pvUseBenefits + pvNonUseBenefits + pvWellbeingBenefits;

    const npsv = pvBenefits - pvCosts;
    const bcr = pvCosts > 0 ? pvBenefits / pvCosts : null;

    const yearlyCashflows: YearlyCashflow[] = [];
    for (let t = 0; t <= T; t++) {
      const df = getDiscountFactor(t, r);
      const undiscountedCost = t === 0 ? pvCapex : safeOpex;
      const undiscountedBenefit = t === 0 ? 0 : annualTotalBenefit * params.benefitMultiplier;
      yearlyCashflows.push({
        year: t,
        discountFactor: df,
        undiscountedCost,
        discountedCost: undiscountedCost * df,
        undiscountedBenefit,
        discountedBenefit: undiscountedBenefit * df,
      });
    }

    return {
      key: params.key,
      label: params.label,
      benefitMultiplier: params.benefitMultiplier,
      capexOptimismBias: params.capexOptimismBias,
      pvCosts,
      pvCapex,
      pvOpex,
      pvBenefits,
      pvUseBenefits,
      pvNonUseBenefits,
      pvWellbeingBenefits,
      npsv,
      bcr,
      yearlyCashflows,
    };
  };

  const volunteerInKind = calculateVolunteerInKind(
    input.volunteerHoursGeneral,
    input.volunteerHoursSkilled,
    input.volunteerHoursProfessional,
  );

  return {
    conservative: buildScenario(SCENARIOS.conservative),
    central: buildScenario(SCENARIOS.central),
    optimistic: buildScenario(SCENARIOS.optimistic),
    annualUseValue,
    annualNonUseValue,
    annualWellbeingValue,
    annualTotalBenefit,
    volunteerInKind,
    auditTrail: {
      priceYear: CURRENT_PRICE_YEAR,
      discountRate: r,
      appraisalPeriodYears: T,
      primaryStudy,
      primaryDeflatorFactor,
      secondaryStudy,
      secondaryDeflatorFactor,
      secondaryCapApplied: hasDistinctSecondary,
      adjustedUseWtpPerVisit,
      adjustedNonUseWtpPerHousehold,
      wellbyUnitValueCurrentPrices,
      wellbyDeflatorFactor,
      wellbyUplift,
      marginalAlpha,
      netAdditionalVisits,
    },
  };
}

export function formatGbp(amount: number): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatBcr(bcr: number | null): string {
  if (bcr === null || !Number.isFinite(bcr)) {
    return 'N/A';
  }
  return `${bcr.toFixed(2)} : 1`;
}
