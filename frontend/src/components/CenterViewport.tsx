import { memo, useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Crosshair,
  Eye,
  Layers,
  Maximize2,
  RotateCcw,
  Scissors,
  SkipForward,
  Thermometer,
  X,
} from 'lucide-react'
import {
  type CalloutCoords,
  type CameraPreset,
  type CameraProjection,
  type OpeningSequenceUIState,
  type SectionAxis,
  type ViewportContextMenuRequest,
  type ViewportDisplayMode,
  ViewportEngine,
} from '../engine/ViewportEngine'
import { ARCHETYPE_OPTIONS, type VehicleArchetypeId } from '../engine/vehicle'
import { useHints } from '../hooks/hintsContext'
import type {
  DesignCategoryId,
  DesignPartId,
  DriveMode,
  PartBenchSceneInfo,
  TelemetryFrame,
} from '../types/telemetry'
import { ToggleHint } from './ToggleHint'

interface CalloutMeta {
  partId: DesignPartId
  partName: string
  category: DesignCategoryId
  isLegacyPart: boolean
  isHovered: boolean
  isPinned: boolean
  moduleId: number | null
  x: number
  y: number
  w: number
  h: number
}

interface CalloutSvgHandles {
  svg: SVGSVGElement | null
  shadowLine: SVGPolylineElement | null
  mainLine: SVGPolylineElement | null
  outerRing: SVGCircleElement | null
  centerDot: SVGCircleElement | null
  endCap: SVGRectElement | null
}

function updateProjectedCalloutDom(
  coords: CalloutCoords | null,
  badgeEl: HTMLDivElement | null,
  svgHandles: CalloutSvgHandles,
): void {
  const { svg, shadowLine, mainLine, outerRing, centerDot, endCap } = svgHandles
  if (coords === null) {
    if (badgeEl) badgeEl.style.opacity = '0'
    if (svg) svg.style.opacity = '0'
    return
  }

  const w = Math.max(coords.width, 1)
  const h = Math.max(coords.height, 1)
  const ax = Math.min(Math.max(coords.x, 4), w - 4)
  const ay = Math.min(Math.max(coords.y, 4), h - 4)
  const bw = badgeEl && badgeEl.offsetWidth > 40 ? badgeEl.offsetWidth : 254
  const bh = badgeEl && badgeEl.offsetHeight > 24 ? badgeEl.offsetHeight : 74

  const marginX = 12
  const topSafe = 16
  const bottomSafe = 24
  const goLeft = ax > w - (bw + 66)
  const dirX = goLeft ? -1 : 1
  const rawLeft = goLeft ? ax - 46 - bw : ax + 46
  const badgeLeft = Math.min(Math.max(rawLeft, marginX), Math.max(marginX, w - bw - marginX))

  const preferAbove = ay > topSafe + bh + 44
  const rawTop = preferAbove ? ay - 36 - bh : ay + 24
  const badgeTop = Math.min(Math.max(rawTop, topSafe), Math.max(topSafe, h - bh - bottomSafe))

  if (badgeEl) {
    badgeEl.style.opacity = '1'
    badgeEl.style.transform = `translate3d(${Math.round(badgeLeft)}px, ${Math.round(badgeTop)}px, 0)`
  }

  let shelfEndX: number
  let shelfEndY: number
  let elbowX: number
  let elbowY: number
  if (ax <= badgeLeft + 6) {
    shelfEndX = badgeLeft
    shelfEndY = badgeTop + bh * 0.5
    const shelf = Math.min(24, Math.max(14, (shelfEndX - ax) * 0.42))
    elbowX = shelfEndX - shelf
    elbowY = shelfEndY
  } else if (ax >= badgeLeft + bw - 6) {
    shelfEndX = badgeLeft + bw
    shelfEndY = badgeTop + bh * 0.5
    const shelf = Math.min(24, Math.max(14, (ax - shelfEndX) * 0.42))
    elbowX = shelfEndX + shelf
    elbowY = shelfEndY
  } else {
    shelfEndX = badgeLeft + bw * 0.5
    shelfEndY = ay <= badgeTop ? badgeTop : badgeTop + bh
    const stepSign = ay <= badgeTop ? -1 : 1
    elbowX = shelfEndX
    elbowY = shelfEndY + stepSign * 14
    if (Math.abs(elbowX - ax) < 1 && Math.abs(elbowY - ay) < 1) {
      elbowX = ax + dirX * 12
    }
  }

  const pts = `${ax.toFixed(1)},${ay.toFixed(1)} ${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${shelfEndX.toFixed(1)},${shelfEndY.toFixed(1)}`
  if (svg) svg.style.opacity = '1'
  if (shadowLine) shadowLine.setAttribute('points', pts)
  if (mainLine) mainLine.setAttribute('points', pts)
  if (outerRing) {
    outerRing.setAttribute('cx', ax.toFixed(1))
    outerRing.setAttribute('cy', ay.toFixed(1))
  }
  if (centerDot) {
    centerDot.setAttribute('cx', ax.toFixed(1))
    centerDot.setAttribute('cy', ay.toFixed(1))
  }
  if (endCap) {
    endCap.setAttribute('x', (shelfEndX - 2).toFixed(1))
    endCap.setAttribute('y', (shelfEndY - 2).toFixed(1))
  }
}

function formatCalloutTransform(x: number, y: number, w: number, h: number): string {
  const clampedX = Math.min(Math.max(x, 120), Math.max(120, w - 180))
  const clampedY = Math.min(Math.max(y - 32, 100), Math.max(100, h - 84))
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
  thermalOverlayEnabled?: boolean
  roadMotionEnabled?: boolean
  selectedModuleId: number | null
  onExplodedFactorChange: (factor: number) => void
  onDisplayModeChange: (mode: ViewportDisplayMode) => void
  onThermalOverlayChange?: (enabled: boolean) => void
  onRoadMotionChange?: (enabled: boolean) => void
  onSelectModule: (moduleId: number | null) => void
  onSelectPart: (partId: DesignPartId) => void
  onHoverPart?: (partId: DesignPartId | null) => void
  onDriveInput: (input: { throttle?: number; brake?: number }) => void
  benchPartId?: DesignPartId | null
  benchSceneInfo?: PartBenchSceneInfo | null
  benchInternalExplodePct?: number
  onBenchInternalExplodePctChange?: (pct: number) => void
  onOpenPartBench?: (partId: DesignPartId) => void
  onClosePartBench?: () => void
  onBenchSceneInfoChange?: (info: PartBenchSceneInfo | null) => void
  onOpenInFaultLab?: (partId: DesignPartId) => void
  showcaseActive?: boolean
  onExitShowcase?: () => void
  designOverlay?: React.ReactNode
  kioskCaption?: React.ReactNode
  hidden?: boolean
}

const CAMERA_VIEWS: ReadonlyArray<{
  id: CameraPreset
  label: string
  hotkey: string
  title: string
}> = [
  { id: 'iso', label: 'ISO', hotkey: '1', title: 'Isometric 3/4 studio view [1]' },
  { id: 'front', label: 'Front', hotkey: '2', title: 'Front elevation view [2]' },
  { id: 'side', label: 'Side', hotkey: '3', title: 'Side profile elevation view [3]' },
  { id: 'top', label: 'Top', hotkey: '4', title: 'Top plan view [4]' },
  { id: 'underbody', label: 'Underbody', hotkey: '5', title: 'Underbody chassis & pack view [5]' },
]

