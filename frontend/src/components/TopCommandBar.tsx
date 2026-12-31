import { useRef } from 'react'
import {
  Clapperboard,
  Download,
  HelpCircle,
  MessageSquare,
  MonitorPlay,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Target,
  Upload,
} from 'lucide-react'
import { useHints } from '../hooks/hintsContext'
import type {
  ConnectionStatus,
  DriveMode,
  MissionEvaluationState,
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
  activeMission?: MissionEvaluationState | null
  missionsClearedCount?: number
  csvRecording?: boolean
  csvRecordedCount?: number
  csvReplaying?: boolean
  autoDemoActive?: boolean
  showcaseActive?: boolean
  assistantOpen?: boolean
  onSelectTab: (tab: WorkbenchTab) => void
  onTogglePlay: () => void
  onReset: () => void
  onSpeedMultChange: (mult: SpeedMultiplier) => void
  onModeChange: (mode: DriveMode) => void
  onOpenMissions?: () => void
  onStartCsvRec?: () => void
  onSaveCsv?: () => void
  onUploadCsvFile?: (filename: string, csvText: string) => void
  onToggleAutoDemo?: () => void
  onToggleShowcase?: () => void
  onToggleAssistant?: () => void
}

const SPEED_MULTIPLIERS: readonly SpeedMultiplier[] = [0.5, 1, 2, 5]

const WORKBENCH_TABS: ReadonlyArray<{
  id: WorkbenchTab
  label: string
}> = [
  { id: 'overview', label: 'Overview' },
  { id: 'parts', label: 'Parts & Health' },
  { id: 'environment', label: 'Environment' },
  { id: 'faults', label: 'Fault Lab' },
  { id: 'charging', label: 'Charging' },
  { id: 'economics', label: 'TCO & Aging' },
  { id: 'compare', label: 'Compare' },
  { id: 'design', label: 'Design Studio' },
]

