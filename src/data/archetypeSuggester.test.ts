import { describe, expect, it } from 'vitest';
import { suggestArchetypeFromNhle } from './archetypeSuggester';

describe('NHLE archetype suggester', () => {
  it('suggests archaeological-monument for Scheduled Monuments regardless of name', () => {
    const res = suggestArchetypeFromNhle('Earthwork enclosure', 'Scheduled Monuments');
    expect(res?.archetypeId).toBe('archaeological-monument');
  });

  it('suggests historic-park for Registered Parks & Gardens', () => {
    const res = suggestArchetypeFromNhle('Estate Grounds', 'Registered Parks & Gardens');
    expect(res?.archetypeId).toBe('historic-park');
  });

  it('matches keywords in NHLE Listed Building names accurately', () => {
    expect(suggestArchetypeFromNhle('PARISH CHURCH OF ST MARY')?.archetypeId).toBe(
      'place-of-worship',
    );
    expect(suggestArchetypeFromNhle('OLD CORN EXCHANGE AND MARKET HALL')?.archetypeId).toBe(
      'civic-high-street',
    );
    expect(suggestArchetypeFromNhle('VICTORIA COTTON MILL')?.archetypeId).toBe(
      'industrial-heritage',
    );
    expect(suggestArchetypeFromNhle('CITY ART GALLERY AND MUSEUM')?.archetypeId).toBe(
      'museum-gallery',
    );
    expect(suggestArchetypeFromNhle('12 AND 14 HIGHFIELD TERRACE')).toBeNull();
  });
});
