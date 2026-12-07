import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CenterViewport } from './components/CenterViewport'
import {
  ChargingLeftControlPanel,
  ChargingRightTelemetryPanel,
} from './components/ChargingPanels'
import {
  EconomicsLeftControlsPanel,
  EconomicsRightWorkspacePanel,
} from './components/EconomicsPanels'
import { HintsProvider } from './components/HintsProvider'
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
import { TopCommandBar } from './components/TopCommandBar'
import type { ViewportDisplayMode, ViewportEngine } from './engine/ViewportEngine'
import { type ChargingPatch, type EnvironmentPatch, useVoltTwinSocket } from './hooks/useVoltTwinSocket'
import type {
  ChargingProfilesResponse,
  CustomVehicleParams,
  DesignCatalogResponse,
  DesignPartCatalogItem,
  DriveMode,
  EnvironmentOptionsResponse,
  EnvironmentPresetId,
  EnvironmentPresetInfo,
  EnvironmentPresetsResponse,
  FaultName,
  PartId,
  PresetSpec,
  PresetsResponse,
  RegenLevel,
  RouteId,
  RouteSpec,
  RoutesResponse,
  SpeedMultiplier,
  TcoCalculationRequest,
  TcoCalculationResponse,
  VehiclePresetId,
  WorkbenchTab,
} from './types/telemetry'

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
  const [selectedModuleId, setSelectedModuleId] = useState<number | null>(null)
  const [selectedPartId, setSelectedPartId] = useState<PartId>('battery_pack')
  const [isolatedPartId, setIsolatedPartId] = useState<PartId | null>(null)

  const {
    status,
    sessionId,
    latestFrame,
    history,
    partTempHistory,
    distanceM,
    eventLog,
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

  const handleSelectPart = useCallback(
    (partId: PartId) => {
      setSelectedPartId(partId)
      viewportRef.current?.selectPart(partId)
      commands.syncPartHistory(partId)
      setIsolatedPartId((prev) => (prev !== null ? partId : null))
    },
    [commands],
  )

  const handleToggleIsolateSelected = useCallback(() => {
    setIsolatedPartId((prev) => (prev !== null ? null : selectedPartId))
  }, [selectedPartId])

  const handleInspectPart = useCallback(
    (partId: PartId) => {
      setSelectedPartId(partId)
      viewportRef.current?.selectPart(partId)
      commands.syncPartHistory(partId)
      setExplodedFactor(0.75)
      setActiveTab('parts')
    },
    [commands],
  )

  const handleDriveInput = useCallback(
    (input: { throttle?: number; brake?: number }) => {
      commands.setDriveInput(input)
    },
    [commands],
  )

  const handleSelectTab = useCallback(
    (tab: WorkbenchTab) => {
      setActiveTab(tab)
      if (tab === 'parts') {
        commands.syncPartHistory(selectedPartId)
      } else {
        setIsolatedPartId(null)
      }
    },
    [commands, selectedPartId],
  )

  const liveParts = latestFrame?.parts ?? []
  const selectedPartTelemetry = liveParts.find((p) => p.part_id === selectedPartId)

  return (
    <HintsProvider>
      <div className="h-screen w-screen overflow-hidden grid grid-rows-[56px_44px_minmax(0,1fr)] bg-[#0B0E11] text-[#E6EDF3]">
        <TopCommandBar
        activeTab={activeTab}
        status={status}
        playing={playing}
        speedMultiplier={speedMultiplier}
        mode={mode}
        isCharging={latestFrame?.charging.is_charging ?? false}
        vehicleHealthPct={latestFrame?.vehicle_health_score ?? 100}
        activeDtcCount={latestFrame?.active_dtc_alerts.length ?? 0}
        onSelectTab={handleSelectTab}
        onTogglePlay={handleTogglePlay}
        onReset={handleReset}
        onSpeedMultChange={handleSpeedMultChange}
        onModeChange={handleModeChange}
      />

      <main className="min-h-0 flex w-full overflow-hidden divide-x divide-[#222933]">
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
            explodedFactor={explodedFactor}
            isolatedPartId={isolatedPartId}
            onSelectPart={handleSelectPart}
            onToggleExplode={() => setExplodedFactor((prev) => (prev >= 0.5 ? 0 : 1))}
            onToggleIsolate={handleToggleIsolateSelected}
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
            onSelectPart={handleSelectPart}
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

        {activeTab === 'design' && (
          <DesignLeftBuilderPanel
            categories={designStudio.categories}
            parts={designStudio.parts}
            prototypes={designStudio.prototypes}
            activePrototypeId={designStudio.activePrototypeId}
            selectedParts={designStudio.selectedParts}
            expandedCategory={designStudio.expandedCategory}
            selectedPartId={designStudio.selectedPartId}
            simpleMode={designStudio.simpleMode}
            validation={designStudio.validation}
            loading={designStudio.loading}
            onToggleMode={designStudio.setSimpleMode}
            onSelectPrototype={(pid) => {
              void designStudio.selectPrototype(pid)
            }}
            onToggleCategory={designStudio.toggleCategory}
            onSelectPart={designStudio.selectPart}
            onSwapOption={(partId, specId) => {
              void designStudio.swapPartOption(partId, specId)
            }}
          />
        )}

        <CenterViewport
          hidden={activeTab === 'economics'}
          viewportRef={viewportRef}
          frame={latestFrame}
          mode={mode}
          explodedFactor={explodedFactor}
          displayMode={displayMode}
          selectedModuleId={selectedModuleId}
          onExplodedFactorChange={setExplodedFactor}
          onDisplayModeChange={setDisplayMode}
          onSelectModule={handleSelectModule}
          onSelectPart={handleSelectPart}
          onDriveInput={handleDriveInput}
          designOverlay={
            activeTab === 'design' ? (
              <DesignViewportOverlay
                prototypeLabel={
                  designStudio.prototypes.find(
                    (p) => p.prototype_id === designStudio.activePrototypeId,
                  )?.name ?? 'Custom Starter EV'
                }
                installedCount={
                  designStudio.validation?.bom.installed_parts_count ??
                  Object.keys(designStudio.selectedParts).length
                }
                totalCount={designStudio.validation?.bom.total_parts_count ?? 24}
                showBodyShell={designStudio.showBodyShell}
                explodedFactor={explodedFactor}
                onToggleBodyShell={designStudio.toggleBodyShell}
                onExplodedFactorChange={setExplodedFactor}
                onResetCamera={designStudio.resetCamera}
              />
            ) : undefined
          }
        />

        {activeTab === 'overview' && (
          <OverviewRightPanel
            frame={latestFrame}
            routes={routes}
            activeRouteId={routeId}
            distanceM={distanceM}
            onRouteChange={handleRouteChange}
            onNavigateTab={handleSelectTab}
          />
        )}

        {activeTab === 'parts' && (
          <PartsRightInspectorPanel
            part={selectedPartTelemetry}
            catalog={partsCatalog}
            tempHistory={partTempHistory[selectedPartId] ?? []}
            apiBase={apiBase}
            sessionId={sessionId}
            onRepairPart={handleRepairPart}
          />
        )}

        {activeTab === 'environment' && (
          <EnvironmentRightControlsPanel
            frame={latestFrame}
            envState={envState}
            envOptions={envOptions}
            onUpdateEnv={handleUpdateEnv}
            onInspectPart={handleInspectPart}
          />
        )}

        {activeTab === 'faults' && (
          <FaultLabRightDiagnosticsPanel
            frame={latestFrame}
            catalog={partsCatalog}
            eventLog={eventLog}
            onInspectFailingPart={handleInspectPart}
            onRepairAllParts={() => commands.repairAllParts()}
          />
        )}

        {activeTab === 'charging' && (
          <ChargingRightTelemetryPanel
            frame={latestFrame}
            profilesResp={chargingProfilesResp}
            onNavigateTab={handleSelectTab}
          />
        )}

        {activeTab === 'economics' && (
          <EconomicsRightWorkspacePanel
            vehicleLabel={activePackSpecs.vehicleLabel}
            request={tcoRequest}
            response={tcoResponse}
            loading={tcoLoading}
          />
        )}

        {activeTab === 'design' && (
          <DesignRightScorecardPanel
            parts={designStudio.parts}
            selectedParts={designStudio.selectedParts}
            simpleMode={designStudio.simpleMode}
            validation={designStudio.validation}
            testBenchResult={designStudio.testBenchResult}
            validating={designStudio.validating}
            applying={designStudio.applying}
            testing={designStudio.testing}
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
          />
        )}
      </main>

        {activeTab === 'design' &&
          designStudio.showTestModal &&
          designStudio.testBenchResult !== null && (
            <DesignTestReportModal
              result={designStudio.testBenchResult}
              onClose={designStudio.closeTestModal}
              onExportJson={designStudio.exportBuildJson}
            />
          )}
      </div>
    </HintsProvider>
  )
}

export default App
