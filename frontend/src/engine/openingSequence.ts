import * as THREE from 'three'
import type { DesignPartId } from '../types/telemetry'

export type OpeningPhaseId = 'reveal' | 'ghost_lift' | 'staged_explode' | 'reassembly' | 'idle'

export interface OpeningCalloutStage {
  stageIndex: number
  totalStages: number
  partId: DesignPartId
  highlightPartIds: readonly DesignPartId[]
  partName: string
  keySpec: string
  subsystemLabel: string
}

export interface OpeningSequenceEvaluation {
  active: boolean
  completed: boolean
  phase: OpeningPhaseId
  phaseCode: string
  phaseLabel: string
  progress: number
  shellOpacity: number
  shellLiftFactor: number
  partExplodeFactors: Partial<Record<DesignPartId, number>>
  activeStage: OpeningCalloutStage | null
  cameraPosition: THREE.Vector3
  cameraTarget: THREE.Vector3
}

export interface OpeningSpecOverrides {
  packSpec?: string
  eduSpec?: string
  inverterSpec?: string
  thermalSpec?: string
  chassisSpec?: string
}

export const OPENING_SEQUENCE_DURATION_S = 10.0

const DEFAULT_HERO_POS = new THREE.Vector3(4.35, 2.05, 4.05)
const DEFAULT_HERO_TARGET = new THREE.Vector3(0.0, 0.52, 0.0)
const DEFAULT_HERO_RADIUS = Math.hypot(DEFAULT_HERO_POS.x, DEFAULT_HERO_POS.z)
const DEFAULT_HERO_AZIMUTH = Math.atan2(DEFAULT_HERO_POS.z, DEFAULT_HERO_POS.x)

function clamp01(val: number): number {
  return Math.min(Math.max(val, 0.0), 1.0)
}

function smootherStep(t: number): number {
  const c = clamp01(t)
  return c * c * c * (c * (c * 6.0 - 15.0) + 10.0)
}

