import { ChevronLeft, ChevronRight } from 'lucide-react'

interface CollapsibleSideDrawerProps {
  side: 'left' | 'right'
  open: boolean
  title: string
  badge?: string
  badgeTone?: 'cyan' | 'amber' | 'crimson'
  openWidthCss?: string
  onToggle: () => void
  children: React.ReactNode
}

const DEFAULT_OPEN_WIDTH: Record<'left' | 'right', string> = {
  left: 'var(--rail-left-w, 260px)',
  right: 'var(--rail-right-w, 300px)',
}

const BADGE_COLOR: Record<'cyan' | 'amber' | 'crimson', string> = {
  cyan: 'var(--cae-accent-primary)',
  amber: 'var(--cae-status-caution)',
  crimson: 'var(--cae-status-fault)',
}

export function CollapsibleSideDrawer({
  side,
  open,
  title,
  badge,
  badgeTone = 'cyan',
  openWidthCss,
  onToggle,
  children,
}: CollapsibleSideDrawerProps) {
  const targetWidth = openWidthCss ?? DEFAULT_OPEN_WIDTH[side]
  const borderClass =
    side === 'left'
      ? 'border-r border-[var(--cae-border-hairline)]'
      : 'border-l border-[var(--cae-border-hairline)]'
  const CollapseIcon = side === 'left' ? ChevronLeft : ChevronRight
  const ExpandIcon = side === 'left' ? ChevronRight : ChevronLeft
  const hotkeyLabel = side === 'left' ? '[' : ']'

  return (
    <aside
      aria-label={`${title} Drawer`}
      className={`relative z-10 shrink-0 h-full overflow-hidden bg-[var(--cae-bg-panel)] ${borderClass} transition-[width] duration-150 ease-out`}
      style={{ width: open ? targetWidth : '26px' }}
    >
      <div
        aria-hidden={!open}
        className={`h-full flex flex-col overflow-hidden transition-opacity duration-100 ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none select-none'
        }`}
        style={{ width: targetWidth }}
      >
        <div className="shrink-0 h-[30px] border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] px-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[9.5px] cae-status font-semibold uppercase tracking-[0.1em] text-[var(--cae-text-secondary)] truncate">
              {title}
            </span>
            {badge !== undefined && (
              <span
                className="shrink-0 px-1.5 py-px border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] text-[8.5px] cae-telemetry font-semibold uppercase"
                style={{ color: BADGE_COLOR[badgeTone] }}
              >
                {badge}
              </span>
            )}
          </div>

          <button
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={onToggle}
            title={`Collapse ${title} drawer [${hotkeyLabel}]`}
            aria-label={`Collapse ${title} drawer`}
            className="cae-detent h-5 w-5 shrink-0 cursor-pointer"
          >
            <CollapseIcon className="h-3 w-3" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-[var(--cae-bg-panel)]">
          {children}
        </div>
      </div>

      {!open && (
        <button
          type="button"
          onClick={onToggle}
          title={`Expand ${title} drawer [${hotkeyLabel}]`}
          aria-label={`Expand ${title} drawer`}
          className="absolute inset-0 flex flex-col items-center justify-between py-2 bg-[var(--cae-bg-panel)] hover:bg-[var(--cae-bg-raised)] text-[var(--cae-text-secondary)] hover:text-[var(--cae-text-primary)] transition-colors cursor-pointer"
        >
          <span className="flex items-center justify-center h-[18px] w-[18px] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] text-[var(--cae-accent-primary)]">
            <ExpandIcon className="h-3 w-3" />
          </span>

          <span
            className="text-[9px] cae-status font-medium uppercase tracking-[0.14em] whitespace-nowrap"
            style={{ writingMode: 'vertical-rl', transform: side === 'left' ? 'rotate(180deg)' : 'none' }}
          >
            {title}
          </span>

          {badge !== undefined ? (
            <span
              className="h-2 w-2 rounded-[1px] shrink-0"
              style={{ backgroundColor: BADGE_COLOR[badgeTone] }}
              title={badge}
            />
          ) : (
            <span className="text-[8.5px] cae-telemetry text-[var(--cae-text-muted)]">
              {hotkeyLabel}
            </span>
          )}
        </button>
      )}
    </aside>
  )
}
