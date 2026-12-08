import { PoundSterling, Clock, HeartHandshake } from 'lucide-react';
import {
  type AppraisalPeriodYears,
  type ScbaInput,
  type ScbaOutput,
  formatGbp,
} from '../engine/scbaEngine';

interface Step3CostsProps {
  input: ScbaInput;
  output: ScbaOutput;
  onChange: (patch: Partial<ScbaInput>) => void;
}

export function Step3Costs({ input, output, onChange }: Step3CostsProps) {
  const periods: { years: AppraisalPeriodYears; title: string; subtitle: string }[] = [
    {
      years: 10,
      title: '10-Year Appraisal Window',
      subtitle: 'Recommended for minor fabric repairs, interpretation, and community upgrades.',
    },
    {
      years: 30,
      title: '30-Year Appraisal Window',
      subtitle: 'Standard HM Treasury Green Book horizon for major capital restoration works.',
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Step 3: Project Costs &amp; Timeframe</h2>
        <p className="mt-1 text-sm text-slate-600">
          Enter capital and ongoing running costs. HM Treasury Green Book optimism bias (+10%
          Central, +20% Conservative) and 3.5% social discounting are applied automatically.
        </p>
      </div>

      {/* Capital & Operating Costs */}
      <section
        data-tour="step3-costs"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2">
          <PoundSterling className="h-5 w-5 text-heritage-700" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">Capital &amp; Running Costs (GBP)</h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="capexGbp" className="block text-sm font-semibold text-slate-800">
              Total Capital Cost — CapEx (£, Year 0)
            </label>
            <input
              id="capexGbp"
              type="number"
              min={0}
              step={10000}
              value={input.capexGbp}
              onChange={(e) => onChange({ capexGbp: Math.max(0, Number(e.target.value) || 0) })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
            <p className="mt-1 text-xs text-slate-500">
              Central scenario includes +10% optimism bias ({formatGbp(output.central.pvCapex)}).
            </p>
          </div>

          <div>
            <label htmlFor="annualOpexGbp" className="block text-sm font-semibold text-slate-800">
              Ongoing Annual Maintenance / OpEx Change (£/yr)
            </label>
            <input
              id="annualOpexGbp"
              type="number"
              min={0}
              step={500}
              value={input.annualOpexGbp}
              onChange={(e) =>
                onChange({ annualOpexGbp: Math.max(0, Number(e.target.value) || 0) })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
            <p className="mt-1 text-xs text-slate-500">
              Discounted over {input.appraisalPeriodYears} years at 3.5% (
              {formatGbp(output.central.pvOpex)} PV).
            </p>
          </div>
        </div>
      </section>

      {/* Appraisal Period */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-heritage-700" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">Appraisal Period</h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {periods.map((p) => {
            const selected = input.appraisalPeriodYears === p.years;
            return (
              <button
                key={p.years}
                type="button"
                onClick={() => onChange({ appraisalPeriodYears: p.years })}
                aria-pressed={selected}
                className={`rounded-xl border p-4 text-left transition ${
                  selected
                    ? 'border-heritage-700 bg-heritage-50 ring-2 ring-heritage-700/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-bold text-slate-900">{p.title}</div>
                <p className="mt-1 text-xs text-slate-600">{p.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Volunteer In-Kind Contribution */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HeartHandshake className="h-5 w-5 text-heritage-700" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900">
              Volunteer Hours During Delivery (NLHF In-Kind Valuation)
            </h3>
          </div>
          <span className="rounded-full bg-heritage-100 px-3 py-1 text-xs font-bold text-heritage-900">
            In-Kind Value: {formatGbp(output.volunteerInKind.totalValueGbp)}
          </span>
        </div>

        <p className="text-xs text-slate-600">
          Valued transparently as a memo item at standard NLHF daily rates (7.5 hrs/day): £150/day
          general, £350/day skilled, £500/day professional.
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="volGeneral" className="block text-sm font-semibold text-slate-800">
              General Volunteer Hours
            </label>
            <input
              id="volGeneral"
              type="number"
              min={0}
              step={15}
              value={input.volunteerHoursGeneral}
              onChange={(e) =>
                onChange({ volunteerHoursGeneral: Math.max(0, Number(e.target.value) || 0) })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
            <p className="mt-1 text-xs text-slate-500">
              £150/day → {formatGbp(output.volunteerInKind.generalValueGbp)}
            </p>
          </div>

          <div>
            <label htmlFor="volSkilled" className="block text-sm font-semibold text-slate-800">
              Skilled Volunteer Hours
            </label>
            <input
              id="volSkilled"
              type="number"
              min={0}
              step={15}
              value={input.volunteerHoursSkilled}
              onChange={(e) =>
                onChange({ volunteerHoursSkilled: Math.max(0, Number(e.target.value) || 0) })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
            <p className="mt-1 text-xs text-slate-500">
              £350/day → {formatGbp(output.volunteerInKind.skilledValueGbp)}
            </p>
          </div>

          <div>
            <label htmlFor="volProf" className="block text-sm font-semibold text-slate-800">
              Professional Volunteer Hours
            </label>
            <input
              id="volProf"
              type="number"
              min={0}
              step={7.5}
              value={input.volunteerHoursProfessional}
              onChange={(e) =>
                onChange({ volunteerHoursProfessional: Math.max(0, Number(e.target.value) || 0) })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 shadow-sm"
            />
            <p className="mt-1 text-xs text-slate-500">
              £500/day → {formatGbp(output.volunteerInKind.professionalValueGbp)}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
