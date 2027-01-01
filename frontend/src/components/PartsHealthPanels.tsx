import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Filter,
  Focus,
  Layers,
  Maximize2,
  Search,
  Thermometer,
  Wrench,
} from 'lucide-react'
import {
  type DesignPartCatalogItem,
  type DesignPartId,
  type DesignPartTelemetry,
  isLegacyPartId,
  type PartId,
  type PartStatus,
  type SubsystemGroup,
} from '../types/telemetry'
import { CaeSectionHeader, CaeStatusBadge } from './CaeControls'
import { statusToCaeColor, statusToCaeTone } from './caeTokens'
import { ToggleHint } from './ToggleHint'

interface PartInspectCheck {
  check: string
  status: string
  measured: string
  limit: string
}

interface PartInspectResponse {
  part_id: DesignPartId
  name: string
  overall_result: string
  checks: PartInspectCheck[]
  recommended_action: string
}

const SUBSYSTEM_ORDER: readonly SubsystemGroup[] = [
  'Energy Storage',
  'Power Electronics',
  'Drivetrain & Thermal',
  'Chassis & Friction',
]

const STRESS_SEGMENTS = 12

function statusColor(status: PartStatus): string {
  return statusToCaeColor(status)
}

function buildExtendedPartInspect(part: DesignPartTelemetry): PartInspectResponse {
  const thermalStatus = part.temp_c >= 78 ? 'FAIL' : part.temp_c >= 60 ? 'WARN' : 'PASS'
  const healthStatus = part.health_pct < 75 ? 'FAIL' : part.health_pct < 90 ? 'WARN' : 'PASS'
  const stressStatus = part.stress_pct >= 80 ? 'FAIL' : part.stress_pct >= 60 ? 'WARN' : 'PASS'
  const overall =
    part.dtc_codes.length > 0 || thermalStatus === 'FAIL' || healthStatus === 'FAIL'
      ? 'FAIL'
      : thermalStatus === 'WARN' || healthStatus === 'WARN' || stressStatus === 'WARN'
        ? 'WARN'
        : 'PASS'
  return {
    part_id: part.part_id,
    name: part.name,
    overall_result: overall,
    checks: [
      {
        check: 'Sensor Thermal Operating Window',
        status: thermalStatus,
        measured: `${part.temp_c.toFixed(1)} °C`,
        limit: '< 78.0 °C',
      },
      {
        check: 'Component State-of-Health',
        status: healthStatus,
        measured: `${part.health_pct.toFixed(1)}%`,
        limit: '>= 90.0%',
      },
      {
        check: 'Mechanical / Electrical Load Stress',
        status: stressStatus,
        measured: `${Math.round(part.stress_pct)}%`,
        limit: '< 80%',
      },
    ],
    recommended_action:
      overall === 'PASS'
        ? `${part.name} 20 Hz sensor bus operating within nominal OEM limits.`
        : `Inspect ${part.name} coupling & reduce thermal or electrical load.`,
  }
}

