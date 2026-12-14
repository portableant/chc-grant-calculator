/**
 * Pure, DOM-free CHC heritage-science counterfactual math, Step 2 alpha bridge,
 * live Green Book guardrails, and `#seed=` serialization contract (v1.0.0).
 *
 * Policy framing:
 * - Standard SCBA mechanics follow HM Treasury *The Green Book* and DCMS's
 *   *Embedding a Culture and Heritage Capital Approach* (2024, updated 2026).
 * - Sagger & Bezzano's damage-function and irrecoverable-loss equations are
 *   explicitly tagged as emerging CHC methodology / sensitivity-tested evidence
 *   rather than settled Green Book canon.
 */

export const CHC_SEED_SCHEMA_VERSION = '1.0.0' as const;

export const ALPHA_MIN = 0.15;
export const ALPHA_MAX = 0.85;
export const HIGH_IMPUTED_ALPHA_THRESHOLD = 0.7;
export const BAU_NO_INTERVENTION_EPSILON = 0.0001;

// ---------------------------------------------------------------------------
// 1. Shared Data Contract (`ChcScbaSeedPayload` v1.0.0)
// ---------------------------------------------------------------------------

export interface DamageCurveSpec {
  baseUnfitPct: number;
  growthMultiplier: number;
  exponent: number; // 1.0 = linear; >1.0 = accelerating decay with delay
  horizonYears: number;
}

export type GuardrailCode =
  | 'INVERTED_OR_OUT_OF_BOUNDS_RATES'
  | 'BAU_EQUALS_NO_INTERVENTION'
  | 'ZERO_BAU_LOSS_ASSUMED'
  | 'EXPERIMENTAL_DAMAGE_FUNCTION'
  | 'UNSCOPED_BENEFIT_TRANSFER'
  | 'DOUBLE_COUNTING_RISK'
  | 'HIGH_IMPUTED_ALPHA';

export interface LiveGuardrailFlag {
  code: GuardrailCode;
  severity: 'info' | 'amber';
  field: string;
  tag: string; // e.g. '[Heritage Science Sensitivity]', '[Benefit Transfer]'
  message: string;
  reviewerGuidance: string;
}

export type SourceTool = 'ach-taxonomies-explorer' | 'chc-grant-calculator';

export type StockCategory =
  | 'historic_building'
  | 'museum_collection'
  | 'archive'
  | 'cultural_asset';

export type ValuationBasis =
  | 'benefit_transfer_scoped'
  | 'user_estimate'
  | 'unassigned';

export interface CounterfactualNarratives {
  unacceptableChangeDefinition: string;
  bauCounterfactualRationale: string;
  irreversibilityAndNonUseNote: string;
}

export interface HeritageScienceCounterfactual {
  enabled: boolean;
  annualWelfareValueN?: number;
  valuationBasis: ValuationBasis;
  rateWithoutInterventionRw: number; // r_w: no intervention (0..1)
  rateStatusQuoRi: number;           // r_i: status-quo / BAU care (0..1)
  rateImprovedRn: number;            // r_n: proposed intervention (0..1)
  derivedAlpha?: number;
  damageCurve?: DamageCurveSpec;
  narratives: CounterfactualNarratives;
}

export interface SeedAssetMetadata {
  name?: string;
  postcode?: string;
  nhleNumber?: string;
}

export interface ChcScbaSeedPayload {
  schemaVersion: '1.0.0';
  sourceTool: SourceTool;
  exportedAt: string;
  asset?: SeedAssetMetadata;
  taxonomy: {
    achDomain: string;
    stockCategory: StockCategory;
    suggestedChcArchetypeId?: string;
    pressures: string[];
    interventions: string[];
    serviceFlows: string[];
    benefitPathways: string[];
  };
  heritageScienceCounterfactual: HeritageScienceCounterfactual;
  activeGuardrails: LiveGuardrailFlag[];
}

// ---------------------------------------------------------------------------
// 2. Core Counterfactual Formulas & Damage Curve
// ---------------------------------------------------------------------------

export interface CounterfactualWelfareResult {
  annualWelfareValueN: number;
  /** W_rescue = N * (r_w - r_i): avoided loss (Status-Quo vs. No Intervention). */
  avoidedLossRescue: number;
  /** W_uplift = N * (r_i - r_n): marginal welfare gain (Improved Maintenance vs. BAU). */
  marginalUplift: number;
  /** W_total = N * (r_w - r_n): total welfare gain vs. No Intervention. */
  totalWelfareGain: number;
}

