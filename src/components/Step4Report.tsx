import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitCompareArrows,
  MapPin,
  Pin,
  Printer,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { OFFICIAL_REFERENCE_URLS } from '../data/proxyStudies';
import {
  INTERVENTION_OPTIONS,
  type ScbaInput,
  type ScbaOutput,
  formatBcr,
  formatGbp,
} from '../engine/scbaEngine';
import {
  FUNDER_PROFILES,
  type FunderProfileId,
  type PinnedBaselineOption,
  generateFunderNarrative,
  generateMarkdownReport,
} from '../engine/reportGenerator';
import {
  computeCounterfactualWelfare,
  evaluateCounterfactualGuardrails,
  type ChcScbaSeedPayload,
} from '../lib/chcCounterfactual';

interface Step4ReportProps {
  input: ScbaInput;
  output: ScbaOutput;
  mapSnapshotDataUrl?: string | null;
  pinnedBaseline: PinnedBaselineOption | null;
  onPinBaseline: (option: PinnedBaselineOption | null) => void;
  chcSeed?: ChcScbaSeedPayload | null;
}

export function Step4Report({
  input,
  output,
  mapSnapshotDataUrl,
  pinnedBaseline,
  onPinBaseline,
  chcSeed = null,
}: Step4ReportProps) {
  const [funder, setFunder] = useState<FunderProfileId>('nlhf');
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const narrative = generateFunderNarrative(input, output, funder);
  const { central, conservative, optimistic, auditTrail } = output;

  const maxBarValue = Math.max(central.pvBenefits, central.pvCosts, 1);
  const usePct = (central.pvUseBenefits / maxBarValue) * 100;
  const nonUsePct = (central.pvNonUseBenefits / maxBarValue) * 100;
  const wellbyPct = (central.pvWellbeingBenefits / maxBarValue) * 100;
  const costPct = (central.pvCosts / maxBarValue) * 100;

  const handleCopyNarrative = async () => {
    try {
      await navigator.clipboard.writeText(narrative);
      setCopied(true);
      setStatusMessage('Executive narrative copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for restricted clipboard environments
      const textarea = document.createElement('textarea');
      textarea.value = narrative;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setStatusMessage('Executive narrative copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadMarkdown = () => {
    const md = generateMarkdownReport(input, output, funder, pinnedBaseline);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = (input.assetName.trim() || 'chc-scba-report')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-scba-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentInterventionLabel =
    INTERVENTION_OPTIONS.find((o) => o.id === input.interventionTypeId)?.label ??
    'Current Option';

  const handlePinCurrent = () => {
    onPinBaseline({
      label: input.assetName.trim() ? `${input.assetName.trim()} (Option A)` : 'Baseline Option A',
      interventionLabel: currentInterventionLabel,
      capexGbp: input.capexGbp,
      pvBenefits: central.pvBenefits,
      pvCosts: central.pvCosts,
      npsv: central.npsv,
      bcr: central.bcr,
    });
    setStatusMessage('Current scenario pinned as Green Book baseline option.');
  };

  const sc = input.spatialContext;
  const hasSpatialEvidence = Boolean(
    input.nhleNumber.trim() ||
      input.nhleNgr ||
      input.nhleCoordinates ||
      sc?.adminDistrict ||
      sc?.conservationAreaName ||
      sc?.imdDecile ||
      sc?.nearbyDesignatedCount !== undefined ||
      mapSnapshotDataUrl,
  );

  return (
    <div className="space-y-6">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {statusMessage}
      </div>
      {/* Print-only title header */}
      <div className="hidden print-only border-b border-slate-300 pb-3">
        <h1 className="text-xl font-bold text-slate-900">
          Culture &amp; Heritage Capital (CHC) Social Cost-Benefit Analysis
        </h1>
        <p className="text-sm text-slate-700">
          {input.assetName || 'Untitled Heritage Asset'}
          {input.postcode ? ` (${input.postcode})` : ''} — {input.listingStatus}
          {input.onHeritageAtRiskRegister ? ' • Heritage at Risk' : ''}
        </p>
      </div>

      {/* Top Bar + Export Actions */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Step 4: Funder-Ready SCBA Report</h2>
          <p className="text-sm text-slate-600">
            HM Treasury Green Book-compliant appraisal appendix ready for grant portals.
          </p>
        </div>

        <div data-tour="report-actions" className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-heritage-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-heritage-800"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print / Save as PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Markdown (.md)
          </button>
          <button
            type="button"
            onClick={handleCopyNarrative}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy Narrative
              </>
            )}
          </button>
        </div>
      </div>

      {/* Headline Dashboard */}
      <section className="print-card print-break-inside-avoid grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-3">
        <div className="rounded-lg bg-heritage-50 p-4 border border-heritage-200">
          <div className="text-xs font-semibold uppercase tracking-wide text-heritage-800">
            Central Benefit-Cost Ratio
          </div>
          <div className="mt-1 text-3xl font-extrabold tabular-nums text-heritage-900">
            {formatBcr(central.bcr)}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-700">
            <span>Low: <strong>{formatBcr(conservative.bcr)}</strong></span>
            <span>High: <strong>{formatBcr(optimistic.bcr)}</strong></span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-heritage-200">
            <div className="h-full w-2/3 rounded-full bg-heritage-700" />
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 p-4 border border-slate-200">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Net Present Social Value (NPSV)
          </div>
          <div
            className={`mt-1 text-3xl font-extrabold tabular-nums ${
              central.npsv >= 0 ? 'text-emerald-800' : 'text-rose-800'
            }`}
          >
            {formatGbp(central.npsv)}
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Over {input.appraisalPeriodYears} years at 3.5% Green Book discount rate (
            {auditTrail.priceYear} prices).
          </p>
        </div>

        <div className="rounded-lg bg-slate-50 p-4 border border-slate-200">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Present Value Summary (Central)
          </div>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">PV Social Benefits</dt>
              <dd className="font-bold tabular-nums text-slate-900">
                {formatGbp(central.pvBenefits)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">PV Costs (incl. +10% OB)</dt>
              <dd className="font-bold tabular-nums text-slate-900">
                {formatGbp(central.pvCosts)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 text-xs">
              <dt className="text-slate-600">Volunteer In-Kind (memo)</dt>
              <dd className="font-semibold tabular-nums text-heritage-800">
                {formatGbp(output.volunteerInKind.totalValueGbp)}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Stacked Breakdown Bar */}
      <section className="print-card print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h3 className="text-base font-bold text-slate-900">
          Present Value Breakdown: Benefits vs. Costs ({input.appraisalPeriodYears} Years)
        </h3>

        <div className="space-y-3">
          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold text-slate-700">
              <span>Discounted Social Benefits (PV_B)</span>
              <span className="tabular-nums">{formatGbp(central.pvBenefits)}</span>
            </div>
            <div
              role="img"
              aria-label={`Discounted Social Benefits breakdown: Use Value ${formatGbp(central.pvUseBenefits)}, Non-Use Value ${formatGbp(central.pvNonUseBenefits)}, Wellbeing ${formatGbp(central.pvWellbeingBenefits)}`}
              className="flex h-7 w-full overflow-hidden rounded-lg bg-slate-100"
            >
              <div
                style={{ width: `${usePct}%` }}
                className="bg-heritage-700 transition-all"
              />
              <div
                style={{ width: `${nonUsePct}%` }}
                className="bg-sky-600 transition-all"
              />
              <div
                style={{ width: `${wellbyPct}%` }}
                className="bg-amber-500 transition-all"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold text-slate-700">
              <span>Discounted Costs (PV_C, incl. +10% Optimism Bias)</span>
              <span className="tabular-nums">{formatGbp(central.pvCosts)}</span>
            </div>
            <div
              role="img"
              aria-label={`Discounted Costs: ${formatGbp(central.pvCosts)}`}
              className="flex h-7 w-full overflow-hidden rounded-lg bg-slate-100"
            >
              <div
                style={{ width: `${costPct}%` }}
                className="bg-slate-600 transition-all"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-heritage-700" aria-hidden="true" />
            Use Value: <strong>{formatGbp(central.pvUseBenefits)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-sky-600" aria-hidden="true" />
            Non-Use Value: <strong>{formatGbp(central.pvNonUseBenefits)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-amber-500" aria-hidden="true" />
            Wellbeing (WELLBY): <strong>{formatGbp(central.pvWellbeingBenefits)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-slate-600" aria-hidden="true" />
            Discounted Costs: <strong>{formatGbp(central.pvCosts)}</strong>
          </span>
        </div>
      </section>

      {/* Funder Narrative Switcher */}
      <section className="print-card print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-heritage-700" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900">Funder-Tailored Executive Narrative</h3>
          </div>
          <div
            className="no-print flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="Funder profile"
            onKeyDown={(e) => {
              const idx = FUNDER_PROFILES.findIndex((p) => p.id === funder);
              if (idx < 0) return;
              let nextIdx = idx;
              if (e.key === 'ArrowRight') nextIdx = (idx + 1) % FUNDER_PROFILES.length;
              else if (e.key === 'ArrowLeft')
                nextIdx = (idx - 1 + FUNDER_PROFILES.length) % FUNDER_PROFILES.length;
              else if (e.key === 'Home') nextIdx = 0;
              else if (e.key === 'End') nextIdx = FUNDER_PROFILES.length - 1;
              else return;
              e.preventDefault();
              const nextProfile = FUNDER_PROFILES[nextIdx];
              setFunder(nextProfile.id);
              document.getElementById(`funder-tab-${nextProfile.id}`)?.focus();
            }}
          >
            {FUNDER_PROFILES.map((profile) => {
              const selected = funder === profile.id;
              return (
                <button
                  key={profile.id}
                  id={`funder-tab-${profile.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="funder-narrative-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setFunder(profile.id)}
                  className={`min-h-[32px] rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    selected
                      ? 'bg-heritage-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {profile.shortName}
                </button>
              );
            })}
          </div>
        </div>

        <div
          id="funder-narrative-panel"
          role="tabpanel"
          aria-labelledby={`funder-tab-${funder}`}
          className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-line"
        >
          {narrative}
        </div>
      </section>

      {/* Spatial & Statutory Heritage Context */}
      {hasSpatialEvidence && (
        <section className="print-card print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-heritage-700" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900">
              Spatial &amp; Statutory Heritage Context
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <dl className="grid grid-cols-1 gap-2.5 text-xs text-slate-700 sm:grid-cols-2">
              {input.nhleNumber.trim() && (
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="font-bold text-slate-900">NHLE Record</dt>
                  <dd className="mt-0.5">
                    <a
                      href={`https://historicengland.org.uk/listing/the-list/list-entry/${encodeURIComponent(input.nhleNumber.trim())}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-heritage-700 underline"
                    >
                      NHLE #{input.nhleNumber.trim()}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    {input.nhleNgr ? ` • NGR ${input.nhleNgr}` : ''}
                  </dd>
                </div>
              )}

              {sc?.adminDistrict && (
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="font-bold text-slate-900">Local Authority &amp; ONS Census 2021</dt>
                  <dd className="mt-0.5">
                    {sc.adminDistrict}
                    {sc.region ? ` (${sc.region})` : ''}
                    {sc.districtHouseholds
                      ? ` — ${sc.districtHouseholds.toLocaleString('en-GB')} households`
                      : ''}
                  </dd>
                </div>
              )}

              {sc?.imdDecile && (
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="font-bold text-slate-900">English IMD Deprivation</dt>
                  <dd className="mt-0.5">
                    Decile {sc.imdDecile} of 10
                    {sc.imdDecile <= 3 ? ' (30% most deprived)' : ''}
                    {sc.lsoaName ? ` • ${sc.lsoaName}` : ''}
                  </dd>
                </div>
              )}

              {(sc?.conservationAreaName || sc?.nearbyDesignatedCount !== undefined) && (
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="font-bold text-slate-900">Historic Environment Setting</dt>
                  <dd className="mt-0.5">
                    {sc?.conservationAreaName
                      ? `Within ${sc.conservationAreaName} Conservation Area. `
                      : ''}
                    {sc?.nearbyDesignatedCount !== undefined
                      ? `${sc.nearbyDesignatedCount} designated assets within ${sc.contextRadiusMeters ?? 250} m.`
                      : ''}
                  </dd>
                </div>
              )}
            </dl>

            {mapSnapshotDataUrl && (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                <img
                  src={mapSnapshotDataUrl}
                  alt={`Heritage context map for ${input.assetName || 'selected asset'}`}
                  className="h-44 w-full object-cover"
                />
                <p className="border-t border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-500">
                  Captured from MapLibre GL • OpenStreetMap &amp; Historic England Open Data
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Green Book Option Appraisal Comparison */}
      <section className="print-card print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="h-5 w-5 text-heritage-700" aria-hidden="true" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Green Book Option Appraisal Comparison
              </h3>
              <p className="text-xs text-slate-600">
                Pin a baseline (e.g. Routine Repair) and adjust Steps 2–3 to compare options side by
                side.
              </p>
            </div>
          </div>

          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={handlePinCurrent}
              className="inline-flex items-center gap-1.5 rounded-lg border border-heritage-700 bg-heritage-50 px-3 py-1.5 text-xs font-semibold text-heritage-800 hover:bg-heritage-100"
            >
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
              {pinnedBaseline ? 'Update Baseline' : 'Pin Current as Baseline'}
            </button>
            {pinnedBaseline && (
              <button
                type="button"
                onClick={() => onPinBaseline(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
        </div>

        {pinnedBaseline ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600">
                  <th className="py-2 pr-3 font-semibold">Option (Central)</th>
                  <th className="py-2 pr-3 font-semibold">Intervention</th>
                  <th className="py-2 pr-3 text-right font-semibold">CapEx</th>
                  <th className="py-2 pr-3 text-right font-semibold">PV Benefits</th>
                  <th className="py-2 pr-3 text-right font-semibold">NPSV</th>
                  <th className="py-2 text-right font-semibold">BCR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 pr-3 font-semibold text-slate-800">Baseline (Pinned)</td>
                  <td className="py-2 pr-3 text-slate-700">{pinnedBaseline.interventionLabel}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {formatGbp(pinnedBaseline.capexGbp)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {formatGbp(pinnedBaseline.pvBenefits)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {formatGbp(pinnedBaseline.npsv)}
                  </td>
                  <td className="py-2 text-right font-bold tabular-nums">
                    {formatBcr(pinnedBaseline.bcr)}
                  </td>
                </tr>
                <tr className="bg-heritage-50/60">
                  <td className="py-2 pr-3 font-bold text-heritage-950">Current Option</td>
                  <td className="py-2 pr-3 text-slate-800">{currentInterventionLabel}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {formatGbp(input.capexGbp)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {formatGbp(central.pvBenefits)}
                  </td>
                  <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                    {formatGbp(central.npsv)}
                  </td>
                  <td className="py-2 text-right font-bold text-heritage-800 tabular-nums">
                    {formatBcr(central.bcr)}
                  </td>
                </tr>
                <tr className="bg-slate-50 font-semibold text-slate-700">
                  <td className="py-2 pr-3" colSpan={2}>
                    Incremental Difference (Current − Baseline)
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {input.capexGbp - pinnedBaseline.capexGbp >= 0 ? '+' : ''}
                    {formatGbp(input.capexGbp - pinnedBaseline.capexGbp)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {central.pvBenefits - pinnedBaseline.pvBenefits >= 0 ? '+' : ''}
                    {formatGbp(central.pvBenefits - pinnedBaseline.pvBenefits)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {central.npsv - pinnedBaseline.npsv >= 0 ? '+' : ''}
                    {formatGbp(central.npsv - pinnedBaseline.npsv)}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {central.bcr !== null && pinnedBaseline.bcr !== null
                      ? `${central.bcr - pinnedBaseline.bcr >= 0 ? '+' : ''}${(central.bcr - pinnedBaseline.bcr).toFixed(2)}`
                      : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            No baseline option pinned yet. Click <strong>Pin Current as Baseline</strong> to save
            this scenario, then modify Steps 2–3 to compare against a second option.
          </p>
        )}
      </section>

      {/* Methodological Audit Trail */}
      <section className="print-card print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-heritage-700" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">
            Methodological Audit Trail &amp; Green Book Guardrails
          </h3>
        </div>

        <dl className="grid grid-cols-1 gap-3 text-xs text-slate-700 sm:grid-cols-2">
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-bold text-slate-900">Primary Proxy Study</dt>
            <dd className="mt-0.5">
              {auditTrail.primaryStudy.name} —{' '}
              <a
                href={auditTrail.primaryStudy.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-heritage-700 underline hover:text-heritage-900"
              >
                <em>{auditTrail.primaryStudy.sourceCitation}</em>
              </a>{' '}
              (Confidence: {auditTrail.primaryStudy.confidenceTier}, Base Year:{' '}
              {auditTrail.primaryStudy.baseYear}, Deflator: {auditTrail.primaryDeflatorFactor.toFixed(3)}x).{' '}
              <a
                href="./guide/#methodology"
                className="font-medium text-heritage-700 underline hover:text-heritage-900"
              >
                Methodology &amp; provenance
              </a>
              {auditTrail.primaryStudy.id === 'custom-other' && (
                <span className="mt-1.5 block rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                  <strong>Bespoke / Uncategorised Asset Disclosure:</strong> This appraisal uses a
                  custom or conservative lower-bound WTP proxy rather than a standard DCMS asset
                  archetype. Reviewers should verify the cited evidence and benefit-transfer
                  rationale.
                </span>
              )}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-bold text-slate-900">Double-Counting Control</dt>
            <dd className="mt-0.5">
              {auditTrail.secondaryCapApplied && auditTrail.secondaryStudy
                ? `Secondary archetype (${auditTrail.secondaryStudy.shortName}) capped at 0.25x weighting.`
                : 'Single primary archetype selected — no secondary WTP added.'}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-bold text-slate-900">Discounting &amp; Optimism Bias</dt>
            <dd className="mt-0.5">
              3.5% Social Time Preference Rate over {auditTrail.appraisalPeriodYears} years (
              <a
                href={OFFICIAL_REFERENCE_URLS.greenBook}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-heritage-700 underline hover:text-heritage-900"
              >
                HM Treasury Green Book
              </a>
              ;{' '}
              <a
                href={OFFICIAL_REFERENCE_URLS.gdpDeflators}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-heritage-700 underline hover:text-heritage-900"
              >
                GDP Deflators
              </a>
              ). CapEx Optimism Bias: +20% (Low), +10% (Central), 0% (High).
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-bold text-slate-900">WELLBY &amp; Marginal Factor</dt>
            <dd className="mt-0.5">
              <a
                href={OFFICIAL_REFERENCE_URLS.wellbyGuidance}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-heritage-700 underline hover:text-heritage-900"
              >
                WELLBY
              </a>{' '}
              uprated to {formatGbp(auditTrail.wellbyUnitValueCurrentPrices)} ({auditTrail.priceYear}{' '}
              prices) × {auditTrail.wellbyUplift} uplift. Non-use scaled by α ={' '}
              {(auditTrail.marginalAlpha * 100).toFixed(0)}%.
            </dd>
          </div>
        </dl>

        {chcSeed?.heritageScienceCounterfactual.enabled && (() => {
          const cf = chcSeed.heritageScienceCounterfactual;
          const cfWelfare = computeCounterfactualWelfare(cf);
          const flags = evaluateCounterfactualGuardrails(
            { ...cf, derivedAlpha: auditTrail.marginalAlpha },
            {
              hasOverlappingBenefitStreams:
                input.activeRegularParticipants > 0 || input.secondaryArchetypeId !== null,
              benefitPathways: chcSeed.taxonomy.benefitPathways,
              isHeritageAtRisk2026: input.onHeritageAtRiskRegister,
            },
          );
          return (
            <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50/40 p-4 space-y-3 text-xs text-slate-800">
              <div className="font-bold text-teal-950">
                Heritage-Science Counterfactual &amp; Guardrail Audit Trail [Heritage Science Sensitivity]
              </div>
              <p>
                ACH Domain: <strong>{chcSeed.taxonomy.achDomain}</strong> ({chcSeed.taxonomy.stockCategory}) ·
                Rates: r_w = {cf.rateWithoutInterventionRw.toFixed(2)}, r_i = {cf.rateStatusQuoRi.toFixed(2)},
                r_n = {cf.rateImprovedRn.toFixed(2)} · W_rescue = {formatGbp(cfWelfare.avoidedLossRescue)},
                W_uplift = {formatGbp(cfWelfare.marginalUplift)}, W_total = {formatGbp(cfWelfare.totalWelfareGain)}.
              </p>
              {(chcSeed.taxonomy.pressures.length > 0 ||
                chcSeed.taxonomy.interventions.length > 0 ||
                chcSeed.taxonomy.serviceFlows.length > 0 ||
                chcSeed.taxonomy.benefitPathways.length > 0) && (
                <div className="grid grid-cols-1 gap-1.5 rounded-md bg-white p-3 border border-teal-100 sm:grid-cols-2">
                  {chcSeed.taxonomy.pressures.length > 0 && (
                    <p>
                      <strong>Pressures:</strong> {chcSeed.taxonomy.pressures.join(', ')}
                    </p>
                  )}
                  {chcSeed.taxonomy.interventions.length > 0 && (
                    <p>
                      <strong>Interventions:</strong> {chcSeed.taxonomy.interventions.join(', ')}
                    </p>
                  )}
                  {chcSeed.taxonomy.serviceFlows.length > 0 && (
                    <p>
                      <strong>Service Flows:</strong> {chcSeed.taxonomy.serviceFlows.join(', ')}
                    </p>
                  )}
                  {chcSeed.taxonomy.benefitPathways.length > 0 && (
                    <p>
                      <strong>Benefit Pathways:</strong> {chcSeed.taxonomy.benefitPathways.join(', ')}
                    </p>
                  )}
                </div>
              )}
              {(cf.narratives.unacceptableChangeDefinition ||
                cf.narratives.bauCounterfactualRationale ||
                cf.narratives.irreversibilityAndNonUseNote) && (
                <div className="space-y-1.5 rounded-md bg-white p-3 border border-teal-100">
                  {cf.narratives.unacceptableChangeDefinition && (
                    <p>
                      <strong>Unacceptable change:</strong> {cf.narratives.unacceptableChangeDefinition}
                    </p>
                  )}
                  {cf.narratives.bauCounterfactualRationale && (
                    <p>
                      <strong>BAU counterfactual rationale:</strong> {cf.narratives.bauCounterfactualRationale}
                    </p>
                  )}
                  {cf.narratives.irreversibilityAndNonUseNote && (
                    <p>
                      <strong>Irreversibility &amp; non-use:</strong> {cf.narratives.irreversibilityAndNonUseNote}
                    </p>
                  )}
                </div>
              )}
              {flags.length > 0 && (
                <ul className="space-y-1.5">
                  {flags.map((flag) => (
                    <li
                      key={flag.code}
                      className={`rounded-md border p-2 ${
                        flag.severity === 'amber'
                          ? 'border-amber-200 bg-amber-50 text-amber-950'
                          : 'border-sky-200 bg-sky-50 text-sky-950'
                      }`}
                    >
                      <strong>{flag.tag}:</strong> {flag.message}{' '}
                      <span className="opacity-85">({flag.reviewerGuidance})</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })()}
      </section>
    </div>
  );
}
