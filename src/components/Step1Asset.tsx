import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  MapPin,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { suggestArchetypeFromNhle } from '../data/archetypeSuggester';
import { GDP_DEFLATORS, type DeflatorYear } from '../data/gdpDeflators';
import {
  DEFAULT_CUSTOM_ARCHETYPE,
  PROXY_STUDIES,
  type AssetArchetypeId,
  type CustomArchetypeConfig,
} from '../data/proxyStudies';
import type { ListingStatus, ScbaInput, SpatialContext } from '../engine/scbaEngine';
import {
  type HeritageContextFeature,
  type PostcodeLocationInfo,
  fetchOnsDistrictHouseholds,
  geocodePostcode,
  getFeatureCenter,
  lookupNhleFromEsri,
  queryHistoricEnglandContext,
  reverseGeocodeLocation,
} from '../services/historicEnglandEsri';
import {
  type NhleAssetRecord,
  type NhleSearchCandidate,
  lookupNhleById,
  searchNhleAssets,
} from '../services/nhleLookup';
import { Tooltip } from './Tooltip';

const HeritageAssetMap = lazy(() =>
  import('./HeritageAssetMap').then((m) => ({ default: m.HeritageAssetMap })),
);

const LISTING_OPTIONS: readonly ListingStatus[] = [
  'Grade I',
  'Grade II*',
  'Grade II',
  'Scheduled Monument',
  'Locally Listed / Unlisted',
];

interface Step1AssetProps {
  input: ScbaInput;
  onChange: (patch: Partial<ScbaInput>) => void;
  onMapSnapshot?: (dataUrl: string) => void;
  /** When provided from a CHC seed handoff, automatically triggers NHLE lookup once. */
  autoLookupNhleId?: string;
  /** When provided from a CHC seed handoff without an NHLE ID, automatically geocodes postcode once. */
  autoLookupPostcode?: string;
}

