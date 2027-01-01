import { useCallback, useEffect, useRef } from 'react'
import { Activity, BatteryCharging, Gauge, MapPin, ShieldCheck, Zap } from 'lucide-react'
import type {
  PartStatus,
  RegenLevel,
  RouteId,
  RouteSpec,
  SubsystemGroup,
  TelemetryFrame,
  TelemetryHistoryPoint,
  WorkbenchTab,
} from '../types/telemetry'
import { CaeSectionHeader, CaeStatusBadge } from './CaeControls'
import { CAE_STATUS_COLORS, statusToCaeColor, statusToCaeTone } from './caeTokens'
import { SegmentedHintStrip, type SegmentedHintOption, ToggleHint } from './ToggleHint'

const REGEN_LEVELS: readonly RegenLevel[] = [0, 1, 2, 3]
const BASELINE_WH_PER_KM = 140.0

const REGEN_HINT_OPTIONS: readonly SegmentedHintOption[] = [
  { id: 0, label: 'L0', hint: 'Coasting freewheels freely; braking relies on hydraulic friction pads.' },
  { id: 1, label: 'L1', hint: 'Gentle motor drag recovers light braking energy on flat city roads.' },
  { id: 2, label: 'L2', hint: 'Balanced motor braking recovers energy while keeping deceleration smooth.' },
  { id: 3, label: 'L3', hint: 'Strong one-pedal motor braking maximizes recovery on steep descents.' },
]

const ROUTE_HINT_OPTIONS: readonly SegmentedHintOption[] = [
  { id: 'urban_stop_go', label: 'Urban', hint: 'Frequent 0-55 km/h stops test regen recovery and city efficiency.' },
  { id: 'expressway_cruise', label: 'Expressway', hint: 'Sustained 95-115 km/h speeds test high aero drag and inverter heat.' },
  { id: 'ghat_climb', label: 'Ghat Climb', hint: 'Steep +11% uphill pulls stress pack; long descent tests regen.' },
  { id: 'mumbai_pune_corridor', label: 'Mum-Pune', hint: 'Combines 100 km/h expressway heat with +10% Lonavala climb and regen.' },
  { id: 'bengaluru_orr_traffic', label: 'BLR ORR', hint: 'Gridlock crawls stress idle HVAC drain, torque bursts, and light regen.' },
  { id: 'delhi_jaipur_nh48', label: 'NH48', hint: 'High 115 km/h NH48 cruise maximizes wind drag and continuous motor heat.' },
  { id: 'manali_rohtang_climb', label: 'Rohtang', hint: 'Long +11% hairpin ascent challenges thermal cooling and steep regen control.' },
]

const STANDARD_ROUTE_BUTTONS: ReadonlyArray<{ id: RouteId; label: string }> = [
  { id: 'urban_stop_go', label: 'Urban' },
  { id: 'expressway_cruise', label: 'Expressway' },
  { id: 'ghat_climb', label: 'Ghat' },
]

const INDIAN_CORRIDOR_BUTTONS: ReadonlyArray<{ id: RouteId; label: string; badge: string }> = [
  { id: 'mumbai_pune_corridor', label: 'Mum-Pune', badge: '12 km' },
  { id: 'bengaluru_orr_traffic', label: 'BLR ORR', badge: '6 km' },
  { id: 'delhi_jaipur_nh48', label: 'NH48', badge: '10 km' },
  { id: 'manali_rohtang_climb', label: 'Rohtang', badge: '14 km' },
]

const SUBSYSTEM_GROUPS: readonly SubsystemGroup[] = [
  'Energy Storage',
  'Power Electronics',
  'Drivetrain & Thermal',
  'Chassis & Friction',
]

