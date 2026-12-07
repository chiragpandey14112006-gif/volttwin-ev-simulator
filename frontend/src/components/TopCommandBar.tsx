import { HelpCircle, Pause, Play, RotateCcw } from 'lucide-react'
import { useHints } from '../hooks/hintsContext'
import type {
  ConnectionStatus,
  DriveMode,
  SpeedMultiplier,
  WorkbenchTab,
} from '../types/telemetry'

interface WorkbenchHeaderProps {
  activeTab: WorkbenchTab
  status: ConnectionStatus
  playing: boolean
  speedMultiplier: SpeedMultiplier
  mode: DriveMode
  isCharging?: boolean
  vehicleHealthPct: number
  activeDtcCount: number
  onSelectTab: (tab: WorkbenchTab) => void
  onTogglePlay: () => void
  onReset: () => void
  onSpeedMultChange: (mult: SpeedMultiplier) => void
  onModeChange: (mode: DriveMode) => void
}

const SPEED_MULTIPLIERS: readonly SpeedMultiplier[] = [0.5, 1, 2, 5]

const WORKBENCH_TABS: ReadonlyArray<{ id: WorkbenchTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'parts', label: 'Parts & Health' },
  { id: 'environment', label: 'Environment' },
  { id: 'faults', label: 'Fault Lab' },
  { id: 'charging', label: 'Charging' },
  { id: 'economics', label: 'TCO & Aging' },
  { id: 'design', label: 'Design Studio' },
]

function HeaderHoverHint({ text, alignRight = false }: { text: string; alignRight?: boolean }) {
  const { hintsEnabled } = useHints()
  if (!hintsEnabled) return null
  return (
    <div
      role="tooltip"
      className={`pointer-events-none hidden group-hover:block group-focus-within:block absolute top-full mt-1.5 z-40 w-56 border border-[#38BDF8]/60 bg-[#12161C] px-2.5 py-1.5 text-[10px] leading-snug text-[#E6EDF3] ${
        alignRight ? 'right-0' : 'left-1/2 -translate-x-1/2'
      }`}
    >
      {text}
    </div>
  )
}

