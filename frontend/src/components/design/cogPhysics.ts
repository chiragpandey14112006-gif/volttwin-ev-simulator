import type {
  BodyStyle,
  DesignPartId,
  VehicleProportions,
} from '../../types/telemetry'
import type {
  DesignV2PartItem,
  DesignV2TestBenchResult,
  DesignV2ValidationResult,
} from './types'

export interface VehicleWeightBalance {
  frontPct: number
  rearPct: number
  cogXM: number
  cogYM: number
  cogZM: number
  cogHeightMm: number
  totalMassKg: number
}

export interface SwapDeltaInfo {
  id: number
  title: string
  subtitle: string
  massDeltaKg: number
  rangeDeltaKm: number
  costDeltaLakhs: number
}

interface MountOffsetSpec {
  /** Longitudinal offset as fraction of half-wheelbase (+1 = front axle, -1 = rear axle) */
  xHalfWb: number
  /** Height offset in meters: 'floor' uses clearance + offset, 'absolute' uses fixed yM */
  yMode: 'floor' | 'absolute'
  yM: number
  zM: number
}

const DEFAULT_PART_MOUNT_OFFSETS: Record<DesignPartId, MountOffsetSpec> = {
  battery_pack: { xHalfWb: -0.06, yMode: 'floor', yM: 0.09, zM: 0.0 },
  bms_controller: { xHalfWb: -0.64, yMode: 'floor', yM: 0.19, zM: 0.0 },
  obc_charger: { xHalfWb: 0.78, yMode: 'floor', yM: 0.36, zM: -0.15 },
  ccs2_charge_port: { xHalfWb: 0.96, yMode: 'absolute', yM: 0.68, zM: 0.62 },
  pmsm_motor: { xHalfWb: 0.94, yMode: 'absolute', yM: 0.345, zM: 0.0 },
  reduction_gearbox: { xHalfWb: 0.92, yMode: 'absolute', yM: 0.335, zM: -0.14 },
  traction_inverter: { xHalfWb: 0.86, yMode: 'absolute', yM: 0.56, zM: 0.06 },
  hv_busbar_harness: { xHalfWb: 0.12, yMode: 'floor', yM: 0.14, zM: 0.0 },
  vcu_controller: { xHalfWb: 0.44, yMode: 'absolute', yM: 0.66, zM: 0.34 },
  hv_pdu_junction: { xHalfWb: 0.62, yMode: 'absolute', yM: 0.48, zM: 0.08 },
  dcdc_converter: { xHalfWb: 0.82, yMode: 'absolute', yM: 0.52, zM: 0.2 },
  aux_12v_battery: { xHalfWb: 0.92, yMode: 'absolute', yM: 0.5, zM: 0.46 },
  cooling_loop: { xHalfWb: 0.42, yMode: 'floor', yM: 0.16, zM: 0.0 },
  hvac_heat_pump: { xHalfWb: 0.68, yMode: 'absolute', yM: 0.62, zM: -0.06 },
  radiator_fan_module: { xHalfWb: 1.18, yMode: 'absolute', yM: 0.46, zM: 0.0 },
  battery_thermal_plate: { xHalfWb: -0.06, yMode: 'floor', yM: 0.02, zM: 0.0 },
  brake_system: { xHalfWb: 0.0, yMode: 'absolute', yM: 0.345, zM: 0.0 },
  abs_esp_module: { xHalfWb: 0.58, yMode: 'absolute', yM: 0.6, zM: -0.36 },
  suspension_struts: { xHalfWb: 0.0, yMode: 'absolute', yM: 0.5, zM: 0.0 },
  tyres_hubs: { xHalfWb: 0.0, yMode: 'absolute', yM: 0.345, zM: 0.0 },
  body_safety_cage: { xHalfWb: -0.05, yMode: 'floor', yM: 0.56, zM: 0.0 },
  underbody_skid_plate: { xHalfWb: -0.02, yMode: 'floor', yM: -0.01, zM: 0.0 },
  eps_steering_rack: { xHalfWb: 0.86, yMode: 'absolute', yM: 0.32, zM: 0.0 },
  adas_tcu_suite: { xHalfWb: 0.25, yMode: 'absolute', yM: 1.24, zM: 0.0 },
}

