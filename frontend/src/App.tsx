import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HelpCircle, MonitorPlay, Pause, Play, Radio, Square, Target } from 'lucide-react'
import { AskVoltTwinDrawer } from './components/AskVoltTwinDrawer'
import { AutoDemoCaptionBar } from './components/AutoDemoCaptionBar'
import { CenterViewport } from './components/CenterViewport'
import { CollapsibleSideDrawer } from './components/CollapsibleSideDrawer'
import { LabMissionsModal } from './components/LabMissionsModal'
import { useAutoDemo } from './hooks/useAutoDemo'
import { useShowcaseReel } from './hooks/useShowcaseReel'
import {
  ChargingLeftControlPanel,
  ChargingRightTelemetryPanel,
} from './components/ChargingPanels'
import {
  CompareLeftControlsPanel,
  CompareRightWorkspacePanel,
  type CompareSlotSource,
} from './components/ComparePanels'
import {
  EconomicsLeftControlsPanel,
  EconomicsRightWorkspacePanel,
} from './components/EconomicsPanels'
import { HintsProvider } from './components/HintsProvider'
import { useHints } from './hooks/hintsContext'
import {
  DesignLeftBuilderPanel,
  DesignRightScorecardPanel,
  DesignTestReportModal,
  DesignViewportOverlay,
  type DesignV2SimulatorProfile,
  type DesignV2SyncMeta,
  useDesignStudioV2,
} from './components/design'
import {
  EnvironmentLeftPresetsPanel,
  EnvironmentRightControlsPanel,
} from './components/EnvironmentPanels'
import {
  FaultLabLeftSwitchesPanel,
  FaultLabRightDiagnosticsPanel,
} from './components/FaultLabPanels'
import { OverviewLeftPanel, OverviewRightPanel } from './components/OverviewPanels'
import {
  PartsLeftTreePanel,
  PartsRightInspectorPanel,
} from './components/PartsHealthPanels'
import { PartBenchOverlay } from './components/PartBenchOverlay'
import { TopCommandBar } from './components/TopCommandBar'
import type { ViewportDisplayMode, ViewportEngine } from './engine/ViewportEngine'
import { type ChargingPatch, type EnvironmentPatch, useVoltTwinSocket } from './hooks/useVoltTwinSocket'
import {
  type ChargingProfilesResponse,
  type CustomVehicleParams,
  type DesignCatalogResponse,
  type DesignCompareResponse,
  type DesignPartCatalogItem,
  type DesignPartId,
  type DesignPartTelemetry,
  type DriveMode,
  type EnvironmentOptionsResponse,
  type EnvironmentPresetId,
  type EnvironmentPresetInfo,
  type EnvironmentPresetsResponse,
  type FaultName,
  isLegacyPartId,
  type MissionEvaluationState,
  type MissionId,
  type MissionsSnapshotResponse,
  type PartBenchSceneInfo,
  type PartId,
  type PresetSpec,
  type PresetsResponse,
  type RegenLevel,
  type RouteId,
  type RouteSpec,
  type RoutesResponse,
  type SpeedMultiplier,
  type TcoCalculationRequest,
  type TcoCalculationResponse,
  type VehiclePresetId,
  type WorkbenchTab,
} from './types/telemetry'

interface ActiveSessionStripProps {
  csvState: ReturnType<typeof useVoltTwinSocket>['csvState']
  activeMission: MissionEvaluationState | null
  autoDemoActive: boolean
  onToggleReplayPause: () => void
  onSeekReplay: (idx: number) => void
  onStopReplay: () => void
  onSaveCsv: () => void
  onOpenMissions: () => void
  onNavigateTab: (tab: WorkbenchTab) => void
}

function ActiveSessionStrip({
  csvState,
  activeMission,
  autoDemoActive,
  onToggleReplayPause,
  onSeekReplay,
  onStopReplay,
  onSaveCsv,
  onOpenMissions,
  onNavigateTab,
}: ActiveSessionStripProps) {
  const { hintsEnabled } = useHints()
  const showStrip =
    csvState.recording ||
    csvState.replaying ||
    csvState.replayError !== null ||
    activeMission !== null ||
    autoDemoActive ||
    hintsEnabled

  if (!showStrip) return null

  return (
    <div className="shrink-0 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] px-2.5 py-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] cae-telemetry">
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {autoDemoActive && (
          <div className="flex items-center gap-2 border border-[var(--cae-border-hairline)] border-l-2 border-l-[var(--cae-accent-primary)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-0.5 text-[var(--cae-text-primary)]">
            <MonitorPlay className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cae-accent-primary)]">
              AUTO-DEMO KIOSK
            </span>
            <span className="text-[10px] text-[var(--cae-text-secondary)]">
              3D tour: fault, thermal risk, repair, DC charge
            </span>
          </div>
        )}
        {csvState.recording && (
          <div className="flex items-center gap-2 border border-[var(--cae-border-hairline)] border-l-2 border-l-[var(--cae-status-caution)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-0.5 text-[var(--cae-status-caution)]">
            <Radio className="h-3 w-3 shrink-0" />
            <span className="cae-telemetry font-semibold">
              REC CSV · {csvState.recordedCount} ROWS
            </span>
            <span className="text-[10px] text-[var(--cae-text-secondary)]">20 Hz offline log</span>
            <button
              type="button"
              onClick={onSaveCsv}
              className="cae-detent h-[20px] px-2 text-[10px] uppercase tracking-wider text-[var(--cae-status-caution)]"
              data-tone="amber"
            >
              SAVE NOW
            </button>
          </div>
        )}

        {csvState.replaying && (
          <div className="flex items-center gap-2 border border-[var(--cae-border-hairline)] border-l-2 border-l-[var(--cae-accent-primary)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-0.5 text-[var(--cae-text-primary)]">
            <span className="text-[10px] uppercase text-[var(--cae-accent-primary)] font-semibold shrink-0">
              CSV REPLAY
            </span>
            <span className="truncate max-w-[180px] text-[10px] text-[var(--cae-text-secondary)]">
              {csvState.replayFilename}
            </span>
            <button
              type="button"
              onClick={onToggleReplayPause}
              className="cae-detent h-[20px] gap-1 px-2 text-[10px] uppercase tracking-wider"
            >
              {csvState.replayPaused ? (
                <>
                  <Play className="h-2.5 w-2.5 text-[var(--cae-accent-primary)]" />
                  <span>RESUME</span>
                </>
              ) : (
                <>
                  <Pause className="h-2.5 w-2.5 text-[var(--cae-accent-primary)]" />
                  <span>PAUSE</span>
                </>
              )}
            </button>
            <label htmlFor="csv-replay-scrub-range" className="sr-only">
              CSV replay frame scrubber
            </label>
            <input
              id="csv-replay-scrub-range"
              type="range"
              min={0}
              max={Math.max(csvState.replayTotal - 1, 0)}
              value={csvState.replayIndex}
              onChange={(e) => onSeekReplay(Number(e.target.value))}
              className="cae-slider w-28"
            />
            <span className="cae-telemetry text-[10px] text-[var(--cae-text-secondary)]">
              {csvState.replayIndex + 1}/{csvState.replayTotal} ({csvState.replayDurationS.toFixed(1)}s)
            </span>
            <button
              type="button"
              onClick={onStopReplay}
              data-tone="crimson"
              className="cae-detent h-[20px] gap-1 px-2 text-[10px] uppercase tracking-wider text-[var(--cae-status-fault)]"
            >
              <Square className="h-2.5 w-2.5" />
              <span>EXIT</span>
            </button>
          </div>
        )}

        {csvState.replayError !== null && (
          <div className="border border-[var(--cae-border-hairline)] border-l-2 border-l-[var(--cae-status-fault)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-0.5 text-[10px] text-[var(--cae-status-fault)]">
            CSV ERROR: {csvState.replayError}
          </div>
        )}

        {activeMission !== null && (
          <div
            className="flex items-center gap-2 border border-[var(--cae-border-hairline)] border-l-2 rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-0.5"
            style={{
              borderLeftColor:
                activeMission.status === 'FAILED'
                  ? 'var(--cae-status-fault)'
                  : 'var(--cae-accent-primary)',
            }}
          >
            <Target className="h-3 w-3 text-[var(--cae-accent-primary)] shrink-0" />
            <span className="text-[var(--cae-text-primary)] font-semibold">
              {activeMission.title}
            </span>
            <span
              className="cae-telemetry font-semibold"
              style={{
                color:
                  activeMission.status === 'FAILED'
                    ? 'var(--cae-status-fault)'
                    : 'var(--cae-accent-primary)',
              }}
            >
              {activeMission.status === 'ACTIVE'
                ? `${activeMission.remaining_s.toFixed(0)}s LEFT`
                : activeMission.status === 'PASSED'
                  ? `PASSED · ${activeMission.score} PTS`
                  : 'FAILED'}
            </span>
            {activeMission.checklist.length > 0 && (
              <span className="cae-telemetry text-[10px] text-[var(--cae-text-secondary)]">
                {activeMission.checklist.filter((c) => c.met).length}/
                {activeMission.checklist.length} CHECKS
              </span>
            )}
            <button
              type="button"
              onClick={onOpenMissions}
              className="cae-detent h-[20px] px-2 text-[10px] uppercase tracking-wider text-[var(--cae-accent-primary)]"
            >
              CHECKLIST
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab(activeMission.target_tab)}
              className="cae-detent h-[20px] px-2 text-[10px] uppercase tracking-wider text-[var(--cae-text-primary)]"
            >
              TARGET TAB
            </button>
          </div>
        )}
      </div>

      {hintsEnabled && (
        <div className="flex items-center gap-1.5 text-[10px] cae-status text-[var(--cae-accent-primary)]">
          <HelpCircle className="h-3 w-3 shrink-0" />
          <span>Hints ON: Missions score diagnostic speed; CSV logs drive offline 3D playback.</span>
        </div>
      )}
    </div>
  )
}

