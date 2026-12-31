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

function statusHexColor(status: PartStatus): string {
  if (status === 'CRITICAL') return '#EF4444'
  if (status === 'DEGRADED' || status === 'ELEVATED') return '#F59E0B'
  return '#38BDF8'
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
  explodedFactor,
  isolatedPartId,
  onSelectPart,
  onToggleExplode,
  onToggleIsolate,
  onInspect3D,
}: {
  parts: readonly DesignPartTelemetry[]
  selectedPartId: DesignPartId
  explodedFactor: number
  isolatedPartId: DesignPartId | null
  onSelectPart: (partId: DesignPartId) => void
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
    <aside className="w-[280px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
            3D ASSEMBLY CONTROLS
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
            {parts.length} PARTS
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleExplode}
            className={`flex items-center justify-center gap-1.5 border px-2 py-2 text-[10px] font-mono uppercase transition-colors ${
              isExploded
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>{isExploded ? 'COLLAPSE' : 'EXPLODE'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleIsolate}
            className={`flex items-center justify-center gap-1.5 border px-2 py-2 text-[10px] font-mono uppercase transition-colors ${
              isIsolated
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            <Focus className="h-3.5 w-3.5 shrink-0" />
            <span>{isIsolated ? 'SHOW ALL' : 'ISOLATE'}</span>
          </button>
        </div>

        {onInspect3D && (
          <button
            type="button"
            onClick={() => onInspect3D(selectedPartId)}
            className="w-full flex items-center justify-center gap-1.5 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] px-2.5 py-2 text-[10px] font-mono uppercase text-[#38BDF8] transition-colors"
            title="Open selected part on standalone CAD macro inspection bench"
          >
            <Maximize2 className="h-3.5 w-3.5 shrink-0" />
            <span>INSPECT 3D</span>
          </button>
        )}

        <ToggleHint
          active={isExploded}
          labelPrefix="Explode"
          hint="Separates 3D chassis and subsystems outward for unobstructed internal inspection."
        />
        <ToggleHint
          active={isIsolated}
          labelPrefix="Isolate"
          hint="Hides surrounding hardware to examine only the currently selected component."
        />

        <div className="pt-2 border-t border-[#222933] flex flex-col gap-2">
          <div className="relative flex items-center">
            <label htmlFor="parts-health-search" className="sr-only">
              Search 24 EV parts
            </label>
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8B949E]" />
            <input
              id="parts-health-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 24 parts (e.g. ccs2, 12v, gearbox)..."
              className="w-full border border-[#222933] bg-[#0B0E11] pl-8 pr-2.5 py-1.5 text-[11px] font-mono text-[#E6EDF3] placeholder:text-[#8B949E]/70 focus:border-[#38BDF8] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setAlertsOnly((prev) => !prev)}
            className={`flex items-center justify-between border px-2.5 py-1.5 text-[10px] font-mono uppercase transition-colors ${
              alertsOnly
                ? 'border-[#F59E0B] bg-[#171C24] text-[#F59E0B]'
                : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Filter className="h-3 w-3 shrink-0" />
              <span>{alertsOnly ? 'SHOWING ALERTS ONLY' : 'FILTER NON-NOMINAL PARTS'}</span>
            </span>
            <span className="tabular-nums">{alertCount}</span>
          </button>

          <ToggleHint
            active={alertsOnly}
            labelPrefix="Alerts Filter"
            hint="Hides healthy components to spotlight elevated, degraded, or faulted hardware."
          />
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] divide-y divide-[#222933]">
        {SUBSYSTEM_ORDER.map((group) => {
          const allGroupParts = parts.filter((p) => p.subsystem === group)
          const groupParts = filteredParts.filter((p) => p.subsystem === group)
          if (groupParts.length === 0) return null
          return (
            <div key={group} className="flex flex-col">
              <div className="bg-[#171C24] px-3 py-1.5 flex items-center justify-between text-[9px] font-mono uppercase tracking-widest text-[#8B949E]">
                <span>{group}</span>
                <span className="tabular-nums text-[#8B949E]">
                  {groupParts.length === allGroupParts.length
                    ? `${groupParts.length}`
                    : `${groupParts.length}/${allGroupParts.length}`}
                </span>
              </div>
              <div className="divide-y divide-[#171C24]">
                {groupParts.map((part) => {
                  const isSelected = part.part_id === selectedPartId
                  const dotColor = statusHexColor(part.status)
                  const partIsolated = isolatedPartId === part.part_id
                  return (
                    <button
                      key={part.part_id}
                      ref={(el) => {
                        itemButtonRefs.current[part.part_id] = el
                      }}
                      type="button"
                      onClick={() => onSelectPart(part.part_id)}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                        isSelected
                          ? 'bg-[#171C24] border-l-2 border-[#38BDF8]'
                          : 'hover:bg-[#171C24] border-l-2 border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span className="text-[11px] font-mono text-[#E6EDF3] truncate">
                          {part.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {partIsolated && <Focus className="h-3 w-3 text-[#38BDF8]" />}
                        <span className="text-[10px] font-mono tabular-nums text-[#8B949E]">
                          {part.temp_c.toFixed(0)}°
                        </span>
                        <span
                          className="text-[11px] font-mono tabular-nums font-semibold"
                          style={{ color: dotColor }}
                        >
                          {part.health_pct.toFixed(1)}%
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
        {filteredParts.length === 0 && (
          <div className="p-4 text-center text-[11px] font-mono text-[#8B949E]">
            NO COMPONENTS MATCH CURRENT FILTER
          </div>
        )}
      </section>
    </aside>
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
    ctx.fillStyle = '#0B0E11'
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = '#171C24'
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
    ctx.lineWidth = 1.6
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

  return <canvas ref={canvasRef} className="h-10 w-full border border-[#222933] block" />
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
      <aside className="w-[340px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
        <section className="border border-[#222933] bg-[#12161C] p-4 text-xs font-mono text-[#8B949E]">
          SELECT ANY 3D COMPONENT TO INSPECT TELEMETRY & RUN DIAGNOSTICS...
        </section>
      </aside>
    )
  }

  const catalogItem = catalog.find((c) => c.part_id === part.part_id)
  const specLabel =
    catalogItem?.specs.find((s) => s.spec_id === part.active_spec)?.label ?? part.active_spec

  const sohRadius = 40
  const sohCirc = 2 * Math.PI * sohRadius
  const clampedHealth = Math.min(Math.max(part.health_pct, 0), 100)
  const sohDash = sohCirc * (clampedHealth / 100)
  const stressPct = Math.round(Math.min(Math.max(part.stress_pct, 0), 100))
  const badgeColor = statusHexColor(part.status)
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
    <aside className="w-[340px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 border-b border-[#222933] pb-2.5">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
            PART HEALTH INSPECTOR
          </span>
          <span
            className="border px-2 py-0.5 text-[10px] font-mono font-semibold uppercase"
            style={{ borderColor: badgeColor, color: badgeColor, backgroundColor: '#0B0E11' }}
          >
            {part.status}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-mono uppercase text-[#8B949E]">{part.subsystem}</span>
          <span className="text-sm font-mono font-semibold text-[#E6EDF3]">{part.name}</span>
          <div className="mt-1 flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-block border border-[#222933] bg-[#171C24] px-2 py-0.5 text-[10px] font-mono text-[#38BDF8]">
              SPEC :: {specLabel}
            </span>
            {onInspect3D && (
              <button
                type="button"
                onClick={() => onInspect3D(part.part_id)}
                className="flex items-center gap-1 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] px-2 py-0.5 text-[10px] font-mono uppercase text-[#38BDF8] transition-colors"
                title="Open component on standalone CAD macro bench"
              >
                <Maximize2 className="h-3 w-3 shrink-0" />
                <span>Inspect 3D</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-4 py-2 border-t border-b border-[#222933]">
          <div className="relative h-24 w-24 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 96 96" className="h-24 w-24">
              <circle
                cx="48"
                cy="48"
                r={sohRadius}
                fill="none"
                stroke="#171C24"
                strokeWidth="7"
              />
              <circle
                cx="48"
                cy="48"
                r={sohRadius}
                fill="none"
                stroke={badgeColor}
                strokeWidth="7"
                strokeDasharray={`${sohDash} ${sohCirc}`}
                transform="rotate(-90 48 48)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-base font-mono font-semibold tabular-nums text-[#E6EDF3]">
                {clampedHealth.toFixed(1)}%
              </span>
              <span className="text-[8px] font-mono uppercase text-[#8B949E]">SoH</span>
            </div>
          </div>

          <div className="flex-1 min-w-0 grid grid-cols-1 gap-1.5 font-mono tabular-nums text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[#8B949E]">STRESS</span>
              <span className="text-[#E6EDF3] font-semibold">{stressPct}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8B949E]">EFFICIENCY</span>
              <span className="text-[#38BDF8] font-semibold">
                {part.efficiency_pct.toFixed(1)}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8B949E]">WEAR RATE</span>
              <span className="text-[#E6EDF3]">{part.wear_rate.toFixed(4)}/s</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <span className="flex items-center gap-1">
              <Thermometer className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>TEMPERATURE</span>
            </span>
            <span className="text-sm font-semibold tabular-nums text-[#E6EDF3]">
              {part.temp_c.toFixed(1)} °C
            </span>
          </div>
          <PartTempSparkline values={tempHistory} strokeColor={badgeColor} />
        </div>

        <div className="flex flex-col gap-1.5 pt-1">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <span>THERMAL & MECHANICAL STRESS</span>
            <span className="tabular-nums text-[#E6EDF3]">{stressPct}%</span>
          </div>
          <div className="grid grid-cols-12 gap-0.5 border border-[#222933] bg-[#0B0E11] p-0.5">
            {Array.from({ length: STRESS_SEGMENTS }, (_, idx) => {
              const threshold = ((idx + 1) / STRESS_SEGMENTS) * 100
              const filled = stressPct >= threshold - 4
              const segColor = idx >= 9 ? '#EF4444' : idx >= 5 ? '#F59E0B' : '#38BDF8'
              return (
                <div
                  key={idx}
                  className="h-2"
                  style={{ backgroundColor: filled ? segColor : '#171C24' }}
                />
              )
            })}
          </div>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>ACTIVE PART DTCS</span>
          </span>
          <span className="tabular-nums text-[#E6EDF3]">{part.dtc_codes.length}</span>
        </div>

        {part.dtc_codes.length === 0 ? (
          <div className="border border-[#222933] bg-[#0B0E11] px-3 py-2 text-[11px] font-mono text-[#38BDF8]">
            ZERO ACTIVE DIAGNOSTIC TROUBLE CODES
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {part.dtc_codes.map((code) => (
              <div
                key={code}
                className="border border-[#EF4444] bg-[#171C24] px-2.5 py-2 text-[11px] font-mono text-[#E6EDF3]"
              >
                {code}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <Cpu className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span>SUBSYSTEM SENSOR READOUTS</span>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
          {metricEntries.map(([key, val]) => (
            <div key={key} className="bg-[#171C24] border border-[#222933] p-2.5">
              <div className="text-[9px] uppercase text-[#8B949E] truncate">
                {key.replaceAll('_', ' ')}
              </div>
              <div className="text-xs font-semibold text-[#E6EDF3] mt-0.5">
                {typeof val === 'number' ? val.toFixed(2) : String(val)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={inspectLoading}
            onClick={() => void runSelfTest()}
            className="flex items-center justify-center gap-1.5 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] px-2.5 py-2 text-[10px] font-mono uppercase text-[#38BDF8] disabled:opacity-60 transition-colors"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{inspectLoading ? 'TESTING...' : 'SELF-TEST'}</span>
          </button>

          <button
            type="button"
            disabled={!isLegacyPartId(part.part_id)}
            onClick={() => {
              if (isLegacyPartId(part.part_id)) {
                setRepairedPartId(part.part_id)
                onRepairPart(part.part_id)
              }
            }}
            className="flex items-center justify-center gap-1.5 border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] px-2.5 py-2 text-[10px] font-mono uppercase text-[#E6EDF3] disabled:opacity-45 disabled:hover:border-[#222933] transition-colors"
          >
            <Wrench className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
            <span>{isLegacyPartId(part.part_id) ? 'REPAIR PART' : 'COUPLED SENSOR'}</span>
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
          hint="Clears active fault and restores component health to factory baseline."
        />

        {inspectError !== null && (
          <div className="border border-[#EF4444] bg-[#0B0E11] p-2.5 text-[10px] font-mono text-[#EF4444]">
            {inspectError}
          </div>
        )}

        {scopedResult !== null && (
          <div className="border border-[#222933] bg-[#0B0E11] p-3 flex flex-col gap-2 font-mono">
            <div className="flex items-center justify-between text-[10px] border-b border-[#222933] pb-1.5">
              <span className="text-[#8B949E]">BENCH SELF-TEST</span>
              <span
                className="font-semibold"
                style={{
                  color:
                    scopedResult.overall_result === 'PASS'
                      ? '#38BDF8'
                      : scopedResult.overall_result === 'FAIL'
                        ? '#EF4444'
                        : '#F59E0B',
                }}
              >
                {scopedResult.overall_result}
              </span>
            </div>

            <div className="flex flex-col gap-1.5 text-[10px]">
              {scopedResult.checks.map((chk) => (
                <div key={chk.check} className="flex items-center justify-between gap-2">
                  <span className="text-[#E6EDF3] truncate">{chk.check}</span>
                  <span className="tabular-nums text-[#8B949E] shrink-0">
                    {chk.measured} ({chk.status})
                  </span>
                </div>
              ))}
            </div>

            <div className="text-[10px] text-[#8B949E] pt-1 border-t border-[#171C24]">
              {scopedResult.recommended_action}
            </div>
          </div>
        )}
      </section>
    </aside>
  )
}
