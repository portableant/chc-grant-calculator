import type { DeflatorYear } from './gdpDeflators';

export type AssetArchetypeId =
  | 'place-of-worship'
  | 'civic-high-street'
  | 'museum-gallery'
  | 'industrial-heritage'
  | 'historic-park'
  | 'archaeological-monument'
  | 'custom-other';

export type ConfidenceTier = 'High' | 'Medium-High' | 'Medium' | 'Bespoke (Verify)';

export interface CustomArchetypeConfig {
  label?: string;
  useWtpPerVisit: number;
  nonUseWtpPerHousehold: number;
  baseYear: DeflatorYear;
  sourceCitation: string;
}

export const DEFAULT_CUSTOM_ARCHETYPE: CustomArchetypeConfig = {
  label: '',
  useWtpPerVisit: 4.9,
  nonUseWtpPerHousehold: 7.6,
  baseYear: 2022,
  sourceCitation:
    'Conservative DCMS CHC Evidence Bank lower-bound proxy (verify against primary valuation evidence)',
};

export const OFFICIAL_REFERENCE_URLS = {
  dcmsChcPortal: 'https://www.gov.uk/guidance/culture-and-heritage-capital-portal',
  greenBook:
    'https://www.gov.uk/government/publications/the-green-book-appraisal-and-evaluation-in-central-government',
  wellbyGuidance:
    'https://www.gov.uk/government/publications/green-book-supplementary-guidance-wellbeing',
  gdpDeflators:
    'https://www.gov.uk/government/collections/gdp-deflators-at-market-prices-and-money-gdp',
  historicEnglandHeritageCounts: 'https://historicengland.org.uk/research/heritage-counts/',
} as const;

export interface ProxyStudy {
  id: AssetArchetypeId;
  name: string;
  shortName: string;
  description: string;
  /** Use value Willingness-to-Pay (GBP per visit, in baseYear prices) */
  useWtpPerVisit: number;
  /** Non-use value Willingness-to-Pay (GBP per household per year, in baseYear prices) */
  nonUseWtpPerHousehold: number;
  baseYear: DeflatorYear;
  sourceCitation: string;
  /** Direct URL to the authoritative DCMS CHC Portal / Historic England reference */
  sourceUrl: string;
  confidenceTier: ConfidenceTier;
  applicableCategories: string[];
}

