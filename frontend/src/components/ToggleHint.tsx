import { useHints } from '../hooks/hintsContext'

export type HintTone = 'nominal' | 'emerald' | 'warn' | 'critical' | 'neutral'

const TONE_STYLES: Record<HintTone, { border: string; accent: string; bg: string }> = {
  nominal: {
    border: 'border-[#38BDF8]',
    accent: 'text-[#38BDF8]',
    bg: 'bg-[#0E151D]',
  },
  emerald: {
    border: 'border-[#10B981]',
    accent: 'text-[#10B981]',
    bg: 'bg-[#0B1713]',
  },
  warn: {
    border: 'border-[#F59E0B]',
    accent: 'text-[#F59E0B]',
    bg: 'bg-[#17130C]',
  },
  critical: {
    border: 'border-[#EF4444]',
    accent: 'text-[#EF4444]',
    bg: 'bg-[#1A0F12]',
  },
  neutral: {
    border: 'border-[#334155]',
    accent: 'text-[#8B949E]',
    bg: 'bg-[#0B0E11]',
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
      className={`border-l-2 ${style.border} ${style.bg} px-2.5 py-1.5 text-[10px] leading-snug text-[#9FB0C3] ${className}`}
    >
      {labelPrefix !== undefined && (
        <span className={`font-mono font-semibold uppercase tracking-wide mr-1.5 ${style.accent}`}>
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
        className={`border border-[#222933] bg-[#0B0E11] divide-y divide-[#171C24] ${className}`}
      >
        {options.map((opt) => {
          const isCurrent = opt.id === activeId
          return (
            <div
              key={String(opt.id)}
              className={`px-2.5 py-1.5 flex items-baseline gap-2 text-[10px] leading-snug ${
                isCurrent ? 'bg-[#121923] text-[#E6EDF3]' : 'text-[#8B949E]'
              }`}
            >
              <span
                className={`font-mono font-semibold uppercase shrink-0 ${
                  isCurrent ? style.accent : 'text-[#8B949E]'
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
