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
import { SegmentedHintStrip, type SegmentedHintOption, ToggleHint } from './ToggleHint'

const REGEN_LEVELS: readonly RegenLevel[] = [0, 1, 2, 3]
const BASELINE_WH_PER_KM = 140.0

const REGEN_HINT_OPTIONS: readonly SegmentedHintOption[] = [
  { id: 0, label: 'L0', hint: 'Coasting freewheels freely; braking relies completely on hydraulic friction pads.' },
  { id: 1, label: 'L1', hint: 'Gentle motor drag recovers light braking energy on flat city roads.' },
  { id: 2, label: 'L2', hint: 'Balanced motor braking recovers energy while keeping deceleration smooth and predictable.' },
  { id: 3, label: 'L3', hint: 'Strong one-pedal motor braking maximizes energy recovery on steep downhill slopes.' },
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
  { id: 'ghat_climb', label: 'Ghat Climb' },
]

const INDIAN_CORRIDOR_BUTTONS: ReadonlyArray<{ id: RouteId; label: string; badge: string }> = [
  { id: 'mumbai_pune_corridor', label: 'Mum-Pune Ghat', badge: '12 km' },
  { id: 'bengaluru_orr_traffic', label: 'Bengaluru ORR', badge: '6 km' },
  { id: 'delhi_jaipur_nh48', label: 'Delhi-Jaipur NH48', badge: '10 km' },
  { id: 'manali_rohtang_climb', label: 'Manali-Rohtang', badge: '14 km' },
]

const SUBSYSTEM_GROUPS: readonly SubsystemGroup[] = [
  'Energy Storage',
  'Power Electronics',
  'Drivetrain & Thermal',
  'Chassis & Friction',
]

