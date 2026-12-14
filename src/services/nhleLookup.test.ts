import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearNhleLookupCache,
  lookupNhleById,
  mapNhleGradeToListingStatus,
  searchNhleAssets,
  type NhleGeoJsonCollection,
} from './nhleLookup';
import { osgbToWgs84 } from '../../scripts/convert-nhle.mjs';

describe('OSGB36 to WGS84 conversion', () => {
  it('converts British National Grid coordinates accurately to WGS84', () => {
    // Mill Mount, York (NHLE 1257242): E=459422, N=451026 -> approx [-1.0960, 53.9519]
    const [lon, lat] = osgbToWgs84(459422, 451026);
    expect(lon).toBeCloseTo(-1.096, 3);
    expect(lat).toBeCloseTo(53.9519, 3);
  });

  it('converts Greenwich Observatory area coordinates accurately', () => {
    // Royal Observatory Greenwich: E=538885, N=177328 -> approx [0.0005, 51.4779]
    const [lon, lat] = osgbToWgs84(538885, 177328);
    expect(lon).toBeCloseTo(0.0, 2);
    expect(lat).toBeCloseTo(51.478, 2);
  });
});

describe('NHLE lookup service', () => {
  afterEach(() => {
    clearNhleLookupCache();
    vi.restoreAllMocks();
  });

  it('maps NHLE grades to SCBA listing statuses', () => {
    expect(mapNhleGradeToListingStatus('I')).toBe('Grade I');
    expect(mapNhleGradeToListingStatus('II*')).toBe('Grade II*');
    expect(mapNhleGradeToListingStatus('II')).toBe('Grade II');
    expect(mapNhleGradeToListingStatus('Scheduled Monument')).toBe('Scheduled Monument');
    expect(mapNhleGradeToListingStatus('')).toBe('Locally Listed / Unlisted');
  });

  it('looks up an asset by List Entry Number from its GeoJSON shard', async () => {
    const mockShard: NhleGeoJsonCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-2.2266, 51.2381] },
          properties: {
            listEntry: '1021468',
            name: 'CHALCOT HOUSE',
            grade: 'II*',
            ngr: 'ST 84294 48824',
            easting: 384294,
            northing: 148824,
          },
        },
      ],
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockShard,
    } as Response);

    const record = await lookupNhleById('1021468');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('by-id/102.geojson');
    expect(record).not.toBeNull();
    expect(record?.name).toBe('CHALCOT HOUSE');
    expect(record?.listingStatus).toBe('Grade II*');
    expect(record?.coordinates).toEqual([-2.2266, 51.2381]);
    expect(record?.hyperlink).toBe(
      'https://historicengland.org.uk/listing/the-list/list-entry/1021468',
    );
  });

  it('returns null when a GeoJSON shard does not exist (404)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 404,
    } as Response);

    const record = await lookupNhleById('9999999');
    expect(record).toBeNull();
  });

  it('searches by multi-token name and ranks higher grades first', async () => {
    const mockTsv = [
      '1000001\tCHURCH OF ST MARY\tII\tSE 12345 67890',
      '1000002\tPARISH CHURCH OF ST MARY\tI\tSE 12346 67891',
      '1000003\tCHALCOT HOUSE\tII*\tST 84294 48824',
    ].join('\n');

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => mockTsv,
    } as Response);

    const results = await searchNhleAssets('st mary', 10);
    expect(results).toHaveLength(2);
    expect(results[0].listEntry).toBe('1000002');
    expect(results[0].listingStatus).toBe('Grade I');
    expect(results[1].listEntry).toBe('1000001');
  });

  it('falls back to Historic England ArcGIS REST when local names.tsv returns 404 or HTML', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('names.tsv')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
          text: async () => '<!doctype html><html><body>404</body></html>',
        } as Response;
      }
      if (url.includes('FeatureServer/0/query')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            features: [
              {
                attributes: {
                  ListEntry: 1257242,
                  Name: 'CATHEDRAL CHURCH OF ST PETER, YORK MINSTER',
                  Grade: 'I',
                  NGR: 'SE 60341 52180',
                },
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ features: [] }),
      } as Response;
    });

    const results = await searchNhleAssets('York Minster', 10);
    expect(results).toHaveLength(1);
    expect(results[0].listEntry).toBe('1257242');
    expect(results[0].listingStatus).toBe('Grade I');

    const esriCall = fetchMock.mock.calls.find(([u]) => String(u).includes('FeatureServer/0/query'));
    expect(esriCall).toBeDefined();
    expect(String(esriCall?.[0])).toContain('outFields=*');
    expect(String(esriCall?.[0])).toContain('YORK');
    expect(String(esriCall?.[0])).toContain('MINSTER');
  });
});