export interface DamageCurvePoint {
  delayYears: number;
  unfitPct: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOrZero(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * Avoided loss (Status-Quo / Intervention vs. No Intervention):
 * W_rescue = N * (r_w - r_i)
 */
export function computeAvoidedLossRescue(
  annualWelfareValueN: number,
  rateWithoutInterventionRw: number,
  rateStatusQuoRi: number,
): number {
  return annualWelfareValueN * (rateWithoutInterventionRw - rateStatusQuoRi);
}

/**
 * Marginal welfare gain (Improved Maintenance vs. Status-Quo BAU):
 * W_uplift = N * (r_i - r_n)
 */
export function computeMarginalUplift(
  annualWelfareValueN: number,
  rateStatusQuoRi: number,
  rateImprovedRn: number,
): number {
  return annualWelfareValueN * (rateStatusQuoRi - rateImprovedRn);
}

/**
 * Total welfare gain vs. No Intervention:
 * W_total = N * (r_w - r_n)
 */
export function computeTotalWelfareGain(
  annualWelfareValueN: number,
  rateWithoutInterventionRw: number,
  rateImprovedRn: number,
): number {
  return annualWelfareValueN * (rateWithoutInterventionRw - rateImprovedRn);
}

/**
 * Computes W_rescue, W_uplift, and W_total in one pass.
 */
export function computeCounterfactualWelfare(input: {
  annualWelfareValueN?: number;
  rateWithoutInterventionRw: number;
  rateStatusQuoRi: number;
  rateImprovedRn: number;
}): CounterfactualWelfareResult {
  const n = finiteOrZero(input.annualWelfareValueN);
  const rw = finiteOrZero(input.rateWithoutInterventionRw);
  const ri = finiteOrZero(input.rateStatusQuoRi);
  const rn = finiteOrZero(input.rateImprovedRn);

  return {
    annualWelfareValueN: n,
    avoidedLossRescue: computeAvoidedLossRescue(n, rw, ri),
    marginalUplift: computeMarginalUplift(n, ri, rn),
    totalWelfareGain: computeTotalWelfareGain(n, rw, rn),
  };
}

/**
 * Non-linear damage curve over delay `t` and horizon `T`:
 * D(t) = min(100, D_0 + M * (t / T)^k)
 */
export function computeDamageCurvePoint(
  delayYears: number,
  spec: DamageCurveSpec,
): number {
  const t = Math.max(0, finiteOrZero(delayYears));
  const d0 = finiteOrZero(spec.baseUnfitPct);
  const m = finiteOrZero(spec.growthMultiplier);
  const k = finiteOrZero(spec.exponent);
  const horizon = finiteOrZero(spec.horizonYears);

  if (horizon <= 0) {
    return clamp(t === 0 ? d0 : d0 + m, 0, 100);
  }

  const ratio = t / horizon;
  const raw = d0 + m * Math.pow(ratio, k);
  return clamp(Number.isFinite(raw) ? raw : 100, 0, 100);
}

/**
 * Generates discrete points along D(t) from t = 0 through spec.horizonYears.
 */
export function generateDamageCurveSeries(
  spec: DamageCurveSpec,
  stepYears = 1,
): DamageCurvePoint[] {
  const horizon = Math.max(0, finiteOrZero(spec.horizonYears));
  const step = stepYears > 0 && Number.isFinite(stepYears) ? stepYears : 1;
  const points: DamageCurvePoint[] = [];

  for (let t = 0; t < horizon; t += step) {
    points.push({
      delayYears: t,
      unfitPct: computeDamageCurvePoint(t, spec),
    });
  }

  points.push({
    delayYears: horizon,
    unfitPct: computeDamageCurvePoint(horizon, spec),
  });

  return points;
}

// ---------------------------------------------------------------------------
// 3. Step 2 Alpha Bridge (Explicit User Acceptance Required)
// ---------------------------------------------------------------------------

export interface AlphaBridgeProposal {
  derivedAlpha: number;
  rawPreventedDeterioration: number;
  wasClamped: boolean;
  requiresExplicitAcceptance: true;
  currentManualAlpha?: number;
  wouldOverwriteManualEdit: boolean;
}

/**
 * Maps prevented deterioration (r_w - r_n) into the bounded Step 2 alpha
 * interval [0.15, 0.85].
 */
export function deriveStep2Alpha(
  rateWithoutInterventionRw: number,
  rateImprovedRn: number,
): number {
  const prevented =
    finiteOrZero(rateWithoutInterventionRw) - finiteOrZero(rateImprovedRn);
  return clamp(prevented, ALPHA_MIN, ALPHA_MAX);
}

/**
 * Builds a non-destructive Step 2 alpha proposal so UIs can prompt for explicit
 * user acceptance instead of silently overwriting manual alpha edits.
 */
export function buildStep2AlphaProposal(
  rateWithoutInterventionRw: number,
  rateImprovedRn: number,
  currentManualAlpha?: number,
): AlphaBridgeProposal {
  const rawPreventedDeterioration =
    finiteOrZero(rateWithoutInterventionRw) - finiteOrZero(rateImprovedRn);
  const derivedAlpha = clamp(rawPreventedDeterioration, ALPHA_MIN, ALPHA_MAX);
  const wasClamped = derivedAlpha !== rawPreventedDeterioration;
  const hasManual =
    typeof currentManualAlpha === 'number' &&
    Number.isFinite(currentManualAlpha);
  const wouldOverwriteManualEdit =
    hasManual && Math.abs(currentManualAlpha - derivedAlpha) >= 0.0001;

  return {
    derivedAlpha,
    rawPreventedDeterioration,
    wasClamped,
    requiresExplicitAcceptance: true,
    ...(hasManual ? { currentManualAlpha } : {}),
    wouldOverwriteManualEdit,
  };
}

/**
 * Resolves the active Step 2 alpha value. Only adopts `proposal.derivedAlpha`
 * when the user explicitly accepts the proposal; otherwise preserves
 * `manualAlpha` untouched.
 */
export function resolveStep2Alpha(
  proposal: AlphaBridgeProposal,
  options: { accepted: boolean; manualAlpha: number },
): number {
  return options.accepted ? proposal.derivedAlpha : options.manualAlpha;
}

// ---------------------------------------------------------------------------
// 4. Live-Input Guardrails (Synchronous, Non-Blocking)
// ---------------------------------------------------------------------------

export interface GuardrailEvaluationContext {
  /** True when wellbeing, WELLBY, GVA, or secondary-function streams are also counted. */
  hasOverlappingBenefitStreams?: boolean;
  /** Optional taxonomy benefit pathways inspected for overlapping stream terms. */
  benefitPathways?: readonly string[];
  /** True when the asset holds Heritage at Risk 2026 status. */
  isHeritageAtRisk2026?: boolean;
}

const OVERLAPPING_STREAM_PATTERN =
  /\b(wellbeing|well-being|wellby|wellbys|gva|secondary[- ]?function|pride|identity)\b/i;

function isRateInBounds(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0 && rate <= 1;
}

/**
 * Evaluates all 7 non-blocking live-input Green Book & CHC guardrails
 * synchronously on input change.
 */
export function evaluateCounterfactualGuardrails(
  counterfactual: HeritageScienceCounterfactual,
  context: GuardrailEvaluationContext = {},
): LiveGuardrailFlag[] {
  const flags: LiveGuardrailFlag[] = [];
  const {
    enabled,
    annualWelfareValueN,
    valuationBasis,
    rateWithoutInterventionRw: rw,
    rateStatusQuoRi: ri,
    rateImprovedRn: rn,
    derivedAlpha,
  } = counterfactual;

  const ratesInBounds =
    isRateInBounds(rw) && isRateInBounds(ri) && isRateInBounds(rn);
  const ratesMonotonic = rw >= ri && ri >= rn;

  // 1. INVERTED_OR_OUT_OF_BOUNDS_RATES (amber)
  if (!ratesInBounds || !ratesMonotonic) {
    flags.push({
      code: 'INVERTED_OR_OUT_OF_BOUNDS_RATES',
      severity: 'amber',
      field: 'heritageScienceCounterfactual.rates',
      tag: '[Counterfactual Rates]',
      message:
        'Irrecoverable loss rates are out of bounds or inverted relative to expected decay ordering (1 >= r_w >= r_i >= r_n >= 0).',
      reviewerGuidance:
        'Verify that all rates lie within [0, 1] and satisfy r_w >= r_i >= r_n unless the proposed intervention genuinely worsens asset condition.',
    });
  }

  // 2. BAU_EQUALS_NO_INTERVENTION (amber)
  if (
    Number.isFinite(rw) &&
    Number.isFinite(ri) &&
    Math.abs(rw - ri) < BAU_NO_INTERVENTION_EPSILON
  ) {
    flags.push({
      code: 'BAU_EQUALS_NO_INTERVENTION',
      severity: 'amber',
      field: 'heritageScienceCounterfactual.rateStatusQuoRi',
      tag: '[BAU Counterfactual]',
      message:
        'Status-quo / BAU loss rate (r_i) is virtually identical to the no-intervention baseline (r_w).',
      reviewerGuidance:
        'Confirm whether BAU genuinely equates to total abandonment / zero-care, or whether realistic ongoing maintenance keeps r_i below r_w.',
    });
  }

  // 3. ZERO_BAU_LOSS_ASSUMED (info)
  if (ri === 0 && rn === 0) {
    flags.push({
      code: 'ZERO_BAU_LOSS_ASSUMED',
      severity: 'info',
      field: 'heritageScienceCounterfactual.rateStatusQuoRi',
      tag: '[Zero Decay Baseline]',
      message:
        'Both BAU (r_i) and proposed intervention (r_n) assume zero ongoing irrecoverable loss (zero avoided-loss uplift).',
      reviewerGuidance:
        'Document why no further decay occurs under BAU and note that marginal welfare uplift (W_uplift) is zero.',
    });
  }

  // 4. EXPERIMENTAL_DAMAGE_FUNCTION (info)
  if (enabled === true) {
    flags.push({
      code: 'EXPERIMENTAL_DAMAGE_FUNCTION',
      severity: 'info',
      field: 'heritageScienceCounterfactual.enabled',
      tag: '[Heritage Science Sensitivity]',
      message:
        'Heritage-science damage-function and irrecoverable-loss equations are active as emerging CHC methodology.',
      reviewerGuidance:
        'Present these Sagger & Bezzano counterfactual outputs alongside sensitivity bounds rather than as settled HM Treasury Green Book canon.',
    });
  }

  const hasPositiveWelfareValue =
    typeof annualWelfareValueN === 'number' &&
    Number.isFinite(annualWelfareValueN) &&
    annualWelfareValueN > 0;

  // 5. UNSCOPED_BENEFIT_TRANSFER (amber)
  if (hasPositiveWelfareValue && valuationBasis !== 'benefit_transfer_scoped') {
    flags.push({
      code: 'UNSCOPED_BENEFIT_TRANSFER',
      severity: 'amber',
      field: 'heritageScienceCounterfactual.valuationBasis',
      tag: '[Benefit Transfer]',
      message:
        'Annual welfare value (N) is entered without a scoped benefit-transfer basis.',
      reviewerGuidance:
        'Verify institution type, asset archetype, and catchment/population match before relying on transferred welfare values in a grant bid.',
    });
  }

  // 6. DOUBLE_COUNTING_RISK (amber)
  const hasPathwayOverlap =
    context.benefitPathways?.some((pathway) =>
      OVERLAPPING_STREAM_PATTERN.test(pathway),
    ) ?? false;

  if (
    hasPositiveWelfareValue &&
    (context.hasOverlappingBenefitStreams === true || hasPathwayOverlap)
  ) {
    flags.push({
      code: 'DOUBLE_COUNTING_RISK',
      severity: 'amber',
      field: 'heritageScienceCounterfactual.annualWelfareValueN',
      tag: '[Double-Counting Check]',
      message:
        'Annual welfare value (N) is combined with potentially overlapping wellbeing, WELLBY, GVA, or secondary-function benefit streams.',
      reviewerGuidance:
        'Check for bundled pride, identity, and wellbeing overlap across streams and deduplicate or report separately in sensitivity analysis.',
    });
  }

  // 7. HIGH_IMPUTED_ALPHA (amber)
  if (
    typeof derivedAlpha === 'number' &&
    Number.isFinite(derivedAlpha) &&
    derivedAlpha >= HIGH_IMPUTED_ALPHA_THRESHOLD &&
    context.isHeritageAtRisk2026 !== true
  ) {
    flags.push({
      code: 'HIGH_IMPUTED_ALPHA',
      severity: 'amber',
      field: 'heritageScienceCounterfactual.derivedAlpha',
      tag: '[High Rescue Alpha]',
      message:
        'Imputed counterfactual alpha is >= 0.70 without Heritage at Risk 2026 status.',
      reviewerGuidance:
        'Provide strong independent rescue/risk justification (e.g. structural condition survey or urgent conservation evidence) to support a high loss factor.',
    });
  }

  return flags;
}

// ---------------------------------------------------------------------------
// 5. URL `#seed=` Compact UTF-8 URL-Safe Base64 Encoding / Decoding
// ---------------------------------------------------------------------------

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const BASE64URL_LOOKUP: ReadonlyMap<string, number> = new Map(
  Array.from(BASE64URL_ALPHABET, (char, index) => [char, index]),
);

function utf8ToBytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  // Pure fallback for minimal JS runtimes without TextEncoder
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let codePoint = input.charCodeAt(i);
    if (
      codePoint >= 0xd800 &&
      codePoint <= 0xdbff &&
      i + 1 < input.length
    ) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = ((codePoint - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (codePoint < 0x80) {
      bytes.push(codePoint);
    } else if (codePoint < 0x800) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  // Pure fallback for minimal JS runtimes without TextDecoder
  let result = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++]!;
    if (b0 < 0x80) {
      result += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i++]!;
      result += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      result += String.fromCharCode(
        ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f),
      );
    } else {
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      const b3 = bytes[i++]!;
      const codePoint =
        (((b0 & 0x07) << 18) |
          ((b1 & 0x3f) << 12) |
          ((b2 & 0x3f) << 6) |
          (b3 & 0x3f)) -
        0x10000;
      result += String.fromCharCode(
        0xd800 | (codePoint >> 10),
        0xdc00 | (codePoint & 0x3ff),
      );
    }
  }
  return result;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1]! : 0;
    const b2 = hasB2 ? bytes[i + 2]! : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64URL_ALPHABET[(triple >> 18) & 0x3f];
    out += BASE64URL_ALPHABET[(triple >> 12) & 0x3f];
    if (hasB1) {
      out += BASE64URL_ALPHABET[(triple >> 6) & 0x3f];
    }
    if (hasB2) {
      out += BASE64URL_ALPHABET[triple & 0x3f];
    }
  }
  return out;
}

