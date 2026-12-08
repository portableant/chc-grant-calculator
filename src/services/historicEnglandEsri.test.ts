import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deduplicateHeritageFeatures,
  esriFeatureToGeoJSON,
  fetchOnsDistrictHouseholds,
  getFeatureCenter,
  imdRankToDecile,
  queryHistoricEnglandContext,
  type HeritageContextFeature,
} from './historicEnglandEsri';

describe('Historic England Esri client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('converts Esri JSON point and polygon features to GeoJSON', () => {
    const pt = esriFeatureToGeoJSON({
      geometry: { x: -1.096, y: 53.9519 },
      attributes: { ListEntry: 1257242, Name: 'Test Asset' },
    });
    expect(pt).toEqual({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-1.096, 53.9519] },
      properties: { ListEntry: 1257242, Name: 'Test Asset' },
    });

    const poly = esriFeatureToGeoJSON({
      geometry: {
        rings: [
          [
            [-1.1, 53.95],
            [-1.09, 53.95],
            [-1.09, 53.96],
            [-1.1, 53.95],
          ],
        ],
      },
      attributes: { Name: 'Test Poly' },
    });
    expect(poly?.geometry.type).toBe('Polygon');
    const center = getFeatureCenter(poly!.geometry);
    expect(center?.[0]).toBeCloseTo(-1.095, 6);
    expect(center?.[1]).toBeCloseTo(53.955, 6);
  });

  it('deduplicates Listed Buildings by ListEntry, prioritizing polygon footprint over point', () => {
    const pointFeat: HeritageContextFeature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-1.096, 53.9519] },
      properties: {
        _layerId: 'listed-buildings-pt',
        _category: 'Listed Buildings',
        _color: '#d97706',
        _dedupeKey: 'Listed Buildings:1257242',
        _priority: 2,
        _listEntry: '1257242',
        _name: 'Test Asset',
        _grade: 'II',
        _listingStatus: 'Grade II',
        _ngr: 'SE 59422 51026',
        _hyperlink: 'https://historicengland.org.uk/listing/the-list/list-entry/1257242',
      },
    };
    const polyFeat: HeritageContextFeature = {
      ...pointFeat,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-1.0961, 53.9518],
            [-1.0959, 53.9518],
            [-1.0959, 53.952],
            [-1.0961, 53.9518],
          ],
        ],
      },
      properties: {
        ...pointFeat.properties,
        _layerId: 'listed-buildings-poly',
        _priority: 1,
      },
    };

    const deduped = deduplicateHeritageFeatures([pointFeat, polyFeat]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].geometry.type).toBe('Polygon');
  });

  it('queries Historic England endpoints and detects Heritage at Risk & Conservation Area', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('FeatureServer/3/query')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: {
                  type: 'Polygon',
                  coordinates: [
                    [
                      [-1.0961, 53.9518],
                      [-1.0959, 53.9518],
                      [-1.0959, 53.952],
                      [-1.0961, 53.9518],
                    ],
                  ],
                },
                properties: { ListEntry: 1257242, Name: 'Test Church', Grade: 'I' },
              },
            ],
          }),
        } as Response;
      }
      if (url.includes('Conservation_Areas')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: {
                  type: 'Polygon',
                  coordinates: [
                    [
                      [-1.1, 53.95],
                      [-1.09, 53.95],
                      [-1.09, 53.96],
                      [-1.1, 53.95],
                    ],
                  ],
                },
                properties: { Name: 'York Historic Core' },
              },
            ],
          }),
        } as Response;
      }
      if (url.includes('Heritage%20at%20Risk')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            features: [
              {
                geometry: { x: -1.096, y: 53.9519 },
                attributes: { ListEntry: 1257242, SiteName: 'Test Church' },
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ type: 'FeatureCollection', features: [] }),
      } as Response;
    });

    const result = await queryHistoricEnglandContext(-1.096, 53.9519, {
      radiusMeters: 250,
      selectedListEntry: '1257242',
    });

    expect(result.errors).toHaveLength(0);
    expect(result.matchedAssetFeature?.geometry.type).toBe('Polygon');
    expect(result.onHeritageAtRisk).toBe(true);
    expect(result.conservationAreaName).toBe('York Historic Core');
  });

  it('converts English IMD ranks into 1–10 deciles and parses ONS Nomis household counts', async () => {
    expect(imdRankToDecile(500)).toBe(1);
    expect(imdRankToDecile(9_000)).toBe(3);
    expect(imdRankToDecile(32_844)).toBe(10);
    expect(imdRankToDecile(undefined)).toBeUndefined();

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        obs: [{ obs_value: { value: 85462 } }],
      }),
    } as Response);

    const hh = await fetchOnsDistrictHouseholds('E06000014');
    expect(hh).toBe(85462);
  });
});
