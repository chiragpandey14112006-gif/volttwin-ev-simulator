import { useHints } from '../hooks/hintsContext'

export type HintTone = 'nominal' | 'emerald' | 'warn' | 'critical' | 'neutral'

const TONE_STYLES: Record<HintTone, { border: string; accent: string; bg: string }> = {
  nominal: {
    border: 'border-l-[var(--cae-accent-primary)]',
    accent: 'text-[var(--cae-accent-primary)]',
    bg: 'bg-[var(--cae-bg-recessed)]',
  },
  emerald: {
    border: 'border-l-[var(--cae-status-nominal)]',
    accent: 'text-[var(--cae-status-nominal)]',
    bg: 'bg-[var(--cae-bg-recessed)]',
  },
  warn: {
    border: 'border-l-[var(--cae-status-caution)]',
    accent: 'text-[var(--cae-status-caution)]',
    bg: 'bg-[var(--cae-bg-recessed)]',
  },
  critical: {
    border: 'border-l-[var(--cae-status-fault)]',
    accent: 'text-[var(--cae-status-fault)]',
    bg: 'bg-[var(--cae-bg-recessed)]',
  },
  neutral: {
    border: 'border-l-[var(--cae-border-strong)]',
    accent: 'text-[var(--cae-text-secondary)]',
    bg: 'bg-[var(--cae-bg-recessed)]',
  },
}

export function ToggleHint({
  hint,
  active = false,
  tone = 'nominal',
  labelPrefix,
  className = '',
}: {
  hint: string
  active?: boolean
  tone?: HintTone
  labelPrefix?: string
  className?: string
}) {
  const { hintsEnabled } = useHints()
  if (!active && !hintsEnabled) return null

  const style = TONE_STYLES[tone]
  return (
    <div
      className={`border border-[var(--cae-border-hairline)] border-l-2 rounded-[var(--cae-radius-xs)] ${style.border} ${style.bg} px-2 py-1 text-[10px] leading-[1.35] text-[var(--cae-text-secondary)] ${className}`}
    >
      {labelPrefix !== undefined && (
        <span className={`cae-status font-semibold uppercase tracking-[0.06em] mr-1.5 ${style.accent}`}>
          {labelPrefix}
        </span>
      )}
      <span>{hint}</span>
    </div>
  )
}

export function ComplexControlCard({
  active = false,
  hint,
  tone = 'nominal',
  labelPrefix,
  className = '',
  children,
}: {
  active?: boolean
  hint: string
  tone?: HintTone
  labelPrefix?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {children}
      <ToggleHint
        hint={hint}
        active={active}
        tone={tone}
        labelPrefix={labelPrefix}
      />
    </div>
  )
}

export interface SegmentedHintOption {
  id: string | number
  label: string
  hint: string
}

export function SegmentedHintStrip({
  options,
  activeId,
  tone = 'nominal',
  alwaysShowActive = true,
  className = '',
}: {
  options: readonly SegmentedHintOption[]
  activeId: string | number
  tone?: HintTone
  alwaysShowActive?: boolean
  className?: string
}) {
  const { hintsEnabled } = useHints()
  const activeOpt = options.find((o) => o.id === activeId)

  if (!hintsEnabled && (!alwaysShowActive || activeOpt === undefined)) {
    return null
  }

  const style = TONE_STYLES[tone]

  if (hintsEnabled) {
    return (
      <div
        className={`border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)] ${className}`}
      >
        {options.map((opt) => {
          const isCurrent = opt.id === activeId
          return (
            <div
              key={String(opt.id)}
              className={`px-2 py-1 flex items-baseline gap-2 text-[10px] leading-[1.35] ${
                isCurrent ? 'bg-[var(--cae-bg-raised)] text-[var(--cae-text-primary)]' : 'text-[var(--cae-text-secondary)]'
              }`}
            >
              <span
                className={`cae-status font-semibold uppercase shrink-0 ${
                  isCurrent ? style.accent : 'text-[var(--cae-text-muted)]'
                }`}
              >
                {opt.label}
              </span>
              <span>{opt.hint}</span>
            </div>
          )
        })}
      </div>
    )
  }

  if (activeOpt === undefined) {
    return null
  }

  return (
    <ToggleHint
      active
      tone={tone}
      labelPrefix={activeOpt.label}
      hint={activeOpt.hint}
      className={className}
    />
  )
}
