import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Eye,
  Layers,
  Scissors,
  ShieldCheck,
  Square,
  Thermometer,
  Wrench,
  X,
} from 'lucide-react'
import {
  type BenchCameraPreset,
  type SectionAxis,
  TEARDOWN_PART_REGISTRY,
  type TeardownRegistryEntry,
} from '../engine/PartInspectionBench'
import {
  THERMAL_IRONBOW_CSS_GRADIENT,
  THERMAL_IRONBOW_STOPS,
} from '../engine/thermalShader'
import { getActiveViewportEngine, type SectionCutState } from '../engine/ViewportEngine'
import type {
  DesignPartId,
  DesignPartTelemetry,
  PartBenchSceneInfo,
  PartStatus,
  SubComponentSpec,
} from '../types/telemetry'
import type { DesignV2PartItem } from './design/types'

interface PartBenchOverlayProps {
  partId: DesignPartId
  benchInfo: PartBenchSceneInfo | null
  livePart: DesignPartTelemetry | undefined
  catalogItem: DesignV2PartItem | undefined
  selectedSpecId: string | undefined
  internalExplodePct?: number
  onInternalExplodePctChange?: (pct: number) => void
  thermalOverlayEnabled?: boolean
  onToggleThermalOverlay?: () => void
  onHoverSubComponent: (subQuery: string | null) => void
  onReturnToFullVehicle: () => void
}

type TreeGroupId =
  | 'battery'
  | 'power_electronics'
  | 'drivetrain'
  | 'thermal'
  | 'chassis_suspension'
  | 'brakes_wheels'

const TREE_SUBSYSTEM_GROUPS: ReadonlyArray<{ id: TreeGroupId; label: string }> = [
  { id: 'battery', label: 'Battery' },
  { id: 'power_electronics', label: 'Power Electronics' },
  { id: 'drivetrain', label: 'Drivetrain' },
  { id: 'thermal', label: 'Thermal' },
  { id: 'chassis_suspension', label: 'Chassis & Suspension' },
  { id: 'brakes_wheels', label: 'Brakes & Wheels' },
]

const BRAKE_WHEEL_PART_IDS = new Set<DesignPartId>(['brake_system', 'tyres_hubs'])

function classifyEntryGroup(entry: TeardownRegistryEntry): TreeGroupId {
  if (BRAKE_WHEEL_PART_IDS.has(entry.parentPartId)) return 'brakes_wheels'
  switch (entry.subsystem) {
    case 'Battery & HV Pack':
      return 'battery'
    case 'Power Electronics':
      return 'power_electronics'
    case 'Electric Drive Unit (EDU)':
      return 'drivetrain'
    case 'Thermal Management':
      return 'thermal'
    default:
      return 'chassis_suspension'
  }
}

const CAD_CAMERA_PRESETS: ReadonlyArray<{ id: BenchCameraPreset; label: string }> = [
  { id: 'iso', label: 'ISO' },
  { id: 'front', label: 'FRONT' },
  { id: 'side', label: 'SIDE' },
  { id: 'top', label: 'TOP' },
]

function statusAccentColor(status: PartStatus | undefined): string {
  if (status === 'CRITICAL') return 'var(--cae-status-fault)'
  if (status === 'DEGRADED' || status === 'ELEVATED') return 'var(--cae-status-caution)'
  return 'var(--cae-accent-primary)'
}

