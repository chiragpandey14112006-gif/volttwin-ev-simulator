import { Eye, EyeOff, RotateCcw } from 'lucide-react'
import { useHints } from '../../hooks/hintsContext'
import { ToggleHint } from '../ToggleHint'

export function DesignViewportOverlay({
  prototypeLabel,
  installedCount,
  totalCount,
  showBodyShell,
  explodedFactor,
  onToggleBodyShell,
  onExplodedFactorChange,
  onResetCamera,
}: {
  prototypeLabel: string
  installedCount: number
  totalCount: number
  showBodyShell: boolean
  explodedFactor: number
  onToggleBodyShell: () => void
  onExplodedFactorChange: (factor: number) => void
  onResetCamera: () => void
}) {
  const { hintsEnabled } = useHints()

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 max-w-[calc(100%-24px)] flex flex-col items-center gap-1.5">
      {(hintsEnabled || !showBodyShell) && (
        <div className="pointer-events-none flex flex-col gap-1 max-w-full">
          <ToggleHint
            active={!showBodyShell}
            labelPrefix={showBodyShell ? 'Body Shell' : 'X-Ray Shell Off'}
            hint="Toggles translucent outer body shell to reveal internal EV hardware."
            className="border border-[#222933] border-l-2 border-l-[#38BDF8] bg-[#12161C]"
          />
          {hintsEnabled && (
            <ToggleHint
              active
              labelPrefix="Explode / Reset"
              hint="Separates all 24 CAD assemblies outward or resets isometric camera angle."
              className="border border-[#222933] border-l-2 border-l-[#334155] bg-[#12161C]"
            />
          )}
        </div>
      )}

      <div className="max-w-full border border-[#222933] bg-[#12161C] px-2.5 py-1.5 flex items-center gap-2.5 overflow-x-auto whitespace-nowrap">
        <div className="flex items-center gap-2 pr-2 border-r border-[#222933] shrink-0">
          <span className="h-2 w-2 bg-[#38BDF8]" />
          <span className="text-[10px] font-mono font-semibold text-[#E6EDF3]">
            {prototypeLabel}
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[#8B949E]">
            {installedCount}/{totalCount} Parts
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleBodyShell}
          className={`flex items-center gap-1.5 px-2 py-1 border text-[10px] font-mono uppercase tracking-wide transition-colors shrink-0 ${
            showBodyShell
              ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
              : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
          }`}
        >
          {showBodyShell ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          <span>Show Body Shell</span>
        </button>

        <label className="flex items-center gap-1.5 pl-2 border-l border-[#222933] text-[10px] font-mono uppercase text-[#8B949E] shrink-0">
          <span>Explode 24 Parts</span>
          <input
            type="range"
            aria-label="Explode 24 Parts"
            min={0}
            max={1}
            step={0.05}
            value={explodedFactor}
            onChange={(e) => onExplodedFactorChange(Number(e.target.value))}
            className="w-16 accent-[#38BDF8]"
          />
        </label>

        <button
          type="button"
          onClick={onResetCamera}
          className="flex items-center gap-1.5 px-2 py-1 border border-[#222933] bg-[#0B0E11] text-[10px] font-mono uppercase tracking-wide text-[#8B949E] hover:text-[#E6EDF3] hover:border-[#38BDF8] transition-colors shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset Camera</span>
        </button>
      </div>
    </div>
  )
}