export function TopCommandBar({
  activeTab,
  status,
  playing,
  speedMultiplier,
  mode,
  isCharging = false,
  vehicleHealthPct,
  activeDtcCount,
  onSelectTab,
  onTogglePlay,
  onReset,
  onSpeedMultChange,
  onModeChange,
}: WorkbenchHeaderProps) {
  const { hintsEnabled, toggleHints } = useHints()
  const healthColor =
    vehicleHealthPct < 65 ? '#EF4444' : vehicleHealthPct < 85 ? '#F59E0B' : '#38BDF8'

  return (
    <>
      <header className="h-[56px] border-b border-[#222933] bg-[#12161C] px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="h-2.5 w-2.5 bg-[#38BDF8]" />
          <span className="text-sm font-mono font-semibold tracking-widest uppercase text-[#E6EDF3]">
            VoltTwin
          </span>
          <span className="hidden lg:inline border-l border-[#222933] pl-2.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            EV DIGITAL TWIN
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative group flex items-center border border-[#222933] bg-[#0B0E11] p-0.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider text-[#E6EDF3] hover:bg-[#171C24] transition-colors"
            >
              {playing ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-[#38BDF8]" />
                  <span>PAUSE</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-[#38BDF8]" />
                  <span>PLAY</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onReset}
              className="flex items-center gap-1 border-l border-[#222933] px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#171C24] transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>RESET</span>
            </button>
            <HeaderHoverHint text="Pause/resume 20 Hz simulation or reset battery, trip, and faults." />
          </div>

          <div className="relative group flex items-center border border-[#222933] bg-[#0B0E11] p-0.5">
            {SPEED_MULTIPLIERS.map((mult) => (
              <button
                key={mult}
                type="button"
                onClick={() => onSpeedMultChange(mult)}
                className={`px-2 py-1 text-[11px] font-mono tabular-nums transition-colors ${
                  speedMultiplier === mult
                    ? 'bg-[#171C24] text-[#38BDF8] border border-[#38BDF8]'
                    : 'text-[#8B949E] hover:text-[#E6EDF3] border border-transparent'
                }`}
              >
                {mult}x
              </button>
            ))}
            <HeaderHoverHint text="Fast-forwards physics clock up to 5x to observe heating faster." />
          </div>

          <div className="relative group flex items-center border border-[#222933] bg-[#0B0E11] p-0.5">
            <button
              type="button"
              onClick={() => onModeChange('route')}
              className={`px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider transition-colors ${
                mode === 'route'
                  ? 'bg-[#171C24] text-[#38BDF8] border border-[#38BDF8]'
                  : 'text-[#8B949E] hover:text-[#E6EDF3] border border-transparent'
              }`}
            >
              Route
            </button>
            <button
              type="button"
              onClick={() => onModeChange('manual')}
              className={`px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider transition-colors ${
                mode === 'manual'
                  ? 'bg-[#171C24] text-[#38BDF8] border border-[#38BDF8]'
                  : 'text-[#8B949E] hover:text-[#E6EDF3] border border-transparent'
              }`}
            >
              Live Drive
            </button>
            <button
              type="button"
              onClick={() => onModeChange('charging')}
              className={`px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider transition-colors ${
                mode === 'charging'
                  ? 'bg-[#0E241C] text-[#10B981] border border-[#10B981]'
                  : 'text-[#8B949E] hover:text-[#E6EDF3] border border-transparent'
              }`}
            >
              Charge
            </button>
            <HeaderHoverHint text="Switch between auto cruise, manual W/S pedals, or EV charger plug-in." />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative group">
            <button
              type="button"
              aria-pressed={hintsEnabled}
              onClick={toggleHints}
              className={`flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider transition-colors ${
                hintsEnabled
                  ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                  : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3] hover:border-[#38BDF8]/50'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Hints</span>
              <span
                className={`px-1 text-[9px] font-semibold ${
                  hintsEnabled ? 'bg-[#38BDF8] text-[#0B0E11]' : 'bg-[#171C24] text-[#8B949E]'
                }`}
              >
                {hintsEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
            <HeaderHoverHint
              alignRight
              text="Reveals plain-English one-liner effects under every complex control."
            />
          </div>

          <div className="flex items-center gap-2 border border-[#222933] bg-[#0B0E11] px-2.5 py-1 text-[11px] font-mono tabular-nums">
            <span className="h-2 w-2 shrink-0" style={{ backgroundColor: healthColor }} />
            <span className="text-[#8B949E] uppercase">HEALTH</span>
            <span className="font-semibold" style={{ color: healthColor }}>
              {vehicleHealthPct.toFixed(1)}%
            </span>
          </div>

          <div
            className={`flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider ${
              status === 'LIVE'
                ? 'border-[#222933] bg-[#0B0E11] text-[#38BDF8]'
                : 'border-[#F59E0B] bg-[#171C24] text-[#F59E0B]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 ${
                status === 'LIVE' ? 'bg-[#38BDF8]' : 'bg-[#F59E0B]'
              }`}
            />
            <span>{status}</span>
          </div>
        </div>
      </header>

      <nav
        aria-label="Primary Workbench Tabs"
        className="h-[44px] border-b border-[#222933] bg-[#0B0E11] px-4 flex items-stretch gap-6 overflow-x-auto"
      >
        {WORKBENCH_TABS.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`px-2 flex items-center gap-2 text-xs font-mono tracking-wide whitespace-nowrap border-b-2 transition-colors ${
                isActive
                  ? 'border-[#38BDF8] text-[#E6EDF3]'
                  : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.id === 'charging' && isCharging && (
                <span className="px-1.5 py-px text-[9px] font-semibold bg-[#10B981] text-[#0B0E11]">
                  ON
                </span>
              )}
              {tab.id === 'faults' && activeDtcCount > 0 && (
                <span className="px-1.5 py-px text-[9px] font-semibold tabular-nums bg-[#EF4444] text-[#0B0E11]">
                  {activeDtcCount}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </>
  )
}
