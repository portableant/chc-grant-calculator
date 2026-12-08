import { BookOpen, Check, HelpCircle, Landmark } from 'lucide-react';
import { type ScbaOutput, formatBcr, formatGbp } from '../engine/scbaEngine';

export interface StepMeta {
  number: 1 | 2 | 3 | 4;
  title: string;
  shortTitle: string;
}

export const WIZARD_STEPS: readonly StepMeta[] = [
  { number: 1, title: 'The Heritage Asset', shortTitle: 'Asset' },
  { number: 2, title: 'What Changes?', shortTitle: 'Intervention' },
  { number: 3, title: 'Costs & Timeframe', shortTitle: 'Costs' },
  { number: 4, title: 'Funder-Ready Report', shortTitle: 'Report' },
] as const;

interface HeaderProps {
  currentStep: 1 | 2 | 3 | 4;
  onStepSelect: (step: 1 | 2 | 3 | 4) => void;
  onStartTour: () => void;
  output: ScbaOutput;
}

export function Header({ currentStep, onStepSelect, onStartTour, output }: HeaderProps) {
  const bcr = output.central.bcr;
  const bcrTone =
    bcr === null
      ? 'bg-slate-100 text-slate-700 border-slate-300'
      : bcr >= 2
        ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
        : bcr >= 1
          ? 'bg-amber-50 text-amber-900 border-amber-300'
          : 'bg-rose-50 text-rose-900 border-rose-300';

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto max-w-5xl px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-heritage-700 text-white shadow-sm">
              <Landmark className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight text-slate-900 sm:text-lg">
                CHC Grant-Bid SCBA Calculator
              </h1>
              <p className="text-xs text-slate-600">
                HM Treasury Green Book &amp; DCMS Culture and Heritage Capital
              </p>
            </div>
          </div>

          {/* Utility Links + Live BCR Preview Pill */}
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <div className="flex items-center gap-2">
              <a
                href="./guide/"
                data-tour="guide-link"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-heritage-300 hover:bg-heritage-50 hover:text-heritage-900"
              >
                <BookOpen className="h-3.5 w-3.5 text-heritage-700" aria-hidden="true" />
                Guide
              </a>

              <button
                type="button"
                onClick={onStartTour}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-heritage-300 hover:bg-heritage-50 hover:text-heritage-900"
              >
                <HelpCircle className="h-3.5 w-3.5 text-heritage-700" aria-hidden="true" />
                Tour
              </button>
            </div>

            <div
              data-tour="bcr-pill"
              className={`flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-3 py-1.5 text-xs sm:w-auto sm:justify-start sm:rounded-full sm:px-3.5 sm:text-sm ${bcrTone}`}
              aria-live="polite"
            >
              <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-[11px] font-semibold uppercase tracking-wide sm:text-xs">
                  Central BCR
                </span>
                <span className="font-bold tabular-nums">{formatBcr(bcr)}</span>
              </div>
              <span className="hidden h-4 w-px bg-current opacity-30 sm:inline-block" aria-hidden="true" />
              <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-[11px] font-semibold uppercase tracking-wide sm:text-xs">
                  NPSV
                </span>
                <span className="font-semibold tabular-nums">
                  {formatGbp(output.central.npsv)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Step Progress Bar */}
        <nav aria-label="Wizard progress" className="mt-3">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {WIZARD_STEPS.map((step) => {
              const isCurrent = step.number === currentStep;
              const isCompleted = step.number < currentStep;
              return (
                <li key={step.number} className="flex">
                  <button
                    type="button"
                    onClick={() => onStepSelect(step.number)}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`group flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium leading-snug transition sm:text-sm ${
                      isCurrent
                        ? 'border-heritage-700 bg-heritage-50 text-heritage-900 shadow-sm'
                        : isCompleted
                          ? 'border-heritage-200 bg-white text-heritage-800 hover:bg-heritage-50'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isCurrent
                          ? 'bg-heritage-700 text-white'
                          : isCompleted
                            ? 'bg-heritage-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {isCompleted ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : step.number}
                    </span>
                    <span className="min-w-0 break-words">{step.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </header>
  );
}
