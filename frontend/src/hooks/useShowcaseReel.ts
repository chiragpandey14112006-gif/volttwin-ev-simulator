import { useCallback, useEffect, useRef, useState } from 'react'
import type { AutoDemoStepMeta } from '../components/AutoDemoCaptionBar'
import { ARCHETYPE_DEFAULT_ARCHITECTURES } from '../engine/vehicle'
import type { ViewportDisplayMode, ViewportEngine } from '../engine/ViewportEngine'
import { SHOWCASE_CHAPTERS, type ShowcaseCueId } from '../engine/showcaseReel'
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

export interface UseShowcaseReelActions {
  viewportRef: React.RefObject<ViewportEngine | null>
  setActiveTab: (tab: WorkbenchTab) => void
  setPlaying: (playing: boolean) => void
  setMode: (mode: DriveMode) => void
  setSpeedMult: (mult: SpeedMultiplier) => void
  setRoute: (routeId: RouteId) => void
  setRegen: (level: RegenLevel) => void
  setExplodedFactor: (factor: number) => void
  setDisplayMode: (mode: ViewportDisplayMode) => void
  setThermalOverlayEnabled: (enabled: boolean) => void
  setRoadMotionEnabled: (enabled: boolean) => void
  setBenchPartId: (partId: DesignPartId | null) => void
  setBenchInternalExplodePct: (pct: number) => void
  setIsolatedPartId: (partId: DesignPartId | null) => void
  play: () => void
  setDriveInput: (input: { mode?: DriveMode; throttle?: number; brake?: number }) => void
  applyEnvPreset: (presetId: EnvironmentPresetId) => void
  toggleFault: (fault: FaultName, enabled?: boolean) => void
  repairAllParts: () => void
  setCharging: (patch: ChargingPatch) => void
}

/**
 * Coordinates React state and live 20 Hz simulation scenarios with the 60 FPS
 * ViewportEngine ShowcaseReelController cinematic script.
 */
export function useShowcaseReel(actions: UseShowcaseReelActions) {
  const [active, setActive] = useState<boolean>(false)
  const [chapter, setChapter] = useState<AutoDemoStepMeta>(SHOWCASE_CHAPTERS[0].meta)
  const [progressPct, setProgressPct] = useState<number>(0)

  const actionsRef = useRef(actions)
  useEffect(() => {
    actionsRef.current = actions
  }, [actions])

  const applyCue = useCallback((cue: ShowcaseCueId) => {
    const a = actionsRef.current
    const vp = a.viewportRef.current
    if (cue === 'beat_0_morph_start') {
      a.setBenchPartId(null)
      a.setBenchInternalExplodePct(0)
      vp?.setPartBench(null)
      a.setExplodedFactor(0)
      a.setIsolatedPartId(null)
      a.repairAllParts()
      a.toggleFault('coolant_pump_failure', false)
      a.toggleFault('aggressive_thermal_load', false)
      a.setCharging({ active: false })
      a.setMode('route')
      a.setDriveInput({ mode: 'route', throttle: 0, brake: 0 })
      a.setRoute('mumbai_pune_corridor')
      a.applyEnvPreset('monsoon_ghat')
      a.setRegen(2)
      a.setSpeedMult(2)
      a.setDisplayMode('thermal')
      a.setThermalOverlayEnabled(true)
      a.setRoadMotionEnabled(true)
      vp?.setDisplayMode('thermal')
      vp?.setThermalOverlay(true)
      vp?.setRoadMotion(true)
      vp?.setVisualArchitecture(ARCHETYPE_DEFAULT_ARCHITECTURES.fastback_sedan, true)
    } else if (cue === 'beat_0_morph_swap') {
      vp?.setVisualArchitecture(ARCHETYPE_DEFAULT_ARCHITECTURES.coupe_suv, true)
      vp?.animateArchetypeSwap()
    } else if (cue === 'beat_1_xray_peel') {
      a.setSpeedMult(2)
    } else if (cue === 'beat_2_explode') {
      a.setSpeedMult(2)
    } else if (cue === 'beat_3_battery_bench') {
      a.applyEnvPreset('indian_summer_heatwave')
      a.toggleFault('aggressive_thermal_load', true)
      a.setSpeedMult(5)
      a.setBenchPartId('battery_pack')
      vp?.setPartBench('battery_pack')
    } else if (cue === 'beat_4_edu_bench') {
      a.setSpeedMult(5)
      a.setBenchPartId('pmsm_motor')
      vp?.setPartBench('pmsm_motor')
    } else if (cue === 'beat_5_thermal_live') {
      a.setBenchPartId(null)
      a.setBenchInternalExplodePct(0)
      vp?.setPartBench(null)
      vp?.setVisualArchitecture(ARCHETYPE_DEFAULT_ARCHITECTURES.compact_suv, true)
      a.setDisplayMode('thermal')
      a.setThermalOverlayEnabled(true)
      vp?.setDisplayMode('thermal')
      vp?.setThermalOverlay(true)
      a.applyEnvPreset('indian_summer_heatwave')
      a.toggleFault('aggressive_thermal_load', true)
      a.setSpeedMult(5)
    }
  }, [])

  const stopShowcaseReel = useCallback(() => {
    const a = actionsRef.current
    const vp = a.viewportRef.current
    vp?.setShowcaseMode(false)
    vp?.setVisualArchitecture(ARCHETYPE_DEFAULT_ARCHITECTURES.compact_suv, true)
    a.setBenchPartId(null)
    a.setBenchInternalExplodePct(0)
    a.setExplodedFactor(0)
    a.setIsolatedPartId(null)
    a.setSpeedMult(1)
    a.toggleFault('coolant_pump_failure', false)
    a.toggleFault('aggressive_thermal_load', false)
    a.repairAllParts()
    a.applyEnvPreset('nominal_city')
    a.setRoute('urban_stop_go')
    a.setCharging({ active: false })
    a.setMode('route')
    a.setDriveInput({ mode: 'route', throttle: 0, brake: 0 })
    setActive(false)
    setChapter(SHOWCASE_CHAPTERS[0].meta)
    setProgressPct(0)
  }, [])

  const startShowcaseReel = useCallback(() => {
    const a = actionsRef.current
    a.setActiveTab('overview')
    a.play()
    a.setPlaying(true)
    setChapter(SHOWCASE_CHAPTERS[0].meta)
    setProgressPct(0)
    applyCue('beat_0_morph_start')
    setActive(true)
  }, [applyCue])

  const toggleShowcaseReel = useCallback(() => {
    if (active) {
      stopShowcaseReel()
    } else {
      startShowcaseReel()
    }
  }, [active, startShowcaseReel, stopShowcaseReel])

  useEffect(() => {
    if (!active) return
    const vp = actionsRef.current.viewportRef.current
    if (!vp) return

    const unsubState = vp.onShowcaseStateChange((st) => {
      setChapter(st.chapter)
      setProgressPct(st.progressPct)
    })
    const unsubCue = vp.onShowcaseCue((cue) => {
      applyCue(cue)
    })
    vp.setShowcaseMode(true)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        stopShowcaseReel()
      }
    }
    window.addEventListener('keydown', handleKeyDown, { capture: true })

    return () => {
      unsubState()
      unsubCue()
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
    }
  }, [active, applyCue, stopShowcaseReel])

  return {
    active,
    chapter,
    progressPct,
    startShowcaseReel,
    stopShowcaseReel,
    toggleShowcaseReel,
  }
}