export function Step1Asset({
  input,
  onChange,
  onMapSnapshot,
  autoLookupNhleId,
  autoLookupPostcode,
}: Step1AssetProps) {
  const hasSecondary = input.secondaryArchetypeId !== null;
  const nhleUrl = input.nhleNumber.trim()
    ? `https://historicengland.org.uk/listing/the-list/list-entry/${encodeURIComponent(input.nhleNumber.trim())}`
    : 'https://historicengland.org.uk/listing/the-list/';

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NhleSearchCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLookingUpId, setIsLookingUpId] = useState(false);
  const [isLocatingPostcode, setIsLocatingPostcode] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeOptionIdx, setActiveOptionIdx] = useState(-1);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [matchedRecord, setMatchedRecord] = useState<NhleAssetRecord | null>(null);

  // Live Historic England Esri map context state
  const [radiusMeters, setRadiusMeters] = useState(250);
  const [contextFeatures, setContextFeatures] = useState<HeritageContextFeature[]>([]);
  const [matchedAssetFeature, setMatchedAssetFeature] = useState<HeritageContextFeature | null>(
    null,
  );
  const [isLoadingContext, setIsLoadingContext] = useState(false);
  const [contextErrors, setContextErrors] = useState<{ layer: string; message: string }[]>([]);
  const [harDetected, setHarDetected] = useState(false);
  const [conservationAreaName, setConservationAreaName] = useState<string | null>(null);
  const [contextVersion, setContextVersion] = useState(0);
  const [dismissedNearbyNhle, setDismissedNearbyNhle] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const archetypesSectionRef = useRef<HTMLElement>(null);
  const lastAutoLookupRef = useRef<string | null>(null);
  const lastAutoPostcodeRef = useRef<string | null>(null);

  const activeCoords = matchedRecord?.coordinates ?? input.nhleCoordinates ?? null;
  const activeNgr = matchedRecord?.ngr ?? input.nhleNgr;
  const spatialContextRef = useRef<SpatialContext | undefined>(input.spatialContext);
  spatialContextRef.current = input.spatialContext;

  const mergeSpatialContext = useCallback(
    (patch: Partial<SpatialContext>, extraInputPatch: Partial<ScbaInput> = {}) => {
      onChange({
        ...extraInputPatch,
        spatialContext: {
          ...(spatialContextRef.current ?? {}),
          ...patch,
        },
      });
    },
    [onChange],
  );

  const enrichLocationSocioeconomics = useCallback(
    (info: PostcodeLocationInfo) => {
      mergeSpatialContext(
        {
          adminDistrict: info.adminDistrict,
          adminDistrictCode: info.adminDistrictCode,
          lsoaName: info.lsoaName,
          region: info.region,
          ruralUrban: info.ruralUrban,
          imdRank: info.imdRank,
          imdDecile: info.imdDecile,
        },
        { postcode: info.postcode },
      );

      if (info.adminDistrictCode) {
        void fetchOnsDistrictHouseholds(info.adminDistrictCode).then((hh) => {
          if (hh) {
            mergeSpatialContext({ districtHouseholds: hh });
          }
        });
      }
    },
    [mergeSpatialContext],
  );

  const archetypeSuggestion = useMemo(
    () =>
      suggestArchetypeFromNhle(
        input.assetName,
        matchedAssetFeature?.properties._category ?? input.listingStatus,
      ),
    [input.assetName, input.listingStatus, matchedAssetFeature],
  );

  // Close suggestions dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced search against NHLE GeoJSON shards / search index
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSearchResults([]);
      setIsSearching(false);
      setLookupError(null);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    setLookupError(null);

    const timer = window.setTimeout(async () => {
      try {
        const results = await searchNhleAssets(trimmed, 12);
        if (!cancelled) {
          setSearchResults(results);
          setActiveOptionIdx(-1);
          setDropdownOpen(true);
        }
      } catch (err) {
        if (!cancelled) {
          setLookupError(
            err instanceof Error ? err.message : 'Unable to query NHLE dataset.',
          );
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) {
          setIsSearching(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  // Query Historic England Esri REST endpoints whenever coordinates or radius change
  useEffect(() => {
    if (!activeCoords) return;
    setDismissedNearbyNhle(false);
    let cancelled = false;
    setIsLoadingContext(true);

    queryHistoricEnglandContext(activeCoords[0], activeCoords[1], {
      radiusMeters,
      selectedListEntry: input.nhleNumber,
    })
      .then((res) => {
        if (cancelled) return;
        setContextFeatures(res.features);
        setMatchedAssetFeature(res.matchedAssetFeature);
        setContextErrors(res.errors);
        setHarDetected(res.onHeritageAtRisk);
        setConservationAreaName(res.conservationAreaName);

        const breakdown: Record<string, number> = {};
        for (const f of res.features) {
          const cat = f.properties._category;
          breakdown[cat] = (breakdown[cat] ?? 0) + 1;
        }
        const nearbyDesignatedCount = res.features.filter(
          (f) =>
            f.properties._category !== 'Conservation Areas' &&
            f.properties._category !== 'Heritage at Risk',
        ).length;

        mergeSpatialContext(
          {
            conservationAreaName: res.conservationAreaName ?? undefined,
            nearbyDesignatedCount,
            nearbyBreakdown: breakdown,
            contextRadiusMeters: radiusMeters,
            heritageAtRiskDetected: res.onHeritageAtRisk,
          },
          res.onHeritageAtRisk && !input.onHeritageAtRiskRegister
            ? { onHeritageAtRiskRegister: true }
            : {},
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setContextErrors([
          {
            layer: 'Historic England',
            message: err instanceof Error ? err.message : 'Unable to reach ArcGIS REST service',
          },
        ]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingContext(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCoords?.[0], activeCoords?.[1], radiusMeters, input.nhleNumber, contextVersion]);

  const applyNhleRecord = useCallback(
    (record: NhleAssetRecord) => {
      setMatchedRecord(record);
      setLookupError(null);
      setDropdownOpen(false);
      setSearchQuery('');
      onChange({
        assetName: record.name,
        nhleNumber: record.listEntry,
        listingStatus: record.listingStatus,
        nhleNgr: record.ngr,
        nhleCoordinates: record.coordinates,
      });

      // Quietly enrich postcode, Local Authority, IMD decile & ONS Census 2021 households
      void reverseGeocodeLocation(record.coordinates[0], record.coordinates[1]).then((info) => {
        if (info) enrichLocationSocioeconomics(info);
      });
    },
    [onChange, enrichLocationSocioeconomics],
  );

  const resolveAndApplyById = useCallback(
    async (listEntry: string): Promise<boolean> => {
      const cleaned = listEntry.trim();
      if (!cleaned) return false;

      // 1. Instant lookup from local NHLE.csv GeoJSON shard (when available)
      const localRecord = await lookupNhleById(cleaned);
      if (localRecord) {
        applyNhleRecord(localRecord);
        return true;
      }

      // 2. Live fallback to Historic England Esri REST (works on GitHub Pages without local shards
      //    and covers Scheduled Monuments, Parks & Gardens, and Battlefields)
      const esriFeature = await lookupNhleFromEsri(cleaned);
      if (esriFeature) {
        const center = getFeatureCenter(esriFeature.geometry);
        if (center) {
          setMatchedAssetFeature(esriFeature);
          applyNhleRecord({
            listEntry: esriFeature.properties._listEntry || cleaned,
            name: esriFeature.properties._name,
            grade: esriFeature.properties._grade,
            listingStatus: esriFeature.properties._listingStatus,
            ngr: esriFeature.properties._ngr,
            easting: 0,
            northing: 0,
            coordinates: center,
            hyperlink: esriFeature.properties._hyperlink,
          });
          return true;
        }
      }

      return false;
    },
    [applyNhleRecord],
  );

  // Automatically look up NHLE record when a CHC seed supplies an NHLE List Entry Number
  useEffect(() => {
    const cleaned = autoLookupNhleId?.trim();
    if (!cleaned || lastAutoLookupRef.current === cleaned) return;
    lastAutoLookupRef.current = cleaned;
    setIsLookingUpId(true);
    setLookupError(null);
    void resolveAndApplyById(cleaned)
      .then((resolved) => {
        if (!resolved) {
          setLookupError(
            `Seed NHLE List Entry ${cleaned} could not be resolved automatically — you can retry or search below.`,
          );
        }
      })
      .catch((err) => {
        setLookupError(err instanceof Error ? err.message : 'Failed to auto-load NHLE record.');
      })
      .finally(() => {
        setIsLookingUpId(false);
      });
  }, [autoLookupNhleId, resolveAndApplyById]);

  // Automatically geocode postcode & load nearby heritage when a CHC seed supplies a postcode without an NHLE ID
  useEffect(() => {
    const cleaned = autoLookupPostcode?.trim();
    if (!cleaned || autoLookupNhleId?.trim() || lastAutoPostcodeRef.current === cleaned) return;
    lastAutoPostcodeRef.current = cleaned;
    setIsLocatingPostcode(true);
    setLookupError(null);
    void geocodePostcode(cleaned)
      .then((result) => {
        if (!result) {
          setLookupError(
            `Could not automatically locate UK postcode "${cleaned}" via postcodes.io — you can edit or search below.`,
          );
          return;
        }
        setMatchedRecord(null);
        setMatchedAssetFeature(null);
        onChange({
          postcode: result.postcode,
          nhleCoordinates: [result.lon, result.lat],
        });
        enrichLocationSocioeconomics(result);
      })
      .catch((err) => {
        setLookupError(err instanceof Error ? err.message : 'Failed to auto-locate postcode.');
      })
      .finally(() => {
        setIsLocatingPostcode(false);
      });
  }, [autoLookupPostcode, autoLookupNhleId, onChange, enrichLocationSocioeconomics]);

  const handleSelectCandidate = async (candidate: NhleSearchCandidate) => {
    setIsLookingUpId(true);
    setLookupError(null);
    try {
      const resolved = await resolveAndApplyById(candidate.listEntry);
      if (!resolved) {
        setLookupError(
          `NHLE List Entry ${candidate.listEntry} could not be loaded from local GeoJSON or Historic England live service.`,
        );
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Failed to load NHLE record.');
    } finally {
      setIsLookingUpId(false);
    }
  };

  const handleLookupByNumber = async () => {
    const cleaned = input.nhleNumber.trim();
    if (!cleaned) return;
    setIsLookingUpId(true);
    setLookupError(null);
    try {
      const resolved = await resolveAndApplyById(cleaned);
      if (!resolved) {
        setMatchedRecord(null);
        setLookupError(
          `No asset found in NHLE GeoJSON or Historic England live service for List Entry "${cleaned}".`,
        );
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Failed to look up NHLE List Entry.');
    } finally {
      setIsLookingUpId(false);
    }
  };

  const handleLocatePostcode = async () => {
    const cleaned = input.postcode.trim();
    if (!cleaned) return;
    setIsLocatingPostcode(true);
    setLookupError(null);
    try {
      const result = await geocodePostcode(cleaned);
      if (!result) {
        setLookupError(`Could not locate UK postcode "${cleaned}" via postcodes.io.`);
        return;
      }
      setMatchedRecord(null);
      setMatchedAssetFeature(null);
      onChange({
        postcode: result.postcode,
        nhleCoordinates: [result.lon, result.lat],
      });
      enrichLocationSocioeconomics(result);
    } finally {
      setIsLocatingPostcode(false);
    }
  };

  const handleSelectMapFeature = useCallback(
    (feature: HeritageContextFeature) => {
      const center = getFeatureCenter(feature.geometry);
      if (!center) return;
      setMatchedAssetFeature(feature);
      applyNhleRecord({
        listEntry: feature.properties._listEntry,
        name: feature.properties._name,
        grade: feature.properties._grade,
        listingStatus: feature.properties._listingStatus,
        ngr: feature.properties._ngr,
        easting: 0,
        northing: 0,
        coordinates: center,
        hyperlink: feature.properties._hyperlink,
      });
    },
    [applyNhleRecord],
  );

  const osmUrl = activeCoords
    ? `https://www.openstreetmap.org/?mlat=${activeCoords[1]}&mlon=${activeCoords[0]}#map=17/${activeCoords[1]}/${activeCoords[0]}`
    : null;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Step 1: The Heritage Asset</h2>
        <p className="mt-1 text-sm text-slate-600">
          Identify the asset from the National Heritage List for England (NHLE) and select its
          primary Culture &amp; Heritage Capital (CHC) valuation archetype.
        </p>
      </div>

      {/* Asset Identification */}
      <section className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
        {/* NHLE GeoJSON Lookup Bar */}
        <div ref={searchContainerRef} className="relative sm:col-span-3">
          <label htmlFor="nhleSearch" className="block text-sm font-semibold text-slate-800">
            Look up from NHLE{' '}
            <span className="font-normal text-slate-500">
              (search by asset name, list entry number, or OS Grid Reference)
            </span>
          </label>
          <div className="relative mt-1.5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="nhleSearch"
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={dropdownOpen && searchQuery.trim().length >= 3}
              aria-controls="nhle-search-listbox"
              aria-activedescendant={
                dropdownOpen && activeOptionIdx >= 0 && searchResults[activeOptionIdx]
                  ? `nhle-option-${searchResults[activeOptionIdx].listEntry}`
                  : undefined
              }
              value={searchQuery}
              onFocus={() => {
                if (searchResults.length > 0) setDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setDropdownOpen(false);
                  setActiveOptionIdx(-1);
                } else if (e.key === 'ArrowDown' && searchResults.length > 0) {
                  e.preventDefault();
                  setDropdownOpen(true);
                  setActiveOptionIdx((idx) => (idx + 1) % searchResults.length);
                } else if (e.key === 'ArrowUp' && searchResults.length > 0) {
                  e.preventDefault();
                  setDropdownOpen(true);
                  setActiveOptionIdx((idx) => (idx <= 0 ? searchResults.length - 1 : idx - 1));
                } else if (
                  e.key === 'Enter' &&
                  dropdownOpen &&
                  activeOptionIdx >= 0 &&
                  searchResults[activeOptionIdx]
                ) {
                  e.preventDefault();
                  void handleSelectCandidate(searchResults[activeOptionIdx]);
                }
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. York Minster, St Mary's Church, 1257242, or SE 59422"
              className="w-full rounded-lg border border-slate-300 bg-slate-50/60 py-2 pl-9 pr-10 text-sm text-slate-900 shadow-sm focus:border-heritage-600 focus:bg-white"
              autoComplete="off"
            />
            {(isSearching || isLookingUpId) && (
              <span
                role="status"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
              >
                <Loader2
                  className="h-4 w-4 animate-spin text-heritage-700"
                  aria-hidden="true"
                />
                <span className="sr-only">Searching NHLE</span>
              </span>
            )}
            {!isSearching && !isLookingUpId && searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setActiveOptionIdx(-1);
                  setDropdownOpen(false);
                }}
                aria-label="Clear NHLE search"
                className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Live Search Results Dropdown */}
          {dropdownOpen && searchQuery.trim().length >= 3 && (
            <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {searchResults.length === 0 && !isSearching ? (
                <div role="status" className="px-4 py-3 text-xs text-slate-600">
                  No matching NHLE listed buildings found for &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              ) : (
                <ul
                  id="nhle-search-listbox"
                  role="listbox"
                  aria-label="NHLE search results"
                  className="divide-y divide-slate-100"
                >
                  {searchResults.map((item, idx) => {
                    const isActive = idx === activeOptionIdx;
                    return (
                      <li
                        key={item.listEntry}
                        id={`nhle-option-${item.listEntry}`}
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveOptionIdx(idx)}
                        onClick={() => void handleSelectCandidate(item)}
                        className={`flex cursor-pointer items-start justify-between gap-3 px-4 py-2.5 text-left ${
                          isActive ? 'bg-heritage-50' : 'hover:bg-heritage-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{item.name}</p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            NHLE #{item.listEntry}
                            {item.ngr ? ` • NGR ${item.ngr}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-heritage-100 px-2 py-0.5 text-[11px] font-semibold text-heritage-900">
                          {item.listingStatus}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {lookupError && (
            <p className="mt-1.5 text-xs font-medium text-rose-700" role="alert">
              {lookupError}
            </p>
          )}

          {activeCoords && input.nhleNumber.trim() && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  NHLE #{input.nhleNumber.trim()} matched
                </span>
                {activeNgr && <span>NGR: {activeNgr}</span>}
                <span className="inline-flex items-center gap-1 text-emerald-900/90">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {activeCoords[1].toFixed(5)}°N, {activeCoords[0].toFixed(5)}°E
                </span>
              </div>
              {osmUrl && (
                <a
                  href={osmUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-emerald-800 underline hover:text-emerald-950"
                >
                  View on map
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="assetName" className="block text-sm font-semibold text-slate-800">
            Asset Name
          </label>
          <input
            id="assetName"
            type="text"
            value={input.assetName}
            onChange={(e) => onChange({ assetName: e.target.value })}
            placeholder="e.g. St Mary's Parish Church"
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-heritage-600"
          />
        </div>

        <div>
          <label htmlFor="postcode" className="block text-sm font-semibold text-slate-800">
            Postcode
          </label>
          <div className="mt-1.5 flex gap-1.5">
            <input
              id="postcode"
              type="text"
              value={input.postcode}
              onChange={(e) => onChange({ postcode: e.target.value.toUpperCase() })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleLocatePostcode();
                }
              }}
              placeholder="e.g. YO1 7EP"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-heritage-600"
            />
            <Tooltip content="Locate postcode on map and query Historic England layers">
              <button
                type="button"
                aria-label="Locate postcode on map"
                onClick={() => void handleLocatePostcode()}
                disabled={isLocatingPostcode || input.postcode.trim().length < 3}
                className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLocatingPostcode ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </Tooltip>
          </div>
        </div>

        <div className="sm:col-span-2">
          <div className="flex items-center justify-between">
            <label htmlFor="nhleNumber" className="block text-sm font-semibold text-slate-800">
              NHLE List Entry Number <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <a
              href={nhleUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-heritage-700 underline hover:text-heritage-900"
            >
              Verify on Historic England NHLE
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <div className="mt-1.5 flex gap-2">
            <input
              id="nhleNumber"
              type="text"
              value={input.nhleNumber}
              onChange={(e) => {
                setMatchedRecord(null);
                onChange({
                  nhleNumber: e.target.value,
                  nhleNgr: undefined,
                  nhleCoordinates: undefined,
                });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleLookupByNumber();
                }
              }}
              placeholder="e.g. 1257242"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-heritage-600"
            />
            <button
              type="button"
              onClick={() => void handleLookupByNumber()}
              disabled={isLookingUpId || input.nhleNumber.trim().length < 3}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-heritage-700 bg-heritage-50 px-3 py-2 text-xs font-semibold text-heritage-800 shadow-sm transition hover:bg-heritage-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLookingUpId ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Look up
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="listingStatus" className="block text-sm font-semibold text-slate-800">
            Designation Status
          </label>
          <select
            id="listingStatus"
            value={input.listingStatus}
            onChange={(e) => onChange({ listingStatus: e.target.value as ListingStatus })}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-heritage-600"
          >
            {LISTING_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3 pt-1">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
            <input
              type="checkbox"
              checked={input.onHeritageAtRiskRegister}
              onChange={(e) => onChange({ onHeritageAtRiskRegister: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-heritage-700"
            />
            <div>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-amber-950">
                <ShieldAlert className="h-4 w-4 text-amber-700" aria-hidden="true" />
                On Historic England Heritage at Risk Register
              </span>
              <p className="text-xs text-amber-900/80">
                Highlights urgent conservation need in funder narratives (especially NLHF).
              </p>
            </div>
          </label>
        </div>
      </section>

      {/* Interactive GeoJSON & Historic England ArcGIS Map (lazy-loaded) */}
      <div data-tour="heritage-map">
        <Suspense
          fallback={
            <div className="flex h-[380px] items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-500 shadow-sm">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-heritage-700" aria-hidden="true" />
              Loading interactive heritage map…
            </div>
          }
        >
          <HeritageAssetMap
            coordinates={activeCoords}
            selectedAssetName={input.assetName}
            selectedListEntry={input.nhleNumber}
            selectedGradeLabel={input.listingStatus}
            selectedNgr={activeNgr}
            contextFeatures={contextFeatures}
            matchedAssetFeature={matchedAssetFeature}
            isLoadingContext={isLoadingContext}
            contextErrors={contextErrors}
            radiusMeters={radiusMeters}
            onRadiusChange={setRadiusMeters}
            onRefreshContext={() => setContextVersion((v) => v + 1)}
            onSelectFeature={handleSelectMapFeature}
            onHeritageAtRiskDetected={harDetected}
            conservationAreaName={conservationAreaName}
            onMapSnapshot={onMapSnapshot}
          />
        </Suspense>

        {!input.nhleNumber.trim() &&
          !dismissedNearbyNhle &&
          contextFeatures.some(
            (f) =>
              Boolean(f.properties._listEntry) &&
              f.properties._category !== 'Conservation Areas' &&
              f.properties._category !== 'Heritage at Risk',
          ) && (
            <div className="mt-2.5 rounded-lg border border-heritage-200 bg-heritage-50/70 px-3.5 py-2.5 text-xs text-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-heritage-950">
                  Nearby NHLE designations within {radiusMeters} m (optional — click to select if
                  listed):
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDismissedNearbyNhle(true);
                    onChange({
                      listingStatus: 'Locally Listed / Unlisted',
                      primaryArchetypeId: 'custom-other',
                      customArchetype: input.customArchetype ?? {
                        ...DEFAULT_CUSTOM_ARCHETYPE,
                        label: input.assetName.trim(),
                      },
                    });
                    archetypesSectionRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }}
                  className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-950 transition hover:bg-amber-100"
                >
                  Not on NHLE — use unlisted / Other
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {contextFeatures
                  .filter(
                    (f) =>
                      Boolean(f.properties._listEntry) &&
                      f.properties._category !== 'Conservation Areas' &&
                      f.properties._category !== 'Heritage at Risk',
                  )
                  .slice(0, 8)
                  .map((feat) => (
                    <button
                      key={`${feat.properties._layerId}:${feat.properties._listEntry}`}
                      type="button"
                      onClick={() => handleSelectMapFeature(feat)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-heritage-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 shadow-sm transition hover:border-heritage-600 hover:bg-heritage-100"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: feat.properties._color }}
                        aria-hidden="true"
                      />
                      <span className="max-w-[220px] truncate">{feat.properties._name}</span>
                      <span className="text-slate-500">
                        ({feat.properties._grade ? `Grade ${feat.properties._grade}` : feat.properties._category})
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}
      </div>

      {/* Primary Asset Archetype */}
      <section ref={archetypesSectionRef} data-tour="archetypes" className="space-y-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Primary Asset Archetype</h3>
          <p className="text-xs text-slate-600">
            Select the single category that best matches the asset. Values shown are indicative
            2021–2022 CHC synthesis base-year proxies automatically uprated to 2026 prices via HM
            Treasury GDP deflators.{' '}
            <a
              href="./guide/#methodology"
              className="font-medium text-heritage-700 underline hover:text-heritage-900"
            >
              Read methodology &amp; source provenance
            </a>
            {' • '}
            <a
              href="https://www.gov.uk/guidance/culture-and-heritage-capital-portal"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-heritage-700 underline hover:text-heritage-900"
            >
              DCMS CHC Portal
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </p>
        </div>

        {archetypeSuggestion && archetypeSuggestion.archetypeId !== input.primaryArchetypeId && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-heritage-200 bg-heritage-50 px-3.5 py-2.5 text-xs text-heritage-950">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-heritage-700" aria-hidden="true" />
              <span>
                <strong>Suggested from NHLE:</strong>{' '}
                {PROXY_STUDIES.find((s) => s.id === archetypeSuggestion.archetypeId)?.shortName}{' '}
                <span className="text-heritage-800/80">({archetypeSuggestion.reason})</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onChange({
                  primaryArchetypeId: archetypeSuggestion.archetypeId,
                  secondaryArchetypeId:
                    input.secondaryArchetypeId === archetypeSuggestion.archetypeId
                      ? null
                      : input.secondaryArchetypeId,
                })
              }
              className="rounded-md bg-heritage-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-heritage-800"
            >
              Apply suggestion
            </button>
          </div>
        )}

        {input.assetName.trim().length > 0 &&
          !archetypeSuggestion &&
          input.primaryArchetypeId !== 'custom-other' && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  <strong>No automatic CHC archetype match</strong> for{' '}
                  <em>{input.assetName.trim()}</em>. Verify whether the selected archetype is a
                  defensible proxy, or switch to <strong>Other / Uncategorised Heritage Asset</strong>{' '}
                  to use the conservative floor, enter bespoke WTP values, or set £0 for a
                  non-monetised appraisal.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    primaryArchetypeId: 'custom-other',
                    customArchetype: input.customArchetype ?? {
                      ...DEFAULT_CUSTOM_ARCHETYPE,
                      label: input.assetName.trim(),
                    },
                  })
                }
                className="shrink-0 rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
              >
                Use Other / Custom
              </button>
            </div>
          )}

        {input.primaryArchetypeId === null &&
          !(input.assetName.trim().length > 0 && !archetypeSuggestion) && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700"
            >
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 shrink-0 text-heritage-700" aria-hidden="true" />
                <span>
                  No primary archetype is pre-selected — choose a category below, or select{' '}
                  <strong>Other / Uncategorised Heritage Asset</strong> if your asset is unlisted or
                  doesn&apos;t fit a standard proxy.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    primaryArchetypeId: 'custom-other',
                    customArchetype: input.customArchetype ?? {
                      ...DEFAULT_CUSTOM_ARCHETYPE,
                      label: input.assetName.trim(),
                    },
                  })
                }
                className="shrink-0 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-950 transition hover:bg-amber-100"
              >
                Use Other / Custom
              </button>
            </div>
          )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {PROXY_STUDIES.map((study) => {
            const selected = input.primaryArchetypeId === study.id;
            const isCustom = study.id === 'custom-other';
            const displayUse =
              isCustom && input.customArchetype
                ? input.customArchetype.useWtpPerVisit
                : study.useWtpPerVisit;
            const displayNonUse =
              isCustom && input.customArchetype
                ? input.customArchetype.nonUseWtpPerHousehold
                : study.nonUseWtpPerHousehold;
            const displayYear =
              isCustom && input.customArchetype ? input.customArchetype.baseYear : study.baseYear;
            return (
              <button
                key={study.id}
                type="button"
                onClick={() =>
                  onChange({
                    primaryArchetypeId: study.id,
                    ...(isCustom && !input.customArchetype
                      ? {
                          customArchetype: {
                            ...DEFAULT_CUSTOM_ARCHETYPE,
                            label: input.assetName.trim(),
                          },
                        }
                      : {}),
                    secondaryArchetypeId:
                      input.secondaryArchetypeId === study.id ? null : input.secondaryArchetypeId,
                  })
                }
                aria-pressed={selected}
                className={`rounded-xl border p-4 text-left transition ${
                  isCustom ? 'sm:col-span-2' : ''
                } ${
                  selected
                    ? 'border-heritage-700 bg-heritage-50 ring-2 ring-heritage-700/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{study.name}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      isCustom
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {study.confidenceTier}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{study.description}</p>
                <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium text-heritage-800">
                  <span>Use: £{displayUse.toFixed(2)}/visit</span>
                  <span>Non-Use: £{displayNonUse.toFixed(2)}/hh/yr</span>
                  <span className="text-slate-500">({displayYear} base)</span>
                </div>
              </button>
            );
          })}
        </div>

        {input.primaryArchetypeId === 'custom-other' && (() => {
          const custom: CustomArchetypeConfig = input.customArchetype ?? DEFAULT_CUSTOM_ARCHETYPE;
          const updateCustom = (patch: Partial<CustomArchetypeConfig>) =>
            onChange({ customArchetype: { ...custom, ...patch } });
          return (
            <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Bespoke / Uncategorised Asset Valuation Parameters
                  </h4>
                  <p className="text-xs text-slate-600">
                    Defaults use the lowest conservative benchmark across the DCMS Evidence Bank
                    (£4.90/visit, £7.60/hh/yr). Set both to £0.00 if no defensible benefit-transfer
                    proxy exists and you are presenting a non-monetised / qualitative case.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateCustom({
                        useWtpPerVisit: DEFAULT_CUSTOM_ARCHETYPE.useWtpPerVisit,
                        nonUseWtpPerHousehold: DEFAULT_CUSTOM_ARCHETYPE.nonUseWtpPerHousehold,
                        baseYear: DEFAULT_CUSTOM_ARCHETYPE.baseYear,
                      })
                    }
                    className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    Conservative floor (£4.90 / £7.60)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCustom({
                        useWtpPerVisit: 0,
                        nonUseWtpPerHousehold: 0,
                        sourceCitation:
                          'Non-monetised qualitative appraisal (£0 WTP — no defensible benefit-transfer proxy per HM Treasury Green Book)',
                      })
                    }
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    Set £0 (Non-monetised)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-xs font-medium text-slate-700 sm:col-span-2 lg:col-span-1">
                  Asset Type Label
                  <input
                    type="text"
                    value={custom.label ?? ''}
                    onChange={(e) => updateCustom({ label: e.target.value })}
                    placeholder="e.g. Listed Farmhouse, Bridge"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-700">
                  Use WTP (£ / visit)
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={custom.useWtpPerVisit}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateCustom({
                        useWtpPerVisit: Number.isFinite(val) && val >= 0 ? val : 0,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-700">
                  Non-Use WTP (£ / hh / yr)
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={custom.nonUseWtpPerHousehold}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateCustom({
                        nonUseWtpPerHousehold: Number.isFinite(val) && val >= 0 ? val : 0,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-700">
                  Base Price Year
                  <select
                    value={custom.baseYear}
                    onChange={(e) =>
                      updateCustom({ baseYear: Number(e.target.value) as DeflatorYear })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  >
                    {(Object.keys(GDP_DEFLATORS) as unknown as DeflatorYear[]).map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Evidence Source / Benefit-Transfer Justification (included in Step 4 audit trail)
                <input
                  type="text"
                  value={custom.sourceCitation}
                  onChange={(e) => updateCustom({ sourceCitation: e.target.value })}
                  placeholder="Cite DCMS CHC Evidence Bank study, local survey, or benefit-transfer rationale"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </label>
            </div>
          );
        })()}
      </section>

      {/* Optional Secondary Function with Double-Counting Guardrail */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={hasSecondary}
            onChange={(e) => {
              if (!e.target.checked) {
                onChange({ secondaryArchetypeId: null });
              } else {
                const fallback =
                  PROXY_STUDIES.find(
                    (s) => s.id !== input.primaryArchetypeId && s.id !== 'custom-other',
                  )?.id ?? null;
                onChange({ secondaryArchetypeId: fallback });
              }
            }}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-heritage-700"
          />
          <div>
            <span className="text-sm font-semibold text-slate-900">
              Add a Secondary Heritage Function (Capped at 0.25x)
            </span>
            <p className="text-xs text-slate-600">
              Example: a historic parish church that also operates an accredited museum gallery.
            </p>
          </div>
        </label>

        {hasSecondary && (
          <div className="space-y-3 pl-7">
            <select
              aria-label="Secondary asset archetype"
              value={input.secondaryArchetypeId ?? ''}
              onChange={(e) =>
                onChange({ secondaryArchetypeId: e.target.value as AssetArchetypeId })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm sm:max-w-md"
            >
              {PROXY_STUDIES.filter(
                (s) => s.id !== input.primaryArchetypeId && s.id !== 'custom-other',
              ).map((study) => (
                <option key={study.id} value={study.id}>
                  {study.name}
                </option>
              ))}
            </select>

            <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
              <p>
                <strong>Double-Counting Guardrail Active:</strong> To comply with HM Treasury Green
                Book benefit-transfer rules, the secondary archetype&apos;s WTP is strictly capped
                at <strong>0.25x</strong> rather than summing two full valuation studies.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
