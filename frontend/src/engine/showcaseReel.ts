import * as THREE from 'three'
import type { AutoDemoStepMeta } from '../components/AutoDemoCaptionBar'
import type { SectionCutState } from './ViewportEngine'

export type ShowcaseCueId =
  | 'beat_0_morph_start'
  | 'beat_0_morph_swap'
  | 'beat_1_xray_peel'
  | 'beat_2_explode'
  | 'beat_3_battery_bench'
  | 'beat_4_edu_bench'
  | 'beat_5_thermal_live'

export interface ShowcaseChapterDef {
  meta: AutoDemoStepMeta
  startS: number
  endS: number
}

export interface ShowcaseReelUIState {
  active: boolean
  chapter: AutoDemoStepMeta
  progressPct: number
}

export interface ShowcaseReelEvaluation {
  active: boolean
  elapsedS: number
  chapter: AutoDemoStepMeta
  chapterProgressPct: number
  isBenchBeat: boolean
  shellOpacity: number
  explodeFactor: number
  internalExplodeFactor: number
  sectionCut: SectionCutState
  vehicleAzimuthRad: number
  vehicleRadius: number
  vehicleHeightY: number
  vehicleTarget: THREE.Vector3
  benchAzimuthRad: number
  benchElevation: number
  benchDistanceScale: number
}

export const SHOWCASE_REEL_DURATION_S = 39.0

export const SHOWCASE_CHAPTERS: readonly ShowcaseChapterDef[] = [
  {
    startS: 0.0,
    endS: 6.0,
    meta: {
      stepIndex: 0,
      totalSteps: 6,
      codeLabel: '01 / 06',
      title: 'VEHICLE ARCHITECTURE MORPH',
      phaseTag: 'BODY SWAP',
      caption:
        'Seamless 3D vehicle swap morphing wheelbase, track, roofline, and turbine alloys on the live road stage.',
    },
  },
  {
    startS: 6.0,
    endS: 11.5,
    meta: {
      stepIndex: 1,
      totalSteps: 6,
      codeLabel: '02 / 06',
      title: 'BODY SHELL X-RAY PEEL',
      phaseTag: 'X-RAY CAD',
      caption:
        'Peeling painted exterior panels into blueprint translucency to expose active HV harnesses and coolant loops.',
    },
  },
  {
    startS: 11.5,
    endS: 18.0,
    meta: {
      stepIndex: 2,
      totalSteps: 6,
      codeLabel: '03 / 06',
      title: 'FULL MECHANICAL EXPLODE',
      phaseTag: 'CHASSIS EXPLODE',
      caption:
        'Expanding all 24 modular subsystems along physical installation vectors with live rotating drivetrain hardware.',
    },
  },
  {
    startS: 18.0,
    endS: 25.0,
    meta: {
      stepIndex: 3,
      totalSteps: 6,
      codeLabel: '04 / 06',
      title: 'HV BATTERY BENCH & SECTION-CUT',
      phaseTag: 'PACK BENCH',
      caption:
        'Macro turntable close-up: internal cover/busbar explode followed by live X-axis cross-section slice through cells.',
    },
  },
  {
    startS: 25.0,
    endS: 32.0,
    meta: {
      stepIndex: 4,
      totalSteps: 6,
      codeLabel: '05 / 06',
      title: 'EDU BENCH & HELICAL GEAR SLICE',
      phaseTag: 'EDU BENCH',
      caption:
        'Standalone Electric Drive Unit close-up with copper hairpin stator explode, 8.9:1 spinning gears, and Z-section cut.',
    },
  },
  {
    startS: 32.0,
    endS: 39.0,
    meta: {
      stepIndex: 5,
      totalSteps: 6,
      codeLabel: '06 / 06',
      title: 'LIVE THERMAL TELEMETRY & FLOW',
      phaseTag: 'LIVE THERMAL',
      caption:
        '45°C summer heatwave telemetry: physics-driven thermal shaders across 16 pack modules, rotors, and EDU housing.',
    },
  },
]

interface CueScheduleItem {
  timeS: number
  cue: ShowcaseCueId
}

const CUE_SCHEDULE: readonly CueScheduleItem[] = [
  { timeS: 0.0, cue: 'beat_0_morph_start' },
  { timeS: 2.5, cue: 'beat_0_morph_swap' },
  { timeS: 6.0, cue: 'beat_1_xray_peel' },
  { timeS: 11.5, cue: 'beat_2_explode' },
  { timeS: 18.0, cue: 'beat_3_battery_bench' },
  { timeS: 25.0, cue: 'beat_4_edu_bench' },
  { timeS: 32.0, cue: 'beat_5_thermal_live' },
]

function clamp01(v: number): number {
  return Math.min(Math.max(v, 0.0), 1.0)
}

