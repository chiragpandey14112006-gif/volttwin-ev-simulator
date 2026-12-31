import type { LucideIcon } from 'lucide-react'
import type { CaeTone } from './caeTokens'

const TONE_COLOR_CSS: Record<CaeTone, string> = {
  cyan: 'var(--cae-accent-cyan)',
  amber: 'var(--cae-accent-amber)',
  crimson: 'var(--cae-accent-crimson)',
  emerald: '#10b981',
  muted: 'var(--cae-text-secondary)',
}

const TONE_BG_CSS: Record<CaeTone, string> = {
  cyan: 'var(--cae-accent-cyan-bg)',
  amber: 'var(--cae-accent-amber-bg)',
  crimson: 'var(--cae-accent-crimson-bg)',
  emerald: 'rgba(16, 185, 129, 0.12)',
  muted: 'var(--cae-bg-chassis)',
}

const TONE_BORDER_CSS: Record<CaeTone, string> = {
  cyan: 'var(--cae-accent-cyan-border)',
  amber: 'var(--cae-accent-amber-border)',
  crimson: 'var(--cae-accent-crimson-border)',
  emerald: 'rgba(16, 185, 129, 0.55)',
  muted: 'var(--cae-border-hairline)',
}

export function CaeSectionHeader({
  icon: Icon,
  title,
  right,
  tone = 'cyan',
}: {
  icon?: LucideIcon
  title: string
  right?: React.ReactNode
  tone?: CaeTone
}) {
  return (
    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--cae-border-hairline)]">
      <div className="flex items-center gap-1.5 min-w-0 text-[10px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-secondary)]">
        {Icon && (
          <Icon
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: TONE_COLOR_CSS[tone] }}
          />
        )}
        <span className="truncate">{title}</span>
      </div>
      {right !== undefined && <div className="shrink-0">{right}</div>}
    </div>
  )
}

export function CaeStatusBadge({
  label,
  tone = 'cyan',
}: {
  label: string
  tone?: CaeTone
}) {
  return (
    <span
      className="inline-flex items-center px-1.5 py-px border text-[9px] cae-status font-semibold uppercase tracking-wider shrink-0"
      style={{
        color: TONE_COLOR_CSS[tone],
        borderColor: TONE_BORDER_CSS[tone],
        backgroundColor: TONE_BG_CSS[tone],
      }}
    >
      {label}
    </span>
  )
}

export function CaeTactileSwitch({
  checked,
  onToggle,
  tone = 'cyan',
  ariaLabel,
  stopPropagation = false,
}: {
  checked: boolean
  onToggle: () => void
  tone?: 'cyan' | 'amber' | 'crimson'
  ariaLabel?: string
  stopPropagation?: boolean
}) {
  const activeColor = TONE_COLOR_CSS[tone]
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={(e) => {
        if (stopPropagation) e.stopPropagation()
        onToggle()
      }}
      className="h-4 w-8 shrink-0 border p-0.5 flex items-center transition-colors"
      style={{
        borderColor: checked ? activeColor : 'var(--cae-border-strong)',
        backgroundColor: 'var(--cae-bg-recessed)',
        justifyContent: checked ? 'flex-end' : 'flex-start',
      }}
    >
      <span
        className="h-2.5 w-3 transition-colors"
        style={{ backgroundColor: checked ? activeColor : 'var(--cae-text-muted)' }}
      />
    </button>
  )
}
