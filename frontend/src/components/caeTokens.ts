import type { PartStatus } from '../types/telemetry'

export type CaeTone = 'cyan' | 'amber' | 'crimson' | 'emerald' | 'muted'

export function statusToCaeTone(status: PartStatus): CaeTone {
  if (status === 'CRITICAL') return 'crimson'
  if (status === 'DEGRADED' || status === 'ELEVATED') return 'amber'
  return 'cyan'
}

export function statusToCaeColor(status: PartStatus): string {
  if (status === 'CRITICAL') return '#ef4444'
  if (status === 'DEGRADED' || status === 'ELEVATED') return '#e59a2b'
  return '#38bdf8'
}
