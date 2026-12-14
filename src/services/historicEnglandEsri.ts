import type { ListingStatus } from '../engine/scbaEngine';
import { getNhleHyperlink, mapNhleGradeToListingStatus } from './nhleLookup';

export const HE_ARCGIS_BASE =
  'https://services-eu1.arcgis.com/ZOdPfBS3aqqDYPUQ/ArcGIS/rest/services';

export type HeritageLayerCategory =
  | 'Listed Buildings'
  | 'Scheduled Monuments'
  | 'Registered Parks & Gardens'
  | 'Registered Battlefields'
  | 'World Heritage Sites'
  | 'Conservation Areas'
  | 'Heritage at Risk';

export interface HeritageLayerConfig {
  id: string;
  category: HeritageLayerCategory;
  url: string;
  color: string;
  isPolygon: boolean;
  dedupeKey?: string;
  priority?: number;
  format?: 'geojson' | 'json';
}

export const HERITAGE_LAYERS: readonly HeritageLayerConfig[] = [
  {
    id: 'listed-buildings-poly',
    category: 'Listed Buildings',
    url: `${HE_ARCGIS_BASE}/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/3`,
    color: '#d97706',
    isPolygon: true,
    dedupeKey: 'ListEntry',
    priority: 1, // Polygon footprint preferred over point
  },
  {
    id: 'listed-buildings-pt',
    category: 'Listed Buildings',
    url: `${HE_ARCGIS_BASE}/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/0`,
    color: '#d97706',
    isPolygon: false,
    dedupeKey: 'ListEntry',
    priority: 2,
  },
  {
    id: 'scheduled-monuments',
    category: 'Scheduled Monuments',
    url: `${HE_ARCGIS_BASE}/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/6`,
    color: '#dc2626',
    isPolygon: true,
    dedupeKey: 'ListEntry',
    priority: 1,
  },
  {
    id: 'parks-gardens',
    category: 'Registered Parks & Gardens',
    url: `${HE_ARCGIS_BASE}/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/7`,
    color: '#059669',
    isPolygon: true,
    dedupeKey: 'ListEntry',
    priority: 1,
  },
  {
    id: 'battlefields',
    category: 'Registered Battlefields',
    url: `${HE_ARCGIS_BASE}/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/8`,
    color: '#7c3aed',
    isPolygon: true,
    dedupeKey: 'ListEntry',
    priority: 1,
  },
  {
    id: 'world-heritage-sites',
    category: 'World Heritage Sites',
    url: `${HE_ARCGIS_BASE}/National_Heritage_List_for_England_NHLE_v02_VIEW/FeatureServer/10`,
    color: '#be185d',
    isPolygon: true,
  },
  {
    id: 'conservation-areas',
    category: 'Conservation Areas',
    url: `${HE_ARCGIS_BASE}/Conservation_Areas/FeatureServer/0`,
    color: '#0284c7',
    isPolygon: true,
  },
  {
    id: 'heritage-at-risk-2026',
    category: 'Heritage at Risk',
    url: `${HE_ARCGIS_BASE}/Historic%20England%20Heritage%20at%20Risk%20Register%202026%20points/FeatureServer/0`,
    color: '#e11d48',
    isPolygon: false,
    format: 'json',
  },
] as const;

export type GeoJsonGeometry =
  | { type: 'Point'; coordinates: [number, number] }
  | { type: 'MultiPoint'; coordinates: [number, number][] }
  | { type: 'LineString'; coordinates: [number, number][] }
  | { type: 'MultiLineString'; coordinates: [number, number][][] }
  | { type: 'Polygon'; coordinates: [number, number][][] }
  | { type: 'MultiPolygon'; coordinates: [number, number][][][] };

export interface HeritageFeatureProperties {
  _layerId: string;
  _category: HeritageLayerCategory;
  _color: string;
  _dedupeKey: string | null;
  _priority: number;
  _listEntry: string;
  _name: string;
  _grade: string;
  _listingStatus: ListingStatus;
  _ngr: string;
  _hyperlink: string;
  [key: string]: unknown;
}

export interface HeritageContextFeature {
  type: 'Feature';
  geometry: GeoJsonGeometry;
  properties: HeritageFeatureProperties;
}

export interface HeritageContextResult {
  features: HeritageContextFeature[];
  matchedAssetFeature: HeritageContextFeature | null;
  onHeritageAtRisk: boolean;
  conservationAreaName: string | null;
  errors: { layer: string; message: string }[];
}