export function computeEstimatedRangeKm(
  validation: DesignV2ValidationResult | null,
  selectedParts: Partial<Record<DesignPartId, string>>,
  testBenchResult?: DesignV2TestBenchResult | null,
): number {
  const tbRange = testBenchResult?.benchmarks.find(
    (b) => b.benchmark_id === 'indian_mixed_range',
  )?.measured_value
  if (tbRange !== undefined) return tbRange

  const specs = validation?.vehicle_specs
  const bom = validation?.bom
  const installedFactor = Object.keys(selectedParts).length > 0 ? 1 : 0.9
  const curbMassKg = bom?.total_curb_mass_kg ?? 1538
  const packKwh = specs?.pack_capacity_kwh ?? 45 * installedFactor
  const netEffPct = specs?.net_efficiency_delta_pct ?? 4.3
  const dragCd = specs?.drag_coefficient ?? 0.31

  const estWhPerKm = Math.max(
    98,
    126 *
      (0.45 + 0.55 * (curbMassKg / 1540)) *
      (0.7 + 0.3 * (dragCd / 0.31)) *
      Math.max(0.84, 1 - (netEffPct - 4.0) * 0.011),
  )
  return Math.round((packKwh * 1000 * 0.94) / estWhPerKm)
}

export function calculateDesignVehicleCoG({
  parts,
  selectedParts,
  proportions,
  bodyStyle,
  curbMassFallbackKg,
}: {
  parts: readonly DesignV2PartItem[]
  selectedParts: Partial<Record<DesignPartId, string>>
  proportions?: VehicleProportions | null
  bodyStyle: BodyStyle
  curbMassFallbackKg?: number
}): VehicleWeightBalance {
  const wheelbaseM = Math.max((proportions?.wheelbase_mm ?? 2580) / 1000, 1.8)
  const halfWbM = wheelbaseM * 0.5
  const clearanceM = Math.max((proportions?.ground_clearance_mm ?? 190) / 1000, 0.12)
  const arch = proportions?.body_archetype

  const motorSpec = selectedParts.pmsm_motor ?? ''
  const isDualMotor =
    motorSpec === 'pmsm_128kw' ||
    arch === 'coupe_suv' ||
    arch === 'pickup_utility'
  const isRwd = arch === 'fastback_sedan'

  const styleShiftXHalf =
    bodyStyle === 'micro_suv' ? 0.04 : bodyStyle === 'midsize_suv' ? -0.04 : 0.0

  let sumMass = 0
  let sumMx = 0
  let sumMy = 0
  let sumMz = 0

  for (const part of parts) {
    const specId = selectedParts[part.part_id]
    if (!specId) continue
    const opt = part.options.find((o) => o.spec_id === specId)
    if (!opt || opt.mass_kg <= 0) continue

    const spec = DEFAULT_PART_MOUNT_OFFSETS[part.part_id]
    let xHalf = spec.xHalfWb
    if (part.part_id === 'pmsm_motor' || part.part_id === 'reduction_gearbox') {
      if (isDualMotor) {
        xHalf = 0.08
      } else if (isRwd) {
        xHalf = -0.94
      }
    } else if (part.part_id === 'body_safety_cage') {
      xHalf = spec.xHalfWb + styleShiftXHalf
    }

    const xM = xHalf * halfWbM
    const yM = spec.yMode === 'floor' ? clearanceM + spec.yM : spec.yM
    const zM = spec.zM

    sumMass += opt.mass_kg
    sumMx += opt.mass_kg * xM
    sumMy += opt.mass_kg * yM
    sumMz += opt.mass_kg * zM
  }

  // Rolling chassis BIW base balance when no BOM items or baseline non-swappable trim is present
  const targetTotalKg = Math.max(curbMassFallbackKg ?? sumMass, sumMass)
  const trimMass = Math.max(0, targetTotalKg - sumMass)
  if (trimMass > 1) {
    const trimXM = styleShiftXHalf * halfWbM * 0.5
    const trimYM = clearanceM + 0.44
    sumMass += trimMass
    sumMx += trimMass * trimXM
    sumMy += trimMass * trimYM
  }

  if (sumMass <= 0.1) {
    return {
      frontPct: 50.0,
      rearPct: 50.0,
      cogXM: 0,
      cogYM: clearanceM + 0.35,
      cogZM: 0,
      cogHeightMm: Math.round((clearanceM + 0.35) * 1000),
      totalMassKg: 0,
    }
  }

  const cogXM = sumMx / sumMass
  const cogYM = Math.max(0.18, sumMy / sumMass)
  const cogZM = sumMz / sumMass

  const frontPctRaw = 50.0 + (cogXM / wheelbaseM) * 100.0
  const frontPct = Math.min(Math.max(Number(frontPctRaw.toFixed(1)), 25.0), 75.0)
  const rearPct = Number((100.0 - frontPct).toFixed(1))

  return {
    frontPct,
    rearPct,
    cogXM,
    cogYM,
    cogZM,
    cogHeightMm: Math.round(cogYM * 1000),
    totalMassKg: Math.round(sumMass),
  }
}
