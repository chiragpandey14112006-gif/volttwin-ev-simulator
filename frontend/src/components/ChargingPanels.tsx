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
import { CaeSectionHeader, CaeStatusBadge, CaeTactileSwitch } from './CaeControls'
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
  { id: 10, label: 'Prep 10%', hint: 'Sets SoC to 10% and clears bill to benchmark fast-charge runs.' },
  { id: 20, label: 'Prep 20%', hint: 'Sets SoC to 20% and clears bill for commuter charge timing.' },
  { id: 50, label: 'Prep 50%', hint: 'Jumps directly to 50% SoC to observe late-stage CV taper.' },
]

function formatDurationMin(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0 min'
  if (minutes < 59.95) return `${minutes.toFixed(1)}m`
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
    ctx.fillStyle = '#080a0d'
    ctx.fillRect(0, 0, width, height)

    const padLeft = 30
    const padRight = 8
    const padTop = 12
    const padBottom = 16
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

    ctx.strokeStyle = '#181c24'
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
      ctx.fillStyle = '#5f6878'
      ctx.font = '8px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`${socTick}%`, x, height - 4)
    }

    ctx.fillStyle = '#5f6878'
    ctx.font = '8px ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${Math.round(maxKw)}k`, padLeft - 3, padTop + 6)
    ctx.fillText(`${Math.round(maxKw * 0.5)}`, padLeft - 3, padTop + plotH * 0.5 + 3)
    ctx.fillText('0', padLeft - 3, padTop + plotH + 2)

    const tx = toX(targetSocPct)
    ctx.save()
    ctx.strokeStyle = '#e59a2b'
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(tx, padTop)
    ctx.lineTo(tx, padTop + plotH)
    ctx.stroke()
    ctx.restore()

    if (curve.length >= 2) {
      ctx.beginPath()
      ctx.moveTo(toX(curve[0].soc_pct), padTop + plotH)
      for (const pt of curve) {
        ctx.lineTo(toX(pt.soc_pct), toY(pt.pack_kw))
      }
      ctx.lineTo(toX(curve[curve.length - 1].soc_pct), padTop + plotH)
      ctx.closePath()
      ctx.fillStyle = 'rgba(16, 185, 129, 0.12)'
      ctx.fill()

      ctx.save()
      ctx.strokeStyle = '#38bdf8'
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

      ctx.strokeStyle = '#10b981'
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

    const curX = toX(currentSocPct)
    const curY = toY(isCharging ? currentPackKw : 0)
    ctx.strokeStyle = '#222834'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(curX, padTop)
    ctx.lineTo(curX, padTop + plotH)
    ctx.stroke()

    ctx.fillStyle = isThrottled ? '#e59a2b' : isCharging ? '#10b981' : '#8c96a6'
    ctx.beginPath()
    ctx.arc(curX, curY, 3.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#080a0d'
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

  return (
    <canvas
      ref={canvasRef}
      className="h-28 w-full border border-[var(--cae-border-hairline)] block"
    />
  )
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
    <div className="p-3.5 space-y-3">
      <section className="cae-panel p-3.5 space-y-2.5">
        <CaeSectionHeader
          icon={PlugZap}
          title="CHARGING BAY"
          tone={isCharging ? 'emerald' : 'cyan'}
          right={
            <span
              className="text-[9px] cae-telemetry uppercase text-[var(--cae-text-secondary)] truncate max-w-[125px]"
              title={vehicleLabel}
            >
              {vehicleLabel}
            </span>
          }
        />

        <ComplexControlCard
          active={isCharging}
          tone={isCharging ? 'emerald' : 'nominal'}
          labelPrefix={isCharging ? 'PLUGGED' : 'IDLE'}
          hint="Connects EVSE cable, ramps cooling fans, and bills power to battery."
        >
          <button
            type="button"
            data-active={isCharging ? 'true' : 'false'}
            data-tone="cyan"
            onClick={() => onTogglePlug(!isCharging)}
            className="cae-detent w-full h-8 px-2.5 gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider"
            style={{
              color: isCharging ? '#10b981' : 'var(--cae-accent-cyan)',
              borderColor: isCharging
                ? 'rgba(16, 185, 129, 0.55)'
                : 'var(--cae-accent-cyan-border)',
            }}
          >
            <Zap className="h-3.5 w-3.5 shrink-0" />
            <span>{isCharging ? 'UNPLUG CHARGER' : 'PLUG INTO CHARGER'}</span>
          </button>
        </ComplexControlCard>

        <div className="pt-2 border-t border-[var(--cae-border-hairline)] space-y-1.5">
          <div className="flex items-center justify-between text-[9px] cae-status text-[var(--cae-text-secondary)]">
            <span>SOC PREP</span>
            <button
              type="button"
              onClick={() => onUpdateCharging({ reset_session: true })}
              className="flex items-center gap-1 text-[9px] cae-telemetry text-[var(--cae-accent-cyan)] hover:underline"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>BILL ₹0</span>
            </button>
          </div>
          <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)] p-0.5 gap-0.5">
            {[10, 20, 50].map((socVal) => {
              const active = selectedPrepSoc === socVal
              return (
                <button
                  key={socVal}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => {
                    setSelectedPrepSoc(socVal)
                    onUpdateCharging({ soc_pct: socVal, reset_session: true })
                  }}
                  className="cae-detent cae-detent-segment h-6 text-[9px] cae-telemetry"
                >
                  {socVal}%
                </button>
              )
            })}
          </div>
          <SegmentedHintStrip options={SOC_PREP_HINTS} activeId={selectedPrepSoc ?? ''} />
        </div>
      </section>

      <section className="cae-panel p-3.5 space-y-2.5">
        <CaeSectionHeader
          title="EVSE HARDWARE"
          right={
            <span className="text-[9px] cae-telemetry text-[var(--cae-text-primary)] shrink-0">
              OBC {obcLimitKw.toFixed(1)} · DC {dcPortLimitKw.toFixed(0)}kW
            </span>
          }
        />

        <div className="space-y-1.5">
          {profiles.map((prof) => {
            const isSelected = prof.id === activeChargerId
            const vehicleMaxKw = prof.supply_type === 'AC' ? obcLimitKw : dcPortLimitKw
            const isCapped = prof.max_power_kw > vehicleMaxKw + 0.1
            const oneLiner = CHARGER_ONE_LINERS[prof.id] ?? prof.one_liner

            return (
              <ComplexControlCard key={prof.id} active={isSelected} tone="nominal" hint={oneLiner}>
                <button
                  type="button"
                  data-active={isSelected ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => onUpdateCharging({ charger_id: prof.id })}
                  className="cae-detent w-full p-2 flex-col items-stretch text-left"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] cae-status font-semibold text-[var(--cae-text-primary)] truncate">
                      {prof.label}
                    </span>
                    <CaeStatusBadge
                      label={prof.supply_type}
                      tone={prof.supply_type === 'DC' ? 'amber' : 'cyan'}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
                    <span>Stall {prof.max_power_kw.toFixed(1)}kW</span>
                    <span
                      style={{
                        color: isCapped
                          ? 'var(--cae-accent-amber)'
                          : 'var(--cae-text-primary)',
                      }}
                    >
                      {isCapped
                        ? `Cap ${vehicleMaxKw.toFixed(1)}kW`
                        : `Max ${vehicleMaxKw.toFixed(1)}kW`}
                    </span>
                  </div>
                </button>
              </ComplexControlCard>
            )
          })}
        </div>
      </section>

      <section className="cae-panel p-3.5 space-y-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[9px] cae-status uppercase tracking-wider">
            <span className="text-[var(--cae-text-secondary)] truncate">TARGET STOP SOC</span>
            <span className="cae-telemetry text-[var(--cae-text-primary)] font-semibold shrink-0">
              {targetSocPct.toFixed(0)}%
            </span>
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
            className="cae-slider w-full"
          />
          <ToggleHint
            active={isCharging}
            hint="Stops charging automatically at target % to protect daily cell health."
          />
        </div>

        <div className="pt-2 border-t border-[var(--cae-border-hairline)] space-y-2">
          <ComplexControlCard
            active={solarDiscount}
            tone="emerald"
            labelPrefix="SOLAR"
            hint="Applies 20% 9 AM to 4 PM daytime solar tariff discount."
          >
            <div
              onClick={() => onUpdateCharging({ solar_hours_discount: !solarDiscount })}
              className="w-full px-2 py-1.5 border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] hover:bg-[var(--cae-bg-hover)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-1.5 text-[9px] cae-status uppercase text-[var(--cae-text-primary)] min-w-0 truncate">
                <Sun
                  className="h-3 w-3 shrink-0"
                  style={{
                    color: solarDiscount ? '#10b981' : 'var(--cae-text-secondary)',
                  }}
                />
                <span className="truncate">Solar Tariff (-20%)</span>
              </span>
              <CaeTactileSwitch
                checked={solarDiscount}
                tone="cyan"
                ariaLabel="Toggle Solar Tariff Discount"
                stopPropagation
                onToggle={() => onUpdateCharging({ solar_hours_discount: !solarDiscount })}
              />
            </div>
          </ComplexControlCard>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5 block">
              <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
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
                className="w-full border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] px-2 py-1 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
              />
            </label>
            <label className="space-y-0.5 block">
              <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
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
                className="w-full border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] px-2 py-1 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
              />
            </label>
          </div>
        </div>
      </section>
    </div>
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
      ? 'TARGET MET'
      : socPct >= 75
        ? 'CV TAPER'
        : 'CC FAST'

  const pinColor =
    pinTempC >= 68
      ? 'var(--cae-accent-crimson)'
      : pinTempC >= 52
        ? 'var(--cae-accent-amber)'
        : 'var(--cae-accent-cyan)'

  return (
    <div className="p-3.5 space-y-3">
      <section className="cae-panel p-3.5 space-y-2.5">
        <CaeSectionHeader
          icon={BatteryCharging}
          title="LIVE CHARGE INTAKE"
          tone={isCharging ? 'emerald' : 'cyan'}
          right={
            <CaeStatusBadge
              label={phaseLabel}
              tone={isThrottled ? 'amber' : isCharging ? 'emerald' : 'muted'}
            />
          }
        />

        <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] divide-x divide-[var(--cae-border-subtle)] cae-telemetry">
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">GRID</div>
            <div className="text-sm font-semibold text-[var(--cae-accent-cyan)] mt-0.5">
              {gridKw.toFixed(1)}
              <span className="text-[9px] font-normal">kW</span>
            </div>
          </div>
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">PACK NET</div>
            <div className="text-sm font-semibold text-[#10b981] mt-0.5">
              {packKw.toFixed(1)}
              <span className="text-[9px] font-normal">kW</span>
            </div>
          </div>
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">SOC · BUS</div>
            <div className="text-xs font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {socPct.toFixed(1)}%
            </div>
            <div className="text-[8px] text-[var(--cae-text-muted)]">{packV.toFixed(0)}V</div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
            <span>Pack Fill Progress</span>
            <span className="text-[var(--cae-text-primary)]">
              {socPct.toFixed(1)}% / {targetSoc.toFixed(0)}% Stop
            </span>
          </div>
          <div className="relative h-2 w-full bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)]">
            <div
              className="h-full bg-[#10b981] transition-[width] duration-150"
              style={{ width: `${socPct}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[var(--cae-accent-amber)]"
              style={{ left: `${Math.min(Math.max(targetSoc, 0), 100)}%` }}
            />
          </div>
        </div>

        {isThrottled && (
          <div className="border border-[var(--cae-accent-amber-border)] bg-[var(--cae-accent-amber-bg)] px-2 py-1.5 flex items-start gap-1.5">
            <AlertTriangle className="h-3 w-3 text-[var(--cae-accent-amber)] shrink-0 mt-0.5" />
            <div className="text-[9px] cae-telemetry text-[var(--cae-text-primary)] leading-snug">
              <div className="font-semibold uppercase text-[var(--cae-accent-amber)]">
                THERMAL THROTTLING
              </div>
              <div>{throttleReason || 'High pin/cell temperature tapering rate.'}</div>
            </div>
          </div>
        )}
      </section>

      <section className="cae-panel p-3.5 space-y-2">
        <CaeSectionHeader
          title="CC-CV POWER TAPER"
          right={<span className="text-[8px] cae-telemetry text-[#10b981] shrink-0">PACK vs GRID</span>}
        />
        <CcCvCurveCanvas
          curve={curvePoints}
          currentSocPct={socPct}
          currentPackKw={packKw}
          targetSocPct={targetSoc}
          isCharging={isCharging}
          isThrottled={isThrottled}
        />
        <div className="flex items-center justify-between text-[8px] cae-telemetry text-[var(--cae-text-muted)]">
          <span>Cyan: Grid kW</span>
          <span>Green: Pack kW</span>
          <span className="text-[var(--cae-accent-amber)]">Amber: Stop</span>
        </div>
      </section>

      <section className="cae-panel p-3.5 space-y-2.5">
        <CaeSectionHeader icon={Timer} title="ETA & SESSION ENERGY" />
        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] cae-telemetry">
          <div className="p-2 min-w-0 border-b border-r border-[var(--cae-border-subtle)]">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">ETA TO 80%</div>
            <div className="text-xs font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {formatDurationMin(eta80)}
            </div>
          </div>
          <div className="p-2 min-w-0 border-b border-[var(--cae-border-subtle)]">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">ETA TO 100%</div>
            <div className="text-xs font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {formatDurationMin(eta100)}
            </div>
          </div>
          <div className="p-2 min-w-0 border-r border-[var(--cae-border-subtle)]">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">DELIVERED</div>
            <div className="text-xs font-semibold text-[var(--cae-accent-cyan)] mt-0.5">
              {energyKwh.toFixed(2)} kWh
            </div>
          </div>
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">ELAPSED</div>
            <div className="text-xs font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {formatChargeClock(elapsedChargeS)}
            </div>
          </div>
        </div>
      </section>

      <section className="cae-panel p-3.5 space-y-2.5">
        <CaeSectionHeader
          icon={Flame}
          title="THERMAL HARDWARE"
          tone="amber"
          right={
            <button
              type="button"
              onClick={() => onNavigateTab('parts')}
              className="text-[9px] cae-status text-[var(--cae-accent-cyan)] hover:underline shrink-0"
            >
              Parts Tree
            </button>
          }
        />

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] cae-telemetry">
          <div className="p-2 min-w-0 border-b border-r border-[var(--cae-border-subtle)]">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">CCS2 PIN</div>
            <div className="text-xs font-semibold mt-0.5" style={{ color: pinColor }}>
              {pinTempC.toFixed(1)} °C
            </div>
          </div>
          <div className="p-2 min-w-0 border-b border-[var(--cae-border-subtle)]">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">PUMP DUTY</div>
            <div className="text-xs font-semibold text-[var(--cae-accent-cyan)] mt-0.5">
              {pumpDutyPct.toFixed(0)} %
            </div>
          </div>
          <div className="p-2 min-w-0 border-r border-[var(--cae-border-subtle)]">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">MAX CELL</div>
            <div className="text-xs font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {maxModTempC.toFixed(1)} °C
            </div>
          </div>
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">OBC INLET</div>
            <div className="text-xs font-semibold text-[var(--cae-text-primary)] mt-0.5">
              {obcTempC.toFixed(1)} °C
            </div>
          </div>
        </div>
      </section>

      <section className="cae-panel p-3.5 space-y-2.5">
        <CaeSectionHeader
          icon={IndianRupee}
          title="CHARGING BILL (INR)"
          tone="emerald"
          right={
            charging?.solar_hours_discount ? (
              <CaeStatusBadge label="SOLAR -20%" tone="emerald" />
            ) : undefined
          }
        />

        <div className="cae-well px-2.5 py-2 flex items-baseline justify-between gap-2">
          <span className="text-[9px] cae-status uppercase text-[var(--cae-text-muted)] truncate">
            SESSION TOTAL
          </span>
          <span className="text-base cae-telemetry font-semibold text-[var(--cae-text-primary)] shrink-0">
            ₹ {billInr.toFixed(2)}
          </span>
        </div>

        <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] divide-x divide-[var(--cae-border-subtle)] text-[9px] cae-telemetry">
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">BASE</div>
            <div className="text-[var(--cae-text-primary)] truncate">₹{baseTariff.toFixed(1)}</div>
          </div>
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">GST</div>
            <div className="text-[var(--cae-text-primary)] truncate">{gstPct.toFixed(0)}%</div>
          </div>
          <div className="p-2 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">NET RATE</div>
            <div className="text-[#10b981] truncate">₹{effTariff.toFixed(2)}/u</div>
          </div>
        </div>
      </section>
    </div>
  )
}
