#!/usr/bin/env node
/**
 * Converts Historic England NHLE.csv (British National Grid OSGB36 Easting/Northing)
 * into RFC 7946 GeoJSON (WGS84 [lon, lat]) sharded by ListEntry prefix for fast
 * 100% client-side lookups, plus a compact TSV search index for name/NGR search.
 *
 * Usage:
 *   node scripts/convert-nhle.mjs
 *   node scripts/convert-nhle.mjs --single          # also emit monolithic NHLE.geojson
 *   node scripts/convert-nhle.mjs --input path.csv --out-dir public/data/nhle
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// OSGB36 (Airy 1830 / EPSG:27700) -> WGS84 (GRS80 / EPSG:4326) conversion
// Accurate to ~3-5m across Great Britain using 7-parameter Helmert transform.
// ---------------------------------------------------------------------------

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// Airy 1830 ellipsoid
const AIRY_A = 6377563.396;
const AIRY_B = 6356256.909;
const AIRY_E2 = 1 - (AIRY_B * AIRY_B) / (AIRY_A * AIRY_A);

// National Grid projection constants
const F0 = 0.9996012717;
const LAT0 = 49 * DEG_TO_RAD;
const LON0 = -2 * DEG_TO_RAD;
const N0 = -100000;
const E0 = 400000;
const N_ELLIP = (AIRY_A - AIRY_B) / (AIRY_A + AIRY_B);
const N2 = N_ELLIP * N_ELLIP;
const N3 = N2 * N_ELLIP;

// WGS84 ellipsoid
const WGS84_A = 6378137.0;
const WGS84_B = 6356752.314245;
const WGS84_E2 = 1 - (WGS84_B * WGS84_B) / (WGS84_A * WGS84_A);

// Helmert parameters: OSGB36 -> WGS84
const TX = 446.448;
const TY = -125.157;
const TZ = 542.06;
const S = -20.4894e-6;
const RX = (0.1502 / 3600) * DEG_TO_RAD;
const RY = (0.247 / 3600) * DEG_TO_RAD;
const RZ = (0.8421 / 3600) * DEG_TO_RAD;

/**
 * Converts British National Grid (Easting, Northing) to WGS84 [longitude, latitude].
 * @param {number} E Easting in metres
 * @param {number} N Northing in metres
 * @returns {[number, number]} [longitude, latitude] rounded to 6 decimal places
 */
export function osgbToWgs84(E, N) {
  let lat = LAT0;
  let M = 0;

  // Iteratively compute latitude of footpoint
  do {
    lat = (N - N0 - M) / (AIRY_A * F0) + lat;
    const Ma = (1 + N_ELLIP + (5 / 4) * N2 + (5 / 4) * N3) * (lat - LAT0);
    const Mb =
      (3 * N_ELLIP + 3 * N2 + (21 / 8) * N3) * Math.sin(lat - LAT0) * Math.cos(lat + LAT0);
    const Mc =
      ((15 / 8) * N2 + (15 / 8) * N3) * Math.sin(2 * (lat - LAT0)) * Math.cos(2 * (lat + LAT0));
    const Md = (35 / 24) * N3 * Math.sin(3 * (lat - LAT0)) * Math.cos(3 * (lat + LAT0));
    M = AIRY_B * F0 * (Ma - Mb + Mc - Md);
  } while (Math.abs(N - N0 - M) >= 0.00001);

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const tanLat = Math.tan(lat);
  const tan2 = tanLat * tanLat;
  const tan4 = tan2 * tan2;
  const tan6 = tan4 * tan2;

  const nu = (AIRY_A * F0) / Math.sqrt(1 - AIRY_E2 * sinLat * sinLat);
  const rho = (AIRY_A * F0 * (1 - AIRY_E2)) / Math.pow(1 - AIRY_E2 * sinLat * sinLat, 1.5);
  const eta2 = nu / rho - 1;

  const secLat = 1 / cosLat;
  const VII = tanLat / (2 * rho * nu);
  const VIII = (tanLat / (24 * rho * Math.pow(nu, 3))) * (5 + 3 * tan2 + eta2 - 9 * tan2 * eta2);
  const IX = (tanLat / (720 * rho * Math.pow(nu, 5))) * (61 + 90 * tan2 + 45 * tan4);
  const X = secLat / nu;
  const XI = (secLat / (6 * Math.pow(nu, 3))) * (nu / rho + 2 * tan2);
  const XII = (secLat / (120 * Math.pow(nu, 5))) * (5 + 28 * tan2 + 24 * tan4);
  const XIIA =
    (secLat / (5040 * Math.pow(nu, 7))) * (61 + 662 * tan2 + 1320 * tan4 + 720 * tan6);

  const dE = E - E0;
  const dE2 = dE * dE;
  const dE3 = dE2 * dE;
  const dE4 = dE2 * dE2;
  const dE5 = dE4 * dE;
  const dE6 = dE4 * dE2;
  const dE7 = dE6 * dE;

  const latOsgb = lat - VII * dE2 + VIII * dE4 - IX * dE6;
  const lonOsgb = LON0 + X * dE - XI * dE3 + XII * dE5 - XIIA * dE7;

  // Convert OSGB36 geodetic -> 3D Cartesian (Airy 1830)
  const sinPhi = Math.sin(latOsgb);
  const cosPhi = Math.cos(latOsgb);
  const sinLam = Math.sin(lonOsgb);
  const cosLam = Math.cos(lonOsgb);
  const v1 = AIRY_A / Math.sqrt(1 - AIRY_E2 * sinPhi * sinPhi);

  const x1 = v1 * cosPhi * cosLam;
  const y1 = v1 * cosPhi * sinLam;
  const z1 = (1 - AIRY_E2) * v1 * sinPhi;

  // 7-parameter Helmert transformation -> WGS84 Cartesian
  const sf = 1 + S;
  const x2 = TX + sf * x1 - RZ * y1 + RY * z1;
  const y2 = TY + RZ * x1 + sf * y1 - RX * z1;
  const z2 = TZ - RY * x1 + RX * y1 + sf * z1;

  // Convert WGS84 Cartesian -> geodetic (WGS84)
  const p = Math.sqrt(x2 * x2 + y2 * y2);
  let phi = Math.atan2(z2, p * (1 - WGS84_E2));
  let phiPrev = 0;
  while (Math.abs(phi - phiPrev) > 1e-12) {
    phiPrev = phi;
    const sinP = Math.sin(phi);
    const v2 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinP * sinP);
    phi = Math.atan2(z2 + WGS84_E2 * v2 * sinP, p);
  }
  const lam = Math.atan2(y2, x2);

  const lonDeg = Math.round(lam * RAD_TO_DEG * 1e6) / 1e6;
  const latDeg = Math.round(phi * RAD_TO_DEG * 1e6) / 1e6;
  return [lonDeg, latDeg];
}