export const PROXY_STUDIES: readonly ProxyStudy[] = [
  {
    id: 'place-of-worship',
    name: 'Historic Place of Worship / Cathedral / Parish Church',
    shortName: 'Place of Worship',
    description:
      'Listed parish churches, cathedrals, chapels, synagogues, mosques, and historic religious buildings.',
    useWtpPerVisit: 7.8,
    nonUseWtpPerHousehold: 12.4,
    baseYear: 2022,
    sourceCitation:
      'DCMS / Heritage Lottery Fund & Historic England Church/Cathedral Valuation Studies (2020–2023 synthesis)',
    sourceUrl: OFFICIAL_REFERENCE_URLS.dcmsChcPortal,
    confidenceTier: 'High',
    applicableCategories: ['Parish Church', 'Cathedral', 'Chapel', 'Historic Place of Worship'],
  },
  {
    id: 'civic-high-street',
    name: 'Civic / Historic High Street & Public Building',
    shortName: 'Civic & High Street',
    description:
      'Town halls, market halls, historic libraries, guildhalls, and conservation area high street buildings.',
    useWtpPerVisit: 6.2,
    nonUseWtpPerHousehold: 9.5,
    baseYear: 2022,
    sourceCitation:
      'Historic England Heritage and the Economy / DCMS High Street Heritage Action Zone (HSHAZ) Evidence Bank',
    sourceUrl: OFFICIAL_REFERENCE_URLS.historicEnglandHeritageCounts,
    confidenceTier: 'High',
    applicableCategories: ['Town Hall', 'Market Hall', 'High Street Building', 'Civic Heritage'],
  },
  {
    id: 'museum-gallery',
    name: 'Local Museum, Gallery or Archive',
    shortName: 'Museum / Gallery',
    description:
      'Accredited local museums, community heritage centres, historic art galleries, and public archives.',
    useWtpPerVisit: 9.4,
    nonUseWtpPerHousehold: 8.1,
    baseYear: 2021,
    sourceCitation:
      'DCMS Culture and Heritage Capital Rapid Evidence Assessment (REA) – Museums & Galleries',
    sourceUrl: OFFICIAL_REFERENCE_URLS.dcmsChcPortal,
    confidenceTier: 'High',
    applicableCategories: ['Local Museum', 'Art Gallery', 'Heritage Centre', 'Archive'],
  },
  {
    id: 'industrial-heritage',
    name: 'Industrial Heritage / Historic Mill / Transport Site',
    shortName: 'Industrial Heritage',
    description:
      'Historic mills, canal structures, railway heritage, beam engines, mines, and maritime infrastructure.',
    useWtpPerVisit: 8.5,
    nonUseWtpPerHousehold: 7.6,
    baseYear: 2022,
    sourceCitation: 'DCMS / Historic England Industrial Heritage Benefit Transfer Benchmarks',
    sourceUrl: OFFICIAL_REFERENCE_URLS.dcmsChcPortal,
    confidenceTier: 'Medium-High',
    applicableCategories: ['Historic Mill', 'Heritage Railway', 'Canal / Maritime', 'Industrial Site'],
  },
  {
    id: 'historic-park',
    name: 'Historic Park, Garden or Designed Landscape',
    shortName: 'Historic Park / Garden',
    description:
      'Registered historic parks, botanical gardens, Victorian public parks, and designed estate landscapes.',
    useWtpPerVisit: 4.9,
    nonUseWtpPerHousehold: 11.2,
    baseYear: 2022,
    sourceCitation:
      'Natural England / DCMS Urban & Historic Green Space Valuation Synthesis',
    sourceUrl: OFFICIAL_REFERENCE_URLS.dcmsChcPortal,
    confidenceTier: 'High',
    applicableCategories: ['Registered Park', 'Historic Garden', 'Designed Landscape', 'Public Park'],
  },
  {
    id: 'archaeological-monument',
    name: 'Archaeological Monument / Scheduled Site',
    shortName: 'Archaeological Site',
    description:
      'Scheduled monuments, castles, hillforts, Roman remains, abbey ruins, and prehistoric sites.',
    useWtpPerVisit: 6.8,
    nonUseWtpPerHousehold: 8.9,
    baseYear: 2021,
    sourceCitation:
      'Historic England Scheduled Monument & Archaeological Asset Valuation Benchmarks',
    sourceUrl: OFFICIAL_REFERENCE_URLS.dcmsChcPortal,
    confidenceTier: 'Medium',
    applicableCategories: ['Scheduled Monument', 'Ruined Castle / Abbey', 'Hillfort', 'Roman Site'],
  },
  {
    id: 'custom-other',
    name: 'Other / Uncategorised Heritage Asset (Custom WTP)',
    shortName: 'Other / Custom',
    description:
      'Listed dwellings, farmhouses, bridges, war memorials, vernacular buildings, or specialist sites not covered above. Defaults to a conservative DCMS lower-bound floor, or enter bespoke WTP (or £0 for qualitative appraisal).',
    useWtpPerVisit: DEFAULT_CUSTOM_ARCHETYPE.useWtpPerVisit,
    nonUseWtpPerHousehold: DEFAULT_CUSTOM_ARCHETYPE.nonUseWtpPerHousehold,
    baseYear: DEFAULT_CUSTOM_ARCHETYPE.baseYear,
    sourceCitation: DEFAULT_CUSTOM_ARCHETYPE.sourceCitation,
    sourceUrl: OFFICIAL_REFERENCE_URLS.dcmsChcPortal,
    confidenceTier: 'Bespoke (Verify)',
    applicableCategories: [
      'Listed Dwelling / Farmhouse',
      'War Memorial / Structure',
      'Historic Bridge',
      'Other Uncategorised Asset',
    ],
  },
] as const;

