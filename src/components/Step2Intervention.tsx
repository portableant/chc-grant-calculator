import { useState } from 'react';
import { AlertTriangle, Building2, ChevronDown, ChevronUp, Compass, Info, Users } from 'lucide-react';
import { CATCHMENT_PRESETS, getCatchmentPresetById } from '../data/catchmentPresets';
import { INTERVENTION_OPTIONS, formatGbp, type ScbaInput } from '../engine/scbaEngine';
import {
  buildStep2AlphaProposal,
  computeCounterfactualWelfare,
  evaluateCounterfactualGuardrails,
  resolveStep2Alpha,
  type ChcScbaSeedPayload,
} from '../lib/chcCounterfactual';
import { NumberInput } from './NumberInput';

interface Step2InterventionProps {
  input: ScbaInput;
  onChange: (patch: Partial<ScbaInput>) => void;
  reachConfirmed: boolean;
  onReachConfirmedChange: (confirmed: boolean) => void;
  chcSeed?: ChcScbaSeedPayload | null;
}

export function Step2Intervention({
  input,
  onChange,
  reachConfirmed,
  onReachConfirmedChange,
  chcSeed = null,
}: Step2InterventionProps) {
  const [drawerOpen, setDrawerOpen] = useState<boolean>(Boolean(chcSeed));
  const selectedPreset = getCatchmentPresetById(input.catchmentPresetId);
  const isUrgentRescue = input.interventionTypeId === 'urgent-rescue' || input.preventsClosure;
  const netAdditionalVisits = isUrgentRescue
    ? Math.max(0, input.projectedAnnualVisits)
    : Math.max(0, input.projectedAnnualVisits - input.currentAnnualVisits);

  const selectedIntervention =
    INTERVENTION_OPTIONS.find((opt) => opt.id === input.interventionTypeId) ??
    INTERVENTION_OPTIONS[1];
  const activeAlpha = input.customAlphaOverride ?? selectedIntervention.alpha;

  const cf = chcSeed?.heritageScienceCounterfactual;
  const alphaProposal = cf
    ? buildStep2AlphaProposal(
        cf.rateWithoutInterventionRw,
        cf.rateImprovedRn,
        activeAlpha,
      )
    : null;
  const cfWelfare = cf ? computeCounterfactualWelfare(cf) : null;
  const cfGuardrails = cf
    ? evaluateCounterfactualGuardrails(
        { ...cf, derivedAlpha: alphaProposal?.derivedAlpha },
        {
          hasOverlappingBenefitStreams:
            input.activeRegularParticipants > 0 || input.secondaryArchetypeId !== null,
          benefitPathways: chcSeed?.taxonomy.benefitPathways,
          isHeritageAtRisk2026: input.onHeritageAtRiskRegister,
        },
      )
    : [];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Step 2: What Changes? (Intervention &amp; Reach)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Define the marginal impact of your project. Green Book appraisal only counts{' '}
          <strong>additional</strong> or <strong>retained</strong> social value caused by the grant.
        </p>
      </div>

      {/* Intervention Type (Marginal Alpha) */}
      <section data-tour="intervention" className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">
          Intervention Type (Sets Marginal Factor α)
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {INTERVENTION_OPTIONS.map((opt) => {
            const selected = input.interventionTypeId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChange({
                    interventionTypeId: opt.id,
                    preventsClosure: opt.id === 'urgent-rescue',
                    customAlphaOverride: undefined,
                  })
                }
                aria-pressed={selected}
                className={`rounded-xl border p-4 text-left transition ${
                  selected
                    ? 'border-heritage-700 bg-heritage-50 ring-2 ring-heritage-700/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{opt.label}</span>
                  <span className="shrink-0 rounded-md bg-heritage-100 px-2 py-0.5 text-xs font-bold text-heritage-900">
                    {selected && input.customAlphaOverride !== undefined
                      ? `α = ${input.customAlphaOverride.toFixed(2)} (seed)`
                      : `α = ${opt.alpha.toFixed(2)}`}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600">{opt.description}</p>
              </button>
            );
          })}
        </div>

        {/* Heritage-Science Counterfactual Drawer (from ACH Seed) */}
        {chcSeed && cf && alphaProposal && cfWelfare && (
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-3">
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-teal-900">
                  Heritage-Science Counterfactual Drawer · [Heritage Science Sensitivity]
                </div>
                <div className="text-xs text-slate-700">
                  Seed from <strong>{chcSeed.taxonomy.achDomain}</strong> — Derived α ={' '}
                  <strong>{alphaProposal.derivedAlpha.toFixed(2)}</strong> (Active α ={' '}
                  <strong>{activeAlpha.toFixed(2)}</strong>
                  {input.customAlphaOverride !== undefined ? ', counterfactual accepted' : ', manual preset'})
                </div>
              </div>
              {drawerOpen ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-teal-800" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-teal-800" aria-hidden="true" />
              )}
            </button>

            {drawerOpen && (
              <div className="space-y-3 border-t border-teal-200/80 pt-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                  <div className="rounded-lg bg-white p-2.5 border border-teal-100">
                    <div className="text-[10px] font-medium uppercase text-slate-500">Rates (r_w / r_i / r_n)</div>
                    <div className="font-semibold text-slate-900">
                      {cf.rateWithoutInterventionRw.toFixed(2)} / {cf.rateStatusQuoRi.toFixed(2)} /{' '}
                      {cf.rateImprovedRn.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 border border-teal-100">
                    <div className="text-[10px] font-medium uppercase text-slate-500">W_rescue</div>
                    <div className="font-semibold text-slate-900">{formatGbp(cfWelfare.avoidedLossRescue)}</div>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 border border-teal-100">
                    <div className="text-[10px] font-medium uppercase text-slate-500">W_uplift</div>
                    <div className="font-semibold text-teal-800">{formatGbp(cfWelfare.marginalUplift)}</div>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 border border-teal-100">
                    <div className="text-[10px] font-medium uppercase text-slate-500">W_total</div>
                    <div className="font-semibold text-slate-900">{formatGbp(cfWelfare.totalWelfareGain)}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextAlpha = resolveStep2Alpha(alphaProposal, {
                        accepted: true,
                        manualAlpha: activeAlpha,
                      });
                      const closest = INTERVENTION_OPTIONS.reduce((best, opt) =>
                        Math.abs(opt.alpha - nextAlpha) < Math.abs(best.alpha - nextAlpha)
                          ? opt
                          : best,
                      );
                      onChange({
                        interventionTypeId: closest.id,
                        preventsClosure: closest.id === 'urgent-rescue',
                        customAlphaOverride: nextAlpha,
                      });
                    }}
                    className="rounded-lg bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-900"
                  >
                    Accept derived α ({alphaProposal.derivedAlpha.toFixed(2)})
                  </button>
                  {input.customAlphaOverride !== undefined && (
                    <button
                      type="button"
                      onClick={() => onChange({ customAlphaOverride: undefined })}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Keep manual preset α ({selectedIntervention.alpha.toFixed(2)})
                    </button>
                  )}
                </div>

                {/* Carried-over ACH Taxonomy Chips */}
                {(chcSeed.taxonomy.pressures.length > 0 ||
                  chcSeed.taxonomy.interventions.length > 0 ||
                  chcSeed.taxonomy.serviceFlows.length > 0 ||
                  chcSeed.taxonomy.benefitPathways.length > 0) && (
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-teal-100 bg-white p-3 text-[11px] sm:grid-cols-2">
                    {chcSeed.taxonomy.pressures.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-700">Pressures:</span>{' '}
                        <span className="text-slate-600">{chcSeed.taxonomy.pressures.join(', ')}</span>
                      </div>
                    )}
                    {chcSeed.taxonomy.interventions.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-700">Interventions:</span>{' '}
                        <span className="text-slate-600">{chcSeed.taxonomy.interventions.join(', ')}</span>
                      </div>
                    )}
                    {chcSeed.taxonomy.serviceFlows.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-700">Service Flows:</span>{' '}
                        <span className="text-slate-600">{chcSeed.taxonomy.serviceFlows.join(', ')}</span>
                      </div>
                    )}
                    {chcSeed.taxonomy.benefitPathways.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-700">Benefit Pathways:</span>{' '}
                        <span className="text-slate-600">{chcSeed.taxonomy.benefitPathways.join(', ')}</span>
                      </div>
                    )}
                  </div>
                )}

                {cfGuardrails.length > 0 && (
                  <ul className="space-y-1.5">
                    {cfGuardrails.map((flag) => (
                      <li
                        key={flag.code}
                        className={`rounded-lg border p-2 text-xs ${
                          flag.severity === 'amber'
                            ? 'border-amber-200 bg-amber-50 text-amber-950'
                            : 'border-sky-200 bg-sky-50 text-sky-950'
                        }`}
                      >
                        <strong>{flag.tag}:</strong> {flag.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Visitors & Wellbeing */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-heritage-700" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">Visitors &amp; Community Wellbeing</h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="currentVisits" className="block text-sm font-semibold text-slate-800">
              Current Annual Visits
            </label>
            <NumberInput
              id="currentVisits"
              min={0}
              step={500}
              value={input.currentAnnualVisits}
              onValueChange={(val) => onChange({ currentAnnualVisits: val })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
          </div>

          <div>
            <label htmlFor="projectedVisits" className="block text-sm font-semibold text-slate-800">
              Projected Annual Visits
            </label>
            <NumberInput
              id="projectedVisits"
              min={0}
              step={500}
              value={input.projectedAnnualVisits}
              onValueChange={(val) => onChange({ projectedAnnualVisits: val })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
          </div>

          <div>
            <label htmlFor="participants" className="block text-sm font-semibold text-slate-800">
              Regular Participants / Volunteers
            </label>
            <NumberInput
              id="participants"
              min={0}
              step={5}
              value={input.activeRegularParticipants}
              onValueChange={(val) => onChange({ activeRegularParticipants: val })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
            <p className="mt-1 text-xs text-slate-500">
              Sustained engagement feeds HM Treasury WELLBY valuation (0.03 uplift/yr).
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-heritage-700" aria-hidden="true" />
          <p>
            <strong>Additionality / Deadweight Check:</strong>{' '}
            {isUrgentRescue ? (
              <>
                Because this is an <strong>Urgent Rescue</strong> preventing closure, all{' '}
                <strong>{netAdditionalVisits.toLocaleString('en-GB')}</strong> projected annual
                visits (retained + new) are counted.
              </>
            ) : (
              <>
                Only the incremental increase of{' '}
                <strong>{netAdditionalVisits.toLocaleString('en-GB')}</strong> net additional
                annual visits is counted (projected minus current).
              </>
            )}
          </p>
        </div>
      </section>

      {/* Significance Reach & Catchment */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-heritage-700" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">
            Significance Reach (Non-Use Catchment)
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="catchmentPreset" className="block text-sm font-semibold text-slate-800">
              Significance Reach Preset
            </label>
            <select
              id="catchmentPreset"
              value={input.catchmentPresetId}
              onChange={(e) => {
                const preset = getCatchmentPresetById(e.target.value as typeof input.catchmentPresetId);
                onChange({
                  catchmentPresetId: preset.id,
                  catchmentHouseholds: preset.defaultHouseholds,
                });
                onReachConfirmedChange(!preset.requiresConfirmation);
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm"
            >
              {CATCHMENT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} ({preset.radiusDescription}) —{' '}
                  {preset.defaultHouseholds.toLocaleString('en-GB')} hh
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-600">{selectedPreset.guidanceNote}</p>
          </div>

          <div>
            <label htmlFor="catchmentHouseholds" className="block text-sm font-semibold text-slate-800">
              Catchment Households (Editable)
            </label>
            <NumberInput
              id="catchmentHouseholds"
              min={0}
              step={500}
              value={input.catchmentHouseholds}
              onValueChange={(val) => onChange({ catchmentHouseholds: val })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Override with exact ONS Census / Local Authority household figures if available.
            </p>
          </div>
        </div>

        {/* Live ONS Census 2021 & IMD Context Banner */}
        {(input.spatialContext?.districtHouseholds || input.spatialContext?.imdDecile) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-950">
            <div className="flex items-start gap-2">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
              <div className="space-y-0.5">
                {input.spatialContext.adminDistrict && input.spatialContext.districtHouseholds && (
                  <p>
                    <strong>ONS Census 2021 ({input.spatialContext.adminDistrict}):</strong>{' '}
                    {input.spatialContext.districtHouseholds.toLocaleString('en-GB')} households
                    {input.spatialContext.region ? ` • ${input.spatialContext.region}` : ''}
                  </p>
                )}
                {input.spatialContext.imdDecile && (
                  <p className="text-sky-900/85">
                    <strong>Deprivation Context (IMD):</strong> Decile{' '}
                    {input.spatialContext.imdDecile} of 10
                    {input.spatialContext.imdDecile <= 3
                      ? ' (among the 30% most deprived areas in England — strengthens NLHF/UKSPF distributional case)'
                      : input.spatialContext.imdDecile >= 8
                        ? ' (among the 30% least deprived areas in England)'
                        : ''}
                    {input.spatialContext.lsoaName ? ` • LSOA: ${input.spatialContext.lsoaName}` : ''}
                  </p>
                )}
              </div>
            </div>

            {input.spatialContext.districtHouseholds &&
              input.catchmentHouseholds !== input.spatialContext.districtHouseholds && (
                <button
                  type="button"
                  onClick={() => {
                    onChange({
                      catchmentPresetId: 'town-district',
                      catchmentHouseholds: input.spatialContext!.districtHouseholds!,
                    });
                    onReachConfirmedChange(true);
                  }}
                  className="shrink-0 rounded-md bg-sky-700 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:bg-sky-800"
                >
                  Use ONS figure (
                  {input.spatialContext.districtHouseholds.toLocaleString('en-GB')} hh)
                </button>
              )}
          </div>
        )}

        {selectedPreset.requiresConfirmation && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <input
              type="checkbox"
              checked={reachConfirmed}
              onChange={(e) => onReachConfirmedChange(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-amber-400 text-heritage-700"
            />
            <span>
              <strong className="inline-flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                Confirmation Required:
              </strong>{' '}
              I confirm this asset has documented {selectedPreset.label.toLowerCase()} recognition
              justifying a catchment of {input.catchmentHouseholds.toLocaleString('en-GB')}{' '}
              households.
            </span>
          </label>
        )}
      </section>
    </div>
  );
}