function decodeBase64Url(encoded: string): Uint8Array | null {
  const cleaned = encoded.replace(/=+$/, '');
  if (cleaned.length % 4 === 1) {
    return null;
  }

  const byteLength = Math.floor((cleaned.length * 3) / 4);
  const bytes = new Uint8Array(byteLength);
  let byteIndex = 0;

  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = BASE64URL_LOOKUP.get(cleaned[i]!);
    const c1 = BASE64URL_LOOKUP.get(cleaned[i + 1]!);
    if (c0 === undefined || c1 === undefined) {
      return null;
    }

    const hasC2 = i + 2 < cleaned.length;
    const hasC3 = i + 3 < cleaned.length;
    const c2 = hasC2 ? BASE64URL_LOOKUP.get(cleaned[i + 2]!) : 0;
    const c3 = hasC3 ? BASE64URL_LOOKUP.get(cleaned[i + 3]!) : 0;
    if (c2 === undefined || c3 === undefined) {
      return null;
    }

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes[byteIndex++] = (triple >> 16) & 0xff;
    if (hasC2) {
      bytes[byteIndex++] = (triple >> 8) & 0xff;
    }
    if (hasC3) {
      bytes[byteIndex++] = triple & 0xff;
    }
  }

  return bytes;
}

function stripEmptyNarratives(
  narratives: CounterfactualNarratives,
): Partial<CounterfactualNarratives> | undefined {
  const compact: Partial<CounterfactualNarratives> = {};
  const u = narratives.unacceptableChangeDefinition.trim();
  const b = narratives.bauCounterfactualRationale.trim();
  const n = narratives.irreversibilityAndNonUseNote.trim();

  if (u.length > 0) {
    compact.unacceptableChangeDefinition = u;
  }
  if (b.length > 0) {
    compact.bauCounterfactualRationale = b;
  }
  if (n.length > 0) {
    compact.irreversibilityAndNonUseNote = n;
  }

  return Object.keys(compact).length > 0 ? compact : undefined;
}

