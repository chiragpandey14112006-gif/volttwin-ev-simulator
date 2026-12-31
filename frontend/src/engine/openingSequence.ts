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
    startS: 4.5,
    endS: 5.2,
    rampStartS: 4.5,
    rampEndS: 4.95,
    partId: 'battery_pack',
    highlightPartIds: ['battery_pack', 'battery_thermal_plate', 'bms_controller'],
    partName: 'TRACTION BATTERY PACK',
    keySpec: '45 kWh LFP · 16-Mod Extruded Tray · Serpentine Cold Plate',
    subsystemLabel: 'ENERGY & HV STORAGE',
  },
  {
    stageIndex: 1,
    totalStages: 5,
    startS: 5.2,
    endS: 5.9,
    rampStartS: 4.95,
    rampEndS: 5.45,
    partId: 'pmsm_motor',
    highlightPartIds: ['pmsm_motor', 'reduction_gearbox'],
    partName: 'ELECTRIC DRIVE UNIT (EDU)',
    keySpec: 'Hairpin PMSM · 8.9:1 Helical Gearset · Pleated CV Axles',
    subsystemLabel: 'ELECTRIC DRIVE',
  },
  {
    stageIndex: 2,
    totalStages: 5,
    startS: 5.9,
    endS: 6.6,
    rampStartS: 5.65,
    rampEndS: 6.18,
    partId: 'traction_inverter',
    highlightPartIds: [
      'traction_inverter',
      'hv_busbar_harness',
      'hv_pdu_junction',
      'dcdc_converter',
      'obc_charger',
    ],
    partName: 'SIC INVERTER & HV BUS',
    keySpec: '6-Pack MOSFET · DC-Link Cap Bank · Flanged HV Harness',
    subsystemLabel: 'POWER ELECTRONICS',
  },
  {
    stageIndex: 3,
    totalStages: 5,
    startS: 6.6,
    endS: 7.3,
    rampStartS: 6.35,
    rampEndS: 6.88,
    partId: 'cooling_loop',
    highlightPartIds: ['cooling_loop', 'hvac_heat_pump', 'radiator_fan_module'],
    partName: 'DUAL THERMAL LOOP',
    keySpec: 'LT/AC Condenser Cores · Chiller Block · 5-Way Heat Valve',
    subsystemLabel: 'THERMAL MANAGEMENT',
  },
  {
    stageIndex: 4,
    totalStages: 5,
    startS: 7.3,
    endS: 8.0,
    rampStartS: 7.05,
    rampEndS: 7.62,
    partId: 'suspension_struts',
    highlightPartIds: [
      'suspension_struts',
      'brake_system',
      'tyres_hubs',
      'eps_steering_rack',
      'body_safety_cage',
    ],
    partName: 'COILOVER CHASSIS & BRAKES',
    keySpec: 'Hydroformed Subframe · Helical Struts · Cross-Drilled Rotors',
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

    // Precompute exact end pose of Phase 3 so Phase 4 blends smoothly into HERO ISO without jumps
    const p3AzEnd = 1.04
    const p3RadEnd = 5.15
    const p3HeightEnd = 2.18
    polarToCartesian(p3RadEnd, p3AzEnd, p3HeightEnd, this.tmpEndPhase3Pos)
    this.tmpEndPhase3Target.set(0.05, 0.48, 0.0)

    let phase: OpeningPhaseId = 'reveal'
    let phaseCode = '01 / 04'
    let phaseLabel = 'Studio Reveal Sweep'
    let shellOpacity = 0.56
    let shellLiftFactor = 0.0
    const partExplodeFactors: Partial<Record<DesignPartId, number>> = {}
    let activeStage: OpeningCalloutStage | null = null

    if (t < 2.0) {
      // Phase 1 (0 - 2.0s): Solid painted EV under softbox lighting on low-angle studio reveal arc
      const u = windowEase(t, 0.0, 2.0)
      phase = 'reveal'
      phaseCode = '01 / 04'
      phaseLabel = 'Studio Reveal Sweep'
      shellOpacity = lerp(1.0, 0.96, u)
      shellLiftFactor = 0.0

      const az = lerp(-0.28, 0.42, u)
      const rad = lerp(4.35, 4.65, u)
      const height = lerp(0.88, 1.18, u)
      polarToCartesian(rad, az, height, this.tmpPos)
      this.tmpTarget.set(lerp(0.15, 0.04, u), lerp(0.48, 0.52, u), 0.0)
    } else if (t < 4.5) {
      // Phase 2 (2.0 - 4.5s): Architectural X-ray wireframe ghosting + upward Y shell lift
      const u = windowEase(t, 2.0, 4.5)
      phase = 'ghost_lift'
      phaseCode = '02 / 04'
      phaseLabel = 'Body Shell X-Ray & Canopy Lift'
      shellOpacity = lerp(0.96, 0.14, u)
      shellLiftFactor = u

      const az = lerp(0.42, 0.62, u)
      const rad = lerp(4.65, 5.05, u)
      const height = lerp(1.18, 1.88, u)
      polarToCartesian(rad, az, height, this.tmpPos)
      this.tmpTarget.set(lerp(0.04, 0.02, u), lerp(0.52, 0.54, u), 0.0)
    } else if (t < 8.0) {
      // Phase 3 (4.5 - 8.0s): Staged multi-axis CAD explosion & sequential technical callouts
      const u = windowEase(t, 4.5, 8.0)
      phase = 'staged_explode'
      phaseCode = '03 / 04'
      phaseLabel = 'Staged CAD Explode & Subsystem Trace'
      shellOpacity = 0.14
      shellLiftFactor = 1.0

      const az = lerp(0.62, p3AzEnd, u)
      const rad = lerp(5.05, p3RadEnd, u)
      const height = lerp(1.88, p3HeightEnd, u)
      polarToCartesian(rad, az, height, this.tmpPos)
      this.tmpTarget.set(lerp(0.02, 0.05, u), lerp(0.54, 0.48, u), 0.0)

      for (const stage of CALLOUT_STAGES) {
        const expFactor = windowEase(t, stage.rampStartS, stage.rampEndS)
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
      phaseLabel = 'Precision Reassembly & Hero Handoff'
      shellOpacity = lerp(0.14, restXRayOpacity, u)
      shellLiftFactor = collapse

      for (const stage of CALLOUT_STAGES) {
        for (const pid of stage.highlightPartIds) {
          partExplodeFactors[pid] = collapse
        }
      }

      // Smooth polar curve from Phase 3 end pose right to exact CAMERA_PRESETS.iso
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