const CAMERA_HINT_COPY: Record<CameraPreset, { label: string; hint: string }> = {
  iso: {
    label: 'ISO Cam [1]',
    hint: 'Full 3/4 studio view showing metallic body shell, drivetrain, and CAD stage.',
  },
  front: {
    label: 'Front Cam [2]',
    hint: 'Head-on front elevation inspecting radar, cooling grille, and front track.',
  },
  side: {
    label: 'Side Cam [3]',
    hint: 'Lateral elevation showing wheelbase proportions, ride height, and ground clearance.',
  },
  top: {
    label: 'Top Cam [4]',
    hint: 'Overhead CAD plan view aligned to the 1.0m / 0.5m metric turntable grid.',
  },
  underbody: {
    label: 'Underbody [5]',
    hint: 'Low-angle inspection of IP67 skid plate, cold plate, and suspension arms.',
  },
  battery: {
    label: 'Pack Cam',
    hint: 'Zooms closely onto the 16-module floor battery thermal grid.',
  },
  drivetrain: {
    label: 'Drivetrain Cam',
    hint: 'Focuses on front traction motor, inverter, gearbox, and cooling.',
  },
}

const ThreeCanvasMount = memo(function ThreeCanvasMount({
  viewportRef,
  onSelectModule,
  onSelectPart,
  onHoverPart,
  onCalloutMeta,
  onBodyArchetypeChange,
  onOpeningSequenceChange,
  onOpenPartBench,
  onBenchSceneInfoChange,
  onSectionCoordChange,
  onContextMenuRequest,
  calloutElRef,
  calloutSvgHandlesRef,
  seqCalloutElRef,
}: {
  viewportRef: React.RefObject<ViewportEngine | null>
  onSelectModule: (moduleId: number | null) => void
  onSelectPart: (partId: DesignPartId) => void
  onHoverPart?: (partId: DesignPartId | null) => void
  onCalloutMeta: (meta: CalloutMeta | null) => void
  onBodyArchetypeChange: (archetype: VehicleArchetypeId) => void
  onOpeningSequenceChange: (state: OpeningSequenceUIState) => void
  onOpenPartBench?: (partId: DesignPartId) => void
  onBenchSceneInfoChange?: (info: PartBenchSceneInfo | null) => void
  onSectionCoordChange: (coordMm: number) => void
  onContextMenuRequest: (req: ViewportContextMenuRequest | null) => void
  calloutElRef: React.RefObject<HTMLDivElement | null>
  calloutSvgHandlesRef: React.RefObject<CalloutSvgHandles>
  seqCalloutElRef: React.RefObject<HTMLDivElement | null>
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onSelectModuleRef = useRef(onSelectModule)
  const onSelectPartRef = useRef(onSelectPart)
  const onHoverPartRef = useRef(onHoverPart)
  const onCalloutMetaRef = useRef(onCalloutMeta)
  const onBodyArchetypeRef = useRef(onBodyArchetypeChange)
  const onOpeningSequenceRef = useRef(onOpeningSequenceChange)
  const onOpenPartBenchRef = useRef(onOpenPartBench)
  const onBenchSceneInfoRef = useRef(onBenchSceneInfoChange)
  const onSectionCoordRef = useRef(onSectionCoordChange)
  const onContextMenuRef = useRef(onContextMenuRequest)
  const lastCalloutCoordsRef = useRef<CalloutCoords | null>(null)
  const lastCalloutKeyRef = useRef<string | null>(null)

  useEffect(() => {
    onSelectModuleRef.current = onSelectModule
  }, [onSelectModule])

  useEffect(() => {
    onSelectPartRef.current = onSelectPart
  }, [onSelectPart])

  useEffect(() => {
    onHoverPartRef.current = onHoverPart
  }, [onHoverPart])

  useEffect(() => {
    onCalloutMetaRef.current = onCalloutMeta
  }, [onCalloutMeta])

  useEffect(() => {
    onBodyArchetypeRef.current = onBodyArchetypeChange
  }, [onBodyArchetypeChange])

  useEffect(() => {
    onOpeningSequenceRef.current = onOpeningSequenceChange
  }, [onOpeningSequenceChange])

  useEffect(() => {
    onOpenPartBenchRef.current = onOpenPartBench
  }, [onOpenPartBench])

  useEffect(() => {
    onBenchSceneInfoRef.current = onBenchSceneInfoChange
  }, [onBenchSceneInfoChange])

  useEffect(() => {
    onSectionCoordRef.current = onSectionCoordChange
  }, [onSectionCoordChange])

  useEffect(() => {
    onContextMenuRef.current = onContextMenuRequest
  }, [onContextMenuRequest])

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
    const unsubHover = engine.onDesignPartHover((partId) => {
      onHoverPartRef.current?.(partId)
    })
    const unsubArch = engine.onBodyArchetypeChange((arch) => {
      onBodyArchetypeRef.current(arch)
    })
    const unsubCallout = engine.onCalloutUpdate((coords) => {
      lastCalloutCoordsRef.current = coords
      if (coords === null) {
        updateProjectedCalloutDom(null, calloutElRef.current, calloutSvgHandlesRef.current)
        if (lastCalloutKeyRef.current !== null) {
          lastCalloutKeyRef.current = null
          onCalloutMetaRef.current(null)
        }
        return
      }
      const nextKey = `${coords.partId}:${coords.isHovered ? 1 : 0}:${coords.isPinned ? 1 : 0}:${coords.moduleId ?? 'n'}`
      if (lastCalloutKeyRef.current !== nextKey) {
        lastCalloutKeyRef.current = nextKey
        onCalloutMetaRef.current({
          partId: coords.partId,
          partName: coords.partName,
          category: coords.category,
          isLegacyPart: coords.isLegacyPart,
          isHovered: coords.isHovered,
          isPinned: coords.isPinned,
          moduleId: coords.moduleId,
          x: coords.x,
          y: coords.y,
          w: coords.width,
          h: coords.height,
        })
      }
      updateProjectedCalloutDom(coords, calloutElRef.current, calloutSvgHandlesRef.current)
    })

    const unsubContextMenu = engine.onContextMenuRequest((req) => {
      onContextMenuRef.current(req)
    })

    const unsubSeq = engine.onOpeningSequenceChange((nextState) => {
      onOpeningSequenceRef.current(nextState)
    })

    const unsubSeqCallout = engine.onOpeningCalloutMove((coords) => {
      const seqEl = seqCalloutElRef.current
      if (!seqEl) return
      if (!coords.visible) {
        seqEl.style.opacity = '0'
        return
      }
      seqEl.style.opacity = '1'
      seqEl.style.transform = formatCalloutTransform(
        coords.x,
        coords.y,
        coords.width,
        coords.height,
      )
    })

    const unsubBenchChange = engine.onBenchChange((info) => {
      onBenchSceneInfoRef.current?.(info)
    })

    const unsubBenchOpen = engine.onBenchOpenRequest((partId) => {
      onOpenPartBenchRef.current?.(partId)
    })

    const unsubSectionCoord = engine.onSectionCutCoordChange((coordMm) => {
      onSectionCoordRef.current(coordMm)
    })

    return () => {
      unsubMod()
      unsubPart()
      unsubHover()
      unsubArch()
      unsubCallout()
      unsubSeq()
      unsubSeqCallout()
      unsubBenchChange()
      unsubBenchOpen()
      unsubSectionCoord()
      unsubContextMenu()
      engine.dispose()
      viewportRef.current = null
      if (import.meta.env.DEV) {
        window.__VOLTTWIN_VIEWPORT__ = null
      }
    }
  }, [viewportRef, calloutElRef, calloutSvgHandlesRef, seqCalloutElRef])

  return <div ref={containerRef} className="h-full w-full" />
})

