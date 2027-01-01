import { useCallback, useEffect, useRef } from 'react'
import {
  BatteryCharging,
  CalendarClock,
  IndianRupee,
  Leaf,
  RefreshCw,
  Sun,
  Wrench,
} from 'lucide-react'
import type {
  ClimateZoneId,
  TcoCalculationRequest,
  TcoCalculationResponse,
} from '../types/telemetry'
import { CaeSectionHeader, CaeStatusBadge, CaeTactileSwitch } from './CaeControls'
import { CAE_STATUS_COLORS } from './caeTokens'
import {
  ComplexControlCard,
  SegmentedHintStrip,
  type SegmentedHintOption,
  ToggleHint,
} from './ToggleHint'

const CHEMISTRY_HINTS: readonly SegmentedHintOption[] = [
  { id: 'lfp', label: 'LFP', hint: 'Longer cycle life and slower calendar fade in hot Indian climates.' },
  { id: 'nmc', label: 'NMC', hint: 'Higher energy density but ages faster under heat and frequent DC fast-charging.' },
]

const CLIMATE_OPTIONS: ReadonlyArray<{ id: ClimateZoneId; label: string }> = [
  { id: 'mild', label: 'Mild 23°C' },
  { id: 'hot_indian_summer', label: 'Summer 34°C' },
  { id: 'himalayan_winter', label: 'Winter 12°C' },
]

const CLIMATE_HINTS: readonly SegmentedHintOption[] = [
  { id: 'mild', label: 'Mild 23°C', hint: 'Moderate Bengaluru-like temperatures minimize Arrhenius battery SEI aging.' },
  { id: 'hot_indian_summer', label: 'Summer 34°C', hint: 'Warm Indian plains accelerate calendar degradation unless parked shaded.' },
  { id: 'himalayan_winter', label: 'Winter 12°C', hint: 'Sub-zero cold spells slightly raise cycle plating fatigue during fast charges.' },
]

function formatInrLakhs(rupees: number): string {
  return `₹ ${(rupees / 100_000).toFixed(2)} L`
}