export function PartBenchOverlay({
  partId,
  benchInfo,
  livePart,
  catalogItem,
  selectedSpecId,
  internalExplodePct = 0,
  onInternalExplodePctChange,
  thermalOverlayEnabled = true,
  onToggleThermalOverlay,
  onHoverSubComponent,
  onReturnToFullVehicle,
}: PartBenchOverlayProps) {
  const [hoveredSubKey, setHoveredSubKey] = useState<string | null>(null)
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({})
  const [activeCadPreset, setActiveCadPreset] = useState<BenchCameraPreset>('iso')
  const [isolated3dSubPart, setIsolated3dSubPart] = useState<{
    subPartId: string
    subPartName: string
  } | null>(null)
  const [sectionState, setSectionState] = useState<SectionCutState>(() => {
    const engine = getActiveViewportEngine()
    return (
      engine?.getSectionCutState() ?? {
        enabled: false,
        axis: 'x',
        position: 0.5,
        flipped: false,
      }
    )
  })
  const [localExplodePct, setLocalExplodePct] = useState<number>(internalExplodePct)
  const [selectedTargetOverride, setSelectedTargetOverride] = useState<{
    partId: DesignPartId
    targetId: string
  } | null>(null)
  const [groupToggles, setGroupToggles] = useState<Partial<Record<TreeGroupId, boolean>>>({})

  const effectiveExplodePct = onInternalExplodePctChange ? internalExplodePct : localExplodePct
  const activeTargetId =
    selectedTargetOverride && selectedTargetOverride.partId === partId
      ? selectedTargetOverride.targetId
      : (getActiveViewportEngine()?.getActiveBenchTargetId() ?? partId)

  const groupedTree = useMemo(() => {
    const map: Record<TreeGroupId, TeardownRegistryEntry[]> = {
      battery: [],
      power_electronics: [],
      drivetrain: [],
      thermal: [],
      chassis_suspension: [],
      brakes_wheels: [],
    }
    for (const entry of TEARDOWN_PART_REGISTRY) {
      map[classifyEntryGroup(entry)].push(entry)
    }
    return map
  }, [])

  const activeGroupId = useMemo(() => {
    const match =
      TEARDOWN_PART_REGISTRY.find((r) => r.id === activeTargetId) ??
      TEARDOWN_PART_REGISTRY.find((r) => r.parentPartId === partId)
    return match ? classifyEntryGroup(match) : 'battery'
  }, [activeTargetId, partId])

  useEffect(() => {
    const engine = getActiveViewportEngine()
    if (!engine) return
    const unsubSection = engine.onSectionStateChange((next) => setSectionState(next))
    const unsubSubPart = engine.onBenchSubPartChange((hit) => setIsolated3dSubPart(hit))
    return () => {
      unsubSection()
      unsubSubPart()
    }
  }, [partId])

  const activeSpecId = livePart?.active_spec ?? selectedSpecId ?? catalogItem?.default_spec
  const activeOption =
    catalogItem?.options.find((opt) => opt.spec_id === activeSpecId) ?? catalogItem?.options[0]

  const statusColor = statusAccentColor(livePart?.status)
  const displayName =
    benchInfo?.partName ?? catalogItem?.name ?? livePart?.name ?? partId.toUpperCase()
  const subsystemName =
    catalogItem?.subsystem ?? livePart?.subsystem ?? 'MECHANICAL SUBSYSTEM'

  const oemDims = catalogItem?.dimensions_mm
  const liveDims = benchInfo?.liveDimensionsMm
  const tempRange = catalogItem?.operating_temp_c
  const subComponents: readonly SubComponentSpec[] = catalogItem?.sub_components ?? []
  const meshAssemblies3D = benchInfo?.subComponentNames3D ?? []

  const liveTempC = livePart?.temp_c ?? tempRange?.nominal_c ?? 32.0
  const tempSpan = tempRange ? Math.max(tempRange.max_c - tempRange.min_c, 1) : 100
  const tempFillPct = tempRange
    ? Math.min(Math.max(((liveTempC - tempRange.min_c) / tempSpan) * 100, 0), 100)
    : 35
  const tempOutOfRange =
    tempRange !== undefined && (liveTempC > tempRange.max_c || liveTempC < tempRange.min_c)

  const handleToggleCheck = (checkKey: string) => {
    setCheckedItems((prev) => ({
      ...prev,
      [checkKey]: !prev[checkKey],
    }))
  }

  const handleHoverEnter = (key: string, query: string) => {
    setHoveredSubKey(key)
    onHoverSubComponent(query)
  }

  const handleHoverLeave = () => {
    setHoveredSubKey(null)
    onHoverSubComponent(null)
  }

  const handleSelectTreeTarget = (entry: TeardownRegistryEntry) => {
    const engine = getActiveViewportEngine()
    setSelectedTargetOverride({ partId: entry.parentPartId, targetId: entry.id })
    setActiveCadPreset(entry.defaultPreset)
    setIsolated3dSubPart(null)
    if (engine) {
      engine.setPartBenchTarget(entry.id)
    }
  }

  const handleExplodeChange = (pct: number) => {
    setLocalExplodePct(pct)
    if (onInternalExplodePctChange) {
      onInternalExplodePctChange(pct)
    } else {
      getActiveViewportEngine()?.setInternalExplodeFactor(pct / 100)
    }
  }

  const handleSelectCadPreset = (preset: BenchCameraPreset) => {
    setActiveCadPreset(preset)
    getActiveViewportEngine()?.setCameraView(preset)
  }

  const handleSectionPatch = (patch: Partial<SectionCutState>) => {
    const engine = getActiveViewportEngine()
    if (engine) {
      engine.setSectionCut(patch)
      setSectionState(engine.getSectionCutState())
    } else {
      setSectionState((prev) => ({ ...prev, ...patch }))
    }
  }

  const handleClear3dIsolation = () => {
    setIsolated3dSubPart(null)
    getActiveViewportEngine()?.setBenchIsolatedSubPart(null)
    onHoverSubComponent(null)
  }

  const metricEntries = livePart ? Object.entries(livePart.metrics) : []
  const checkedCount = subComponents.filter(
    (sub) => checkedItems[`${partId}:${sub.sub_id}`],
  ).length

  return (
    <div
      aria-label="Engineering Teardown Studio & Part Inspection"
      className="p-2.5 space-y-2"
    >
      {/* Specimen Header + Return Action */}
      <section className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-2.5 flex flex-col gap-2">
        <button
          type="button"
          data-active="true"
          data-tone="cyan"
          onClick={onReturnToFullVehicle}
          className="cae-detent w-full h-7 px-2.5 justify-between text-[10px] cae-status uppercase tracking-wider font-semibold"
        >
          <span className="flex items-center gap-1.5">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Full Vehicle</span>
          </span>
          <span className="text-[9px] text-[var(--cae-text-muted)]">ESC</span>
        </button>

        <div className="flex items-start justify-between gap-2 border-t border-[var(--cae-border-hairline)] pt-2">
          <div className="min-w-0">
            <div className="text-[9px] cae-telemetry uppercase tracking-wider text-[var(--cae-accent-primary)]">
              TARGET // {activeTargetId.toUpperCase()}
            </div>
            <h2 className="text-xs cae-status font-semibold text-[var(--cae-text-primary)] mt-0.5 leading-snug">
              {displayName}
            </h2>
            <div className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-secondary)] mt-0.5">
              {subsystemName}
            </div>
          </div>

          <span
            className="shrink-0 border rounded-[var(--cae-radius-xs)] px-1.5 py-0.5 text-[9px] cae-status font-semibold uppercase"
            style={{
              borderColor: statusColor,
              color: statusColor,
              backgroundColor: 'var(--cae-bg-recessed)',
            }}
          >
            {livePart?.status ?? 'NOMINAL'}
          </span>
        </div>

        {isolated3dSubPart && (
          <div className="border border-[var(--cae-accent-primary-border)] bg-[var(--cae-bg-recessed)] px-2 py-1 flex items-center justify-between gap-2 text-[10px]">
            <span className="truncate cae-status text-[var(--cae-accent-primary)]">
              ISOLATED: {isolated3dSubPart.subPartName}
            </span>
            <button
              type="button"
              onClick={handleClear3dIsolation}
              title="Clear isolated sub-part selection"
              className="cae-detent h-5 px-1.5 text-[9px] cae-status uppercase shrink-0"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </div>
        )}
      </section>

      {/* Collapsible Engineering Part Tree (6 Subsystems) */}
      <section className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)]">
        <div className="px-2.5 py-1.5 border-b border-[var(--cae-border-hairline)] flex items-center justify-between">
          <span className="text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            ENGINEERING PART TREE
          </span>
          <span className="cae-telemetry text-[9px] text-[var(--cae-text-muted)]">
            {TEARDOWN_PART_REGISTRY.length} ITEMS
          </span>
        </div>

        <div className="divide-y divide-[var(--cae-border-hairline)]">
          {TREE_SUBSYSTEM_GROUPS.map((group) => {
            const entries = groupedTree[group.id]
            const isOpen = groupToggles[group.id] ?? group.id === activeGroupId
            return (
              <div key={group.id}>
                <button
                  type="button"
                  onClick={() =>
                    setGroupToggles((prev) => ({
                      ...prev,
                      [group.id]: !(prev[group.id] ?? group.id === activeGroupId),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-[var(--cae-bg-raised)] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-primary)]">
                    {isOpen ? (
                      <ChevronDown className="h-3 w-3 text-[var(--cae-text-muted)]" />
                    ) : (
                      <ChevronRight className="h-3 w-3 text-[var(--cae-text-muted)]" />
                    )}
                    <span>{group.label}</span>
                  </span>
                  <span className="cae-telemetry text-[9px] text-[var(--cae-text-muted)]">
                    {entries.length}
                  </span>
                </button>

                {isOpen && (
                  <div className="bg-[var(--cae-bg-recessed)] border-t border-[var(--cae-border-hairline)] px-1.5 py-1 flex flex-col gap-0.5">
                    {entries.map((entry) => {
                      const isActive = activeTargetId === entry.id
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => handleSelectTreeTarget(entry)}
                          className={`w-full px-2 py-1 flex items-center justify-between gap-1.5 text-left rounded-[var(--cae-radius-xs)] border text-[10px] transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[var(--cae-accent-primary)] bg-[var(--cae-bg-raised)] text-[var(--cae-text-primary)]'
                              : 'border-transparent hover:border-[var(--cae-border-hairline)] text-[var(--cae-text-secondary)] hover:text-[var(--cae-text-primary)]'
                          }`}
                        >
                          <span className="truncate cae-status">{entry.label}</span>
                          <span
                            className={`shrink-0 px-1 py-px text-[8px] cae-telemetry uppercase border rounded-[var(--cae-radius-xs)] ${
                              entry.kind === 'assembly'
                                ? 'border-[var(--cae-border-strong)] text-[var(--cae-text-muted)]'
                                : 'border-[var(--cae-accent-primary-border)] text-[var(--cae-accent-primary)]'
                            }`}
                          >
                            {entry.kind === 'assembly' ? 'ASSEM' : 'PART'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* Teardown Controls: CAD Views, Explode, Axial Cutaway, FLIR Scale */}
      <section className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-2.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-[var(--cae-border-hairline)] pb-1">
          <span className="text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            TEARDOWN & SECTION CONTROLS
          </span>
          <span className="cae-telemetry text-[10px] text-[var(--cae-accent-primary)]">
            {effectiveExplodePct}%
          </span>
        </div>

        {/* CAD View Preset Buttons */}
        <div className="grid grid-cols-4 gap-1">
          {CAD_CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-active={activeCadPreset === preset.id ? 'true' : 'false'}
              data-tone="cyan"
              onClick={() => handleSelectCadPreset(preset.id)}
              className="cae-detent cae-detent-segment h-6 text-[9px] cae-status uppercase font-semibold"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Continuous Explode Slider (0% - 100%) */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9px] cae-status uppercase text-[var(--cae-text-muted)]">
            <span className="flex items-center gap-1">
              <Layers className="h-3 w-3 text-[var(--cae-accent-primary)]" />
              <span>Explode Separation</span>
            </span>
            <span className="cae-telemetry text-[var(--cae-text-primary)]">{effectiveExplodePct}%</span>
          </div>
          <input
            type="range"
            aria-label="Internal Sub-Assembly Explode"
            min={0}
            max={100}
            step={1}
            value={effectiveExplodePct}
            onChange={(e) => handleExplodeChange(Number(e.target.value))}
            className="cae-slider w-full"
          />
          <div className="grid grid-cols-4 gap-1">
            {[0, 35, 70, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                data-active={effectiveExplodePct === pct ? 'true' : 'false'}
                data-tone="cyan"
                onClick={() => handleExplodeChange(pct)}
                className="cae-detent h-5 text-[9px] cae-telemetry"
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        {/* Axial Cutaway Clipping Plane */}
        <div className="border-t border-[var(--cae-border-hairline)] pt-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              aria-pressed={sectionState.enabled}
              data-active={sectionState.enabled ? 'true' : 'false'}
              data-tone="amber"
              onClick={() => handleSectionPatch({ enabled: !sectionState.enabled })}
              className="cae-detent h-6 px-2 gap-1 text-[9px] cae-status uppercase font-semibold"
            >
              <Scissors className="h-3 w-3" />
              <span>Cutaway {sectionState.enabled ? 'ON' : 'OFF'}</span>
            </button>

            <div className="flex items-center gap-0.5">
              {(['x', 'y', 'z'] as SectionAxis[]).map((ax) => (
                <button
                  key={ax}
                  type="button"
                  data-active={sectionState.enabled && sectionState.axis === ax ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => handleSectionPatch({ enabled: true, axis: ax })}
                  className="cae-detent cae-detent-segment h-6 w-6 text-[9px] cae-status uppercase font-semibold"
                >
                  {ax.toUpperCase()}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={sectionState.flipped}
                data-active={sectionState.enabled && sectionState.flipped ? 'true' : 'false'}
                data-tone="amber"
                onClick={() =>
                  handleSectionPatch({ enabled: true, flipped: !sectionState.flipped })
                }
                className="cae-detent h-6 px-1.5 text-[9px] cae-status uppercase"
              >
                FLIP
              </button>
            </div>
          </div>

          <input
            type="range"
            aria-label="Axial Cutaway Plane Offset"
            min={0}
            max={1}
            step={0.01}
            value={sectionState.position}
            onChange={(e) =>
              handleSectionPatch({ enabled: true, position: Number(e.target.value) })
            }
            className="cae-slider w-full"
          />
        </div>

        {/* Thermal Heatmap Overlay + FLIR Ironbow Scale Legend */}
        {onToggleThermalOverlay && (
          <div className="border-t border-[var(--cae-border-hairline)] pt-2 flex flex-col gap-1.5">
            <button
              type="button"
              aria-pressed={thermalOverlayEnabled}
              data-active={thermalOverlayEnabled ? 'true' : 'false'}
              data-tone="amber"
              onClick={onToggleThermalOverlay}
              className="cae-detent w-full h-6 px-2 justify-between text-[9px] cae-status uppercase tracking-wider"
            >
              <span className="flex items-center gap-1.5">
                <Thermometer className="h-3 w-3" />
                <span>FLIR Thermal Heatmap</span>
              </span>
              <span className="cae-telemetry font-semibold">
                {thermalOverlayEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <div className="flex flex-col gap-0.5">
              <div
                className="h-1.5 w-full border border-[var(--cae-border-hairline)]"
                style={{ background: THERMAL_IRONBOW_CSS_GRADIENT }}
              />
              <div className="flex items-center justify-between text-[8px] cae-telemetry text-[var(--cae-text-muted)]">
                {THERMAL_IRONBOW_STOPS.map((stop) => (
                  <span key={stop.label}>{stop.label}</span>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Crisp Technical Spec & Health Table */}
      <section className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)]">
        <div className="px-2.5 py-1.5 border-b border-[var(--cae-border-hairline)] flex items-center justify-between">
          <span className="text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            SPECIFICATION & HEALTH TABLE
          </span>
          <span className="cae-telemetry text-[9px] text-[var(--cae-accent-primary)]">20 Hz</span>
        </div>

        <table className="w-full text-[10px] border-collapse">
          <tbody className="divide-y divide-[var(--cae-border-hairline)]">
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                Active Spec
              </td>
              <td className="px-2.5 py-1 text-right cae-status text-[var(--cae-text-primary)] font-medium">
                {activeOption ? `${activeOption.label} (${activeOption.badge})` : '--'}
              </td>
            </tr>
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                3D Envelope
              </td>
              <td className="px-2.5 py-1 text-right cae-telemetry text-[var(--cae-accent-primary)] font-semibold">
                {liveDims
                  ? `${liveDims.lengthMm} × ${liveDims.widthMm} × ${liveDims.heightMm} mm`
                  : 'MEASURING'}
              </td>
            </tr>
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                OEM Envelope
              </td>
              <td className="px-2.5 py-1 text-right cae-telemetry text-[var(--cae-text-primary)]">
                {oemDims
                  ? `${Math.round(oemDims.length_mm)} × ${Math.round(oemDims.width_mm)} × ${Math.round(oemDims.height_mm)} mm`
                  : '--'}
              </td>
            </tr>
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                Component Mass
              </td>
              <td className="px-2.5 py-1 text-right cae-telemetry text-[var(--cae-text-primary)]">
                {activeOption ? `${activeOption.mass_kg.toFixed(1)} kg` : '--'}
              </td>
            </tr>
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                State of Health
              </td>
              <td
                className="px-2.5 py-1 text-right cae-telemetry font-semibold"
                style={{ color: statusColor }}
              >
                {livePart ? `${livePart.health_pct.toFixed(1)} %` : '--'}
              </td>
            </tr>
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                Temperature
              </td>
              <td
                className="px-2.5 py-1 text-right cae-telemetry font-semibold"
                style={{
                  color: tempOutOfRange ? 'var(--cae-status-fault)' : 'var(--cae-text-primary)',
                }}
              >
                {livePart ? `${livePart.temp_c.toFixed(1)} °C` : `${liveTempC.toFixed(1)} °C`}
              </td>
            </tr>
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                Load / Eff
              </td>
              <td className="px-2.5 py-1 text-right cae-telemetry text-[var(--cae-text-primary)]">
                {livePart
                  ? `${Math.round(livePart.stress_pct)}% / ${livePart.efficiency_pct.toFixed(1)}%`
                  : '--'}
              </td>
            </tr>
            <tr>
              <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                Temp Window
              </td>
              <td className="px-2.5 py-1 text-right cae-telemetry text-[var(--cae-text-secondary)]">
                {tempRange
                  ? `${tempRange.min_c.toFixed(0)}°C .. +${tempRange.max_c.toFixed(0)}°C`
                  : '-40°C .. +85°C'}
              </td>
            </tr>
            {metricEntries.map(([key, val]) => (
              <tr key={key}>
                <td className="px-2.5 py-1 cae-status text-[var(--cae-text-muted)] uppercase text-[9px]">
                  {key.replaceAll('_', ' ')}
                </td>
                <td className="px-2.5 py-1 text-right cae-telemetry text-[var(--cae-text-primary)]">
                  {typeof val === 'number' ? val.toFixed(2) : String(val)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="px-2.5 py-2 border-t border-[var(--cae-border-hairline)] flex flex-col gap-1.5 text-[10px]">
          <div className="h-1.5 w-full bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)] overflow-hidden">
            <div
              className="h-full transition-[width] duration-150"
              style={{
                width: `${tempFillPct}%`,
                backgroundColor: tempOutOfRange ? 'var(--cae-status-fault)' : statusColor,
              }}
            />
          </div>

          <div className="text-[9px] text-[var(--cae-text-secondary)]">
            <span className="cae-status uppercase text-[var(--cae-text-muted)] mr-1">MAT:</span>
            <span>
              {catalogItem?.material_spec ??
                'Automotive structural alloy & reinforced polymer housing'}
            </span>
          </div>

          {livePart && livePart.dtc_codes.length > 0 ? (
            <div className="border border-[var(--cae-status-fault)] bg-[var(--cae-bg-recessed)] px-2 py-1 flex items-start gap-1.5 text-[9px] cae-telemetry text-[var(--cae-status-fault)]">
              <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-0.5">
                {livePart.dtc_codes.map((code) => (
                  <span key={code}>{code}</span>
                ))}
              </div>
            </div>
          ) : (
            <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)] px-2 py-1 flex items-center gap-1.5 text-[9px] cae-status text-[var(--cae-accent-primary)]">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span>ZERO ACTIVE FAULTS // BENCH NOMINAL</span>
            </div>
          )}
        </div>
      </section>

      {/* Interactive Sub-Component Checklist */}
      <section className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between border-b border-[var(--cae-border-hairline)] pb-1">
          <span className="flex items-center gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            <Layers className="h-3 w-3 text-[var(--cae-accent-primary)]" />
            <span>SUB-COMPONENT CHECKLIST</span>
          </span>
          <span className="cae-telemetry text-[9px] text-[var(--cae-accent-primary)]">
            {checkedCount}/{subComponents.length} VERIFIED
          </span>
        </div>

        <div className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)] flex items-center gap-1.5">
          <Eye className="h-3 w-3 text-[var(--cae-accent-primary)] shrink-0" />
          <span>HOVER TO HIGHLIGHT · CLICK 3D MESH TO ISOLATE</span>
        </div>

        <div className="flex flex-col gap-1">
          {subComponents.map((sub, idx) => {
            const checkKey = `${partId}:${sub.sub_id}`
            const isChecked = Boolean(checkedItems[checkKey])
            const isHovered = hoveredSubKey === checkKey
            const query = `${sub.sub_id}:::${sub.name}`
            return (
              <div
                key={sub.sub_id}
                onMouseEnter={() => handleHoverEnter(checkKey, query)}
                onMouseLeave={handleHoverLeave}
                onFocus={() => handleHoverEnter(checkKey, query)}
                onBlur={handleHoverLeave}
                tabIndex={0}
                className={`border p-2 transition-colors cursor-pointer ${
                  isHovered
                    ? 'border-[var(--cae-accent-primary)] bg-[var(--cae-bg-raised)]'
                    : 'border-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)] hover:border-[var(--cae-border-strong)]'
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    aria-label={`Mark ${sub.name} inspected`}
                    aria-pressed={isChecked}
                    onClick={() => handleToggleCheck(checkKey)}
                    className="mt-0.5 text-[var(--cae-accent-primary)] hover:text-[var(--cae-text-primary)] shrink-0"
                  >
                    {isChecked ? (
                      <CheckSquare className="h-3.5 w-3.5" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-[var(--cae-text-muted)]" />
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] cae-status font-semibold text-[var(--cae-text-primary)] leading-tight">
                        <span className="cae-telemetry text-[9px] text-[var(--cae-text-muted)] mr-1">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {sub.name}
                      </span>
                      {isHovered && (
                        <span className="text-[8px] cae-status uppercase px-1 py-0.5 border border-[var(--cae-accent-primary)] text-[var(--cae-accent-primary)] shrink-0">
                          3D HL
                        </span>
                      )}
                    </div>

                    <div className="text-[9px] cae-status text-[var(--cae-status-caution)] mt-0.5">
                      {sub.material}
                    </div>
                    <div className="text-[9px] text-[var(--cae-text-secondary)] mt-0.5 leading-snug">
                      {sub.role}
                    </div>
                    <div className="text-[9px] cae-status text-[var(--cae-accent-primary)] mt-1 pt-1 border-t border-[var(--cae-border-hairline)]">
                      CHECK :: {sub.inspection_check}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {meshAssemblies3D.length > 1 && (
          <div className="pt-1.5 border-t border-[var(--cae-border-hairline)] flex flex-col gap-1">
            <span className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)]">
              3D MESH GROUPS ({meshAssemblies3D.length})
            </span>
            <div className="flex flex-wrap gap-1">
              {meshAssemblies3D.map((meshName) => {
                const meshKey = `3d:${meshName}`
                const isHovered = hoveredSubKey === meshKey
                return (
                  <button
                    key={meshName}
                    type="button"
                    onMouseEnter={() => handleHoverEnter(meshKey, meshName)}
                    onMouseLeave={handleHoverLeave}
                    onFocus={() => handleHoverEnter(meshKey, meshName)}
                    onBlur={handleHoverLeave}
                    onClick={() => getActiveViewportEngine()?.setBenchIsolatedSubPart(meshName, false)}
                    className={`border px-1.5 py-0.5 text-[9px] cae-status transition-colors cursor-pointer ${
                      isHovered
                        ? 'border-[var(--cae-accent-primary)] bg-[var(--cae-bg-raised)] text-[var(--cae-accent-primary)]'
                        : 'border-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)] text-[var(--cae-text-secondary)] hover:text-[var(--cae-text-primary)]'
                    }`}
                  >
                    {meshName}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </section>

      {/* Field Inspection Sign-off Notes */}
      {catalogItem?.inspection_notes && (
        <section className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-2.5 flex items-start gap-2 text-[10px]">
          <Wrench className="h-3.5 w-3.5 text-[var(--cae-status-caution)] shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5">
            <span className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)]">
              SERVICE INSPECTION PROTOCOL
            </span>
            <span className="text-[var(--cae-text-secondary)] leading-relaxed">
              {catalogItem.inspection_notes}
            </span>
          </div>
        </section>
      )}
    </div>
  )
}
