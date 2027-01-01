import { Crosshair, Eye, EyeOff, RotateCcw, X } from 'lucide-react'
import { useHints } from '../../hooks/hintsContext'
import { ToggleHint } from '../ToggleHint'
import type { SwapDeltaInfo, VehicleWeightBalance } from './cogPhysics'

function formatSignedInt(val: number, unit: string): string {
  if (val === 0) return `0 ${unit}`
  return `${val > 0 ? '+' : ''}${val} ${unit}`
}

function formatSignedInrLakhs(val: number): string {
  if (Math.abs(val) < 0.005) return '₹0.00 L'
  const sign = val > 0 ? '+' : '-'
  return `${sign}₹${Math.abs(val).toFixed(2)} L`
}

export function DesignViewportOverlay({
  prototypeLabel,
  installedCount,
  totalCount,
  showBodyShell,
  showCoG,
  weightBalance,
  swapDelta,
  explodedFactor,
  onToggleBodyShell,
  onToggleCoG,
  onDismissSwapDelta,
  onExplodedFactorChange,
  onResetCamera,
}: {
  prototypeLabel: string
  installedCount: number
  totalCount: number
  showBodyShell: boolean
  showCoG: boolean
  weightBalance: VehicleWeightBalance | null
  swapDelta: SwapDeltaInfo | null
  explodedFactor: number
  onToggleBodyShell: () => void
  onToggleCoG: () => void
  onDismissSwapDelta?: () => void
  onExplodedFactorChange: (factor: number) => void
  onResetCamera: () => void
}) {
  const { hintsEnabled } = useHints()

  return (
    <div className="pointer-events-none w-full max-w-full flex flex-col items-center gap-1">
      {swapDelta !== null && (
        <div
          className="pointer-events-auto border border-[var(--cae-border-strong)] border-l-2 border-l-[var(--cae-accent-primary)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2.5 py-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 max-w-full"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-1.5 text-[9px] cae-status uppercase">
            <span className="text-[var(--cae-accent-primary)] font-semibold">SWAP</span>
            <span className="text-[var(--cae-text-primary)] font-semibold truncate max-w-[170px]">
              {swapDelta.title}
            </span>
          </div>

          <div className="flex items-center gap-2 text-[10px] cae-telemetry pl-2 border-l border-[var(--cae-border-hairline)]">
            <span
              style={{
                color:
                  swapDelta.massDeltaKg > 0
                    ? 'var(--cae-status-caution)'
                    : swapDelta.massDeltaKg < 0
                      ? 'var(--cae-status-nominal)'
                      : 'var(--cae-text-secondary)',
              }}
            >
              {formatSignedInt(swapDelta.massDeltaKg, 'kg')}
            </span>
            <span className="text-[var(--cae-border-strong)]">·</span>
            <span
              style={{
                color:
                  swapDelta.rangeDeltaKm > 0
                    ? 'var(--cae-status-nominal)'
                    : swapDelta.rangeDeltaKm < 0
                      ? 'var(--cae-status-caution)'
                      : 'var(--cae-text-secondary)',
              }}
            >
              {formatSignedInt(swapDelta.rangeDeltaKm, 'km range')}
            </span>
            <span className="text-[var(--cae-border-strong)]">·</span>
            <span
              style={{
                color:
                  swapDelta.costDeltaLakhs > 0
                    ? 'var(--cae-status-caution)'
                    : swapDelta.costDeltaLakhs < 0
                      ? 'var(--cae-status-nominal)'
                      : 'var(--cae-text-secondary)',
              }}
            >
              {formatSignedInrLakhs(swapDelta.costDeltaLakhs)} INR
            </span>
          </div>

          {onDismissSwapDelta && (
            <button
              type="button"
              onClick={onDismissSwapDelta}
              aria-label="Dismiss swap delta badge"
              className="text-[var(--cae-text-muted)] hover:text-[var(--cae-text-primary)] cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {showCoG && weightBalance !== null && (
        <div className="pointer-events-auto border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2.5 py-1 flex items-center gap-2.5 max-w-full overflow-x-auto cae-no-scrollbar whitespace-nowrap">
          <div className="flex items-center gap-1 text-[9px] cae-status uppercase shrink-0">
            <Crosshair className="h-3 w-3 text-[var(--cae-status-caution)]" />
            <span className="text-[var(--cae-text-secondary)]">AXLE BIAS</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] cae-telemetry font-semibold text-[var(--cae-accent-primary)]">
              F {weightBalance.frontPct.toFixed(1)}%
            </span>

            <div className="relative w-24 h-1.5 rounded-[1px] bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)] flex overflow-hidden">
              <div
                className="h-full bg-[var(--cae-accent-primary)] transition-[width] duration-200"
                style={{ width: `${weightBalance.frontPct}%` }}
              />
              <div
                className="h-full bg-[var(--cae-status-caution)] transition-[width] duration-200"
                style={{ width: `${weightBalance.rearPct}%` }}
              />
              <div
                className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] bg-[var(--cae-text-primary)]"
                title="50/50 balanced target"
              />
            </div>

            <span className="text-[10px] cae-telemetry font-semibold text-[var(--cae-status-caution)]">
              R {weightBalance.rearPct.toFixed(1)}%
            </span>
          </div>

          <div className="flex items-center gap-2 pl-2 border-l border-[var(--cae-border-hairline)] text-[9.5px] cae-telemetry text-[var(--cae-text-secondary)] shrink-0">
            <span>
              CoG H:{' '}
              <strong className="text-[var(--cae-text-primary)]">
                {weightBalance.cogHeightMm} mm
              </strong>
            </span>
            <span>·</span>
            <span>{weightBalance.totalMassKg} kg</span>
          </div>
        </div>
      )}

      {(hintsEnabled || !showBodyShell) && (
        <div className="pointer-events-none flex flex-col gap-1 max-w-full">
          <ToggleHint
            active={!showBodyShell}
            labelPrefix={showBodyShell ? 'Body Shell' : 'X-Ray Shell Off'}
            hint="Toggles translucent outer body shell to reveal internal EV hardware."
          />
          {hintsEnabled && (
            <ToggleHint
              active
              labelPrefix="CoG / Explode"
              hint="Visualizes dynamic 3D Center-of-Gravity marker, axle mass split, or exploded assemblies."
            />
          )}
        </div>
      )}

      <div className="pointer-events-auto max-w-full border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2 py-1 flex items-center gap-1.5 overflow-x-auto cae-no-scrollbar whitespace-nowrap">
        <div className="flex items-center gap-1.5 pr-2 border-r border-[var(--cae-border-hairline)] shrink-0">
          <span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--cae-accent-primary)]" />
          <span className="text-[10px] cae-status font-semibold text-[var(--cae-text-primary)]">
            {prototypeLabel}
          </span>
          <span className="text-[9.5px] cae-telemetry text-[var(--cae-text-secondary)]">
            {installedCount}/{totalCount}
          </span>
        </div>

        <button
          type="button"
          data-active={showBodyShell ? 'true' : 'false'}
          data-tone="cyan"
          onClick={onToggleBodyShell}
          className="cae-detent h-[22px] px-2 gap-1 text-[9.5px] cae-status uppercase tracking-wide shrink-0 cursor-pointer"
        >
          {showBodyShell ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          <span>Shell</span>
        </button>

        <button
          type="button"
          data-active={showCoG ? 'true' : 'false'}
          data-tone="amber"
          onClick={onToggleCoG}
          title="Toggle live 3D Center-of-Gravity datum sphere & Front/Rear weight balance bar"
          className="cae-detent h-[22px] px-2 gap-1 text-[9.5px] cae-status uppercase tracking-wide shrink-0 cursor-pointer"
        >
          <Crosshair className="h-3 w-3" />
          <span>CoG &amp; F/R</span>
        </button>

        <label className="flex items-center gap-1.5 pl-2 border-l border-[var(--cae-border-hairline)] text-[9.5px] cae-status uppercase text-[var(--cae-text-secondary)] shrink-0">
          <span>Explode</span>
          <input
            type="range"
            aria-label="Explode 24 Parts"
            min={0}
            max={1}
            step={0.05}
            value={explodedFactor}
            onChange={(e) => onExplodedFactorChange(Number(e.target.value))}
            className="cae-slider w-14"
          />
        </label>

        <button
          type="button"
          data-active="false"
          data-tone="cyan"
          onClick={onResetCamera}
          className="cae-detent h-[22px] px-2 gap-1 text-[9.5px] cae-status uppercase tracking-wide shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  )
}