function SohCurveCanvas({ response }: { response: TcoCalculationResponse | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const drawChart = useCallback(() => {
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
    ctx.fillStyle = '#0c0e11'
    ctx.fillRect(0, 0, width, height)

    const padLeft = 38
    const padRight = 14
    const padTop = 18
    const padBottom = 24
    const plotW = Math.max(10, width - padLeft - padRight)
    const plotH = Math.max(10, height - padTop - padBottom)

    const minY = 65
    const maxY = 102
    const toX = (year: number) => padLeft + (year / 5) * plotW
    const toY = (soh: number) =>
      padTop + plotH - ((Math.min(Math.max(soh, minY), maxY) - minY) / (maxY - minY)) * plotH

    ctx.strokeStyle = '#20252d'
    ctx.lineWidth = 1
    for (const tickY of [70, 80, 90, 100]) {
      const y = toY(tickY)
      ctx.beginPath()
      ctx.moveTo(padLeft, y)
      ctx.lineTo(padLeft + plotW, y)
      ctx.stroke()
      ctx.fillStyle = '#667085'
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'right'
      ctx.fillText(`${tickY}%`, padLeft - 5, y + 3)
    }

    for (let yr = 0; yr <= 5; yr++) {
      const x = toX(yr)
      ctx.beginPath()
      ctx.moveTo(x, padTop)
      ctx.lineTo(x, padTop + plotH)
      ctx.stroke()
      ctx.fillStyle = '#667085'
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`Y${yr}`, x, height - 6)
    }

    const wY = toY(70)
    ctx.save()
    ctx.strokeStyle = CAE_STATUS_COLORS.fault.hex
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(padLeft, wY)
    ctx.lineTo(padLeft + plotW, wY)
    ctx.stroke()
    ctx.fillStyle = CAE_STATUS_COLORS.fault.hex
    ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.fillText('70% WARRANTY FLOOR', padLeft + 6, wY - 4)
    ctx.restore()

    const points = response?.soh_curve ?? []
    if (points.length >= 2) {
      ctx.beginPath()
      ctx.moveTo(toX(points[0].year), toY(minY))
      for (const pt of points) {
        ctx.lineTo(toX(pt.year), toY(pt.soh_pct))
      }
      ctx.lineTo(toX(points[points.length - 1].year), toY(minY))
      ctx.closePath()
      ctx.fillStyle = CAE_STATUS_COLORS.nominal.bg
      ctx.fill()

      ctx.strokeStyle = CAE_STATUS_COLORS.nominal.hex
      ctx.lineWidth = 1.8
      ctx.beginPath()
      points.forEach((pt, idx) => {
        const x = toX(pt.year)
        const y = toY(pt.soh_pct)
        if (idx === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()

      points.forEach((pt, idx) => {
        const x = toX(pt.year)
        const y = toY(pt.soh_pct)
        ctx.fillStyle = CAE_STATUS_COLORS.nominal.hex
        ctx.beginPath()
        ctx.arc(x, y, 3.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#0c0e11'
        ctx.lineWidth = 1.2
        ctx.stroke()

        if (idx === 1 || idx === 3 || idx === 5) {
          ctx.fillStyle = '#e4e7ec'
          ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
          ctx.textAlign = idx === 5 ? 'right' : 'center'
          ctx.fillText(`${pt.soh_pct.toFixed(1)}%`, x, y - 7)
        }
      })
    }

    ctx.restore()
  }, [response])

  useEffect(() => {
    drawChart()
  }, [drawChart])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => drawChart())
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawChart])

  return (
    <canvas
      ref={canvasRef}
      className="h-44 w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] block"
    />
  )
}

function CumulativeTcoCanvas({
  request,
  response,
}: {
  request: TcoCalculationRequest
  response: TcoCalculationResponse | null
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const drawChart = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !response) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 4 || rect.height <= 4) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.round(rect.width)
    const height = Math.round(rect.height)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const evBase = request.ev_price_inr_lakhs * 100_000
    const iceBase = request.ice_comparable_price_inr_lakhs * 100_000
    const annualKm = response.annual_km
    const evAnnualRun =
      annualKm * response.ev_running_cost_inr_per_km +
      (request.include_maintenance_savings ? annualKm * 0.35 : 0)
    const iceAnnualRun =
      annualKm * response.petrol_running_cost_inr_per_km +
      (request.include_maintenance_savings ? annualKm * 1.15 : 0)

    const evPoints = [0, 1, 2, 3, 4, 5].map((y) => (evBase + y * evAnnualRun) / 100_000)
    const icePoints = [0, 1, 2, 3, 4, 5].map((y) => (iceBase + y * iceAnnualRun) / 100_000)

    const minL = Math.floor(Math.min(...evPoints, ...icePoints) * 0.92)
    const maxL = Math.ceil(Math.max(...evPoints, ...icePoints) * 1.06)
    const spanL = Math.max(maxL - minL, 1)

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.fillStyle = '#0c0e11'
    ctx.fillRect(0, 0, width, height)

    const padLeft = 42
    const padRight = 14
    const padTop = 18
    const padBottom = 24
    const plotW = Math.max(10, width - padLeft - padRight)
    const plotH = Math.max(10, height - padTop - padBottom)

    const toX = (yr: number) => padLeft + (yr / 5) * plotW
    const toY = (lakhs: number) => padTop + plotH - ((lakhs - minL) / spanL) * plotH

    ctx.strokeStyle = '#20252d'
    ctx.lineWidth = 1
    for (const frac of [0, 0.33, 0.67, 1.0]) {
      const val = minL + frac * spanL
      const y = toY(val)
      ctx.beginPath()
      ctx.moveTo(padLeft, y)
      ctx.lineTo(padLeft + plotW, y)
      ctx.stroke()
      ctx.fillStyle = '#667085'
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'right'
      ctx.fillText(`₹${val.toFixed(0)}L`, padLeft - 5, y + 3)
    }

    for (let yr = 0; yr <= 5; yr++) {
      const x = toX(yr)
      ctx.beginPath()
      ctx.moveTo(x, padTop)
      ctx.lineTo(x, padTop + plotH)
      ctx.stroke()
      ctx.fillStyle = '#667085'
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`Y${yr}`, x, height - 6)
    }

    ctx.strokeStyle = CAE_STATUS_COLORS.caution.hex
    ctx.lineWidth = 1.8
    ctx.beginPath()
    icePoints.forEach((val, idx) => {
      const x = toX(idx)
      const y = toY(val)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()

    ctx.strokeStyle = CAE_STATUS_COLORS.primary.hex
    ctx.lineWidth = 1.8
    ctx.beginPath()
    evPoints.forEach((val, idx) => {
      const x = toX(idx)
      const y = toY(val)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()

    if (
      response.breakeven_months !== null &&
      response.breakeven_months > 0 &&
      response.breakeven_months <= 60
    ) {
      const beYr = response.breakeven_months / 12
      const beX = toX(beYr)
      const beVal = (evBase + beYr * evAnnualRun) / 100_000
      const beY = toY(beVal)
      ctx.strokeStyle = CAE_STATUS_COLORS.nominal.hex
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.moveTo(beX, padTop)
      ctx.lineTo(beX, padTop + plotH)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = CAE_STATUS_COLORS.nominal.hex
      ctx.beginPath()
      ctx.arc(beX, beY, 3.8, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = '9px "JetBrains Mono", ui-monospace, monospace'
      ctx.textAlign = beYr > 3.5 ? 'right' : 'left'
      ctx.fillText(
        `BREAKEVEN M${Math.round(response.breakeven_months)}`,
        beX + (beYr > 3.5 ? -6 : 6),
        beY - 6,
      )
    }

    ctx.restore()
  }, [request, response])

  useEffect(() => {
    drawChart()
  }, [drawChart])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(() => drawChart())
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawChart])

  return (
    <canvas
      ref={canvasRef}
      className="h-44 w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] block"
    />
  )
}

