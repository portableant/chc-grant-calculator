/**
 * HM Treasury GDP Deflator Indices (2018–2026), rebased to 2026 = 100.
 *
 * Used to uprate historical Willingness-to-Pay (WTP) proxy studies and the
 * HM Treasury Green Book WELLBY valuation (£13,000 in 2019 prices) into
 * current-year (2026) GBP prices.
 */

export const CURRENT_PRICE_YEAR = 2026 as const;

export type DeflatorYear = 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026;

export interface GdpDeflatorEntry {
  year: DeflatorYear;
  /** Index value rebased so 2026 = 100.0 */
  index: number;
  sourceNote: string;
}

export const GDP_DEFLATORS: Record<DeflatorYear, GdpDeflatorEntry> = {
  2018: { year: 2018, index: 79.4, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2019: { year: 2019, index: 81.1, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2020: { year: 2020, index: 85.4, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2021: { year: 2021, index: 85.8, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2022: { year: 2022, index: 90.2, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2023: { year: 2023, index: 95.3, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2024: { year: 2024, index: 97.4, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2025: { year: 2025, index: 98.8, sourceNote: 'HM Treasury GDP Deflators (rebased 2026 = 100)' },
  2026: { year: 2026, index: 100.0, sourceNote: 'HM Treasury GDP Deflators (base year 2026 = 100)' },
};

/**
 * Returns the multiplicative uprating factor to convert a GBP figure from
 * `baseYear` prices to `targetYear` (default 2026) prices.
 */
export function getDeflatorFactor(
  baseYear: DeflatorYear,
  targetYear: DeflatorYear = CURRENT_PRICE_YEAR,
): number {
  const baseIdx = GDP_DEFLATORS[baseYear].index;
  const targetIdx = GDP_DEFLATORS[targetYear].index;
  return targetIdx / baseIdx;
}

/**
 * Uprates a GBP value from `baseYear` prices to `targetYear` (default 2026) prices.
 */
export function uprateToCurrentPrices(
  amountGbp: number,
  baseYear: DeflatorYear,
  targetYear: DeflatorYear = CURRENT_PRICE_YEAR,
): number {
  return amountGbp * getDeflatorFactor(baseYear, targetYear);
}
