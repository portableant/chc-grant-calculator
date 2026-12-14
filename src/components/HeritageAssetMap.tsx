import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import {
  AlertTriangle,
  Crosshair,
  Download,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react';
import {
  HERITAGE_LAYERS,
  type HeritageContextFeature,
  type HeritageLayerCategory,
  getFeatureCenter,
} from '../services/historicEnglandEsri';
import { Tooltip } from './Tooltip';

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
/** UK bounding box [west, south] to [east, north] to prevent zooming/panning outside the UK */
const UK_MAX_BOUNDS: [[number, number], [number, number]] = [
  [-8.8, 49.5],
  [2.2, 61.0],
];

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
  const mapCardRef = useRef<HTMLDivElement>(null);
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const layersBtnRef = useRef<HTMLButtonElement>(null);
  const closeLayersBtnRef = useRef<HTMLButtonElement>(null);
  const [enabledCategories, setEnabledCategories] = useState<Set<HeritageLayerCategory>>(
    () => new Set(UNIQUE_LEGEND_CATEGORIES.map((c) => c.category)),
  );

  // Sync fullscreen state & resize MapLibre canvas on enter/exit
  useEffect(() => {
    const handleFsChange = () => {
      const active = document.fullscreenElement === mapCardRef.current;
      setIsFullscreen(active);
      window.requestAnimationFrame(() => {
        mapRef.current?.resize();
      });
      setLiveStatus(active ? 'Map entered fullscreen mode.' : 'Map exited fullscreen mode.');
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Manage focus & Escape dismissal for the Layers panel (WCAG 2.1.1 / 2.4.3)
  useEffect(() => {
    if (!legendOpen) return;
    closeLayersBtnRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLegendOpen(false);
        layersBtnRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [legendOpen]);

  // Announce completed context loads politely without spamming during drags
  useEffect(() => {
    if (isLoadingContext || !coordinates) return;
    const parts = [`Loaded ${contextFeatures.length} Historic England features within ${radiusMeters} metres.`];
    if (conservationAreaName) parts.push(`Inside ${conservationAreaName} Conservation Area.`);
    if (onHeritageAtRiskDetected) parts.push('Heritage at Risk 2026 entry detected.');
    setLiveStatus(parts.join(' '));
  }, [isLoadingContext, contextFeatures.length, radiusMeters, conservationAreaName, onHeritageAtRiskDetected, coordinates]);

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
            tiles: [
              'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
              'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
              'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
              'https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
            ],
            tileSize: 256,
            maxzoom: 19,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a> | Heritage data &copy; Historic England',
          },
        },
        layers: [{ id: 'osm-base', type: 'raster', source: 'osm' }],
      },
      center: coordinates ?? DEFAULT_CENTER,
      zoom: coordinates ? 16 : DEFAULT_ZOOM,
      minZoom: 5,
      maxZoom: 19,
      maxBounds: UK_MAX_BOUNDS,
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
      const turningOff = next.has(category);
      if (turningOff) {
        next.delete(category);
      } else {
        next.add(category);
      }
      setLiveStatus(`${category} layer ${turningOff ? 'hidden' : 'shown'}.`);
      return next;
    });
  };

  const closeLayersPanel = () => {
    setLegendOpen(false);
    layersBtnRef.current?.focus();
  };

  const handleRecentre = () => {
    if (!mapRef.current) return;
    const targetCenter =
      (matchedAssetFeature ? getFeatureCenter(matchedAssetFeature.geometry) : null) ??
      coordinates;
    if (targetCenter) {
      mapRef.current.flyTo({ center: targetCenter, zoom: 16.2, duration: 600 });
      setLiveStatus('Map recentred on selected heritage asset.');
    } else {
      mapRef.current.flyTo({ center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, duration: 600 });
      setLiveStatus('Map recentred on UK view.');
    }
  };

  const handleToggleFullscreen = async () => {
    const el = mapCardRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked by browser permissions
    }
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
    <div
      ref={mapCardRef}
      className={`overflow-hidden border border-slate-200 bg-white shadow-sm ${
        isFullscreen ? 'flex h-screen w-screen flex-col rounded-none' : 'rounded-xl'
      }`}
    >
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
          <label className="inline-flex min-h-[28px] items-center gap-1.5 text-xs font-medium text-slate-700">
            Radius:
            <select
              aria-label="Heritage context search radius"
              value={radiusMeters}
              onChange={(e) => {
                const nextRadius = Number(e.target.value);
                onRadiusChange(nextRadius);
                setLiveStatus(`Context search radius set to ${nextRadius} metres.`);
              }}
              className="min-h-[28px] rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
            >
              <option value={100}>100 m</option>
              <option value={250}>250 m</option>
              <option value={500}>500 m</option>
            </select>
          </label>

          <button
            ref={layersBtnRef}
            type="button"
            aria-expanded={legendOpen}
            aria-controls="heritage-layers-panel"
            onClick={() => setLegendOpen((o) => !o)}
            className="inline-flex min-h-[28px] items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Layers
          </button>

          <Tooltip
            content={coordinates ? 'Recentre map on selected asset' : 'Recentre map on UK'}
            position="bottom"
          >
            <button
              type="button"
              onClick={handleRecentre}
              className="inline-flex min-h-[28px] items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              Recentre
            </button>
          </Tooltip>

          <Tooltip
            content={isFullscreen ? 'Exit fullscreen map' : 'Open map in fullscreen'}
            position="bottom"
          >
            <button
              type="button"
              aria-pressed={isFullscreen}
              onClick={() => void handleToggleFullscreen()}
              className="inline-flex min-h-[28px] items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isFullscreen ? 'Exit' : 'Fullscreen'}
            </button>
          </Tooltip>

          {coordinates && (
            <>
              <Tooltip content="Refresh live Historic England ArcGIS layers" position="bottom">
                <button
                  type="button"
                  onClick={onRefreshContext}
                  disabled={isLoadingContext}
                  className="inline-flex min-h-[28px] items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingContext ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  Refresh
                </button>
              </Tooltip>

              <Tooltip content="Download GeoJSON bundle for QGIS or grant appendix" position="bottom">
                <button
                  type="button"
                  onClick={handleDownloadGeoJson}
                  className="inline-flex min-h-[28px] items-center gap-1.5 rounded border border-heritage-700 bg-heritage-50 px-2.5 py-1 text-xs font-semibold text-heritage-800 hover:bg-heritage-100"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  GeoJSON
                </button>
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {/* Polite live region for map status & layer toggle announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      {/* Map Canvas + Floating Layer Key */}
      <div
        role="region"
        aria-label="Interactive heritage context map"
        className={`relative w-full bg-slate-100 ${isFullscreen ? 'min-h-0 flex-1' : 'h-[340px]'}`}
      >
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
          <div
            id="heritage-layers-panel"
            role="region"
            aria-label="Heritage map layers"
            className="absolute right-2.5 top-24 z-10 w-60 rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-sm"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                Heritage Layers
              </span>
              <button
                ref={closeLayersBtnRef}
                type="button"
                onClick={closeLayersPanel}
                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded px-2 text-xs font-semibold text-heritage-800 hover:bg-heritage-50 hover:text-heritage-950"
              >
                Hide
              </button>
            </div>
            <div className="space-y-0.5">
              {UNIQUE_LEGEND_CATEGORIES.map(({ category, color }) => {
                const count = categoryCounts.get(category) ?? 0;
                return (
                  <label
                    key={category}
                    className="flex min-h-[28px] cursor-pointer items-center justify-between gap-1.5 rounded px-1.5 py-1 hover:bg-slate-50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={enabledCategories.has(category)}
                        onChange={() => toggleCategory(category)}
                        className="h-4 w-4 rounded border-slate-400 text-heritage-700"
                      />
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white shadow-sm"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-xs text-slate-800">{category}</span>
                    </span>
                    {count > 0 && (
                      <span className="text-[11px] font-semibold text-slate-600">{count}</span>
                    )}
                  </label>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-2 border-t border-slate-200 pt-1.5 text-[11px] text-slate-700">
              <span className="font-semibold">Grades:</span>
              <span className="inline-flex items-center gap-0.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#9333ea]" aria-hidden="true" />I
              </span>
              <span className="inline-flex items-center gap-0.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#ea580c]" aria-hidden="true" />II*
              </span>
              <span className="inline-flex items-center gap-0.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#d97706]" aria-hidden="true" />II
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Live Context Summary Footer */}
      {coordinates && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2 text-xs text-slate-700">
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
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Heritage at Risk 2026 entry detected
              </span>
            )}
          </div>
          {contextErrors.length > 0 && (
            <Tooltip
              content={contextErrors.map((e) => `${e.layer}: ${e.message}`).join(' • ')}
              position="top"
            >
              <button
                type="button"
                className="min-h-[28px] rounded px-1.5 text-xs font-medium text-amber-800 underline hover:bg-amber-50"
              >
                {contextErrors.length} live layer{contextErrors.length > 1 ? 's' : ''} unavailable
                (showing local GeoJSON)
              </button>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
}