export function EconomicsLeftControlsPanel({
  vehicleLabel,
  request,
  onChangeRequest,
  onSyncFromLiveTwin,
}: {
  vehicleLabel: string
  request: TcoCalculationRequest
  onChangeRequest: (patch: Partial<TcoCalculationRequest>) => void
  onSyncFromLiveTwin: () => void
}) {
  const dcSharePct = Math.round(100 - request.home_charge_share_pct)
  const annualKm = Math.round(request.monthly_km * 12)

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 space-y-2">
        <CaeSectionHeader
          title="VEHICLE BASELINE"
          right={
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-accent-primary)] truncate max-w-[130px] shrink-0">
              {vehicleLabel}
            </span>
          }
        />

        <ComplexControlCard
          hint="Pulls active battery kWh, chemistry, price, and Wh/km efficiency into calculator."
        >
          <button
            type="button"
            data-active="false"
            data-tone="cyan"
            onClick={onSyncFromLiveTwin}
            className="cae-detent w-full h-7 px-2 gap-1.5 text-[9.5px] cae-status uppercase text-[var(--cae-accent-primary)] cursor-pointer"
          >
            <RefreshCw className="h-3 w-3 shrink-0" />
            <span>SYNC ACTIVE EV BUILD</span>
          </button>
        </ComplexControlCard>

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-subtle)]">
          <label className="px-2 py-1.5 space-y-0.5 block">
            <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
              EV Price (₹ L)
            </span>
            <input
              id="tco-ev-price"
              name="ev_price_inr_lakhs"
              type="number"
              min={5}
              max={120}
              step={0.01}
              value={request.ev_price_inr_lakhs}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (Number.isFinite(v) && v >= 5) onChangeRequest({ ev_price_inr_lakhs: v })
              }}
              className="w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-1.5 py-0.5 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
            />
          </label>
          <label className="px-2 py-1.5 space-y-0.5 block">
            <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
              Petrol SUV (₹ L)
            </span>
            <input
              id="tco-ice-price"
              name="ice_comparable_price_inr_lakhs"
              type="number"
              min={4}
              max={120}
              step={0.01}
              value={request.ice_comparable_price_inr_lakhs}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (Number.isFinite(v) && v >= 4) {
                  onChangeRequest({ ice_comparable_price_inr_lakhs: v })
                }
              }}
              className="w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-1.5 py-0.5 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
            />
          </label>
        </div>
      </section>

      <section className="px-3 py-2.5 space-y-2">
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)]">
          <div className="px-2.5 py-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[9px] cae-status uppercase">
              <span className="text-[var(--cae-text-secondary)] truncate">MONTHLY USAGE</span>
              <span className="text-[var(--cae-text-primary)] cae-telemetry font-semibold shrink-0">
                {request.monthly_km.toLocaleString()} km/mo
              </span>
            </div>
            <input
              id="tco-monthly-km"
              name="monthly_km"
              aria-label="Monthly Distance Driven (km)"
              type="range"
              min={300}
              max={4000}
              step={100}
              value={request.monthly_km}
              onChange={(e) => onChangeRequest({ monthly_km: Number(e.target.value) })}
              className="cae-slider w-full"
            />
            <div className="flex justify-between text-[8.5px] cae-telemetry text-[var(--cae-text-muted)]">
              <span>{annualKm.toLocaleString()} km/yr</span>
              <span>{(annualKm * 5).toLocaleString()} km (5y)</span>
            </div>
          </div>

          <div className="px-2.5 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-[9px] cae-status uppercase">
              <span className="text-[var(--cae-text-secondary)]">CHARGING MIX</span>
              <span className="text-[var(--cae-accent-primary)] cae-telemetry font-semibold">
                {request.home_charge_share_pct.toFixed(0)}% / {dcSharePct}%
              </span>
            </div>
            <input
              id="tco-home-share"
              name="home_charge_share_pct"
              aria-label="Home AC Charging Percentage"
              type="range"
              min={0}
              max={100}
              step={5}
              value={request.home_charge_share_pct}
              onChange={(e) => onChangeRequest({ home_charge_share_pct: Number(e.target.value) })}
              className="cae-slider w-full"
            />
          </div>
        </div>
        <ToggleHint
          active={dcSharePct >= 40}
          tone={dcSharePct >= 40 ? 'warn' : 'nominal'}
          hint="Higher public DC share raises running ₹/km and speeds cell aging."
        />
      </section>

      <section className="px-3 py-2.5 space-y-2">
        <CaeSectionHeader title="INDIAN TARIFF RATES" />
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)]">
          <div className="grid grid-cols-2 divide-x divide-[var(--cae-border-subtle)]">
            <label className="px-2 py-1.5 space-y-0.5 block">
              <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
                Home AC (₹/kWh)
              </span>
              <input
                id="tco-home-tariff"
                name="home_tariff_inr_kwh"
                type="number"
                min={1}
                max={30}
                step={0.5}
                value={request.home_tariff_inr_kwh}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v) && v >= 1) onChangeRequest({ home_tariff_inr_kwh: v })
                }}
                className="w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-1.5 py-0.5 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
              />
            </label>
            <label className="px-2 py-1.5 space-y-0.5 block">
              <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
                Public DC (₹/kWh)
              </span>
              <input
                id="tco-dc-tariff"
                name="public_dc_tariff_inr_kwh"
                type="number"
                min={5}
                max={50}
                step={0.5}
                value={request.public_dc_tariff_inr_kwh}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v) && v >= 5) onChangeRequest({ public_dc_tariff_inr_kwh: v })
                }}
                className="w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-1.5 py-0.5 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 divide-x divide-[var(--cae-border-subtle)]">
            <label className="px-2 py-1.5 space-y-0.5 block">
              <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
                Petrol (₹/L)
              </span>
              <input
                id="tco-petrol-price"
                name="petrol_price_inr_per_l"
                type="number"
                min={50}
                max={200}
                step={1}
                value={request.petrol_price_inr_per_l}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v) && v >= 50) onChangeRequest({ petrol_price_inr_per_l: v })
                }}
                className="w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-1.5 py-0.5 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
              />
            </label>
            <label className="px-2 py-1.5 space-y-0.5 block">
              <span className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] block">
                ICE (km/L)
              </span>
              <input
                id="tco-ice-mileage"
                name="ice_mileage_km_per_l"
                type="number"
                min={5}
                max={35}
                step={0.5}
                value={request.ice_mileage_km_per_l}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v) && v >= 5) onChangeRequest({ ice_mileage_km_per_l: v })
                }}
                className="w-full border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-1.5 py-0.5 text-[10px] cae-telemetry text-[var(--cae-text-primary)]"
              />
            </label>
          </div>
        </div>

        <ComplexControlCard
          active={request.solar_hours_discount}
          tone="emerald"
          labelPrefix="SOLAR"
          hint="Cuts daytime power rate by 20% and lowers net grid CO2 emissions."
        >
          <div
            onClick={() =>
              onChangeRequest({ solar_hours_discount: !request.solar_hours_discount })
            }
            className="w-full px-2 py-1.5 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] hover:bg-[var(--cae-bg-hover)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-1.5 text-[9.5px] cae-status uppercase text-[var(--cae-text-primary)] min-w-0 truncate">
              <Sun
                className="h-3 w-3 shrink-0"
                style={{
                  color: request.solar_hours_discount
                    ? 'var(--cae-status-nominal)'
                    : 'var(--cae-text-secondary)',
                }}
              />
              <span className="truncate">Rooftop Solar (-20%)</span>
            </span>
            <CaeTactileSwitch
              checked={request.solar_hours_discount}
              tone="cyan"
              ariaLabel="Toggle Rooftop Solar Discount"
              stopPropagation
              onToggle={() =>
                onChangeRequest({ solar_hours_discount: !request.solar_hours_discount })
              }
            />
          </div>
        </ComplexControlCard>

        <ComplexControlCard
          active={request.include_maintenance_savings}
          tone="nominal"
          hint="Adds ₹0.80/km lower EV service cost versus oil, clutch, and filter servicing."
        >
          <div
            onClick={() =>
              onChangeRequest({
                include_maintenance_savings: !request.include_maintenance_savings,
              })
            }
            className="w-full px-2 py-1.5 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] hover:bg-[var(--cae-bg-hover)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-1.5 text-[9.5px] cae-status uppercase text-[var(--cae-text-primary)] min-w-0 truncate">
              <Wrench className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
              <span className="truncate">Service (+₹0.80/km)</span>
            </span>
            <CaeTactileSwitch
              checked={request.include_maintenance_savings}
              tone="cyan"
              ariaLabel="Toggle Maintenance Service Savings"
              stopPropagation
              onToggle={() =>
                onChangeRequest({
                  include_maintenance_savings: !request.include_maintenance_savings,
                })
              }
            />
          </div>
        </ComplexControlCard>
      </section>

      <section className="px-3 py-2.5 space-y-2">
        <CaeSectionHeader title="CELL CHEMISTRY & CLIMATE" />

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
          {(['lfp', 'nmc'] as const).map((chem) => (
            <button
              key={chem}
              type="button"
              data-active={request.battery_chemistry === chem ? 'true' : 'false'}
              data-tone="cyan"
              onClick={() => onChangeRequest({ battery_chemistry: chem })}
              className="cae-detent cae-detent-segment h-6 text-[9.5px] cae-status uppercase cursor-pointer"
            >
              {chem.toUpperCase()} Pack
            </button>
          ))}
        </div>
        <SegmentedHintStrip options={CHEMISTRY_HINTS} activeId={request.battery_chemistry} />

        <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
          {CLIMATE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-active={request.climate_zone === opt.id ? 'true' : 'false'}
              data-tone="cyan"
              onClick={() => onChangeRequest({ climate_zone: opt.id })}
              className="cae-detent cae-detent-segment h-6 px-1 text-[8.5px] cae-status uppercase truncate cursor-pointer"
            >
              {opt.label}
            </button>
          ))}
        </div>
        <SegmentedHintStrip options={CLIMATE_HINTS} activeId={request.climate_zone} />
      </section>
    </div>
  )
}

