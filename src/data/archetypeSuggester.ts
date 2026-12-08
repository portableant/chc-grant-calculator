import type { AssetArchetypeId } from './proxyStudies';

export interface ArchetypeSuggestion {
  archetypeId: AssetArchetypeId;
  reason: string;
}

const NAME_RULES: readonly { pattern: RegExp; archetypeId: AssetArchetypeId; reason: string }[] = [
  {
    pattern:
      /\b(cathedral|minster|parish church|church|chapel|abbey|priory|synagogue|mosque|kirk|lichgate|bell tower)\b/i,
    archetypeId: 'place-of-worship',
    reason: 'Matches religious / place of worship keywords in NHLE title',
  },
  {
    pattern: /\b(museum|art gallery|gallery|archive|heritage centre|library)\b/i,
    archetypeId: 'museum-gallery',
    reason: 'Matches museum, gallery, or archive keywords in NHLE title',
  },
  {
    pattern:
      /\b(mill|kiln|furnace|canal|aqueduct|viaduct|warehouse|wharf|dock|railway|engine house|colliery|mine|foundry|brewery|maltings|lighthouse|waterworks|gasworks|signal box)\b/i,
    archetypeId: 'industrial-heritage',
    reason: 'Matches industrial, canal, or transport heritage keywords in NHLE title',
  },
  {
    pattern:
      /\b(park|botanic|garden|gardens|arboretum|bandstand|orangery|pleasure ground|conservatory|cemetery)\b/i,
    archetypeId: 'historic-park',
    reason: 'Matches historic park or designed landscape keywords in NHLE title',
  },
  {
    pattern:
      /\b(castle|fort|hillfort|henge|roman|ruin|ruins|earthwork|barrow|tumulus|motte|bailey|moated site|stone circle|amphitheatre)\b/i,
    archetypeId: 'archaeological-monument',
    reason: 'Matches castle, ruin, or archaeological monument keywords in NHLE title',
  },
  {
    pattern:
      /\b(town hall|guildhall|market hall|corn exchange|assembly rooms?|court house|civic|theatre|cinema|market cross|almshouse|high street|market place|exchange)\b/i,
    archetypeId: 'civic-high-street',
    reason: 'Matches civic or historic high street building keywords in NHLE title',
  },
];

/**
 * Suggests the most appropriate DCMS/Historic England CHC valuation archetype
 * based on NHLE designation category and official asset name.
 */
export function suggestArchetypeFromNhle(
  name: string,
  category?: string,
): ArchetypeSuggestion | null {
  const cat = (category ?? '').toLowerCase();
  if (cat.includes('scheduled') || cat.includes('battlefield')) {
    return {
      archetypeId: 'archaeological-monument',
      reason: `Asset is designated as ${category}`,
    };
  }
  if (cat.includes('park') || cat.includes('garden')) {
    return {
      archetypeId: 'historic-park',
      reason: `Asset is designated as ${category}`,
    };
  }

  const trimmed = name.trim();
  if (!trimmed) return null;

  for (const rule of NAME_RULES) {
    if (rule.pattern.test(trimmed)) {
      return {
        archetypeId: rule.archetypeId,
        reason: rule.reason,
      };
    }
  }

  return null;
}