export function getProxyStudyById(id: AssetArchetypeId): ProxyStudy {
  const study = PROXY_STUDIES.find((s) => s.id === id);
  if (!study) {
    throw new Error(`Unknown proxy study archetype: ${id}`);
  }
  return study;
}

const UNSELECTED_PROXY_STUDY: ProxyStudy = {
  id: 'custom-other',
  name: 'No archetype selected',
  shortName: 'Unselected',
  description: 'Select a primary heritage asset archetype in Step 1 to apply CHC benefit transfer values.',
  useWtpPerVisit: 0,
  nonUseWtpPerHousehold: 0,
  baseYear: 2022,
  sourceCitation: 'No archetype selected yet',
  sourceUrl: OFFICIAL_REFERENCE_URLS.dcmsChcPortal,
  confidenceTier: 'Bespoke (Verify)',
  applicableCategories: [],
};

const SEED_ARCHETYPE_ALIASES: Record<string, AssetArchetypeId> = {
  'place-of-worship': 'place-of-worship',
  'civic-high-street': 'civic-high-street',
  'civic-building': 'civic-high-street',
  'high-street': 'civic-high-street',
  'museum-gallery': 'museum-gallery',
  'regional-museum': 'museum-gallery',
  'archive-library': 'museum-gallery',
  museum_collection: 'museum-gallery',
  archive: 'museum-gallery',
  'industrial-heritage': 'industrial-heritage',
  'historic-park': 'historic-park',
  'historic-park-garden': 'historic-park',
  'archaeological-monument': 'archaeological-monument',
  'scheduled-monument': 'archaeological-monument',
  'custom-other': 'custom-other',
};

export function resolveSeedArchetypeId(
  suggestedId?: string,
  stockCategory?: string,
): AssetArchetypeId | null {
  const normalizedSuggested = suggestedId?.trim().toLowerCase();
  if (normalizedSuggested && normalizedSuggested in SEED_ARCHETYPE_ALIASES) {
    return SEED_ARCHETYPE_ALIASES[normalizedSuggested];
  }
  const normalizedCategory = stockCategory?.trim().toLowerCase();
  if (normalizedCategory && normalizedCategory in SEED_ARCHETYPE_ALIASES) {
    return SEED_ARCHETYPE_ALIASES[normalizedCategory];
  }
  return null;
}

export function resolveProxyStudy(
  id: AssetArchetypeId | null,
  custom?: CustomArchetypeConfig,
): ProxyStudy {
  if (!id) {
    return UNSELECTED_PROXY_STUDY;
  }
  const base = getProxyStudyById(id);
  if (id !== 'custom-other' || !custom) {
    return base;
  }
  const cleanLabel = custom.label?.trim();
  const cleanCitation = custom.sourceCitation?.trim();
  const useWtp =
    typeof custom.useWtpPerVisit === 'number' && Number.isFinite(custom.useWtpPerVisit)
      ? Math.max(0, custom.useWtpPerVisit)
      : base.useWtpPerVisit;
  const nonUseWtp =
    typeof custom.nonUseWtpPerHousehold === 'number' &&
    Number.isFinite(custom.nonUseWtpPerHousehold)
      ? Math.max(0, custom.nonUseWtpPerHousehold)
      : base.nonUseWtpPerHousehold;

  return {
    ...base,
    name: cleanLabel ? `Other / Custom: ${cleanLabel}` : base.name,
    shortName: cleanLabel || base.shortName,
    useWtpPerVisit: useWtp,
    nonUseWtpPerHousehold: nonUseWtp,
    baseYear: custom.baseYear ?? base.baseYear,
    sourceCitation: cleanCitation || base.sourceCitation,
  };
}
