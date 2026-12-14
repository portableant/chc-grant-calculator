import type { ListingStatus } from '../engine/scbaEngine';
import { searchNhleFromEsri } from './historicEnglandEsri';

export interface NhleFeatureProperties {
  listEntry: string;
  name: string;
  grade: string;
  ngr: string;
  easting: number;
  northing: number;
}

export interface NhleGeoJsonFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: NhleFeatureProperties;
}

export interface NhleGeoJsonCollection {
  type: 'FeatureCollection';
  features: NhleGeoJsonFeature[];
}

export interface NhleAssetRecord {
  listEntry: string;
  name: string;
  grade: string;
  listingStatus: ListingStatus;
  ngr: string;
  easting: number;
  northing: number;
  /** WGS84 [longitude, latitude] */
  coordinates: [number, number];
  hyperlink: string;
}

export interface NhleSearchCandidate {
  listEntry: string;
  name: string;
  grade: string;
  listingStatus: ListingStatus;
  ngr: string;
}

interface IndexedEntry {
  listEntry: string;
  name: string;
  nameLower: string;
  grade: string;
  ngr: string;
  ngrLower: string;
}

const GRADE_RANK: Record<string, number> = {
  I: 0,
  'II*': 1,
  II: 2,
};

export function mapNhleGradeToListingStatus(grade: string): ListingStatus {
  const normalized = grade.trim().toUpperCase();
  if (normalized === 'I' || normalized === 'GRADE I') return 'Grade I';
  if (normalized === 'II*' || normalized === 'GRADE II*') return 'Grade II*';
  if (normalized === 'II' || normalized === 'GRADE II') return 'Grade II';
  if (normalized.includes('SCHEDULED')) return 'Scheduled Monument';
  return 'Locally Listed / Unlisted';
}

export function getNhleHyperlink(listEntry: string): string {
  return `https://historicengland.org.uk/listing/the-list/list-entry/${encodeURIComponent(listEntry.trim())}`;
}

export function featureToNhleRecord(feature: NhleGeoJsonFeature): NhleAssetRecord {
  const { listEntry, name, grade, ngr, easting, northing } = feature.properties;
  return {
    listEntry,
    name,
    grade,
    listingStatus: mapNhleGradeToListingStatus(grade),
    ngr,
    easting,
    northing,
    coordinates: feature.geometry.coordinates,
    hyperlink: getNhleHyperlink(listEntry),
  };
}

function getDataBaseUrl(): string {
  const base = import.meta.env.BASE_URL ?? './';
  return base.endsWith('/') ? `${base}data/nhle` : `${base}/data/nhle`;
}

// In-memory caches
const shardCache = new Map<string, Promise<Map<string, NhleGeoJsonFeature> | null>>();
let nameIndexPromise: Promise<IndexedEntry[]> | null = null;
let localNameIndexUnavailable = false;
let localIdShardsUnavailable = false;

function isHtmlResponse(res: Response): boolean {
  const ct = res.headers?.get?.('content-type') ?? '';
  return ct.toLowerCase().includes('text/html');
}

async function loadIdShard(prefix: string): Promise<Map<string, NhleGeoJsonFeature> | null> {
  if (localIdShardsUnavailable) return null;
  const existing = shardCache.get(prefix);
  if (existing) return existing;

  const loader = (async () => {
    const url = `${getDataBaseUrl()}/by-id/${encodeURIComponent(prefix)}.geojson`;
    const res = await fetch(url);
    if (res.status === 404 || isHtmlResponse(res)) {
      if (isHtmlResponse(res)) {
        localIdShardsUnavailable = true;
      }
      return null;
    }
    if (!res.ok) {
      throw new Error(`Failed to load NHLE GeoJSON shard ${prefix} (${res.status})`);
    }
    const collection = (await res.json()) as NhleGeoJsonCollection;
    if (!collection || !Array.isArray(collection.features)) {
      return null;
    }
    const map = new Map<string, NhleGeoJsonFeature>();
    for (const feature of collection.features) {
      map.set(feature.properties.listEntry, feature);
    }
    return map;
  })();

  shardCache.set(prefix, loader);
  try {
    return await loader;
  } catch (err) {
    shardCache.delete(prefix);
    throw err;
  }
}

