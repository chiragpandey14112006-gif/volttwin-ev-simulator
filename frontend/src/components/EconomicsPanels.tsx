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
import {
  ComplexControlCard,
  SegmentedHintStrip,
  type SegmentedHintOption,
  ToggleHint,
} from './ToggleHint'

const CHEMISTRY_HINTS: readonly SegmentedHintOption[] = [
  {
    id: 'lfp',
    label: 'LFP',
    hint: 'Longer cycle life and slower calendar fade in hot Indian climates.',
  },
  {
    id: 'nmc',
    label: 'NMC',
    hint: 'Higher energy density but ages faster under heat and frequent DC fast-charging.',
  },
]

const CLIMATE_OPTIONS: ReadonlyArray<{ id: ClimateZoneId; label: string }> = [
  { id: 'mild', label: 'Mild 23°C' },
  { id: 'hot_indian_summer', label: 'Summer 34°C' },
  { id: 'himalayan_winter', label: 'Winter 12°C' },
]

const CLIMATE_HINTS: readonly SegmentedHintOption[] = [
  {
    id: 'mild',
    label: 'Mild 23°C',
    hint: 'Moderate Bengaluru-like temperatures minimize Arrhenius battery SEI aging.',
  },
  {
    id: 'hot_indian_summer',
    label: 'Summer 34°C',
    hint: 'Warm Indian plains accelerate calendar degradation unless parked shaded.',
  },
  {
    id: 'himalayan_winter',
    label: 'Winter 12°C',
    hint: 'Sub-zero cold spells slightly raise cycle plating fatigue during fast charges.',
  },
]

function formatInrLakhs(rupees: number): string {
  return `₹ ${(rupees / 100_000).toFixed(2)} L`
}

