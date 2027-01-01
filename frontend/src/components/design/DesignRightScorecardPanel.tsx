import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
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
import { CaeSectionHeader, CaeStatusBadge } from '../CaeControls'
import { ComplexControlCard, ToggleHint } from '../ToggleHint'
import { calculateDesignVehicleCoG, computeEstimatedRangeKm } from './cogPhysics'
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
  const motorKw = specs?.motor_power_kw ?? 106
  const motorNm = specs?.motor_torque_nm ?? 215

  const tbById = new Map((testBenchResult?.benchmarks ?? []).map((b) => [b.benchmark_id, b]))
  const tbAccel = tbById.get('accel_0_100')?.measured_value

  const rangeKm = computeEstimatedRangeKm(validation, selectedParts, testBenchResult)

  const powerToWeight = motorKw / Math.max(curbMassKg / 1000, 0.8)
  const torqueBoost = Math.max(0.85, Math.min(1.12, motorNm / 195))
  const accelS =
    tbAccel ??
    Number(
      Math.max(
        6.2,
        Math.min(13.5, 605 / Math.max(powerToWeight, 40) / Math.pow(torqueBoost, 0.28)),
      ).toFixed(1),
    )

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

  const cogBalance = useMemo(
    () =>
      calculateDesignVehicleCoG({
        parts,
        selectedParts,
        proportions: validation?.proportions,
        bodyStyle: validation?.vehicle_specs.body_style ?? 'compact_suv',
        curbMassFallbackKg: est.curbMassKg,
      }),
    [parts, selectedParts, validation, est.curbMassKg],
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
    const batteryPct = Math.round((batteryKg / total) * 100)
    const powertrainPct = Math.round((powertrainKg / total) * 100)
    return {
      batteryPct,
      powertrainPct,
      chassisPct: Math.max(0, 100 - batteryPct - powertrainPct),
    }
  }, [parts, selectedParts])

  const compatible = validation?.compatible ?? true
  const warnings = validation?.warnings ?? []
  const bom = validation?.bom

  const thermalColor =
    est.thermalTier === 'Risk'
      ? 'var(--cae-status-fault)'
      : est.thermalTier === 'Moderate'
        ? 'var(--cae-status-caution)'
        : 'var(--cae-status-nominal)'

  const rangeBarPct = Math.min(100, Math.max(15, (est.rangeKm / 550) * 100))
  const accelBarPct = Math.min(100, Math.max(20, ((14.5 - est.accelS) / 8.5) * 100))
  const clearanceBarPct = Math.min(100, Math.max(25, ((est.clearanceMm - 140) / 70) * 100))
  const thermalBarPct = est.thermalTier === 'Strong' ? 92 : est.thermalTier === 'Moderate' ? 62 : 28

  return (
    <div className="h-full bg-[var(--cae-bg-panel)] flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--cae-border-hairline)]">
        <section className="px-3 py-2.5 flex flex-col gap-2">
          <CaeSectionHeader
            title="BUILD SCORECARD"
            right={
              <span className="text-[9px] cae-status uppercase text-[var(--cae-accent-primary)] shrink-0">
                {validating ? 'UPDATING...' : simpleMode ? 'BEGINNER VIEW' : 'PRO METRICS'}
              </span>
            }
          />

          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)] cae-telemetry">
            <div className="px-2.5 py-2 flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span className="text-[9px] cae-status text-[var(--cae-text-secondary)] truncate">
                  REAL-WORLD INDIAN RANGE
                </span>
                <span className="text-sm font-semibold text-[var(--cae-text-primary)] shrink-0">
                  {est.rangeKm.toFixed(0)} km
                </span>
              </div>
              <div className="h-1 w-full rounded-[1px] bg-[var(--cae-bg-panel)] overflow-hidden">
                <div
                  className="h-full bg-[var(--cae-accent-primary)]"
                  style={{ width: `${rangeBarPct}%` }}
                />
              </div>
              {!simpleMode && validation?.vehicle_specs && (
                <div className="text-[9px] text-[var(--cae-text-muted)]">
                  MIDC/ARAI {validation.vehicle_specs.claimed_range_km.toFixed(0)} km · Net Eff{' '}
                  {validation.vehicle_specs.net_efficiency_delta_pct >= 0 ? '+' : ''}
                  {validation.vehicle_specs.net_efficiency_delta_pct.toFixed(1)}%
                </div>
              )}
            </div>

            <div className="px-2.5 py-2 flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span className="text-[9px] cae-status text-[var(--cae-text-secondary)] truncate">
                  ACCELERATION (0-100 KM/H)
                </span>
                <span className="text-sm font-semibold text-[var(--cae-text-primary)] shrink-0">
                  {est.accelS.toFixed(1)} s
                </span>
              </div>
              <div className="h-1 w-full rounded-[1px] bg-[var(--cae-bg-panel)] overflow-hidden">
                <div
                  className="h-full bg-[var(--cae-accent-primary)]"
                  style={{ width: `${accelBarPct}%` }}
                />
              </div>
              {!simpleMode && validation?.vehicle_specs && (
                <div className="text-[9px] text-[var(--cae-text-muted)]">
                  {validation.vehicle_specs.motor_power_kw.toFixed(1)} kW /{' '}
                  {validation.vehicle_specs.motor_torque_nm.toFixed(0)} Nm ·{' '}
                  {((validation.vehicle_specs.motor_power_kw / est.curbMassKg) * 1000).toFixed(1)} W/kg
                </div>
              )}
            </div>

            <div className="px-2.5 py-2 flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span className="text-[9px] cae-status text-[var(--cae-text-secondary)] truncate">
                  45°C SUMMER THERMAL SAFETY
                </span>
                <span
                  className="text-xs cae-status font-semibold uppercase shrink-0"
                  style={{ color: thermalColor }}
                >
                  {est.thermalTier}
                </span>
              </div>
              <div className="h-1 w-full rounded-[1px] bg-[var(--cae-bg-panel)] overflow-hidden">
                <div
                  className="h-full"
                  style={{ width: `${thermalBarPct}%`, backgroundColor: thermalColor }}
                />
              </div>
              <span className="text-[9.5px] font-sans leading-snug text-[var(--cae-text-secondary)]">
                {est.thermalDetail}
              </span>
            </div>

            <div className="px-2.5 py-2 flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span className="text-[9px] cae-status text-[var(--cae-text-secondary)] truncate">
                  INDIAN ROAD CLEARANCE
                </span>
                <span className="text-sm font-semibold text-[var(--cae-text-primary)] shrink-0">
                  {est.clearanceMm} mm
                </span>
              </div>
              <div className="h-1 w-full rounded-[1px] bg-[var(--cae-bg-panel)] overflow-hidden">
                <div
                  className="h-full bg-[var(--cae-status-nominal)]"
                  style={{ width: `${clearanceBarPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-[var(--cae-border-subtle)]">
              <div className="px-2.5 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
                <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] truncate">
                  CURB MASS
                </span>
                <span className="text-xs font-semibold text-[var(--cae-text-primary)]">
                  {est.curbMassKg.toFixed(0)} kg
                </span>
              </div>
              <div className="px-2.5 py-1.5 min-w-0 flex items-baseline justify-between gap-1">
                <span className="text-[8.5px] cae-status text-[var(--cae-text-muted)] truncate">
                  EST. COST
                </span>
                <span className="text-xs font-semibold text-[var(--cae-text-primary)]">
                  ₹{est.costLakhs.toFixed(2)} L
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="px-3 py-2.5 flex flex-col gap-2">
          <CaeSectionHeader
            icon={Crosshair}
            title="CENTER OF GRAVITY & MASS"
            tone="amber"
            right={
              <span className="text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
                CoG Z {cogBalance.cogHeightMm} mm
              </span>
            }
          />

          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)] cae-telemetry">
            <div className="grid grid-cols-3 divide-x divide-[var(--cae-border-subtle)] text-[10px]">
              <div className="px-2 py-1.5 min-w-0">
                <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">FRONT</div>
                <div className="font-semibold text-[var(--cae-accent-primary)]">
                  {cogBalance.frontPct.toFixed(1)}%
                </div>
              </div>
              <div className="px-2 py-1.5 min-w-0">
                <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">REAR</div>
                <div className="font-semibold text-[var(--cae-status-caution)]">
                  {cogBalance.rearPct.toFixed(1)}%
                </div>
              </div>
              <div className="px-2 py-1.5 min-w-0">
                <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">COG H</div>
                <div className="font-semibold text-[var(--cae-text-primary)]">
                  {cogBalance.cogHeightMm} mm
                </div>
              </div>
            </div>

            <div className="px-2.5 py-1.5 space-y-1">
              <div className="relative h-1.5 w-full rounded-[1px] bg-[var(--cae-bg-panel)] flex overflow-hidden">
                <div
                  className="h-full bg-[var(--cae-accent-primary)]"
                  style={{ width: `${cogBalance.frontPct}%` }}
                />
                <div
                  className="h-full bg-[var(--cae-status-caution)]"
                  style={{ width: `${cogBalance.rearPct}%` }}
                />
                <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1px] bg-[var(--cae-text-primary)]" />
              </div>
              <div className="flex items-center justify-between text-[8.5px] text-[var(--cae-text-muted)]">
                <span>Batt {massDistribution.batteryPct}%</span>
                <span>PWT {massDistribution.powertrainPct}%</span>
                <span>Chassis {massDistribution.chassisPct}%</span>
              </div>
            </div>
          </div>
        </section>

        <section className="px-3 py-2.5 flex flex-col gap-2">
          <CaeSectionHeader
            icon={ShieldCheck}
            title="COMPATIBILITY CHECKS"
            right={
              compatible ? (
                <CaeStatusBadge
                  label={`ALL ${bom?.total_parts_count ?? 24} PASS`}
                  tone="emerald"
                />
              ) : (
                <CaeStatusBadge
                  label={`${warnings.length} MISMATCH${warnings.length > 1 ? 'ES' : ''}`}
                  tone="amber"
                />
              )
            }
          />

          {compatible ? (
            <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2.5 py-2 flex items-start gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--cae-status-nominal)] shrink-0 mt-0.5" />
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] cae-status font-semibold text-[var(--cae-status-nominal)]">
                  ALL 24 PARTS COMPATIBLE
                </span>
                <span className="text-[10px] leading-snug text-[var(--cae-text-secondary)]">
                  {validation?.plain_english_tips[0] ??
                    'Voltage, motor draw, cooling capacity, and braking hardware are balanced.'}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="border border-[var(--cae-status-caution-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)]">
                {warnings.map((warn) => (
                  <div key={warn.code} className="px-2.5 py-1.5 flex items-start gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 text-[var(--cae-status-caution)] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[8.5px] cae-telemetry uppercase text-[var(--cae-status-caution)]">
                        {warn.code}
                      </div>
                      <p className="text-[10px] leading-snug text-[var(--cae-text-primary)]">
                        {warn.message}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {validation && Object.keys(validation.auto_fix_patch).length > 0 && (
                <ComplexControlCard
                  active
                  tone="warn"
                  labelPrefix="AUTO-FIX"
                  hint="Automatically upgrades mismatched parts so voltage, cooling, and brakes stay safe."
                >
                  <button
                    type="button"
                    data-active="true"
                    data-tone="amber"
                    onClick={onAutoFixMismatch}
                    className="cae-detent w-full h-7 px-2.5 gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider cursor-pointer"
                  >
                    <Wrench className="h-3 w-3" />
                    <span>Auto-Fix Mismatch</span>
                  </button>
                </ComplexControlCard>
              )}
            </div>
          )}
        </section>

        <section>
          <button
            type="button"
            onClick={() => setBomExpanded((prev) => !prev)}
            aria-expanded={bomExpanded}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--cae-bg-hover)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {bomExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--cae-accent-primary)] shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--cae-text-muted)] shrink-0" />
              )}
              <span className="text-[10px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-secondary)] truncate">
                BILL OF MATERIALS (BOM)
              </span>
            </div>
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-accent-primary)] shrink-0">
              {bom?.installed_parts_count ?? 24}/{bom?.total_parts_count ?? 24} PARTS
            </span>
          </button>

          {bomExpanded && (
            <div className="border-t border-[var(--cae-border-subtle)] px-3 py-2 flex flex-col gap-2 bg-[var(--cae-bg-recessed)]">
              <div className="divide-y divide-[var(--cae-border-subtle)] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)]">
                {(bom?.category_counts ?? []).map((cat) => (
                  <div
                    key={cat.category_id}
                    className="px-2 py-1 flex items-center justify-between text-[10px] cae-telemetry"
                  >
                    <span className="cae-status text-[var(--cae-text-secondary)] truncate">
                      {cat.label}
                    </span>
                    <span className="text-[var(--cae-text-primary)] font-semibold">
                      {cat.installed}/{cat.total}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section>
          <button
            type="button"
            onClick={() => setGarageExpanded((prev) => !prev)}
            aria-expanded={garageExpanded}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--cae-bg-hover)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {garageExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--cae-accent-primary)] shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--cae-text-muted)] shrink-0" />
              )}
              <Archive className="h-3 w-3 text-[var(--cae-accent-primary)] shrink-0" />
              <span className="text-[10px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-secondary)] truncate">
                SAVED GARAGE (SQLITE)
              </span>
            </div>
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-accent-primary)] shrink-0">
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
            <div className="border-t border-[var(--cae-border-subtle)] px-3 py-2.5 space-y-2.5 bg-[var(--cae-bg-recessed)]">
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
                    className="flex-1 min-w-0 h-7 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2 text-[10.5px] cae-telemetry text-[var(--cae-text-primary)] placeholder:text-[var(--cae-text-muted)] focus:border-[var(--cae-accent-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingGarage}
                    data-active="true"
                    data-tone="cyan"
                    onClick={() => {
                      const nextName =
                        garageNameInput.trim() ||
                        `Custom ${est.costLakhs.toFixed(1)}L Build`
                      onSaveToGarage(nextName)
                      setGarageNameInput('')
                    }}
                    className="cae-detent h-7 px-2.5 gap-1 text-[9.5px] cae-status font-semibold uppercase shrink-0 cursor-pointer"
                  >
                    <Save className="h-3 w-3" />
                    <span>{savingGarage ? 'SAVING' : 'Save Build'}</span>
                  </button>
                </div>
              </ComplexControlCard>

              {garageStatusMsg !== null && (
                <div className="border border-[var(--cae-status-nominal-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-status-nominal-bg)] px-2.5 py-1.5 text-[10px] cae-telemetry text-[var(--cae-status-nominal)]">
                  {garageStatusMsg}
                </div>
              )}

              {garageBuilds.length === 0 ? (
                <p className="text-[10px] cae-status text-[var(--cae-text-muted)] py-1">
                  No custom builds saved yet. Enter a name and click Save Build.
                </p>
              ) : (
                <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] divide-y divide-[var(--cae-border-subtle)] bg-[var(--cae-bg-panel)]">
                  {garageBuilds.map((rec) => (
                    <div key={rec.build_id} className="p-2 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10.5px] cae-status font-semibold text-[var(--cae-text-primary)] truncate">
                            {rec.name}
                          </div>
                          <div className="text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
                            {rec.vehicle_specs.pack_capacity_kwh.toFixed(1)} kWh · ₹
                            {rec.bom.estimated_cost_inr_lakhs.toFixed(2)} L ·{' '}
                            {rec.bom.total_curb_mass_kg.toFixed(0)} kg
                          </div>
                        </div>
                        <CaeStatusBadge
                          label={rec.test_bench?.overall_status ?? rec.validation_status}
                          tone={rec.compatible ? 'emerald' : 'amber'}
                        />
                      </div>

                      <div className="grid grid-cols-4 gap-1 text-[9px] cae-status">
                        <button
                          type="button"
                          onClick={() => onLoadFromGarage(rec.build_id)}
                          title="Load build into Design Studio and live twin"
                          className="cae-detent h-6 gap-1 cursor-pointer"
                        >
                          <Upload className="h-2.5 w-2.5" />
                          <span>Load</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateGarageBuild(rec.build_id)}
                          title="Duplicate saved build in SQLite"
                          className="cae-detent h-6 gap-1 cursor-pointer"
                        >
                          <Copy className="h-2.5 w-2.5" />
                          <span>Dup</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onExportGarageJson(rec)}
                          title="Export build specification JSON"
                          className="cae-detent h-6 gap-1 cursor-pointer"
                        >
                          <Download className="h-2.5 w-2.5" />
                          <span>JSON</span>
                        </button>
                        <button
                          type="button"
                          data-tone="crimson"
                          onClick={() => onDeleteGarageBuild(rec.build_id)}
                          title="Delete build from SQLite Garage"
                          className="cae-detent h-6 gap-1 text-[var(--cae-status-fault)] cursor-pointer"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                          <span>Del</span>
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="p-2">
                    <ToggleHint
                      hint="Load restores all 24 parts; Dup clones; JSON downloads; Del removes."
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {errorMsg !== null && (
          <div className="px-3 py-2">
            <div className="border border-[var(--cae-status-fault-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-status-fault-bg)] p-2 text-[10.5px] cae-telemetry text-[var(--cae-status-fault)]">
              {errorMsg}
            </div>
          </div>
        )}

        {appliedStatusMsg !== null && (
          <div className="px-3 py-2">
            <div className="border border-[var(--cae-status-nominal-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-status-nominal-bg)] p-2.5 flex flex-col gap-2">
              <span className="text-[10px] cae-status font-semibold text-[var(--cae-status-nominal)]">
                {appliedStatusMsg}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateTab('overview')}
                  className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase cursor-pointer"
                >
                  <span>Overview</span>
                  <ArrowRight className="h-3 w-3 text-[var(--cae-accent-primary)]" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('parts')}
                  className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase cursor-pointer"
                >
                  <span>Parts & Health</span>
                  <ArrowRight className="h-3 w-3 text-[var(--cae-accent-primary)]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] px-3 py-2.5 space-y-1.5">
        <ComplexControlCard
          active={appliedStatusMsg !== null}
          labelPrefix="Sync Twin"
          hint="Pushes your custom 24-part build into the live driving simulator."
        >
          <button
            type="button"
            disabled={applying}
            data-active="true"
            data-tone="cyan"
            onClick={onApplyAndDrive}
            className="cae-detent w-full h-7 px-2.5 gap-1.5 text-[10.5px] cae-status font-semibold uppercase tracking-wider cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{applying ? 'APPLYING CAR BUILD...' : 'Apply & Drive This Car'}</span>
          </button>
        </ComplexControlCard>

        <div className="grid grid-cols-2 gap-1.5">
          <ComplexControlCard
            active={testBenchResult !== null}
            labelPrefix="Bench Test"
            hint="Runs 4 Indian acceleration, range, heat soak, and clearance physics tests."
          >
            <button
              type="button"
              disabled={testing}
              onClick={onRunAutomatedTest}
              className="cae-detent w-full h-7 px-2 gap-1 text-[9.5px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-status-nominal)] cursor-pointer"
            >
              <FlaskConical className="h-3 w-3 shrink-0" />
              <span className="truncate">{testing ? 'TESTING...' : 'Run Car Test'}</span>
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
              className="cae-detent w-full h-7 px-2 gap-1 text-[9.5px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-accent-primary)] cursor-pointer"
            >
              <FileText className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {exportingPdf ? 'BUILDING PDF...' : 'Export PDF Report'}
              </span>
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
