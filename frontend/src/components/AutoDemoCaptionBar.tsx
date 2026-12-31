import { Radio } from 'lucide-react'

export interface AutoDemoStepMeta {
  stepIndex: number
  totalSteps: number
  codeLabel: string
  title: string
  caption: string
  phaseTag: string
}

interface AutoDemoCaptionBarProps {
  step: AutoDemoStepMeta
  progressPct: number
  exitHint?: string
  telemetryBadge?: string
}

export function AutoDemoCaptionBar({
  step,
  progressPct,
  exitHint = 'CLICK OR PRESS ANY KEY TO EXIT',
  telemetryBadge,
}: AutoDemoCaptionBarProps) {
  const clampedPct = Math.min(Math.max(progressPct, 0), 100)

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Auto-Demo Showcase Narration"
      className="pointer-events-none w-full max-w-2xl border border-[#38BDF8]/80 bg-[#0B0E11] px-4 py-2.5 shadow-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[#222933] pb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
          <span className="text-[10px] font-mono font-semibold uppercase tracking-widest text-[#38BDF8] tabular-nums shrink-0">
            {step.codeLabel}
          </span>
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#E6EDF3] truncate">
            {step.title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
          {telemetryBadge && (
            <span className="border border-[#E59A2B]/60 bg-[#171C24] px-1.5 py-px text-[9px] font-mono uppercase text-[#E59A2B] tabular-nums">
              {telemetryBadge}
            </span>
          )}
          <span className="border border-[#222933] bg-[#171C24] px-1.5 py-px text-[9px] font-mono uppercase text-[#8B949E]">
            {step.phaseTag}
          </span>
          <span className="text-[9px] font-mono uppercase tracking-wider text-[#8B949E]">
            {exitHint}
          </span>
        </div>
      </div>

      <p className="mt-1.5 text-xs font-mono leading-relaxed text-[#E6EDF3]">{step.caption}</p>

      <div className="mt-2 flex items-center gap-2">
        <div className="h-1 flex-1 bg-[#171C24] overflow-hidden">
          <div
            className="h-full bg-[#38BDF8] transition-all duration-100"
            style={{ width: `${clampedPct.toFixed(1)}%` }}
          />
        </div>
        <span className="text-[9px] font-mono tabular-nums text-[#8B949E]">
          {step.stepIndex + 1}/{step.totalSteps}
        </span>
      </div>
    </div>
  )
}