function HeaderHoverHint({ text, alignRight = false }: { text: string; alignRight?: boolean }) {
  const { hintsEnabled } = useHints()
  if (!hintsEnabled) return null
  return (
    <div
      role="tooltip"
      className={`pointer-events-none hidden group-hover:block absolute top-full mt-1.5 z-50 w-56 whitespace-normal border border-[var(--cae-accent-cyan-border)] border-l-2 border-l-[var(--cae-accent-cyan)] bg-[var(--cae-bg-surface)] px-2.5 py-1.5 text-[10px] leading-snug text-[var(--cae-text-primary)] ${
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
  activeMission = null,
  missionsClearedCount = 0,
  csvRecording = false,
  csvRecordedCount = 0,
  csvReplaying = false,
  autoDemoActive = false,
  showcaseActive = false,
  assistantOpen = false,
  onSelectTab,
  onTogglePlay,
  onReset,
  onSpeedMultChange,
  onModeChange,
  onOpenMissions,
  onStartCsvRec,
  onSaveCsv,
  onUploadCsvFile,
  onToggleAutoDemo,
  onToggleShowcase,
  onToggleAssistant,
}: WorkbenchHeaderProps) {
  const { hintsEnabled, toggleHints } = useHints()
  const csvFileInputRef = useRef<HTMLInputElement | null>(null)

  const healthColor =
    vehicleHealthPct < 65
      ? 'var(--cae-accent-crimson)'
      : vehicleHealthPct < 85
        ? 'var(--cae-accent-amber)'
        : 'var(--cae-accent-cyan)'

  const missionTone =
    activeMission?.status === 'FAILED'
      ? 'crimson'
      : activeMission?.status === 'ACTIVE' || activeMission?.status === 'PASSED'
        ? 'cyan'
        : undefined

  return (
    <div className="w-full shrink-0 bg-[var(--cae-bg-surface)] select-none whitespace-nowrap">
      <header className="h-[46px] w-full border-b border-[var(--cae-border-hairline)] px-3 flex items-center justify-between gap-2 xl:gap-3">
        <div className="shrink-0 flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="h-3.5 w-1.5 bg-[var(--cae-accent-amber)] shrink-0"
          />
          <span className="cae-status text-xs font-semibold tracking-[0.14em] uppercase text-[var(--cae-text-primary)]">
            VoltTwin
          </span>
        </div>

        <div className="min-w-0 flex items-center justify-center gap-1.5 xl:gap-2.5">
          <div className="relative group cae-well flex items-center p-[2px] gap-[2px] shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              title={playing ? 'Pause 20 Hz simulation' : 'Resume 20 Hz simulation'}
              data-active="true"
              data-tone={playing ? 'cyan' : 'amber'}
              className="cae-detent cae-detent-segment h-[26px] px-2.5 gap-1 cae-status text-[10px] uppercase tracking-wider"
            >
              {playing ? (
                <>
                  <Pause className="h-3 w-3 shrink-0" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 shrink-0" />
                  <span>Play</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onReset}
              aria-label="Reset simulation"
              title="Reset battery, trip, and faults"
              className="cae-detent cae-detent-segment h-[26px] w-[26px] text-[var(--cae-text-secondary)]"
            >
              <RotateCcw className="h-3 w-3 shrink-0" />
            </button>
            <HeaderHoverHint text="Pause/resume 20 Hz simulation or reset battery, trip, and faults." />
          </div>

          <span aria-hidden="true" className="h-5 w-px bg-[var(--cae-border-hairline)] shrink-0" />

          <div className="relative group cae-well flex items-center p-[2px] gap-[2px] shrink-0">
            {SPEED_MULTIPLIERS.map((mult) => (
              <button
                key={mult}
                type="button"
                onClick={() => onSpeedMultChange(mult)}
                title={`Simulation speed ${mult}x`}
                data-active={speedMultiplier === mult ? 'true' : 'false'}
                data-tone="cyan"
                className="cae-detent cae-detent-segment h-[26px] px-2 cae-telemetry text-[10px]"
              >
                {mult}x
              </button>
            ))}
            <HeaderHoverHint text="Fast-forwards physics clock up to 5x to observe heating faster." />
          </div>

          <span aria-hidden="true" className="h-5 w-px bg-[var(--cae-border-hairline)] shrink-0" />

          <div className="relative group cae-well flex items-center p-[2px] gap-[2px] shrink-0">
            <button
              type="button"
              onClick={() => onModeChange('route')}
              title="Autonomous Route Profile"
              data-active={mode === 'route' ? 'true' : 'false'}
              data-tone="cyan"
              className="cae-detent cae-detent-segment h-[26px] px-2.5 cae-status text-[10px] uppercase tracking-wider"
            >
              Route
            </button>
            <button
              type="button"
              onClick={() => onModeChange('manual')}
              title="Live Drive (W/S pedals)"
              data-active={mode === 'manual' ? 'true' : 'false'}
              data-tone="cyan"
              className="cae-detent cae-detent-segment h-[26px] px-2.5 cae-status text-[10px] uppercase tracking-wider"
            >
              Live Drive
            </button>
            <button
              type="button"
              onClick={() => onModeChange('charging')}
              title="HV Charger Plug-In"
              data-active={mode === 'charging' ? 'true' : 'false'}
              data-tone="amber"
              className="cae-detent cae-detent-segment h-[26px] px-2.5 cae-status text-[10px] uppercase tracking-wider"
            >
              Charge
            </button>
            <HeaderHoverHint text="Switch between auto cruise, manual W/S pedals, or EV charger plug-in." />
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-1.5 xl:gap-2 min-w-0">
          {onToggleShowcase && (
            <div className="relative group shrink-0">
              <button
                type="button"
                data-showcase-reel-toggle="true"
                aria-pressed={showcaseActive}
                title="Showcase Reel Mode (60 FPS Cinema Script)"
                data-active={showcaseActive ? 'true' : 'false'}
                data-tone="amber"
                onClick={onToggleShowcase}
                className="cae-detent h-[28px] px-2.5 gap-1.5 cae-status text-[10px] uppercase tracking-wider"
              >
                <Clapperboard className="h-3 w-3 shrink-0 text-[var(--cae-accent-amber)]" />
                <span>Reel</span>
              </button>
              <HeaderHoverHint
                alignRight
                text="Hides UI chrome for a 60 FPS cinematic tour of body morph, X-ray, explode, benches, and thermals."
              />
            </div>
          )}

          {onToggleAutoDemo && (
            <div className="relative group shrink-0">
              <button
                type="button"
                data-auto-demo-toggle="true"
                aria-pressed={autoDemoActive}
                title="Auto-Demo 3D Showcase"
                data-active={autoDemoActive ? 'true' : 'false'}
                data-tone="cyan"
                onClick={onToggleAutoDemo}
                className="cae-detent h-[28px] px-2.5 gap-1.5 cae-status text-[10px] uppercase tracking-wider"
              >
                <MonitorPlay className="h-3 w-3 shrink-0 text-[var(--cae-accent-cyan)]" />
                <span>Auto-Demo</span>
              </button>
              <HeaderHoverHint
                alignRight
                text="Runs self-narrating 3D tour across fault, risk, repair, and fast charge."
              />
            </div>
          )}

          <div className="relative group shrink-0">
            <button
              type="button"
              aria-pressed={hintsEnabled}
              title="Toggle Inline Engineering Hints"
              data-active={hintsEnabled ? 'true' : 'false'}
              data-tone="cyan"
              onClick={toggleHints}
              className="cae-detent h-[28px] px-2.5 gap-1.5 cae-status text-[10px] uppercase tracking-wider"
            >
              <HelpCircle className="h-3 w-3 shrink-0" />
              <span>Hints</span>
            </button>
            <HeaderHoverHint
              alignRight
              text="Reveals plain-English one-liner effects under every complex control."
            />
          </div>

          <span aria-hidden="true" className="h-5 w-px bg-[var(--cae-border-hairline)] shrink-0" />

          <div
            title={`Vehicle State of Health: ${vehicleHealthPct.toFixed(1)}%`}
            className="cae-well h-[28px] px-2.5 flex items-center gap-1.5 cae-telemetry text-[10.5px] shrink-0"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0"
              style={{ backgroundColor: healthColor }}
            />
            <span className="text-[var(--cae-text-secondary)] uppercase">HLTH</span>
            <span className="font-semibold" style={{ color: healthColor }}>
              {vehicleHealthPct.toFixed(1)}%
            </span>
          </div>

          <div
            title={
              status === 'LIVE'
                ? '20 Hz telemetry stream connected'
                : 'Reconnecting 20 Hz telemetry stream'
            }
            className={`h-[28px] border px-2.5 flex items-center gap-1.5 cae-status text-[10px] uppercase tracking-wider shrink-0 ${
              status === 'LIVE'
                ? 'border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] text-[var(--cae-accent-cyan)]'
                : 'border-[var(--cae-accent-amber-border)] bg-[var(--cae-bg-elevated)] text-[var(--cae-accent-amber)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 shrink-0 ${
                status === 'LIVE'
                  ? 'bg-[var(--cae-accent-cyan)]'
                  : 'bg-[var(--cae-accent-amber)]'
              }`}
            />
            <span>{status === 'LIVE' ? 'LIVE' : 'RECON'}</span>
          </div>
        </div>
      </header>

      <nav
        aria-label="Primary Workbench Tabs"
        className="h-[38px] w-full border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] px-3 flex items-center justify-between"
      >
        <div className="flex-1 min-w-0 h-full overflow-x-auto no-scrollbar flex items-stretch gap-1">
          {WORKBENCH_TABS.map((tab) => {
            const isActive = activeTab === tab.id
            const tabTone =
              tab.id === 'faults' && activeDtcCount > 0
                ? 'crimson'
                : tab.id === 'charging' && isCharging
                  ? 'amber'
                  : 'cyan'

            return (
              <button
                key={tab.id}
                type="button"
                title={tab.label}
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
                data-active={isActive ? 'true' : 'false'}
                data-tone={tabTone}
                onClick={() => onSelectTab(tab.id)}
                className="cae-tab px-2.5 xl:px-3 gap-1.5 cae-status text-[10.5px] font-medium tracking-[0.02em] shrink-0"
              >
                <span>{tab.label}</span>
                {tab.id === 'charging' && isCharging && (
                  <span className="px-1 py-px text-[8.5px] font-semibold uppercase cae-telemetry bg-[var(--cae-accent-amber)] text-[var(--cae-text-inverse)]">
                    HV
                  </span>
                )}
                {tab.id === 'faults' && activeDtcCount > 0 && (
                  <span className="px-1 py-px text-[8.5px] font-semibold cae-telemetry bg-[var(--cae-accent-crimson)] text-[var(--cae-text-inverse)]">
                    {activeDtcCount}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <div className="shrink-0 flex items-center gap-1.5 border-l border-[var(--cae-border-hairline)] pl-3 ml-2">
          {onToggleAssistant && (
            <div className="relative group shrink-0">
              <button
                type="button"
                aria-expanded={assistantOpen}
                title="Ask VoltTwin Physics & BOM Advisor"
                data-active={assistantOpen ? 'true' : 'false'}
                data-tone="cyan"
                onClick={onToggleAssistant}
                className="cae-detent h-[26px] px-2.5 gap-1.5 cae-status text-[10px] uppercase tracking-wider"
              >
                <MessageSquare className="h-3 w-3 shrink-0 text-[var(--cae-accent-cyan)]" />
                <span>Ask VoltTwin</span>
              </button>
              <HeaderHoverHint
                alignRight
                text="Opens offline engineer advisor backed by live physics and BOM."
              />
            </div>
          )}

          {onOpenMissions && (
            <div className="relative group shrink-0">
              <button
                type="button"
                onClick={onOpenMissions}
                title="Lab Missions"
                data-active={activeMission !== null ? 'true' : 'false'}
                data-tone={missionTone}
                className="cae-detent h-[26px] px-2.5 gap-1.5 cae-status text-[10px] uppercase tracking-wider"
              >
                <Target className="h-3 w-3 shrink-0 text-[var(--cae-accent-cyan)]" />
                <span>Missions</span>
                <span className="px-1 py-px bg-[var(--cae-bg-elevated)] border border-[var(--cae-border-hairline)] text-[9px] cae-telemetry text-[var(--cae-text-primary)]">
                  {activeMission?.status === 'ACTIVE'
                    ? `${activeMission.remaining_s.toFixed(0)}s`
                    : `${missionsClearedCount}/4`}
                </span>
              </button>
              <HeaderHoverHint
                alignRight
                text="Open timed diagnostic, soak, regen, and winter efficiency labs."
              />
            </div>
          )}

          {onStartCsvRec && onSaveCsv && (
            <div className="relative group shrink-0">
              <button
                type="button"
                disabled={csvReplaying}
                onClick={csvRecording ? onSaveCsv : onStartCsvRec}
                title={csvRecording ? 'Save recorded 20 Hz CSV log' : 'Record 20 Hz telemetry CSV'}
                data-active={csvRecording ? 'true' : 'false'}
                data-tone="amber"
                className="cae-detent h-[26px] px-2.5 gap-1.5 cae-status text-[10px] uppercase tracking-wider"
              >
                {csvRecording ? (
                  <>
                    <Download className="h-3 w-3 shrink-0" />
                    <span className="cae-telemetry">Save {csvRecordedCount}</span>
                  </>
                ) : (
                  <>
                    <Radio className="h-3 w-3 shrink-0 text-[var(--cae-accent-amber)]" />
                    <span>Rec CSV</span>
                  </>
                )}
              </button>
              <HeaderHoverHint
                alignRight
                text="Captures 20 Hz software telemetry frames into an offline CSV log."
              />
            </div>
          )}

          {onUploadCsvFile && (
            <div className="relative group shrink-0">
              <label htmlFor="csv-replay-file-input" className="sr-only">
                Upload telemetry CSV log for replay
              </label>
              <input
                ref={csvFileInputRef}
                id="csv-replay-file-input"
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  void file.text().then((text) => {
                    onUploadCsvFile(file.name, text)
                  })
                }}
              />
              <button
                type="button"
                onClick={() => csvFileInputRef.current?.click()}
                title="Replay telemetry CSV log"
                data-active={csvReplaying ? 'true' : 'false'}
                data-tone="cyan"
                className="cae-detent h-[26px] px-2.5 gap-1.5 cae-status text-[10px] uppercase tracking-wider"
              >
                <Upload className="h-3 w-3 shrink-0 text-[var(--cae-accent-cyan)]" />
                <span>Replay CSV</span>
              </button>
              <HeaderHoverHint
                alignRight
                text="Loads a CSV telemetry file to drive the 3D car."
              />
            </div>
          )}
        </div>
      </nav>
    </div>
  )
}