async function fetchWithRetry(
  url: string,
  retries = 2,
  baseDelayMs = 400,
): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const response = await fetch(url);
    if (response.ok) return response;

    const retryable = [429, 503, 504].includes(response.status);
    if (!retryable || attempt === retries) {
      throw new Error(`HTTP ${response.status}`);
    }
    await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt + Math.random() * 150));
  }
  throw new Error('Request failed');
}

interface EsriFeatureRaw {
  geometry?: {
    x?: number;
    y?: number;
    points?: [number, number][];
    rings?: [number, number][][];
    paths?: [number, number][][];
  };
  attributes?: Record<string, unknown>;
}

export function esriFeatureToGeoJSON(
  esriFeat: EsriFeatureRaw,
): { type: 'Feature'; geometry: GeoJsonGeometry; properties: Record<string, unknown> } | null {
  const g = esriFeat.geometry;
  if (!g) return null;

  let geometry: GeoJsonGeometry | null = null;
  if (typeof g.x === 'number' && typeof g.y === 'number') {
    geometry = { type: 'Point', coordinates: [g.x, g.y] };
  } else if (Array.isArray(g.points) && g.points.length > 0) {
    geometry =
      g.points.length === 1
        ? { type: 'Point', coordinates: g.points[0] }
        : { type: 'MultiPoint', coordinates: g.points };
  } else if (Array.isArray(g.rings) && g.rings.length > 0) {
    geometry = { type: 'Polygon', coordinates: g.rings };
  } else if (Array.isArray(g.paths) && g.paths.length > 0) {
    geometry =
      g.paths.length === 1
        ? { type: 'LineString', coordinates: g.paths[0] }
        : { type: 'MultiLineString', coordinates: g.paths };
  }

  if (!geometry) return null;

  return {
    type: 'Feature',
    geometry,
    properties: esriFeat.attributes ?? {},
  };
}

function getStringProp(props: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = props[key];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function normalizeLayerFeature(
  raw: { type: 'Feature'; geometry: GeoJsonGeometry; properties: Record<string, unknown> },
  layer: HeritageLayerConfig,
): HeritageContextFeature {
  const props = raw.properties ?? {};
  const listEntry = getStringProp(props, ['ListEntry', 'LISTENTRY', 'listEntry', 'ListEntryNumber']);
  const name =
    getStringProp(props, ['Name', 'NAME', 'name', 'SiteName', 'SITENAME', 'Title']) ||
    layer.category;
  const grade = getStringProp(props, ['Grade', 'GRADE', 'grade']);
  const ngr = getStringProp(props, ['NGR', 'ngr']);

  let listingStatus: ListingStatus;
  if (layer.category === 'Scheduled Monuments') {
    listingStatus = 'Scheduled Monument';
  } else if (grade) {
    listingStatus = mapNhleGradeToListingStatus(grade);
  } else {
    listingStatus = 'Locally Listed / Unlisted';
  }

  const hyperlink =
    getStringProp(props, ['hyperlink', 'Hyperlink', 'HYPERLINK']) ||
    (listEntry ? getNhleHyperlink(listEntry) : 'https://historicengland.org.uk/listing/the-list/');

  const dedupeKey = layer.dedupeKey && listEntry ? `${layer.category}:${listEntry}` : null;

  return {
    type: 'Feature',
    geometry: raw.geometry,
    properties: {
      ...props,
      _layerId: layer.id,
      _category: layer.category,
      _color: layer.color,
      _dedupeKey: dedupeKey,
      _priority: layer.priority ?? 1,
      _listEntry: listEntry,
      _name: name,
      _grade: grade,
      _listingStatus: listingStatus,
      _ngr: ngr,
      _hyperlink: hyperlink,
    },
  };
}

export function deduplicateHeritageFeatures(
  features: HeritageContextFeature[],
): HeritageContextFeature[] {
  const seen = new Map<string, HeritageContextFeature>();
  const output: HeritageContextFeature[] = [];

  for (const feat of features) {
    const key = feat.properties._dedupeKey;
    if (!key) {
      output.push(feat);
      continue;
    }
    const existing = seen.get(key);
    if (!existing || feat.properties._priority < existing.properties._priority) {
      seen.set(key, feat);
    }
  }

  return [...output, ...seen.values()];
}

export function getFeatureCenter(geometry: GeoJsonGeometry): [number, number] | null {
  if (geometry.type === 'Point') return geometry.coordinates;

  const coords: [number, number][] = [];
  if (geometry.type === 'MultiPoint' || geometry.type === 'LineString') {
    coords.push(...geometry.coordinates);
  } else if (geometry.type === 'MultiLineString' || geometry.type === 'Polygon') {
    for (const ring of geometry.coordinates) coords.push(...ring);
  } else if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates) {
      for (const ring of poly) coords.push(...ring);
    }
  }

  if (coords.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of coords) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}

