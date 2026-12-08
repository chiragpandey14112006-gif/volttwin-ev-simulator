import { useCallback, useEffect, useRef, useState } from 'react'
import type { AutoDemoStepMeta } from '../components/AutoDemoCaptionBar'
import type { ViewportDisplayMode, ViewportEngine } from '../engine/ViewportEngine'
import type {
  DesignPartId,
  DriveMode,
  EnvironmentPresetId,
  FaultName,
  RegenLevel,
  RouteId,
  SpeedMultiplier,
  WorkbenchTab,
} from '../types/telemetry'
import type { ChargingPatch } from './useVoltTwinSocket'

interface AutoDemoStepDefinition {
  meta: AutoDemoStepMeta
  durationMs: number
}

export const AUTO_DEMO_STEPS: readonly AutoDemoStepDefinition[] = [
  {
    durationMs: 4500,
    meta: {
      stepIndex: 0,
      totalSteps: 7,
      codeLabel: '01 / 07',
      title: '3D DIGITAL TWIN ORBIT',
      phaseTag: 'OVERVIEW',
      caption:
        'Orbiting live 20 Hz urban digital twin with real-time 16-module battery and drivetrain physics.',
    },
  },
  {
    durationMs: 4500,
    meta: {
      stepIndex: 1,
      totalSteps: 7,
      codeLabel: '02 / 07',
      title: 'LONAVALA GHAT CLIMB & REGEN',
      phaseTag: 'CORRIDOR',
      caption:
        'Loaded Mumbai-Pune Expressway & Lonavala Ghat profile with monsoon traction and Level-3 regenerative braking.',
    },
  },
  {
    durationMs: 4500,
    meta: {
      stepIndex: 2,
      totalSteps: 7,
      codeLabel: '03 / 07',
      title: 'COOLANT PUMP FAILURE INJECTION',
      phaseTag: 'FAULT LAB',
      caption:
        'Injected coolant pump failure under 45°C summer load at 5x speed to induce rapid thermal buildup.',
    },
  },
  {
    durationMs: 5000,
    meta: {
      stepIndex: 3,
      totalSteps: 7,
      codeLabel: '04 / 07',
      title: 'XGBOOST THERMAL RISK EARLY WARNING',
      phaseTag: 'ML OBSERVER',
      caption:
        'Highlighting XGBoost predictive thermal risk score escalating ahead of peak module thermal limits.',
    },
  },
  {
    durationMs: 4500,
    meta: {
      stepIndex: 4,
      totalSteps: 7,
      codeLabel: '05 / 07',
      title: 'EXPLODED 3D HOT-PACK INSPECTION',
      phaseTag: '3D EXPLODE',
      caption:
        'Expanded exploded 3D chassis assembly and focused camera onto heated floor battery modules.',
    },
  },
  {
    durationMs: 4000,
    meta: {
      stepIndex: 5,
      totalSteps: 7,
      codeLabel: '06 / 07',
      title: 'AUTO-REPAIR & FAULT RECOVERY',
      phaseTag: 'RECOVERY',
      caption:
        'Executed automated part repair, cleared active DTC trouble codes, and restored dual-loop coolant flow.',
    },
  },
  {
    durationMs: 5500,
    meta: {
      stepIndex: 6,
      totalSteps: 7,
      codeLabel: '07 / 07',
      title: '60 KW HIGHWAY DC FAST CHARGING',
      phaseTag: 'CCS2 CHARGE',
      caption:
        'Plugged CCS2 DC fast charger at 32% SoC showing live CC-CV power flow, pin heat, and ₹ tariff billing.',
    },
  },
]