function BusVoltageSparkline({
  history,
  nominalVoltageV,
  currentVoltageV,
  currentAmps,
}: {
  history: readonly TelemetryHistoryPoint[]
  nominalVoltageV: number
  currentVoltageV: number
  currentAmps: number
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const drawChart = useCallback(() => {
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
    for (let i = 1; i <= 3; i++) {
      const y = (height * i) / 4
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }

    if (history.length < 2) {
      ctx.restore()
      return
    }

    let minV = nominalVoltageV - 24
    let maxV = nominalVoltageV + 14
    for (const pt of history) {
      if (pt.pack_voltage_v < minV) minV = pt.pack_voltage_v - 4
      if (pt.pack_voltage_v > maxV) maxV = pt.pack_voltage_v + 4
    }
    const spanV = Math.max(maxV - minV, 12)
    const toY = (v: number) => height - 6 - ((v - minV) / spanV) * (height - 12)
    const nomY = toY(nominalVoltageV)

    ctx.strokeStyle = '#282e38'
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(0, nomY)
    ctx.lineTo(width, nomY)
    ctx.stroke()
    ctx.setLineDash([])

    const n = history.length
    const stepX = width / Math.max(149, n - 1)
    const startX = width - (n - 1) * stepX

    ctx.beginPath()
    for (let i = 0; i < n; i++) {
      const x = startX + i * stepX
      const y = toY(history[i].pack_voltage_v)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = CAE_STATUS_COLORS.primary.hex
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.lineTo(startX + (n - 1) * stepX, height)
    ctx.lineTo(startX, height)
    ctx.closePath()
    ctx.fillStyle = 'rgba(77, 140, 196, 0.12)'
    ctx.fill()

    ctx.fillStyle = '#98a2b3'
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${maxV.toFixed(0)}V`, width - 4, 10)
    ctx.fillText(`${minV.toFixed(0)}V`, width - 4, height - 4)
    ctx.restore()
  }, [history, nominalVoltageV])

  useEffect(() => {
    drawChart()
  }, [drawChart])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => {
      drawChart()
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawChart])

  const isRegen = currentAmps < -0.5

  return (
    <section className="px-3 py-2.5 flex flex-col gap-2">
      <CaeSectionHeader
        icon={Activity}
        title="PACK BUS VOLTAGE"
        right={
          <span className="text-[9.5px] cae-telemetry text-[var(--cae-text-muted)]">
            NOM {nominalVoltageV.toFixed(0)} V
          </span>
        }
      />

      <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-hairline)] cae-telemetry">
        <div className="px-2 py-1 flex items-baseline justify-between gap-1">
          <span className="text-[8.5px] cae-status uppercase text-[var(--cae-text-muted)]">BUS</span>
          <span className="text-sm font-semibold text-[var(--cae-text-primary)]">
            {currentVoltageV.toFixed(1)}
            <span className="ml-0.5 text-[9px] font-normal text-[var(--cae-text-secondary)]">V</span>
          </span>
        </div>
        <div className="px-2 py-1 flex items-baseline justify-between gap-1">
          <span className="text-[8.5px] cae-status uppercase text-[var(--cae-text-muted)]">CURR</span>
          <span
            className="text-xs font-semibold"
            style={{
              color: isRegen ? 'var(--cae-accent-primary)' : 'var(--cae-text-primary)',
            }}
          >
            {currentAmps >= 0 ? '+' : ''}
            {currentAmps.toFixed(1)}
            <span className="ml-0.5 text-[9px] font-normal text-[var(--cae-text-secondary)]">A</span>
          </span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="h-[72px] w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] block"
      />
    </section>
  )
}

function RouteElevationCanvas({
  route,
  distanceM,
}: {
  route: RouteSpec | undefined
  distanceM: number
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const backdropCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const backdropMetaRef = useRef<{
    key: string
    minElev: number
    spanElev: number
    padY: number
  }>({
    key: '',
    minElev: 0,
    spanElev: 6,
    padY: 14,
  })

  const drawRoute = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width <= 0 || height <= 0) return

    const pixelW = Math.floor(width * dpr)
    const pixelH = Math.floor(height * dpr)
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW
      canvas.height = pixelH
    }

    const routeKey = route
      ? `${route.id}:${route.points.length}:${width}:${height}:${dpr}`
      : `none:${width}:${height}:${dpr}`
    if (backdropMetaRef.current.key !== routeKey) {
      let backdrop = backdropCanvasRef.current
      if (!backdrop) {
        backdrop = document.createElement('canvas')
        backdropCanvasRef.current = backdrop
      }
      backdrop.width = pixelW
      backdrop.height = pixelH
      const bctx = backdrop.getContext('2d')
      if (bctx) {
        bctx.save()
        bctx.scale(dpr, dpr)
        bctx.clearRect(0, 0, width, height)
        bctx.fillStyle = '#0c0e11'
        bctx.fillRect(0, 0, width, height)

        bctx.strokeStyle = '#20252d'
        bctx.lineWidth = 1
        for (let i = 1; i <= 3; i++) {
          const y = (height * i) / 4
          bctx.beginPath()
          bctx.moveTo(0, y)
          bctx.lineTo(width, y)
          bctx.stroke()
        }

        let minElev = 0
        let maxElev = 6
        const padY = 14
        if (route && route.points.length >= 2) {
          minElev = route.points[0].elevation_m
          maxElev = route.points[0].elevation_m
          for (const pt of route.points) {
            if (pt.elevation_m < minElev) minElev = pt.elevation_m
            if (pt.elevation_m > maxElev) maxElev = pt.elevation_m
          }
          const spanElev = Math.max(maxElev - minElev, 6)
          const toX = (d: number) => (d / route.length_m) * width
          const toY = (e: number) =>
            height - padY - ((e - minElev) / spanElev) * (height - padY * 2)

          bctx.beginPath()
          for (let i = 0; i < route.points.length; i++) {
            const pt = route.points[i]
            const x = toX(pt.distance_m)
            const y = toY(pt.elevation_m)
            if (i === 0) bctx.moveTo(x, y)
            else bctx.lineTo(x, y)
          }
          bctx.strokeStyle = '#98a2b3'
          bctx.lineWidth = 1.5
          bctx.stroke()

          bctx.lineTo(width, height)
          bctx.lineTo(0, height)
          bctx.closePath()
          bctx.fillStyle = 'rgba(152, 162, 179, 0.10)'
          bctx.fill()

          bctx.fillStyle = '#98a2b3'
          bctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
          bctx.textAlign = 'left'
          bctx.fillText(`ELEV ${minElev.toFixed(0)}..${maxElev.toFixed(0)}m`, 5, 11)
          backdropMetaRef.current = { key: routeKey, minElev, spanElev, padY }
        } else {
          backdropMetaRef.current = { key: routeKey, minElev: 0, spanElev: 6, padY }
        }
        bctx.restore()
      }
    }

    ctx.save()
    ctx.clearRect(0, 0, pixelW, pixelH)
    if (backdropCanvasRef.current) {
      ctx.drawImage(backdropCanvasRef.current, 0, 0)
    }

    if (!route || route.points.length < 2) {
      ctx.restore()
      return
    }

    const { minElev, spanElev, padY } = backdropMetaRef.current
    const modDist = ((distanceM % route.length_m) + route.length_m) % route.length_m
    const cursorX = (modDist / route.length_m) * width

    let cursorElev = route.points[0].elevation_m
    for (let i = 1; i < route.points.length; i++) {
      const prev = route.points[i - 1]
      const next = route.points[i]
      if (modDist <= next.distance_m) {
        const seg = Math.max(next.distance_m - prev.distance_m, 1e-6)
        const t = (modDist - prev.distance_m) / seg
        cursorElev = prev.elevation_m + t * (next.elevation_m - prev.elevation_m)
        break
      }
    }
    const cursorY = height - padY - ((cursorElev - minElev) / spanElev) * (height - padY * 2)

    ctx.scale(dpr, dpr)
    ctx.strokeStyle = CAE_STATUS_COLORS.primary.hex
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cursorX, 0)
    ctx.lineTo(cursorX, height)
    ctx.stroke()

    ctx.fillStyle = CAE_STATUS_COLORS.primary.hex
    ctx.beginPath()
    ctx.arc(cursorX, cursorY, 3, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#98a2b3'
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(
      `${(modDist / 1000).toFixed(2)}/${(route.length_m / 1000).toFixed(1)}km`,
      width - 5,
      11,
    )
    ctx.restore()
  }, [route, distanceM])

  useEffect(() => {
    drawRoute()
  }, [drawRoute])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => {
      drawRoute()
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawRoute])

  return (
    <canvas
      ref={canvasRef}
      className="h-[72px] w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] block"
    />
  )
}

export function OverviewLeftPanel({
  frame,
  history,
  vehicleLabel,
  packCapacityKwh,
  nominalVoltageV,
  peakPowerKw,
  claimedRangeKm,
  regenLevel,
  onRegenChange,
}: {
  frame: TelemetryFrame | null
  history: readonly TelemetryHistoryPoint[]
  vehicleLabel: string
  packCapacityKwh: number
  nominalVoltageV: number
  peakPowerKw: number
  claimedRangeKm: number | null
  regenLevel: RegenLevel
  onRegenChange: (level: RegenLevel) => void
}) {
  const clampedSoc = Math.min(Math.max(frame?.soc_pct ?? 85, 0), 100)
  const mlRangeKm = frame?.remaining_range_km ?? 0
  const fullRatedRangeKm =
    claimedRangeKm !== null && claimedRangeKm > 0
      ? claimedRangeKm
      : (packCapacityKwh * 1000) / BASELINE_WH_PER_KM
  const ratedRangeKm = (clampedSoc / 100) * fullRatedRangeKm
  const deltaKm = mlRangeKm - ratedRangeKm

  const radius = 25
  const circumference = 2 * Math.PI * radius
  const trackLen = circumference * (240 / 360)
  const fillLen = trackLen * (clampedSoc / 100)
  const socColor =
    clampedSoc <= 12
      ? CAE_STATUS_COLORS.fault.hex
      : clampedSoc <= 22
        ? CAE_STATUS_COLORS.caution.hex
        : CAE_STATUS_COLORS.primary.hex

  const driveKw = Math.max(0, frame?.motor_power_kw ?? 0)
  const regenKw = Math.max(0, frame?.regen_power_kw ?? 0)
  const maxDriveKw = Math.max(25, peakPowerKw)
  const maxRegenKw = Math.max(18, peakPowerKw * 0.65)
  const drivePct = Math.min(100, (driveKw / maxDriveKw) * 100)
  const regenPct = Math.min(100, (regenKw / maxRegenKw) * 100)

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <BusVoltageSparkline
        history={history}
        nominalVoltageV={nominalVoltageV}
        currentVoltageV={frame?.pack_voltage_v ?? nominalVoltageV}
        currentAmps={frame?.pack_current_a ?? 0}
      />

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={BatteryCharging}
          title="STATE OF CHARGE"
          right={
            <span
              className="text-[9.5px] cae-telemetry uppercase text-[var(--cae-text-secondary)] truncate max-w-[125px]"
              title={vehicleLabel}
            >
              {vehicleLabel}
            </span>
          }
        />

        <div className="flex items-center gap-2.5">
          <div className="relative h-14 w-14 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 64 64" className="h-14 w-14">
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                stroke="#20252d"
                strokeWidth="5"
                strokeDasharray={`${trackLen} ${circumference}`}
                transform="rotate(150 32 32)"
              />
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                stroke={socColor}
                strokeWidth="5"
                strokeDasharray={`${fillLen} ${circumference}`}
                transform="rotate(150 32 32)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[11px] cae-telemetry font-semibold text-[var(--cae-text-primary)]">
                {clampedSoc.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 divide-y divide-[var(--cae-border-subtle)] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] cae-telemetry text-[10px]">
            <div className="px-2 py-1 flex items-center justify-between">
              <span className="text-[var(--cae-text-muted)]">PACK</span>
              <span className="text-[var(--cae-text-primary)] font-semibold">
                {packCapacityKwh.toFixed(1)} kWh
              </span>
            </div>
            <div className="px-2 py-1 flex items-center justify-between">
              <span className="text-[var(--cae-text-muted)]">BUS</span>
              <span className="text-[var(--cae-text-primary)] font-semibold">
                {nominalVoltageV.toFixed(0)} V
              </span>
            </div>
            <div className="px-2 py-1 flex items-center justify-between">
              <span className="text-[var(--cae-text-muted)]">HVAC</span>
              <span className="text-[var(--cae-accent-primary)] font-semibold">
                {(frame?.environment.hvac_power_kw ?? 0).toFixed(2)} kW
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          title="ML vs RATED RANGE"
          right={
            <span
              className="text-[10px] cae-telemetry font-semibold shrink-0"
              style={{
                color: deltaKm >= -5 ? 'var(--cae-accent-primary)' : 'var(--cae-status-caution)',
              }}
            >
              {deltaKm >= 0 ? '+' : ''}
              {deltaKm.toFixed(1)} km
            </span>
          }
        />

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-hairline)] cae-telemetry">
          <div className="px-2 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
            <span className="text-[8.5px] cae-status uppercase text-[var(--cae-text-muted)] truncate">
              ML EST
            </span>
            <span className="text-xs font-semibold text-[var(--cae-text-primary)]">
              {mlRangeKm.toFixed(0)}
              <span className="ml-0.5 text-[9px] font-normal text-[var(--cae-text-secondary)]">km</span>
            </span>
          </div>
          <div className="px-2 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
            <span className="text-[8.5px] cae-status uppercase text-[var(--cae-text-muted)] truncate">
              ARAI
            </span>
            <span className="text-xs font-semibold text-[var(--cae-text-secondary)]">
              {ratedRangeKm.toFixed(0)}
              <span className="ml-0.5 text-[9px] font-normal">km</span>
            </span>
          </div>
        </div>

        <div className="h-1 w-full rounded-[1px] bg-[var(--cae-bg-recessed)] overflow-hidden">
          <div
            className="h-full bg-[var(--cae-accent-primary)] transition-[width] duration-150"
            style={{
              width: `${Math.min(100, Math.max(4, (mlRangeKm / Math.max(ratedRangeKm, 1)) * 85))}%`,
            }}
          />
        </div>

        <ToggleHint
          labelPrefix="ML Range"
          hint="AI adjusts remaining km for speed, AC load, weather, and hills."
        />
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Zap}
          title="POWER & REGEN"
          right={
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-text-primary)]">
              {regenKw > 0.3 ? `+${regenKw.toFixed(1)} kW R` : `${driveKw.toFixed(1)} kW`}
            </span>
          }
        />

        <div className="flex flex-col gap-1.5 cae-telemetry text-[9.5px]">
          <div className="flex items-center justify-between text-[var(--cae-text-secondary)]">
            <span className="cae-status text-[8.5px] uppercase tracking-wider">TRACTION DRAW</span>
            <span className="text-[var(--cae-text-primary)] font-semibold">{driveKw.toFixed(1)} kW</span>
          </div>
          <div className="h-1 w-full rounded-[1px] bg-[var(--cae-bg-recessed)] overflow-hidden">
            <div
              className="h-full bg-[var(--cae-status-caution)] transition-[width] duration-150"
              style={{ width: `${drivePct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[var(--cae-text-secondary)] mt-0.5">
            <span className="cae-status text-[8.5px] uppercase tracking-wider">REGEN RECOVERY</span>
            <span className="text-[var(--cae-accent-primary)] font-semibold">{regenKw.toFixed(1)} kW</span>
          </div>
          <div className="h-1 w-full rounded-[1px] bg-[var(--cae-bg-recessed)] overflow-hidden">
            <div
              className="h-full bg-[var(--cae-accent-primary)] transition-[width] duration-150"
              style={{ width: `${regenPct}%` }}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--cae-border-subtle)]">
          <div className="flex items-center justify-between text-[9px] cae-status text-[var(--cae-text-secondary)] mb-1">
            <span className="uppercase tracking-wider">REGEN LEVEL</span>
            <span className="cae-telemetry font-semibold text-[var(--cae-accent-primary)]">
              L{regenLevel}
            </span>
          </div>
          <div className="grid grid-cols-4 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
            {REGEN_LEVELS.map((lv) => {
              const active = regenLevel === lv
              return (
                <button
                  key={lv}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => onRegenChange(lv)}
                  className="cae-detent cae-detent-segment h-6 text-[10px] cae-telemetry cursor-pointer"
                >
                  L{lv}
                </button>
              )
            })}
          </div>
          <SegmentedHintStrip options={REGEN_HINT_OPTIONS} activeId={regenLevel} className="mt-1.5" />
        </div>
      </section>
    </div>
  )
}

export function OverviewRightPanel({
  frame,
  routes,
  activeRouteId,
  distanceM,
  highlightRisk = false,
  onRouteChange,
  onNavigateTab,
}: {
  frame: TelemetryFrame | null
  routes: readonly RouteSpec[]
  activeRouteId: RouteId
  distanceM: number
  highlightRisk?: boolean
  onRouteChange: (routeId: RouteId) => void
  onNavigateTab: (tab: WorkbenchTab) => void
}) {
  const activeRoute = routes.find((r) => r.id === activeRouteId)
  const riskPct = Math.round((frame?.thermal_risk_score ?? 0) * 100)
  const riskTone = riskPct >= 75 ? 'crimson' : riskPct >= 40 ? 'amber' : 'cyan'
  const riskColor =
    riskTone === 'crimson'
      ? 'var(--cae-status-fault)'
      : riskTone === 'amber'
        ? 'var(--cae-status-caution)'
        : 'var(--cae-accent-primary)'
  const vehicleHealth = frame?.vehicle_health_score ?? 100
  const healthColor =
    vehicleHealth < 65
      ? 'var(--cae-status-fault)'
      : vehicleHealth < 85
        ? 'var(--cae-status-caution)'
        : 'var(--cae-status-nominal)'
  const dtcCount = frame?.active_dtc_alerts.length ?? 0

  const parts = frame?.parts ?? []

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={MapPin}
          title="ROUTE ELEVATION"
          right={
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-text-primary)] shrink-0">
              {(frame?.grade_pct ?? 0) >= 0 ? '+' : ''}
              {(frame?.grade_pct ?? 0).toFixed(1)}%
            </span>
          }
        />

        <RouteElevationCanvas route={activeRoute} distanceM={distanceM} />

        {activeRoute !== undefined && (
          <div className="grid grid-cols-4 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-subtle)] text-[9.5px] cae-telemetry">
            <div className="px-1.5 py-1 min-w-0">
              <div className="text-[var(--cae-text-muted)] text-[8px] cae-status truncate">ELEV</div>
              <div className="text-[var(--cae-text-primary)] truncate">
                {Math.round(activeRoute.min_elevation_m ?? 0)}–
                {Math.round(activeRoute.max_elevation_m ?? 0)}
              </div>
            </div>
            <div className="px-1.5 py-1 min-w-0">
              <div className="text-[var(--cae-text-muted)] text-[8px] cae-status truncate">CLIMB</div>
              <div className="text-[var(--cae-accent-primary)] truncate">
                +{Math.round(activeRoute.elevation_gain_m ?? 0)}m
              </div>
            </div>
            <div className="px-1.5 py-1 min-w-0">
              <div className="text-[var(--cae-text-muted)] text-[8px] cae-status truncate">PEAK</div>
              <div className="text-[var(--cae-status-caution)] truncate">
                {(activeRoute.peak_grade_pct ?? 0).toFixed(1)}%
              </div>
            </div>
            <div className="px-1.5 py-1 min-w-0">
              <div className="text-[var(--cae-text-muted)] text-[8px] cae-status truncate">AVG</div>
              <div className="text-[var(--cae-text-primary)] truncate">
                {(activeRoute.avg_speed_kmh ?? 0).toFixed(0)}k
              </div>
            </div>
          </div>
        )}

        <div className="space-y-1">
          <div className="text-[8.5px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)]">
            STANDARD CYCLES
          </div>
          <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
            {STANDARD_ROUTE_BUTTONS.map((rt) => {
              const active = activeRouteId === rt.id
              return (
                <button
                  key={rt.id}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => onRouteChange(rt.id)}
                  className="cae-detent cae-detent-segment h-6 px-1 text-[9.5px] cae-status truncate cursor-pointer"
                >
                  {rt.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[8.5px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)]">
            INDIAN CORRIDORS
          </div>
          <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
            {INDIAN_CORRIDOR_BUTTONS.map((rt) => {
              const active = activeRouteId === rt.id
              return (
                <button
                  key={rt.id}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => onRouteChange(rt.id)}
                  className="cae-detent cae-detent-segment h-6 px-1.5 justify-between gap-1 text-[9.5px] cae-status cursor-pointer"
                >
                  <span className="truncate">{rt.label}</span>
                  <span className="text-[8.5px] cae-telemetry text-[var(--cae-text-muted)] shrink-0">
                    {rt.badge}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {activeRoute !== undefined && (
          <p className="text-[10px] leading-snug text-[var(--cae-text-secondary)]">
            {activeRoute.description}
          </p>
        )}

        <SegmentedHintStrip options={ROUTE_HINT_OPTIONS} activeId={activeRouteId} />
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Gauge}
          title="MOTOR & POWERTRAIN"
          right={
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-text-muted)] shrink-0">
              TRIP {(distanceM / 1000).toFixed(2)} km
            </span>
          }
        />

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] cae-telemetry">
          <div className="px-2 py-1.5 min-w-0 border-b border-r border-[var(--cae-border-subtle)] flex items-baseline justify-between gap-1">
            <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] truncate">SPEED</span>
            <span className="text-xs font-semibold text-[var(--cae-text-primary)]">
              {(frame?.speed_kmh ?? 0).toFixed(1)}
              <span className="ml-0.5 text-[8.5px] font-normal text-[var(--cae-text-secondary)]">km/h</span>
            </span>
          </div>
          <div className="px-2 py-1.5 min-w-0 border-b border-[var(--cae-border-subtle)] flex items-baseline justify-between gap-1">
            <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] truncate">POWER</span>
            <span className="text-xs font-semibold text-[var(--cae-text-primary)]">
              {(frame?.motor_power_kw ?? 0).toFixed(1)}
              <span className="ml-0.5 text-[8.5px] font-normal text-[var(--cae-text-secondary)]">kW</span>
            </span>
          </div>
          <div className="px-2 py-1.5 min-w-0 border-r border-[var(--cae-border-subtle)] flex items-baseline justify-between gap-1">
            <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] truncate">TORQUE</span>
            <span className="text-xs font-semibold text-[var(--cae-text-primary)]">
              {(frame?.torque_nm ?? 0).toFixed(0)}
              <span className="ml-0.5 text-[8.5px] font-normal text-[var(--cae-text-secondary)]">Nm</span>
            </span>
          </div>
          <div className="px-2 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
            <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] truncate">RPM</span>
            <span className="text-xs font-semibold text-[var(--cae-text-primary)]">
              {Math.round(frame?.motor_rpm ?? 0).toLocaleString()}
            </span>
          </div>
        </div>
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={ShieldCheck}
          title="SYSTEM HEALTH MATRIX"
          right={
            <button
              type="button"
              onClick={() => onNavigateTab(dtcCount > 0 ? 'faults' : 'parts')}
              className="text-[9.5px] cae-status uppercase text-[var(--cae-accent-primary)] hover:underline shrink-0 cursor-pointer"
            >
              {dtcCount > 0 ? `${dtcCount} DTCS ->` : 'INSPECT ->'}
            </button>
          }
        />

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-hairline)] cae-telemetry">
          <div className="px-2 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
            <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] truncate">VEH HLTH</span>
            <span className="text-xs font-semibold" style={{ color: healthColor }}>
              {vehicleHealth.toFixed(1)}%
            </span>
          </div>
          <div
            className={`px-2 py-1.5 min-w-0 flex items-baseline justify-between gap-1 transition-colors ${
              highlightRisk ? 'bg-[var(--cae-bg-raised)]' : ''
            }`}
          >
            <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] flex items-center gap-1 truncate">
              <span>RISK</span>
              {highlightRisk && <CaeStatusBadge label="FOCUS" tone="cyan" />}
            </span>
            <span className="text-xs font-semibold" style={{ color: riskColor }}>
              {riskPct}%
            </span>
          </div>
        </div>

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)]">
          {SUBSYSTEM_GROUPS.map((group) => {
            const subParts = parts.filter((p) => p.subsystem === group)
            const minHealth =
              subParts.length > 0 ? Math.min(...subParts.map((p) => p.health_pct)) : 100
            const maxTemp =
              subParts.length > 0 ? Math.max(...subParts.map((p) => p.temp_c)) : 25
            const worstStatus: PartStatus = subParts.some((p) => p.status === 'CRITICAL')
              ? 'CRITICAL'
              : subParts.some((p) => p.status === 'DEGRADED' || p.status === 'ELEVATED')
                ? 'ELEVATED'
                : 'NOMINAL'
            const color = statusToCaeColor(worstStatus)
            const tone = statusToCaeTone(worstStatus)
            return (
              <button
                key={group}
                type="button"
                onClick={() => onNavigateTab(worstStatus !== 'NOMINAL' ? 'faults' : 'parts')}
                className="w-full px-2 py-1.5 flex flex-col gap-1 text-left hover:bg-[var(--cae-bg-hover)] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1.5 text-[10px] cae-telemetry">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="h-1.5 w-1.5 rounded-[1px] shrink-0" style={{ backgroundColor: color }} />
                    <span className="cae-status text-[var(--cae-text-primary)] truncate">
                      {group}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[9.5px] text-[var(--cae-text-secondary)]">
                      {maxTemp.toFixed(0)}°C
                    </span>
                    <CaeStatusBadge label={`${minHealth.toFixed(0)}%`} tone={tone} />
                  </div>
                </div>
                <div className="h-[2px] w-full bg-[var(--cae-bg-panel)]">
                  <div
                    className="h-full"
                    style={{ width: `${Math.min(100, Math.max(0, minHealth))}%`, backgroundColor: color }}
                  />
                </div>
              </button>
            )
          })}
        </div>

        <ToggleHint
          labelPrefix="ML Risk"
          hint="Predicts probability of battery cell overheating within 120 seconds."
        />
      </section>
    </div>
  )
}