function approxDistanceMeters(a: [number, number], b: [number, number]): number {
  const dLat = (b[1] - a[1]) * 111_320;
  const dLon = (b[0] - a[0]) * 111_320 * Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLon);
}

/**
 * Queries Historic England's live ArcGIS REST FeatureServices around [lon, lat]
 * within radiusMeters, returning GeoJSON features for map visualisation and
 * automatic Heritage at Risk / Conservation Area context detection.
 */
export async function queryHistoricEnglandContext(
  lon: number,
  lat: number,
  options: { radiusMeters?: number; selectedListEntry?: string } = {},
): Promise<HeritageContextResult> {
  const radiusMeters = options.radiusMeters ?? 250;
  const selectedId = options.selectedListEntry?.trim() ?? '';

  const dLat = radiusMeters / 111_320;
  const dLon = radiusMeters / (111_320 * Math.cos((lat * Math.PI) / 180));

  const envelope = JSON.stringify({
    xmin: lon - dLon,
    ymin: lat - dLat,
    xmax: lon + dLon,
    ymax: lat + dLat,
    spatialReference: { wkid: 4326 },
  });

  const requests = HERITAGE_LAYERS.map(async (layer) => {
    const queryFormat = layer.format ?? 'geojson';
    const params = new URLSearchParams({
      where: '1=1',
      geometry: envelope,
      geometryType: 'esriGeometryEnvelope',
      spatialRel: 'esriSpatialRelIntersects',
      inSR: '4326',
      outSR: '4326',
      outFields: '*',
      f: queryFormat,
    });

    const response = await fetchWithRetry(`${layer.url}/query?${params}`);
    const data = await response.json();

    if (data.error) {
      throw new Error(`${layer.category}: ${data.error.message || 'ArcGIS error'}`);
    }

    const rawFeatures =
      queryFormat === 'json'
        ? ((data.features ?? []) as EsriFeatureRaw[]).map(esriFeatureToGeoJSON).filter(Boolean)
        : ((data.features ?? []) as {
            type: 'Feature';
            geometry: GeoJsonGeometry;
            properties: Record<string, unknown>;
          }[]);

    return rawFeatures
      .filter((f): f is NonNullable<typeof f> => f !== null)
      .map((f) => normalizeLayerFeature(f, layer));
  });

  const settled = await Promise.allSettled(requests);
  const rawFeatures: HeritageContextFeature[] = [];
  const errors: { layer: string; message: string }[] = [];

  settled.forEach((res, idx) => {
    const layer = HERITAGE_LAYERS[idx];
    if (res.status === 'fulfilled') {
      rawFeatures.push(...res.value);
    } else {
      errors.push({
        layer: layer.category,
        message: res.reason instanceof Error ? res.reason.message : 'Query failed',
      });
    }
  });

  const features = deduplicateHeritageFeatures(rawFeatures);

  const matchedAssetFeature = selectedId
    ? features.find(
        (f) =>
          f.properties._listEntry === selectedId &&
          f.properties._category !== 'Heritage at Risk',
      ) ?? null
    : null;

  // Check Heritage at Risk match by ListEntry or proximity (<40m)
  const harFeatures = features.filter((f) => f.properties._category === 'Heritage at Risk');
  const onHeritageAtRisk = harFeatures.some((f) => {
    if (selectedId && f.properties._listEntry === selectedId) return true;
    const center = getFeatureCenter(f.geometry);
    return center ? approxDistanceMeters([lon, lat], center) <= 40 : false;
  });

  const conservationArea = features.find((f) => f.properties._category === 'Conservation Areas');
  const conservationAreaName = conservationArea ? conservationArea.properties._name : null;

  return {
    features,
    matchedAssetFeature,
    onHeritageAtRisk,
    conservationAreaName,
    errors,
  };
}

/**
 * Looks up any NHLE designation (Listed Building polygon/point, Scheduled Monument,
 * Registered Park & Garden, or Battlefield) directly from Historic England's Esri REST API.
 */