export interface UseAutoDemoActions {
  viewportRef: React.RefObject<ViewportEngine | null>
  setActiveTab: (tab: WorkbenchTab) => void
  setPlaying: (playing: boolean) => void
  setMode: (mode: DriveMode) => void
  setSpeedMult: (mult: SpeedMultiplier) => void
  setRoute: (routeId: RouteId) => void
  setRegen: (level: RegenLevel) => void
  setExplodedFactor: (factor: number) => void
  setDisplayMode: (mode: ViewportDisplayMode) => void
  setSelectedPartId: (partId: DesignPartId) => void
  setIsolatedPartId: (partId: DesignPartId | null) => void
  play: () => void
  setDriveInput: (input: { mode?: DriveMode; throttle?: number; brake?: number }) => void
  applyEnvPreset: (presetId: EnvironmentPresetId) => void
  toggleFault: (fault: FaultName, enabled?: boolean) => void
  repairAllParts: () => void
  setCharging: (patch: ChargingPatch) => void
}

export function useAutoDemo(actions: UseAutoDemoActions) {
  const [active, setActive] = useState<boolean>(false)
  const [stepIndex, setStepIndex] = useState<number>(0)
  const [highlightThermalRisk, setHighlightThermalRisk] = useState<boolean>(false)
  const [progressPct, setProgressPct] = useState<number>(0)

  const actionsRef = useRef(actions)
  const startedAtMsRef = useRef<number>(0)
  const stepStartedAtMsRef = useRef<number>(0)
  const stepCursorRef = useRef<number>(0)

  useEffect(() => {
    actionsRef.current = actions
  }, [actions])

  const applyStepEffects = useCallback((idx: number) => {
    const a = actionsRef.current
    if (idx === 0) {
      a.play()
      a.setPlaying(true)
      a.repairAllParts()
      a.toggleFault('coolant_pump_failure', false)
      a.toggleFault('aggressive_thermal_load', false)
      a.setCharging({ active: false })
      a.setMode('route')
      a.setDriveInput({ mode: 'route', throttle: 0, brake: 0 })
      a.applyEnvPreset('nominal_city')
      a.setRoute('urban_stop_go')
      a.setRegen(2)
      a.setSpeedMult(1)
      a.setIsolatedPartId(null)
      a.setDisplayMode('thermal')
      a.setExplodedFactor(0)
      a.setActiveTab('overview')
      a.viewportRef.current?.selectPart(null)
      a.viewportRef.current?.setCameraView('iso')
      a.viewportRef.current?.setAutoOrbit(true)
      setHighlightThermalRisk(false)
    } else if (idx === 1) {
      a.setActiveTab('overview')
      a.setMode('route')
      a.setRoute('mumbai_pune_corridor')
      a.applyEnvPreset('monsoon_ghat')
      a.setRegen(3)
      a.setSpeedMult(2)
      a.setExplodedFactor(0)
      a.viewportRef.current?.setCameraView('drivetrain')
      a.viewportRef.current?.setAutoOrbit(true)
      setHighlightThermalRisk(false)
    } else if (idx === 2) {
      a.setActiveTab('faults')
      a.applyEnvPreset('indian_summer_heatwave')
      a.setSpeedMult(5)
      a.toggleFault('coolant_pump_failure', true)
      a.toggleFault('aggressive_thermal_load', true)
      a.viewportRef.current?.setCameraView('iso')
      a.viewportRef.current?.setAutoOrbit(true)
      setHighlightThermalRisk(false)
    } else if (idx === 3) {
      a.setActiveTab('faults')
      a.setSpeedMult(5)
      a.viewportRef.current?.setAutoOrbit(true)
      setHighlightThermalRisk(true)
    } else if (idx === 4) {
      setHighlightThermalRisk(false)
      a.setActiveTab('parts')
      a.setSelectedPartId('battery_pack')
      a.setExplodedFactor(0.85)
      a.setDisplayMode('thermal')
      a.viewportRef.current?.selectPart('battery_pack')
      a.viewportRef.current?.setCameraView('battery')
      a.viewportRef.current?.setAutoOrbit(true)
    } else if (idx === 5) {
      setHighlightThermalRisk(false)
      a.repairAllParts()
      a.toggleFault('coolant_pump_failure', false)
      a.toggleFault('aggressive_thermal_load', false)
      a.applyEnvPreset('nominal_city')
      a.setSpeedMult(2)
      a.setExplodedFactor(0)
      a.viewportRef.current?.selectPart(null)
      a.viewportRef.current?.setCameraView('iso')
      a.viewportRef.current?.setAutoOrbit(true)
    } else if (idx === 6) {
      setHighlightThermalRisk(false)
      a.setSpeedMult(2)
      a.setMode('charging')
      a.setCharging({
        charger_id: 'dc_highway_60kw',
        soc_pct: 32,
        target_soc_pct: 80,
        active: true,
      })
      a.setActiveTab('charging')
      a.viewportRef.current?.setCameraView('iso')
      a.viewportRef.current?.setAutoOrbit(true)
    }
  }, [])

  const stopAutoDemo = useCallback(() => {
    const a = actionsRef.current
    a.viewportRef.current?.setAutoOrbit(false)
    a.setExplodedFactor(0)
    a.setIsolatedPartId(null)
    a.setSpeedMult(1)
    a.toggleFault('coolant_pump_failure', false)
    a.toggleFault('aggressive_thermal_load', false)
    a.repairAllParts()
    a.setCharging({ active: false })
    a.setMode('route')
    a.setDriveInput({ mode: 'route', throttle: 0, brake: 0 })
    setHighlightThermalRisk(false)
    setProgressPct(0)
    setStepIndex(0)
    setActive(false)
  }, [])

  const startAutoDemo = useCallback(() => {
    startedAtMsRef.current = performance.now()
    stepStartedAtMsRef.current = performance.now()
    stepCursorRef.current = 0
    setStepIndex(0)
    setProgressPct(0)
    setActive(true)
    applyStepEffects(0)
  }, [applyStepEffects])

  const toggleAutoDemo = useCallback(() => {
    if (active) {
      stopAutoDemo()
    } else {
      startAutoDemo()
    }
  }, [active, startAutoDemo, stopAutoDemo])

  useEffect(() => {
    if (!active) return

    let exited = false
    const handleExitGesture = (e: Event) => {
      if (exited) return
      if (performance.now() - startedAtMsRef.current < 160) return
      if (
        e.type === 'pointerdown' &&
        e.target instanceof Element &&
        e.target.closest('[data-auto-demo-toggle="true"]')
      ) {
        return
      }
      exited = true
      stopAutoDemo()
    }

    const attachTimer = window.setTimeout(() => {
      window.addEventListener('pointerdown', handleExitGesture, { capture: true })
      window.addEventListener('keydown', handleExitGesture, { capture: true })
    }, 140)

    const progressTimer = window.setInterval(() => {
      const idx = stepCursorRef.current
      const def = AUTO_DEMO_STEPS[idx] ?? AUTO_DEMO_STEPS[0]
      const elapsed = performance.now() - stepStartedAtMsRef.current
      if (elapsed >= def.durationMs) {
        const nextIdx = (idx + 1) % AUTO_DEMO_STEPS.length
        stepCursorRef.current = nextIdx
        stepStartedAtMsRef.current = performance.now()
        setStepIndex(nextIdx)
        setProgressPct(0)
        applyStepEffects(nextIdx)
      } else {
        setProgressPct(Math.min(100, (elapsed / def.durationMs) * 100))
      }
    }, 100)

    return () => {
      window.clearTimeout(attachTimer)
      window.clearInterval(progressTimer)
      window.removeEventListener('pointerdown', handleExitGesture, { capture: true })
      window.removeEventListener('keydown', handleExitGesture, { capture: true })
    }
  }, [active, applyStepEffects, stopAutoDemo])

  const currentStep = AUTO_DEMO_STEPS[stepIndex]?.meta ?? AUTO_DEMO_STEPS[0].meta

  return {
    active,
    currentStep,
    progressPct,
    highlightThermalRisk,
    toggleAutoDemo,
    stopAutoDemo,
  }
}