function normalizeNarratives(
  raw: unknown,
): CounterfactualNarratives {
  const record =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    unacceptableChangeDefinition:
      typeof record.unacceptableChangeDefinition === 'string'
        ? record.unacceptableChangeDefinition
        : '',
    bauCounterfactualRationale:
      typeof record.bauCounterfactualRationale === 'string'
        ? record.bauCounterfactualRationale
        : '',
    irreversibilityAndNonUseNote:
      typeof record.irreversibilityAndNonUseNote === 'string'
        ? record.irreversibilityAndNonUseNote
        : '',
  };
}

/**
 * Serializes a `ChcScbaSeedPayload` into a compact UTF-8 URL-safe Base64 string,
 * stripping empty optional narrative strings before encoding.
 */
export function encodeChcSeedPayload(payload: ChcScbaSeedPayload): string {
  const compactNarratives = stripEmptyNarratives(
    payload.heritageScienceCounterfactual.narratives,
  );

  const compactCounterfactual: Record<string, unknown> = {
    ...payload.heritageScienceCounterfactual,
  };
  if (compactNarratives) {
    compactCounterfactual.narratives = compactNarratives;
  } else {
    delete compactCounterfactual.narratives;
  }

  const compactAsset: SeedAssetMetadata = {};
  if (payload.asset?.name?.trim()) compactAsset.name = payload.asset.name.trim();
  if (payload.asset?.postcode?.trim()) compactAsset.postcode = payload.asset.postcode.trim();
  if (payload.asset?.nhleNumber?.trim()) compactAsset.nhleNumber = payload.asset.nhleNumber.trim();

  const compactPayload: Record<string, unknown> = {
    ...payload,
    heritageScienceCounterfactual: compactCounterfactual,
  };
  if (Object.keys(compactAsset).length > 0) {
    compactPayload.asset = compactAsset;
  } else {
    delete compactPayload.asset;
  }

  const json = JSON.stringify(compactPayload);
  return encodeBase64Url(utf8ToBytes(json));
}