// ---------------------------------------------------------------------------
// Streaming RFC 4180 CSV parser (handles quoted fields with embedded newlines)
// ---------------------------------------------------------------------------

/**
 * Streams rows from a CSV file, calling onRow(fields[]) for each record.
 * @param {string} filePath
 * @param {(fields: string[], rowIndex: number) => void} onRow
 */
async function parseCsvFile(filePath, onRow) {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 256 * 1024 });

  let fields = [];
  let current = '';
  let inQuotes = false;
  let justClosedQuote = false;
  let isFirstChunk = true;
  let rowIndex = 0;

  for await (let chunk of stream) {
    if (isFirstChunk) {
      isFirstChunk = false;
      if (chunk.charCodeAt(0) === 0xfeff) {
        chunk = chunk.slice(1);
      }
    }

    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];

      if (inQuotes) {
        if (ch === '"') {
          inQuotes = false;
          justClosedQuote = true;
        } else {
          current += ch;
        }
      } else if (justClosedQuote) {
        justClosedQuote = false;
        if (ch === '"') {
          // Escaped quote "" inside quoted field
          current += '"';
          inQuotes = true;
        } else if (ch === ',') {
          fields.push(current);
          current = '';
        } else if (ch === '\n') {
          fields.push(current);
          onRow(fields, rowIndex++);
          fields = [];
          current = '';
        } else if (ch === '\r') {
          // Wait for optional \n; finalize row now
          fields.push(current);
          onRow(fields, rowIndex++);
          fields = [];
          current = '';
          if (chunk[i + 1] === '\n') i++;
        } else {
          current += ch;
        }
      } else {
        if (ch === '"' && current.length === 0) {
          inQuotes = true;
        } else if (ch === ',') {
          fields.push(current);
          current = '';
        } else if (ch === '\n') {
          if (fields.length > 0 || current.length > 0) {
            fields.push(current);
            onRow(fields, rowIndex++);
            fields = [];
            current = '';
          }
        } else if (ch === '\r') {
          if (fields.length > 0 || current.length > 0) {
            fields.push(current);
            onRow(fields, rowIndex++);
            fields = [];
            current = '';
          }
          if (chunk[i + 1] === '\n') i++;
        } else {
          current += ch;
        }
      }
    }
  }

  if (fields.length > 0 || current.length > 0) {
    fields.push(current);
    onRow(fields, rowIndex++);
  }
}

