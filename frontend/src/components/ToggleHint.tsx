import { useHints } from '../hooks/hintsContext'

export type HintTone = 'nominal' | 'emerald' | 'warn' | 'critical' | 'neutral'

const TONE_STYLES: Record<HintTone, { border: string; accent: string; bg: string }> = {
  nominal: {
    border: 'border-[var(--cae-accent-cyan-border)]',
    accent: 'text-[var(--cae-accent-cyan)]',
    bg: 'bg-[var(--cae-bg-chassis)]',
  },
  emerald: {
    border: 'border-[#10b981]',
    accent: 'text-[#10b981]',
    bg: 'bg-[var(--cae-bg-chassis)]',
  },
  warn: {
    border: 'border-[var(--cae-accent-amber-border)]',
    accent: 'text-[var(--cae-accent-amber)]',
    bg: 'bg-[var(--cae-bg-chassis)]',
  },
  critical: {
    border: 'border-[var(--cae-accent-crimson-border)]',
    accent: 'text-[var(--cae-accent-crimson)]',
    bg: 'bg-[var(--cae-bg-chassis)]',
  },
  neutral: {
    border: 'border-[var(--cae-border-strong)]',
    accent: 'text-[var(--cae-text-secondary)]',
    bg: 'bg-[var(--cae-bg-chassis)]',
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
      className={`border border-[var(--cae-border-hairline)] border-l-2 ${style.border} ${style.bg} px-2 py-1 text-[10px] leading-snug text-[var(--cae-text-secondary)] ${className}`}
    >
      {labelPrefix !== undefined && (
        <span className={`cae-status font-semibold uppercase tracking-wide mr-1.5 ${style.accent}`}>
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
        className={`border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] divide-y divide-[var(--cae-border-subtle)] ${className}`}
      >
        {options.map((opt) => {
          const isCurrent = opt.id === activeId
          return (
            <div
              key={String(opt.id)}
              className={`px-2 py-1.5 flex items-baseline gap-2 text-[10px] leading-snug ${
                isCurrent ? 'bg-[var(--cae-bg-elevated)] text-[var(--cae-text-primary)]' : 'text-[var(--cae-text-secondary)]'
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
