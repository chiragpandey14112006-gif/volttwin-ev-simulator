import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ViewportEngine } from '../../engine/ViewportEngine'
import type {
  BodyStyle,
  DesignCategoryId,
  DesignPartId,
  VehicleProportions,
} from '../../types/telemetry'
import {
  calculateDesignVehicleCoG,
  computeEstimatedRangeKm,
  type SwapDeltaInfo,
  type VehicleWeightBalance,
} from './cogPhysics'
import type {
  DesignV2ApplyResponse,
  DesignV2CatalogResponse,
  DesignV2CategoryMeta,
  DesignV2PartItem,
  DesignV2Prototype,
  DesignV2PrototypesResponse,
  DesignV2SimulatorProfile,
  DesignV2StateResponse,
  DesignV2TestBenchResult,
  DesignV2ValidationResult,
  GarageBuildRecord,
  GarageListResponse,
} from './types'

const ALL_CATEGORIES: readonly DesignCategoryId[] = [
  'energy_charging',
  'powertrain_drive',
  'power_electronics',
  'thermal_cabin',
  'chassis_brakes',
  'body_safety',
]

export interface DesignV2LoadResponseExt extends DesignV2StateResponse {
  status: string
  name: string
  manufacturer: string
  platform: string
}

export interface DesignV2SyncMeta {
  label: string
  claimedRangeKm: number
}

export interface UseDesignStudioV2Result {
  categories: readonly DesignV2CategoryMeta[]
  parts: readonly DesignV2PartItem[]
  prototypes: readonly DesignV2Prototype[]
  activePrototypeId: string
  bodyStyle: BodyStyle
  selectedParts: Partial<Record<DesignPartId, string>>
  expandedCategories: ReadonlySet<DesignCategoryId>
  focusedCategory: DesignCategoryId | null
  selectedPartId: DesignPartId | null
  simpleMode: boolean
  showBodyShell: boolean
  showCoG: boolean
  weightBalance: VehicleWeightBalance | null
  swapDelta: SwapDeltaInfo | null
  validation: DesignV2ValidationResult | null
  testBenchResult: DesignV2TestBenchResult | null
  showTestModal: boolean
  loading: boolean
  validating: boolean
  applying: boolean
  testing: boolean
  garageBuilds: readonly GarageBuildRecord[]
  savingGarage: boolean
  exportingPdf: boolean
  garageStatusMsg: string | null
  errorMsg: string | null
  appliedStatusMsg: string | null
  setSimpleMode: (simple: boolean) => void
  toggleCategory: (categoryId: DesignCategoryId) => void
  expandAllCategories: () => void
  collapseAllCategories: () => void
  toggleCategoryFocus: (categoryId: DesignCategoryId) => void
  selectPart: (partId: DesignPartId) => void
  selectPrototype: (prototypeId: string) => Promise<void>
  startCustomFromScratch: () => Promise<void>
  setCustomBodyStyle: (style: BodyStyle) => Promise<void>
  swapPartOption: (partId: DesignPartId, specId: string) => Promise<void>
  removePartOption: (partId: DesignPartId) => Promise<void>
  autoFixMismatch: () => Promise<void>
  applyAndDrive: () => Promise<void>
  loadBuildIntoLiveTwin: (
    nextParts: Partial<Record<DesignPartId, string>>,
    prototypeId: string | null,
    bodyStyle?: VehicleProportions['body_style'],
  ) => Promise<boolean>
  runAutomatedTest: () => Promise<void>
  closeTestModal: () => void
  toggleBodyShell: () => void
  toggleCoG: () => void
  dismissSwapDelta: () => void
  resetCamera: () => void
  exportBuildJson: () => void
  saveToGarage: (name: string, notes?: string) => Promise<boolean>
  loadFromGarage: (buildId: string) => Promise<boolean>
  duplicateGarageBuild: (buildId: string) => Promise<void>
  deleteGarageBuild: (buildId: string) => Promise<void>
  exportGarageBuildJson: (record: GarageBuildRecord) => void
  exportEngineeringPdf: (buildName?: string) => Promise<void>
}

