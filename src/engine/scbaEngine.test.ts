import { describe, expect, it } from 'vitest';
import {
  GREEN_BOOK_CONSTANTS,
  type ScbaInput,
  calculateScba,
  calculateVolunteerInKind,
  formatBcr,
  getAnnuityFactor,
  getDiscountFactor,
} from './scbaEngine';
import { uprateToCurrentPrices } from '../data/gdpDeflators';
import { getProxyStudyById } from '../data/proxyStudies';

function createBaseInput(overrides: Partial<ScbaInput> = {}): ScbaInput {
  return {
    assetName: 'St Mary Parish Church',
    postcode: 'YO1 7EP',
    nhleNumber: '1257242',
    primaryArchetypeId: 'place-of-worship',
    secondaryArchetypeId: null,
    listingStatus: 'Grade I',
    onHeritageAtRiskRegister: true,
    interventionTypeId: 'major-restoration',
    currentAnnualVisits: 10_000,
    projectedAnnualVisits: 18_000,
    preventsClosure: false,
    activeRegularParticipants: 40,
    catchmentPresetId: 'town-district',
    catchmentHouseholds: 28_000,
    capexGbp: 500_000,
    annualOpexGbp: 5_000,
    volunteerHoursGeneral: 150,
    volunteerHoursSkilled: 75,
    volunteerHoursProfessional: 15,
    appraisalPeriodYears: 30,
    ...overrides,
  };
}

describe('HM Treasury Green Book discounting', () => {
  it('computes exact discount factors at t=0, t=1, t=10, and t=30 with r=3.5%', () => {
    expect(getDiscountFactor(0)).toBe(1);
    expect(getDiscountFactor(1)).toBeCloseTo(1 / 1.035, 10);
    expect(getDiscountFactor(10)).toBeCloseTo(1 / Math.pow(1.035, 10), 10);
    expect(getDiscountFactor(30)).toBeCloseTo(1 / Math.pow(1.035, 30), 10);
  });

  it('computes accurate 10-year and 30-year annuity factors at r=3.5%', () => {
    // Closed-form annuity formula: (1 - (1 + r)^-T) / r
    const expected10 = (1 - Math.pow(1.035, -10)) / 0.035;
    const expected30 = (1 - Math.pow(1.035, -30)) / 0.035;

    expect(getAnnuityFactor(10)).toBeCloseTo(expected10, 8);
    expect(getAnnuityFactor(30)).toBeCloseTo(expected30, 8);
  });

  it('produces yearly cashflows summing exactly to PV_B and PV_C', () => {
    const result = calculateScba(createBaseInput({ appraisalPeriodYears: 30 }));
    const { central } = result;

    expect(central.yearlyCashflows).toHaveLength(31); // years 0..30
    expect(central.yearlyCashflows[0].year).toBe(0);
    expect(central.yearlyCashflows[0].discountedBenefit).toBe(0);
    expect(central.yearlyCashflows[30].year).toBe(30);

    const sumDiscountedCosts = central.yearlyCashflows.reduce(
      (acc, row) => acc + row.discountedCost,
      0,
    );
    const sumDiscountedBenefits = central.yearlyCashflows.reduce(
      (acc, row) => acc + row.discountedBenefit,
      0,
    );

    expect(sumDiscountedCosts).toBeCloseTo(central.pvCosts, 6);
    expect(sumDiscountedBenefits).toBeCloseTo(central.pvBenefits, 6);
  });
});

describe('Double-counting prevention rule', () => {
  it('caps secondary archetype weighting at strictly 0.25x', () => {
    const primaryOnly = calculateScba(
      createBaseInput({
        primaryArchetypeId: 'place-of-worship',
        secondaryArchetypeId: null,
      }),
    );

    const withSecondary = calculateScba(
      createBaseInput({
        primaryArchetypeId: 'place-of-worship',
        secondaryArchetypeId: 'museum-gallery',
      }),
    );

    const museum = getProxyStudyById('museum-gallery');
    const expectedAddedUseWtp =
      uprateToCurrentPrices(museum.useWtpPerVisit, museum.baseYear) *
      GREEN_BOOK_CONSTANTS.SECONDARY_ARCHETYPE_CAP;
    const expectedAddedNonUseWtp =
      uprateToCurrentPrices(museum.nonUseWtpPerHousehold, museum.baseYear) *
      GREEN_BOOK_CONSTANTS.SECONDARY_ARCHETYPE_CAP;

    expect(withSecondary.auditTrail.secondaryCapApplied).toBe(true);
    expect(
      withSecondary.auditTrail.adjustedUseWtpPerVisit -
        primaryOnly.auditTrail.adjustedUseWtpPerVisit,
    ).toBeCloseTo(expectedAddedUseWtp, 8);
    expect(
      withSecondary.auditTrail.adjustedNonUseWtpPerHousehold -
        primaryOnly.auditTrail.adjustedNonUseWtpPerHousehold,
    ).toBeCloseTo(expectedAddedNonUseWtp, 8);
  });

  it('ignores secondary archetype when it duplicates the primary archetype', () => {
    const single = calculateScba(
      createBaseInput({
        primaryArchetypeId: 'place-of-worship',
        secondaryArchetypeId: null,
      }),
    );
    const duplicate = calculateScba(
      createBaseInput({
        primaryArchetypeId: 'place-of-worship',
        secondaryArchetypeId: 'place-of-worship',
      }),
    );

    expect(duplicate.auditTrail.secondaryCapApplied).toBe(false);
    expect(duplicate.central.pvBenefits).toBeCloseTo(single.central.pvBenefits, 8);
  });
});

