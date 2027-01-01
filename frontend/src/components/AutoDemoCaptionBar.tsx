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
      className="pointer-events-none w-full max-w-2xl border border-[var(--cae-border-strong)] border-l-2 border-l-[var(--cae-accent-primary)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-3.5 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--cae-border-hairline)] pb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-3.5 w-3.5 text-[var(--cae-accent-primary)] shrink-0" />
          <span className="text-[10px] cae-telemetry font-semibold uppercase tracking-[0.08em] text-[var(--cae-accent-primary)] shrink-0">
            {step.codeLabel}
          </span>
          <span className="text-[11px] cae-status font-semibold uppercase tracking-[0.04em] text-[var(--cae-text-primary)] truncate">
            {step.title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 max-w-full">
          {telemetryBadge && (
            <span className="border border-[var(--cae-status-caution-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-1.5 py-px text-[9px] cae-telemetry uppercase text-[var(--cae-status-caution)]">
              {telemetryBadge}
            </span>
          )}
          <span className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-raised)] px-1.5 py-px text-[9px] cae-status uppercase text-[var(--cae-text-secondary)]">
            {step.phaseTag}
          </span>
          <span className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)]">
            {exitHint}
          </span>
        </div>
      </div>

      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--cae-text-primary)]">{step.caption}</p>

      <div className="mt-1.5 flex items-center gap-2">
        <div className="h-1 flex-1 rounded-[1px] bg-[var(--cae-bg-recessed)] overflow-hidden">
          <div
            className="h-full bg-[var(--cae-accent-primary)] transition-all duration-100"
            style={{ width: `${clampedPct.toFixed(1)}%` }}
          />
        </div>
        <span className="text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
          {step.stepIndex + 1}/{step.totalSteps}
        </span>
      </div>
    </div>
  )
}
