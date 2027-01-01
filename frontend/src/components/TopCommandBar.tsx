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
  PresetSpec,
  SpeedMultiplier,
  VehiclePresetId,
  WorkbenchTab,
} from '../types/telemetry'

interface WorkbenchHeaderProps {
  activeTab: WorkbenchTab
  status: ConnectionStatus
  playing: boolean
  speedMultiplier: SpeedMultiplier
  mode: DriveMode
  presetId?: VehiclePresetId
  presets?: readonly PresetSpec[]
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
  onPresetChange?: (presetId: VehiclePresetId) => void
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
      className={`pointer-events-none hidden group-hover:block absolute top-full mt-1 z-50 w-56 whitespace-normal border border-[var(--cae-border-strong)] border-l-2 border-l-[var(--cae-accent-primary)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-raised)] px-2.5 py-1.5 text-[10px] leading-snug text-[var(--cae-text-primary)] ${
        alignRight ? 'right-0' : 'left-1/2 -translate-x-1/2'
      }`}
    >
      {text}
    </div>
  )
}

function ToolbarSeparator() {
  return <span aria-hidden="true" className="h-4 w-px bg-[var(--cae-border-hairline)] shrink-0" />
}

export function TopCommandBar({
  activeTab,
  status,
  playing,
  speedMultiplier,
  mode,
  presetId,
  presets,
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
  onPresetChange,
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
      ? 'var(--cae-status-fault)'
      : vehicleHealthPct < 85
        ? 'var(--cae-status-caution)'
        : 'var(--cae-status-nominal)'

  const missionTone =
    activeMission?.status === 'FAILED'
      ? 'crimson'
      : activeMission?.status === 'ACTIVE' || activeMission?.status === 'PASSED'
        ? 'cyan'
        : undefined

  return (
    <header className="w-full shrink-0 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] select-none">
      {/* Row 1: Brand + Unobstructed Workbench Navigation Tabs + Stream Status */}
      <div className="min-h-[34px] px-2.5 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 border-b border-[var(--cae-border-hairline)]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 flex-1">
          {/* Brand */}
          <div className="h-[34px] shrink-0 flex items-center gap-1.5 pr-1">
            <span
              aria-hidden="true"
              className="h-3.5 w-1 rounded-[1px] bg-[var(--cae-status-caution)] shrink-0"
            />
            <span className="cae-status text-[11px] font-semibold tracking-[0.12em] uppercase text-[var(--cae-text-primary)]">
              VoltTwin
            </span>
          </div>

          <ToolbarSeparator />

          {/* Primary Workbench Navigation Tabs */}
          <nav
            aria-label="Primary Workbench Tabs"
            className="flex flex-wrap items-center gap-0.5 min-w-0"
          >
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
                  className="cae-tab !h-[34px] px-2.5 gap-1.5 cae-status text-[11px] font-medium tracking-[0.01em] shrink-0 cursor-pointer"
                >
                  <span>{tab.label}</span>
                  {tab.id === 'charging' && isCharging && (
                    <span className="px-1 py-px rounded-[var(--cae-radius-xs)] text-[8px] font-semibold uppercase cae-telemetry bg-[var(--cae-status-caution)] text-[var(--cae-text-inverse)]">
                      HV
                    </span>
                  )}
                  {tab.id === 'faults' && activeDtcCount > 0 && (
                    <span className="px-1 py-px rounded-[var(--cae-radius-xs)] text-[8px] font-semibold cae-telemetry bg-[var(--cae-status-fault)] text-[var(--cae-text-inverse)]">
                      {activeDtcCount}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Live Health & Stream Status */}
        <div className="shrink-0 flex items-center gap-1.5 py-1">
          <div
            title={`Vehicle State of Health: ${vehicleHealthPct.toFixed(1)}%`}
            className="cae-well h-[24px] px-2 flex items-center gap-1.5 cae-telemetry text-[10px] shrink-0"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-[1px] shrink-0"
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
            className={`h-[24px] border rounded-[var(--cae-radius-xs)] px-2 flex items-center gap-1.5 cae-status text-[10px] uppercase tracking-wider shrink-0 ${
              status === 'LIVE'
                ? 'border-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)] text-[var(--cae-status-nominal)]'
                : 'border-[var(--cae-status-caution-border)] bg-[var(--cae-bg-raised)] text-[var(--cae-status-caution)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-[1px] shrink-0 ${
                status === 'LIVE'
                  ? 'bg-[var(--cae-status-nominal)]'
                  : 'bg-[var(--cae-status-caution)]'
              }`}
            />
            <span>{status === 'LIVE' ? 'LIVE' : 'RECON'}</span>
          </div>
        </div>
      </div>

      {/* Row 2: Simulation Transport, Vehicle Selector & Engineering Tools */}
      <div className="min-h-[32px] bg-[var(--cae-bg-recessed)] px-2.5 py-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* Vehicle Selector + Playback + Speed + Drive Mode */}
        <div className="flex flex-wrap items-center gap-1.5">
          {presets && presets.length > 0 && presetId !== undefined && onPresetChange && (
            <div className="relative group shrink-0">
              <label htmlFor="topbar-vehicle-preset" className="sr-only">
                Vehicle Architecture Preset
              </label>
              <select
                id="topbar-vehicle-preset"
                value={presetId}
                onChange={(e) => onPresetChange(e.target.value as VehiclePresetId)}
                title="Select baseline EV platform"
                className="h-[24px] max-w-[160px] truncate border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2 text-[10px] cae-status text-[var(--cae-text-primary)] hover:border-[var(--cae-border-strong)] focus:border-[var(--cae-accent-primary)] focus:outline-none cursor-pointer"
              >
                {presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
                {presetId === 'custom' && <option value="custom">Custom Design</option>}
              </select>
              <HeaderHoverHint text="Switch baseline EV platform parameters and 3D architecture." />
            </div>
          )}

          <div className="relative group cae-well flex items-center p-[2px] gap-[2px] shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              title={playing ? 'Pause 20 Hz simulation' : 'Resume 20 Hz simulation'}
              data-active="true"
              data-tone={playing ? 'cyan' : 'amber'}
              className="cae-detent cae-detent-segment h-[20px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
            >
              {playing ? (
                <>
                  <Pause className="h-2.5 w-2.5 shrink-0" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-2.5 w-2.5 shrink-0" />
                  <span>Play</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onReset}
              aria-label="Reset simulation"
              title="Reset battery, trip, and faults"
              className="cae-detent cae-detent-segment h-[20px] w-[20px] text-[var(--cae-text-secondary)] cursor-pointer"
            >
              <RotateCcw className="h-2.5 w-2.5 shrink-0" />
            </button>
            <HeaderHoverHint text="Pause/resume 20 Hz simulation or reset battery, trip, and faults." />
          </div>

          <div className="relative group cae-well flex items-center p-[2px] gap-[2px] shrink-0">
            {SPEED_MULTIPLIERS.map((mult) => (
              <button
                key={mult}
                type="button"
                onClick={() => onSpeedMultChange(mult)}
                title={`Simulation speed ${mult}x`}
                data-active={speedMultiplier === mult ? 'true' : 'false'}
                data-tone="cyan"
                className="cae-detent cae-detent-segment h-[20px] px-1.5 cae-telemetry text-[10px] cursor-pointer"
              >
                {mult}x
              </button>
            ))}
            <HeaderHoverHint text="Fast-forwards physics clock up to 5x to observe heating faster." />
          </div>

          <div className="relative group cae-well flex items-center p-[2px] gap-[2px] shrink-0">
            <button
              type="button"
              onClick={() => onModeChange('route')}
              title="Autonomous Route Profile"
              data-active={mode === 'route' ? 'true' : 'false'}
              data-tone="cyan"
              className="cae-detent cae-detent-segment h-[20px] px-2 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
            >
              Route
            </button>
            <button
              type="button"
              onClick={() => onModeChange('manual')}
              title="Live Drive (W/S pedals)"
              data-active={mode === 'manual' ? 'true' : 'false'}
              data-tone="cyan"
              className="cae-detent cae-detent-segment h-[20px] px-2 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
            >
              Live Drive
            </button>
            <button
              type="button"
              onClick={() => onModeChange('charging')}
              title="HV Charger Plug-In"
              data-active={mode === 'charging' ? 'true' : 'false'}
              data-tone="amber"
              className="cae-detent cae-detent-segment h-[20px] px-2 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
            >
              Charge
            </button>
            <HeaderHoverHint text="Switch between auto cruise, manual W/S pedals, or EV charger plug-in." />
          </div>
        </div>

        {/* Action Triggers */}
        <div className="flex flex-wrap items-center gap-1">
          {onToggleShowcase && (
            <div className="relative group shrink-0">
              <button
                type="button"
                data-showcase-reel-toggle="true"
                aria-pressed={showcaseActive}
                aria-label="Showcase Reel"
                title="Showcase Reel Mode (60 FPS Cinema Script)"
                data-active={showcaseActive ? 'true' : 'false'}
                data-tone="amber"
                onClick={onToggleShowcase}
                className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
              >
                <Clapperboard className="h-3 w-3 shrink-0 text-[var(--cae-status-caution)]" />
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
                aria-label="Auto-Demo"
                title="Auto-Demo 3D Showcase"
                data-active={autoDemoActive ? 'true' : 'false'}
                data-tone="cyan"
                onClick={onToggleAutoDemo}
                className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
              >
                <MonitorPlay className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
                <span>Demo</span>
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
              aria-label="Toggle Inline Engineering Hints"
              title="Toggle Inline Engineering Hints"
              data-active={hintsEnabled ? 'true' : 'false'}
              data-tone="cyan"
              onClick={toggleHints}
              className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
            >
              <HelpCircle className="h-3 w-3 shrink-0" />
              <span>Hints</span>
            </button>
            <HeaderHoverHint
              alignRight
              text="Reveals plain-English one-liner effects under every complex control."
            />
          </div>

          <ToolbarSeparator />

          {onToggleAssistant && (
            <div className="relative group shrink-0">
              <button
                type="button"
                aria-expanded={assistantOpen}
                aria-label="Ask VoltTwin"
                title="Ask VoltTwin Physics & BOM Advisor"
                data-active={assistantOpen ? 'true' : 'false'}
                data-tone="cyan"
                onClick={onToggleAssistant}
                className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
              >
                <MessageSquare className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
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
                aria-label="Lab Missions"
                title="Lab Missions"
                data-active={activeMission !== null ? 'true' : 'false'}
                data-tone={missionTone}
                className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
              >
                <Target className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
                <span>Missions</span>
                <span className="px-1 py-px rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-raised)] border border-[var(--cae-border-hairline)] text-[9px] cae-telemetry text-[var(--cae-text-primary)]">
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
                aria-label={
                  csvRecording ? 'Save recorded 20 Hz CSV log' : 'Record 20 Hz telemetry CSV'
                }
                title={csvRecording ? 'Save recorded 20 Hz CSV log' : 'Record 20 Hz telemetry CSV'}
                data-active={csvRecording ? 'true' : 'false'}
                data-tone="amber"
                className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
              >
                {csvRecording ? (
                  <>
                    <Download className="h-3 w-3 shrink-0" />
                    <span className="cae-telemetry">Save {csvRecordedCount}</span>
                  </>
                ) : (
                  <>
                    <Radio className="h-3 w-3 shrink-0 text-[var(--cae-status-caution)]" />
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
                aria-label="Replay telemetry CSV log"
                title="Replay telemetry CSV log"
                data-active={csvReplaying ? 'true' : 'false'}
                data-tone="cyan"
                className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider cursor-pointer"
              >
                <Upload className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
                <span>Replay CSV</span>
              </button>
              <HeaderHoverHint
                alignRight
                text="Loads a CSV telemetry file to drive the 3D car."
              />
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