describe('Sensitivity monotonicity (Conservative < Central < Optimistic)', () => {
  it('maintains strict ordering for PV Benefits, NPSV, and BCR', () => {
    const result = calculateScba(createBaseInput());

    expect(result.conservative.pvBenefits).toBeLessThan(result.central.pvBenefits);
    expect(result.central.pvBenefits).toBeLessThan(result.optimistic.pvBenefits);

    expect(result.conservative.pvCosts).toBeGreaterThan(result.central.pvCosts);
    expect(result.central.pvCosts).toBeGreaterThan(result.optimistic.pvCosts);

    expect(result.conservative.npsv).toBeLessThan(result.central.npsv);
    expect(result.central.npsv).toBeLessThan(result.optimistic.npsv);

    expect(result.conservative.bcr).not.toBeNull();
    expect(result.central.bcr).not.toBeNull();
    expect(result.optimistic.bcr).not.toBeNull();
    expect(result.conservative.bcr!).toBeLessThan(result.central.bcr!);
    expect(result.central.bcr!).toBeLessThan(result.optimistic.bcr!);
  });
});

describe('Edge cases and guardrails', () => {
  it('handles zero-cost projects without returning NaN or Infinity BCR', () => {
    const result = calculateScba(
      createBaseInput({
        capexGbp: 0,
        annualOpexGbp: 0,
      }),
    );

    expect(result.central.pvCosts).toBe(0);
    expect(result.central.bcr).toBeNull();
    expect(Number.isNaN(result.central.npsv)).toBe(false);
    expect(Number.isFinite(result.central.npsv)).toBe(true);
    expect(formatBcr(result.central.bcr)).toBe('N/A');
  });

  it('enforces additionality for non-closure interventions and retains visits for urgent rescue', () => {
    const upgrade = calculateScba(
      createBaseInput({
        interventionTypeId: 'access-interpretation',
        currentAnnualVisits: 10_000,
        projectedAnnualVisits: 14_000,
        preventsClosure: false,
      }),
    );
    expect(upgrade.auditTrail.netAdditionalVisits).toBe(4_000);

    const rescue = calculateScba(
      createBaseInput({
        interventionTypeId: 'urgent-rescue',
        currentAnnualVisits: 10_000,
        projectedAnnualVisits: 14_000,
        preventsClosure: true,
      }),
    );
    expect(rescue.auditTrail.netAdditionalVisits).toBe(14_000);
  });

  it('values in-kind volunteer hours accurately at NLHF daily rates', () => {
    // 7.5 hrs general = £150, 7.5 hrs skilled = £350, 7.5 hrs professional = £500
    const summary = calculateVolunteerInKind(7.5, 7.5, 7.5);
    expect(summary.generalValueGbp).toBeCloseTo(150, 6);
    expect(summary.skilledValueGbp).toBeCloseTo(350, 6);
    expect(summary.professionalValueGbp).toBeCloseTo(500, 6);
    expect(summary.totalValueGbp).toBeCloseTo(1_000, 6);
    expect(summary.totalHours).toBe(22.5);
  });

  it('supports custom-other uncategorised archetype with conservative floor, bespoke WTP, and £0 qualitative mode', () => {
    const defaultCustom = calculateScba(
      createBaseInput({
        primaryArchetypeId: 'custom-other',
        secondaryArchetypeId: null,
      }),
    );
    expect(defaultCustom.auditTrail.primaryStudy.id).toBe('custom-other');
    expect(defaultCustom.auditTrail.primaryStudy.confidenceTier).toBe('Bespoke (Verify)');
    expect(defaultCustom.auditTrail.primaryStudy.useWtpPerVisit).toBeCloseTo(4.9, 2);
    expect(defaultCustom.auditTrail.primaryStudy.nonUseWtpPerHousehold).toBeCloseTo(7.6, 2);

    const bespoke = calculateScba(
      createBaseInput({
        primaryArchetypeId: 'custom-other',
        customArchetype: {
          label: 'Grade II Listed Farmhouse',
          useWtpPerVisit: 5.5,
          nonUseWtpPerHousehold: 6.0,
          baseYear: 2026,
          sourceCitation: 'Local contingent valuation study (2026)',
        },
      }),
    );
    expect(bespoke.auditTrail.primaryStudy.name).toBe('Other / Custom: Grade II Listed Farmhouse');
    expect(bespoke.auditTrail.primaryStudy.sourceCitation).toBe(
      'Local contingent valuation study (2026)',
    );
    expect(bespoke.auditTrail.adjustedUseWtpPerVisit).toBeCloseTo(5.5, 4);
    expect(bespoke.auditTrail.adjustedNonUseWtpPerHousehold).toBeCloseTo(6.0, 4);

    const nonMonetised = calculateScba(
      createBaseInput({
        primaryArchetypeId: 'custom-other',
        activeRegularParticipants: 0,
        customArchetype: {
          useWtpPerVisit: 0,
          nonUseWtpPerHousehold: 0,
          baseYear: 2026,
          sourceCitation: 'Non-monetised qualitative appraisal',
        },
      }),
    );
    expect(nonMonetised.central.pvBenefits).toBe(0);
    expect(nonMonetised.central.bcr).toBe(0);
  });
});
