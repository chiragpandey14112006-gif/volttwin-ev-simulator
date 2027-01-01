import type { LucideIcon } from 'lucide-react'
import type { CaeTone } from './caeTokens'

const TONE_COLOR_CSS: Record<CaeTone, string> = {
  cyan: 'var(--cae-accent-cyan)',
  amber: 'var(--cae-accent-amber)',
  crimson: 'var(--cae-accent-crimson)',
  emerald: 'var(--cae-status-nominal)',
  muted: 'var(--cae-text-secondary)',
}

const TONE_BG_CSS: Record<CaeTone, string> = {
  cyan: 'var(--cae-accent-cyan-bg)',
  amber: 'var(--cae-accent-amber-bg)',
  crimson: 'var(--cae-accent-crimson-bg)',
  emerald: 'var(--cae-status-nominal-bg)',
  muted: 'var(--cae-bg-recessed)',
}

const TONE_BORDER_CSS: Record<CaeTone, string> = {
  cyan: 'var(--cae-accent-cyan-border)',
  amber: 'var(--cae-accent-amber-border)',
  crimson: 'var(--cae-accent-crimson-border)',
  emerald: 'var(--cae-status-nominal-border)',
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
    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--cae-border-hairline)]">
      <div className="flex items-center gap-1.5 min-w-0 text-[10px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-secondary)]">
        {Icon && (
          <Icon
            className="h-3 w-3 shrink-0"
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
      className="inline-flex items-center px-1.5 py-[1px] border rounded-[var(--cae-radius-xs)] text-[9px] cae-status font-semibold uppercase tracking-[0.06em] leading-tight shrink-0"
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
      className="h-4 w-7 shrink-0 border rounded-[var(--cae-radius-xs)] p-[2px] flex items-center transition-colors hover:border-[var(--cae-border-active)] active:translate-y-px cursor-pointer"
      style={{
        borderColor: checked ? activeColor : 'var(--cae-border-strong)',
        backgroundColor: 'var(--cae-bg-recessed)',
        justifyContent: checked ? 'flex-end' : 'flex-start',
      }}
    >
      <span
        className="h-2.5 w-2.5 rounded-[1px] transition-colors"
        style={{ backgroundColor: checked ? activeColor : 'var(--cae-text-muted)' }}
      />
    </button>
  )
}

export function CaeButton({
  children,
  active = false,
  tone = 'cyan',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean
  tone?: 'cyan' | 'amber' | 'crimson'
}) {
  return (
    <button
      type="button"
      data-active={active ? 'true' : 'false'}
      data-tone={tone}
      className={`cae-detent h-6 px-2 gap-1.5 cae-status text-[10px] font-medium uppercase tracking-[0.06em] cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function CaeSegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  tone = 'cyan',
  className = '',
}: {
  options: ReadonlyArray<{ id: T; label: string; title?: string; tone?: 'cyan' | 'amber' | 'crimson' }>
  value: T
  onChange: (value: T) => void
  tone?: 'cyan' | 'amber' | 'crimson'
  className?: string
}) {
  return (
    <div className={`cae-well inline-flex items-center p-[2px] gap-[2px] ${className}`}>
      {options.map((opt) => (
        <button
          key={String(opt.id)}
          type="button"
          title={opt.title ?? opt.label}
          data-active={value === opt.id ? 'true' : 'false'}
          data-tone={opt.tone ?? tone}
          onClick={() => onChange(opt.id)}
          className="cae-detent cae-detent-segment h-6 px-2 cae-status text-[10px] font-medium uppercase tracking-[0.05em] cursor-pointer"
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function CaeSlider({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input type="range" className={`cae-slider ${className}`} {...props} />
}