export function useDesignStudioV2({
  apiBase,
  activeTabIsDesign,
  viewportRef,
  onSyncLiveSimulator,
}: {
  apiBase: string
  activeTabIsDesign: boolean
  viewportRef: React.RefObject<ViewportEngine | null>
  onSyncLiveSimulator: (
    simulatorProfile: DesignV2SimulatorProfile,
    appliedLegacySpecs?: Record<string, string>,
    meta?: DesignV2SyncMeta,
  ) => void
}): UseDesignStudioV2Result {
  const [categories, setCategories] = useState<DesignV2CategoryMeta[]>([])
  const [parts, setParts] = useState<DesignV2PartItem[]>([])
  const [prototypes, setPrototypes] = useState<DesignV2Prototype[]>([])

  const [activePrototypeId, setActivePrototypeId] = useState<string>('tata_nexon_ev_45')
  const [bodyStyle, setBodyStyle] = useState<BodyStyle>('compact_suv')
  const [selectedParts, setSelectedParts] = useState<Partial<Record<DesignPartId, string>>>({})
  const [expandedCategories, setExpandedCategories] = useState<ReadonlySet<DesignCategoryId>>(
    () => new Set<DesignCategoryId>(ALL_CATEGORIES),
  )
  const [focusedCategory, setFocusedCategory] = useState<DesignCategoryId | null>(null)
  const [selectedPartId, setSelectedPartId] = useState<DesignPartId | null>('battery_pack')
  const [simpleMode, setSimpleMode] = useState<boolean>(true)
  const [showBodyShell, setShowBodyShell] = useState<boolean>(true)
  const [showCoG, setShowCoG] = useState<boolean>(true)
  const [swapDelta, setSwapDelta] = useState<SwapDeltaInfo | null>(null)

  const [validation, setValidation] = useState<DesignV2ValidationResult | null>(null)
  const [testBenchResult, setTestBenchResult] = useState<DesignV2TestBenchResult | null>(null)
  const [showTestModal, setShowTestModal] = useState<boolean>(false)

  const [loading, setLoading] = useState<boolean>(true)
  const [validating, setValidating] = useState<boolean>(false)
  const [applying, setApplying] = useState<boolean>(false)
  const [testing, setTesting] = useState<boolean>(false)
  const [garageBuilds, setGarageBuilds] = useState<GarageBuildRecord[]>([])
  const [savingGarage, setSavingGarage] = useState<boolean>(false)
  const [exportingPdf, setExportingPdf] = useState<boolean>(false)
  const [garageStatusMsg, setGarageStatusMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [appliedStatusMsg, setAppliedStatusMsg] = useState<string | null>(null)

  const selectedPartsRef = useRef(selectedParts)
  const activePrototypeIdRef = useRef(activePrototypeId)
  const bodyStyleRef = useRef(bodyStyle)
  const prototypesRef = useRef(prototypes)
  const partsRef = useRef(parts)
  const validationRef = useRef(validation)
  const testBenchResultRef = useRef(testBenchResult)
  const liveProportionsRef = useRef<VehicleProportions | null>(null)
  const wasInDesignRef = useRef<boolean>(false)
  const validateAbortRef = useRef<AbortController | null>(null)
  const validateSeqRef = useRef<number>(0)
  const swapDeltaSeqRef = useRef<number>(0)
  const swapDeltaTimerRef = useRef<number | null>(null)

  useEffect(() => {
    selectedPartsRef.current = selectedParts
  }, [selectedParts])

  useEffect(() => {
    activePrototypeIdRef.current = activePrototypeId
  }, [activePrototypeId])

  useEffect(() => {
    bodyStyleRef.current = bodyStyle
  }, [bodyStyle])

  useEffect(() => {
    prototypesRef.current = prototypes
  }, [prototypes])

  useEffect(() => {
    partsRef.current = parts
  }, [parts])

  useEffect(() => {
    validationRef.current = validation
  }, [validation])

  useEffect(() => {
    testBenchResultRef.current = testBenchResult
  }, [testBenchResult])

  useEffect(() => {
    return () => {
      validateAbortRef.current?.abort()
      if (swapDeltaTimerRef.current !== null) {
        window.clearTimeout(swapDeltaTimerRef.current)
      }
    }
  }, [])

  const pushSwapDelta = useCallback(
    (
      title: string,
      subtitle: string,
      massDeltaKg: number,
      rangeDeltaKm: number,
      costDeltaLakhs: number,
    ): number => {
      const id = ++swapDeltaSeqRef.current
      if (swapDeltaTimerRef.current !== null) {
        window.clearTimeout(swapDeltaTimerRef.current)
      }
      setSwapDelta({
        id,
        title,
        subtitle,
        massDeltaKg: Math.round(massDeltaKg),
        rangeDeltaKm: Math.round(rangeDeltaKm),
        costDeltaLakhs: Number(costDeltaLakhs.toFixed(2)),
      })
      swapDeltaTimerRef.current = window.setTimeout(() => {
        setSwapDelta((cur) => (cur?.id === id ? null : cur))
      }, 5500)
      return id
    },
    [],
  )

  const dismissSwapDelta = useCallback(() => {
    if (swapDeltaTimerRef.current !== null) {
      window.clearTimeout(swapDeltaTimerRef.current)
      swapDeltaTimerRef.current = null
    }
    setSwapDelta(null)
  }, [])

  const toApiProtoId = (protoId: string): string | null =>
    protoId === 'custom' ? null : protoId

  const runValidate = useCallback(
    async (
      nextParts: Partial<Record<DesignPartId, string>>,
      protoId: string,
      nextStyle: BodyStyle,
    ) => {
      validateAbortRef.current?.abort()
      const controller = new AbortController()
      validateAbortRef.current = controller
      const seq = ++validateSeqRef.current
      setValidating(true)
      try {
        const res = await fetch(`${apiBase}/api/design/v2/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selected_parts: nextParts,
            prototype_id: toApiProtoId(protoId),
            body_style: nextStyle,
          }),
          signal: controller.signal,
        })
        if (seq !== validateSeqRef.current) return null
        if (!res.ok) {
          setErrorMsg(`Validation failed (HTTP ${res.status})`)
          return null
        }
        const data = (await res.json()) as DesignV2ValidationResult
        if (seq !== validateSeqRef.current) return null
        setValidation(data)
        if (activeTabIsDesign && data.proportions) {
          viewportRef.current?.setVehicleProportions(data.proportions)
        }
        setErrorMsg(null)
        return data
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return null
        }
        if (seq === validateSeqRef.current) {
          setErrorMsg('Unable to reach Design Studio validation API')
        }
        return null
      } finally {
        if (seq === validateSeqRef.current) {
          setValidating(false)
        }
      }
    },
    [activeTabIsDesign, apiBase, viewportRef],
  )

  useEffect(() => {
    const controller = new AbortController()
    const loadInitial = async () => {
      setLoading(true)
      try {
        const [catRes, protoRes, stateRes, garageRes] = await Promise.all([
          fetch(`${apiBase}/api/design/v2/catalog`, { signal: controller.signal }),
          fetch(`${apiBase}/api/design/v2/prototypes`, { signal: controller.signal }),
          fetch(`${apiBase}/api/design/v2/state`, { signal: controller.signal }),
          fetch(`${apiBase}/api/garage/builds`, { signal: controller.signal }),
        ])
        if (catRes.ok) {
          const catData = (await catRes.json()) as DesignV2CatalogResponse
          setCategories(catData.categories)
          setParts(catData.parts)
        }
        if (protoRes.ok) {
          const protoData = (await protoRes.json()) as DesignV2PrototypesResponse
          setPrototypes(protoData.prototypes)
        }
        if (stateRes.ok) {
          const stData = (await stateRes.json()) as DesignV2StateResponse
          setActivePrototypeId(stData.prototype_id ?? 'custom')
          setBodyStyle(stData.validation.proportions.body_style)
          setSelectedParts(stData.selected_parts)
          setValidation(stData.validation)
          liveProportionsRef.current = stData.validation.proportions
        }
        if (garageRes.ok) {
          const gData = (await garageRes.json()) as GarageListResponse
          setGarageBuilds(gData.builds)
        }
        setErrorMsg(null)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setErrorMsg('Unable to load Design Studio v2 catalog from backend')
      } finally {
        setLoading(false)
      }
    }
    void loadInitial()
    return () => controller.abort()
  }, [apiBase])

  const weightBalance = useMemo<VehicleWeightBalance | null>(() => {
    if (parts.length === 0) return null
    return calculateDesignVehicleCoG({
      parts,
      selectedParts,
      proportions: validation?.proportions,
      bodyStyle,
      curbMassFallbackKg: validation?.bom.total_curb_mass_kg,
    })
  }, [bodyStyle, parts, selectedParts, validation?.bom.total_curb_mass_kg, validation?.proportions])

  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    if (activeTabIsDesign) {
      wasInDesignRef.current = true
      if (validation?.proportions) {
        vp.setVehicleProportions(validation.proportions)
      }
      vp.setCategoryFocus(focusedCategory)
      vp.setPartVisibility('body_shell', showBodyShell)
      vp.setDesignSpecOverrides(selectedParts)
      for (const part of parts) {
        vp.setPartVisibility(part.part_id, selectedParts[part.part_id] !== undefined)
      }
      vp.setCoGMarker(
        showCoG && weightBalance !== null
          ? {
              visible: true,
              xM: weightBalance.cogXM,
              yM: weightBalance.cogYM,
              zM: weightBalance.cogZM,
            }
          : { visible: false, xM: 0, yM: 0.49, zM: 0 },
      )
    } else {
      if (wasInDesignRef.current) {
        wasInDesignRef.current = false
        vp.setVehicleProportions(liveProportionsRef.current)
      }
      vp.setCategoryFocus(null)
      vp.setPartVisibility('body_shell', true)
      vp.setDesignSpecOverrides(null)
      vp.setCoGMarker(null)
      for (const part of parts) {
        vp.setPartVisibility(part.part_id, true)
      }
    }
  }, [
    activeTabIsDesign,
    focusedCategory,
    parts,
    selectedParts,
    showBodyShell,
    showCoG,
    validation?.proportions,
    viewportRef,
    weightBalance,
  ])

  useEffect(() => {
    const vp = viewportRef.current
    if (!vp || !activeTabIsDesign) return
    return vp.onDesignPartSelect((partId) => {
      if (partId === null) return
      setSelectedPartId(partId)
      const owner = parts.find((p) => p.part_id === partId)
      if (owner) {
        setExpandedCategories((prev) => {
          if (prev.has(owner.category_id)) return prev
          const next = new Set(prev)
          next.add(owner.category_id)
          return next
        })
      }
    })
  }, [activeTabIsDesign, parts, viewportRef])

  const toggleCategory = useCallback((categoryId: DesignCategoryId) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev)
      if (next.has(categoryId)) {
        next.delete(categoryId)
      } else {
        next.add(categoryId)
      }
      return next
    })
  }, [])

  const expandAllCategories = useCallback(() => {
    setExpandedCategories(new Set<DesignCategoryId>(ALL_CATEGORIES))
  }, [])

  const collapseAllCategories = useCallback(() => {
    setExpandedCategories(new Set<DesignCategoryId>())
  }, [])

  const toggleCategoryFocus = useCallback(
    (categoryId: DesignCategoryId) => {
      setFocusedCategory((prev) => {
        const next = prev === categoryId ? null : categoryId
        viewportRef.current?.setCategoryFocus(next)
        return next
      })
    },
    [viewportRef],
  )

  const selectPart = useCallback(
    (partId: DesignPartId) => {
      setSelectedPartId(partId)
      viewportRef.current?.selectPart(partId)
    },
    [viewportRef],
  )

  const selectPrototype = useCallback(
    async (prototypeId: string) => {
      setAppliedStatusMsg(null)
      setErrorMsg(null)
      setTestBenchResult(null)
      if (prototypeId === 'custom') {
        setActivePrototypeId('custom')
        await runValidate(selectedPartsRef.current, 'custom', bodyStyleRef.current)
        return
      }
      const prevVal = validationRef.current
      const prevPartsSnap = { ...selectedPartsRef.current }
      const prevMass = prevVal?.bom.total_curb_mass_kg ?? 1538
      const prevCost = prevVal?.bom.estimated_cost_inr_lakhs ?? 15.95
      const prevRange = computeEstimatedRangeKm(
        prevVal,
        prevPartsSnap,
        testBenchResultRef.current,
      )
      try {
        const res = await fetch(`${apiBase}/api/design/v2/prototypes/${prototypeId}/load`, {
          method: 'POST',
        })
        if (!res.ok) {
          setErrorMsg(`Failed to load prototype (HTTP ${res.status})`)
          return
        }
        const data = (await res.json()) as DesignV2LoadResponseExt
        const resolvedProtoId = data.prototype_id ?? prototypeId
        setActivePrototypeId(resolvedProtoId)
        setBodyStyle(data.proportions.body_style)
        setSelectedParts(data.selected_parts)
        setValidation(data.validation)
        liveProportionsRef.current = data.proportions
        const fallbackProto = prototypesRef.current.find(
          (p) => p.prototype_id === resolvedProtoId,
        )
        const label = data.name || fallbackProto?.name || 'Custom Build'
        onSyncLiveSimulator(data.simulator_profile, data.applied_legacy_specs, {
          label,
          claimedRangeKm: data.validation.vehicle_specs.claimed_range_km,
        })
        viewportRef.current?.setDesignSpecOverrides(data.selected_parts)
        viewportRef.current?.setVehicleProportions(data.proportions)
        viewportRef.current?.animateArchetypeSwap()
        const nextRange = computeEstimatedRangeKm(data.validation, data.selected_parts, null)
        pushSwapDelta(
          label,
          `${data.proportions.body_archetype?.replaceAll('_', ' ') ?? data.proportions.body_style}`,
          data.bom.total_curb_mass_kg - prevMass,
          nextRange - prevRange,
          data.bom.estimated_cost_inr_lakhs - prevCost,
        )
      } catch {
        setErrorMsg('Unable to connect to prototype loader endpoint')
      }
    },
    [apiBase, onSyncLiveSimulator, pushSwapDelta, runValidate, viewportRef],
  )

  const startCustomFromScratch = useCallback(async () => {
    setAppliedStatusMsg(null)
    setErrorMsg(null)
    setTestBenchResult(null)
    dismissSwapDelta()
    setActivePrototypeId('custom')
    setExpandedCategories(new Set<DesignCategoryId>(ALL_CATEGORIES))
    setFocusedCategory(null)
    setSelectedParts({})
    viewportRef.current?.setCategoryFocus(null)
    viewportRef.current?.setDesignSpecOverrides({})
    viewportRef.current?.selectPart(null)
    viewportRef.current?.animateArchetypeSwap()
    await runValidate({}, 'custom', bodyStyleRef.current)
  }, [dismissSwapDelta, runValidate, viewportRef])

  const setCustomBodyStyle = useCallback(
    async (nextStyle: BodyStyle) => {
      setAppliedStatusMsg(null)
      setTestBenchResult(null)
      const prevVal = validationRef.current
      const prevPartsSnap = { ...selectedPartsRef.current }
      const prevMass = prevVal?.bom.total_curb_mass_kg ?? 1538
      const prevCost = prevVal?.bom.estimated_cost_inr_lakhs ?? 15.95
      const prevRange = computeEstimatedRangeKm(prevVal, prevPartsSnap, testBenchResultRef.current)

      setBodyStyle(nextStyle)
      setActivePrototypeId('custom')
      const nextVal = await runValidate(prevPartsSnap, 'custom', nextStyle)
      if (nextVal !== null) {
        if (nextVal.proportions) {
          viewportRef.current?.setVehicleProportions(nextVal.proportions)
        }
        viewportRef.current?.animateArchetypeSwap()
        const nextRange = computeEstimatedRangeKm(nextVal, prevPartsSnap, null)
        pushSwapDelta(
          `Body Style :: ${nextStyle.replaceAll('_', ' ').toUpperCase()}`,
          'Chassis Architecture',
          nextVal.bom.total_curb_mass_kg - prevMass,
          nextRange - prevRange,
          nextVal.bom.estimated_cost_inr_lakhs - prevCost,
        )
      }
    },
    [pushSwapDelta, runValidate, viewportRef],
  )

  const swapPartOption = useCallback(
    async (partId: DesignPartId, specId: string) => {
      setAppliedStatusMsg(null)
      setTestBenchResult(null)
      const prevPartsSnap = { ...selectedPartsRef.current }
      const oldSpecId = prevPartsSnap[partId]
      const prevVal = validationRef.current
      const prevMass = prevVal?.bom.total_curb_mass_kg ?? 1538
      const prevCost = prevVal?.bom.estimated_cost_inr_lakhs ?? 15.95
      const prevRange = computeEstimatedRangeKm(prevVal, prevPartsSnap, testBenchResultRef.current)

      const partMeta = partsRef.current.find((p) => p.part_id === partId)
      const oldOpt = partMeta?.options.find((o) => o.spec_id === oldSpecId)
      const newOpt = partMeta?.options.find((o) => o.spec_id === specId)

      const nextParts: Partial<Record<DesignPartId, string>> = {
        ...prevPartsSnap,
        [partId]: specId,
      }
      setSelectedParts(nextParts)
      setSelectedPartId(partId)
      viewportRef.current?.setDesignSpecOverrides(nextParts)
      viewportRef.current?.setPartVisibility(partId, true)
      viewportRef.current?.highlightPartSwap(partId, true)

      const optMassDelta = newOpt ? Math.round(newOpt.mass_kg - (oldOpt?.mass_kg ?? 0)) : 0
      const optCostDelta = newOpt
        ? Number((newOpt.cost_inr_lakhs - (oldOpt?.cost_inr_lakhs ?? 0)).toFixed(2))
        : 0
      const optEffDelta = newOpt
        ? newOpt.efficiency_delta_pct - (oldOpt?.efficiency_delta_pct ?? 0)
        : 0
      const optimisticRangeDelta = Math.round(optEffDelta * 3.8 - optMassDelta * 0.14)
      pushSwapDelta(
        newOpt?.label ?? specId,
        partMeta?.name ?? partId,
        optMassDelta,
        optimisticRangeDelta,
        optCostDelta,
      )

      const nextVal = await runValidate(nextParts, activePrototypeIdRef.current, bodyStyleRef.current)
      if (nextVal !== null && prevVal !== null) {
        const nextRange = computeEstimatedRangeKm(nextVal, nextParts, null)
        pushSwapDelta(
          newOpt?.label ?? specId,
          partMeta?.name ?? partId,
          nextVal.bom.total_curb_mass_kg - prevMass,
          nextRange - prevRange,
          nextVal.bom.estimated_cost_inr_lakhs - prevCost,
        )
      }
    },
    [pushSwapDelta, runValidate, viewportRef],
  )

  const removePartOption = useCallback(
    async (partId: DesignPartId) => {
      setAppliedStatusMsg(null)
      setTestBenchResult(null)
      const prevPartsSnap = { ...selectedPartsRef.current }
      const oldSpecId = prevPartsSnap[partId]
      const prevVal = validationRef.current
      const prevMass = prevVal?.bom.total_curb_mass_kg ?? 1538
      const prevCost = prevVal?.bom.estimated_cost_inr_lakhs ?? 15.95
      const prevRange = computeEstimatedRangeKm(prevVal, prevPartsSnap, testBenchResultRef.current)

      const partMeta = partsRef.current.find((p) => p.part_id === partId)
      const oldOpt = partMeta?.options.find((o) => o.spec_id === oldSpecId)

      const nextParts: Partial<Record<DesignPartId, string>> = { ...prevPartsSnap }
      delete nextParts[partId]
      setSelectedParts(nextParts)
      setActivePrototypeId('custom')
      viewportRef.current?.setDesignSpecOverrides(nextParts)
      viewportRef.current?.setPartVisibility(partId, false)

      const nextVal = await runValidate(nextParts, 'custom', bodyStyleRef.current)
      if (nextVal !== null && prevVal !== null) {
        const nextRange = computeEstimatedRangeKm(nextVal, nextParts, null)
        pushSwapDelta(
          `Removed ${partMeta?.name ?? partId}`,
          oldOpt?.label ?? 'Slot Empty',
          nextVal.bom.total_curb_mass_kg - prevMass,
          nextRange - prevRange,
          nextVal.bom.estimated_cost_inr_lakhs - prevCost,
        )
      }
    },
    [pushSwapDelta, runValidate, viewportRef],
  )

  const autoFixMismatch = useCallback(async () => {
    const patch = validation?.auto_fix_patch
    if (!patch || Object.keys(patch).length === 0) return
    setAppliedStatusMsg(null)
    setTestBenchResult(null)
    const prevPartsSnap = { ...selectedPartsRef.current }
    const prevVal = validationRef.current
    const prevMass = prevVal?.bom.total_curb_mass_kg ?? 1538
    const prevCost = prevVal?.bom.estimated_cost_inr_lakhs ?? 15.95
    const prevRange = computeEstimatedRangeKm(prevVal, prevPartsSnap, testBenchResultRef.current)

    const nextParts: Partial<Record<DesignPartId, string>> = {
      ...prevPartsSnap,
      ...patch,
    }
    setSelectedParts(nextParts)
    viewportRef.current?.setDesignSpecOverrides(nextParts)
    const firstFixed = Object.keys(patch)[0]
    if (firstFixed) {
      viewportRef.current?.highlightPartSwap(firstFixed, true)
    }
    const nextVal = await runValidate(nextParts, activePrototypeIdRef.current, bodyStyleRef.current)
    if (nextVal !== null && prevVal !== null) {
      const nextRange = computeEstimatedRangeKm(nextVal, nextParts, null)
      pushSwapDelta(
        `Auto-Fixed ${Object.keys(patch).length} Slot(s)`,
        'Compatibility Guard',
        nextVal.bom.total_curb_mass_kg - prevMass,
        nextRange - prevRange,
        nextVal.bom.estimated_cost_inr_lakhs - prevCost,
      )
    }
  }, [pushSwapDelta, runValidate, validation?.auto_fix_patch, viewportRef])

  const applyAndDrive = useCallback(async () => {
    setApplying(true)
    setErrorMsg(null)
    setAppliedStatusMsg(null)
    try {
      const res = await fetch(`${apiBase}/api/design/v2/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selected_parts: selectedPartsRef.current,
          prototype_id: toApiProtoId(activePrototypeIdRef.current),
          body_style: bodyStyleRef.current,
        }),
      })
      if (!res.ok) {
        setErrorMsg(`Apply failed (HTTP ${res.status})`)
        return
      }
      const data = (await res.json()) as DesignV2ApplyResponse
      setSelectedParts(data.selected_parts)
      setValidation(data.validation)
      setBodyStyle(data.proportions.body_style)
      liveProportionsRef.current = data.proportions
      viewportRef.current?.setVehicleProportions(data.proportions)
      const resolvedProtoId = data.prototype_id ?? activePrototypeIdRef.current
      const proto = prototypesRef.current.find((p) => p.prototype_id === resolvedProtoId)
      const isModified =
        proto !== undefined &&
        Object.entries(proto.selected_parts).some(
          ([k, v]) => data.selected_parts[k as DesignPartId] !== v,
        )
      const label =
        activePrototypeIdRef.current === 'custom'
          ? 'My Custom EV'
          : proto
            ? isModified
              ? `${proto.name} (Modified)`
              : proto.name
            : 'Custom Build'
      onSyncLiveSimulator(data.simulator_profile, data.applied_legacy_specs, {
        label,
        claimedRangeKm: data.validation.vehicle_specs.claimed_range_km,
      })
      setAppliedStatusMsg(
        `Synced to Twin :: ${data.simulator_profile.pack_capacity_kwh} kWh | ${data.simulator_profile.peak_power_kw} kW | ${data.simulator_profile.mass_kg} kg`,
      )
    } catch {
      setErrorMsg('Unable to apply build to Digital Twin')
    } finally {
      setApplying(false)
    }
  }, [apiBase, onSyncLiveSimulator, viewportRef])

  const loadBuildIntoLiveTwin = useCallback(
    async (
      nextParts: Partial<Record<DesignPartId, string>>,
      prototypeId: string | null,
      nextStyle?: VehicleProportions['body_style'],
    ): Promise<boolean> => {
      setApplying(true)
      setErrorMsg(null)
      setAppliedStatusMsg(null)
      try {
        const res = await fetch(`${apiBase}/api/design/v2/apply`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selected_parts: nextParts,
            prototype_id: prototypeId === 'custom' ? null : prototypeId,
            body_style: nextStyle ?? null,
          }),
        })
        if (!res.ok) {
          setErrorMsg(`Load build failed (HTTP ${res.status})`)
          return false
        }
        const data = (await res.json()) as DesignV2ApplyResponse
        setActivePrototypeId(data.prototype_id ?? 'custom')
        setBodyStyle(data.proportions.body_style)
        setSelectedParts(data.selected_parts)
        setValidation(data.validation)
        liveProportionsRef.current = data.proportions
        viewportRef.current?.setVehicleProportions(data.proportions)
        const resolvedProtoId = data.prototype_id ?? prototypeId
        const proto = prototypesRef.current.find((p) => p.prototype_id === resolvedProtoId)
        const isModified =
          proto !== undefined &&
          Object.entries(proto.selected_parts).some(
            ([k, v]) => data.selected_parts[k as DesignPartId] !== v,
          )
        const label = proto
          ? isModified
            ? `${proto.name} (Modified)`
            : proto.name
          : 'My Custom EV'
        onSyncLiveSimulator(data.simulator_profile, data.applied_legacy_specs, {
          label,
          claimedRangeKm: data.validation.vehicle_specs.claimed_range_km,
        })
        setAppliedStatusMsg(
          `Synced to Twin :: ${data.simulator_profile.pack_capacity_kwh} kWh | ${data.simulator_profile.peak_power_kw} kW | ${data.simulator_profile.mass_kg} kg`,
        )
        return true
      } catch {
        setErrorMsg('Unable to load comparison winner to Digital Twin')
        return false
      } finally {
        setApplying(false)
      }
    },
    [apiBase, onSyncLiveSimulator, viewportRef],
  )

  const runAutomatedTest = useCallback(async () => {
    setTesting(true)
    setErrorMsg(null)
    try {
      const res = await fetch(`${apiBase}/api/design/v2/test-bench`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selected_parts: selectedPartsRef.current,
          prototype_id: toApiProtoId(activePrototypeIdRef.current),
          body_style: bodyStyleRef.current,
        }),
      })
      if (!res.ok) {
        setErrorMsg(`Automated car test failed (HTTP ${res.status})`)
        return
      }
      const data = (await res.json()) as DesignV2TestBenchResult
      setTestBenchResult(data)
      setShowTestModal(true)
    } catch {
      setErrorMsg('Unable to run automated car test bench')
    } finally {
      setTesting(false)
    }
  }, [apiBase])

  const closeTestModal = useCallback(() => {
    setShowTestModal(false)
  }, [])

  const toggleBodyShell = useCallback(() => {
    setShowBodyShell((prev) => {
      const next = !prev
      viewportRef.current?.setPartVisibility('body_shell', next)
      return next
    })
  }, [viewportRef])

  const toggleCoG = useCallback(() => {
    setShowCoG((prev) => !prev)
  }, [])

  const resetCamera = useCallback(() => {
    const vp = viewportRef.current
    if (!vp) return
    vp.setIsolatedPart(null)
    setFocusedCategory(null)
    vp.setCategoryFocus(null)
    vp.setCameraView('iso')
  }, [viewportRef])

  const triggerBlobDownload = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }, [])

  const exportBuildJson = useCallback(() => {
    const payload = {
      exported_at: new Date().toISOString(),
      prototype_id: toApiProtoId(activePrototypeIdRef.current),
      body_style: bodyStyleRef.current,
      selected_parts: selectedPartsRef.current,
      validation,
      test_bench: testBenchResult,
    }
    triggerBlobDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `volttwin-${activePrototypeIdRef.current}-build.json`,
    )
  }, [testBenchResult, triggerBlobDownload, validation])

  const exportGarageBuildJson = useCallback(
    (record: GarageBuildRecord) => {
      const slug =
        record.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'build'
      triggerBlobDownload(
        new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }),
        `volttwin-${slug}.json`,
      )
    },
    [triggerBlobDownload],
  )

  const saveToGarage = useCallback(
    async (name: string, notes = ''): Promise<boolean> => {
      const trimmed = name.trim()
      if (!trimmed) return false
      setSavingGarage(true)
      setErrorMsg(null)
      setGarageStatusMsg(null)
      try {
        const res = await fetch(`${apiBase}/api/garage/builds`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: trimmed,
            notes,
            prototype_id: toApiProtoId(activePrototypeIdRef.current),
            body_style: bodyStyleRef.current,
            selected_parts: selectedPartsRef.current,
            test_bench: testBenchResult,
          }),
        })
        if (!res.ok) {
          setErrorMsg(`Save to garage failed (HTTP ${res.status})`)
          return false
        }
        const created = (await res.json()) as GarageBuildRecord
        setGarageBuilds((prev) => [created, ...prev])
        setGarageStatusMsg(`Saved "${created.name}" to SQLite Garage`)
        return true
      } catch {
        setErrorMsg('Unable to save EV build to SQLite Garage')
        return false
      } finally {
        setSavingGarage(false)
      }
    },
    [apiBase, testBenchResult],
  )

  const loadFromGarage = useCallback(
    async (buildId: string): Promise<boolean> => {
      setApplying(true)
      setErrorMsg(null)
      setGarageStatusMsg(null)
      try {
        const res = await fetch(`${apiBase}/api/garage/builds/${encodeURIComponent(buildId)}/load`, {
          method: 'POST',
        })
        if (!res.ok) {
          setErrorMsg(`Load from garage failed (HTTP ${res.status})`)
          return false
        }
        const data = (await res.json()) as DesignV2ApplyResponse
        setActivePrototypeId(data.prototype_id ?? 'custom')
        setBodyStyle(data.proportions.body_style)
        setSelectedParts(data.selected_parts)
        setValidation(data.validation)
        liveProportionsRef.current = data.proportions
        viewportRef.current?.setVehicleProportions(data.proportions)
        const matchedRecord = garageBuilds.find((b) => b.build_id === buildId)
        const label = matchedRecord?.name ?? 'Saved Garage Build'
        if (matchedRecord?.test_bench) {
          setTestBenchResult(matchedRecord.test_bench)
        }
        onSyncLiveSimulator(data.simulator_profile, data.applied_legacy_specs, {
          label,
          claimedRangeKm: data.validation.vehicle_specs.claimed_range_km,
        })
        setAppliedStatusMsg(
          `Loaded "${label}" :: ${data.simulator_profile.pack_capacity_kwh} kWh | ${data.simulator_profile.mass_kg} kg`,
        )
        setGarageStatusMsg(`Loaded "${label}" into Live Twin`)
        return true
      } catch {
        setErrorMsg('Unable to load saved build from SQLite Garage')
        return false
      } finally {
        setApplying(false)
      }
    },
    [apiBase, garageBuilds, onSyncLiveSimulator, viewportRef],
  )

  const duplicateGarageBuild = useCallback(
    async (buildId: string) => {
      setErrorMsg(null)
      setGarageStatusMsg(null)
      try {
        const res = await fetch(
          `${apiBase}/api/garage/builds/${encodeURIComponent(buildId)}/duplicate`,
          { method: 'POST' },
        )
        if (!res.ok) {
          setErrorMsg(`Duplicate failed (HTTP ${res.status})`)
          return
        }
        const copyRec = (await res.json()) as GarageBuildRecord
        setGarageBuilds((prev) => [copyRec, ...prev])
        setGarageStatusMsg(`Duplicated "${copyRec.name}"`)
      } catch {
        setErrorMsg('Unable to duplicate build in SQLite Garage')
      }
    },
    [apiBase],
  )

  const deleteGarageBuild = useCallback(
    async (buildId: string) => {
      setErrorMsg(null)
      setGarageStatusMsg(null)
      try {
        const res = await fetch(`${apiBase}/api/garage/builds/${encodeURIComponent(buildId)}`, {
          method: 'DELETE',
        })
        if (!res.ok) {
          setErrorMsg(`Delete failed (HTTP ${res.status})`)
          return
        }
        setGarageBuilds((prev) => prev.filter((b) => b.build_id !== buildId))
        setGarageStatusMsg('Deleted build from SQLite Garage')
      } catch {
        setErrorMsg('Unable to delete build from SQLite Garage')
      }
    },
    [apiBase],
  )

  const exportEngineeringPdf = useCallback(
    async (buildName?: string) => {
      setExportingPdf(true)
      setErrorMsg(null)
      try {
        const proto = prototypesRef.current.find((p) => p.prototype_id === activePrototypeIdRef.current)
        const resolvedName = buildName?.trim() || proto?.name || 'My Custom EV Build'
        const res = await fetch(`${apiBase}/api/reports/pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            build_name: resolvedName,
            prototype_id: toApiProtoId(activePrototypeIdRef.current),
            body_style: bodyStyleRef.current,
            selected_parts: selectedPartsRef.current,
          }),
        })
        if (!res.ok) {
          setErrorMsg(`PDF export failed (HTTP ${res.status})`)
          return
        }
        const pdfBlob = await res.blob()
        const slug =
          resolvedName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'build'
        triggerBlobDownload(pdfBlob, `VoltTwin_Engineering_Certificate_${slug}.pdf`)
        setGarageStatusMsg('Exported 2-page Engineering Certificate PDF')
      } catch {
        setErrorMsg('Unable to generate PDF Engineering Certificate')
      } finally {
        setExportingPdf(false)
      }
    },
    [apiBase, triggerBlobDownload],
  )

  return useMemo(
    () => ({
      categories,
      parts,
      prototypes,
      activePrototypeId,
      bodyStyle,
      selectedParts,
      expandedCategories,
      focusedCategory,
      selectedPartId,
      simpleMode,
      showBodyShell,
      showCoG,
      weightBalance,
      swapDelta,
      validation,
      testBenchResult,
      showTestModal,
      loading,
      validating,
      applying,
      testing,
      garageBuilds,
      savingGarage,
      exportingPdf,
      garageStatusMsg,
      errorMsg,
      appliedStatusMsg,
      setSimpleMode,
      toggleCategory,
      expandAllCategories,
      collapseAllCategories,
      toggleCategoryFocus,
      selectPart,
      selectPrototype,
      startCustomFromScratch,
      setCustomBodyStyle,
      swapPartOption,
      removePartOption,
      autoFixMismatch,
      applyAndDrive,
      loadBuildIntoLiveTwin,
      runAutomatedTest,
      closeTestModal,
      toggleBodyShell,
      toggleCoG,
      dismissSwapDelta,
      resetCamera,
      exportBuildJson,
      saveToGarage,
      loadFromGarage,
      duplicateGarageBuild,
      deleteGarageBuild,
      exportGarageBuildJson,
      exportEngineeringPdf,
    }),
    [
      categories,
      parts,
      prototypes,
      activePrototypeId,
      bodyStyle,
      selectedParts,
      expandedCategories,
      focusedCategory,
      selectedPartId,
      simpleMode,
      showBodyShell,
      showCoG,
      weightBalance,
      swapDelta,
      validation,
      testBenchResult,
      showTestModal,
      loading,
      validating,
      applying,
      testing,
      garageBuilds,
      savingGarage,
      exportingPdf,
      garageStatusMsg,
      errorMsg,
      appliedStatusMsg,
      toggleCategory,
      expandAllCategories,
      collapseAllCategories,
      toggleCategoryFocus,
      selectPart,
      selectPrototype,
      startCustomFromScratch,
      setCustomBodyStyle,
      swapPartOption,
      removePartOption,
      autoFixMismatch,
      applyAndDrive,
      loadBuildIntoLiveTwin,
      runAutomatedTest,
      closeTestModal,
      toggleBodyShell,
      toggleCoG,
      dismissSwapDelta,
      resetCamera,
      exportBuildJson,
      saveToGarage,
      loadFromGarage,
      duplicateGarageBuild,
      deleteGarageBuild,
      exportGarageBuildJson,
      exportEngineeringPdf,
    ],
  )
}
