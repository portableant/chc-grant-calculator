import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, RotateCcw, Upload } from 'lucide-react';
import { Header } from './components/Header';
import { Step1Asset } from './components/Step1Asset';
import { Step2Intervention } from './components/Step2Intervention';
import { Step3Costs } from './components/Step3Costs';
import { Step4Report } from './components/Step4Report';
import { getCatchmentPresetById } from './data/catchmentPresets';
import type { PinnedBaselineOption } from './engine/reportGenerator';
import { type ScbaInput, calculateScba } from './engine/scbaEngine';
import { startGuidedTour } from './utils/guidedTour';

const DRAFT_STORAGE_KEY = 'chc-grant-calculator:draft-v1';

const DEFAULT_INPUT: ScbaInput = {
  assetName: "St Mary's Parish Church",
  postcode: 'YO1 7EP',
  nhleNumber: '1257242',
  primaryArchetypeId: 'place-of-worship',
  secondaryArchetypeId: null,
  listingStatus: 'Grade I',
  onHeritageAtRiskRegister: true,
  interventionTypeId: 'major-restoration',
  currentAnnualVisits: 8_000,
  projectedAnnualVisits: 16_000,
  preventsClosure: false,
  activeRegularParticipants: 35,
  catchmentPresetId: 'town-district',
  catchmentHouseholds: 28_000,
  capexGbp: 650_000,
  annualOpexGbp: 6_000,
  volunteerHoursGeneral: 150,
  volunteerHoursSkilled: 75,
  volunteerHoursProfessional: 15,
  appraisalPeriodYears: 30,
};

function loadInitialDraft(): { input: ScbaInput; pinnedBaseline: PinnedBaselineOption | null } {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return { input: DEFAULT_INPUT, pinnedBaseline: null };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.input && typeof parsed.input.assetName === 'string') {
      return {
        input: { ...DEFAULT_INPUT, ...parsed.input },
        pinnedBaseline: parsed.pinnedBaseline ?? null,
      };
    }
  } catch {
    // Ignore corrupt localStorage
  }
  return { input: DEFAULT_INPUT, pinnedBaseline: null };
}

export function App() {
  const initial = useMemo(() => loadInitialDraft(), []);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [input, setInput] = useState<ScbaInput>(initial.input);
  const [pinnedBaseline, setPinnedBaseline] = useState<PinnedBaselineOption | null>(
    initial.pinnedBaseline,
  );
  const [reachConfirmed, setReachConfirmed] = useState<boolean>(true);
  const [mapSnapshotDataUrl, setMapSnapshotDataUrl] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const output = useMemo(() => calculateScba(input), [input]);

  // Persist draft automatically to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ version: 1, input, pinnedBaseline }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [input, pinnedBaseline]);

  const handlePatch = (patch: Partial<ScbaInput>) => {
    setInput((prev) => ({ ...prev, ...patch }));
  };

  const handleReset = () => {
    setInput(DEFAULT_INPUT);
    setPinnedBaseline(null);
    setMapSnapshotDataUrl(null);
    setReachConfirmed(true);
    setImportError(null);
    setStep(1);
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handleExportProject = () => {
    const payload = {
      schema: 'chc-grant-calculator/v1',
      exportedAt: new Date().toISOString(),
      input,
      pinnedBaseline,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const slug = (input.assetName.trim() || 'chc-appraisal')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-appraisal.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportProject = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const importedInput = parsed?.input ?? parsed;
      if (!importedInput || typeof importedInput.assetName !== 'string') {
        throw new Error('File does not appear to be a valid CHC appraisal JSON.');
      }
      setInput({ ...DEFAULT_INPUT, ...importedInput });
      setPinnedBaseline(parsed?.pinnedBaseline ?? null);
      setReachConfirmed(true);
      setImportError(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to import appraisal file.');
    }
  };

  const presetNeedsConfirmation =
    getCatchmentPresetById(input.catchmentPresetId).requiresConfirmation && !reachConfirmed;

  const canAdvance = !(step === 2 && presetNeedsConfirmation);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-heritage-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Header
        currentStep={step}
        onStepSelect={setStep}
        onStartTour={() => startGuidedTour(setStep)}
        output={output}
      />

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8 focus:outline-none">
        {importError && (
          <div
            role="alert"
            className="no-print mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800"
          >
            {importError}
          </div>
        )}

        {step === 1 && (
          <Step1Asset
            input={input}
            onChange={handlePatch}
            onMapSnapshot={setMapSnapshotDataUrl}
          />
        )}
        {step === 2 && (
          <Step2Intervention
            input={input}
            onChange={handlePatch}
            reachConfirmed={reachConfirmed}
            onReachConfirmedChange={setReachConfirmed}
          />
        )}
        {step === 3 && <Step3Costs input={input} output={output} onChange={handlePatch} />}
        {step === 4 && (
          <Step4Report
            input={input}
            output={output}
            mapSnapshotDataUrl={mapSnapshotDataUrl}
            pinnedBaseline={pinnedBaseline}
            onPinBaseline={setPinnedBaseline}
          />
        )}

        {/* Wizard Footer Navigation */}
        <div className="no-print mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
            )}
            <button
              type="button"
              onClick={handleExportProject}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Save JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Load JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportProject(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Example
            </button>
          </div>

          {step < 4 && (
            <button
              type="button"
              disabled={!canAdvance}
              onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-heritage-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-heritage-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {step === 3 ? 'Generate SCBA Report' : 'Continue'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </main>

      <footer className="no-print border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        100% client-side static appraisal tool • Built on HM Treasury Green Book &amp; DCMS/Historic
        England CHC Benefit Transfer methodology •{' '}
        <a
          href="./guide/"
          className="font-medium text-heritage-700 underline hover:text-heritage-900"
        >
          Documentation &amp; Methodology
        </a>
      </footer>
    </div>
  );
}

export default App;