export function EconomicsRightWorkspacePanel({
  vehicleLabel,
  request,
  response,
  loading,
}: {
  vehicleLabel: string
  request: TcoCalculationRequest
  response: TcoCalculationResponse | null
  loading: boolean
}) {
  const yr5Soh = response?.year_5_soh_pct ?? 94.0
  const headroom = response?.warranty_headroom_pct ?? 24.0
  const netAdv = response?.net_5yr_advantage_inr ?? 0
  const breakevenLabel =
    response?.breakeven_months === null || response?.breakeven_months === undefined
      ? 'Not within 5 yr'
      : response.breakeven_months <= 0
        ? 'Immediate (Month 0)'
        : `Month ${Math.round(response.breakeven_months)} (${(response.breakeven_km ?? 0).toLocaleString()} km)`

  return (
    <section className="flex-1 min-w-0 h-full overflow-y-auto bg-[var(--cae-bg-canvas)]">
      <div className="max-w-[1440px] mx-auto p-4 space-y-3.5">
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xs cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-primary)]">
              OWNERSHIP ECONOMICS &amp; 5-YEAR BATTERY AGING
            </h2>
            <p className="text-[10px] cae-telemetry text-[var(--cae-text-secondary)] mt-0.5">
              {vehicleLabel} ({request.pack_capacity_kwh.toFixed(1)} kWh {request.battery_chemistry.toUpperCase()})
              {' · '}
              {request.vehicle_efficiency_wh_per_km.toFixed(0)} Wh/km
              {' · '}
              {(response?.five_year_km ?? request.monthly_km * 60).toLocaleString()} km 5-Yr Horizon
            </p>
          </div>
          <div className="flex items-center gap-2 text-[10px] cae-telemetry shrink-0">
            <span className="px-2 py-1 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] text-[var(--cae-text-secondary)]">
              BREAKEVEN: <strong className="text-[var(--cae-status-nominal)]">{breakevenLabel}</strong>
            </span>
            {loading && <CaeStatusBadge label="UPDATING" tone="cyan" />}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--cae-border-hairline)] cae-telemetry">
          <div className="p-3 min-w-0">
            <div className="flex items-center gap-1.5 text-[9px] cae-status uppercase text-[var(--cae-text-secondary)] min-w-0">
              <IndianRupee className="h-3 w-3 text-[var(--cae-accent-primary)] shrink-0" />
              <span className="truncate">RUNNING COST / KM</span>
            </div>
            <div className="text-base font-semibold text-[var(--cae-accent-primary)] mt-1">
              ₹{(response?.ev_running_cost_inr_per_km ?? 0).toFixed(2)}
              <span className="text-[10px] font-normal text-[var(--cae-text-secondary)]"> /km</span>
            </div>
            <div className="text-[9.5px] text-[var(--cae-text-muted)] mt-0.5 truncate">
              Petrol: ₹{(response?.petrol_running_cost_inr_per_km ?? 0).toFixed(2)}/km
            </div>
          </div>

          <div className="p-3 min-w-0">
            <div className="flex items-center gap-1.5 text-[9px] cae-status uppercase text-[var(--cae-text-secondary)] min-w-0">
              <CalendarClock className="h-3 w-3 text-[var(--cae-status-nominal)] shrink-0" />
              <span className="truncate">5-YR GROSS SAVINGS</span>
            </div>
            <div className="text-base font-semibold text-[var(--cae-status-nominal)] mt-1">
              {formatInrLakhs(response?.five_year_total_savings_inr ?? 0)}
            </div>
            <div className="text-[9.5px] text-[var(--cae-text-muted)] mt-0.5 truncate">
              Net vs Capex: {netAdv >= 0 ? '+' : ''}
              {formatInrLakhs(netAdv)}
            </div>
          </div>

          <div className="p-3 min-w-0">
            <div className="flex items-center gap-1.5 text-[9px] cae-status uppercase text-[var(--cae-text-secondary)] min-w-0">
              <Leaf className="h-3 w-3 text-[var(--cae-status-nominal)] shrink-0" />
              <span className="truncate">NET CO2 AVOIDED</span>
            </div>
            <div className="text-base font-semibold text-[var(--cae-text-primary)] mt-1">
              {Math.round(response?.net_co2_avoided_kg_5yr ?? 0).toLocaleString()}
              <span className="text-[10px] font-normal text-[var(--cae-text-secondary)]"> kg</span>
            </div>
            <div className="text-[9.5px] text-[var(--cae-text-muted)] mt-0.5 truncate">
              Tailpipe: {Math.round(response?.tailpipe_co2_avoided_kg_5yr ?? 0).toLocaleString()} kg
            </div>
          </div>

          <div className="p-3 min-w-0">
            <div className="flex items-center gap-1.5 text-[9px] cae-status uppercase text-[var(--cae-text-secondary)] min-w-0">
              <BatteryCharging className="h-3 w-3 text-[var(--cae-accent-primary)] shrink-0" />
              <span className="truncate">YEAR-5 PACK SOH</span>
            </div>
            <div
              className="text-base font-semibold mt-1"
              style={{
                color: yr5Soh >= 88 ? 'var(--cae-status-nominal)' : 'var(--cae-status-caution)',
              }}
            >
              {yr5Soh.toFixed(1)}%
            </div>
            <div className="text-[9.5px] text-[var(--cae-text-muted)] mt-0.5 truncate">
              +{headroom.toFixed(1)}% above 70% floor
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 space-y-2">
            <CaeSectionHeader
              title="5-YEAR BATTERY STATE OF HEALTH CURVE"
              right={
                <span className="text-[9px] cae-telemetry text-[var(--cae-status-nominal)] shrink-0">
                  CALENDAR + CYCLE
                </span>
              }
            />
            <SohCurveCanvas response={response} />
            <div className="flex items-center justify-between gap-2 text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-0.5 bg-[var(--cae-status-nominal)]" />
                <span>Retained Capacity %</span>
              </span>
              <span className="flex items-center gap-1.5 text-[var(--cae-status-fault)]">
                <span className="inline-block w-3 border-t border-dashed border-[var(--cae-status-fault)]" />
                <span>70% Warranty Floor</span>
              </span>
            </div>
          </div>

          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 space-y-2">
            <CaeSectionHeader
              title="CUMULATIVE OWNERSHIP SPEND (CAPEX + ENERGY)"
              right={
                <div className="flex items-center gap-2.5 text-[9px] cae-telemetry shrink-0">
                  <span className="flex items-center gap-1 text-[var(--cae-accent-primary)]">
                    <span className="inline-block w-2.5 h-0.5 bg-[var(--cae-accent-primary)]" />
                    <span>EV</span>
                  </span>
                  <span className="flex items-center gap-1 text-[var(--cae-status-caution)]">
                    <span className="inline-block w-2.5 h-0.5 bg-[var(--cae-status-caution)]" />
                    <span>Petrol SUV</span>
                  </span>
                </div>
              }
            />
            <CumulativeTcoCanvas request={request} response={response} />
            <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-subtle)] text-[9.5px] cae-telemetry">
              <div className="px-2.5 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
                <span className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">
                  FULL HOME
                </span>
                <span className="text-[var(--cae-status-nominal)] font-semibold">
                  ₹ {(response?.cost_per_full_charge_home_inr ?? 0).toFixed(0)}
                </span>
              </div>
              <div className="px-2.5 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
                <span className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">
                  FULL DC
                </span>
                <span className="text-[var(--cae-status-caution)] font-semibold">
                  ₹ {(response?.cost_per_full_charge_dc_inr ?? 0).toFixed(0)}
                </span>
              </div>
              <div className="px-2.5 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
                <span className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">
                  BLENDED
                </span>
                <span className="text-[var(--cae-accent-primary)] font-semibold">
                  ₹ {(response?.blended_full_charge_cost_inr ?? 0).toFixed(0)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 space-y-2">
          <CaeSectionHeader
            title="YEAR-BY-YEAR SOH DEGRADATION & RANGE LEDGER"
            right={
              <span className="text-[9px] cae-status text-[var(--cae-text-muted)] shrink-0">
                ARRHENIUS + EFC MODEL
              </span>
            }
          />
          <div className="overflow-x-auto border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)]">
            <table className="w-full text-left border-collapse cae-telemetry text-[11px]">
              <thead>
                <tr className="border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] text-[9px] cae-status uppercase text-[var(--cae-text-muted)]">
                  <th className="py-1.5 px-3">Year</th>
                  <th className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                    Cumulative km
                  </th>
                  <th className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                    Battery SoH
                  </th>
                  <th className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                    Calendar Fade
                  </th>
                  <th className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                    Cycle Fade
                  </th>
                  <th className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                    Est. Real Range
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cae-border-subtle)]">
                {(response?.soh_curve ?? []).map((pt) => (
                  <tr
                    key={pt.year}
                    className="text-[var(--cae-text-primary)] hover:bg-[var(--cae-bg-hover)] transition-colors"
                  >
                    <td className="py-1.5 px-3 font-semibold text-[var(--cae-accent-primary)]">
                      Year {pt.year}
                    </td>
                    <td className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                      {pt.cumulative_km.toLocaleString()} km
                    </td>
                    <td className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)] font-semibold text-[var(--cae-status-nominal)]">
                      {pt.soh_pct.toFixed(2)}%
                    </td>
                    <td className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)] text-[var(--cae-text-secondary)]">
                      -{pt.calendar_loss_pct.toFixed(2)}%
                    </td>
                    <td className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)] text-[var(--cae-text-secondary)]">
                      -{pt.cycle_loss_pct.toFixed(2)}%
                    </td>
                    <td className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)] font-semibold text-[var(--cae-text-primary)]">
                      {pt.effective_range_km.toFixed(1)} km
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}