export function CenterViewport({
  viewportRef,
  frame,
  mode,
  explodedFactor,
  displayMode,
  thermalOverlayEnabled = true,
  roadMotionEnabled = true,
  selectedModuleId,
  onExplodedFactorChange,
  onDisplayModeChange,
  onThermalOverlayChange,
  onRoadMotionChange,
  onSelectModule,
  onSelectPart,
  onHoverPart,
  onDriveInput,
  benchPartId = null,
  benchSceneInfo = null,
  benchInternalExplodePct = 0,
  onBenchInternalExplodePctChange,
  onOpenPartBench,
  onClosePartBench,
  onBenchSceneInfoChange,
  onOpenInFaultLab,
  showcaseActive = false,
  onExitShowcase,
  designOverlay,
  kioskCaption,
  hidden = false,
}: CenterViewportProps) {
  const [activeView, setActiveView] = useState<CameraPreset>('iso')
  const [projection, setProjection] = useState<CameraProjection>('perspective')
  const [archetype, setArchetype] = useState<VehicleArchetypeId>('compact_suv')
  const [calloutMeta, setCalloutMeta] = useState<CalloutMeta | null>(null)
  const [contextMenu, setContextMenu] = useState<ViewportContextMenuRequest | null>(null)
  const [seqState, setSeqState] = useState<OpeningSequenceUIState | null>(null)
  const [throttleActive, setThrottleActive] = useState<boolean>(false)
  const [brakeActive, setBrakeActive] = useState<boolean>(false)
  const [sectionCutEnabled, setSectionCutEnabled] = useState<boolean>(false)
  const [sectionAxis, setSectionAxis] = useState<SectionAxis>('x')
  const [sectionPos, setSectionPos] = useState<number>(0.5)
  const [sectionFlipped, setSectionFlipped] = useState<boolean>(false)
  const [sectionCoordMm, setSectionCoordMm] = useState<number>(0)
  const { hintsEnabled } = useHints()

  const pedalsRef = useRef({ throttle: false, brake: false })
  const onDriveInputRef = useRef(onDriveInput)
  const onClosePartBenchRef = useRef(onClosePartBench)
  const calloutElRef = useRef<HTMLDivElement | null>(null)
  const calloutSvgHandlesRef = useRef<CalloutSvgHandles>({
    svg: null,
    shadowLine: null,
    mainLine: null,
    outerRing: null,
    centerDot: null,
    endCap: null,
  })
  const contextMenuRef = useRef<HTMLDivElement | null>(null)
  const contextMenuOpenRef = useRef(false)
  const seqCalloutElRef = useRef<HTMLDivElement | null>(null)
  const seqActiveRef = useRef(false)
  const benchActiveRef = useRef(false)

  const contextMenuVisible = !hidden && contextMenu !== null

  useEffect(() => {
    seqActiveRef.current = seqState?.active ?? false
  }, [seqState])

  useEffect(() => {
    contextMenuOpenRef.current = contextMenuVisible
    viewportRef.current?.setCalloutHoverLock(contextMenuVisible)
  }, [contextMenuVisible, viewportRef])

  useEffect(() => {
    if (!contextMenuVisible) return
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (contextMenuRef.current && e.target instanceof Node && contextMenuRef.current.contains(e.target)) {
        return
      }
      setContextMenu(null)
    }
    const handleBlur = () => setContextMenu(null)
    window.addEventListener('pointerdown', handlePointerDownOutside, true)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside, true)
      window.removeEventListener('blur', handleBlur)
    }
  }, [contextMenuVisible])

  useEffect(() => {
    if (calloutMeta === null || seqState?.active || benchPartId !== null) return
    updateProjectedCalloutDom(
      {
        x: calloutMeta.x,
        y: calloutMeta.y,
        width: calloutMeta.w,
        height: calloutMeta.h,
        partId: calloutMeta.partId,
        partName: calloutMeta.partName,
        category: calloutMeta.category,
        isLegacyPart: calloutMeta.isLegacyPart,
        isHovered: calloutMeta.isHovered,
        isPinned: calloutMeta.isPinned,
        moduleId: calloutMeta.moduleId,
      },
      calloutElRef.current,
      calloutSvgHandlesRef.current,
    )
  }, [calloutMeta, seqState?.active, benchPartId])

  useEffect(() => {
    benchActiveRef.current = benchPartId !== null
    onClosePartBenchRef.current = onClosePartBench
  }, [benchPartId, onClosePartBench])

  useEffect(() => {
    if (showcaseActive) return
    viewportRef.current?.setPartBench(benchPartId)
  }, [benchPartId, showcaseActive, viewportRef])

  const handleBenchSceneInfo = useCallback(
    (info: PartBenchSceneInfo | null) => {
      onBenchSceneInfoChange?.(info)
      if (info !== null) {
        setActiveView('iso')
      }
    },
    [onBenchSceneInfoChange],
  )

  useEffect(() => {
    onDriveInputRef.current = onDriveInput
  }, [onDriveInput])

  useEffect(() => {
    if (showcaseActive) return
    viewportRef.current?.setExplodedFactor(explodedFactor)
  }, [explodedFactor, showcaseActive, viewportRef])

  useEffect(() => {
    if (showcaseActive) return
    viewportRef.current?.setDisplayMode(displayMode)
  }, [displayMode, showcaseActive, viewportRef])

  useEffect(() => {
    if (showcaseActive) return
    viewportRef.current?.setThermalOverlay(thermalOverlayEnabled)
  }, [thermalOverlayEnabled, showcaseActive, viewportRef])

  useEffect(() => {
    if (showcaseActive) return
    viewportRef.current?.setInternalExplodeFactor(benchInternalExplodePct / 100)
  }, [benchInternalExplodePct, showcaseActive, viewportRef])

  useEffect(() => {
    if (showcaseActive) return
    viewportRef.current?.setSectionCut({
      enabled: sectionCutEnabled,
      axis: sectionAxis,
      position: sectionPos,
      flipped: sectionFlipped,
    })
  }, [sectionCutEnabled, sectionAxis, sectionPos, sectionFlipped, showcaseActive, viewportRef])

  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    return vp.onShowcaseStateChange((st) => {
      if (st.active) {
        setSectionCutEnabled(false)
        setContextMenu(null)
      }
    })
  }, [viewportRef])

  useEffect(() => {
    viewportRef.current?.setRoadMotion(roadMotionEnabled)
  }, [roadMotionEnabled, viewportRef])

  const handleToggleThermalOverlay = useCallback(() => {
    if (displayMode === 'health') {
      onDisplayModeChange('thermal')
      onThermalOverlayChange?.(true)
    } else {
      onThermalOverlayChange?.(!thermalOverlayEnabled)
    }
  }, [displayMode, thermalOverlayEnabled, onDisplayModeChange, onThermalOverlayChange])

  const handleCameraPreset = useCallback(
    (preset: CameraPreset) => {
      setActiveView(preset)
      viewportRef.current?.setCameraView(preset)
    },
    [viewportRef],
  )

  const handleToggleProjection = useCallback(() => {
    setProjection((prev) => {
      const next: CameraProjection = prev === 'perspective' ? 'orthographic' : 'perspective'
      viewportRef.current?.setProjectionMode(next)
      return next
    })
  }, [viewportRef])

  const handleSelectArchetype = useCallback(
    (nextArchetype: VehicleArchetypeId) => {
      setArchetype(nextArchetype)
      viewportRef.current?.setBodyArchetype(nextArchetype, true)
    },
    [viewportRef],
  )

  const handleSkipOpening = useCallback(() => {
    setActiveView('iso')
    viewportRef.current?.skipOpeningSequence()
  }, [viewportRef])

  const handleReplayOpening = useCallback(() => {
    if (explodedFactor > 0) {
      onExplodedFactorChange(0)
    }
    setActiveView('iso')
    setProjection('perspective')
    viewportRef.current?.replayOpeningSequence()
  }, [explodedFactor, onExplodedFactorChange, viewportRef])

  useEffect(() => {
    if (hidden) return

    const handleViewportHotkey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }

      if (e.key === '1') {
        e.preventDefault()
        handleCameraPreset('iso')
      } else if (e.key === '2') {
        e.preventDefault()
        handleCameraPreset('front')
      } else if (e.key === '3') {
        e.preventDefault()
        handleCameraPreset('side')
      } else if (e.key === '4') {
        e.preventDefault()
        handleCameraPreset('top')
      } else if (e.key === '5') {
        e.preventDefault()
        handleCameraPreset('underbody')
      } else if (e.code === 'KeyP') {
        e.preventDefault()
        handleToggleProjection()
      } else if (e.code === 'KeyC') {
        e.preventDefault()
        setSectionCutEnabled((prev) => !prev)
      } else if (e.key === 'Escape' && contextMenuOpenRef.current) {
        e.preventDefault()
        setContextMenu(null)
      } else if (e.key === 'Escape' && benchActiveRef.current) {
        e.preventDefault()
        onClosePartBenchRef.current?.()
      } else if (e.key === 'Escape' && seqActiveRef.current) {
        e.preventDefault()
        handleSkipOpening()
      }
    }

    window.addEventListener('keydown', handleViewportHotkey)
    return () => {
      window.removeEventListener('keydown', handleViewportHotkey)
    }
  }, [hidden, handleCameraPreset, handleToggleProjection, handleSkipOpening])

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

  const selectedModule =
    selectedModuleId !== null && frame !== null
      ? frame.modules.find((m) => m.id === selectedModuleId)
      : undefined

  const calloutPartId = calloutMeta?.partId ?? null
  const activeTelemetryParts =
    frame !== null
      ? frame.all_parts && frame.all_parts.length > 0
        ? frame.all_parts
        : frame.parts
      : []
  const calloutPart =
    calloutPartId !== null
      ? activeTelemetryParts.find((p) => p.part_id === calloutPartId)
      : undefined
  const calloutModule =
    calloutMeta?.moduleId !== null && calloutMeta?.moduleId !== undefined && frame !== null
      ? frame.modules.find((m) => m.id === calloutMeta.moduleId)
      : undefined

  const modTempColor =
    selectedModule !== undefined
      ? selectedModule.temp_c >= 50
        ? 'var(--cae-accent-crimson)'
        : selectedModule.temp_c >= 40
          ? 'var(--cae-accent-amber)'
          : 'var(--cae-accent-cyan)'
      : 'var(--cae-text-primary)'

  const calloutStatusColor =
    calloutPart === undefined
      ? 'var(--cae-accent-cyan)'
      : calloutPart.status === 'CRITICAL'
        ? 'var(--cae-accent-crimson)'
        : calloutPart.status === 'DEGRADED' || calloutPart.status === 'ELEVATED'
          ? 'var(--cae-accent-amber)'
          : 'var(--cae-accent-cyan)'

  const calloutStrokeHex =
    calloutPart === undefined
      ? '#4d8cc4'
      : calloutPart.status === 'CRITICAL'
        ? '#d44848'
        : calloutPart.status === 'DEGRADED' || calloutPart.status === 'ELEVATED'
          ? '#d99026'
          : '#4d8cc4'

  const calloutLiveTempC = calloutModule !== undefined ? calloutModule.temp_c : calloutPart?.temp_c
  const calloutHealthPct = calloutPart?.health_pct
  const calloutTempColor =
    calloutLiveTempC === undefined
      ? 'var(--cae-text-primary)'
      : calloutLiveTempC >= 70
        ? 'var(--cae-status-fault)'
        : calloutLiveTempC >= 46
          ? 'var(--cae-status-caution)'
          : 'var(--cae-accent-primary)'

  const camHint = CAMERA_HINT_COPY[activeView]

  return (
    <section
      className={`${
        hidden ? 'hidden' : 'flex-1 min-w-0 flex flex-col'
      } h-full bg-[var(--cae-bg-canvas)] overflow-hidden`}
    >
      {/* Low-profile edge-docked viewport camera, display mode, and section-cut bar */}
      {!showcaseActive && (
        <div className="shrink-0 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] px-2 py-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
            <div className="flex items-center gap-0.5 shrink-0">
              {CAMERA_VIEWS.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  title={view.title}
                  data-active={activeView === view.id ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => handleCameraPreset(view.id)}
                  className="cae-detent cae-detent-segment h-[22px] px-1.5 gap-1 cae-status text-[10px] uppercase tracking-wider whitespace-nowrap cursor-pointer"
                >
                  <span>{view.label}</span>
                  <span className="text-[9px] text-[var(--cae-text-muted)]">{view.hotkey}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center border-l border-[var(--cae-border-hairline)] pl-1.5 shrink-0">
              <button
                type="button"
                aria-pressed={projection === 'orthographic'}
                title="Toggle Perspective / Orthographic projection [P]"
                data-active={projection === 'orthographic' ? 'true' : 'false'}
                data-tone="amber"
                onClick={handleToggleProjection}
                className="cae-detent h-[22px] px-1.5 gap-1 cae-status text-[10px] uppercase tracking-wider whitespace-nowrap cursor-pointer"
              >
                <span>{projection === 'orthographic' ? 'ORTHO' : 'PERSP'}</span>
                <span className="text-[9px] text-[var(--cae-text-muted)]">P</span>
              </button>
            </div>

            {benchPartId !== null ? (
              <>
                <div className="flex items-center gap-1.5 border-l border-[var(--cae-border-hairline)] pl-1.5 shrink-0">
                  <span className="text-[9px] cae-status uppercase tracking-wider px-1.5 py-px border border-[var(--cae-accent-primary-border)] rounded-[var(--cae-radius-xs)] text-[var(--cae-accent-primary)] bg-[var(--cae-bg-recessed)]">
                    PART BENCH
                  </span>
                  {benchSceneInfo && (
                    <span className="cae-dimension text-[10px] text-[var(--cae-text-primary)] whitespace-nowrap">
                      {benchSceneInfo.liveDimensionsMm.lengthMm} ×{' '}
                      {benchSceneInfo.liveDimensionsMm.widthMm} ×{' '}
                      {benchSceneInfo.liveDimensionsMm.heightMm} mm
                    </span>
                  )}
                </div>

                <label className="flex items-center gap-1.5 border-l border-[var(--cae-border-hairline)] pl-1.5 text-[10px] cae-status uppercase text-[var(--cae-text-secondary)] shrink-0">
                  <Layers className="h-3 w-3 text-[var(--cae-accent-primary)]" />
                  <span>Internal Explode</span>
                  <input
                    type="range"
                    aria-label="Internal Sub-Assembly Explode Slider"
                    min={0}
                    max={100}
                    step={1}
                    value={benchInternalExplodePct}
                    onChange={(e) => onBenchInternalExplodePctChange?.(Number(e.target.value))}
                    className="cae-slider w-16"
                  />
                  <span className="w-8 text-right cae-telemetry text-[var(--cae-text-primary)]">
                    {benchInternalExplodePct}%
                  </span>
                </label>

                <div className="flex items-center border-l border-[var(--cae-border-hairline)] pl-1.5 shrink-0">
                  <button
                    type="button"
                    aria-pressed={displayMode === 'thermal' && thermalOverlayEnabled}
                    data-active={displayMode === 'thermal' && thermalOverlayEnabled ? 'true' : 'false'}
                    data-tone="amber"
                    onClick={handleToggleThermalOverlay}
                    title="Toggle live physics-driven thermal heatmap overlay"
                    className="cae-detent h-[22px] px-1.5 gap-1 cae-status text-[10px] uppercase whitespace-nowrap cursor-pointer"
                  >
                    <Thermometer className="h-3 w-3" />
                    <span>Thermal Overlay</span>
                  </button>
                </div>

                {onClosePartBench && (
                  <div className="flex items-center border-l border-[var(--cae-border-hairline)] pl-1.5 shrink-0">
                    <button
                      type="button"
                      data-active="true"
                      data-tone="amber"
                      onClick={onClosePartBench}
                      title="Exit standalone part bench and return to full vehicle [Esc]"
                      className="cae-detent h-[22px] px-2 gap-1 cae-status text-[10px] uppercase tracking-wider whitespace-nowrap cursor-pointer"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      <span>Return to Full Vehicle</span>
                      <span className="text-[9px] text-[var(--cae-text-muted)]">ESC</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <label className="flex items-center gap-1.5 border-l border-[var(--cae-border-hairline)] pl-1.5 text-[10px] cae-status uppercase text-[var(--cae-text-secondary)] shrink-0">
                  <span>Explode</span>
                  <input
                    type="range"
                    aria-label="Explode Slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={explodedFactor}
                    onChange={(e) => onExplodedFactorChange(Number(e.target.value))}
                    className="cae-slider w-11"
                  />
                  <span className="w-6 text-right cae-telemetry text-[var(--cae-text-primary)]">
                    {explodedFactor.toFixed(2)}
                  </span>
                </label>

                <div className="flex items-center border-l border-[var(--cae-border-hairline)] pl-1.5 gap-0.5 shrink-0">
                  <button
                    type="button"
                    aria-pressed={displayMode === 'thermal' && thermalOverlayEnabled}
                    data-active={displayMode === 'thermal' && thermalOverlayEnabled ? 'true' : 'false'}
                    data-tone="cyan"
                    onClick={handleToggleThermalOverlay}
                    title="Toggle live physics-driven thermal heatmap overlay on battery modules, brakes, and EDU"
                    className="cae-detent cae-detent-segment h-[22px] px-1.5 gap-1 cae-status text-[10px] uppercase whitespace-nowrap cursor-pointer"
                  >
                    <Thermometer className="h-3 w-3" />
                    <span>Thermal Overlay</span>
                  </button>
                  <button
                    type="button"
                    data-active={displayMode === 'health' ? 'true' : 'false'}
                    data-tone="cyan"
                    onClick={() => onDisplayModeChange('health')}
                    className="cae-detent cae-detent-segment h-[22px] px-1.5 cae-status text-[10px] uppercase whitespace-nowrap cursor-pointer"
                  >
                    Health
                  </button>
                </div>

                {onRoadMotionChange && (
                  <div className="flex items-center border-l border-[var(--cae-border-hairline)] pl-1.5 shrink-0">
                    <button
                      type="button"
                      aria-pressed={roadMotionEnabled}
                      data-active={roadMotionEnabled ? 'true' : 'false'}
                      data-tone="cyan"
                      onClick={() => onRoadMotionChange(!roadMotionEnabled)}
                      className="cae-detent h-[22px] px-1.5 cae-status text-[10px] uppercase whitespace-nowrap cursor-pointer"
                    >
                      Road Motion
                    </button>
                  </div>
                )}

                <div className="flex items-center border-l border-[var(--cae-border-hairline)] pl-1.5 shrink-0">
                  <label htmlFor="viewport-body-archetype-select" className="sr-only">
                    3D Vehicle Body Archetype
                  </label>
                  <select
                    id="viewport-body-archetype-select"
                    aria-label="3D Vehicle Body Archetype"
                    title="Switch procedural 3D EV body shell archetype"
                    value={archetype}
                    onChange={(e) => handleSelectArchetype(e.target.value as VehicleArchetypeId)}
                    className="h-[22px] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-1.5 cae-status text-[10px] uppercase tracking-wider text-[var(--cae-text-primary)] hover:border-[var(--cae-border-strong)] focus:border-[var(--cae-accent-primary)] focus:outline-none cursor-pointer"
                  >
                    {ARCHETYPE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center border-l border-[var(--cae-border-hairline)] pl-1.5 shrink-0">
                  {seqState?.active ? (
                    <button
                      type="button"
                      data-active="true"
                      data-tone="amber"
                      onClick={handleSkipOpening}
                      title="Skip opening CAD inspection sequence [Esc]"
                      className="cae-detent h-[22px] px-1.5 gap-1 cae-status text-[10px] uppercase tracking-wider whitespace-nowrap cursor-pointer"
                    >
                      <SkipForward className="h-3 w-3" />
                      <span>Skip</span>
                      <span className="text-[9px] text-[var(--cae-text-muted)]">ESC</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-active="false"
                      data-tone="cyan"
                      onClick={handleReplayOpening}
                      title="Replay staged CAD opening inspection sequence"
                      className="cae-detent h-[22px] px-1.5 gap-1 cae-status text-[10px] uppercase tracking-wider whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Replay</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 border-l border-[var(--cae-border-hairline)] pl-1.5">
            <button
              type="button"
              aria-pressed={sectionCutEnabled}
              data-active={sectionCutEnabled ? 'true' : 'false'}
              data-tone="amber"
              onClick={() => setSectionCutEnabled((prev) => !prev)}
              title="Toggle Live 3D Cross-Section Clipping Plane [C]"
              className="cae-detent h-[22px] px-1.5 gap-1 cae-status text-[10px] uppercase tracking-wider whitespace-nowrap cursor-pointer"
            >
              <Scissors className="h-3 w-3" />
              <span>Section Cut</span>
              <span className="text-[9px] text-[var(--cae-text-muted)]">C</span>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              {(['x', 'y', 'z'] as const).map((axis) => (
                <button
                  key={axis}
                  type="button"
                  data-active={sectionCutEnabled && sectionAxis === axis ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => {
                    setSectionAxis(axis)
                    if (!sectionCutEnabled) setSectionCutEnabled(true)
                  }}
                  title={`Slice perpendicular to ${axis.toUpperCase()} axis`}
                  className="cae-detent cae-detent-segment h-[22px] w-[22px] cae-status text-[10px] uppercase font-semibold cursor-pointer"
                >
                  {axis.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-pressed={sectionFlipped}
              data-active={sectionCutEnabled && sectionFlipped ? 'true' : 'false'}
              data-tone="amber"
              onClick={() => {
                setSectionFlipped((prev) => !prev)
                if (!sectionCutEnabled) setSectionCutEnabled(true)
              }}
              title="Flip kept side of cross-section clipping plane"
              className="cae-detent h-[22px] px-1.5 cae-status text-[10px] uppercase whitespace-nowrap cursor-pointer"
            >
              Flip
            </button>

            <label className="flex items-center gap-1 text-[10px] cae-status uppercase text-[var(--cae-text-secondary)] shrink-0">
              <span>Plane</span>
              <input
                type="range"
                aria-label="Cross-Section Clipping Plane Slider"
                min={0}
                max={1}
                step={0.01}
                value={sectionPos}
                onChange={(e) => {
                  setSectionPos(Number(e.target.value))
                  if (!sectionCutEnabled) setSectionCutEnabled(true)
                }}
                className="cae-slider w-16"
              />
              <span className="w-12 text-right cae-telemetry text-[var(--cae-text-primary)] whitespace-nowrap">
                {sectionCutEnabled
                  ? `${sectionCoordMm >= 0 ? '+' : ''}${sectionCoordMm}mm`
                  : `${Math.round(sectionPos * 100)}%`}
              </span>
            </label>

            {sectionCutEnabled && (
              <button
                type="button"
                onClick={() => {
                  setSectionCutEnabled(false)
                  setSectionPos(0.5)
                  setSectionFlipped(false)
                }}
                title="Disable cross-section cut and reset plane"
                className="cae-detent h-[22px] px-1.5 cae-status text-[10px] uppercase whitespace-nowrap cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unobstructed 3D Canvas Stage */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <ThreeCanvasMount
          viewportRef={viewportRef}
          onSelectModule={onSelectModule}
          onSelectPart={onSelectPart}
          onHoverPart={onHoverPart}
          onCalloutMeta={setCalloutMeta}
          onBodyArchetypeChange={setArchetype}
          onOpeningSequenceChange={setSeqState}
          onOpenPartBench={onOpenPartBench}
          onBenchSceneInfoChange={handleBenchSceneInfo}
          onSectionCoordChange={setSectionCoordMm}
          onContextMenuRequest={setContextMenu}
          calloutElRef={calloutElRef}
          calloutSvgHandlesRef={calloutSvgHandlesRef}
          seqCalloutElRef={seqCalloutElRef}
        />

        {/* Top-left corner status: only shown for Showcase Reel or active CAD Opening Sequence */}
        {(showcaseActive || (benchPartId === null && seqState?.active)) && (
          <div className="pointer-events-none absolute top-0 left-0 z-20 flex flex-col items-start">
            {showcaseActive && (
              <div className="pointer-events-auto flex items-center gap-2 border-r border-b border-[var(--cae-border-hairline)] border-l-2 border-l-[var(--cae-status-caution)] bg-[var(--cae-bg-panel)] px-2.5 py-1">
                <span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--cae-status-caution)] shrink-0" />
                <span className="cae-status text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--cae-status-caution)]">
                  VoltTwin // SHOWCASE REEL
                </span>
                {onExitShowcase && (
                  <button
                    type="button"
                    data-showcase-reel-toggle="true"
                    onClick={onExitShowcase}
                    className="cae-detent h-5 px-2 cae-status text-[9.5px] uppercase tracking-wider cursor-pointer"
                  >
                    Exit Reel · ESC
                  </button>
                )}
              </div>
            )}

            {!showcaseActive && benchPartId === null && seqState?.active && (
              <div
                role="status"
                aria-label="CAD Opening Inspection Sequence"
                className="pointer-events-auto border-r border-b border-[var(--cae-border-hairline)] border-l-2 border-l-[var(--cae-status-caution)] bg-[var(--cae-bg-panel)] px-2.5 py-1 flex items-center gap-2"
              >
                <div className="flex items-center gap-1.5 text-[10px] cae-status uppercase tracking-wider">
                  <span className="text-[var(--cae-status-caution)] font-semibold">
                    {seqState.phaseCode}
                  </span>
                  <span className="text-[var(--cae-border-strong)]">/</span>
                  <span className="text-[var(--cae-text-primary)] whitespace-nowrap">
                    {seqState.phaseLabel}
                  </span>
                </div>
                <div className="w-20 h-1 rounded-[1px] bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)] overflow-hidden shrink-0">
                  <div
                    className="h-full bg-[var(--cae-accent-primary)] transition-[width] duration-75"
                    style={{ width: `${Math.round(seqState.progress * 100)}%` }}
                  />
                </div>
                <span className="cae-telemetry text-[10px] text-[var(--cae-text-secondary)] w-7 text-right">
                  {Math.round(seqState.progress * 100)}%
                </span>
              </div>
            )}
          </div>
        )}

        {/* Top-right corner edge-docked telemetry indicator */}
        <div className="pointer-events-none absolute top-0 right-0 z-20 border-l border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] px-2.5 py-1 flex items-baseline gap-2">
          <div className="flex items-baseline gap-1">
            <span className="text-sm font-semibold cae-telemetry text-[var(--cae-text-primary)]">
              {(frame?.speed_kmh ?? 0).toFixed(1)}
            </span>
            <span className="text-[9.5px] cae-status uppercase text-[var(--cae-text-secondary)]">
              KM/H
            </span>
          </div>
          <span className="text-[var(--cae-border-strong)]">|</span>
          <div className="flex items-baseline gap-1">
            <span className="text-[11px] cae-telemetry text-[var(--cae-text-primary)]">
              {(frame?.grade_pct ?? 0) >= 0 ? '+' : ''}
              {(frame?.grade_pct ?? 0).toFixed(1)}%
            </span>
          </div>
          {showcaseActive && frame && (
            <>
              <span className="text-[var(--cae-border-strong)]">|</span>
              <div className="flex items-baseline gap-1">
                <span className="text-[11px] font-semibold cae-telemetry text-[var(--cae-status-caution)]">
                  {Math.max(...frame.modules.map((m) => m.temp_c)).toFixed(1)}°C
                </span>
              </div>
            </>
          )}
        </div>

      {!showcaseActive && seqState?.active && seqState.stage !== null && (
        <div
          ref={seqCalloutElRef}
          className="pointer-events-none absolute top-0 left-0 z-10 border border-[var(--cae-accent-primary-border)] border-l-2 border-l-[var(--cae-accent-primary)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2.5 py-1.5 flex flex-col gap-0.5 transition-opacity duration-75"
          style={{
            opacity: seqState.stage.visible ? 1 : 0,
            transform: formatCalloutTransform(
              seqState.stage.screenX,
              seqState.stage.screenY,
              960,
              640,
            ),
          }}
        >
          <div className="flex items-center justify-between gap-3 text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)]">
            <span>{seqState.stage.subsystemLabel}</span>
            <span className="cae-telemetry text-[var(--cae-accent-cyan)]">
              {String(seqState.stage.stageIndex + 1).padStart(2, '0')}/
              {String(seqState.stage.totalStages).padStart(2, '0')}
            </span>
          </div>
          <div className="text-[11px] cae-status font-semibold text-[var(--cae-text-primary)] whitespace-nowrap">
            {seqState.stage.partName}
          </div>
          <div className="text-[10px] cae-telemetry text-[var(--cae-accent-amber)] whitespace-nowrap">
            {seqState.stage.keySpec}
          </div>
        </div>
      )}

      {!showcaseActive && calloutMeta !== null && !seqState?.active && benchPartId === null && (
        <>
          <svg
            ref={(el) => {
              calloutSvgHandlesRef.current.svg = el
            }}
            className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible transition-opacity duration-75"
            style={{ opacity: 1 }}
            aria-hidden="true"
          >
            <polyline
              ref={(el) => {
                calloutSvgHandlesRef.current.shadowLine = el
              }}
              fill="none"
              stroke="#101216"
              strokeWidth="3.2"
              strokeOpacity="0.88"
              strokeLinejoin="miter"
              strokeLinecap="square"
            />
            <polyline
              ref={(el) => {
                calloutSvgHandlesRef.current.mainLine = el
              }}
              fill="none"
              stroke={calloutStrokeHex}
              strokeWidth="1.35"
              strokeOpacity="0.95"
              strokeLinejoin="miter"
              strokeLinecap="square"
            />
            <circle
              ref={(el) => {
                calloutSvgHandlesRef.current.outerRing = el
              }}
              r="5.5"
              fill="none"
              stroke={calloutStrokeHex}
              strokeWidth="1.15"
              strokeOpacity="0.85"
            />
            <circle
              ref={(el) => {
                calloutSvgHandlesRef.current.centerDot = el
              }}
              r="2.2"
              fill={calloutStrokeHex}
              stroke="#101216"
              strokeWidth="1"
            />
            <rect
              ref={(el) => {
                calloutSvgHandlesRef.current.endCap = el
              }}
              width="4"
              height="4"
              fill={calloutStrokeHex}
              stroke="#101216"
              strokeWidth="0.8"
            />
          </svg>

          <div
            ref={calloutElRef}
            onMouseEnter={() => {
              if (calloutMeta.isPinned) {
                viewportRef.current?.setCalloutHoverLock(true)
              }
            }}
            onMouseLeave={() => {
              if (calloutMeta.isPinned) {
                viewportRef.current?.setCalloutHoverLock(false)
              }
            }}
            className={`${
              calloutMeta.isPinned && !calloutMeta.isHovered
                ? 'pointer-events-auto'
                : 'pointer-events-none'
            } absolute top-0 left-0 z-10 min-w-[238px] max-w-[292px] border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2.5 py-1.5 flex flex-col gap-1 transition-opacity duration-75`}
            style={{
              borderLeftWidth: '2px',
              borderLeftColor: calloutStrokeHex,
              opacity: 1,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="h-1.5 w-1.5 shrink-0"
                  style={{ backgroundColor: calloutStatusColor }}
                />
                <span className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)] truncate">
                  {CATEGORY_DISPLAY_LABELS[calloutMeta.category]}
                  {calloutMeta.moduleId !== null
                    ? ` · M${String(calloutMeta.moduleId).padStart(2, '0')}`
                    : ''}
                </span>
              </div>
              {calloutMeta.isPinned && (
                <div className="pointer-events-auto flex items-center gap-1 shrink-0">
                  {onOpenPartBench && (
                    <button
                      type="button"
                      data-active="false"
                      data-tone="cyan"
                      onClick={() => {
                        viewportRef.current?.setCalloutHoverLock(false)
                        onOpenPartBench(calloutMeta.partId)
                      }}
                      className="cae-detent h-[18px] px-1.5 gap-1 text-[8px] cae-status uppercase tracking-wider whitespace-nowrap"
                      title="Inspect part alone on macro bench (or double-click 3D part)"
                    >
                      <Maximize2 className="h-2.5 w-2.5 text-[var(--cae-accent-cyan)]" />
                      <span>Bench</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      viewportRef.current?.setCalloutHoverLock(false)
                      viewportRef.current?.dismissCallout()
                    }}
                    className="text-[var(--cae-text-secondary)] hover:text-[var(--cae-text-primary)] p-0.5"
                    aria-label="Dismiss part callout"
                    title="Dismiss callout"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[11px] cae-status font-semibold uppercase tracking-wide text-[var(--cae-text-primary)] truncate">
                {calloutPart !== undefined ? calloutPart.name : calloutMeta.partName}
              </span>
              <div className="flex items-center gap-1.5 shrink-0 cae-telemetry text-[10px] tabular-nums">
                <span className="font-semibold" style={{ color: calloutTempColor }}>
                  {calloutLiveTempC !== undefined ? `${calloutLiveTempC.toFixed(1)}°C` : '--.-°C'}
                </span>
                <span className="text-[var(--cae-border-strong)]">|</span>
                <span className="text-[var(--cae-text-primary)] font-semibold">
                  {calloutHealthPct !== undefined ? `${calloutHealthPct.toFixed(0)}%` : '--%'}
                </span>
              </div>
            </div>

            <div className="border-t border-[var(--cae-border-hairline)] pt-0.5 text-[8px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)] whitespace-nowrap">
              CLICK FRAME · DBL-CLICK BENCH · RIGHT-CLICK ACTIONS
            </div>
          </div>
        </>
      )}

      {!showcaseActive && !hidden && contextMenu !== null && (
        <div
          ref={contextMenuRef}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute z-30 w-[220px] border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] flex flex-col"
          style={{
            left: `${Math.min(
              Math.max(contextMenu.viewportX, 8),
              Math.max(8, contextMenu.viewportWidth - 228),
            )}px`,
            top: `${Math.min(
              Math.max(contextMenu.viewportY, 8),
              Math.max(8, contextMenu.viewportHeight - 238),
            )}px`,
          }}
          role="menu"
          aria-label="3D Viewport Actions"
        >
          <div className="px-2.5 py-1.5 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] flex flex-col">
            <span className="text-[9px] cae-status uppercase tracking-wider text-[var(--cae-text-muted)]">
              {contextMenu.category !== null
                ? `${CATEGORY_DISPLAY_LABELS[contextMenu.category]}${
                    contextMenu.moduleId !== null
                      ? ` · M${String(contextMenu.moduleId).padStart(2, '0')}`
                      : ''
                  }`
                : 'VIEWPORT STAGE'}
            </span>
            <span className="text-[11px] cae-status font-semibold uppercase tracking-wide text-[var(--cae-text-primary)] truncate">
              {contextMenu.partName ?? 'No Part Picked'}
            </span>
          </div>

          <div className="p-1 flex flex-col gap-0.5">
            <button
              type="button"
              role="menuitem"
              disabled={contextMenu.partId === null || contextMenu.inBenchMode || !onOpenPartBench}
              onClick={() => {
                const targetId = contextMenu.partId
                setContextMenu(null)
                if (targetId !== null) {
                  onOpenPartBench?.(targetId)
                }
              }}
              className="w-full px-2 py-1.5 flex items-center justify-between text-left text-[11px] cae-status text-[var(--cae-text-primary)] hover:bg-[var(--cae-bg-elevated)] hover:text-[var(--cae-accent-cyan)] disabled:opacity-40 disabled:pointer-events-none"
            >
              <span className="flex items-center gap-2">
                <Maximize2 className="h-3.5 w-3.5 text-[var(--cae-accent-cyan)] shrink-0" />
                <span>Inspect Alone</span>
              </span>
              <span className="text-[9px] cae-telemetry text-[var(--cae-text-muted)]">DBL</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={contextMenu.partId === null && !contextMenu.inBenchMode}
              onClick={() => {
                const targetId = contextMenu.partId
                setContextMenu(null)
                if (targetId !== null) {
                  onSelectPart(targetId)
                  viewportRef.current?.focusPartCamera(targetId)
                } else {
                  viewportRef.current?.focusPartCamera(null)
                }
              }}
              className="w-full px-2 py-1.5 flex items-center justify-between text-left text-[11px] cae-status text-[var(--cae-text-primary)] hover:bg-[var(--cae-bg-elevated)] hover:text-[var(--cae-accent-cyan)] disabled:opacity-40 disabled:pointer-events-none"
            >
              <span className="flex items-center gap-2">
                <Crosshair className="h-3.5 w-3.5 text-[var(--cae-accent-cyan)] shrink-0" />
                <span>Focus Camera</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={contextMenu.inBenchMode}
              onClick={() => {
                viewportRef.current?.toggleBodyXRay()
                setContextMenu(null)
              }}
              className="w-full px-2 py-1.5 flex items-center justify-between text-left text-[11px] cae-status text-[var(--cae-text-primary)] hover:bg-[var(--cae-bg-elevated)] hover:text-[var(--cae-accent-cyan)] disabled:opacity-40 disabled:pointer-events-none"
            >
              <span className="flex items-center gap-2">
                <Eye className="h-3.5 w-3.5 text-[var(--cae-accent-cyan)] shrink-0" />
                <span>Toggle Body X-Ray</span>
              </span>
              <span
                className={`text-[9px] cae-telemetry uppercase ${
                  contextMenu.xRayEnabled
                    ? 'text-[var(--cae-accent-cyan)]'
                    : 'text-[var(--cae-text-muted)]'
                }`}
              >
                {contextMenu.xRayEnabled ? 'ON' : 'SOLID'}
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={contextMenu.partId === null || !onOpenInFaultLab}
              onClick={() => {
                const targetId = contextMenu.partId
                setContextMenu(null)
                if (targetId !== null) {
                  onOpenInFaultLab?.(targetId)
                }
              }}
              className="w-full px-2 py-1.5 flex items-center justify-between text-left text-[11px] cae-status text-[var(--cae-text-primary)] hover:bg-[var(--cae-bg-elevated)] hover:text-[var(--cae-accent-amber)] disabled:opacity-40 disabled:pointer-events-none"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 text-[var(--cae-accent-amber)] shrink-0" />
                <span>Open in Fault Lab</span>
              </span>
            </button>

            <div className="my-0.5 border-t border-[var(--cae-border-hairline)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenu(null)
                setActiveView('iso')
                viewportRef.current?.resetCamera()
              }}
              className="w-full px-2 py-1.5 flex items-center justify-between text-left text-[11px] cae-status text-[var(--cae-text-primary)] hover:bg-[var(--cae-bg-elevated)] hover:text-[var(--cae-accent-cyan)]"
            >
              <span className="flex items-center gap-2">
                <RotateCcw className="h-3.5 w-3.5 text-[var(--cae-text-secondary)] shrink-0" />
                <span>Reset Camera</span>
              </span>
              <span className="text-[9px] cae-telemetry text-[var(--cae-text-muted)]">[1]</span>
            </button>
          </div>
        </div>
      )}

      {((!showcaseActive && selectedModule !== undefined && mode !== 'manual' && benchPartId === null) ||
        (!showcaseActive && mode === 'manual' && benchPartId === null) ||
        (!showcaseActive && benchPartId === null && Boolean(designOverlay)) ||
        kioskCaption !== undefined) && (
        <div className="pointer-events-none absolute inset-x-2 bottom-2 z-20 flex flex-col gap-1.5">
          {((!showcaseActive && selectedModule !== undefined && mode !== 'manual' && benchPartId === null) ||
            (!showcaseActive && mode === 'manual' && benchPartId === null)) && (
            <div className="flex flex-col gap-1.5 items-start max-w-full">
              {!showcaseActive && selectedModule !== undefined && mode !== 'manual' && benchPartId === null && (
                <div className="pointer-events-auto w-56 max-w-full border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between border-b border-[var(--cae-border-hairline)] pb-1.5">
                    <div className="flex flex-col">
                      <span className="text-[11px] cae-status font-semibold text-[var(--cae-text-primary)]">
                        MODULE M{String(selectedModule.id).padStart(2, '0')}
                      </span>
                      <span className="text-[9.5px] cae-dimension text-[var(--cae-text-secondary)]">
                        GRID R{Math.floor(selectedModule.id / 8)} / C{selectedModule.id % 8}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectModule(null)}
                      className="cae-detent h-5 w-5 text-[var(--cae-text-secondary)] cursor-pointer"
                      title="Close module inspector"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[11px] cae-telemetry">
                    <div className="bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] p-1.5">
                      <div className="text-[8.5px] text-[var(--cae-text-muted)]">TEMP</div>
                      <div className="font-semibold" style={{ color: modTempColor }}>
                        {selectedModule.temp_c.toFixed(1)}°C
                      </div>
                    </div>
                    <div className="bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] p-1.5">
                      <div className="text-[8.5px] text-[var(--cae-text-muted)]">VOLT</div>
                      <div className="text-[var(--cae-text-primary)] font-semibold">
                        {selectedModule.voltage_v.toFixed(2)}V
                      </div>
                    </div>
                    <div className="bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] p-1.5">
                      <div className="text-[8.5px] text-[var(--cae-text-muted)]">ESR</div>
                      <div className="text-[var(--cae-text-primary)] font-semibold">
                        {selectedModule.resistance_mohm.toFixed(1)}mΩ
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {!showcaseActive && mode === 'manual' && benchPartId === null && (
                <div className="pointer-events-auto border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] px-2.5 py-1.5 flex flex-col gap-1.5 max-w-full">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex flex-col text-[10px] cae-status text-[var(--cae-text-secondary)] pr-2 border-r border-[var(--cae-border-hairline)]">
                      <span className="text-[var(--cae-text-primary)] uppercase tracking-wider font-semibold">
                        LIVE DRIVE
                      </span>
                      <span>W / S KEYS</span>
                    </div>

                    <button
                      type="button"
                      data-active={throttleActive ? 'true' : 'false'}
                      data-tone="cyan"
                      onPointerDown={() => pushPedals(true, pedalsRef.current.brake)}
                      onPointerUp={() => pushPedals(false, pedalsRef.current.brake)}
                      onPointerLeave={() => pushPedals(false, pedalsRef.current.brake)}
                      onPointerCancel={() => pushPedals(false, pedalsRef.current.brake)}
                      className="cae-detent h-6 px-2 cae-telemetry text-[10px] uppercase tracking-wider select-none cursor-pointer"
                    >
                      [W] THROTTLE {throttleActive ? '100%' : '0%'}
                    </button>

                    <button
                      type="button"
                      data-active={brakeActive ? 'true' : 'false'}
                      data-tone="amber"
                      onPointerDown={() => pushPedals(pedalsRef.current.throttle, true)}
                      onPointerUp={() => pushPedals(pedalsRef.current.throttle, false)}
                      onPointerLeave={() => pushPedals(pedalsRef.current.throttle, false)}
                      onPointerCancel={() => pushPedals(pedalsRef.current.throttle, false)}
                      className="cae-detent h-6 px-2 cae-telemetry text-[10px] uppercase tracking-wider select-none cursor-pointer"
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
            </div>
          )}

          {((!showcaseActive && benchPartId === null && Boolean(designOverlay)) ||
            kioskCaption !== undefined) && (
            <div className="flex flex-col items-center gap-1.5 pr-[102px]">
              {!showcaseActive && benchPartId === null && designOverlay}
              {kioskCaption !== undefined && (
                <div className="w-full flex justify-center">
                  {kioskCaption}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      </div>

      {/* Edge-docked bottom hints strip (shown only when Hints toggle is active, never obstructing 3D car) */}
      {!showcaseActive && benchPartId === null && hintsEnabled && (
        <div className="shrink-0 border-t border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] px-2.5 py-1 flex flex-wrap items-center gap-2">
          <ToggleHint
            active
            labelPrefix={
              displayMode === 'health'
                ? 'Health Mode'
                : thermalOverlayEnabled
                  ? 'Thermal Overlay'
                  : 'CAD PBR Mode'
            }
            hint={
              displayMode === 'health'
                ? 'Colors all 3D parts by remaining State of Health status.'
                : thermalOverlayEnabled
                  ? 'Colors battery modules, hot brakes, and EDU housing using live thermal shaders.'
                  : 'Thermal heatmap tinting paused to inspect unpainted metallic CAD materials.'
            }
          />
          {sectionCutEnabled && (
            <ToggleHint
              active
              tone="warn"
              labelPrefix={`Section Cut (${sectionAxis.toUpperCase()})`}
              hint="Slices local hardware along the active CAD plane to inspect internal packaging."
            />
          )}
          {onRoadMotionChange && (
            <ToggleHint
              active
              labelPrefix="Road Motion"
              hint="Scrolls floor grid at live speed and tilts chassis on hills."
            />
          )}
          {explodedFactor > 0 && (
            <ToggleHint
              active
              labelPrefix="Explode"
              hint="Separates 3D chassis and components to inspect hidden internal parts."
            />
          )}
          <ToggleHint
            active
            tone="neutral"
            labelPrefix={camHint.label}
            hint={camHint.hint}
          />
        </div>
      )}
    </section>
  )
}