const DEFAULT_API_BASE = 'http://localhost:8000'

function getApiBase(): string {
  const configured = import.meta.env.VITE_API_URL
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim().replace(/\/+$/, '')
    : DEFAULT_API_BASE
}

export function App() {
  const viewportRef = useRef<ViewportEngine | null>(null)
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('overview')
  const [playing, setPlaying] = useState<boolean>(true)
  const [speedMultiplier, setSpeedMultiplier] = useState<SpeedMultiplier>(1)
  const [presetId, setPresetId] = useState<VehiclePresetId>('compact_suv_45')
  const [mode, setMode] = useState<DriveMode>('route')
  const [routeId, setRouteId] = useState<RouteId>('urban_stop_go')
  const [regenLevel, setRegenLevel] = useState<RegenLevel>(2)
  const [explodedFactor, setExplodedFactor] = useState<number>(0)
  const [displayMode, setDisplayMode] = useState<ViewportDisplayMode>('thermal')
  const [thermalOverlayEnabled, setThermalOverlayEnabled] = useState<boolean>(true)
  const [roadMotionEnabled, setRoadMotionEnabled] = useState<boolean>(true)
  const [selectedModuleId, setSelectedModuleId] = useState<number | null>(null)
  const [selectedPartId, setSelectedPartId] = useState<DesignPartId>('battery_pack')
  const [hoveredPartId, setHoveredPartId] = useState<DesignPartId | null>(null)
  const [isolatedPartId, setIsolatedPartId] = useState<DesignPartId | null>(null)
  const [leftDrawerOpen, setLeftDrawerOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1225,
  )
  const [rightDrawerOpen, setRightDrawerOpen] = useState<boolean>(true)
  const [benchPartId, setBenchPartId] = useState<DesignPartId | null>(null)
  const [benchSceneInfo, setBenchSceneInfo] = useState<PartBenchSceneInfo | null>(null)
  const [benchInternalExplodePct, setBenchInternalExplodePct] = useState<number>(0)

  const handleToggleLeftDrawer = useCallback(() => {
    const next = !leftDrawerOpen
    if (
      next &&
      typeof window !== 'undefined' &&
      window.innerWidth < 1225 &&
      benchPartId === null &&
      activeTab !== 'economics' &&
      activeTab !== 'compare'
    ) {
      setRightDrawerOpen(false)
    }
    setLeftDrawerOpen(next)
  }, [activeTab, benchPartId, leftDrawerOpen])

  const handleToggleRightDrawer = useCallback(() => {
    const next = !rightDrawerOpen
    if (next && typeof window !== 'undefined' && window.innerWidth < 1225 && benchPartId === null) {
      setLeftDrawerOpen(false)
    }
    setRightDrawerOpen(next)
  }, [benchPartId, rightDrawerOpen])

  const {
    status,
    sessionId,
    latestFrame,
    history,
    partTempHistory,
    distanceM,
    eventLog,
    csvState,
    commands,
  } = useVoltTwinSocket(viewportRef, {
    activePartId: selectedPartId,
    trackPartHistory: activeTab === 'parts',
  })

  const [envState, setEnvState] = useState<Required<EnvironmentPatch>>({
    ambient_temp_c: 25,
    humidity_pct: 45,
    wind_speed_kmh: 0,
    wind_heading_deg: 0,
    road_surface: 'dry_asphalt',
    precipitation_mmh: 0,
    altitude_m: 0,
    hvac_setpoint_c: 22,
    solar_load_wm2: 0,
    hvac_mode: 'off',
  })

  const [partSpecs, setPartSpecs] = useState<Partial<Record<PartId, string>>>({})
  const [customParams, setCustomParams] = useState<CustomVehicleParams>({
    mass_kg: 1480,
    drag_coefficient: 0.31,
    frontal_area_m2: 2.38,
    pack_capacity_kwh: 45.0,
    nominal_voltage_v: 355,
    peak_power_kw: 106,
    peak_torque_nm: 215,
    initial_soc_pct: 85,
  })

  const [presets, setPresets] = useState<PresetSpec[]>([])
  const [appliedDesignMeta, setAppliedDesignMeta] = useState<DesignV2SyncMeta | null>(null)
  const [routes, setRoutes] = useState<RouteSpec[]>([])
  const [partsCatalog, setPartsCatalog] = useState<DesignPartCatalogItem[]>([])
  const [envOptions, setEnvOptions] = useState<EnvironmentOptionsResponse | null>(null)
  const [envPresets, setEnvPresets] = useState<EnvironmentPresetInfo[]>([])
  const [chargingProfilesResp, setChargingProfilesResp] = useState<ChargingProfilesResponse | null>(null)
  const [tcoRequest, setTcoRequest] = useState<TcoCalculationRequest>({
    pack_capacity_kwh: 45.0,
    battery_chemistry: 'lfp',
    vehicle_efficiency_wh_per_km: 142.0,
    ev_price_inr_lakhs: 15.99,
    ice_comparable_price_inr_lakhs: 14.49,
    monthly_km: 1500,
    home_charge_share_pct: 80,
    home_tariff_inr_kwh: 7.0,
    public_dc_tariff_inr_kwh: 19.0,
    public_dc_gst_pct: 18.0,
    solar_hours_discount: false,
    petrol_price_inr_per_l: 105.0,
    ice_mileage_km_per_l: 14.5,
    climate_zone: 'hot_indian_summer',
    include_maintenance_savings: true,
  })
  const [tcoResponse, setTcoResponse] = useState<TcoCalculationResponse | null>(null)
  const [tcoLoading, setTcoLoading] = useState<boolean>(false)
  const [compareSourceA, setCompareSourceA] = useState<CompareSlotSource>('tata_nexon_ev_45')
  const [compareSourceB, setCompareSourceB] = useState<CompareSlotSource>('maruti_evitara_61')
  const [compareHomeSharePct, setCompareHomeSharePct] = useState<number>(80)
  const [compareSolarDiscount, setCompareSolarDiscount] = useState<boolean>(false)
  const [compareResult, setCompareResult] = useState<DesignCompareResponse | null>(null)
  const [compareLoading, setCompareLoading] = useState<boolean>(false)
  const [compareErrorMsg, setCompareErrorMsg] = useState<string | null>(null)
  const [compareLoadedSlot, setCompareLoadedSlot] = useState<'A' | 'B' | null>(null)
  const [compareRunNonce, setCompareRunNonce] = useState<number>(0)
  const [missionsSnapshot, setMissionsSnapshot] = useState<MissionsSnapshotResponse | null>(null)
  const [missionsModalOpen, setMissionsModalOpen] = useState<boolean>(false)
  const [missionsLoading, setMissionsLoading] = useState<boolean>(false)
  const [missionsError, setMissionsError] = useState<string | null>(null)
  const [assistantOpen, setAssistantOpen] = useState<boolean>(false)

  const apiBase = useMemo(() => getApiBase(), [])

  const handleSyncLiveSimulatorFromDesign = useCallback(
    (
      prof: DesignV2SimulatorProfile,
      appliedLegacySpecs?: Record<string, string>,
      meta?: DesignV2SyncMeta,
    ) => {
      setPresetId('custom')
      setCustomParams({
        mass_kg: prof.mass_kg,
        drag_coefficient: prof.drag_coefficient,
        frontal_area_m2: prof.frontal_area_m2,
        pack_capacity_kwh: prof.pack_capacity_kwh,
        nominal_voltage_v: prof.nominal_voltage_v,
        peak_power_kw: prof.peak_power_kw,
        peak_torque_nm: prof.peak_torque_nm,
        initial_soc_pct: prof.soc_pct,
      })
      setAppliedDesignMeta(meta ?? null)
      if (appliedLegacySpecs) {
        setPartSpecs(appliedLegacySpecs as Partial<Record<PartId, string>>)
      }
    },
    [],
  )

  const designStudio = useDesignStudioV2({
    apiBase,
    activeTabIsDesign: activeTab === 'design',
    viewportRef,
    onSyncLiveSimulator: handleSyncLiveSimulatorFromDesign,
  })
  const hasConnectedRef = useRef<boolean>(false)
  const wasDisconnectedRef = useRef<boolean>(false)
  const replayStateRef = useRef({
    presetId,
    customParams,
    routeId,
    speedMultiplier,
    regenLevel,
    envState,
    partSpecs,
    mode,
    playing,
  })

  useEffect(() => {
    replayStateRef.current = {
      presetId,
      customParams,
      routeId,
      speedMultiplier,
      regenLevel,
      envState,
      partSpecs,
      mode,
      playing,
    }
  }, [
    presetId,
    customParams,
    routeId,
    speedMultiplier,
    regenLevel,
    envState,
    partSpecs,
    mode,
    playing,
  ])

  useEffect(() => {
    viewportRef.current?.setIsolatedPart(isolatedPartId)
  }, [isolatedPartId])

  useEffect(() => {
    const handleDrawerHotkey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (e.key === '[' && benchPartId === null) {
        e.preventDefault()
        handleToggleLeftDrawer()
      } else if (e.key === ']') {
        e.preventDefault()
        handleToggleRightDrawer()
      }
    }
    const handleResizeViewportFloor = () => {
      if (
        window.innerWidth < 1225 &&
        benchPartId === null &&
        activeTab !== 'economics' &&
        activeTab !== 'compare'
      ) {
        setLeftDrawerOpen((prevLeft) => (prevLeft && rightDrawerOpen ? false : prevLeft))
      }
    }
    window.addEventListener('keydown', handleDrawerHotkey)
    window.addEventListener('resize', handleResizeViewportFloor)
    return () => {
      window.removeEventListener('keydown', handleDrawerHotkey)
      window.removeEventListener('resize', handleResizeViewportFloor)
    }
  }, [activeTab, benchPartId, handleToggleLeftDrawer, handleToggleRightDrawer, rightDrawerOpen])

  useEffect(() => {
    if (status === 'RECONNECTING') {
      if (hasConnectedRef.current) {
        wasDisconnectedRef.current = true
      }
      return
    }
    hasConnectedRef.current = true
    if (wasDisconnectedRef.current) {
      wasDisconnectedRef.current = false
      const snap = replayStateRef.current
      if (snap.presetId === 'custom') {
        commands.updateCustomParams(snap.customParams)
      } else {
        commands.setPreset(snap.presetId)
      }
      commands.setRoute(snap.routeId)
      commands.setSpeedMult(snap.speedMultiplier)
      commands.setRegen(snap.regenLevel)
      commands.setEnvironment(snap.envState)
      for (const [pId, sId] of Object.entries(snap.partSpecs)) {
        if (sId) {
          commands.swapPartSpec(pId as PartId, sId)
        }
      }
      commands.setDriveInput({ mode: snap.mode, throttle: 0, brake: 0 })
      if (!snap.playing) {
        commands.pause()
      }
    }
  }, [status, commands])

  useEffect(() => {
    const controller = new AbortController()

    const fetchInitialMetadata = async () => {
      try {
        const [presetsRes, routesRes, catalogRes, envRes, envPresetsRes] = await Promise.all([
          fetch(`${apiBase}/api/presets`, { signal: controller.signal }),
          fetch(`${apiBase}/api/routes`, { signal: controller.signal }),
          fetch(`${apiBase}/api/design/catalog`, { signal: controller.signal }),
          fetch(`${apiBase}/api/environment`, { signal: controller.signal }),
          fetch(`${apiBase}/api/environment/presets`, { signal: controller.signal }),
        ])

        if (presetsRes.ok) {
          const data = (await presetsRes.json()) as PresetsResponse
          setPresets(data.presets)
        }
        if (routesRes.ok) {
          const data = (await routesRes.json()) as RoutesResponse
          setRoutes(data.routes)
        }
        if (catalogRes.ok) {
          const data = (await catalogRes.json()) as DesignCatalogResponse
          setPartsCatalog(data.parts)
        }
        if (envRes.ok) {
          const data = (await envRes.json()) as EnvironmentOptionsResponse
          setEnvOptions(data)
        }
        if (envPresetsRes.ok) {
          const data = (await envPresetsRes.json()) as EnvironmentPresetsResponse
          setEnvPresets(data.presets)
        }
      } catch {
        // Metadata panels fall back cleanly until backend HTTP is reachable.
      }
    }

    void fetchInitialMetadata()
    return () => controller.abort()
  }, [apiBase])

  useEffect(() => {
    const controller = new AbortController()
    const loadChargingProfiles = async () => {
      try {
        const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
        const res = await fetch(`${apiBase}/api/charging/profiles${qs}`, {
          signal: controller.signal,
        })
        if (res.ok) {
          const data = (await res.json()) as ChargingProfilesResponse
          setChargingProfilesResp(data)
        }
      } catch {
        // Backend might be reconnecting; retain latest charging profile cache.
      }
    }
    void loadChargingProfiles()
    return () => controller.abort()
  }, [apiBase, sessionId, activeTab, presetId, appliedDesignMeta, latestFrame?.charging.charger_id])

  useEffect(() => {
    const controller = new AbortController()
    const computeTco = async () => {
      try {
        const res = await fetch(`${apiBase}/api/economics/tco`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tcoRequest),
          signal: controller.signal,
        })
        if (res.ok) {
          const data = (await res.json()) as TcoCalculationResponse
          setTcoResponse(data)
        }
      } catch {
        // Retain last TCO calculation while offline or debounced.
      } finally {
        if (!controller.signal.aborted) {
          setTcoLoading(false)
        }
      }
    }
    void computeTco()
    return () => controller.abort()
  }, [apiBase, tcoRequest])

  const handleChangeTcoRequest = useCallback((patch: Partial<TcoCalculationRequest>) => {
    setTcoLoading(true)
    setTcoRequest((prev) => ({ ...prev, ...patch }))
  }, [])

  useEffect(() => {
    if (activeTab !== 'compare' && compareRunNonce === 0) return
    const controller = new AbortController()
    const resolveTarget = (src: CompareSlotSource) => {
      if (src === 'active_design') {
        const activeProto = designStudio.prototypes.find(
          (p) => p.prototype_id === designStudio.activePrototypeId,
        )
        return {
          label: activeProto ? `${activeProto.name} (Design Studio)` : 'Current Design Studio Build',
          prototype_id: designStudio.activePrototypeId,
          body_style: designStudio.validation?.proportions.body_style ?? null,
          selected_parts: designStudio.selectedParts,
        }
      }
      return { prototype_id: src }
    }

    const executeCompare = async () => {
      try {
        const res = await fetch(`${apiBase}/api/design/compare`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            build_a: resolveTarget(compareSourceA),
            build_b: resolveTarget(compareSourceB),
            home_charge_share_pct: compareHomeSharePct,
            solar_hours_discount: compareSolarDiscount,
          }),
          signal: controller.signal,
        })
        if (!res.ok) {
          setCompareErrorMsg(`Comparison benchmark failed (HTTP ${res.status})`)
          return
        }
        const data = (await res.json()) as DesignCompareResponse
        setCompareResult(data)
        setCompareErrorMsg(null)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setCompareErrorMsg('Unable to reach Design Comparison API')
      } finally {
        if (!controller.signal.aborted) {
          setCompareLoading(false)
        }
      }
    }

    void executeCompare()
    return () => controller.abort()
  }, [
    activeTab,
    apiBase,
    compareHomeSharePct,
    compareRunNonce,
    compareSolarDiscount,
    compareSourceA,
    compareSourceB,
    designStudio.activePrototypeId,
    designStudio.prototypes,
    designStudio.selectedParts,
    designStudio.validation?.proportions.body_style,
  ])

  const triggerCompareRun = useCallback(() => {
    setCompareLoading(true)
    setCompareLoadedSlot(null)
    setCompareErrorMsg(null)
    setCompareRunNonce((n) => n + 1)
  }, [])

  const handleSelectCompareA = useCallback((src: CompareSlotSource) => {
    setCompareSourceA(src)
    setCompareLoading(true)
    setCompareLoadedSlot(null)
    setCompareErrorMsg(null)
  }, [])

  const handleSelectCompareB = useCallback((src: CompareSlotSource) => {
    setCompareSourceB(src)
    setCompareLoading(true)
    setCompareLoadedSlot(null)
    setCompareErrorMsg(null)
  }, [])

  const handleApplyCompareQuickPair = useCallback(
    (a: CompareSlotSource, b: CompareSlotSource) => {
      setCompareSourceA(a)
      setCompareSourceB(b)
      setCompareLoading(true)
      setCompareLoadedSlot(null)
      setCompareErrorMsg(null)
    },
    [],
  )

  const handleLoadCompareSlotIntoTwin = useCallback(
    async (slot: 'A' | 'B') => {
      if (!compareResult) return
      const target = slot === 'A' ? compareResult.build_a : compareResult.build_b
      const ok = await designStudio.loadBuildIntoLiveTwin(
        target.selected_parts,
        target.prototype_id,
        target.body_style,
      )
      if (ok) {
        setCompareLoadedSlot(slot)
      }
    },
    [compareResult, designStudio],
  )

  const handleLoadCompareWinnerIntoTwin = useCallback(async () => {
    if (!compareResult) return
    const winSlot: 'A' | 'B' = compareResult.winner === 'B' ? 'B' : 'A'
    await handleLoadCompareSlotIntoTwin(winSlot)
  }, [compareResult, handleLoadCompareSlotIntoTwin])

  const activePackSpecs = useMemo(() => {
    if (presetId === 'custom') {
      return {
        vehicleLabel: appliedDesignMeta?.label ?? 'Custom Build',
        packCapacityKwh: customParams.pack_capacity_kwh,
        nominalVoltageV: customParams.nominal_voltage_v,
        peakPowerKw: customParams.peak_power_kw ?? 106,
        claimedRangeKm: appliedDesignMeta?.claimedRangeKm ?? null,
      }
    }
    const matched = presets.find((p) => p.id === presetId)
    if (matched) {
      return {
        vehicleLabel: matched.label,
        packCapacityKwh: matched.pack_capacity_kwh,
        nominalVoltageV: matched.nominal_voltage_v,
        peakPowerKw: matched.peak_power_kw,
        claimedRangeKm: null,
      }
    }
    if (presetId === 'compact_suv_30') {
      return {
        vehicleLabel: 'Compact SUV 30.2 kWh',
        packCapacityKwh: 30.2,
        nominalVoltageV: 320,
        peakPowerKw: 95,
        claimedRangeKm: null,
      }
    }
    return {
      vehicleLabel: 'Compact SUV 45 kWh',
      packCapacityKwh: 45.0,
      nominalVoltageV: 355,
      peakPowerKw: 106,
      claimedRangeKm: null,
    }
  }, [presetId, presets, customParams, appliedDesignMeta])

  const handleSyncTcoFromLiveTwin = useCallback(() => {
    const selectedBattSpec = designStudio.selectedParts.battery_pack ?? ''
    const chemistry: 'lfp' | 'nmc' = selectedBattSpec.includes('nmc') ? 'nmc' : 'lfp'
    const packKwh =
      designStudio.validation?.vehicle_specs.pack_capacity_kwh ?? activePackSpecs.packCapacityKwh
    const benchRange = designStudio.testBenchResult?.benchmarks.find(
      (b) => b.benchmark_id === 'indian_mixed_range',
    )?.measured_value
    const midcClaimed =
      designStudio.validation?.vehicle_specs.claimed_range_km ?? activePackSpecs.claimedRangeKm
    const realRangeKm =
      benchRange ??
      (midcClaimed !== null && midcClaimed !== undefined && midcClaimed > 0
        ? midcClaimed * 0.72
        : Math.max(packKwh * 7.0, 210))
    const derivedWhPerKm = Math.min(
      Math.max((packKwh * 1000) / Math.max(realRangeKm, 100), 115),
      280,
    )
    const evPriceLakhs =
      designStudio.validation?.bom.estimated_cost_inr_lakhs ??
      (packKwh >= 55 ? 18.49 : packKwh <= 34 ? 12.99 : 15.99)
    handleChangeTcoRequest({
      pack_capacity_kwh: Number(packKwh.toFixed(1)),
      battery_chemistry: chemistry,
      vehicle_efficiency_wh_per_km: Number(derivedWhPerKm.toFixed(1)),
      ev_price_inr_lakhs: Number(evPriceLakhs.toFixed(2)),
    })
  }, [
    designStudio.selectedParts,
    designStudio.validation,
    designStudio.testBenchResult,
    activePackSpecs,
    handleChangeTcoRequest,
  ])

  const handleTogglePlay = useCallback(() => {
    if (playing) {
      commands.pause()
      setPlaying(false)
    } else {
      commands.play()
      setPlaying(true)
    }
  }, [playing, commands])

  const handleReset = useCallback(() => {
    commands.reset()
  }, [commands])

  const handleSpeedMultChange = useCallback(
    (mult: SpeedMultiplier) => {
      setSpeedMultiplier(mult)
      commands.setSpeedMult(mult)
    },
    [commands],
  )

  const handleModeChange = useCallback(
    (nextMode: DriveMode) => {
      setMode(nextMode)
      commands.setDriveInput({ mode: nextMode, throttle: 0, brake: 0 })
      if (nextMode === 'charging') {
        setActiveTab('charging')
      }
    },
    [commands],
  )

  const handlePresetChange = useCallback(
    (nextPresetId: VehiclePresetId) => {
      if (nextPresetId === 'custom') return
      setPresetId(nextPresetId)
      setAppliedDesignMeta(null)
      commands.setPreset(nextPresetId)
    },
    [commands],
  )

  const handleToggleChargingPlug = useCallback(
    (plugIn: boolean) => {
      if (plugIn && !playing) {
        commands.play()
        setPlaying(true)
      }
      setMode(plugIn ? 'charging' : 'route')
      commands.setCharging({ active: plugIn })
    },
    [commands, playing],
  )

  const handleUpdateCharging = useCallback(
    (patch: ChargingPatch) => {
      commands.setCharging(patch)
    },
    [commands],
  )

  const handleRouteChange = useCallback(
    (nextRoute: RouteId) => {
      setRouteId(nextRoute)
      commands.setRoute(nextRoute)
    },
    [commands],
  )

  const handleRegenChange = useCallback(
    (level: RegenLevel) => {
      setRegenLevel(level)
      commands.setRegen(level)
    },
    [commands],
  )

  const handleUpdateEnv = useCallback(
    (patch: EnvironmentPatch) => {
      setEnvState((prev) => ({ ...prev, ...patch }))
      commands.setEnvironment(patch)
    },
    [commands],
  )

  const handleApplyEnvPreset = useCallback(
    (nextPresetId: EnvironmentPresetId, config: EnvironmentPresetInfo['config']) => {
      setEnvState(config)
      commands.applyEnvPreset(nextPresetId)
    },
    [commands],
  )

  const handleTriggerPartFault = useCallback(
    (partId: PartId, enabled: boolean) => {
      commands.triggerPartFault(partId, enabled)
    },
    [commands],
  )

  const handleToggleLegacyFault = useCallback(
    (fault: FaultName, enabled: boolean) => {
      commands.toggleFault(fault, enabled)
    },
    [commands],
  )

  const handleRepairPart = useCallback(
    (partId: PartId) => {
      commands.repairPart(partId)
    },
    [commands],
  )

  const handleApplyStressScenario = useCallback(
    (
      nextPresetId: EnvironmentPresetId,
      config: EnvironmentPresetInfo['config'] | undefined,
      overload: boolean,
    ) => {
      if (config) {
        setEnvState(config)
      }
      commands.applyEnvPreset(nextPresetId)
      commands.toggleFault('aggressive_thermal_load', overload)
    },
    [commands],
  )

  const handleSelectModule = useCallback((moduleId: number | null) => {
    setSelectedModuleId(moduleId)
    viewportRef.current?.selectModule(moduleId)
  }, [])

  const activeMission = useMemo(() => {
    if (!missionsSnapshot || !missionsSnapshot.active_mission_id) return null
    return (
      missionsSnapshot.missions.find(
        (m) => m.mission_id === missionsSnapshot.active_mission_id,
      ) ?? null
    )
  }, [missionsSnapshot])

  const missionsClearedCount = useMemo(() => {
    if (!missionsSnapshot) return 0
    return missionsSnapshot.missions.filter(
      (m) =>
        m.status === 'PASSED' || (missionsSnapshot.best_scores[m.mission_id] ?? 0) > 0,
    ).length
  }, [missionsSnapshot])

  useEffect(() => {
    const controller = new AbortController()
    const fetchMissions = async () => {
      try {
        const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
        const res = await fetch(`${apiBase}/api/missions${qs}`, {
          signal: controller.signal,
        })
        if (res.ok) {
          const data = (await res.json()) as MissionsSnapshotResponse
          setMissionsSnapshot(data)
          setMissionsError(null)
        }
      } catch {
        // Ignore transient offline or abort errors during reconnect
      }
    }

    void fetchMissions()
    const shouldPoll = missionsModalOpen || activeMission?.status === 'ACTIVE'
    if (!shouldPoll) {
      return () => controller.abort()
    }
    const timer = window.setInterval(() => {
      void fetchMissions()
    }, 1000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [apiBase, sessionId, missionsModalOpen, activeMission?.status])

  const handleStartMission = useCallback(
    async (missionId: MissionId, targetTab: WorkbenchTab) => {
      setMissionsLoading(true)
      setMissionsError(null)
      try {
        const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
        const res = await fetch(`${apiBase}/api/missions/${missionId}/start${qs}`, {
          method: 'POST',
        })
        if (!res.ok) {
          setMissionsError(`Failed to start mission (HTTP ${res.status})`)
          return
        }
        const data = (await res.json()) as MissionsSnapshotResponse
        setMissionsSnapshot(data)
        setPlaying(true)
        setActiveTab(targetTab)
        setMissionsModalOpen(false)
      } catch {
        setMissionsError('Unable to reach Lab Missions backend service')
      } finally {
        setMissionsLoading(false)
      }
    },
    [apiBase, sessionId],
  )

  const handleResetMission = useCallback(async () => {
    setMissionsLoading(true)
    setMissionsError(null)
    try {
      const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
      const res = await fetch(`${apiBase}/api/missions/reset${qs}`, { method: 'POST' })
      if (res.ok) {
        const data = (await res.json()) as MissionsSnapshotResponse
        setMissionsSnapshot(data)
      }
    } catch {
      setMissionsError('Unable to reset Lab Mission timer')
    } finally {
      setMissionsLoading(false)
    }
  }, [apiBase, sessionId])

  const handleUploadCsvReplay = useCallback(
    (filename: string, csvText: string) => {
      void commands.loadCsvReplay(filename, csvText)
    },
    [commands],
  )

  const handleSelectPart = useCallback(
    (partId: DesignPartId) => {
      setSelectedPartId(partId)
      viewportRef.current?.selectPart(partId)
      commands.syncPartHistory(partId)
      setIsolatedPartId((prev) => (prev !== null ? partId : null))
    },
    [commands],
  )

  const handleHoverPartFromPanel = useCallback((partId: DesignPartId | null) => {
    setHoveredPartId(partId)
    viewportRef.current?.setHoveredPart(partId)
  }, [])

  const handleInspectFaultPart = useCallback(
    (partId: DesignPartId) => {
      setBenchInternalExplodePct(0)
      setBenchPartId(null)
      setBenchSceneInfo(null)
      setSelectedPartId(partId)
      setIsolatedPartId(partId)
      viewportRef.current?.pulseFaultPart(partId, { isolate: true, focusCamera: true })
      commands.syncPartHistory(partId)
    },
    [commands],
  )

  const handleClearIsolation = useCallback(() => {
    setIsolatedPartId(null)
  }, [])

  const handleToggleIsolateSelected = useCallback(() => {
    setIsolatedPartId((prev) => (prev !== null ? null : selectedPartId))
  }, [selectedPartId])

  const handleInspectPart = useCallback(
    (partId: DesignPartId) => {
      setSelectedPartId(partId)
      viewportRef.current?.selectPart(partId)
      commands.syncPartHistory(partId)
      setExplodedFactor(0.75)
      const wideScreen = typeof window === 'undefined' || window.innerWidth >= 1225
      setLeftDrawerOpen(wideScreen)
      setRightDrawerOpen(true)
      setActiveTab('parts')
    },
    [commands],
  )

  const handleOpenPartBench = useCallback(
    (partId: DesignPartId) => {
      setSelectedPartId(partId)
      setHoveredPartId(null)
      viewportRef.current?.setHoveredPart(null)
      commands.syncPartHistory(partId)
      setBenchInternalExplodePct(0)
      setRightDrawerOpen(true)
      setBenchPartId(partId)
    },
    [commands],
  )

  const handleClosePartBench = useCallback(() => {
    setBenchInternalExplodePct(0)
    setBenchPartId(null)
    setBenchSceneInfo(null)
  }, [])

  const handleOpenInFaultLab = useCallback(
    (partId: DesignPartId) => {
      setBenchInternalExplodePct(0)
      setBenchPartId(null)
      setBenchSceneInfo(null)
      const wideScreen = typeof window === 'undefined' || window.innerWidth >= 1225
      setLeftDrawerOpen(wideScreen)
      setRightDrawerOpen(true)
      setActiveTab('faults')
      setSelectedPartId(partId)
      setIsolatedPartId(partId)
      viewportRef.current?.setPartBench(null)
      viewportRef.current?.pulseFaultPart(partId, { isolate: true, focusCamera: true })
      commands.syncPartHistory(partId)
    },
    [commands],
  )

  const handleDisplayModeChange = useCallback((nextMode: ViewportDisplayMode) => {
    setDisplayMode(nextMode)
    if (nextMode === 'thermal') {
      setThermalOverlayEnabled(true)
    }
  }, [])

  const handleDriveInput = useCallback(
    (input: { throttle?: number; brake?: number }) => {
      commands.setDriveInput(input)
    },
    [commands],
  )

  const handleSelectTab = useCallback(
    (tab: WorkbenchTab) => {
      setBenchInternalExplodePct(0)
      setBenchPartId(null)
      setBenchSceneInfo(null)
      setHoveredPartId(null)
      viewportRef.current?.setHoveredPart(null)
      setActiveTab(tab)
      if (tab === 'parts') {
        commands.syncPartHistory(selectedPartId)
      } else {
        setIsolatedPartId(null)
      }
    },
    [commands, selectedPartId],
  )

  const autoDemo = useAutoDemo({
    viewportRef,
    setActiveTab,
    setPlaying,
    setMode,
    setSpeedMult: handleSpeedMultChange,
    setRoute: handleRouteChange,
    setRegen: handleRegenChange,
    setExplodedFactor,
    setDisplayMode: handleDisplayModeChange,
    setSelectedPartId,
    setIsolatedPartId,
    play: commands.play,
    setDriveInput: commands.setDriveInput,
    applyEnvPreset: commands.applyEnvPreset,
    toggleFault: commands.toggleFault,
    repairAllParts: commands.repairAllParts,
    setCharging: commands.setCharging,
  })

  const showcase = useShowcaseReel({
    viewportRef,
    setActiveTab,
    setPlaying,
    setMode,
    setSpeedMult: handleSpeedMultChange,
    setRoute: handleRouteChange,
    setRegen: handleRegenChange,
    setExplodedFactor,
    setDisplayMode: handleDisplayModeChange,
    setThermalOverlayEnabled,
    setRoadMotionEnabled,
    setBenchPartId,
    setBenchInternalExplodePct,
    setIsolatedPartId,
    play: commands.play,
    setDriveInput: commands.setDriveInput,
    applyEnvPreset: commands.applyEnvPreset,
    toggleFault: commands.toggleFault,
    repairAllParts: commands.repairAllParts,
    setCharging: commands.setCharging,
  })

  const handleToggleShowcase = useCallback(() => {
    if (autoDemo.active) {
      autoDemo.stopAutoDemo()
    }
    setAssistantOpen(false)
    setMissionsModalOpen(false)
    showcase.toggleShowcaseReel()
  }, [autoDemo, showcase])

  const handleToggleAutoDemo = useCallback(() => {
    if (showcase.active) {
      showcase.stopShowcaseReel()
    }
    autoDemo.toggleAutoDemo()
  }, [autoDemo, showcase])

  const liveParts: readonly DesignPartTelemetry[] =
    latestFrame?.all_parts && latestFrame.all_parts.length > 0
      ? latestFrame.all_parts
      : (latestFrame?.parts ?? [])
  const selectedPartTelemetry = liveParts.find((p) => p.part_id === selectedPartId)
  const benchLivePart =
    benchPartId !== null ? liveParts.find((p) => p.part_id === benchPartId) : undefined
  const benchCatalogItem =
    benchPartId !== null
      ? designStudio.parts.find((p) => p.part_id === benchPartId)
      : undefined
  const benchSelectedSpecId =
    benchPartId !== null
      ? (designStudio.selectedParts[benchPartId] ??
        (isLegacyPartId(benchPartId) ? partSpecs[benchPartId] : undefined))
      : undefined

  return (
    <HintsProvider>
      <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--cae-bg-canvas)] text-[var(--cae-text-primary)]">
        {!showcase.active && (
        <div className="relative z-30 shrink-0">
          <TopCommandBar
            activeTab={activeTab}
            status={status}
            playing={playing}
            speedMultiplier={speedMultiplier}
            mode={mode}
            presetId={presetId}
            presets={presets}
            isCharging={latestFrame?.charging.is_charging ?? false}
            vehicleHealthPct={latestFrame?.vehicle_health_score ?? 100}
            activeDtcCount={latestFrame?.active_dtc_alerts.length ?? 0}
            activeMission={activeMission}
            missionsClearedCount={missionsClearedCount}
            csvRecording={csvState.recording}
            csvRecordedCount={csvState.recordedCount}
            csvReplaying={csvState.replaying}
            autoDemoActive={autoDemo.active}
            showcaseActive={showcase.active}
            assistantOpen={assistantOpen}
            onSelectTab={handleSelectTab}
            onTogglePlay={handleTogglePlay}
            onReset={handleReset}
            onSpeedMultChange={handleSpeedMultChange}
            onModeChange={handleModeChange}
            onPresetChange={handlePresetChange}
            onOpenMissions={() => setMissionsModalOpen(true)}
            onStartCsvRec={commands.startCsvRecording}
            onSaveCsv={commands.stopAndDownloadCsv}
            onUploadCsvFile={handleUploadCsvReplay}
            onToggleAutoDemo={handleToggleAutoDemo}
            onToggleShowcase={handleToggleShowcase}
            onToggleAssistant={() => setAssistantOpen((prev) => !prev)}
          />
          <ActiveSessionStrip
            csvState={csvState}
            activeMission={activeMission}
            autoDemoActive={autoDemo.active}
            onToggleReplayPause={commands.toggleCsvReplayPause}
            onSeekReplay={commands.seekCsvReplay}
            onStopReplay={commands.stopCsvReplay}
            onSaveCsv={commands.stopAndDownloadCsv}
            onOpenMissions={() => setMissionsModalOpen(true)}
            onNavigateTab={handleSelectTab}
          />
        </div>
        )}

        <div className="relative flex-1 min-h-0 flex w-full overflow-hidden">
          <main className="relative flex-1 min-w-0 flex w-full h-full overflow-hidden">
            {!showcase.active && benchPartId === null && (
              <CollapsibleSideDrawer
                side="left"
                open={leftDrawerOpen}
                onToggle={handleToggleLeftDrawer}
                openWidthCss={
                  activeTab === 'economics' || activeTab === 'compare'
                    ? 'clamp(260px, 21vw, 300px)'
                    : activeTab === 'design'
                      ? 'clamp(256px, 20vw, 292px)'
                      : 'clamp(240px, 19vw, 272px)'
                }
              title={
                activeTab === 'overview'
                  ? 'TELEMETRY SUMMARY'
                  : activeTab === 'parts'
                    ? 'ASSEMBLY TREE'
                    : activeTab === 'environment'
                      ? 'CLIMATE PRESETS'
                      : activeTab === 'faults'
                        ? 'FAULT INJECTION'
                        : activeTab === 'charging'
                          ? 'CHARGING BAY'
                          : activeTab === 'economics'
                            ? 'TCO INPUTS'
                            : activeTab === 'compare'
                              ? 'MATCHUP SETUP'
                              : 'DESIGN BUILDER'
              }
              badge={
                activeTab === 'parts'
                  ? `${liveParts.length}`
                  : activeTab === 'faults' && (latestFrame?.active_faults.length ?? 0) > 0
                    ? `${latestFrame?.active_faults.length} ON`
                    : activeTab === 'design'
                      ? `${designStudio.validation?.bom.installed_parts_count ?? Object.keys(designStudio.selectedParts).length}/24`
                      : undefined
              }
              badgeTone={
                activeTab === 'faults' && (latestFrame?.active_faults.length ?? 0) > 0
                  ? 'crimson'
                  : 'cyan'
              }
            >
              {activeTab === 'overview' && (
                <OverviewLeftPanel
                  frame={latestFrame}
                  history={history}
                  vehicleLabel={activePackSpecs.vehicleLabel}
                  packCapacityKwh={activePackSpecs.packCapacityKwh}
                  nominalVoltageV={activePackSpecs.nominalVoltageV}
                  peakPowerKw={activePackSpecs.peakPowerKw}
                  claimedRangeKm={activePackSpecs.claimedRangeKm}
                  regenLevel={regenLevel}
                  onRegenChange={handleRegenChange}
                />
              )}

              {activeTab === 'parts' && (
                <PartsLeftTreePanel
                  parts={liveParts}
                  selectedPartId={selectedPartId}
                  hoveredPartId={hoveredPartId}
                  explodedFactor={explodedFactor}
                  isolatedPartId={isolatedPartId}
                  onSelectPart={handleSelectPart}
                  onHoverPart={handleHoverPartFromPanel}
                  onToggleExplode={() => setExplodedFactor((prev) => (prev >= 0.5 ? 0 : 1))}
                  onToggleIsolate={handleToggleIsolateSelected}
                  onInspect3D={handleOpenPartBench}
                />
              )}

              {activeTab === 'environment' && (
                <EnvironmentLeftPresetsPanel
                  envState={envState}
                  envPresets={envPresets}
                  onApplyPreset={handleApplyEnvPreset}
                />
              )}

              {activeTab === 'faults' && (
                <FaultLabLeftSwitchesPanel
                  frame={latestFrame}
                  catalog={partsCatalog}
                  envPresets={envPresets}
                  selectedPartId={selectedPartId}
                  hoveredPartId={hoveredPartId}
                  isolatedPartId={isolatedPartId}
                  onSelectPart={handleSelectPart}
                  onHoverPart={handleHoverPartFromPanel}
                  onInspectFaultPart={handleInspectFaultPart}
                  onClearIsolation={handleClearIsolation}
                  onTriggerPartFault={handleTriggerPartFault}
                  onToggleLegacyFault={handleToggleLegacyFault}
                  onApplyStressScenario={handleApplyStressScenario}
                />
              )}

              {activeTab === 'charging' && (
                <ChargingLeftControlPanel
                  frame={latestFrame}
                  profilesResp={chargingProfilesResp}
                  vehicleLabel={activePackSpecs.vehicleLabel}
                  onTogglePlug={handleToggleChargingPlug}
                  onUpdateCharging={handleUpdateCharging}
                />
              )}

              {activeTab === 'economics' && (
                <EconomicsLeftControlsPanel
                  vehicleLabel={activePackSpecs.vehicleLabel}
                  request={tcoRequest}
                  onChangeRequest={handleChangeTcoRequest}
                  onSyncFromLiveTwin={handleSyncTcoFromLiveTwin}
                />
              )}

              {activeTab === 'compare' && (
                <CompareLeftControlsPanel
                  prototypes={designStudio.prototypes}
                  activePrototypeId={designStudio.activePrototypeId}
                  sourceA={compareSourceA}
                  sourceB={compareSourceB}
                  homeChargeSharePct={compareHomeSharePct}
                  solarDiscount={compareSolarDiscount}
                  comparing={compareLoading}
                  onSelectSourceA={handleSelectCompareA}
                  onSelectSourceB={handleSelectCompareB}
                  onChangeHomeShare={(pct) => {
                    setCompareHomeSharePct(pct)
                    setCompareLoading(true)
                    setCompareLoadedSlot(null)
                  }}
                  onToggleSolarDiscount={() => {
                    setCompareSolarDiscount((prev) => !prev)
                    setCompareLoading(true)
                    setCompareLoadedSlot(null)
                  }}
                  onApplyQuickPair={handleApplyCompareQuickPair}
                  onRunCompare={triggerCompareRun}
                />
              )}

              {activeTab === 'design' && (
                <DesignLeftBuilderPanel
                  categories={designStudio.categories}
                  parts={designStudio.parts}
                  prototypes={designStudio.prototypes}
                  activePrototypeId={designStudio.activePrototypeId}
                  bodyStyle={designStudio.bodyStyle}
                  selectedParts={designStudio.selectedParts}
                  expandedCategories={designStudio.expandedCategories}
                  focusedCategory={designStudio.focusedCategory}
                  selectedPartId={designStudio.selectedPartId}
                  simpleMode={designStudio.simpleMode}
                  validation={designStudio.validation}
                  loading={designStudio.loading}
                  onToggleMode={designStudio.setSimpleMode}
                  onSelectPrototype={(pid) => {
                    void designStudio.selectPrototype(pid)
                  }}
                  onStartCustomFromScratch={() => {
                    void designStudio.startCustomFromScratch()
                  }}
                  onChangeBodyStyle={(style) => {
                    void designStudio.setCustomBodyStyle(style)
                  }}
                  onFillMissingDefaults={() => {
                    void designStudio.autoFixMismatch()
                  }}
                  onToggleCategory={designStudio.toggleCategory}
                  onExpandAllCategories={designStudio.expandAllCategories}
                  onCollapseAllCategories={designStudio.collapseAllCategories}
                  onToggleCategoryFocus={designStudio.toggleCategoryFocus}
                  onSelectPart={designStudio.selectPart}
                  onSwapOption={(partId, specId) => {
                    void designStudio.swapPartOption(partId, specId)
                  }}
                  onRemovePart={(partId) => {
                    void designStudio.removePartOption(partId)
                  }}
                  onInspectPartOnBench={handleOpenPartBench}
                />
              )}
            </CollapsibleSideDrawer>
          )}

          <CenterViewport
            hidden={!showcase.active && benchPartId === null && (activeTab === 'economics' || activeTab === 'compare')}
            viewportRef={viewportRef}
            frame={latestFrame}
            mode={mode}
            explodedFactor={explodedFactor}
            displayMode={displayMode}
            thermalOverlayEnabled={thermalOverlayEnabled}
            roadMotionEnabled={roadMotionEnabled}
            selectedModuleId={selectedModuleId}
            onExplodedFactorChange={setExplodedFactor}
            onDisplayModeChange={handleDisplayModeChange}
            onThermalOverlayChange={setThermalOverlayEnabled}
            onRoadMotionChange={setRoadMotionEnabled}
            onSelectModule={handleSelectModule}
            onSelectPart={handleSelectPart}
            onHoverPart={setHoveredPartId}
            onDriveInput={handleDriveInput}
            benchPartId={benchPartId}
            benchSceneInfo={benchSceneInfo}
            benchInternalExplodePct={benchInternalExplodePct}
            onBenchInternalExplodePctChange={setBenchInternalExplodePct}
            onOpenPartBench={handleOpenPartBench}
            onClosePartBench={handleClosePartBench}
            onBenchSceneInfoChange={setBenchSceneInfo}
            onOpenInFaultLab={handleOpenInFaultLab}
            showcaseActive={showcase.active}
            onExitShowcase={showcase.stopShowcaseReel}
            kioskCaption={
              showcase.active ? (
                <AutoDemoCaptionBar
                  step={showcase.chapter}
                  progressPct={showcase.progressPct}
                  exitHint="ESC OR EXIT REEL"
                  telemetryBadge={
                    latestFrame
                      ? `${latestFrame.speed_kmh.toFixed(0)} KM/H · ${(
                          latestFrame.motor_power_kw - latestFrame.regen_power_kw
                        ).toFixed(0)} kW · ${latestFrame.soc_pct.toFixed(0)}% SOC`
                      : undefined
                  }
                />
              ) : autoDemo.active ? (
                <AutoDemoCaptionBar
                  step={autoDemo.currentStep}
                  progressPct={autoDemo.progressPct}
                />
              ) : undefined
            }
            designOverlay={
              activeTab === 'design' ? (
                <DesignViewportOverlay
                  prototypeLabel={
                    designStudio.activePrototypeId === 'custom'
                      ? 'My Custom EV'
                      : (designStudio.prototypes.find(
                          (p) => p.prototype_id === designStudio.activePrototypeId,
                        )?.name ?? 'Custom Starter EV')
                  }
                  installedCount={
                    designStudio.validation?.bom.installed_parts_count ??
                    Object.keys(designStudio.selectedParts).length
                  }
                  totalCount={designStudio.validation?.bom.total_parts_count ?? 24}
                  showBodyShell={designStudio.showBodyShell}
                  showCoG={designStudio.showCoG}
                  weightBalance={designStudio.weightBalance}
                  swapDelta={designStudio.swapDelta}
                  explodedFactor={explodedFactor}
                  onToggleBodyShell={designStudio.toggleBodyShell}
                  onToggleCoG={designStudio.toggleCoG}
                  onDismissSwapDelta={designStudio.dismissSwapDelta}
                  onExplodedFactorChange={setExplodedFactor}
                  onResetCamera={designStudio.resetCamera}
                />
              ) : undefined
            }
          />

          {!showcase.active && (benchPartId !== null || (activeTab !== 'economics' && activeTab !== 'compare')) && (
            <CollapsibleSideDrawer
              side="right"
              open={rightDrawerOpen}
              onToggle={handleToggleRightDrawer}
              openWidthCss={
                benchPartId !== null
                  ? 'clamp(280px, 22vw, 340px)'
                  : 'clamp(268px, 21vw, 310px)'
              }
              title={
                benchPartId !== null
                  ? 'BENCH DATASHEET'
                  : activeTab === 'overview'
                    ? 'ROUTE & HEALTH'
                    : activeTab === 'parts'
                      ? 'PART INSPECTOR'
                      : activeTab === 'environment'
                        ? 'BOUNDARY CTRL'
                        : activeTab === 'faults'
                          ? 'DIAGNOSTICS'
                          : activeTab === 'charging'
                            ? 'CHARGE TELEMETRY'
                            : 'BUILD SCORECARD'
              }
              badge={
                benchPartId !== null
                  ? benchLivePart?.status ?? 'BENCH'
                  : activeTab === 'faults' && (latestFrame?.active_dtc_alerts.length ?? 0) > 0
                    ? `${latestFrame?.active_dtc_alerts.length} DTC`
                    : activeTab === 'parts'
                      ? selectedPartTelemetry?.status
                      : undefined
              }
              badgeTone={
                (benchPartId !== null && benchLivePart?.status === 'CRITICAL') ||
                (activeTab === 'faults' && (latestFrame?.active_dtc_alerts.length ?? 0) > 0) ||
                (activeTab === 'parts' && selectedPartTelemetry?.status === 'CRITICAL')
                  ? 'crimson'
                  : (benchPartId !== null &&
                        (benchLivePart?.status === 'ELEVATED' ||
                          benchLivePart?.status === 'DEGRADED')) ||
                      (activeTab === 'parts' &&
                        (selectedPartTelemetry?.status === 'ELEVATED' ||
                          selectedPartTelemetry?.status === 'DEGRADED'))
                    ? 'amber'
                    : 'cyan'
              }
            >
              {benchPartId !== null && (
                <PartBenchOverlay
                  partId={benchPartId}
                  benchInfo={benchSceneInfo}
                  livePart={benchLivePart}
                  catalogItem={benchCatalogItem}
                  selectedSpecId={benchSelectedSpecId}
                  internalExplodePct={benchInternalExplodePct}
                  onInternalExplodePctChange={setBenchInternalExplodePct}
                  thermalOverlayEnabled={thermalOverlayEnabled}
                  onToggleThermalOverlay={() => setThermalOverlayEnabled((prev) => !prev)}
                  onHoverSubComponent={(subQuery) => {
                    viewportRef.current?.setBenchHoveredSubComponent(subQuery)
                  }}
                  onReturnToFullVehicle={handleClosePartBench}
                />
              )}

              {benchPartId === null && activeTab === 'overview' && (
                <OverviewRightPanel
                  frame={latestFrame}
                  routes={routes}
                  activeRouteId={routeId}
                  distanceM={distanceM}
                  highlightRisk={autoDemo.highlightThermalRisk}
                  onRouteChange={handleRouteChange}
                  onNavigateTab={handleSelectTab}
                />
              )}

              {benchPartId === null && activeTab === 'parts' && (
                <PartsRightInspectorPanel
                  part={selectedPartTelemetry}
                  catalog={partsCatalog}
                  tempHistory={partTempHistory[selectedPartId] ?? []}
                  apiBase={apiBase}
                  sessionId={sessionId}
                  onRepairPart={handleRepairPart}
                  onInspect3D={handleOpenPartBench}
                />
              )}

              {benchPartId === null && activeTab === 'environment' && (
                <EnvironmentRightControlsPanel
                  frame={latestFrame}
                  envState={envState}
                  envOptions={envOptions}
                  onUpdateEnv={handleUpdateEnv}
                  onInspectPart={handleInspectPart}
                />
              )}

              {benchPartId === null && activeTab === 'faults' && (
                <FaultLabRightDiagnosticsPanel
                  frame={latestFrame}
                  catalog={partsCatalog}
                  eventLog={eventLog}
                  highlightRisk={autoDemo.highlightThermalRisk}
                  onInspectFailingPart={handleInspectFaultPart}
                  onHoverPart={handleHoverPartFromPanel}
                  onRepairAllParts={() => {
                    commands.repairAllParts()
                    handleClearIsolation()
                  }}
                />
              )}

              {benchPartId === null && activeTab === 'charging' && (
                <ChargingRightTelemetryPanel
                  frame={latestFrame}
                  profilesResp={chargingProfilesResp}
                  onNavigateTab={handleSelectTab}
                />
              )}

              {benchPartId === null && activeTab === 'design' && (
                <DesignRightScorecardPanel
                  parts={designStudio.parts}
                  selectedParts={designStudio.selectedParts}
                  simpleMode={designStudio.simpleMode}
                  validation={designStudio.validation}
                  testBenchResult={designStudio.testBenchResult}
                  validating={designStudio.validating}
                  applying={designStudio.applying}
                  testing={designStudio.testing}
                  garageBuilds={designStudio.garageBuilds}
                  savingGarage={designStudio.savingGarage}
                  exportingPdf={designStudio.exportingPdf}
                  garageStatusMsg={designStudio.garageStatusMsg}
                  errorMsg={designStudio.errorMsg}
                  appliedStatusMsg={designStudio.appliedStatusMsg}
                  onAutoFixMismatch={() => {
                    void designStudio.autoFixMismatch()
                  }}
                  onApplyAndDrive={() => {
                    void designStudio.applyAndDrive()
                  }}
                  onRunAutomatedTest={() => {
                    void designStudio.runAutomatedTest()
                  }}
                  onNavigateTab={handleSelectTab}
                  onSaveToGarage={(name) => {
                    void designStudio.saveToGarage(name)
                  }}
                  onLoadFromGarage={(buildId) => {
                    void designStudio.loadFromGarage(buildId)
                  }}
                  onDuplicateGarageBuild={(buildId) => {
                    void designStudio.duplicateGarageBuild(buildId)
                  }}
                  onDeleteGarageBuild={(buildId) => {
                    void designStudio.deleteGarageBuild(buildId)
                  }}
                  onExportGarageJson={(rec) => {
                    designStudio.exportGarageBuildJson(rec)
                  }}
                  onExportPdfReport={(name) => {
                    void designStudio.exportEngineeringPdf(name)
                  }}
                />
              )}
            </CollapsibleSideDrawer>
          )}

          {benchPartId === null && activeTab === 'economics' && (
            <EconomicsRightWorkspacePanel
              vehicleLabel={activePackSpecs.vehicleLabel}
              request={tcoRequest}
              response={tcoResponse}
              loading={tcoLoading}
            />
          )}

          {benchPartId === null && activeTab === 'compare' && (
            <CompareRightWorkspacePanel
              result={compareResult}
              catalogParts={designStudio.parts}
              comparing={compareLoading}
              loadingIntoTwin={designStudio.applying}
              justLoadedSlot={compareLoadedSlot}
              errorMsg={compareErrorMsg}
              onLoadSlotIntoTwin={(slot) => {
                void handleLoadCompareSlotIntoTwin(slot)
              }}
              onLoadWinnerIntoTwin={() => {
                void handleLoadCompareWinnerIntoTwin()
              }}
            />
          )}
          </main>

          <AskVoltTwinDrawer
            open={assistantOpen}
            apiBase={apiBase}
            sessionId={sessionId}
            frame={latestFrame}
            onClose={() => setAssistantOpen(false)}
          />
        </div>

        {missionsModalOpen && (
          <LabMissionsModal
            snapshot={missionsSnapshot}
            loading={missionsLoading}
            errorMsg={missionsError}
            onStartMission={(missionId, targetTab) => {
              void handleStartMission(missionId, targetTab)
            }}
            onResetMission={() => {
              void handleResetMission()
            }}
            onNavigateTab={handleSelectTab}
            onClose={() => setMissionsModalOpen(false)}
          />
        )}

        {activeTab === 'design' &&
          designStudio.showTestModal &&
          designStudio.testBenchResult !== null && (
            <DesignTestReportModal
              result={designStudio.testBenchResult}
              exportingPdf={designStudio.exportingPdf}
              onClose={designStudio.closeTestModal}
              onExportJson={designStudio.exportBuildJson}
              onExportPdf={() => {
                void designStudio.exportEngineeringPdf()
              }}
            />
          )}
      </div>
    </HintsProvider>
  )
}

export default App