function windowEase(timeS: number, startS: number, endS: number): number {
  if (timeS <= startS) return 0.0
  if (timeS >= endS) return 1.0
  return smootherStep((timeS - startS) / Math.max(endS - startS, 1e-4))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function polarToCartesian(
  radius: number,
  azimuthRad: number,
  heightY: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.set(Math.cos(azimuthRad) * radius, heightY, Math.sin(azimuthRad) * radius)
  return out
}

const CALLOUT_STAGES: ReadonlyArray<
  OpeningCalloutStage & { startS: number; endS: number; rampStartS: number; rampEndS: number }
> = [
  {
    stageIndex: 0,
    totalStages: 5,
    startS: 4.6,
    endS: 5.28,
    rampStartS: 4.6,
    rampEndS: 5.05,
    partId: 'battery_pack',
    highlightPartIds: ['battery_pack', 'battery_thermal_plate', 'bms_controller'],
    partName: 'TRACTION BATTERY PACK',
    keySpec: '16-Mod Extruded Tray · Copper Busbars · BMS & Serpentine Cold Plate',
    subsystemLabel: 'ENERGY & HV STORAGE',
  },
  {
    stageIndex: 1,
    totalStages: 5,
    startS: 5.28,
    endS: 5.96,
    rampStartS: 5.02,
    rampEndS: 5.52,
    partId: 'pmsm_motor',
    highlightPartIds: ['pmsm_motor', 'reduction_gearbox'],
    partName: 'ELECTRIC DRIVE UNIT (EDU)',
    keySpec: 'Ribbed PMSM Casing · Helical Gearset · Diff & Forged Half-Shafts',
    subsystemLabel: 'ELECTRIC DRIVE',
  },
  {
    stageIndex: 2,
    totalStages: 5,
    startS: 5.96,
    endS: 6.64,
    rampStartS: 5.7,
    rampEndS: 6.2,
    partId: 'traction_inverter',
    highlightPartIds: [
      'traction_inverter',
      'hv_busbar_harness',
      'hv_pdu_junction',
      'dcdc_converter',
      'obc_charger',
    ],
    partName: 'SIC INVERTER & HV BUS',
    keySpec: 'Finned Cast SiC Inverter · DC-Link Cap · Shielded HV Glands',
    subsystemLabel: 'POWER ELECTRONICS',
  },
  {
    stageIndex: 3,
    totalStages: 5,
    startS: 6.64,
    endS: 7.32,
    rampStartS: 6.38,
    rampEndS: 6.9,
    partId: 'cooling_loop',
    highlightPartIds: ['cooling_loop', 'hvac_heat_pump', 'radiator_fan_module'],
    partName: 'DUAL THERMAL LOOP',
    keySpec: 'Louvered Condenser · Volute Pump · Chiller · Octovalve Manifold',
    subsystemLabel: 'THERMAL MANAGEMENT',
  },
  {
    stageIndex: 4,
    totalStages: 5,
    startS: 7.32,
    endS: 8.0,
    rampStartS: 7.06,
    rampEndS: 7.64,
    partId: 'suspension_struts',
    highlightPartIds: [
      'suspension_struts',
      'brake_system',
      'tyres_hubs',
      'eps_steering_rack',
      'body_safety_cage',
    ],
    partName: 'COILOVER CHASSIS & BRAKES',
    keySpec: 'Hydroformed Subframe · Helical Coilovers · Cross-Drilled Rotors',
    subsystemLabel: 'CHASSIS & DYNAMICS',
  },
]

export class OpeningSequenceController {
  private active = false
  private completed = false
  private elapsedS = 0.0
  private specOverrides: OpeningSpecOverrides = {}

  private readonly tmpPos = new THREE.Vector3()
  private readonly tmpTarget = new THREE.Vector3()
  private readonly tmpEndPhase3Pos = new THREE.Vector3()
  private readonly tmpEndPhase3Target = new THREE.Vector3()

  start(): void {
    this.active = true
    this.completed = false
    this.elapsedS = 0.0
  }

  cancel(): void {
    this.active = false
    this.completed = true
  }

  isActive(): boolean {
    return this.active
  }

  hasCompleted(): boolean {
    return this.completed
  }

  setSpecOverrides(overrides: OpeningSpecOverrides): void {
    this.specOverrides = overrides
  }

  private resolveKeySpec(stage: OpeningCalloutStage): string {
    if (stage.partId === 'battery_pack' && this.specOverrides.packSpec) {
      return this.specOverrides.packSpec
    }
    if (stage.partId === 'pmsm_motor' && this.specOverrides.eduSpec) {
      return this.specOverrides.eduSpec
    }
    if (stage.partId === 'traction_inverter' && this.specOverrides.inverterSpec) {
      return this.specOverrides.inverterSpec
    }
    if (stage.partId === 'cooling_loop' && this.specOverrides.thermalSpec) {
      return this.specOverrides.thermalSpec
    }
    if (stage.partId === 'suspension_struts' && this.specOverrides.chassisSpec) {
      return this.specOverrides.chassisSpec
    }
    return stage.keySpec
  }

  advance(dtS: number, restXRayOpacity = 0.18): OpeningSequenceEvaluation {
    if (!this.active) {
      return {
        active: false,
        completed: this.completed,
        phase: 'idle',
        phaseCode: 'READY',
        phaseLabel: 'Interactive Inspection',
        progress: 1.0,
        shellOpacity: restXRayOpacity,
        shellLiftFactor: 0.0,
        partExplodeFactors: {},
        activeStage: null,
        cameraPosition: this.tmpPos.copy(DEFAULT_HERO_POS),
        cameraTarget: this.tmpTarget.copy(DEFAULT_HERO_TARGET),
      }
    }

    this.elapsedS = Math.min(this.elapsedS + dtS, OPENING_SEQUENCE_DURATION_S)
    const t = this.elapsedS
    const overallProgress = clamp01(t / OPENING_SEQUENCE_DURATION_S)

    // Precompute exact end pose of Phase 3 for seamless transition into HERO ISO view
    const p3AzEnd = 1.02
    const p3RadEnd = 5.1
    const p3HeightEnd = 2.12
    polarToCartesian(p3RadEnd, p3AzEnd, p3HeightEnd, this.tmpEndPhase3Pos)
    this.tmpEndPhase3Target.set(0.04, 0.5, 0.0)

    let phase: OpeningPhaseId = 'reveal'
    let phaseCode = '01 / 04'
    let phaseLabel = 'Studio Silhouette Sweep'
    let shellOpacity = 0.56
    let shellLiftFactor = 0.0
    const partExplodeFactors: Partial<Record<DesignPartId, number>> = {}
    let activeStage: OpeningCalloutStage | null = null

    if (t < 2.2) {
      // Phase 1 (0 - 2.2s): Low-angle automotive studio sweep across exterior body silhouette
      const u = windowEase(t, 0.0, 2.2)
      phase = 'reveal'
      phaseCode = '01 / 04'
      phaseLabel = 'Studio Silhouette Sweep'
      shellOpacity = lerp(1.0, 0.96, u)
      shellLiftFactor = 0.0

      const az = lerp(-0.35, 0.48, u)
      const rad = lerp(4.45, 4.72, u)
      const height = lerp(0.86, 1.24, u)
      polarToCartesian(rad, az, height, this.tmpPos)
      this.tmpTarget.set(lerp(0.12, 0.03, u), lerp(0.5, 0.52, u), 0.0)
    } else if (t < 4.6) {
      // Phase 2 (2.2 - 4.6s): Restrained X-ray transparency transition & canopy lift
      const u = windowEase(t, 2.2, 4.6)
      phase = 'ghost_lift'
      phaseCode = '02 / 04'
      phaseLabel = 'X-Ray Mechanical Peel'
      shellOpacity = lerp(0.96, 0.14, u)
      shellLiftFactor = u * 0.85

      const az = lerp(0.48, 0.64, u)
      const rad = lerp(4.72, 5.0, u)
      const height = lerp(1.24, 1.84, u)
      polarToCartesian(rad, az, height, this.tmpPos)
      this.tmpTarget.set(lerp(0.03, 0.02, u), lerp(0.52, 0.53, u), 0.0)
    } else if (t < 8.0) {
      // Phase 3 (4.6 - 8.0s): Restrained multi-axis CAD separation & subsystem trace
      const u = windowEase(t, 4.6, 8.0)
      phase = 'staged_explode'
      phaseCode = '03 / 04'
      phaseLabel = 'Staged Subsystem Trace'
      shellOpacity = 0.14
      shellLiftFactor = 0.85

      const az = lerp(0.64, p3AzEnd, u)
      const rad = lerp(5.0, p3RadEnd, u)
      const height = lerp(1.84, p3HeightEnd, u)
      polarToCartesian(rad, az, height, this.tmpPos)
      this.tmpTarget.set(lerp(0.02, 0.04, u), lerp(0.53, 0.5, u), 0.0)

      for (const stage of CALLOUT_STAGES) {
        const expFactor = windowEase(t, stage.rampStartS, stage.rampEndS) * 0.92
        for (const pid of stage.highlightPartIds) {
          partExplodeFactors[pid] = expFactor
        }
        if (t >= stage.startS && t < stage.endS) {
          activeStage = {
            stageIndex: stage.stageIndex,
            totalStages: stage.totalStages,
            partId: stage.partId,
            highlightPartIds: stage.highlightPartIds,
            partName: stage.partName,
            keySpec: this.resolveKeySpec(stage),
            subsystemLabel: stage.subsystemLabel,
          }
        }
      }
    } else {
      // Phase 4 (8.0 - 10.0s): Precision reassembly into interactive hero ISO inspection angle
      const u = windowEase(t, 8.0, 10.0)
      const collapse = 1.0 - u
      phase = 'reassembly'
      phaseCode = '04 / 04'
      phaseLabel = 'Hero Studio Settlement'
      shellOpacity = lerp(0.14, restXRayOpacity, u)
      shellLiftFactor = collapse * 0.85

      for (const stage of CALLOUT_STAGES) {
        for (const pid of stage.highlightPartIds) {
          partExplodeFactors[pid] = collapse * 0.92
        }
      }

      const az = lerp(p3AzEnd, DEFAULT_HERO_AZIMUTH, u)
      const rad = lerp(p3RadEnd, DEFAULT_HERO_RADIUS, u)
      const height = lerp(p3HeightEnd, DEFAULT_HERO_POS.y, u)
      polarToCartesian(rad, az, height, this.tmpPos)
      this.tmpTarget.lerpVectors(this.tmpEndPhase3Target, DEFAULT_HERO_TARGET, u)
    }

    if (t >= OPENING_SEQUENCE_DURATION_S) {
      this.active = false
      this.completed = true
      return {
        active: false,
        completed: true,
        phase: 'idle',
        phaseCode: 'READY',
        phaseLabel: 'Interactive Inspection',
        progress: 1.0,
        shellOpacity: restXRayOpacity,
        shellLiftFactor: 0.0,
        partExplodeFactors: {},
        activeStage: null,
        cameraPosition: this.tmpPos.copy(DEFAULT_HERO_POS),
        cameraTarget: this.tmpTarget.copy(DEFAULT_HERO_TARGET),
      }
    }

    return {
      active: true,
      completed: false,
      phase,
      phaseCode,
      phaseLabel,
      progress: overallProgress,
      shellOpacity,
      shellLiftFactor,
      partExplodeFactors,
      activeStage,
      cameraPosition: this.tmpPos,
      cameraTarget: this.tmpTarget,
    }
  }
}