export async function lookupNhleFromEsri(
  listEntry: string,
): Promise<HeritageContextFeature | null> {
  const cleaned = listEntry.trim();
  if (!/^\d{5,9}$/.test(cleaned)) return null;

  const nhleLayers = HERITAGE_LAYERS.filter((l) => l.dedupeKey === 'ListEntry');
  const params = new URLSearchParams({
    where: `ListEntry = ${cleaned}`,
    outFields: '*',
    outSR: '4326',
    f: 'geojson',
  });

  const settled = await Promise.allSettled(
    nhleLayers.map(async (layer) => {
      const res = await fetchWithRetry(`${layer.url}/query?${params}`);
      const data = await res.json();
      const first = data?.features?.[0];
      if (!first) return null;
      return normalizeLayerFeature(first, layer);
    }),
  );

  const matches: HeritageContextFeature[] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value) {
      matches.push(res.value);
    }
  }
  if (matches.length === 0) return null;

  // Prefer polygon footprints (priority 1) over points (priority 2)
  matches.sort((a, b) => a.properties._priority - b.properties._priority);
  return matches[0];
}

/**
 * Searches Historic England's live NHLE ArcGIS REST layers directly by name or List Entry.
 * Used as an automatic fallback when local NHLE GeoJSON shards are not deployed (e.g. GitHub Pages).
 */
export async function searchNhleFromEsri(
  rawQuery: string,
  limit = 12,
): Promise<
  {
    listEntry: string;
    name: string;
    grade: string;
    listingStatus: ListingStatus;
    ngr: string;
  }[]
