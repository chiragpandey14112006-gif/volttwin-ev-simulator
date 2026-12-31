import { useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  CheckSquare,
  Cpu,
  Eye,
  Layers,
  ShieldCheck,
  Square,
  Thermometer,
  Wrench,
} from 'lucide-react'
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

function statusAccentColor(status: PartStatus | undefined): string {
  if (status === 'CRITICAL') return 'var(--cae-accent-crimson)'
  if (status === 'DEGRADED' || status === 'ELEVATED') return 'var(--cae-accent-amber)'
  return 'var(--cae-accent-cyan)'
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

  const activeSpecId = livePart?.active_spec ?? selectedSpecId ?? catalogItem?.default_spec
  const activeOption =
    catalogItem?.options.find((opt) => opt.spec_id === activeSpecId) ?? catalogItem?.options[0]

  const statusColor = statusAccentColor(livePart?.status)
  const displayName =
    catalogItem?.name ?? livePart?.name ?? benchInfo?.partName ?? partId.toUpperCase()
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

  const metricEntries = livePart ? Object.entries(livePart.metrics) : []
  const checkedCount = subComponents.filter(
    (sub) => checkedItems[`${partId}:${sub.sub_id}`],
  ).length

  return (
    <aside
      aria-label="Standalone Mechanical Part Bench Datasheet"
      className="w-[380px] shrink-0 h-full overflow-y-auto bg-[var(--cae-bg-chassis)] border-l border-[var(--cae-border-hairline)] p-4 space-y-3"
    >
      {/* Top Return Action + Component Identity Header */}
      <section className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-surface)] p-3.5 flex flex-col gap-3">
        <button
          type="button"
          data-active="true"
          data-tone="cyan"
          onClick={onReturnToFullVehicle}
          className="cae-detent w-full h-8 px-3 justify-between text-[11px] cae-status uppercase tracking-wider font-semibold"
        >
          <span className="flex items-center gap-2">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Full Vehicle</span>
          </span>
          <span className="text-[9px] text-[var(--cae-text-muted)]">ESC</span>
        </button>

        <div className="flex items-start justify-between gap-2 border-t border-[var(--cae-border-hairline)] pt-2.5">
          <div className="min-w-0">
            <div className="text-[9px] cae-status uppercase tracking-widest text-[var(--cae-accent-cyan)]">
              BENCH SPECIMEN // {partId}
            </div>
            <h2 className="text-sm cae-status font-semibold text-[var(--cae-text-primary)] mt-0.5 leading-snug">
              {displayName}
            </h2>
            <div className="text-[10px] cae-status uppercase tracking-wider text-[var(--cae-text-secondary)] mt-0.5">
              {subsystemName}
            </div>
          </div>

          <span
            className="shrink-0 border px-2 py-0.5 text-[10px] cae-status font-semibold uppercase"
            style={{
              borderColor: statusColor,
              color: statusColor,
              backgroundColor: 'var(--cae-bg-chassis)',
            }}
          >
            {livePart?.status ?? 'NOMINAL'}
          </span>
        </div>

        {activeOption && (
          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-elevated)] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]">
            <span className="cae-status text-[var(--cae-text-primary)] font-medium truncate">
              {activeOption.label}
            </span>
            <span className="cae-telemetry text-[var(--cae-accent-cyan)] shrink-0">
              {activeOption.badge}
            </span>
          </div>
        )}
      </section>

      {/* Internal Sub-Assembly Explode & Thermal Overlay Controls */}
      <section className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-surface)] p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-[var(--cae-border-hairline)] pb-1.5">
          <span className="flex items-center gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            <Layers className="h-3.5 w-3.5 text-[var(--cae-accent-cyan)]" />
            <span>INTERNAL SUB-ASSEMBLY EXPLODE</span>
          </span>
          <span className="cae-telemetry text-[11px] font-semibold text-[var(--cae-accent-cyan)]">
            {internalExplodePct}%
          </span>
        </div>

        <input
          type="range"
          aria-label="Internal Sub-Assembly Explode"
          min={0}
          max={100}
          step={1}
          value={internalExplodePct}
          onChange={(e) => onInternalExplodePctChange?.(Number(e.target.value))}
          className="cae-slider w-full"
        />

        <div className="grid grid-cols-4 gap-1.5">
          {[0, 35, 70, 100].map((pct) => (
            <button
              key={pct}
              type="button"
              data-active={internalExplodePct === pct ? 'true' : 'false'}
              data-tone="cyan"
              onClick={() => onInternalExplodePctChange?.(pct)}
              className="cae-detent h-6 text-[10px] cae-telemetry uppercase"
            >
              {pct}%
            </button>
          ))}
        </div>

        {onToggleThermalOverlay && (
          <button
            type="button"
            aria-pressed={thermalOverlayEnabled}
            data-active={thermalOverlayEnabled ? 'true' : 'false'}
            data-tone="amber"
            onClick={onToggleThermalOverlay}
            className="cae-detent w-full h-7 px-2.5 justify-between text-[10px] cae-status uppercase tracking-wider"
          >
            <span className="flex items-center gap-1.5">
              <Thermometer className="h-3 w-3" />
              <span>Thermal Heatmap Overlay</span>
            </span>
            <span className="cae-telemetry font-semibold">
              {thermalOverlayEnabled ? 'ON' : 'OFF'}
            </span>
          </button>
        )}
      </section>

      {/* Mechanical Engineering Datasheet */}
      <section className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-surface)] p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-[var(--cae-border-hairline)] pb-1.5">
          <span className="flex items-center gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            <Box className="h-3.5 w-3.5 text-[var(--cae-accent-cyan)]" />
            <span>ENGINEERING DATASHEET</span>
          </span>
          {activeOption && (
            <span className="cae-telemetry text-[11px] font-semibold text-[var(--cae-text-primary)]">
              MASS {activeOption.mass_kg.toFixed(1)} kg
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2">
            <div className="text-[9px] cae-status uppercase text-[var(--cae-text-muted)]">
              3D CAD ENVELOPE (L×W×H)
            </div>
            <div className="cae-dimension text-[11px] font-semibold text-[var(--cae-accent-cyan)] mt-0.5">
              {liveDims
                ? `${liveDims.lengthMm} × ${liveDims.widthMm} × ${liveDims.heightMm} mm`
                : 'MEASURING...'}
            </div>
          </div>

          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2">
            <div className="text-[9px] cae-status uppercase text-[var(--cae-text-muted)]">
              OEM SPEC ENVELOPE
            </div>
            <div className="cae-dimension text-[11px] font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {oemDims
                ? `${Math.round(oemDims.length_mm)} × ${Math.round(oemDims.width_mm)} × ${Math.round(oemDims.height_mm)} mm`
                : '--'}
            </div>
          </div>
        </div>

        <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2.5 flex flex-col gap-1.5 text-[10px]">
          <div>
            <span className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)] block">
              MATERIAL & CONSTRUCTION SPEC
            </span>
            <span className="cae-status text-[var(--cae-text-primary)] leading-relaxed">
              {catalogItem?.material_spec ??
                'Automotive structural alloy & reinforced polymer housing'}
            </span>
          </div>

          <div className="border-t border-[var(--cae-border-hairline)] pt-1.5">
            <span className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)] block">
              CHASSIS MOUNT ZONE
            </span>
            <span className="cae-status text-[var(--cae-text-secondary)]">
              {catalogItem?.mount_zone ?? 'OEM structural sub-assembly mount'}
            </span>
          </div>
        </div>

        {/* Operating Temperature Envelope */}
        <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="flex items-center gap-1 cae-status uppercase text-[var(--cae-text-muted)]">
              <Thermometer className="h-3 w-3 text-[var(--cae-accent-amber)]" />
              <span>OPERATING TEMP WINDOW</span>
            </span>
            <span
              className="cae-telemetry font-semibold"
              style={{
                color: tempOutOfRange ? 'var(--cae-accent-crimson)' : 'var(--cae-text-primary)',
              }}
            >
              {tempRange
                ? `${tempRange.min_c.toFixed(0)}°C .. +${tempRange.max_c.toFixed(0)}°C`
                : '-40°C .. +85°C'}
            </span>
          </div>

          <div className="h-1.5 w-full bg-[var(--cae-bg-elevated)] border border-[var(--cae-border-hairline)] overflow-hidden">
            <div
              className="h-full transition-[width] duration-150"
              style={{
                width: `${tempFillPct}%`,
                backgroundColor: tempOutOfRange
                  ? 'var(--cae-accent-crimson)'
                  : statusColor,
              }}
            />
          </div>

          <div className="flex items-center justify-between text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
            <span>MIN {tempRange?.min_c.toFixed(0) ?? -40}°C</span>
            <span>NOM {tempRange?.nominal_c.toFixed(0) ?? 35}°C</span>
            <span>LIVE {liveTempC.toFixed(1)}°C</span>
            <span>MAX +{tempRange?.max_c.toFixed(0) ?? 85}°C</span>
          </div>
        </div>
      </section>

      {/* Live Backend Telemetry Health & Load */}
      <section className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-surface)] p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-[var(--cae-border-hairline)] pb-1.5">
          <span className="flex items-center gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            <Cpu className="h-3.5 w-3.5 text-[var(--cae-accent-cyan)]" />
            <span>LIVE TELEMETRY HEALTH & LOAD</span>
          </span>
          <span className="cae-telemetry text-[10px] text-[var(--cae-accent-cyan)]">20 Hz BUS</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 cae-telemetry">
          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2">
            <div className="text-[9px] text-[var(--cae-text-muted)]">SoH</div>
            <div className="text-xs font-semibold mt-0.5" style={{ color: statusColor }}>
              {livePart ? `${livePart.health_pct.toFixed(1)}%` : '--'}
            </div>
          </div>
          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2">
            <div className="text-[9px] text-[var(--cae-text-muted)]">TEMP</div>
            <div className="text-xs font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {livePart ? `${livePart.temp_c.toFixed(1)}°C` : '--'}
            </div>
          </div>
          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2">
            <div className="text-[9px] text-[var(--cae-text-muted)]">LOAD</div>
            <div className="text-xs font-semibold text-[var(--cae-accent-amber)] mt-0.5">
              {livePart ? `${Math.round(livePart.stress_pct)}%` : '--'}
            </div>
          </div>
          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] p-2">
            <div className="text-[9px] text-[var(--cae-text-muted)]">EFF</div>
            <div className="text-xs font-semibold text-[var(--cae-accent-cyan)] mt-0.5">
              {livePart ? `${livePart.efficiency_pct.toFixed(1)}%` : '--'}
            </div>
          </div>
        </div>

        {metricEntries.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 cae-telemetry">
            {metricEntries.map(([key, val]) => (
              <div
                key={key}
                className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-elevated)] px-2 py-1.5 flex items-center justify-between gap-2 text-[10px]"
              >
                <span className="text-[9px] uppercase text-[var(--cae-text-secondary)] truncate">
                  {key.replaceAll('_', ' ')}
                </span>
                <span className="font-semibold text-[var(--cae-text-primary)] shrink-0">
                  {typeof val === 'number' ? val.toFixed(2) : String(val)}
                </span>
              </div>
            ))}
          </div>
        )}

        {livePart && livePart.dtc_codes.length > 0 ? (
          <div className="border border-[var(--cae-accent-crimson)] bg-[var(--cae-bg-chassis)] px-2.5 py-2 flex items-start gap-2 text-[10px] cae-telemetry text-[var(--cae-accent-crimson)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <div className="flex flex-col gap-0.5">
              {livePart.dtc_codes.map((code) => (
                <span key={code}>{code}</span>
              ))}
            </div>
          </div>
        ) : (
          <div className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] px-2.5 py-1.5 flex items-center gap-2 text-[10px] cae-status text-[var(--cae-accent-cyan)]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>ZERO ACTIVE PART FAULTS // BENCH NOMINAL</span>
          </div>
        )}
      </section>

      {/* Interactive Sub-Component Checklist */}
      <section className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-surface)] p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between border-b border-[var(--cae-border-hairline)] pb-1.5">
          <span className="flex items-center gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-text-secondary)]">
            <Layers className="h-3.5 w-3.5 text-[var(--cae-accent-cyan)]" />
            <span>SUB-COMPONENT CHECKLIST</span>
          </span>
          <span className="cae-telemetry text-[10px] text-[var(--cae-accent-cyan)]">
            {checkedCount}/{subComponents.length} VERIFIED
          </span>
        </div>

        <div className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)] flex items-center gap-1.5">
          <Eye className="h-3 w-3 text-[var(--cae-accent-cyan)] shrink-0" />
          <span>HOVER ANY SUB-COMPONENT TO ISOLATE & HIGHLIGHT IN 3D</span>
        </div>

        <div className="flex flex-col gap-1.5">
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
                className={`border p-2.5 transition-colors cursor-pointer ${
                  isHovered
                    ? 'border-[var(--cae-accent-cyan)] bg-[var(--cae-bg-elevated)]'
                    : 'border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] hover:border-[var(--cae-border-strong)]'
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    aria-label={`Mark ${sub.name} inspected`}
                    aria-pressed={isChecked}
                    onClick={() => handleToggleCheck(checkKey)}
                    className="mt-0.5 text-[var(--cae-accent-cyan)] hover:text-[var(--cae-text-primary)] shrink-0"
                  >
                    {isChecked ? (
                      <CheckSquare className="h-3.5 w-3.5" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-[var(--cae-text-muted)]" />
                    )}
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] cae-status font-semibold text-[var(--cae-text-primary)] leading-tight">
                        <span className="cae-telemetry text-[9px] text-[var(--cae-text-muted)] mr-1.5">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {sub.name}
                      </span>
                      {isHovered && (
                        <span className="text-[8px] cae-status uppercase px-1 py-0.5 border border-[var(--cae-accent-cyan)] text-[var(--cae-accent-cyan)] shrink-0">
                          3D HL
                        </span>
                      )}
                    </div>

                    <div className="text-[9px] cae-status text-[var(--cae-accent-amber)] mt-1">
                      {sub.material}
                    </div>
                    <div className="text-[10px] text-[var(--cae-text-secondary)] mt-1 leading-snug">
                      {sub.role}
                    </div>
                    <div className="text-[9px] cae-status text-[var(--cae-accent-cyan)] mt-1.5 pt-1 border-t border-[var(--cae-border-hairline)]">
                      CHECK :: {sub.inspection_check}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {meshAssemblies3D.length > 1 && (
          <div className="pt-2 border-t border-[var(--cae-border-hairline)] flex flex-col gap-1.5">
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
                    className={`border px-1.5 py-0.5 text-[9px] cae-status transition-colors ${
                      isHovered
                        ? 'border-[var(--cae-accent-cyan)] bg-[var(--cae-bg-elevated)] text-[var(--cae-accent-cyan)]'
                        : 'border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] text-[var(--cae-text-secondary)] hover:text-[var(--cae-text-primary)]'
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
        <section className="border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-surface)] p-3 flex items-start gap-2 text-[10px]">
          <Wrench className="h-3.5 w-3.5 text-[var(--cae-accent-amber)] shrink-0 mt-0.5" />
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
    </aside>
  )
}
