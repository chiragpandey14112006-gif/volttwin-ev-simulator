import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import {
  type CameraPreset,
  type ViewportDisplayMode,
  ViewportEngine,
} from '../engine/ViewportEngine'
import { useHints } from '../hooks/hintsContext'
import type {
  DesignCategoryId,
  DesignPartId,
  DriveMode,
  TelemetryFrame,
} from '../types/telemetry'
import { ToggleHint } from './ToggleHint'

interface CalloutMeta {
  partId: DesignPartId
  partName: string
  category: DesignCategoryId
  isLegacyPart: boolean
  x: number
  y: number
  w: number
  h: number
}

function formatCalloutTransform(x: number, y: number, w: number, h: number): string {
  const clampedX = Math.min(Math.max(x, 120), Math.max(120, w - 180))
  const clampedY = Math.min(Math.max(y - 32, 86), Math.max(86, h - 72))
  return `translate3d(${clampedX.toFixed(0)}px, ${clampedY.toFixed(0)}px, 0) translate(-50%, -100%)`
}

const CATEGORY_DISPLAY_LABELS: Record<DesignCategoryId, string> = {
  energy_charging: 'ENERGY & CHARGING',
  powertrain_drive: 'POWERTRAIN & DRIVE',
  power_electronics: 'POWER ELECTRONICS',
  thermal_cabin: 'THERMAL & CABIN',
  chassis_brakes: 'CHASSIS & BRAKES',
  body_safety: 'BODY & SAFETY',
}

declare global {
  interface Window {
    __VOLTTWIN_VIEWPORT__?: ViewportEngine | null
  }
}

interface CenterViewportProps {
  viewportRef: React.RefObject<ViewportEngine | null>
  frame: TelemetryFrame | null
  mode: DriveMode
  explodedFactor: number
  displayMode: ViewportDisplayMode
  roadMotionEnabled?: boolean
  selectedModuleId: number | null
  onExplodedFactorChange: (factor: number) => void
  onDisplayModeChange: (mode: ViewportDisplayMode) => void
  onRoadMotionChange?: (enabled: boolean) => void
  onSelectModule: (moduleId: number | null) => void
  onSelectPart: (partId: DesignPartId) => void
  onDriveInput: (input: { throttle?: number; brake?: number }) => void
  designOverlay?: React.ReactNode
  kioskCaption?: React.ReactNode
  hidden?: boolean
}

const CAMERA_VIEWS: ReadonlyArray<{ id: CameraPreset; label: string }> = [
  { id: 'iso', label: 'Iso' },
  { id: 'battery', label: 'Pack' },
  { id: 'drivetrain', label: 'Drivetrain' },
]