async function loadNameIndex(): Promise<IndexedEntry[]> {
  if (localNameIndexUnavailable) {
    throw new Error('Local NHLE search index not deployed');
  }
  if (nameIndexPromise) return nameIndexPromise;

  nameIndexPromise = (async () => {
    const url = `${getDataBaseUrl()}/names.tsv`;
    const res = await fetch(url);
    if (res.status === 404 || isHtmlResponse(res)) {
      localNameIndexUnavailable = true;
      throw new Error(`Local NHLE search index unavailable (${res.status})`);
    }
    if (!res.ok) {
      throw new Error(`Failed to load NHLE search index (${res.status})`);
    }
    const text = await res.text();
    const lines = text.split('\n');
    const entries: IndexedEntry[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const listEntry = parts[0];
      const name = parts[1];
      const grade = parts[2];
      const ngr = parts[3] ?? '';
      entries.push({
        listEntry,
        name,
        nameLower: name.toLowerCase(),
        grade,
        ngr,
        ngrLower: ngr.toLowerCase(),
      });
    }
    if (entries.length === 0) {
      localNameIndexUnavailable = true;
      throw new Error('Local NHLE search index is empty');
    }
    return entries;
  })();

  try {
    return await nameIndexPromise;
  } catch (err) {
    nameIndexPromise = null;
    throw err;
  }
}

/**
 * Looks up a single NHLE asset by exact List Entry Number from its GeoJSON shard.
 */
export async function lookupNhleById(listEntry: string): Promise<NhleAssetRecord | null> {
  const cleaned = listEntry.trim();
  if (!/^\d{3,}$/.test(cleaned)) {
    return null;
  }
  const prefix = cleaned.slice(0, 3);
  let shard: Map<string, NhleGeoJsonFeature> | null;
  try {
    shard = await loadIdShard(prefix);
  } catch {
    return null;
  }
  if (!shard) return null;

  const feature = shard.get(cleaned);
  return feature ? featureToNhleRecord(feature) : null;
}

/**
 * Searches NHLE assets by List Entry Number (via GeoJSON shard) or by Name/NGR (via lazy search index).
 */
export async function searchNhleAssets(
  rawQuery: string,
  limit = 15,
): Promise<NhleSearchCandidate[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  // Fast path: purely numeric query of 3+ digits hits only the matching GeoJSON shard,
  // falling back to Historic England live Esri REST when local shards aren't deployed
  if (/^\d{3,}$/.test(query)) {
    const prefix = query.slice(0, 3);
    let shard: Map<string, NhleGeoJsonFeature> | null = null;
    try {
      shard = await loadIdShard(prefix);
    } catch {
      shard = null;
    }
    if (!shard) {
      return searchNhleFromEsri(query, limit);
    }

    const exact = shard.get(query);
    const matches: NhleSearchCandidate[] = [];
    if (exact) {
      matches.push({
        listEntry: exact.properties.listEntry,
        name: exact.properties.name,
        grade: exact.properties.grade,
        listingStatus: mapNhleGradeToListingStatus(exact.properties.grade),
        ngr: exact.properties.ngr,
      });
    }
    for (const [id, feature] of shard) {
      if (matches.length >= limit) break;
      if (id === query) continue;
      if (id.startsWith(query)) {
        matches.push({
          listEntry: id,
          name: feature.properties.name,
          grade: feature.properties.grade,
          listingStatus: mapNhleGradeToListingStatus(feature.properties.grade),
          ngr: feature.properties.ngr,
        });
      }
    }
    return matches;
  }

  // Name / NGR search across the lazy-loaded local index, falling back to live Esri REST if shards aren't deployed
  if (query.length < 3) return [];

  let index: IndexedEntry[];
  try {
    index = await loadNameIndex();
  } catch {
    return searchNhleFromEsri(query, limit);
  }
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return [];

  const queryLower = query.toLowerCase();
  const scored: { entry: IndexedEntry; score: number }[] = [];

  for (let i = 0; i < index.length; i++) {
    const entry = index[i];
    let allMatch = true;
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      if (
        !entry.nameLower.includes(tok) &&
        !entry.listEntry.startsWith(tok) &&
        !entry.ngrLower.includes(tok)
      ) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    // Lower score is better
    let score = (GRADE_RANK[entry.grade] ?? 3) * 10;
    if (entry.nameLower === queryLower) {
      score -= 100;
    } else if (entry.nameLower.startsWith(queryLower)) {
      score -= 40;
    } else if (entry.nameLower.includes(queryLower)) {
      score -= 20;
    }
    score += Math.min(entry.name.length / 20, 10);

    scored.push({ entry, score });
    // Cap candidate pool for sorting speed if a very generic term is typed
    if (scored.length >= 2500) break;
  }

  scored.sort((a, b) => a.score - b.score);

  return scored.slice(0, limit).map(({ entry }) => ({
    listEntry: entry.listEntry,
    name: entry.name,
    grade: entry.grade,
    listingStatus: mapNhleGradeToListingStatus(entry.grade),
    ngr: entry.ngr,
  }));
}

/** Visible for testing */
export function clearNhleLookupCache(): void {
  shardCache.clear();
  nameIndexPromise = null;
  localNameIndexUnavailable = false;
  localIdShardsUnavailable = false;
}