export function PartsLeftTreePanel({
  parts,
  selectedPartId,
  hoveredPartId = null,
  explodedFactor,
  isolatedPartId,
  onSelectPart,
  onHoverPart,
  onToggleExplode,
  onToggleIsolate,
  onInspect3D,
}: {
  parts: readonly DesignPartTelemetry[]
  selectedPartId: DesignPartId
  hoveredPartId?: DesignPartId | null
  explodedFactor: number
  isolatedPartId: DesignPartId | null
  onSelectPart: (partId: DesignPartId) => void
  onHoverPart?: (partId: DesignPartId | null) => void
  onToggleExplode: () => void
  onToggleIsolate: () => void
  onInspect3D?: (partId: DesignPartId) => void
}) {
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [alertsOnly, setAlertsOnly] = useState<boolean>(false)
  const itemButtonRefs = useRef<Partial<Record<DesignPartId, HTMLButtonElement | null>>>({})
  const isExploded = explodedFactor >= 0.5
  const isIsolated = isolatedPartId !== null

  useEffect(() => {
    const el = itemButtonRefs.current[selectedPartId]
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [selectedPartId])

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return parts.filter((part) => {
      if (alertsOnly && part.status === 'NOMINAL' && part.dtc_codes.length === 0) {
        return false
      }
      if (q.length === 0) return true
      return (
        part.name.toLowerCase().includes(q) ||
        part.part_id.toLowerCase().includes(q) ||
        part.subsystem.toLowerCase().includes(q) ||
        part.active_spec.toLowerCase().includes(q)
      )
    })
  }, [parts, searchQuery, alertsOnly])

  const alertCount = parts.filter((p) => p.status !== 'NOMINAL' || p.dtc_codes.length > 0).length

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Layers}
          title="ASSEMBLY VIEW"
          right={
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-accent-primary)]">
              {parts.length} PARTS
            </span>
          }
        />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-active={isExploded ? 'true' : 'false'}
            data-tone="cyan"
            onClick={onToggleExplode}
            className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase tracking-wider cursor-pointer"
          >
            <Layers className="h-3 w-3 shrink-0" />
            <span>{isExploded ? 'COLLAPSE' : 'EXPLODE'}</span>
          </button>

          <button
            type="button"
            data-active={isIsolated ? 'true' : 'false'}
            data-tone="cyan"
            onClick={onToggleIsolate}
            className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase tracking-wider cursor-pointer"
          >
            <Focus className="h-3 w-3 shrink-0" />
            <span>{isIsolated ? 'SHOW ALL' : 'ISOLATE'}</span>
          </button>
        </div>

        {onInspect3D && (
          <button
            type="button"
            data-active="false"
            data-tone="cyan"
            onClick={() => onInspect3D(selectedPartId)}
            className="cae-detent w-full h-6 px-2 gap-1.5 text-[9.5px] cae-status uppercase tracking-wider text-[var(--cae-accent-primary)] cursor-pointer"
            title="Open selected part on standalone CAD macro inspection bench"
          >
            <Maximize2 className="h-3 w-3 shrink-0" />
            <span>INSPECT ALONE BENCH</span>
          </button>
        )}

        <ToggleHint
          active={isExploded}
          labelPrefix="Explode"
          hint="Separates 3D chassis and subsystems outward for internal inspection."
        />
        <ToggleHint
          active={isIsolated}
          labelPrefix="Isolate"
          hint="Hides surrounding hardware to spotlight only the selected component."
        />

        <div className="pt-2 border-t border-[var(--cae-border-subtle)] flex flex-col gap-1.5">
          <div className="relative flex items-center">
            <label htmlFor="parts-health-search" className="sr-only">
              Search 24 EV parts
            </label>
            <Search className="pointer-events-none absolute left-2 h-3 w-3 text-[var(--cae-text-muted)]" />
            <input
              id="parts-health-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter parts..."
              className="w-full h-6 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] pl-6 pr-2 text-[10px] cae-telemetry text-[var(--cae-text-primary)] placeholder:text-[var(--cae-text-muted)] focus:border-[var(--cae-accent-primary)] focus:outline-none"
            />
          </div>

          <button
            type="button"
            data-active={alertsOnly ? 'true' : 'false'}
            data-tone="amber"
            onClick={() => setAlertsOnly((prev) => !prev)}
            className="cae-detent w-full h-6 px-2 justify-between text-[9.5px] cae-status uppercase cursor-pointer"
          >
            <span className="flex items-center gap-1 min-w-0 truncate">
              <Filter className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">{alertsOnly ? 'ALERTS ONLY' : 'FILTER ALERTS'}</span>
            </span>
            <span className="cae-telemetry shrink-0">{alertCount}</span>
          </button>
        </div>
      </section>

      <section
        className="divide-y divide-[var(--cae-border-hairline)]"
        onMouseLeave={() => onHoverPart?.(null)}
      >
        <div className="px-3 py-1.5 bg-[var(--cae-bg-raised)] flex items-center justify-between gap-2 text-[8.5px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-secondary)]">
          <span className="truncate">COMPONENT</span>
          <span className="shrink-0">TEMP · SOH / STATUS</span>
        </div>

        {SUBSYSTEM_ORDER.map((group) => {
          const allGroupParts = parts.filter((p) => p.subsystem === group)
          const groupParts = filteredParts.filter((p) => p.subsystem === group)
          if (groupParts.length === 0) return null
          return (
            <div key={group} className="flex flex-col">
              <div className="bg-[var(--cae-bg-recessed)] border-b border-[var(--cae-border-subtle)] px-3 py-1 flex items-center justify-between text-[8.5px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-muted)]">
                <span className="truncate">{group}</span>
                <span className="cae-telemetry shrink-0">
                  {groupParts.length === allGroupParts.length
                    ? `${groupParts.length}`
                    : `${groupParts.length}/${allGroupParts.length}`}
                </span>
              </div>
              <div className="divide-y divide-[var(--cae-border-subtle)]">
                {groupParts.map((part) => {
                  const isSelected = part.part_id === selectedPartId
                  const isHovered = part.part_id === hoveredPartId
                  const dotColor = statusColor(part.status)
                  const tone = statusToCaeTone(part.status)
                  const partIsolated = isolatedPartId === part.part_id
                  const clampedHealth = Math.min(Math.max(part.health_pct, 0), 100)
                  return (
                    <div
                      key={part.part_id}
                      onMouseEnter={() => onHoverPart?.(part.part_id)}
                      onMouseLeave={() => onHoverPart?.(null)}
                      className={`group flex items-stretch border-l-2 transition-colors ${
                        isSelected
                          ? 'bg-[var(--cae-bg-raised)] border-l-[var(--cae-accent-primary)]'
                          : isHovered
                            ? 'bg-[var(--cae-bg-hover)] border-l-[var(--cae-border-active)]'
                            : 'bg-[var(--cae-bg-panel)] hover:bg-[var(--cae-bg-hover)] border-l-transparent'
                      }`}
                    >
                      <button
                        ref={(el) => {
                          itemButtonRefs.current[part.part_id] = el
                        }}
                        type="button"
                        onClick={() => onSelectPart(part.part_id)}
                        className="flex-1 min-w-0 px-2.5 py-1.5 flex flex-col gap-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="h-1.5 w-1.5 rounded-[1px] shrink-0"
                              style={{ backgroundColor: dotColor }}
                            />
                            <span className="text-[10.5px] cae-status text-[var(--cae-text-primary)] truncate">
                              {part.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 cae-telemetry text-[9.5px]">
                            {partIsolated && (
                              <Focus className="h-2.5 w-2.5 text-[var(--cae-accent-primary)]" />
                            )}
                            <span className="text-[var(--cae-text-secondary)]">
                              {part.temp_c.toFixed(0)}°C
                            </span>
                            <CaeStatusBadge
                              label={`${clampedHealth.toFixed(0)}%`}
                              tone={tone}
                            />
                          </div>
                        </div>
                        <div className="h-[2px] w-full rounded-[1px] bg-[var(--cae-bg-recessed)] overflow-hidden">
                          <div
                            className="h-full transition-[width] duration-150"
                            style={{ width: `${clampedHealth}%`, backgroundColor: dotColor }}
                          />
                        </div>
                      </button>

                      {onInspect3D && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPart(part.part_id)
                            onInspect3D(part.part_id)
                          }}
                          title={`Inspect ${part.name} on standalone 3D bench`}
                          aria-label={`Inspect ${part.name} in 3D bench`}
                          className={`shrink-0 w-6 border-l border-[var(--cae-border-subtle)] flex items-center justify-center text-[var(--cae-text-muted)] hover:text-[var(--cae-accent-primary)] hover:bg-[var(--cae-bg-recessed)] transition-colors cursor-pointer ${
                            isSelected ? 'opacity-100' : 'opacity-40 group-hover:opacity-100'
                          }`}
                        >
                          <Maximize2 className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
        {filteredParts.length === 0 && (
          <div className="p-3 text-center text-[10px] cae-status text-[var(--cae-text-muted)]">
            NO COMPONENTS MATCH FILTER
          </div>
        )}
      </section>
    </div>
  )
}

function PartTempSparkline({
  values,
  strokeColor,
}: {
  values: readonly number[]
  strokeColor: string
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const drawSparkline = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width <= 0 || height <= 0) return

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
    }

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = '#0c0e11'
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = '#20252d'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, height / 2)
    ctx.lineTo(width, height / 2)
    ctx.stroke()

    if (values.length < 2) {
      ctx.restore()
      return
    }

    let minV = values[0]
    let maxV = values[0]
    for (const v of values) {
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }
    const span = Math.max(maxV - minV, 3.0)
    const pad = 4
    const stepX = width / Math.max(values.length - 1, 1)

    ctx.beginPath()
    for (let i = 0; i < values.length; i++) {
      const x = i * stepX
      const y = height - pad - ((values[i] - minV) / span) * (height - pad * 2)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = strokeColor
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.restore()
  }, [values, strokeColor])

  useEffect(() => {
    drawSparkline()
  }, [drawSparkline])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => {
      drawSparkline()
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawSparkline])

  return (
    <canvas
      ref={canvasRef}
      className="h-10 w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] block"
    />
  )
}

export function PartsRightInspectorPanel({
  part,
  catalog,
  tempHistory,
  apiBase,
  sessionId,
  onRepairPart,
  onInspect3D,
}: {
  part: DesignPartTelemetry | undefined
  catalog: readonly DesignPartCatalogItem[]
  tempHistory: readonly number[]
  apiBase: string
  sessionId: string | null
  onRepairPart: (partId: PartId) => void
  onInspect3D?: (partId: DesignPartId) => void
}) {
  const [inspectLoadingPartId, setInspectLoadingPartId] = useState<DesignPartId | null>(null)
  const [inspectErrorByPart, setInspectErrorByPart] = useState<
    Partial<Record<DesignPartId, string | null>>
  >({})
  const [inspectResultByPart, setInspectResultByPart] = useState<
    Partial<Record<DesignPartId, PartInspectResponse>>
  >({})
  const [repairedPartId, setRepairedPartId] = useState<DesignPartId | null>(null)
  const inspectAbortRef = useRef<AbortController | null>(null)
  const activePartId = part?.part_id ?? null

  useEffect(() => {
    return () => {
      inspectAbortRef.current?.abort()
      inspectAbortRef.current = null
      setInspectLoadingPartId(null)
    }
  }, [activePartId])

  if (part === undefined) {
    return (
      <div className="p-3">
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-3 text-[10px] cae-status text-[var(--cae-text-secondary)]">
          SELECT ANY 3D COMPONENT TO INSPECT TELEMETRY &amp; RUN DIAGNOSTICS.
        </div>
      </div>
    )
  }

  const catalogItem = catalog.find((c) => c.part_id === part.part_id)
  const specLabel =
    catalogItem?.specs.find((s) => s.spec_id === part.active_spec)?.label ?? part.active_spec

  const sohRadius = 31
  const sohCirc = 2 * Math.PI * sohRadius
  const clampedHealth = Math.min(Math.max(part.health_pct, 0), 100)
  const sohDash = sohCirc * (clampedHealth / 100)
  const stressPct = Math.round(Math.min(Math.max(part.stress_pct, 0), 100))
  const badgeColor = statusColor(part.status)
  const metricEntries = Object.entries(part.metrics)
  const inspectLoading = inspectLoadingPartId === part.part_id
  const inspectError = inspectErrorByPart[part.part_id] ?? null
  const scopedResult = inspectResultByPart[part.part_id] ?? null

  const runSelfTest = async () => {
    const targetPartId = part.part_id
    if (!isLegacyPartId(targetPartId)) {
      const localResult = buildExtendedPartInspect(part)
      setInspectErrorByPart((prev) => ({ ...prev, [targetPartId]: null }))
      setInspectResultByPart((prev) => ({ ...prev, [targetPartId]: localResult }))
      return
    }
    inspectAbortRef.current?.abort()
    const controller = new AbortController()
    inspectAbortRef.current = controller

    setInspectLoadingPartId(targetPartId)
    setInspectErrorByPart((prev) => ({ ...prev, [targetPartId]: null }))
    try {
      const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
      const headers: Record<string, string> = sessionId ? { 'X-Session-Id': sessionId } : {}
      const res = await fetch(`${apiBase}/api/health/parts/${targetPartId}/inspect${qs}`, {
        method: 'POST',
        headers,
        signal: controller.signal,
      })
      if (!res.ok) {
        setInspectErrorByPart((prev) => ({
          ...prev,
          [targetPartId]: `Diagnostics endpoint returned HTTP ${res.status}`,
        }))
      } else {
        const data = (await res.json()) as PartInspectResponse
        setInspectResultByPart((prev) => ({ ...prev, [targetPartId]: data }))
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setInspectErrorByPart((prev) => ({
        ...prev,
        [targetPartId]: 'Unable to reach backend diagnostics service',
      }))
    } finally {
      setInspectLoadingPartId((prev) => (prev === targetPartId ? null : prev))
    }
  }

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          title="PART HEALTH INSPECTOR"
          right={<CaeStatusBadge label={part.status} tone={statusToCaeTone(part.status)} />}
        />

        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-[8.5px] cae-status uppercase tracking-[0.08em] text-[var(--cae-text-muted)] truncate">
            {part.subsystem}
          </span>
          <span className="text-xs cae-status font-semibold text-[var(--cae-text-primary)] leading-tight">
            {part.name}
          </span>
          <div className="mt-0.5 flex items-center justify-between gap-1.5 flex-wrap min-w-0">
            <span className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-1.5 py-0.5 text-[9.5px] cae-telemetry text-[var(--cae-accent-primary)] truncate max-w-full">
              {specLabel}
            </span>
            {onInspect3D && (
              <button
                type="button"
                data-active="false"
                data-tone="cyan"
                onClick={() => onInspect3D(part.part_id)}
                className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase text-[var(--cae-accent-primary)] shrink-0 cursor-pointer"
                title="Open component on standalone CAD macro bench"
              >
                <Maximize2 className="h-2.5 w-2.5 shrink-0" />
                <span>BENCH</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 py-2 border-y border-[var(--cae-border-subtle)]">
          <div className="relative h-16 w-16 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 76 76" className="h-16 w-16">
              <circle
                cx="38"
                cy="38"
                r={sohRadius}
                fill="none"
                stroke="#20252d"
                strokeWidth="5.5"
              />
              <circle
                cx="38"
                cy="38"
                r={sohRadius}
                fill="none"
                stroke={badgeColor}
                strokeWidth="5.5"
                strokeDasharray={`${sohDash} ${sohCirc}`}
                transform="rotate(-90 38 38)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xs cae-telemetry font-semibold text-[var(--cae-text-primary)]">
                {clampedHealth.toFixed(1)}%
              </span>
              <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)]">
                SOH
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 divide-y divide-[var(--cae-border-subtle)] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] text-[10px] cae-telemetry">
            <div className="px-2 py-1 flex items-center justify-between">
              <span className="text-[var(--cae-text-secondary)]">STRESS</span>
              <span className="text-[var(--cae-text-primary)] font-semibold">{stressPct}%</span>
            </div>
            <div className="px-2 py-1 flex items-center justify-between">
              <span className="text-[var(--cae-text-secondary)]">EFF</span>
              <span className="text-[var(--cae-accent-primary)] font-semibold">
                {part.efficiency_pct.toFixed(1)}%
              </span>
            </div>
            <div className="px-2 py-1 flex items-center justify-between">
              <span className="text-[var(--cae-text-secondary)]">WEAR</span>
              <span className="text-[var(--cae-text-primary)]">
                {part.wear_rate.toFixed(4)}/s
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-secondary)]">
            <span className="flex items-center gap-1">
              <Thermometer className="h-3 w-3 text-[var(--cae-accent-primary)]" />
              <span>THERMAL TRACE</span>
            </span>
            <span className="text-xs font-semibold cae-telemetry text-[var(--cae-text-primary)]">
              {part.temp_c.toFixed(1)} °C
            </span>
          </div>
          <PartTempSparkline values={tempHistory} strokeColor={badgeColor} />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-secondary)]">
            <span>LOAD STRESS INDEX</span>
            <span className="cae-telemetry text-[var(--cae-text-primary)]">{stressPct}%</span>
          </div>
          <div className="grid grid-cols-12 gap-0.5 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-0.5">
            {Array.from({ length: STRESS_SEGMENTS }, (_, idx) => {
              const threshold = ((idx + 1) / STRESS_SEGMENTS) * 100
              const filled = stressPct >= threshold - 4
              const segColor =
                idx >= 9
                  ? 'var(--cae-status-fault)'
                  : idx >= 5
                    ? 'var(--cae-status-caution)'
                    : 'var(--cae-accent-primary)'
              return (
                <div
                  key={idx}
                  className="h-1.5 rounded-[1px]"
                  style={{
                    backgroundColor: filled ? segColor : 'var(--cae-bg-raised)',
                  }}
                />
              )
            })}
          </div>
        </div>
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={AlertTriangle}
          title="ACTIVE PART DTCS"
          tone="amber"
          right={
            <CaeStatusBadge
              label={`${part.dtc_codes.length}`}
              tone={part.dtc_codes.length > 0 ? 'crimson' : 'cyan'}
            />
          }
        />

        {part.dtc_codes.length === 0 ? (
          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2.5 py-1.5 text-[10px] cae-status text-[var(--cae-status-nominal)]">
            ZERO ACTIVE DIAGNOSTIC TROUBLE CODES
          </div>
        ) : (
          <div className="divide-y divide-[var(--cae-border-subtle)] border border-[var(--cae-status-fault-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)]">
            {part.dtc_codes.map((code) => (
              <div
                key={code}
                className="px-2.5 py-1.5 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
              >
                {code}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader icon={Cpu} title="SENSOR BUS TELEMETRY" />

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)] text-[10px] cae-telemetry">
          {metricEntries.map(([key, val]) => (
            <div key={key} className="px-2.5 py-1 flex items-center justify-between gap-2 min-w-0">
              <span className="text-[9px] cae-status uppercase text-[var(--cae-text-secondary)] truncate">
                {key.replaceAll('_', ' ')}
              </span>
              <span className="font-semibold text-[var(--cae-text-primary)] shrink-0">
                {typeof val === 'number' ? val.toFixed(2) : String(val)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-active="false"
            data-tone="cyan"
            disabled={inspectLoading}
            onClick={() => void runSelfTest()}
            className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase text-[var(--cae-accent-primary)] cursor-pointer"
          >
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>{inspectLoading ? 'TESTING...' : 'SELF-TEST'}</span>
          </button>

          <button
            type="button"
            data-active="false"
            data-tone="cyan"
            disabled={!isLegacyPartId(part.part_id)}
            onClick={() => {
              if (isLegacyPartId(part.part_id)) {
                setRepairedPartId(part.part_id)
                onRepairPart(part.part_id)
              }
            }}
            className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase text-[var(--cae-text-primary)] cursor-pointer"
          >
            <Wrench className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
            <span className="truncate">
              {isLegacyPartId(part.part_id) ? 'REPAIR' : 'COUPLED'}
            </span>
          </button>
        </div>

        <ToggleHint
          active={scopedResult !== null}
          labelPrefix="Self-Test"
          hint="Checks live temperature, health, and fault flags against safe limits."
        />
        <ToggleHint
          active={repairedPartId === part.part_id}
          labelPrefix="Repair Part"
          hint="Clears active fault and restores component health to baseline."
        />

        {inspectError !== null && (
          <div className="border border-[var(--cae-status-fault-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-status-fault-bg)] p-2 text-[10px] cae-telemetry text-[var(--cae-status-fault)]">
            {inspectError}
          </div>
        )}

        {scopedResult !== null && (
          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-2 flex flex-col gap-1.5 cae-telemetry">
            <div className="flex items-center justify-between text-[9px] border-b border-[var(--cae-border-hairline)] pb-1">
              <span className="cae-status text-[var(--cae-text-secondary)]">BENCH SELF-TEST</span>
              <CaeStatusBadge
                label={scopedResult.overall_result}
                tone={
                  scopedResult.overall_result === 'PASS'
                    ? 'emerald'
                    : scopedResult.overall_result === 'FAIL'
                      ? 'crimson'
                      : 'amber'
                }
              />
            </div>

            <div className="divide-y divide-[var(--cae-border-subtle)] text-[9.5px]">
              {scopedResult.checks.map((chk) => (
                <div key={chk.check} className="py-1 flex items-center justify-between gap-2">
                  <span className="text-[var(--cae-text-primary)] truncate">{chk.check}</span>
                  <span className="text-[var(--cae-text-secondary)] shrink-0">
                    {chk.measured} ({chk.status})
                  </span>
                </div>
              ))}
            </div>

            <div className="text-[9.5px] text-[var(--cae-text-secondary)] pt-1 border-t border-[var(--cae-border-hairline)]">
              {scopedResult.recommended_action}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