function smootherStep(t: number): number {
  const c = clamp01(t)
  return c * c * c * (c * (c * 6.0 - 15.0) + 10.0)
}

function win(t: number, startS: number, endS: number): number {
  if (t <= startS) return 0.0
  if (t >= endS) return 1.0
  return smootherStep((t - startS) / Math.max(endS - startS, 1e-4))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/**
 * Frame-accurate 60 FPS cinematic camera and CAD animation director for Showcase Reel Mode.
 * Drives polar camera paths, X-ray shell peel, chassis explode, standalone bench internal explode,
 * and cross-section sweeps synchronously inside ViewportEngine.renderFrame(dt).
 */
export class ShowcaseReelController {
  private active = false
  private elapsedS = 0.0
  private nextCueIdx = 0
  private currentShellOpacity = 1.0
  private readonly targetVec = new THREE.Vector3(0.0, 0.54, 0.0)

  start(): ShowcaseCueId[] {
    this.active = true
    this.elapsedS = 0.0
    this.nextCueIdx = 1
    this.currentShellOpacity = 1.0
    return ['beat_0_morph_start']
  }

  stop(): void {
    this.active = false
    this.elapsedS = 0.0
    this.nextCueIdx = 0
    this.currentShellOpacity = 0.18
  }

  isActive(): boolean {
    return this.active
  }

  getCurrentShellOpacity(): number {
    return this.currentShellOpacity
  }

  advance(dtS: number): {
    evalRes: ShowcaseReelEvaluation
    triggeredCues: ShowcaseCueId[]
  } {
    const triggeredCues: ShowcaseCueId[] = []
    if (!this.active) {
      return {
        triggeredCues,
        evalRes: {
          active: false,
          elapsedS: 0,
          chapter: SHOWCASE_CHAPTERS[0].meta,
          chapterProgressPct: 0,
          isBenchBeat: false,
          shellOpacity: 0.18,
          explodeFactor: 0,
          internalExplodeFactor: 0,
          sectionCut: { enabled: false, axis: 'x', position: 0.5, flipped: false },
          vehicleAzimuthRad: -0.58,
          vehicleRadius: 4.55,
          vehicleHeightY: 0.95,
          vehicleTarget: this.targetVec.set(0.0, 0.54, 0.0),
          benchAzimuthRad: 0.78,
          benchElevation: 0.36,
          benchDistanceScale: 1.0,
        },
      }
    }

    const nextElapsed = this.elapsedS + dtS
    if (nextElapsed >= SHOWCASE_REEL_DURATION_S) {
      while (this.nextCueIdx < CUE_SCHEDULE.length) {
        triggeredCues.push(CUE_SCHEDULE[this.nextCueIdx].cue)
        this.nextCueIdx += 1
      }
      this.elapsedS = nextElapsed % SHOWCASE_REEL_DURATION_S
      this.nextCueIdx = 0
    } else {
      this.elapsedS = nextElapsed
    }

    while (
      this.nextCueIdx < CUE_SCHEDULE.length &&
      this.elapsedS >= CUE_SCHEDULE[this.nextCueIdx].timeS
    ) {
      triggeredCues.push(CUE_SCHEDULE[this.nextCueIdx].cue)
      this.nextCueIdx += 1
    }

    const t = this.elapsedS
    let chapterDef = SHOWCASE_CHAPTERS[SHOWCASE_CHAPTERS.length - 1]
    for (const ch of SHOWCASE_CHAPTERS) {
      if (t >= ch.startS && t < ch.endS) {
        chapterDef = ch
        break
      }
    }
    const chapterSpan = Math.max(chapterDef.endS - chapterDef.startS, 1e-4)
    const chapterProgressPct = clamp01((t - chapterDef.startS) / chapterSpan) * 100.0

    let isBenchBeat = false
    let shellOpacity = 0.16
    let explodeFactor = 0.0
    let internalExplodeFactor = 0.0
    let sectionCut: SectionCutState = {
      enabled: false,
      axis: 'x',
      position: 0.5,
      flipped: false,
    }

    let vehicleAzimuthRad = -0.58
    let vehicleRadius = 4.55
    let vehicleHeightY = 0.95
    this.targetVec.set(0.0, 0.54, 0.0)

    let benchAzimuthRad = 0.78
    let benchElevation = 0.36
    let benchDistanceScale = 1.0

    if (t < 6.0) {
      // Beat 0: Architecture Morph under solid studio lighting
      const u = win(t, 0.0, 6.0)
      shellOpacity = 1.0
      vehicleAzimuthRad = lerp(-0.58, 0.88, u)
      vehicleRadius = lerp(4.55, 4.75, Math.sin(u * Math.PI * 0.7))
      vehicleHeightY = lerp(0.95, 1.55, u)
      this.targetVec.set(lerp(0.1, 0.0, u), 0.54, 0.0)
    } else if (t < 11.5) {
      // Beat 1: Body Shell X-Ray Peel
      const u = win(t, 6.0, 11.5)
      shellOpacity = lerp(1.0, 0.15, win(t, 6.0, 8.9))
      vehicleAzimuthRad = lerp(0.88, 1.72, u)
      vehicleRadius = lerp(4.75, 4.6, u)
      vehicleHeightY = lerp(1.55, 2.08, u)
      this.targetVec.set(0.0, lerp(0.54, 0.48, u), 0.0)
    } else if (t < 18.0) {
      // Beat 2: Full Mechanical Explode & Flyby
      const u = win(t, 11.5, 18.0)
      shellOpacity = 0.14
      const rampUp = win(t, 11.5, 13.8)
      const rampDown = win(t, 16.2, 18.0)
      explodeFactor = rampUp * (1.0 - rampDown) * 0.94
      vehicleAzimuthRad = lerp(1.72, 2.92, u)
      vehicleRadius = lerp(4.6, 5.28, Math.sin(u * Math.PI))
      vehicleHeightY = lerp(2.08, 1.98, u)
      this.targetVec.set(lerp(0.0, 0.12, Math.sin(u * Math.PI)), 0.46, 0.0)
    } else if (t < 25.0) {
      // Beat 3: Standalone Battery Pack Bench + Internal Explode + X-Axis Section-Cut
      isBenchBeat = true
      const u = win(t, 18.0, 25.0)
      const openExp = win(t, 18.3, 20.8)
      const settleForSlice = win(t, 21.7, 22.8)
      internalExplodeFactor = openExp * lerp(1.0, 0.26, settleForSlice)
      benchAzimuthRad = lerp(0.68, 2.18, u)
      benchElevation = lerp(0.42, 0.26, Math.sin(u * Math.PI))
      benchDistanceScale = lerp(1.06, 0.86, Math.sin(u * Math.PI * 0.85))
      if (t >= 21.6) {
        const sU = win(t, 21.6, 24.8)
        sectionCut = {
          enabled: true,
          axis: 'x',
          position: lerp(0.16, 0.82, Math.sin(sU * Math.PI * 0.85)),
          flipped: false,
        }
      }
    } else if (t < 32.0) {
      // Beat 4: Standalone EDU Bench + Internal Explode + Z-Axis Section-Cut
      isBenchBeat = true
      const u = win(t, 25.0, 32.0)
      const openExp = win(t, 25.3, 27.6)
      const settleForSlice = win(t, 28.4, 29.4)
      internalExplodeFactor = openExp * lerp(1.0, 0.3, settleForSlice)
      benchAzimuthRad = lerp(-0.62, 1.05, u)
      benchElevation = lerp(0.28, 0.38, Math.sin(u * Math.PI))
      benchDistanceScale = lerp(1.0, 0.84, Math.sin(u * Math.PI * 0.9))
      if (t >= 28.4) {
        const sU = win(t, 28.4, 31.8)
        sectionCut = {
          enabled: true,
          axis: 'z',
          position: lerp(0.2, 0.78, sU),
          flipped: false,
        }
      }
    } else {
      // Beat 5: Live Thermal Telemetry Heatwave Finale + seamless loop wrap back to Beat 0
      const u = win(t, 32.0, 39.0)
      const loopRestore = win(t, 37.6, 39.0)
      shellOpacity = lerp(0.16, 1.0, loopRestore)
      explodeFactor = lerp(0.24, 0.0, win(t, 36.2, 38.2))
      // Wrap continuously from 2.92 rad -> 5.703 rad (-0.58 + 2*PI) so Beat 5 -> Beat 0 has zero seam
      vehicleAzimuthRad = lerp(2.92, -0.58 + Math.PI * 2.0, u)
      vehicleRadius = lerp(4.45, 4.55, u)
      vehicleHeightY = lerp(1.75, 0.95, u)
      this.targetVec.set(lerp(0.0, 0.1, loopRestore), lerp(0.42, 0.54, loopRestore), 0.0)
    }

    this.currentShellOpacity = shellOpacity
    return {
      triggeredCues,
      evalRes: {
        active: true,
        elapsedS: t,
        chapter: chapterDef.meta,
        chapterProgressPct,
        isBenchBeat,
        shellOpacity,
        explodeFactor,
        internalExplodeFactor,
        sectionCut,
        vehicleAzimuthRad,
        vehicleRadius,
        vehicleHeightY,
        vehicleTarget: this.targetVec,
        benchAzimuthRad,
        benchElevation,
        benchDistanceScale,
      },
    }
  }
}
