import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  BatteryCharging,
  Flame,
  IndianRupee,
  PlugZap,
  RotateCcw,
  Sun,
  Timer,
  Zap,
} from 'lucide-react'
import type { ChargingPatch } from '../hooks/useVoltTwinSocket'
import type {
  ChargerId,
  ChargerProfileMeta,
  ChargingCurvePoint,
  ChargingProfilesResponse,
  TelemetryFrame,
  WorkbenchTab,
} from '../types/telemetry'
import { ComplexControlCard, SegmentedHintStrip, type SegmentedHintOption, ToggleHint } from './ToggleHint'

const FALLBACK_CHARGERS: readonly ChargerProfileMeta[] = [
  {
    id: 'ac_home_3_3kw',
    label: '3.3 kW Home Socket',
    supply_type: 'AC',
    max_power_kw: 3.3,
    base_tariff_inr_kwh: 7.0,
    gst_pct: 0.0,
    one_liner: 'Uses 15A domestic socket capped gently by your onboard AC charger.',
  },
  {
    id: 'ac_wallbox_7_2kw',
    label: '7.2 kW AC Wallbox',
    supply_type: 'AC',
    max_power_kw: 7.2,
    base_tariff_inr_kwh: 7.0,
    gst_pct: 0.0,
    one_liner: 'Dedicated home wallbox feeds AC up to your onboard charger limit.',
  },
  {
    id: 'dc_highway_60kw',
    label: '60 kW Highway DC',
    supply_type: 'DC',
    max_power_kw: 60.0,
    base_tariff_inr_kwh: 19.0,
    gst_pct: 18.0,
    one_liner: 'Public highway CCS2 stall bypasses OBC with rapid CC-CV fast taper.',
  },
  {
    id: 'dc_ultrafast_120kw',
    label: '120 kW Ultra-Fast DC',
    supply_type: 'DC',
    max_power_kw: 120.0,
    base_tariff_inr_kwh: 19.0,
    gst_pct: 18.0,
    one_liner: 'High-power stall pushes peak current until battery port or heat limits.',
  },
]

const CHARGER_ONE_LINERS: Record<ChargerId, string> = {
  ac_home_3_3kw: 'Uses 15A domestic socket capped gently by your onboard AC charger.',
  ac_wallbox_7_2kw: 'Dedicated home wallbox feeds AC up to your onboard charger limit.',
  dc_highway_60kw: 'Public highway CCS2 stall bypasses OBC with rapid CC-CV fast taper.',
  dc_ultrafast_120kw: 'High-power stall pushes peak current until battery port or heat limits.',
}

const SOC_PREP_HINTS: readonly SegmentedHintOption[] = [
  {
    id: 10,
    label: 'Prep 10% SoC',
    hint: 'Sets SoC to 10% and clears bill to benchmark fast-charge runs.',
  },
  {
    id: 20,
    label: 'Prep 20% SoC',
    hint: 'Sets SoC to 20% and clears bill for commuter charge timing.',
  },
  {
    id: 50,
    label: 'Prep 50% SoC',
    hint: 'Jumps directly to 50% SoC to observe late-stage CV taper.',
  },
]

function formatDurationMin(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0 min'
  if (minutes < 59.95) return `${minutes.toFixed(1)} min`
  const totalMins = Math.round(minutes)
  const hrs = Math.floor(totalMins / 60)
  const mins = totalMins % 60
  return `${hrs}h ${String(mins).padStart(2, '0')}m`
}

function formatChargeClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}m ${String(rem).padStart(2, '0')}s`
}

function CcCvCurveCanvas({
  curve,
  currentSocPct,
  currentPackKw,
  targetSocPct,
  isCharging,
  isThrottled,
}: {
  curve: readonly ChargingCurvePoint[]
  currentSocPct: number
  currentPackKw: number
  targetSocPct: number
  isCharging: boolean
  isThrottled: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const drawCurve = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 4 || rect.height <= 4) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.round(rect.width)
    const height = Math.round(rect.height)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.fillStyle = '#0B0E11'
    ctx.fillRect(0, 0, width, height)

    const padLeft = 32
    const padRight = 10
    const padTop = 14
    const padBottom = 18
    const plotW = Math.max(10, width - padLeft - padRight)
    const plotH = Math.max(10, height - padTop - padBottom)

    let maxKw = 10
    for (const pt of curve) {
      maxKw = Math.max(maxKw, pt.grid_kw, pt.pack_kw)
    }
    maxKw = Math.max(maxKw, currentPackKw) * 1.12

    const toX = (soc: number) =>
      padLeft + ((Math.min(Math.max(soc, 10), 100) - 10) / 90) * plotW
    const toY = (kw: number) => padTop + plotH - (Math.max(kw, 0) / maxKw) * plotH

    // Grid lines
    ctx.strokeStyle = '#171C24'
    ctx.lineWidth = 1
    for (const frac of [0.25, 0.5, 0.75, 1.0]) {
      const y = padTop + plotH * (1 - frac)
      ctx.beginPath()
      ctx.moveTo(padLeft, y)
      ctx.lineTo(padLeft + plotW, y)
      ctx.stroke()
    }
    for (const socTick of [20, 40, 60, 80, 100]) {
      const x = toX(socTick)
      ctx.beginPath()
      ctx.moveTo(x, padTop)
      ctx.lineTo(x, padTop + plotH)
      ctx.stroke()
      ctx.fillStyle = '#6E7A88'
      ctx.font = '9px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`${socTick}%`, x, height - 4)
    }

    // Y axis ticks
    ctx.fillStyle = '#6E7A88'
    ctx.font = '9px ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${Math.round(maxKw)}kW`, padLeft - 4, padTop + 7)
    ctx.fillText(`${Math.round(maxKw * 0.5)}`, padLeft - 4, padTop + plotH * 0.5 + 3)
    ctx.fillText('0', padLeft - 4, padTop + plotH + 2)

    // Target SoC vertical dashed limit
    const tx = toX(targetSocPct)
    ctx.save()
    ctx.strokeStyle = '#F59E0B'
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(tx, padTop)
    ctx.lineTo(tx, padTop + plotH)
    ctx.stroke()
    ctx.restore()

    if (curve.length >= 2) {
      // Shaded fill under pack kW
      ctx.beginPath()
      ctx.moveTo(toX(curve[0].soc_pct), padTop + plotH)
      for (const pt of curve) {
        ctx.lineTo(toX(pt.soc_pct), toY(pt.pack_kw))
      }
      ctx.lineTo(toX(curve[curve.length - 1].soc_pct), padTop + plotH)
      ctx.closePath()
      ctx.fillStyle = 'rgba(16, 185, 129, 0.12)'
      ctx.fill()

      // Grid intake dashed curve
      ctx.save()
      ctx.strokeStyle = '#38BDF8'
      ctx.lineWidth = 1.2
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      curve.forEach((pt, idx) => {
        const x = toX(pt.soc_pct)
        const y = toY(pt.grid_kw)
        if (idx === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
      ctx.restore()

      // Pack power solid curve
      ctx.strokeStyle = '#10B981'
      ctx.lineWidth = 2
      ctx.beginPath()
      curve.forEach((pt, idx) => {
        const x = toX(pt.soc_pct)
        const y = toY(pt.pack_kw)
        if (idx === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
    }

    // Live point marker
    const curX = toX(currentSocPct)
    const curY = toY(isCharging ? currentPackKw : 0)
    ctx.strokeStyle = '#222933'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(curX, padTop)
    ctx.lineTo(curX, padTop + plotH)
    ctx.stroke()

    ctx.fillStyle = isThrottled ? '#F59E0B' : isCharging ? '#10B981' : '#8B949E'
    ctx.beginPath()
    ctx.arc(curX, curY, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#0B0E11'
    ctx.lineWidth = 1.2
    ctx.stroke()

    ctx.restore()
  }, [curve, currentSocPct, currentPackKw, targetSocPct, isCharging, isThrottled])

  useEffect(() => {
    drawCurve()
  }, [drawCurve])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => drawCurve())
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawCurve])

  return <canvas ref={canvasRef} className="h-32 w-full border border-[#222933] block" />
}

export function ChargingLeftControlPanel({
  frame,
  profilesResp,
  vehicleLabel,
  onTogglePlug,
  onUpdateCharging,
}: {
  frame: TelemetryFrame | null
  profilesResp: ChargingProfilesResponse | null
  vehicleLabel: string
  onTogglePlug: (plugIn: boolean) => void
  onUpdateCharging: (patch: ChargingPatch) => void
}) {
  const charging = frame?.charging ?? profilesResp?.current
  const isCharging = charging?.is_charging ?? false
  const activeChargerId = charging?.charger_id ?? 'dc_highway_60kw'
  const targetSocPct = charging?.target_soc_pct ?? 80
  const solarDiscount = charging?.solar_hours_discount ?? false

  const profiles = profilesResp?.profiles ?? FALLBACK_CHARGERS
  const [selectedPrepSoc, setSelectedPrepSoc] = useState<number | null>(null)
  const [homeTariffInput, setHomeTariffInput] = useState<string>('7')
  const [dcTariffInput, setDcTariffInput] = useState<string>('19')

  const obcLimitKw = profilesResp?.vehicle_obc_kw ?? 7.2
  const dcPortLimitKw = profilesResp?.vehicle_dc_port_kw ?? 60.0

  return (
    <aside className="w-[280px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-3.5 border-r border-[#222933]">
      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <PlugZap className={`h-3.5 w-3.5 ${isCharging ? 'text-[#10B981]' : 'text-[#38BDF8]'}`} />
            <span>CHARGING BAY</span>
          </div>
          <span
            className="text-[10px] font-mono uppercase text-[#8B949E] truncate text-right"
            title={vehicleLabel}
          >
            {vehicleLabel}
          </span>
        </div>

        <ComplexControlCard
          active={isCharging}
          tone={isCharging ? 'emerald' : 'nominal'}
          labelPrefix={isCharging ? 'PLUGGED' : 'IDLE'}
          hint="Connects EVSE cable, ramps cooling fans, and bills power to battery."
        >
          <button
            type="button"
            onClick={() => onTogglePlug(!isCharging)}
            className={`w-full py-2 px-3 border text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
              isCharging
                ? 'border-[#10B981] bg-[#0E241C] text-[#10B981] hover:bg-[#132F24]'
                : 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8] hover:bg-[#1E2733]'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{isCharging ? 'UNPLUG CHARGER' : 'PLUG INTO CHARGER'}</span>
          </button>
        </ComplexControlCard>

        <div className="pt-2 border-t border-[#222933] space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono text-[#8B949E]">
            <span>SESSION SOC BENCHMARK PREP</span>
            <button
              type="button"
              onClick={() => onUpdateCharging({ reset_session: true })}
              className="flex items-center gap-1 text-[10px] text-[#38BDF8] hover:text-[#E6EDF3]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>BILL ₹0</span>
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {[10, 20, 50].map((socVal) => {
              const active = selectedPrepSoc === socVal
              return (
                <button
                  key={socVal}
                  type="button"
                  onClick={() => {
                    setSelectedPrepSoc(socVal)
                    onUpdateCharging({ soc_pct: socVal, reset_session: true })
                  }}
                  className={`py-1.5 text-[10px] font-mono border transition-colors ${
                    active
                      ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                      : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  SET {socVal}%
                </button>
              )
            })}
          </div>
          <SegmentedHintStrip
            options={SOC_PREP_HINTS}
            activeId={selectedPrepSoc ?? ''}
          />
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <span>CHARGER HARDWARE</span>
          <span className="tabular-nums text-[#E6EDF3]">
            OBC {obcLimitKw.toFixed(1)} | DC {dcPortLimitKw.toFixed(0)} kW
          </span>
        </div>

        <div className="space-y-2">
          {profiles.map((prof) => {
            const isSelected = prof.id === activeChargerId
            const vehicleMaxKw = prof.supply_type === 'AC' ? obcLimitKw : dcPortLimitKw
            const isCapped = prof.max_power_kw > vehicleMaxKw + 0.1
            const oneLiner = CHARGER_ONE_LINERS[prof.id] ?? prof.one_liner

            return (
              <ComplexControlCard
                key={prof.id}
                active={isSelected}
                tone={isSelected ? 'nominal' : 'nominal'}
                hint={oneLiner}
              >
                <button
                  type="button"
                  onClick={() => onUpdateCharging({ charger_id: prof.id })}
                  className={`w-full text-left border px-2.5 py-2 transition-colors ${
                    isSelected
                      ? 'border-[#38BDF8] bg-[#171C24]'
                      : 'border-[#222933] bg-[#0B0E11] hover:border-[#374151]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#E6EDF3] truncate">
                      {prof.label}
                    </span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 text-[9px] font-mono uppercase border ${
                        prof.supply_type === 'DC'
                          ? 'border-[#F59E0B] text-[#F59E0B] bg-[#1E160D]'
                          : 'border-[#38BDF8] text-[#38BDF8] bg-[#0F1B24]'
                      }`}
                    >
                      {prof.supply_type}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-mono tabular-nums text-[#8B949E]">
                    <span>Stall {prof.max_power_kw.toFixed(1)} kW</span>
                    <span className={isCapped ? 'text-[#F59E0B]' : 'text-[#9FB0C3]'}>
                      {isCapped
                        ? `Car cap ${vehicleMaxKw.toFixed(1)} kW`
                        : `Peak ${vehicleMaxKw.toFixed(1)} kW`}
                    </span>
                  </div>
                </button>
              </ComplexControlCard>
            )
          })}
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
            <span className="text-[#8B949E]">TARGET STOP SOC</span>
            <span className="text-[#E6EDF3] tabular-nums">{targetSocPct.toFixed(0)}%</span>
          </div>
          <input
            id="charging-target-soc"
            name="target_soc_pct"
            aria-label="Target Stop SoC Percentage"
            type="range"
            min={20}
            max={100}
            step={5}
            value={targetSocPct}
            onChange={(e) => onUpdateCharging({ target_soc_pct: Number(e.target.value) })}
            className="w-full accent-[#38BDF8] cursor-pointer"
          />
          <ToggleHint
            active={isCharging}
            hint="Stops charging automatically at target % to protect daily cell health."
          />
        </div>

        <div className="pt-2 border-t border-[#222933] space-y-2.5">
          <ComplexControlCard
            active={solarDiscount}
            tone="emerald"
            labelPrefix="SOLAR"
            hint="Applies 20% 9 AM to 4 PM daytime solar tariff discount."
          >
            <button
              type="button"
              onClick={() => onUpdateCharging({ solar_hours_discount: !solarDiscount })}
              className={`w-full px-2.5 py-2 border text-[11px] font-mono uppercase tracking-wider flex items-center justify-between transition-colors ${
                solarDiscount
                  ? 'border-[#10B981] bg-[#0E241C] text-[#10B981]'
                  : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Sun className="h-3.5 w-3.5" />
                <span>9 AM–4 PM Solar Discount</span>
              </span>
              <span>{solarDiscount ? '-20%' : 'OFF'}</span>
            </button>
          </ComplexControlCard>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 block">
              <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
                Home AC (₹/kWh)
              </span>
              <input
                id="charging-home-tariff"
                name="home_tariff_inr_kwh"
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={homeTariffInput}
                onChange={(e) => {
                  setHomeTariffInput(e.target.value)
                  const parsed = Number(e.target.value)
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    onUpdateCharging({ home_tariff_inr_kwh: parsed })
                  }
                }}
                className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
                Public DC (₹/kWh)
              </span>
              <input
                id="charging-dc-tariff"
                name="public_dc_tariff_inr_kwh"
                type="number"
                min={5}
                max={50}
                step={0.5}
                value={dcTariffInput}
                onChange={(e) => {
                  setDcTariffInput(e.target.value)
                  const parsed = Number(e.target.value)
                  if (Number.isFinite(parsed) && parsed >= 5) {
                    onUpdateCharging({ public_dc_tariff_inr_kwh: parsed })
                  }
                }}
                className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
              />
            </label>
          </div>
        </div>
      </section>
    </aside>
  )
}

export function ChargingRightTelemetryPanel({
  frame,
  profilesResp,
  onNavigateTab,
}: {
  frame: TelemetryFrame | null
  profilesResp: ChargingProfilesResponse | null
  onNavigateTab: (tab: WorkbenchTab) => void
}) {
  const charging = frame?.charging ?? profilesResp?.current
  const socPct = Math.min(Math.max(frame?.soc_pct ?? 85, 0), 100)
  const packV = frame?.pack_voltage_v ?? 350
  const isCharging = charging?.is_charging ?? false
  const gridKw = charging?.grid_power_kw ?? 0
  const packKw = charging?.pack_charge_power_kw ?? 0
  const targetSoc = charging?.target_soc_pct ?? 80
  const eta80 = charging?.eta_80_min ?? 0
  const eta100 = charging?.eta_100_min ?? 0
  const pinTempC = charging?.ccs2_pin_temp_c ?? frame?.environment.ambient_temp_c ?? 25
  const isThrottled = charging?.thermal_throttling ?? false
  const throttleReason = charging?.throttle_reason ?? ''
  const energyKwh = charging?.energy_delivered_kwh ?? 0
  const billInr = charging?.session_cost_inr ?? 0
  const baseTariff = charging?.base_tariff_inr_kwh ?? 19
  const gstPct = charging?.gst_pct ?? 18
  const effTariff = charging?.effective_tariff_inr_kwh ?? 22.42
  const elapsedChargeS = charging?.elapsed_charge_s ?? 0

  const obcPart = frame?.parts.find((p) => p.part_id === 'obc_charger')
  const coolingPart = frame?.parts.find((p) => p.part_id === 'cooling_loop')
  const obcTempC = obcPart?.temp_c ?? frame?.environment.ambient_temp_c ?? 25
  const pumpDutyPct = coolingPart?.metrics?.pump_duty_pct ?? 25

  let maxModTempC = 25
  if (frame && frame.modules.length > 0) {
    maxModTempC = Math.max(...frame.modules.map((m) => m.temp_c))
  }

  const curvePoints = profilesResp?.cc_cv_curve ?? []
  const phaseLabel = !isCharging
    ? 'UNPLUGGED'
    : socPct >= targetSoc - 0.1
      ? 'TARGET REACHED'
      : socPct >= 75
        ? 'CV TAPER'
        : 'CC FAST'

  const pinColor =
    pinTempC >= 68 ? '#EF4444' : pinTempC >= 52 ? '#F59E0B' : '#38BDF8'

  return (
    <aside className="w-[340px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-3.5 border-l border-[#222933]">
      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <BatteryCharging className="h-3.5 w-3.5 text-[#10B981]" />
            <span>LIVE CHARGE INTAKE</span>
          </div>
          <span
            className={`px-1.5 py-0.5 text-[9px] font-mono uppercase border ${
              isThrottled
                ? 'border-[#F59E0B] text-[#F59E0B] bg-[#1E160D]'
                : isCharging
                  ? 'border-[#10B981] text-[#10B981] bg-[#0E241C]'
                  : 'border-[#222933] text-[#8B949E] bg-[#0B0E11]'
            }`}
          >
            {phaseLabel}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2">
            <div className="text-[9px] font-mono uppercase text-[#8B949E]">GRID POWER</div>
            <div className="text-base font-mono font-semibold tabular-nums text-[#38BDF8]">
              {gridKw.toFixed(1)} <span className="text-[10px] font-normal">kW</span>
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2">
            <div className="text-[9px] font-mono uppercase text-[#8B949E]">PACK NET</div>
            <div className="text-base font-mono font-semibold tabular-nums text-[#10B981]">
              {packKw.toFixed(1)} <span className="text-[10px] font-normal">kW</span>
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2">
            <div className="text-[9px] font-mono uppercase text-[#8B949E]">BUS / SOC</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-[#E6EDF3]">
              {socPct.toFixed(1)}%
            </div>
            <div className="text-[9px] font-mono tabular-nums text-[#8B949E]">
              {packV.toFixed(0)} V
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[10px] font-mono text-[#8B949E]">
            <span>Pack Fill Progress</span>
            <span className="tabular-nums text-[#E6EDF3]">
              {socPct.toFixed(1)}% / {targetSoc.toFixed(0)}% Stop
            </span>
          </div>
          <div className="relative h-2 w-full bg-[#0B0E11] border border-[#222933]">
            <div
              className="h-full bg-[#10B981] transition-[width] duration-150"
              style={{ width: `${socPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#F59E0B]"
              style={{ left: `${Math.min(Math.max(targetSoc, 0), 100)}%` }}
            />
          </div>
        </div>

        {isThrottled && (
          <div className="border border-[#F59E0B] bg-[#1E160D] px-2.5 py-2 flex items-start gap-2">
            <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
            <div className="text-[10px] font-mono text-[#FCD34D] leading-snug">
              <div className="font-semibold uppercase">THERMAL THROTTLING ACTIVE</div>
              <div>{throttleReason || 'High pin or cell temperature tapering charge rate.'}</div>
            </div>
          </div>
        )}
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <span>CC-CV POWER TAPER (10–100%)</span>
          <span className="text-[#10B981]">PACK vs GRID</span>
        </div>
        <CcCvCurveCanvas
          curve={curvePoints}
          currentSocPct={socPct}
          currentPackKw={packKw}
          targetSocPct={targetSoc}
          isCharging={isCharging}
          isThrottled={isThrottled}
        />
        <div className="flex items-center justify-between text-[9px] font-mono text-[#8B949E]">
          <span>Dashed Cyan: Grid kW</span>
          <span>Solid Green: Pack kW</span>
          <span className="text-[#F59E0B]">Amber Line: Stop</span>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <Timer className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span>TIME ESTIMATES & SESSION ENERGY</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2">
            <div className="text-[9px] font-mono uppercase text-[#8B949E]">ETA TO 80%</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-[#E6EDF3]">
              {formatDurationMin(eta80)}
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2">
            <div className="text-[9px] font-mono uppercase text-[#8B949E]">ETA TO 100%</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-[#E6EDF3]">
              {formatDurationMin(eta100)}
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2">
            <div className="text-[9px] font-mono uppercase text-[#8B949E]">DELIVERED</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-[#38BDF8]">
              {energyKwh.toFixed(2)} kWh
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2">
            <div className="text-[9px] font-mono uppercase text-[#8B949E]">SESSION TIME</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-[#E6EDF3]">
              {formatChargeClock(elapsedChargeS)}
            </div>
          </div>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <Flame className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>CONNECTOR & THERMAL LOOP</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('parts')}
            className="text-[10px] font-mono text-[#38BDF8] hover:text-[#E6EDF3]"
          >
            Parts Tree
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px] font-mono tabular-nums">
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
            <div className="text-[#8B949E] text-[9px] uppercase">CCS2 PIN TEMP</div>
            <div className="text-sm font-semibold" style={{ color: pinColor }}>
              {pinTempC.toFixed(1)} °C
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
            <div className="text-[#8B949E] text-[9px] uppercase">PUMP / FAN DUTY</div>
            <div className="text-sm font-semibold text-[#38BDF8]">
              {pumpDutyPct.toFixed(0)} %
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
            <div className="text-[#8B949E] text-[9px] uppercase">MAX CELL TEMP</div>
            <div className="text-sm font-semibold text-[#E6EDF3]">
              {maxModTempC.toFixed(1)} °C
            </div>
          </div>
          <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
            <div className="text-[#8B949E] text-[9px] uppercase">OBC / INLET</div>
            <div className="text-sm font-semibold text-[#E6EDF3]">
              {obcTempC.toFixed(1)} °C
            </div>
          </div>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <IndianRupee className="h-3.5 w-3.5 text-[#10B981]" />
            <span>CHARGING BILL (INR)</span>
          </div>
          {charging?.solar_hours_discount && (
            <span className="px-1.5 py-0.5 text-[9px] font-mono uppercase border border-[#10B981] text-[#10B981] bg-[#0E241C]">
              SOLAR -20%
            </span>
          )}
        </div>

        <div className="flex items-baseline justify-between border border-[#222933] bg-[#0B0E11] px-3 py-2">
          <span className="text-[10px] font-mono uppercase text-[#8B949E]">SESSION TOTAL</span>
          <span className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF3]">
            ₹ {billInr.toFixed(2)}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums text-[#8B949E]">
          <div>
            <div className="text-[9px] uppercase">BASE</div>
            <div className="text-[#E6EDF3]">₹{baseTariff.toFixed(1)}</div>
          </div>
          <div>
            <div className="text-[9px] uppercase">GST</div>
            <div className="text-[#E6EDF3]">{gstPct.toFixed(0)}%</div>
          </div>
          <div>
            <div className="text-[9px] uppercase">EFFECTIVE</div>
            <div className="text-[#10B981]">₹{effTariff.toFixed(2)}/u</div>
          </div>
        </div>
      </section>
    </aside>
  )
}
