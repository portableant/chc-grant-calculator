import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import {
  AlertTriangle,
  Download,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import {
  HERITAGE_LAYERS,
  type HeritageContextFeature,
  type HeritageLayerCategory,
  getFeatureCenter,
} from '../services/historicEnglandEsri';

interface HeritageAssetMapProps {
  /** WGS84 [lon, lat] center for the selected asset or postcode */
  coordinates: [number, number] | null;
  selectedAssetName: string;
  selectedListEntry: string;
  selectedGradeLabel: string;
  selectedNgr?: string;
  /** Live Historic England Esri context features around the asset */
  contextFeatures: HeritageContextFeature[];
  /** Polygon or point feature for the selected asset (from Esri if found) */
  matchedAssetFeature: HeritageContextFeature | null;
  isLoadingContext: boolean;
  contextErrors: { layer: string; message: string }[];
  radiusMeters: number;
  onRadiusChange: (radius: number) => void;
  onRefreshContext: () => void;
  onSelectFeature: (feature: HeritageContextFeature) => void;
  onHeritageAtRiskDetected: boolean;
  conservationAreaName: string | null;
  onMapSnapshot?: (dataUrl: string) => void;
}

const DEFAULT_CENTER: [number, number] = [-1.45, 52.75];
const DEFAULT_ZOOM = 5.6;

const UNIQUE_LEGEND_CATEGORIES: { category: HeritageLayerCategory; color: string }[] = (() => {
  const seen = new Set<HeritageLayerCategory>();
  const list: { category: HeritageLayerCategory; color: string }[] = [];
  for (const layer of HERITAGE_LAYERS) {
    if (!seen.has(layer.category)) {
      seen.add(layer.category);
      list.push({ category: layer.category, color: layer.color });
    }
  }
  return list;
})();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getFeatureDisplayColor(feature: HeritageContextFeature): string {
  if (feature.properties._category === 'Listed Buildings') {
    const grade = feature.properties._grade.toUpperCase();
    if (grade === 'I') return '#9333ea';
    if (grade === 'II*') return '#ea580c';
    return '#d97706';
  }
  return feature.properties._color;
}

export function HeritageAssetMap({
  coordinates,
  selectedAssetName,
  selectedListEntry,
  selectedGradeLabel,
  selectedNgr,
  contextFeatures,
  matchedAssetFeature,
  isLoadingContext,
  contextErrors,
  radiusMeters,
  onRadiusChange,
  onRefreshContext,
  onSelectFeature,
  onHeritageAtRiskDetected,
  conservationAreaName,
  onMapSnapshot,
}: HeritageAssetMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const featuresByKeyRef = useRef<Map<string, HeritageContextFeature>>(new Map());
  const onSelectFeatureRef = useRef(onSelectFeature);
  onSelectFeatureRef.current = onSelectFeature;
  const onMapSnapshotRef = useRef(onMapSnapshot);
  onMapSnapshotRef.current = onMapSnapshot;

  const [mapReady, setMapReady] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [enabledCategories, setEnabledCategories] = useState<Set<HeritageLayerCategory>>(
    () => new Set(UNIQUE_LEGEND_CATEGORIES.map((c) => c.category)),
  );

  // Build visible GeoJSON FeatureCollections
  const { contextGeoJson, markerGeoJson, selectedGeoJson } = useMemo(() => {
    const lookup = new Map<string, HeritageContextFeature>();
    const filteredContext: HeritageContextFeature[] = [];
    const markerFeatures: Record<string, unknown>[] = [];

    for (let i = 0; i < contextFeatures.length; i++) {
      const feat = contextFeatures[i];
      if (!enabledCategories.has(feat.properties._category)) continue;
      const key = `${feat.properties._layerId}:${feat.properties._listEntry || i}`;
      const displayColor = getFeatureDisplayColor(feat);
      lookup.set(key, feat);

      const enrichedProps = {
        ...feat.properties,
        _popupKey: key,
        _displayColor: displayColor,
      };

      filteredContext.push({
        ...feat,
        properties: enrichedProps,
      });

      // Emit a clickable circle marker for every feature (except Conservation Areas which are large area polygons)
      if (feat.properties._category !== 'Conservation Areas') {
        const center = getFeatureCenter(feat.geometry);
        if (center) {
          markerFeatures.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: center },
            properties: enrichedProps,
          });
        }
      }
    }
    featuresByKeyRef.current = lookup;

    const selectedFeatures: Record<string, unknown>[] = [];
    if (matchedAssetFeature) {
      selectedFeatures.push({
        ...matchedAssetFeature,
        properties: {
          ...matchedAssetFeature.properties,
          _role: 'selected-asset',
        },
      });
      // Also add a centroid marker so tiny 2m Listed Building triangle footprints are always prominent
      const center = getFeatureCenter(matchedAssetFeature.geometry);
      if (center && matchedAssetFeature.geometry.type !== 'Point') {
        selectedFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: center },
          properties: {
            ...matchedAssetFeature.properties,
            _role: 'selected-asset',
          },
        });
      }
    } else if (coordinates) {
      selectedFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates },
        properties: {
          _role: 'selected-asset',
          _name: selectedAssetName || 'Selected Heritage Asset',
          _listEntry: selectedListEntry,
          _listingStatus: selectedGradeLabel,
          _ngr: selectedNgr ?? '',
        },
      });
    }

    return {
      contextGeoJson: {
        type: 'FeatureCollection' as const,
        features: filteredContext,
      },
      markerGeoJson: {
        type: 'FeatureCollection' as const,
        features: markerFeatures,
      },
      selectedGeoJson: {
        type: 'FeatureCollection' as const,
        features: selectedFeatures,
      },
    };
  }, [
    contextFeatures,
    enabledCategories,
    matchedAssetFeature,
    coordinates,
    selectedAssetName,
    selectedListEntry,
    selectedGradeLabel,
    selectedNgr,
  ]);

  // Initialise MapLibre GL instance
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Heritage data &copy; Historic England',
          },
        },
        layers: [{ id: 'osm-base', type: 'raster', source: 'osm' }],
      },
      center: coordinates ?? DEFAULT_CENTER,
      zoom: coordinates ? 16 : DEFAULT_ZOOM,
    });

    map.on('idle', () => {
      if (!onMapSnapshotRef.current) return;
      try {
        const dataUrl = map.getCanvas().toDataURL('image/png');
        if (dataUrl && dataUrl.length > 1000) {
          onMapSnapshotRef.current(dataUrl);
        }
      } catch {
        // Ignore tainted-canvas errors if OSM tile CORS headers are absent
      }
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    const popup = new maplibregl.Popup({ closeButton: true, closeOnClick: true, maxWidth: '300px' });
    popupRef.current = popup;

    map.on('load', () => {
      const empty = { type: 'FeatureCollection' as const, features: [] };

      map.addSource('he-context', { type: 'geojson', data: empty });
      map.addSource('he-context-markers', { type: 'geojson', data: empty });
      map.addSource('selected-asset', { type: 'geojson', data: empty });

      // 1. Polygon fills (Conservation Areas, Parks, Scheduled Monuments, Listed Building footprints)
      map.addLayer({
        id: 'he-context-fill',
        type: 'fill',
        source: 'he-context',
        filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
        paint: {
          'fill-color': ['get', '_displayColor'],
          'fill-opacity': [
            'case',
            ['==', ['get', '_category'], 'Conservation Areas'],
            0.14,
            0.3,
          ],
        },
      });

      // 2a. Dashed outlines for Conservation Areas (constant dasharray, valid in MapLibre)
      map.addLayer({
        id: 'he-conservation-line',
        type: 'line',
        source: 'he-context',
        filter: [
          'all',
          ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
          ['==', ['get', '_category'], 'Conservation Areas'],
        ],
        paint: {
          'line-color': '#0284c7',
          'line-width': 1.75,
          'line-dasharray': [4, 2],
        },
      });

      // 2b. Solid outlines for all other heritage polygons
      map.addLayer({
        id: 'he-context-line',
        type: 'line',
        source: 'he-context',
        filter: [
          'all',
          ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
          ['!=', ['get', '_category'], 'Conservation Areas'],
        ],
        paint: {
          'line-color': ['get', '_displayColor'],
          'line-width': 2,
        },
      });

      // 3. Centroid / point markers for Listed Buildings, Scheduled Monuments, Parks, HAR, etc.
      map.addLayer({
        id: 'he-context-points',
        type: 'circle',
        source: 'he-context-markers',
        paint: {
          'circle-radius': [
            'case',
            ['==', ['get', '_category'], 'Heritage at Risk'],
            7.5,
            ['==', ['get', '_category'], 'Listed Buildings'],
            6,
            5.5,
          ],
          'circle-color': ['get', '_displayColor'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.75,
        },
      });

      // 4. Selected heritage asset highlight (polygon or point)
      map.addLayer({
        id: 'selected-asset-fill',
        type: 'fill',
        source: 'selected-asset',
        filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
        paint: {
          'fill-color': '#991b1b',
          'fill-opacity': 0.32,
        },
      });

      map.addLayer({
        id: 'selected-asset-outline',
        type: 'line',
        source: 'selected-asset',
        filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
        paint: {
          'line-color': '#991b1b',
          'line-width': 3,
        },
      });

      map.addLayer({
        id: 'selected-asset-point',
        type: 'circle',
        source: 'selected-asset',
        filter: ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]],
        paint: {
          'circle-radius': 8.5,
          'circle-color': '#991b1b',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });

      const interactiveLayers = ['he-context-points', 'he-context-fill'];

      for (const layerId of interactiveLayers) {
        map.on('mouseenter', layerId, () => {
          map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', layerId, () => {
          map.getCanvas().style.cursor = '';
        });
      }

      // Single prioritized click handler so individual properties/markers always win
      // over underlying Conservation Area or World Heritage Site polygons
      const CATEGORY_CLICK_PRIORITY: Record<string, number> = {
        'Listed Buildings': 1,
        'Scheduled Monuments': 2,
        'Heritage at Risk': 3,
        'Registered Parks & Gardens': 4,
        'Registered Battlefields': 5,
        'World Heritage Sites': 6,
        'Conservation Areas': 7,
      };

      map.on('click', (e: maplibregl.MapMouseEvent) => {
        // 1. Check point markers first with a comfortable 5px click tolerance
        const pad = 5;
        const pointHits = map.queryRenderedFeatures(
          [
            [e.point.x - pad, e.point.y - pad],
            [e.point.x + pad, e.point.y + pad],
          ],
          { layers: ['he-context-points'] },
        );

        // 2. Fall back to polygon fills only if no individual marker was clicked
        const candidates =
          pointHits.length > 0
            ? pointHits
            : map.queryRenderedFeatures(e.point, { layers: ['he-context-fill'] });

        if (candidates.length === 0) return;

        // Pick the most specific heritage feature (e.g. Listed Building over Conservation Area)
        let bestFeat: HeritageContextFeature | null = null;
        let bestPriority = Infinity;
        for (const hit of candidates) {
          const popupKey = String(hit.properties?._popupKey ?? '');
          const resolved = featuresByKeyRef.current.get(popupKey);
          if (!resolved) continue;
          const prio = CATEGORY_CLICK_PRIORITY[resolved.properties._category] ?? 99;
          if (prio < bestPriority) {
            bestPriority = prio;
            bestFeat = resolved;
          }
        }

        if (!bestFeat) return;

        const p = bestFeat.properties;
        const canSelect =
          Boolean(p._listEntry) &&
          p._category !== 'Conservation Areas' &&
          p._category !== 'Heritage at Risk';

        const wrapper = document.createElement('div');
        wrapper.className = 'text-xs text-slate-800 space-y-1.5';
        wrapper.innerHTML = `
          <div class="font-semibold text-slate-900 leading-snug">${escapeHtml(p._name)}</div>
          <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span class="inline-block rounded-full px-2 py-0.5 font-medium text-white" style="background:${escapeHtml(getFeatureDisplayColor(bestFeat))}">${escapeHtml(p._grade ? `Grade ${p._grade}` : p._category)}</span>
            ${p._listEntry ? `<span class="text-slate-600">NHLE #${escapeHtml(p._listEntry)}</span>` : ''}
          </div>
          <div class="flex items-center gap-2 pt-1">
            ${
              canSelect
                ? `<button type="button" data-select-asset="true" class="rounded bg-amber-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-800">Use this asset</button>`
                : ''
            }
            <a href="${escapeHtml(p._hyperlink)}" target="_blank" rel="noreferrer" class="text-[11px] font-medium text-amber-800 underline hover:text-amber-950">NHLE record &nearr;</a>
          </div>
        `;

        const selectBtn = wrapper.querySelector('[data-select-asset]');
        if (selectBtn) {
          const selected = bestFeat;
          selectBtn.addEventListener('click', () => {
            onSelectFeatureRef.current(selected);
            popup.remove();
          });
        }

        popup.setLngLat(e.lngLat).setDOMContent(wrapper).addTo(map);
      });

      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      popup.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Sync GeoJSON data into MapLibre sources
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;

    const contextSource = map.getSource('he-context') as maplibregl.GeoJSONSource | undefined;
    if (contextSource) {
      contextSource.setData(contextGeoJson as unknown as GeoJSON.FeatureCollection);
    }

    const markerSource = map.getSource('he-context-markers') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (markerSource) {
      markerSource.setData(markerGeoJson as unknown as GeoJSON.FeatureCollection);
    }

    const selectedSource = map.getSource('selected-asset') as maplibregl.GeoJSONSource | undefined;
    if (selectedSource) {
      selectedSource.setData(selectedGeoJson as unknown as GeoJSON.FeatureCollection);
    }
  }, [mapReady, contextGeoJson, markerGeoJson, selectedGeoJson]);

  // Fly to selected coordinates when they change
  useEffect(() => {
    if (!mapReady || !mapRef.current || !coordinates) return;
    const map = mapRef.current;
    const targetCenter =
      (matchedAssetFeature ? getFeatureCenter(matchedAssetFeature.geometry) : null) ?? coordinates;
    map.flyTo({
      center: targetCenter,
      zoom: 16.2,
      duration: 750,
    });
  }, [mapReady, coordinates, matchedAssetFeature]);

  const toggleCategory = (category: HeritageLayerCategory) => {
    setEnabledCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const handleDownloadGeoJson = () => {
    const bundle = {
      type: 'FeatureCollection',
      features: [
        ...selectedGeoJson.features,
        ...contextFeatures.map((f) => ({
          ...f,
          properties: {
            ...f.properties,
            _role: 'heritage-context',
          },
        })),
      ],
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhle-${selectedListEntry || 'asset'}-context.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const categoryCounts = useMemo(() => {
    const counts = new Map<HeritageLayerCategory, number>();
    for (const f of contextFeatures) {
      counts.set(f.properties._category, (counts.get(f.properties._category) ?? 0) + 1);
    }
    return counts;
  }, [contextFeatures]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-heritage-700" aria-hidden="true" />
          <span className="text-xs font-bold text-slate-900">
            Heritage Context Map (NHLE GeoJSON + Historic England ArcGIS)
          </span>
          {isLoadingContext && (
            <span className="inline-flex items-center gap-1 rounded-full bg-heritage-100 px-2 py-0.5 text-[11px] font-medium text-heritage-800">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Querying Historic England…
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            Radius:
            <select
              value={radiusMeters}
              onChange={(e) => onRadiusChange(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-800"
            >
              <option value={100}>100 m</option>
              <option value={250}>250 m</option>
              <option value={500}>500 m</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setLegendOpen((o) => !o)}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Layers className="h-3 w-3" aria-hidden="true" />
            Layers
          </button>

          {coordinates && (
            <>
              <button
                type="button"
                onClick={onRefreshContext}
                disabled={isLoadingContext}
                title="Refresh live Historic England layers"
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isLoadingContext ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </button>

              <button
                type="button"
                onClick={handleDownloadGeoJson}
                title="Download GeoJSON bundle for QGIS or grant appendix"
                className="inline-flex items-center gap-1 rounded border border-heritage-700 bg-heritage-50 px-2 py-1 text-[11px] font-semibold text-heritage-800 hover:bg-heritage-100"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                GeoJSON
              </button>
            </>
          )}
        </div>
      </div>

      {/* Map Canvas + Floating Layer Key */}
      <div className="relative h-[340px] w-full bg-slate-100">
        <div ref={containerRef} className="h-full w-full" />

        {!coordinates && (
          <div className="pointer-events-none absolute inset-x-4 bottom-10 flex justify-center">
            <div className="rounded-lg border border-slate-200 bg-white/95 px-3.5 py-2 text-xs text-slate-700 shadow-md backdrop-blur-sm">
              Search an NHLE asset or enter a postcode above to plot its GeoJSON footprint and live
              Historic England constraints.
            </div>
          </div>
        )}

        {legendOpen && (
          <div className="absolute right-2.5 top-24 z-10 w-56 rounded-lg border border-slate-200 bg-white/95 p-2.5 text-xs shadow-lg backdrop-blur-sm">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Heritage Layers
              </span>
              <button
                type="button"
                onClick={() => setLegendOpen(false)}
                className="text-[11px] font-semibold text-heritage-700 hover:text-heritage-900"
              >
                Hide
              </button>
            </div>
            <div className="space-y-1">
              {UNIQUE_LEGEND_CATEGORIES.map(({ category, color }) => {
                const count = categoryCounts.get(category) ?? 0;
                return (
                  <label
                    key={category}
                    className="flex cursor-pointer items-center justify-between gap-1.5 rounded px-1 py-0.5 hover:bg-slate-50"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={enabledCategories.has(category)}
                        onChange={() => toggleCategory(category)}
                        className="h-3 w-3 rounded border-slate-300 text-heritage-700"
                      />
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white shadow-sm"
                        style={{ backgroundColor: color }}
                      />
                      <span className="truncate text-[11px] text-slate-700">{category}</span>
                    </span>
                    {count > 0 && (
                      <span className="text-[10px] font-semibold text-slate-500">{count}</span>
                    )}
                  </label>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-2 border-t border-slate-200 pt-1.5 text-[10px] text-slate-600">
              <span className="font-semibold">Grades:</span>
              <span className="inline-flex items-center gap-0.5">
                <span className="inline-block h-2 w-2 rounded-full bg-[#9333ea]" />I
              </span>
              <span className="inline-flex items-center gap-0.5">
                <span className="inline-block h-2 w-2 rounded-full bg-[#ea580c]" />II*
              </span>
              <span className="inline-flex items-center gap-0.5">
                <span className="inline-block h-2 w-2 rounded-full bg-[#d97706]" />II
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Live Context Summary Footer */}
      {coordinates && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              <strong>{contextFeatures.length}</strong> Historic England features within{' '}
              {radiusMeters} m (click any feature to inspect or select)
            </span>
            {conservationAreaName && (
              <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900">
                Conservation Area: {conservationAreaName}
              </span>
            )}
            {onHeritageAtRiskDetected && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-900">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Heritage at Risk 2026 entry detected
              </span>
            )}
          </div>
          {contextErrors.length > 0 && (
            <span className="text-amber-700" title={contextErrors.map((e) => `${e.layer}: ${e.message}`).join('\n')}>
              {contextErrors.length} live layer{contextErrors.length > 1 ? 's' : ''} unavailable (showing local GeoJSON)
            </span>
          )}
        </div>
      )}
    </div>
  );
}