const ThreeCanvasMount = memo(function ThreeCanvasMount({
  viewportRef,
  onSelectModule,
  onSelectPart,
  onCalloutMeta,
  calloutElRef,
}: {
  viewportRef: React.RefObject<ViewportEngine | null>
  onSelectModule: (moduleId: number | null) => void
  onSelectPart: (partId: DesignPartId) => void
  onCalloutMeta: (meta: CalloutMeta | null) => void
  calloutElRef: React.RefObject<HTMLDivElement | null>
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onSelectModuleRef = useRef(onSelectModule)
  const onSelectPartRef = useRef(onSelectPart)
  const onCalloutMetaRef = useRef(onCalloutMeta)
  const lastCalloutKeyRef = useRef<string | null>(null)

  useEffect(() => {
    onSelectModuleRef.current = onSelectModule
  }, [onSelectModule])

  useEffect(() => {
    onSelectPartRef.current = onSelectPart
  }, [onSelectPart])

  useEffect(() => {
    onCalloutMetaRef.current = onCalloutMeta
  }, [onCalloutMeta])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const engine = new ViewportEngine()
    viewportRef.current = engine
    if (import.meta.env.DEV) {
      window.__VOLTTWIN_VIEWPORT__ = engine
    }
    engine.mount(el)
    engine.setXRayOpacity(0.18)

    const unsubMod = engine.onModuleSelect((moduleId) => {
      onSelectModuleRef.current(moduleId)
    })
    const unsubPart = engine.onDesignPartSelect((partId) => {
      if (partId !== null) {
        onSelectPartRef.current(partId)
      }
    })
    const unsubCallout = engine.onCalloutUpdate((coords) => {
      if (coords === null) {
        if (calloutElRef.current) {
          calloutElRef.current.style.opacity = '0'
        }
        if (lastCalloutKeyRef.current !== null) {
          lastCalloutKeyRef.current = null
          onCalloutMetaRef.current(null)
        }
        return
      }
      if (lastCalloutKeyRef.current !== coords.partId) {
        lastCalloutKeyRef.current = coords.partId
        onCalloutMetaRef.current({
          partId: coords.partId,
          partName: coords.partName,
          category: coords.category,
          isLegacyPart: coords.isLegacyPart,
          x: coords.x,
          y: coords.y,
          w: coords.width,
          h: coords.height,
        })
      }
      const callout = calloutElRef.current
      if (!callout) return
      callout.style.opacity = '1'
      callout.style.transform = formatCalloutTransform(
        coords.x,
        coords.y,
        coords.width,
        coords.height,
      )
    })

    return () => {
      unsubMod()
      unsubPart()
      unsubCallout()
      engine.dispose()
      viewportRef.current = null
      if (import.meta.env.DEV) {
        window.__VOLTTWIN_VIEWPORT__ = null
      }
    }
  }, [viewportRef, calloutElRef])

  return <div ref={containerRef} className="h-full w-full" />
})

