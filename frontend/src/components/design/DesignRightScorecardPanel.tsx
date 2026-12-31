import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  FlaskConical,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react'
import type { DesignPartId, WorkbenchTab } from '../../types/telemetry'
import { ComplexControlCard, ToggleHint } from '../ToggleHint'
import type {
  DesignV2PartItem,
  DesignV2TestBenchResult,
  DesignV2ValidationResult,
  GarageBuildRecord,
} from './types'

type ThermalSafetyTier = 'Strong' | 'Moderate' | 'Risk'

function computeLiveScorecardEstimates({
  validation,
  selectedParts,
  testBenchResult,
}: {
  validation: DesignV2ValidationResult | null
  selectedParts: Partial<Record<DesignPartId, string>>
  testBenchResult: DesignV2TestBenchResult | null
}): {
  rangeKm: number
  accelS: number
  thermalTier: ThermalSafetyTier
  thermalDetail: string
  clearanceMm: number
  curbMassKg: number
  costLakhs: number
} {
  const specs = validation?.vehicle_specs
  const bom = validation?.bom

  const curbMassKg = bom?.total_curb_mass_kg ?? 1538
  const costLakhs = bom?.estimated_cost_inr_lakhs ?? 15.95
  const clearanceMm = specs?.ground_clearance_mm ?? 190
  const packKwh = specs?.pack_capacity_kwh ?? 45
  const motorKw = specs?.motor_power_kw ?? 106
  const motorNm = specs?.motor_torque_nm ?? 215
  const netEffPct = specs?.net_efficiency_delta_pct ?? 4.3
  const dragCd = specs?.drag_coefficient ?? 0.31

  const tbById = new Map((testBenchResult?.benchmarks ?? []).map((b) => [b.benchmark_id, b]))
  const tbRange = tbById.get('indian_mixed_range')?.measured_value
  const tbAccel = tbById.get('accel_0_100')?.measured_value

  const estWhPerKm = Math.max(
    98,
    126 *
      (0.45 + 0.55 * (curbMassKg / 1540)) *
      (0.7 + 0.3 * (dragCd / 0.31)) *
      Math.max(0.84, 1 - (netEffPct - 4.0) * 0.011),
  )
  const rangeKm = tbRange ?? Math.round((packKwh * 1000 * 0.94) / estWhPerKm)

  const powerToWeight = motorKw / Math.max(curbMassKg / 1000, 0.8)
  const torqueBoost = Math.max(0.85, Math.min(1.12, motorNm / 195))
  const accelS =
    tbAccel ??
    Number(Math.max(6.2, Math.min(13.5, (605 / Math.max(powerToWeight, 40)) / Math.pow(torqueBoost, 0.28))).toFixed(1))

  const warnings = validation?.warnings ?? []
  const hasCriticalThermalIssue = warnings.some(
    (w) =>
      w.severity === 'ERROR' ||
      w.code === 'MOTOR_PACK_UNDERSIZED' ||
      w.code === 'MOTOR_PACK_HIGH_CRATE' ||
      w.code === 'FAST_CHARGE_WEAK_THERMAL_PLATE' ||
      w.code === 'FAST_CHARGE_SINGLE_COOLING' ||
      w.code === 'HIGH_POWER_HARNESS_THERMAL' ||
      w.code === 'RADIATOR_FAN_UNDERSIZED' ||
      w.code === 'BRAKE_THERMAL_UNDERSIZED' ||
      w.code.startsWith('HV_VOLTAGE_MISMATCH'),
  )
  const hasOtherCompatibilityWarning = warnings.some(
    (w) =>
      w.code === 'LARGE_LFP_NEEDS_ACTIVE_BMS' ||
      w.code === 'ADAS_DCDC_UNDERSIZED' ||
      w.code === 'INCOMPLETE_OR_INVALID_BOM' ||
      w.code.startsWith('LV_VOLTAGE_MISMATCH') ||
      w.severity === 'WARN',
  )
  const hasSingleLoopOrStdPlate =
    selectedParts.cooling_loop === 'cooling_single_chiller' ||
    selectedParts.battery_thermal_plate === 'plate_std_alu' ||
    selectedParts.radiator_fan_module === 'fan_single_speed'

  let thermalTier: ThermalSafetyTier = 'Strong'
  let thermalDetail = 'Dual-loop liquid chiller and cold plate ready for 45°C summer runs'
  if (hasCriticalThermalIssue) {
    thermalTier = 'Risk'
    thermalDetail = 'High thermal, electrical, or compatibility risk detected; use Auto-Fix'
  } else if (hasOtherCompatibilityWarning || hasSingleLoopOrStdPlate) {
    thermalTier = 'Moderate'
    thermalDetail = hasOtherCompatibilityWarning
      ? 'Minor subsystem compatibility or sizing advisory active; review warnings below'
      : 'Handles daily traffic well; upgrade cooling for intense highway fast-charging'
  }

  return {
    rangeKm,
    accelS,
    thermalTier,
    thermalDetail,
    clearanceMm,
    curbMassKg,
    costLakhs,
  }
}