/**
 * Builds the `#seed=<base64url>` hash fragment for cross-tool deep links.
 */
export function buildChcSeedHash(payload: ChcScbaSeedPayload): string {
  return `#seed=${encodeChcSeedPayload(payload)}`;
}

/**
 * Extracts and decodes a `ChcScbaSeedPayload` from a raw Base64URL token,
 * `#seed=...` fragment, or full URL containing `#seed=...`.
 * Returns `null` if malformed or incompatible with schemaVersion `1.0.0`.
 */
export function decodeChcSeedPayload(
  encodedOrHash: string,
): ChcScbaSeedPayload | null {
  if (typeof encodedOrHash !== 'string' || encodedOrHash.trim().length === 0) {
    return null;
  }

  let token = encodedOrHash.trim();
  const hashIndex = token.indexOf('#');
  if (hashIndex !== -1) {
    token = token.slice(hashIndex + 1);
  }
  if (token.startsWith('seed=')) {
    token = token.slice('seed='.length);
  } else {
    const seedMatch = /(?:^|&)seed=([^&]+)/.exec(token);
    if (seedMatch?.[1]) {
      token = seedMatch[1];
    }
  }

  const bytes = decodeBase64Url(token);
  if (!bytes) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(bytesToUtf8(bytes));
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    if (record.schemaVersion !== CHC_SEED_SCHEMA_VERSION) {
      return null;
    }

    const taxonomy = record.taxonomy as Record<string, unknown> | undefined;
    const counterfactual = record.heritageScienceCounterfactual as
      | Record<string, unknown>
      | undefined;
    if (
      !taxonomy ||
      typeof taxonomy !== 'object' ||
      !counterfactual ||
      typeof counterfactual !== 'object'
    ) {
      return null;
    }

    return {
      ...(record as unknown as ChcScbaSeedPayload),
      heritageScienceCounterfactual: {
        ...(counterfactual as unknown as HeritageScienceCounterfactual),
        narratives: normalizeNarratives(counterfactual.narratives),
      },
      activeGuardrails: Array.isArray(record.activeGuardrails)
        ? (record.activeGuardrails as LiveGuardrailFlag[])
        : [],
    };
  } catch {
    return null;
  }
}