function cleanText(str) {
  return (str ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Main CLI
// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  let inputPath = path.join(ROOT_DIR, 'NHLE.csv');
  let outDir = path.join(ROOT_DIR, 'public', 'data', 'nhle');
  let emitSingle = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--input' && args[i + 1]) {
      inputPath = path.resolve(args[++i]);
    } else if (args[i] === '--out-dir' && args[i + 1]) {
      outDir = path.resolve(args[++i]);
    } else if (args[i] === '--single') {
      emitSingle = true;
    }
  }

  if (!fs.existsSync(inputPath)) {
    console.error(`Error: Input CSV not found at ${inputPath}`);
    process.exit(1);
  }

  const byIdDir = path.join(outDir, 'by-id');
  fs.mkdirSync(byIdDir, { recursive: true });

  // Clean existing shards
  for (const file of fs.readdirSync(byIdDir)) {
    if (file.endsWith('.geojson')) {
      fs.unlinkSync(path.join(byIdDir, file));
    }
  }

  const t0 = Date.now();
  console.log(`Reading ${inputPath}...`);

  /** @type {Map<string, string[]>} */
  const shards = new Map();
  const nameIndexLines = [];

  let singleStream = null;
  let singleFirst = true;
  const singlePath = path.join(ROOT_DIR, 'NHLE.geojson');
  if (emitSingle) {
    singleStream = fs.createWriteStream(singlePath, { encoding: 'utf8' });
    singleStream.write('{"type":"FeatureCollection","features":[\n');
  }

  let headers = null;
  let colListEntry = -1;
  let colName = -1;
  let colGrade = -1;
  let colNgr = -1;
  let colEasting = -1;
  let colNorthing = -1;

  let totalAssets = 0;
  let skipped = 0;
  const gradeCounts = {};

  await parseCsvFile(inputPath, (row, idx) => {
    if (idx === 0) {
      headers = row.map((h) => h.trim());
      colListEntry = headers.indexOf('ListEntry');
      colName = headers.indexOf('Name');
      colGrade = headers.indexOf('Grade');
      colNgr = headers.indexOf('NGR');
      colEasting = headers.indexOf('Easting');
      colNorthing = headers.indexOf('Northing');

      if (colListEntry === -1 || colName === -1 || colEasting === -1 || colNorthing === -1) {
        throw new Error(`Unexpected CSV headers: ${headers.join(', ')}`);
      }
      return;
    }

    const listEntry = cleanText(row[colListEntry]);
    const name = cleanText(row[colName]);
    const grade = colGrade >= 0 ? cleanText(row[colGrade]) : '';
    const ngr = colNgr >= 0 ? cleanText(row[colNgr]) : '';
    const easting = Number(row[colEasting]);
    const northing = Number(row[colNorthing]);

    if (!listEntry || !name || !Number.isFinite(easting) || !Number.isFinite(northing)) {
      skipped++;
      return;
    }

    const [lon, lat] = osgbToWgs84(easting, northing);

    const feature = {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [lon, lat],
      },
      properties: {
        listEntry,
        name,
        grade,
        ngr,
        easting,
        northing,
      },
    };

    const featureJson = JSON.stringify(feature);
    const prefix = listEntry.slice(0, 3);
    let bucket = shards.get(prefix);
    if (!bucket) {
      bucket = [];
      shards.set(prefix, bucket);
    }
    bucket.push(featureJson);

    nameIndexLines.push(`${listEntry}\t${name}\t${grade}\t${ngr}`);

    if (singleStream) {
      singleStream.write((singleFirst ? '' : ',\n') + featureJson);
      singleFirst = false;
    }

    totalAssets++;
    gradeCounts[grade] = (gradeCounts[grade] ?? 0) + 1;
  });

  if (singleStream) {
    singleStream.write('\n]}\n');
    await new Promise((resolve, reject) => {
      singleStream.end(resolve);
      singleStream.on('error', reject);
    });
    console.log(`Wrote monolithic GeoJSON: ${singlePath}`);
  }

  // Write sharded GeoJSON files
  const sortedPrefixes = [...shards.keys()].sort();
  let totalShardBytes = 0;
  for (const prefix of sortedPrefixes) {
    const features = shards.get(prefix);
    const content = `{"type":"FeatureCollection","features":[${features.join(',')}]}`;
    const shardPath = path.join(byIdDir, `${prefix}.geojson`);
    fs.writeFileSync(shardPath, content, 'utf8');
    totalShardBytes += Buffer.byteLength(content, 'utf8');
  }

  // Write compact TSV search index
  const namesPath = path.join(outDir, 'names.tsv');
  const namesContent = nameIndexLines.join('\n');
  fs.writeFileSync(namesPath, namesContent, 'utf8');

  // Write manifest
  const manifest = {
    source: path.basename(inputPath),
    generatedAt: new Date().toISOString(),
    totalAssets,
    skipped,
    gradeCounts,
    idShardPrefixLength: 3,
    idShardPrefixes: sortedPrefixes,
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(
    `Converted ${totalAssets.toLocaleString()} NHLE records into ${sortedPrefixes.length} GeoJSON shards ` +
      `(${(totalShardBytes / 1024 / 1024).toFixed(1)} MB) + search index ` +
      `(${(Buffer.byteLength(namesContent, 'utf8') / 1024 / 1024).toFixed(1)} MB) in ${elapsed}s.`,
  );
  if (skipped > 0) {
    console.log(`Skipped ${skipped} incomplete rows.`);
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