export function DesignRightScorecardPanel({
  parts,
  selectedParts,
  simpleMode,
  validation,
  testBenchResult,
  validating,
  applying,
  testing,
  garageBuilds,
  savingGarage,
  exportingPdf,
  garageStatusMsg,
  errorMsg,
  appliedStatusMsg,
  onAutoFixMismatch,
  onApplyAndDrive,
  onRunAutomatedTest,
  onNavigateTab,
  onSaveToGarage,
  onLoadFromGarage,
  onDuplicateGarageBuild,
  onDeleteGarageBuild,
  onExportGarageJson,
  onExportPdfReport,
}: {
  parts: readonly DesignV2PartItem[]
  selectedParts: Partial<Record<DesignPartId, string>>
  simpleMode: boolean
  validation: DesignV2ValidationResult | null
  testBenchResult: DesignV2TestBenchResult | null
  validating: boolean
  applying: boolean
  testing: boolean
  garageBuilds: readonly GarageBuildRecord[]
  savingGarage: boolean
  exportingPdf: boolean
  garageStatusMsg: string | null
  errorMsg: string | null
  appliedStatusMsg: string | null
  onAutoFixMismatch: () => void
  onApplyAndDrive: () => void
  onRunAutomatedTest: () => void
  onNavigateTab: (tab: WorkbenchTab) => void
  onSaveToGarage: (name: string) => void
  onLoadFromGarage: (buildId: string) => void
  onDuplicateGarageBuild: (buildId: string) => void
  onDeleteGarageBuild: (buildId: string) => void
  onExportGarageJson: (record: GarageBuildRecord) => void
  onExportPdfReport: (buildName?: string) => void
}) {
  const [bomExpanded, setBomExpanded] = useState<boolean>(false)
  const [garageExpanded, setGarageExpanded] = useState<boolean>(false)
  const [garageNameInput, setGarageNameInput] = useState<string>('')

  const est = useMemo(
    () =>
      computeLiveScorecardEstimates({
        validation,
        selectedParts,
        testBenchResult,
      }),
    [validation, selectedParts, testBenchResult],
  )

  const massDistribution = useMemo(() => {
    let batteryKg = 0
    let powertrainKg = 0
    let chassisBodyKg = 0
    for (const part of parts) {
      const specId = selectedParts[part.part_id]
      if (!specId) continue
      const opt = part.options.find((o) => o.spec_id === specId)
      if (!opt) continue
      if (part.category_id === 'energy_charging') {
        batteryKg += opt.mass_kg
      } else if (
        part.category_id === 'powertrain_drive' ||
        part.category_id === 'power_electronics' ||
        part.category_id === 'thermal_cabin'
      ) {
        powertrainKg += opt.mass_kg
      } else {
        chassisBodyKg += opt.mass_kg
      }
    }
    const total = Math.max(batteryKg + powertrainKg + chassisBodyKg, 1)
    return {
      batteryPct: Math.round((batteryKg / total) * 100),
      powertrainPct: Math.round((powertrainKg / total) * 100),
      chassisPct: Math.max(0, 100 - Math.round((batteryKg / total) * 100) - Math.round((powertrainKg / total) * 100)),
    }
  }, [parts, selectedParts])

  const compatible = validation?.compatible ?? true
  const warnings = validation?.warnings ?? []
  const bom = validation?.bom

  const thermalColor =
    est.thermalTier === 'Risk'
      ? '#EF4444'
      : est.thermalTier === 'Moderate'
        ? '#F59E0B'
        : '#10B981'

  const rangeBarPct = Math.min(100, Math.max(15, (est.rangeKm / 550) * 100))
  const accelBarPct = Math.min(100, Math.max(20, ((14.5 - est.accelS) / 8.5) * 100))
  const clearanceBarPct = Math.min(100, Math.max(25, ((est.clearanceMm - 140) / 70) * 100))
  const thermalBarPct = est.thermalTier === 'Strong' ? 92 : est.thermalTier === 'Moderate' ? 62 : 28

  return (
    <div className="h-full bg-[var(--cae-bg-chassis)] flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
        <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
              BUILD SCORECARD
            </span>
            <span className="text-[9px] font-mono uppercase text-[#38BDF8]">
              {validating ? 'UPDATING...' : simpleMode ? 'BEGINNER VIEW' : 'PRO METRICS'}
            </span>
          </div>

          <div className="flex flex-col gap-2.5 font-mono tabular-nums">
            <div className="bg-[#171C24] border border-[#222933] p-3 flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] text-[#8B949E]">REAL-WORLD INDIAN RANGE</span>
                <span className="text-base font-semibold text-[#E6EDF3]">
                  {est.rangeKm.toFixed(0)} km
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#0B0E11] overflow-hidden">
                <div className="h-full bg-[#38BDF8]" style={{ width: `${rangeBarPct}%` }} />
              </div>
              {!simpleMode && validation?.vehicle_specs && (
                <div className="text-[9px] text-[#8B949E]">
                  Claimed MIDC/ARAI: {validation.vehicle_specs.claimed_range_km.toFixed(0)} km | Net Eff:{' '}
                  {validation.vehicle_specs.net_efficiency_delta_pct >= 0 ? '+' : ''}
                  {validation.vehicle_specs.net_efficiency_delta_pct.toFixed(1)}%
                </div>
              )}
            </div>

            <div className="bg-[#171C24] border border-[#222933] p-3 flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] text-[#8B949E]">ACCELERATION (0-100 KM/H)</span>
                <span className="text-base font-semibold text-[#E6EDF3]">
                  {est.accelS.toFixed(1)} s
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#0B0E11] overflow-hidden">
                <div className="h-full bg-[#38BDF8]" style={{ width: `${accelBarPct}%` }} />
              </div>
              {!simpleMode && validation?.vehicle_specs && (
                <div className="text-[9px] text-[#8B949E]">
                  {validation.vehicle_specs.motor_power_kw.toFixed(1)} kW /{' '}
                  {validation.vehicle_specs.motor_torque_nm.toFixed(0)} Nm |{' '}
                  {((validation.vehicle_specs.motor_power_kw / est.curbMassKg) * 1000).toFixed(1)} W/kg
                </div>
              )}
            </div>

            <div className="bg-[#171C24] border border-[#222933] p-3 flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] text-[#8B949E]">45°C SUMMER THERMAL SAFETY</span>
                <span className="text-sm font-semibold uppercase" style={{ color: thermalColor }}>
                  {est.thermalTier}
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#0B0E11] overflow-hidden">
                <div
                  className="h-full"
                  style={{ width: `${thermalBarPct}%`, backgroundColor: thermalColor }}
                />
              </div>
              <span className="text-[10px] font-sans leading-snug text-[#8B949E]">
                {est.thermalDetail}
              </span>
            </div>

            <div className="bg-[#171C24] border border-[#222933] p-3 flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[10px] text-[#8B949E]">INDIAN ROAD CLEARANCE</span>
                <span className="text-base font-semibold text-[#E6EDF3]">
                  {est.clearanceMm} mm
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#0B0E11] overflow-hidden">
                <div className="h-full bg-[#10B981]" style={{ width: `${clearanceBarPct}%` }} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="bg-[#171C24] border border-[#222933] p-3">
                <div className="text-[9px] text-[#8B949E]">CURB WEIGHT</div>
                <div className="text-base font-semibold text-[#E6EDF3] mt-0.5">
                  {est.curbMassKg.toFixed(0)} kg
                </div>
              </div>
              <div className="bg-[#171C24] border border-[#222933] p-3">
                <div className="text-[9px] text-[#8B949E]">ESTIMATED COST</div>
                <div className="text-base font-semibold text-[#E6EDF3] mt-0.5">
                  ₹{est.costLakhs.toFixed(2)} L
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>SMART COMPATIBILITY GUARD</span>
            </div>
            {compatible ? (
              <span className="px-2 py-0.5 border border-[#10B981] bg-[#0B0E11] text-[9px] font-mono font-semibold uppercase text-[#10B981]">
                ALL {bom?.total_parts_count ?? 24} PARTS COMPATIBLE
              </span>
            ) : (
              <span className="px-2 py-0.5 border border-[#F59E0B] bg-[#0B0E11] text-[9px] font-mono font-semibold uppercase text-[#F59E0B]">
                {warnings.length} MISMATCH{warnings.length > 1 ? 'ES' : ''}
              </span>
            )}
          </div>

          {compatible ? (
            <div className="border border-[#222933] bg-[#0B0E11] p-3 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#10B981] shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-mono font-semibold text-[#10B981]">
                  ALL 24 PARTS COMPATIBLE
                </span>
                <span className="text-[11px] leading-snug text-[#8B949E]">
                  {validation?.plain_english_tips[0] ??
                    'Voltage, motor draw, cooling capacity, and braking hardware are balanced.'}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {warnings.map((warn) => (
                <div
                  key={warn.code}
                  className="border border-[#F59E0B] bg-[#0B0E11] p-3 flex items-start gap-2"
                >
                  <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-snug text-[#E6EDF3]">{warn.message}</p>
                </div>
              ))}

              {validation && Object.keys(validation.auto_fix_patch).length > 0 && (
                <ComplexControlCard
                  active
                  tone="warn"
                  labelPrefix="AUTO-FIX"
                  hint="Automatically upgrades mismatched parts so voltage, cooling, and brakes stay safe."
                >
                  <button
                    type="button"
                    onClick={onAutoFixMismatch}
                    className="w-full flex items-center justify-center gap-2 border border-[#F59E0B] bg-[#171C24] hover:bg-[#1E2631] py-2 px-3 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#F59E0B] transition-colors"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    <span>Auto-Fix Mismatch</span>
                  </button>
                </ComplexControlCard>
              )}
            </div>
          )}
        </section>

        <section className="border border-[#222933] bg-[#12161C]">
          <button
            type="button"
            onClick={() => setBomExpanded((prev) => !prev)}
            aria-expanded={bomExpanded}
            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#171C24] transition-colors"
          >
            <div className="flex items-center gap-2">
              {bomExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#38BDF8]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[#8B949E]" />
              )}
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
                BILL OF MATERIALS (BOM)
              </span>
            </div>
            <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
              {bom?.installed_parts_count ?? 24}/{bom?.total_parts_count ?? 24} PARTS
            </span>
          </button>

          {bomExpanded && (
            <div className="border-t border-[#222933] p-4 flex flex-col gap-3 bg-[#0B0E11]">
              <div className="space-y-1.5">
                {(bom?.category_counts ?? []).map((cat) => (
                  <div
                    key={cat.category_id}
                    className="flex items-center justify-between text-[10px] font-mono"
                  >
                    <span className="text-[#8B949E] truncate">{cat.label}</span>
                    <span className="tabular-nums text-[#E6EDF3]">
                      {cat.installed}/{cat.total}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-[#222933] pt-2.5 flex flex-col gap-1.5">
                <span className="text-[9px] font-mono uppercase tracking-wider text-[#8B949E]">
                  MASS DISTRIBUTION
                </span>
                <div className="h-2 w-full flex overflow-hidden border border-[#222933]">
                  <div
                    className="h-full bg-[#38BDF8]"
                    style={{ width: `${massDistribution.batteryPct}%` }}
                    title={`Battery & Charging ${massDistribution.batteryPct}%`}
                  />
                  <div
                    className="h-full bg-[#F59E0B]"
                    style={{ width: `${massDistribution.powertrainPct}%` }}
                    title={`Powertrain & Thermal ${massDistribution.powertrainPct}%`}
                  />
                  <div
                    className="h-full bg-[#64748B]"
                    style={{ width: `${massDistribution.chassisPct}%` }}
                    title={`Chassis & Body ${massDistribution.chassisPct}%`}
                  />
                </div>
                <div className="flex items-center justify-between text-[9px] font-mono tabular-nums text-[#8B949E]">
                  <span>Battery {massDistribution.batteryPct}%</span>
                  <span>Powertrain {massDistribution.powertrainPct}%</span>
                  <span>Chassis {massDistribution.chassisPct}%</span>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="border border-[#222933] bg-[#12161C]">
          <button
            type="button"
            onClick={() => setGarageExpanded((prev) => !prev)}
            aria-expanded={garageExpanded}
            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#171C24] transition-colors"
          >
            <div className="flex items-center gap-2">
              {garageExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#38BDF8]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[#8B949E]" />
              )}
              <Archive className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
                SAVED GARAGE (SQLITE)
              </span>
            </div>
            <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
              {garageBuilds.length} SAVED
            </span>
          </button>

          <ToggleHint
            active={garageExpanded}
            labelPrefix="Garage"
            hint="Saves 24-part custom builds persistently in SQLite across restarts."
            className="mx-3 mb-2"
          />

          {garageExpanded && (
            <div className="border-t border-[#222933] p-3.5 space-y-3 bg-[#0B0E11]">
              <ComplexControlCard
                active={garageStatusMsg !== null}
                tone="nominal"
                hint="Stores active 24 parts, cost, specs, and bench status into SQLite."
              >
                <div className="flex gap-1.5">
                  <input
                    id="garage-save-name"
                    name="garage_build_name"
                    type="text"
                    maxLength={80}
                    placeholder="Build name (e.g. Ladakh SiC 61)"
                    value={garageNameInput}
                    onChange={(e) => setGarageNameInput(e.target.value)}
                    className="flex-1 min-w-0 border border-[#222933] bg-[#12161C] px-2.5 py-1.5 text-[11px] font-mono text-[#E6EDF3] placeholder:text-[#6E7A88] focus:border-[#38BDF8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingGarage}
                    onClick={() => {
                      const nextName =
                        garageNameInput.trim() ||
                        `Custom ${est.costLakhs.toFixed(1)}L Build`
                      onSaveToGarage(nextName)
                      setGarageNameInput('')
                    }}
                    className="shrink-0 px-2.5 py-1.5 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] text-[10px] font-mono font-semibold uppercase text-[#38BDF8] flex items-center gap-1 disabled:opacity-60 transition-colors"
                  >
                    <Save className="h-3 w-3" />
                    <span>{savingGarage ? 'SAVING' : 'Save Build'}</span>
                  </button>
                </div>
              </ComplexControlCard>

              {garageStatusMsg !== null && (
                <div className="border border-[#10B981]/60 bg-[#0E241C] px-2.5 py-1.5 text-[10px] font-mono text-[#10B981]">
                  {garageStatusMsg}
                </div>
              )}

              {garageBuilds.length === 0 ? (
                <p className="text-[10px] font-mono text-[#8B949E] py-1">
                  No custom builds saved yet. Enter a name and click Save Build.
                </p>
              ) : (
                <div className="space-y-2">
                  {garageBuilds.map((rec) => (
                    <div
                      key={rec.build_id}
                      className="border border-[#222933] bg-[#12161C] p-2.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono font-semibold text-[#E6EDF3] truncate">
                            {rec.name}
                          </div>
                          <div className="text-[9px] font-mono tabular-nums text-[#8B949E]">
                            {rec.vehicle_specs.pack_capacity_kwh.toFixed(1)} kWh • ₹
                            {rec.bom.estimated_cost_inr_lakhs.toFixed(2)} L •{' '}
                            {rec.bom.total_curb_mass_kg.toFixed(0)} kg
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 text-[9px] font-mono border ${
                            rec.compatible
                              ? 'border-[#10B981] text-[#10B981]'
                              : 'border-[#F59E0B] text-[#F59E0B]'
                          }`}
                        >
                          {rec.test_bench?.overall_status ?? rec.validation_status}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1 text-[9px] font-mono">
                        <button
                          type="button"
                          onClick={() => onLoadFromGarage(rec.build_id)}
                          title="Load build into Design Studio and live twin"
                          className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] hover:text-[#38BDF8] py-1 px-1 flex items-center justify-center gap-1 text-[#E6EDF3] transition-colors"
                        >
                          <Upload className="h-2.5 w-2.5" />
                          <span>Load</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateGarageBuild(rec.build_id)}
                          title="Duplicate saved build in SQLite"
                          className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] hover:text-[#38BDF8] py-1 px-1 flex items-center justify-center gap-1 text-[#E6EDF3] transition-colors"
                        >
                          <Copy className="h-2.5 w-2.5" />
                          <span>Dup</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onExportGarageJson(rec)}
                          title="Export build specification JSON"
                          className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] hover:text-[#38BDF8] py-1 px-1 flex items-center justify-center gap-1 text-[#E6EDF3] transition-colors"
                        >
                          <Download className="h-2.5 w-2.5" />
                          <span>JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGarageBuild(rec.build_id)}
                          title="Delete build from SQLite Garage"
                          className="border border-[#222933] bg-[#0B0E11] hover:border-[#EF4444] hover:text-[#EF4444] py-1 px-1 flex items-center justify-center gap-1 text-[#8B949E] transition-colors"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                          <span>Del</span>
                        </button>
                      </div>
                    </div>
                  ))}
                  <ToggleHint
                    hint="Load restores all 24 parts; Dup clones; JSON downloads; Del removes."
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {errorMsg !== null && (
          <div className="border border-[#EF4444] bg-[#12161C] p-3 text-[11px] font-mono text-[#EF4444]">
            {errorMsg}
          </div>
        )}

        {appliedStatusMsg !== null && (
          <div className="border border-[#10B981] bg-[#12161C] p-3 flex flex-col gap-2">
            <span className="text-[10px] font-mono font-semibold text-[#10B981]">
              {appliedStatusMsg}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab('overview')}
                className="flex items-center justify-center gap-1 border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] py-1.5 px-2 text-[10px] font-mono uppercase text-[#E6EDF3] transition-colors"
              >
                <span>Overview</span>
                <ArrowRight className="h-3 w-3 text-[#38BDF8]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('parts')}
                className="flex items-center justify-center gap-1 border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] py-1.5 px-2 text-[10px] font-mono uppercase text-[#E6EDF3] transition-colors"
              >
                <span>Parts & Health</span>
                <ArrowRight className="h-3 w-3 text-[#38BDF8]" />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-[var(--cae-border-hairline)] bg-[var(--cae-bg-chassis)] px-3 py-3 space-y-2">
        <ComplexControlCard
          active={appliedStatusMsg !== null}
          labelPrefix="Sync Twin"
          hint="Pushes your custom 24-part build into the live driving simulator."
        >
          <button
            type="button"
            disabled={applying}
            onClick={onApplyAndDrive}
            className="w-full flex items-center justify-center gap-2 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] py-2.5 px-3 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#38BDF8] disabled:opacity-60 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{applying ? 'APPLYING CAR BUILD...' : 'Apply & Drive This Car'}</span>
          </button>
        </ComplexControlCard>

        <div className="grid grid-cols-2 gap-2">
          <ComplexControlCard
            active={testBenchResult !== null}
            labelPrefix="Bench Test"
            hint="Runs 4 Indian acceleration, range, heat soak, and clearance physics tests."
          >
            <button
              type="button"
              disabled={testing}
              onClick={onRunAutomatedTest}
              className="w-full flex items-center justify-center gap-1.5 border border-[#222933] bg-[#12161C] hover:border-[#10B981] hover:text-[#10B981] py-2 px-2 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#E6EDF3] disabled:opacity-60 transition-colors"
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
              <span>{testing ? 'TESTING...' : 'Run Car Test'}</span>
            </button>
          </ComplexControlCard>

          <ComplexControlCard
            active={exportingPdf}
            tone="nominal"
            labelPrefix="PDF Report"
            hint="Exports 2-page PDF certificate with 24-part BOM, thermal curve, and TCO."
          >
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => onExportPdfReport(garageNameInput.trim() || undefined)}
              className="w-full flex items-center justify-center gap-1.5 border border-[#222933] bg-[#12161C] hover:border-[#38BDF8] hover:text-[#38BDF8] py-2 px-2 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#E6EDF3] disabled:opacity-60 transition-colors"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
              <span>{exportingPdf ? 'BUILDING PDF...' : 'Export PDF Report'}</span>
            </button>
          </ComplexControlCard>
        </div>

        <ToggleHint
          labelPrefix="Scorecard"
          hint="Live estimates update immediately as you swap any of the 24 parts."
        />
      </div>
    </div>
  )
}
