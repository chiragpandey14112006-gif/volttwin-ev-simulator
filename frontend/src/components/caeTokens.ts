import type { PartStatus } from '../types/telemetry'

export type CaeTone = 'cyan' | 'amber' | 'crimson' | 'emerald' | 'muted'

export type CaeSemanticStatus = 'nominal' | 'caution' | 'fault'

export const CAE_SURFACES = {
  canvas: '#101216',
  panel: '#16191f',
  raised: '#1d2129',
  recessed: '#0c0e11',
  hover: '#232832',
  active: '#2a303c',
  chassis: '#101216',
  surface: '#16191f',
  elevated: '#1d2129',
} as const

export const CAE_BORDERS = {
  hairline: '#282e38',
  subtle: '#20252d',
  strong: '#39414f',
  active: '#4c5669',
} as const

export const CAE_TEXT = {
  primary: '#e4e7ec',
  secondary: '#98a2b3',
  muted: '#667085',
  inverse: '#101216',
} as const

export const CAE_STATUS_COLORS = {
  nominal: {
    hex: '#3a9d74',
    bg: 'rgba(58, 157, 116, 0.12)',
    border: 'rgba(58, 157, 116, 0.48)',
  },
  caution: {
    hex: '#d99026',
    bg: 'rgba(217, 144, 38, 0.12)',
    border: 'rgba(217, 144, 38, 0.5)',
  },
  fault: {
    hex: '#d44848',
    bg: 'rgba(212, 72, 72, 0.12)',
    border: 'rgba(212, 72, 72, 0.52)',
  },
  primary: {
    hex: '#4d8cc4',
    bg: 'rgba(77, 140, 196, 0.12)',
    border: 'rgba(77, 140, 196, 0.5)',
  },
} as const

export const CAE_TONE_TOKENS: Record<
  CaeTone,
  {
    color: string
    bg: string
    border: string
    cssColorVar: string
    cssBgVar: string
    cssBorderVar: string
  }
> = {
  cyan: {
    color: CAE_STATUS_COLORS.primary.hex,
    bg: CAE_STATUS_COLORS.primary.bg,
    border: CAE_STATUS_COLORS.primary.border,
    cssColorVar: 'var(--cae-accent-cyan)',
    cssBgVar: 'var(--cae-accent-cyan-bg)',
    cssBorderVar: 'var(--cae-accent-cyan-border)',
  },
  amber: {
    color: CAE_STATUS_COLORS.caution.hex,
    bg: CAE_STATUS_COLORS.caution.bg,
    border: CAE_STATUS_COLORS.caution.border,
    cssColorVar: 'var(--cae-accent-amber)',
    cssBgVar: 'var(--cae-accent-amber-bg)',
    cssBorderVar: 'var(--cae-accent-amber-border)',
  },
  crimson: {
    color: CAE_STATUS_COLORS.fault.hex,
    bg: CAE_STATUS_COLORS.fault.bg,
    border: CAE_STATUS_COLORS.fault.border,
    cssColorVar: 'var(--cae-accent-crimson)',
    cssBgVar: 'var(--cae-accent-crimson-bg)',
    cssBorderVar: 'var(--cae-accent-crimson-border)',
  },
  emerald: {
    color: CAE_STATUS_COLORS.nominal.hex,
    bg: CAE_STATUS_COLORS.nominal.bg,
    border: CAE_STATUS_COLORS.nominal.border,
    cssColorVar: 'var(--cae-status-nominal)',
    cssBgVar: 'var(--cae-status-nominal-bg)',
    cssBorderVar: 'var(--cae-status-nominal-border)',
  },
  muted: {
    color: CAE_TEXT.secondary,
    bg: CAE_SURFACES.recessed,
    border: CAE_BORDERS.hairline,
    cssColorVar: 'var(--cae-text-secondary)',
    cssBgVar: 'var(--cae-bg-recessed)',
    cssBorderVar: 'var(--cae-border-hairline)',
  },
}

export const CAE_RADII = {
  none: '0px',
  xs: '2px',
  sm: '3px',
  md: '4px',
} as const

export const CAE_SPACING = {
  xxs: 2,
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  panelPadding: 10,
  sectionGap: 10,
  controlGap: 6,
} as const

export const CAE_TYPOGRAPHY = {
  sans: '"Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  tabularVariant: 'tabular-nums',
} as const

export function statusToCaeTone(status: PartStatus): CaeTone {
  if (status === 'CRITICAL') return 'crimson'
  if (status === 'DEGRADED' || status === 'ELEVATED') return 'amber'
  return 'cyan'
}

export function statusToCaeColor(status: PartStatus): string {
  if (status === 'CRITICAL') return CAE_STATUS_COLORS.fault.hex
  if (status === 'DEGRADED' || status === 'ELEVATED') return CAE_STATUS_COLORS.caution.hex
  return CAE_STATUS_COLORS.primary.hex
}