function SohCurveCanvas({
  response,
}: {
  response: TcoCalculationResponse | null
}) {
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
    ctx.fillStyle = '#0B0E11'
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

    ctx.strokeStyle = '#171C24'
    ctx.lineWidth = 1
    for (const tickY of [70, 80, 90, 100]) {
      const y = toY(tickY)
      ctx.beginPath()
      ctx.moveTo(padLeft, y)
      ctx.lineTo(padLeft + plotW, y)
      ctx.stroke()
      ctx.fillStyle = '#6E7A88'
      ctx.font = '9px ui-monospace, monospace'
      ctx.textAlign = 'right'
      ctx.fillText(`${tickY}%`, padLeft - 5, y + 3)
    }

    for (let yr = 0; yr <= 5; yr++) {
      const x = toX(yr)
      ctx.beginPath()
      ctx.moveTo(x, padTop)
      ctx.lineTo(x, padTop + plotH)
      ctx.stroke()
      ctx.fillStyle = '#6E7A88'
      ctx.font = '9px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`Y${yr}`, x, height - 6)
    }

    // 70% warranty floor threshold
    const wY = toY(70)
    ctx.save()
    ctx.strokeStyle = '#EF4444'
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(padLeft, wY)
    ctx.lineTo(padLeft + plotW, wY)
    ctx.stroke()
    ctx.fillStyle = '#EF4444'
    ctx.font = '9px ui-monospace, monospace'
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
      ctx.fillStyle = 'rgba(16, 185, 129, 0.12)'
      ctx.fill()

      ctx.strokeStyle = '#10B981'
      ctx.lineWidth = 2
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
        ctx.fillStyle = '#10B981'
        ctx.beginPath()
        ctx.arc(x, y, 3.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#0B0E11'
        ctx.lineWidth = 1.2
        ctx.stroke()

        if (idx === 1 || idx === 3 || idx === 5) {
          ctx.fillStyle = '#E6EDF3'
          ctx.font = '9px ui-monospace, monospace'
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

  return <canvas ref={canvasRef} className="h-44 w-full border border-[#222933] block" />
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
    ctx.fillStyle = '#0B0E11'
    ctx.fillRect(0, 0, width, height)

    const padLeft = 42
    const padRight = 14
    const padTop = 18
    const padBottom = 24
    const plotW = Math.max(10, width - padLeft - padRight)
    const plotH = Math.max(10, height - padTop - padBottom)

    const toX = (yr: number) => padLeft + (yr / 5) * plotW
    const toY = (lakhs: number) => padTop + plotH - ((lakhs - minL) / spanL) * plotH

    ctx.strokeStyle = '#171C24'
    ctx.lineWidth = 1
    for (const frac of [0, 0.33, 0.67, 1.0]) {
      const val = minL + frac * spanL
      const y = toY(val)
      ctx.beginPath()
      ctx.moveTo(padLeft, y)
      ctx.lineTo(padLeft + plotW, y)
      ctx.stroke()
      ctx.fillStyle = '#6E7A88'
      ctx.font = '9px ui-monospace, monospace'
      ctx.textAlign = 'right'
      ctx.fillText(`₹${val.toFixed(0)}L`, padLeft - 5, y + 3)
    }

    for (let yr = 0; yr <= 5; yr++) {
      const x = toX(yr)
      ctx.beginPath()
      ctx.moveTo(x, padTop)
      ctx.lineTo(x, padTop + plotH)
      ctx.stroke()
      ctx.fillStyle = '#6E7A88'
      ctx.font = '9px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(`Y${yr}`, x, height - 6)
    }

    // Petrol ICE line
    ctx.strokeStyle = '#F59E0B'
    ctx.lineWidth = 2
    ctx.beginPath()
    icePoints.forEach((val, idx) => {
      const x = toX(idx)
      const y = toY(val)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()

    // EV line
    ctx.strokeStyle = '#38BDF8'
    ctx.lineWidth = 2
    ctx.beginPath()
    evPoints.forEach((val, idx) => {
      const x = toX(idx)
      const y = toY(val)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()

    // Highlight break-even point if within 0..5 years
    if (response.breakeven_months !== null && response.breakeven_months > 0 && response.breakeven_months <= 60) {
      const beYr = response.breakeven_months / 12
      const beX = toX(beYr)
      const beVal = (evBase + beYr * evAnnualRun) / 100_000
      const beY = toY(beVal)
      ctx.strokeStyle = '#10B981'
      ctx.setLineDash([3, 3])
      ctx.beginPath()
      ctx.moveTo(beX, padTop)
      ctx.lineTo(beX, padTop + plotH)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#10B981'
      ctx.beginPath()
      ctx.arc(beX, beY, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = '9px ui-monospace, monospace'
      ctx.textAlign = beYr > 3.5 ? 'right' : 'left'
      ctx.fillText(`BREAKEVEN M${Math.round(response.breakeven_months)}`, beX + (beYr > 3.5 ? -6 : 6), beY - 6)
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

  return <canvas ref={canvasRef} className="h-44 w-full border border-[#222933] block" />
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
    <aside className="w-[310px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-3.5">
      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            VEHICLE BASELINE
          </span>
          <span className="text-[10px] font-mono text-[#38BDF8] truncate">{vehicleLabel}</span>
        </div>

        <ComplexControlCard
          hint="Pulls active battery kWh, chemistry, price, and Wh/km efficiency into calculator."
        >
          <button
            type="button"
            onClick={onSyncFromLiveTwin}
            className="w-full py-1.5 px-2.5 border border-[#38BDF8]/60 bg-[#171C24] hover:bg-[#1E2733] text-[10px] font-mono uppercase tracking-wider text-[#38BDF8] flex items-center justify-center gap-1.5 transition-colors"
          >
            <RefreshCw className="h-3 w-3" />
            <span>SYNC FROM ACTIVE EV BUILD</span>
          </button>
        </ComplexControlCard>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="space-y-1 block">
            <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
              EV Price (₹ Lakhs)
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
              className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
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
              className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
            />
          </label>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase">
            <span className="text-[#8B949E]">MONTHLY USAGE</span>
            <span className="text-[#E6EDF3] tabular-nums">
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
            className="w-full accent-[#38BDF8] cursor-pointer"
          />
          <div className="flex justify-between text-[9px] font-mono text-[#8B949E] tabular-nums">
            <span>{annualKm.toLocaleString()} km / yr</span>
            <span>{(annualKm * 5).toLocaleString()} km (5 yr)</span>
          </div>
        </div>

        <div className="pt-2 border-t border-[#222933] space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase">
            <span className="text-[#8B949E]">CHARGING MIX</span>
            <span className="text-[#38BDF8] tabular-nums">
              {request.home_charge_share_pct.toFixed(0)}% Home / {dcSharePct}% DC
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
            className="w-full accent-[#10B981] cursor-pointer"
          />
          <ToggleHint
            active={dcSharePct >= 40}
            tone={dcSharePct >= 40 ? 'warn' : 'nominal'}
            hint="Higher public DC share raises running ₹/km and speeds up cell aging."
          />
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2.5">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          INDIAN FUEL & TARIFF RATES
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 block">
            <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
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
              className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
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
              className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
              Petrol (₹/Litre)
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
              className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[9px] font-mono uppercase text-[#8B949E] block">
              ICE Mileage (km/L)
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
              className="w-full border border-[#222933] bg-[#0B0E11] px-2 py-1 text-[11px] font-mono tabular-nums text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
            />
          </label>
        </div>

        <ComplexControlCard
          active={request.solar_hours_discount}
          tone="emerald"
          labelPrefix="SOLAR"
          hint="Cuts daytime power rate by 20% and lowers net grid CO2 emissions."
        >
          <button
            type="button"
            onClick={() =>
              onChangeRequest({ solar_hours_discount: !request.solar_hours_discount })
            }
            className={`w-full px-2.5 py-1.5 border text-[10px] font-mono uppercase flex items-center justify-between transition-colors ${
              request.solar_hours_discount
                ? 'border-[#10B981] bg-[#0E241C] text-[#10B981]'
                : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Sun className="h-3.5 w-3.5" />
              <span>Rooftop Solar (-20%)</span>
            </span>
            <span>{request.solar_hours_discount ? 'ON' : 'OFF'}</span>
          </button>
        </ComplexControlCard>

        <ComplexControlCard
          active={request.include_maintenance_savings}
          tone="nominal"
          hint="Adds ₹0.80/km lower EV service cost versus oil, clutch, and filter servicing."
        >
          <button
            type="button"
            onClick={() =>
              onChangeRequest({
                include_maintenance_savings: !request.include_maintenance_savings,
              })
            }
            className={`w-full px-2.5 py-1.5 border text-[10px] font-mono uppercase flex items-center justify-between transition-colors ${
              request.include_maintenance_savings
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Wrench className="h-3.5 w-3.5" />
              <span>Service Savings (+₹0.80/km)</span>
            </span>
            <span>{request.include_maintenance_savings ? 'ON' : 'OFF'}</span>
          </button>
        </ComplexControlCard>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2.5">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          CELL CHEMISTRY & INDIAN CLIMATE
        </div>

        <div className="grid grid-cols-2 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
          {(['lfp', 'nmc'] as const).map((chem) => (
            <button
              key={chem}
              type="button"
              onClick={() => onChangeRequest({ battery_chemistry: chem })}
              className={`py-1.5 text-[10px] font-mono uppercase border transition-colors ${
                request.battery_chemistry === chem
                  ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                  : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              {chem.toUpperCase()} Pack
            </button>
          ))}
        </div>
        <SegmentedHintStrip options={CHEMISTRY_HINTS} activeId={request.battery_chemistry} />

        <div className="grid grid-cols-3 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
          {CLIMATE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeRequest({ climate_zone: opt.id })}
              className={`py-1.5 px-1 text-[9px] font-mono uppercase border transition-colors truncate ${
                request.climate_zone === opt.id
                  ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                  : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <SegmentedHintStrip options={CLIMATE_HINTS} activeId={request.climate_zone} />
      </section>
    </aside>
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
    <section className="flex-1 min-w-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
      <div className="border border-[#222933] bg-[#12161C] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-mono uppercase tracking-wider text-[#E6EDF3]">
            OWNERSHIP ECONOMICS & 5-YEAR BATTERY AGING
          </h2>
          <p className="text-[11px] font-mono text-[#8B949E] mt-0.5">
            {vehicleLabel} ({request.pack_capacity_kwh.toFixed(1)} kWh {request.battery_chemistry.toUpperCase()})
            {' • '}
            {request.vehicle_efficiency_wh_per_km.toFixed(0)} Wh/km
            {' • '}
            {(response?.five_year_km ?? request.monthly_km * 60).toLocaleString()} km 5-Yr Horizon
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-mono">
          <span className="px-2 py-1 border border-[#222933] bg-[#0B0E11] text-[#8B949E]">
            BREAKEVEN: <strong className="text-[#10B981]">{breakevenLabel}</strong>
          </span>
          {loading && (
            <span className="px-2 py-1 border border-[#38BDF8] text-[#38BDF8]">UPDATING</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
        <div className="border border-[#222933] bg-[#12161C] p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#8B949E]">
            <IndianRupee className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>RUNNING COST / KM</span>
          </div>
          <div className="text-xl font-semibold text-[#38BDF8] mt-1">
            ₹{(response?.ev_running_cost_inr_per_km ?? 0).toFixed(2)}
            <span className="text-[11px] font-normal text-[#8B949E]"> /km</span>
          </div>
          <div className="text-[10px] text-[#8B949E] mt-1">
            Petrol: ₹{(response?.petrol_running_cost_inr_per_km ?? 0).toFixed(2)}/km
          </div>
        </div>

        <div className="border border-[#222933] bg-[#12161C] p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#8B949E]">
            <CalendarClock className="h-3.5 w-3.5 text-[#10B981]" />
            <span>5-YR GROSS SAVINGS</span>
          </div>
          <div className="text-xl font-semibold text-[#10B981] mt-1">
            {formatInrLakhs(response?.five_year_total_savings_inr ?? 0)}
          </div>
          <div className="text-[10px] text-[#8B949E] mt-1">
            Net vs Capex: {netAdv >= 0 ? '+' : ''}
            {formatInrLakhs(netAdv)}
          </div>
        </div>

        <div className="border border-[#222933] bg-[#12161C] p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#8B949E]">
            <Leaf className="h-3.5 w-3.5 text-[#10B981]" />
            <span>NET CO2 AVOIDED (5 YR)</span>
          </div>
          <div className="text-xl font-semibold text-[#E6EDF3] mt-1">
            {Math.round(response?.net_co2_avoided_kg_5yr ?? 0).toLocaleString()}
            <span className="text-[11px] font-normal text-[#8B949E]"> kg</span>
          </div>
          <div className="text-[10px] text-[#8B949E] mt-1">
            Tailpipe: {Math.round(response?.tailpipe_co2_avoided_kg_5yr ?? 0).toLocaleString()} kg
          </div>
        </div>

        <div className="border border-[#222933] bg-[#12161C] p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#8B949E]">
            <BatteryCharging className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>YEAR-5 PACK SOH</span>
          </div>
          <div
            className="text-xl font-semibold mt-1"
            style={{ color: yr5Soh >= 88 ? '#10B981' : '#F59E0B' }}
          >
            {yr5Soh.toFixed(1)}%
          </div>
          <div className="text-[10px] text-[#8B949E] mt-1">
            +{headroom.toFixed(1)}% above 70% warranty
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="border border-[#222933] bg-[#12161C] p-4 space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase">
            <span className="text-[#8B949E]">5-YEAR BATTERY STATE OF HEALTH CURVE</span>
            <span className="text-[#10B981]">CALENDAR + CYCLE ARRHENIUS</span>
          </div>
          <SohCurveCanvas response={response} />
          <div className="flex justify-between text-[10px] font-mono text-[#8B949E]">
            <span>Solid Green: Retained Capacity %</span>
            <span className="text-[#EF4444]">Dashed Red: 70% Warranty Limit</span>
          </div>
        </div>

        <div className="border border-[#222933] bg-[#12161C] p-4 space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase">
            <span className="text-[#8B949E]">CUMULATIVE OWNERSHIP SPEND (CAPEX + ENERGY)</span>
            <span className="text-[#38BDF8]">EV vs PETROL SUV</span>
          </div>
          <CumulativeTcoCanvas request={request} response={response} />
          <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] font-mono tabular-nums">
            <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
              <div className="text-[9px] text-[#8B949E]">FULL CHARGE HOME</div>
              <div className="text-[#10B981] font-semibold">
                ₹ {(response?.cost_per_full_charge_home_inr ?? 0).toFixed(0)}
              </div>
            </div>
            <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
              <div className="text-[9px] text-[#8B949E]">FULL CHARGE DC</div>
              <div className="text-[#F59E0B] font-semibold">
                ₹ {(response?.cost_per_full_charge_dc_inr ?? 0).toFixed(0)}
              </div>
            </div>
            <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
              <div className="text-[9px] text-[#8B949E]">BLENDED FULL</div>
              <div className="text-[#38BDF8] font-semibold">
                ₹ {(response?.blended_full_charge_cost_inr ?? 0).toFixed(0)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="border border-[#222933] bg-[#12161C] p-4 space-y-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#8B949E]">
          <span>YEAR-BY-YEAR SOH DEGRADATION & RANGE LEDGER</span>
          <span>ARRHENIUS + EFC MODEL</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-[11px] tabular-nums">
            <thead>
              <tr className="border-b border-[#222933] text-[10px] uppercase text-[#8B949E]">
                <th className="py-2 pr-3">Year</th>
                <th className="py-2 pr-3">Cumulative km</th>
                <th className="py-2 pr-3">Battery SoH</th>
                <th className="py-2 pr-3">Calendar Fade</th>
                <th className="py-2 pr-3">Cycle Fade</th>
                <th className="py-2">Est. Real Range</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171C24]">
              {(response?.soh_curve ?? []).map((pt) => (
                <tr key={pt.year} className="text-[#E6EDF3]">
                  <td className="py-2 pr-3 text-[#38BDF8]">Year {pt.year}</td>
                  <td className="py-2 pr-3">{pt.cumulative_km.toLocaleString()} km</td>
                  <td className="py-2 pr-3 font-semibold text-[#10B981]">
                    {pt.soh_pct.toFixed(2)}%
                  </td>
                  <td className="py-2 pr-3 text-[#8B949E]">-{pt.calendar_loss_pct.toFixed(2)}%</td>
                  <td className="py-2 pr-3 text-[#8B949E]">-{pt.cycle_loss_pct.toFixed(2)}%</td>
                  <td className="py-2 text-[#E6EDF3]">{pt.effective_range_km.toFixed(1)} km</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