function statusHex(status: PartStatus): string {
  if (status === 'CRITICAL') return '#EF4444'
  if (status === 'DEGRADED' || status === 'ELEVATED') return '#F59E0B'
  return '#38BDF8'
}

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
    ctx.fillStyle = '#0B0E11'
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = '#171C24'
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

    ctx.strokeStyle = '#222933'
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
    ctx.strokeStyle = '#38BDF8'
    ctx.lineWidth = 1.6
    ctx.stroke()

    ctx.lineTo(startX + (n - 1) * stepX, height)
    ctx.lineTo(startX, height)
    ctx.closePath()
    ctx.fillStyle = 'rgba(56, 189, 248, 0.10)'
    ctx.fill()

    ctx.fillStyle = '#8B949E'
    ctx.font = '10px ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${maxV.toFixed(0)}V`, width - 4, 11)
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
    <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <Activity className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span>PACK BUS VOLTAGE</span>
        </div>
        <span className="text-[10px] font-mono tabular-nums text-[#8B949E]">
          NOM {nominalVoltageV.toFixed(0)}V
        </span>
      </div>

      <div className="flex items-baseline justify-between font-mono tabular-nums">
        <span className="text-xl font-semibold text-[#E6EDF3]">
          {currentVoltageV.toFixed(1)} <span className="text-xs font-normal text-[#8B949E]">V</span>
        </span>
        <span className={`text-xs ${isRegen ? 'text-[#38BDF8]' : 'text-[#8B949E]'}`}>
          {currentAmps >= 0 ? '+' : ''}
          {currentAmps.toFixed(1)} A
        </span>
      </div>

      <canvas ref={canvasRef} className="h-24 w-full border border-[#222933] block" />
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

    const routeKey = route ? `${route.id}:${route.points.length}:${width}:${height}:${dpr}` : `none:${width}:${height}:${dpr}`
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
        bctx.fillStyle = '#0B0E11'
        bctx.fillRect(0, 0, width, height)

        bctx.strokeStyle = '#171C24'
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
          bctx.strokeStyle = '#8B949E'
          bctx.lineWidth = 1.5
          bctx.stroke()

          bctx.lineTo(width, height)
          bctx.lineTo(0, height)
          bctx.closePath()
          bctx.fillStyle = 'rgba(139, 148, 158, 0.10)'
          bctx.fill()

          bctx.fillStyle = '#8B949E'
          bctx.font = '10px ui-monospace, monospace'
          bctx.textAlign = 'left'
          bctx.fillText(`ELEV ${minElev.toFixed(0)}..${maxElev.toFixed(0)}m`, 6, 12)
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
    ctx.strokeStyle = '#38BDF8'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cursorX, 0)
    ctx.lineTo(cursorX, height)
    ctx.stroke()

    ctx.fillStyle = '#38BDF8'
    ctx.beginPath()
    ctx.arc(cursorX, cursorY, 3.4, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#8B949E'
    ctx.font = '10px ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(
      `${(modDist / 1000).toFixed(2)} / ${(route.length_m / 1000).toFixed(1)} km`,
      width - 6,
      12,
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

  return <canvas ref={canvasRef} className="h-24 w-full border border-[#222933] block" />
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

  const radius = 34
  const circumference = 2 * Math.PI * radius
  const trackLen = circumference * (240 / 360)
  const fillLen = trackLen * (clampedSoc / 100)
  const socColor = clampedSoc <= 12 ? '#EF4444' : clampedSoc <= 22 ? '#F59E0B' : '#38BDF8'

  const driveKw = Math.max(0, frame?.motor_power_kw ?? 0)
  const regenKw = Math.max(0, frame?.regen_power_kw ?? 0)
  const maxDriveKw = Math.max(25, peakPowerKw)
  const maxRegenKw = Math.max(18, peakPowerKw * 0.65)
  const drivePct = Math.min(100, (driveKw / maxDriveKw) * 100)
  const regenPct = Math.min(100, (regenKw / maxRegenKw) * 100)

  return (
    <aside className="w-[280px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-3.5">
      <BusVoltageSparkline
        history={history}
        nominalVoltageV={nominalVoltageV}
        currentVoltageV={frame?.pack_voltage_v ?? nominalVoltageV}
        currentAmps={frame?.pack_current_a ?? 0}
      />

      <section className="border border-[#222933] hover:border-[#2E3846] transition-colors bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E] shrink-0">
            <BatteryCharging className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>STATE OF CHARGE</span>
          </div>
          <span
            className="text-[10px] font-mono uppercase text-[#8B949E] truncate text-right"
            title={vehicleLabel}
          >
            {vehicleLabel}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 88 88" className="h-20 w-20">
              <circle
                cx="44"
                cy="44"
                r={radius}
                fill="none"
                stroke="#171C24"
                strokeWidth="7"
                strokeDasharray={`${trackLen} ${circumference}`}
                transform="rotate(150 44 44)"
              />
              <circle
                cx="44"
                cy="44"
                r={radius}
                fill="none"
                stroke={socColor}
                strokeWidth="7"
                strokeDasharray={`${fillLen} ${circumference}`}
                transform="rotate(150 44 44)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-base font-mono font-semibold tabular-nums text-[#E6EDF3]">
                {clampedSoc.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 flex flex-col gap-1.5 font-mono tabular-nums text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-[#8B949E]">PACK</span>
              <span className="text-[#E6EDF3] font-semibold">
                {packCapacityKwh.toFixed(1)} kWh
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8B949E]">BUS</span>
              <span className="text-[#E6EDF3] font-semibold">{nominalVoltageV.toFixed(0)} V</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#8B949E]">HVAC</span>
              <span className="text-[#38BDF8]">
                {(frame?.environment.hvac_power_kw ?? 0).toFixed(2)} kW
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            ML vs RATED RANGE
          </span>
          <span
            className="text-[10px] font-mono tabular-nums font-semibold"
            style={{ color: deltaKm >= -5 ? '#38BDF8' : '#F59E0B' }}
          >
            {deltaKm >= 0 ? '+' : ''}
            {deltaKm.toFixed(1)} km
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
          <div className="bg-[#171C24] border border-[#222933] p-2.5">
            <div className="text-[9px] text-[#8B949E]">ML PREDICTED</div>
            <div className="text-base font-semibold text-[#E6EDF3] mt-0.5">
              {mlRangeKm.toFixed(0)} <span className="text-[10px] text-[#8B949E]">km</span>
            </div>
          </div>
          <div className="bg-[#171C24] border border-[#222933] p-2.5">
            <div className="text-[9px] text-[#8B949E]">RATED ARAI</div>
            <div className="text-base font-semibold text-[#8B949E] mt-0.5">
              {ratedRangeKm.toFixed(0)} <span className="text-[10px]">km</span>
            </div>
          </div>
        </div>

        <div className="h-2 w-full bg-[#0B0E11] border border-[#222933]">
          <div
            className="h-full bg-[#38BDF8]"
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

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <Zap className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>POWER & REGEN</span>
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#E6EDF3]">
            {regenKw > 0.3 ? `+${regenKw.toFixed(1)} REGEN` : `${driveKw.toFixed(1)} kW`}
          </span>
        </div>

        <div className="flex flex-col gap-2 font-mono tabular-nums text-[10px]">
          <div className="flex items-center justify-between text-[#8B949E]">
            <span>TRACTION DRAW</span>
            <span className="text-[#E6EDF3]">{driveKw.toFixed(1)} kW</span>
          </div>
          <div className="h-2 w-full bg-[#0B0E11] border border-[#222933]">
            <div
              className="h-full bg-[#F59E0B]"
              style={{ width: `${drivePct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[#8B949E] mt-1">
            <span>REGEN RECOVERY</span>
            <span className="text-[#38BDF8]">{regenKw.toFixed(1)} kW</span>
          </div>
          <div className="h-2 w-full bg-[#0B0E11] border border-[#222933]">
            <div
              className="h-full bg-[#38BDF8]"
              style={{ width: `${regenPct}%` }}
            />
          </div>
        </div>

        <div className="pt-1 border-t border-[#222933]">
          <div className="flex items-center justify-between text-[10px] font-mono text-[#8B949E] mb-2">
            <span>REGEN LEVEL</span>
            <span className="text-[#38BDF8]">L{regenLevel}</span>
          </div>
          <div className="grid grid-cols-4 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
            {REGEN_LEVELS.map((lv) => {
              const active = regenLevel === lv
              return (
                <button
                  key={lv}
                  type="button"
                  onClick={() => onRegenChange(lv)}
                  className={`py-1.5 text-[11px] font-mono border transition-colors ${
                    active
                      ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                      : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  L{lv}
                </button>
              )
            })}
          </div>
          <SegmentedHintStrip options={REGEN_HINT_OPTIONS} activeId={regenLevel} className="mt-2" />
        </div>
      </section>
    </aside>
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
  const riskColor = riskPct >= 75 ? '#EF4444' : riskPct >= 40 ? '#F59E0B' : '#38BDF8'
  const vehicleHealth = frame?.vehicle_health_score ?? 100
  const healthColor =
    vehicleHealth < 65 ? '#EF4444' : vehicleHealth < 85 ? '#F59E0B' : '#38BDF8'
  const dtcCount = frame?.active_dtc_alerts.length ?? 0

  const parts = frame?.parts ?? []

  return (
    <aside className="w-[340px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <MapPin className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>ROUTE ELEVATION PROFILE</span>
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#E6EDF3]">
            GRADE {(frame?.grade_pct ?? 0) >= 0 ? '+' : ''}
            {(frame?.grade_pct ?? 0).toFixed(1)}%
          </span>
        </div>

        <RouteElevationCanvas route={activeRoute} distanceM={distanceM} />

        {activeRoute !== undefined && (
          <div className="grid grid-cols-4 gap-1 text-[9px] font-mono tabular-nums bg-[#0B0E11] border border-[#222933] px-2 py-1.5">
            <div>
              <div className="text-[#8B949E]">ELEV (m)</div>
              <div className="text-[#E6EDF3]">
                {Math.round(activeRoute.min_elevation_m ?? 0)}–
                {Math.round(activeRoute.max_elevation_m ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-[#8B949E]">CLIMB</div>
              <div className="text-[#38BDF8]">
                +{Math.round(activeRoute.elevation_gain_m ?? 0)} m
              </div>
            </div>
            <div>
              <div className="text-[#8B949E]">PEAK %</div>
              <div className="text-[#F59E0B]">
                {(activeRoute.peak_grade_pct ?? 0).toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[#8B949E]">AVG SPD</div>
              <div className="text-[#E6EDF3]">
                {(activeRoute.avg_speed_kmh ?? 0).toFixed(0)} km/h
              </div>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[9px] font-mono uppercase tracking-wider text-[#8B949E]">
            STANDARD CYCLES
          </div>
          <div className="grid grid-cols-3 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
            {STANDARD_ROUTE_BUTTONS.map((rt) => {
              const active = activeRouteId === rt.id
              return (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() => onRouteChange(rt.id)}
                  className={`py-1.5 px-2 text-[10px] font-mono border transition-colors ${
                    active
                      ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                      : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {rt.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[9px] font-mono uppercase tracking-wider text-[#8B949E]">
            REAL INDIAN CORRIDOR PROFILES
          </div>
          <div className="grid grid-cols-2 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
            {INDIAN_CORRIDOR_BUTTONS.map((rt) => {
              const active = activeRouteId === rt.id
              return (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() => onRouteChange(rt.id)}
                  className={`py-1.5 px-2 text-[10px] font-mono border flex items-center justify-between gap-1 transition-colors ${
                    active
                      ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                      : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  <span className="truncate">{rt.label}</span>
                  <span className="text-[9px] text-[#8B949E] shrink-0">{rt.badge}</span>
                </button>
              )
            })}
          </div>
        </div>

        {activeRoute !== undefined && (
          <p className="text-[11px] font-mono leading-relaxed text-[#8B949E]">
            {activeRoute.description}
          </p>
        )}

        <SegmentedHintStrip options={ROUTE_HINT_OPTIONS} activeId={activeRouteId} />
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <Gauge className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>MOTOR & POWERTRAIN</span>
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#8B949E]">
            TRIP {(distanceM / 1000).toFixed(2)} km
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
          <div className="bg-[#171C24] border border-[#222933] p-3">
            <div className="text-[9px] text-[#8B949E]">VEHICLE SPEED</div>
            <div className="text-lg font-semibold text-[#E6EDF3] mt-0.5">
              {(frame?.speed_kmh ?? 0).toFixed(1)}{' '}
              <span className="text-[10px] font-normal text-[#8B949E]">km/h</span>
            </div>
          </div>
          <div className="bg-[#171C24] border border-[#222933] p-3">
            <div className="text-[9px] text-[#8B949E]">MOTOR POWER</div>
            <div className="text-lg font-semibold text-[#E6EDF3] mt-0.5">
              {(frame?.motor_power_kw ?? 0).toFixed(1)}{' '}
              <span className="text-[10px] font-normal text-[#8B949E]">kW</span>
            </div>
          </div>
          <div className="bg-[#171C24] border border-[#222933] p-3">
            <div className="text-[9px] text-[#8B949E]">SHAFT TORQUE</div>
            <div className="text-lg font-semibold text-[#E6EDF3] mt-0.5">
              {(frame?.torque_nm ?? 0).toFixed(0)}{' '}
              <span className="text-[10px] font-normal text-[#8B949E]">Nm</span>
            </div>
          </div>
          <div className="bg-[#171C24] border border-[#222933] p-3">
            <div className="text-[9px] text-[#8B949E]">MOTOR RPM</div>
            <div className="text-lg font-semibold text-[#E6EDF3] mt-0.5">
              {Math.round(frame?.motor_rpm ?? 0).toLocaleString()}
            </div>
          </div>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>SYSTEM HEALTH SUMMARY</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab(dtcCount > 0 ? 'faults' : 'parts')}
            className="text-[10px] font-mono uppercase text-[#38BDF8] hover:underline"
          >
            {dtcCount > 0 ? `${dtcCount} DTCS ->` : 'INSPECT ->'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
          <div className="bg-[#171C24] border border-[#222933] p-2.5">
            <div className="text-[9px] text-[#8B949E]">VEHICLE HEALTH</div>
            <div className="text-base font-semibold mt-0.5" style={{ color: healthColor }}>
              {vehicleHealth.toFixed(1)}%
            </div>
          </div>
          <div
            className={`border p-2.5 transition-colors ${
              highlightRisk ? 'border-[#38BDF8] bg-[#141D26]' : 'border-[#222933] bg-[#171C24]'
            }`}
          >
            <div className="flex items-center justify-between text-[9px] text-[#8B949E]">
              <span>ML THERMAL RISK</span>
              {highlightRisk && <span className="text-[#38BDF8] font-semibold">FOCUS</span>}
            </div>
            <div className="text-base font-semibold mt-0.5" style={{ color: riskColor }}>
              {riskPct}%
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 pt-1">
          {SUBSYSTEM_GROUPS.map((group) => {
            const subParts = parts.filter((p) => p.subsystem === group)
            const minHealth =
              subParts.length > 0
                ? Math.min(...subParts.map((p) => p.health_pct))
                : 100
            const worstStatus: PartStatus = subParts.some((p) => p.status === 'CRITICAL')
              ? 'CRITICAL'
              : subParts.some((p) => p.status === 'DEGRADED' || p.status === 'ELEVATED')
                ? 'ELEVATED'
                : 'NOMINAL'
            const color = statusHex(worstStatus)
            return (
              <div
                key={group}
                className="flex items-center justify-between border border-[#222933] bg-[#0B0E11] px-2.5 py-2 text-[11px] font-mono tabular-nums"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                  <span className="text-[#E6EDF3] truncate">{group}</span>
                </div>
                <span className="text-[#8B949E] shrink-0">{minHealth.toFixed(1)}%</span>
              </div>
            )
          })}
        </div>

        <ToggleHint
          labelPrefix="ML Risk"
          hint="Predicts probability of battery cell overheating within the next 120 seconds."
        />
      </section>
    </aside>
  )
}