export function CenterViewport({
  viewportRef,
  frame,
  mode,
  explodedFactor,
  displayMode,
  roadMotionEnabled = true,
  selectedModuleId,
  onExplodedFactorChange,
  onDisplayModeChange,
  onRoadMotionChange,
  onSelectModule,
  onSelectPart,
  onDriveInput,
  designOverlay,
  kioskCaption,
  hidden = false,
}: CenterViewportProps) {
  const [activeView, setActiveView] = useState<CameraPreset>('iso')
  const [calloutMeta, setCalloutMeta] = useState<CalloutMeta | null>(null)
  const [throttleActive, setThrottleActive] = useState<boolean>(false)
  const [brakeActive, setBrakeActive] = useState<boolean>(false)
  const { hintsEnabled } = useHints()

  const pedalsRef = useRef({ throttle: false, brake: false })
  const onDriveInputRef = useRef(onDriveInput)
  const calloutElRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    onDriveInputRef.current = onDriveInput
  }, [onDriveInput])

  useEffect(() => {
    viewportRef.current?.setExplodedFactor(explodedFactor)
  }, [explodedFactor, viewportRef])

  useEffect(() => {
    viewportRef.current?.setDisplayMode(displayMode)
  }, [displayMode, viewportRef])

  useEffect(() => {
    viewportRef.current?.setRoadMotion(roadMotionEnabled)
  }, [roadMotionEnabled, viewportRef])

  const pushPedals = useCallback((throttleDown: boolean, brakeDown: boolean) => {
    if (
      pedalsRef.current.throttle === throttleDown &&
      pedalsRef.current.brake === brakeDown
    ) {
      return
    }
    pedalsRef.current = { throttle: throttleDown, brake: brakeDown }
    setThrottleActive(throttleDown)
    setBrakeActive(brakeDown)
    onDriveInputRef.current({
      throttle: throttleDown ? 1.0 : 0.0,
      brake: brakeDown ? 1.0 : 0.0,
    })
  }, [])

  useEffect(() => {
    if (mode !== 'manual') {
      pushPedals(false, false)
      return
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return
      }
      if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        e.preventDefault()
        pushPedals(true, pedalsRef.current.brake)
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        e.preventDefault()
        pushPedals(pedalsRef.current.throttle, true)
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        pushPedals(false, pedalsRef.current.brake)
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        pushPedals(pedalsRef.current.throttle, false)
      }
    }

    const handleBlur = () => {
      pushPedals(false, false)
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
      pushPedals(false, false)
    }
  }, [mode, pushPedals])

  const handleCameraPreset = (preset: CameraPreset) => {
    setActiveView(preset)
    viewportRef.current?.setCameraView(preset)
  }

  const selectedModule =
    selectedModuleId !== null && frame !== null
      ? frame.modules.find((m) => m.id === selectedModuleId)
      : undefined

  const calloutPartId = calloutMeta?.partId ?? null
  const calloutPart =
    calloutPartId !== null && frame !== null
      ? frame.parts.find((p) => p.part_id === calloutPartId)
      : undefined

  const modTempColor =
    selectedModule !== undefined
      ? selectedModule.temp_c >= 50
        ? '#EF4444'
        : selectedModule.temp_c >= 40
          ? '#F59E0B'
          : '#38BDF8'
      : '#E6EDF3'

  const calloutStatusColor =
    calloutPart === undefined
      ? '#38BDF8'
      : calloutPart.status === 'CRITICAL'
        ? '#EF4444'
        : calloutPart.status === 'DEGRADED' || calloutPart.status === 'ELEVATED'
          ? '#F59E0B'
          : '#38BDF8'

  return (
    <section
      className={`${
        hidden ? 'hidden' : 'flex-1 min-w-0'
      } h-full relative bg-[#0B0E11] overflow-hidden`}
    >
      <ThreeCanvasMount
        viewportRef={viewportRef}
        onSelectModule={onSelectModule}
        onSelectPart={onSelectPart}
        onCalloutMeta={setCalloutMeta}
        calloutElRef={calloutElRef}
      />

      <div className="absolute top-3 left-3 z-10 max-w-[calc(100%-148px)] flex flex-col gap-1.5 items-start">
        <div className="max-w-full border border-[#222933] bg-[#12161C] px-1.5 py-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <div className="flex items-center gap-0.5 shrink-0">
            {CAMERA_VIEWS.map((view) => (
              <button
                key={view.id}
                type="button"
                onClick={() => handleCameraPreset(view.id)}
                className={`px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider border whitespace-nowrap transition-colors ${
                  activeView === view.id
                    ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                    : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                {view.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1 border-l border-[#222933] pl-1.5 text-[10px] font-mono uppercase text-[#8B949E] shrink-0">
            <span>Explode</span>
            <input
              type="range"
              aria-label="Explode Slider"
              min={0}
              max={1}
              step={0.05}
              value={explodedFactor}
              onChange={(e) => onExplodedFactorChange(Number(e.target.value))}
              className="w-10 accent-[#38BDF8]"
            />
            <span className="w-6 text-right tabular-nums text-[#E6EDF3]">
              {explodedFactor.toFixed(2)}
            </span>
          </label>

          <div className="flex items-center border-l border-[#222933] pl-1.5 gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onDisplayModeChange('thermal')}
              className={`px-1.5 py-0.5 text-[10px] font-mono uppercase border whitespace-nowrap transition-colors ${
                displayMode === 'thermal'
                  ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                  : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              Thermal
            </button>
            <button
              type="button"
              onClick={() => onDisplayModeChange('health')}
              className={`px-1.5 py-0.5 text-[10px] font-mono uppercase border whitespace-nowrap transition-colors ${
                displayMode === 'health'
                  ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                  : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              Health
            </button>
          </div>

          {onRoadMotionChange && (
            <div className="flex items-center border-l border-[#222933] pl-1.5 shrink-0">
              <button
                type="button"
                aria-pressed={roadMotionEnabled}
                onClick={() => onRoadMotionChange(!roadMotionEnabled)}
                className={`px-1.5 py-0.5 text-[10px] font-mono uppercase border whitespace-nowrap transition-colors ${
                  roadMotionEnabled
                    ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                    : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                Road Motion
              </button>
            </div>
          )}
        </div>

        {(hintsEnabled || explodedFactor > 0 || displayMode === 'health' || roadMotionEnabled) && (
          <div className="pointer-events-none flex flex-col gap-1 max-w-full">
            <ToggleHint
              active={displayMode === 'health' || hintsEnabled}
              labelPrefix={displayMode === 'thermal' ? 'Thermal Mode' : 'Health Mode'}
              hint={
                displayMode === 'thermal'
                  ? 'Colors battery modules live from cool blue to critical pulsing red.'
                  : 'Colors all 3D parts by remaining State of Health status.'
              }
              className="border border-[#222933] border-l-2 border-l-[#38BDF8] bg-[#12161C]"
            />
            {onRoadMotionChange && (
              <ToggleHint
                active={roadMotionEnabled || hintsEnabled}
                labelPrefix="Road Motion"
                hint="Scrolls floor grid at live speed and tilts chassis on hills."
                className="border border-[#222933] border-l-2 border-l-[#38BDF8] bg-[#12161C]"
              />
            )}
            <ToggleHint
              active={explodedFactor > 0}
              labelPrefix="Explode"
              hint="Separates 3D chassis and components to inspect hidden internal parts."
              className="border border-[#222933] border-l-2 border-l-[#38BDF8] bg-[#12161C]"
            />
            {hintsEnabled && (
              <ToggleHint
                active
                labelPrefix={activeView === 'iso' ? 'Iso Cam' : activeView === 'battery' ? 'Pack Cam' : 'Drivetrain Cam'}
                hint={
                  activeView === 'iso'
                    ? 'Full 3/4 vehicle view showing chassis, drivetrain, and weather.'
                    : activeView === 'battery'
                      ? 'Zooms closely onto the 16-module floor battery thermal grid.'
                      : 'Focuses on front traction motor, inverter, gearbox, and cooling.'
                }
                className="border border-[#222933] border-l-2 border-l-[#334155] bg-[#12161C]"
              />
            )}
          </div>
        )}
      </div>

      <div className="pointer-events-none absolute top-3 right-3 z-10 border border-[#222933] bg-[#12161C] px-3 py-1 flex items-baseline gap-2.5">
        <div className="flex items-baseline gap-1">
          <span className="text-lg font-mono font-semibold tabular-nums text-[#E6EDF3]">
            {(frame?.speed_kmh ?? 0).toFixed(1)}
          </span>
          <span className="text-[10px] font-mono uppercase text-[#8B949E]">KM/H</span>
        </div>
        <span className="text-[#222933]">|</span>
        <div className="flex items-baseline gap-1">
          <span className="text-xs font-mono tabular-nums text-[#E6EDF3]">
            {(frame?.grade_pct ?? 0) >= 0 ? '+' : ''}
            {(frame?.grade_pct ?? 0).toFixed(1)}%
          </span>
        </div>
      </div>

      {calloutMeta !== null && (
        <div
          ref={calloutElRef}
          className="pointer-events-none absolute top-0 left-0 z-10 border border-[#222933] bg-[#12161C] px-2.5 py-1 flex items-center gap-2 transition-opacity duration-75"
          style={{
            opacity: 1,
            transform: formatCalloutTransform(
              calloutMeta.x,
              calloutMeta.y,
              calloutMeta.w,
              calloutMeta.h,
            ),
          }}
        >
          <span
            className="h-2 w-2 shrink-0"
            style={{ backgroundColor: calloutStatusColor }}
          />
          <div className="flex flex-col leading-tight">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wide text-[#E6EDF3] whitespace-nowrap">
              {calloutPart !== undefined ? calloutPart.name : calloutMeta.partName}
            </span>
            <span className="text-[9px] font-mono tabular-nums text-[#8B949E] whitespace-nowrap">
              {calloutPart !== undefined
                ? `${calloutPart.status} | ${calloutPart.temp_c.toFixed(1)}°C | ${calloutPart.health_pct.toFixed(0)}%`
                : `${CATEGORY_DISPLAY_LABELS[calloutMeta.category]} | CAD HARDWARE`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => viewportRef.current?.dismissCallout()}
            className="pointer-events-auto ml-1 text-[#8B949E] hover:text-[#E6EDF3]"
            aria-label="Dismiss part callout"
            title="Dismiss callout"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {selectedModule !== undefined && mode !== 'manual' && (
        <div
          className={`absolute ${designOverlay !== undefined ? 'bottom-14' : 'bottom-3'} left-3 z-10 w-56 border border-[#222933] bg-[#12161C] p-3 flex flex-col gap-2`}
        >
          <div className="flex items-center justify-between border-b border-[#222933] pb-1.5">
            <div className="flex flex-col">
              <span className="text-xs font-mono font-semibold text-[#E6EDF3]">
                MODULE M{String(selectedModule.id).padStart(2, '0')}
              </span>
              <span className="text-[10px] font-mono text-[#8B949E]">
                GRID R{Math.floor(selectedModule.id / 8)} / C{selectedModule.id % 8}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectModule(null)}
              className="border border-[#222933] bg-[#0B0E11] p-1 text-[#8B949E] hover:text-[#E6EDF3]"
              title="Close module inspector"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono tabular-nums">
            <div className="bg-[#171C24] border border-[#222933] p-1.5">
              <div className="text-[9px] text-[#8B949E]">TEMP</div>
              <div className="font-semibold" style={{ color: modTempColor }}>
                {selectedModule.temp_c.toFixed(1)}°C
              </div>
            </div>
            <div className="bg-[#171C24] border border-[#222933] p-1.5">
              <div className="text-[9px] text-[#8B949E]">VOLT</div>
              <div className="text-[#E6EDF3] font-semibold">
                {selectedModule.voltage_v.toFixed(2)}V
              </div>
            </div>
            <div className="bg-[#171C24] border border-[#222933] p-1.5">
              <div className="text-[9px] text-[#8B949E]">ESR</div>
              <div className="text-[#E6EDF3] font-semibold">
                {selectedModule.resistance_mohm.toFixed(1)}mΩ
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'manual' && (
        <div
          className={`absolute ${designOverlay !== undefined ? 'bottom-14' : 'bottom-3'} left-3 z-10 border border-[#222933] bg-[#12161C] px-3 py-2 flex flex-col gap-1.5 max-w-[calc(100%-24px)]`}
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex flex-col text-[10px] font-mono text-[#8B949E] pr-2 border-r border-[#222933]">
              <span className="text-[#E6EDF3] uppercase tracking-wider">LIVE DRIVE</span>
              <span>W / S KEYS</span>
            </div>

            <button
              type="button"
              onPointerDown={() => pushPedals(true, pedalsRef.current.brake)}
              onPointerUp={() => pushPedals(false, pedalsRef.current.brake)}
              onPointerLeave={() => pushPedals(false, pedalsRef.current.brake)}
              onPointerCancel={() => pushPedals(false, pedalsRef.current.brake)}
              className={`px-2.5 py-1.5 border text-[10px] font-mono uppercase tracking-wider select-none transition-colors ${
                throttleActive
                  ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                  : 'border-[#222933] bg-[#0B0E11] text-[#E6EDF3]'
              }`}
            >
              [W] THROTTLE {throttleActive ? '100%' : '0%'}
            </button>

            <button
              type="button"
              onPointerDown={() => pushPedals(pedalsRef.current.throttle, true)}
              onPointerUp={() => pushPedals(pedalsRef.current.throttle, false)}
              onPointerLeave={() => pushPedals(pedalsRef.current.throttle, false)}
              onPointerCancel={() => pushPedals(pedalsRef.current.throttle, false)}
              className={`px-2.5 py-1.5 border text-[10px] font-mono uppercase tracking-wider select-none transition-colors ${
                brakeActive
                  ? 'border-[#F59E0B] bg-[#171C24] text-[#F59E0B]'
                  : 'border-[#222933] bg-[#0B0E11] text-[#E6EDF3]'
              }`}
            >
              [S] BRAKE {brakeActive ? '100%' : '0%'}
            </button>
          </div>
          <ToggleHint
            active
            labelPrefix="Live Drive"
            hint="Drive manually with W/S pedals; coasting triggers active regen braking."
          />
        </div>
      )}

      {designOverlay}

      {kioskCaption !== undefined && (
        <div className="pointer-events-none absolute bottom-3 left-3 right-[108px] z-20 flex justify-center">
          {kioskCaption}
        </div>
      )}
    </section>
  )
}