> {
  const query = rawQuery.trim();
  if (query.length < 3) return [];

  const isNumeric = /^\d{3,}$/.test(query);
  const ngrMatch = /^([A-Za-z]{2})\s*(\d{2,10})$/.exec(query);

  let where: string;
  if (isNumeric) {
    where = `ListEntry = ${query}`;
  } else if (ngrMatch) {
    const letters = ngrMatch[1].toUpperCase();
    const digits = ngrMatch[2];
    const compact = `${letters}${digits}`;
    const spaced = `${letters} ${digits}`;
    where = `UPPER(NGR) LIKE '%${compact}%' OR UPPER(NGR) LIKE '%${spaced}%'`;
  } else {
    const tokens = query
      .toUpperCase()
      .split(/\s+/)
      .filter((t) => t.length > 0)
      .slice(0, 4)
      .map((t) => t.replace(/'/g, "''"));
    where =
      tokens.length > 0
        ? tokens.map((tok) => `UPPER(Name) LIKE '%${tok}%'`).join(' AND ')
        : `UPPER(Name) LIKE '%${query.toUpperCase().replace(/'/g, "''")}%'`;
  }

  const searchLayers = HERITAGE_LAYERS.filter((l) =>
    ['listed-buildings-pt', 'scheduled-monuments', 'parks-gardens'].includes(l.id),
  );

  const params = new URLSearchParams({
    where,
    // Use '*' because Scheduled Monuments (FeatureServer/6) does not have a Grade field
    outFields: '*',
    returnGeometry: 'false',
    resultRecordCount: String(limit),
    f: 'json',
  });

  const settled = await Promise.allSettled(
    searchLayers.map(async (layer) => {
      const res = await fetchWithRetry(`${layer.url}/query?${params}`);
      const data = await res.json();
      if (data?.error) {
        throw new Error(data.error.message || 'ArcGIS query error');
      }
      const features = (data?.features ?? []) as { attributes?: Record<string, unknown> }[];
      return features.map((f) => {
        const attrs = f.attributes ?? {};
        const listEntry = getStringProp(attrs, ['ListEntry', 'LISTENTRY']);
        const name = getStringProp(attrs, ['Name', 'NAME']);
        const grade = getStringProp(attrs, ['Grade', 'GRADE']);
        const ngr = getStringProp(attrs, ['NGR', 'ngr']);
        const listingStatus: ListingStatus =
          layer.category === 'Scheduled Monuments'
            ? 'Scheduled Monument'
            : mapNhleGradeToListingStatus(grade);
        return { listEntry, name, grade, listingStatus, ngr };
      });
    }),
  );

  const seen = new Set<string>();
  const results: {
    listEntry: string;
    name: string;
    grade: string;
    listingStatus: ListingStatus;
    ngr: string;
  }[] = [];

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    for (const item of res.value) {
      if (!item.listEntry || !item.name || seen.has(item.listEntry)) continue;
      seen.add(item.listEntry);
      results.push(item);
      if (results.length >= limit) break;
    }
  }
  return results;
}

export interface PostcodeLocationInfo {
  postcode: string;
  lon: number;
  lat: number;
  adminDistrict?: string;
  adminDistrictCode?: string;
  lsoaName?: string;
  region?: string;
  ruralUrban?: string;
  /** English IMD rank (1 = most deprived, 32,844 = least deprived) */
  imdRank?: number;
  /** IMD decile (1 = most deprived 10%, 10 = least deprived 10%) */
  imdDecile?: number;
}

const ENGLAND_LSOA_COUNT = 32_844;

export function imdRankToDecile(rank: number | null | undefined): number | undefined {
  if (typeof rank !== 'number' || !Number.isFinite(rank) || rank <= 0) return undefined;
  return Math.min(10, Math.max(1, Math.ceil((rank / ENGLAND_LSOA_COUNT) * 10)));
}

function parsePostcodesIoResult(raw: Record<string, unknown>): PostcodeLocationInfo | null {
  const postcode = typeof raw.postcode === 'string' ? raw.postcode : '';
  const lon = typeof raw.longitude === 'number' ? raw.longitude : NaN;
  const lat = typeof raw.latitude === 'number' ? raw.latitude : NaN;
  if (!postcode || !Number.isFinite(lon) || !Number.isFinite(lat)) return null;

  const codes = (raw.codes ?? {}) as Record<string, unknown>;
  const imdRank =
    typeof raw.index_of_multiple_deprivation === 'number'
      ? raw.index_of_multiple_deprivation
      : undefined;

  return {
    postcode,
    lon,
    lat,
    adminDistrict: typeof raw.admin_district === 'string' ? raw.admin_district : undefined,
    adminDistrictCode:
      typeof codes.admin_district === 'string' ? codes.admin_district : undefined,
    lsoaName:
      typeof raw.lsoa21 === 'string'
        ? raw.lsoa21
        : typeof raw.lsoa === 'string'
          ? raw.lsoa
          : undefined,
    region: typeof raw.region === 'string' ? raw.region : undefined,
    ruralUrban:
      typeof raw.ruc21 === 'string'
        ? raw.ruc21
        : typeof raw.ruc11 === 'string'
          ? raw.ruc11
          : undefined,
    imdRank,
    imdDecile: imdRankToDecile(imdRank),
  };
}

/**
 * Reverse-geocodes a WGS84 [lon, lat] coordinate via postcodes.io, returning
 * postcode, Local Authority District, LSOA, and English IMD rank/decile.
 */
export async function reverseGeocodeLocation(
  lon: number,
  lat: number,
): Promise<PostcodeLocationInfo | null> {
  try {
    const res = await fetch(
      `https://api.postcodes.io/postcodes?lon=${encodeURIComponent(lon)}&lat=${encodeURIComponent(lat)}&limit=1`,
    );
    if (!res.ok) return null;
    const data = await res.json();
    const first = data?.result?.[0];
    return first ? parsePostcodesIoResult(first) : null;
  } catch {
    return null;
  }
}

export async function reverseGeocodePostcode(lon: number, lat: number): Promise<string | null> {
  const info = await reverseGeocodeLocation(lon, lat);
  return info?.postcode ?? null;
}

/**
 * Geocodes a UK postcode to WGS84 [lon, lat] + Local Authority / IMD metadata via postcodes.io.
 */
export async function geocodePostcode(postcode: string): Promise<PostcodeLocationInfo | null> {
  const cleaned = postcode.trim();
  if (!cleaned) return null;
  try {
    const res = await fetch(
      `https://api.postcodes.io/postcodes/${encodeURIComponent(cleaned)}`,
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.status === 200 && data?.result) {
      return parsePostcodesIoResult(data.result);
    }
    return null;
  } catch {
    return null;
  }
}

const districtHouseholdsCache = new Map<string, number | null>();

/**
 * Fetches exact ONS Census 2021 household count for a Local Authority District code
 * (e.g. "E06000014" for York) from the open ONS Nomis API (dataset NM_2062_1 / TS044).
 */
export async function fetchOnsDistrictHouseholds(
  adminDistrictCode: string,
): Promise<number | null> {
  const code = adminDistrictCode.trim();
  if (!/^[EWSN]\d{8}$/.test(code)) return null;
  if (districtHouseholdsCache.has(code)) {
    return districtHouseholdsCache.get(code) ?? null;
  }

  try {
    const url =
      `https://www.nomisweb.co.uk/api/v01/dataset/NM_2062_1.data.json` +
      `?geography=${encodeURIComponent(code)}&c2021_acctype_9=0&measures=20100&select=obs_value`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const val = data?.obs?.[0]?.obs_value?.value;
    const count = typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.round(val) : null;
    districtHouseholdsCache.set(code, count);
    return count;
  } catch {
    return null;
  }
}
