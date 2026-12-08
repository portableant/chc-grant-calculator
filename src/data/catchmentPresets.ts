export type CatchmentPresetId =
  | 'neighbourhood'
  | 'town-district'
  | 'city-county'
  | 'regional'
  | 'national';

export interface CatchmentPreset {
  id: CatchmentPresetId;
  label: string;
  radiusDescription: string;
  defaultHouseholds: number;
  requiresConfirmation: boolean;
  guidanceNote: string;
}

export const CATCHMENT_PRESETS: readonly CatchmentPreset[] = [
  {
    id: 'neighbourhood',
    label: 'Neighbourhood / Parish',
    radiusDescription: '1–3 km radius',
    defaultHouseholds: 2_500,
    requiresConfirmation: false,
    guidanceNote:
      'Appropriate for local parish churches, neighbourhood parks, or small community buildings. Caps non-use valuation strictly to the local parish.',
  },
  {
    id: 'town-district',
    label: 'Town / District',
    radiusDescription: '5–10 km radius',
    defaultHouseholds: 28_000,
    requiresConfirmation: false,
    guidanceNote:
      'Standard catchment for town centre civic buildings, local museums, and market town heritage assets.',
  },
  {
    id: 'city-county',
    label: 'City / County-Wide',
    radiusDescription: '15–25 km radius',
    defaultHouseholds: 115_000,
    requiresConfirmation: false,
    guidanceNote:
      'Suitable for major city landmarks, county museums, and prominent Grade I/II* assets with broad regional recognition.',
  },
  {
    id: 'regional',
    label: 'Regional Significance',
    radiusDescription: 'Multi-county / region',
    defaultHouseholds: 450_000,
    requiresConfirmation: true,
    guidanceNote:
      'Requires explicit confirmation that the asset is recognised across a wider region (e.g. major cathedral, flagship industrial site).',
  },
  {
    id: 'national',
    label: 'National Significance (Grade I / Scheduled)',
    radiusDescription: 'Conservative UK household subset',
    defaultHouseholds: 1_500_000,
    requiresConfirmation: true,
    guidanceNote:
      'Uses a conservative 1.5M national household subset (avoiding unrealistic 28M UK multiplication). Reserve strictly for nationally iconic Grade I or Scheduled assets.',
  },
] as const;

export function getCatchmentPresetById(id: CatchmentPresetId): CatchmentPreset {
  const preset = CATCHMENT_PRESETS.find((p) => p.id === id);
  if (!preset) {
    throw new Error(`Unknown catchment preset: ${id}`);
  }
  return preset;
}
