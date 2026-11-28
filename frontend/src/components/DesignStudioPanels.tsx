import { useMemo, useState } from 'react'
import { Check, GitCompareArrows, Wrench } from 'lucide-react'
import type {
  CustomVehicleParams,
  DesignPartCatalogItem,
  PartId,
  PresetSpec,
  TelemetryFrame,
  VehiclePresetId,
} from '../types/telemetry'

const USD_TO_INR_LAKHS = 84 / 100000

const PLATFORM_OPTIONS: ReadonlyArray<{ id: VehiclePresetId; label: string }> = [
  { id: 'compact_suv_30', label: 'SUV 30 kWh' },
  { id: 'compact_suv_45', label: 'SUV 45 kWh' },
  { id: 'custom', label: 'Custom' },
]

function buildInitialDraftSpecs(
  catalog: readonly DesignPartCatalogItem[],
  liveParts: TelemetryFrame['parts'] | undefined,
): Partial<Record<PartId, string>> {
  const next: Partial<Record<PartId, string>> = {}
  const liveMap = new Map((liveParts ?? []).map((p) => [p.part_id, p.active_spec]))
  for (const item of catalog) {
    next[item.part_id] = liveMap.get(item.part_id) ?? item.default_spec
  }
  return next
}

export function DesignStudioLeftBuilderPanel({
  frame,
  catalog,
  presetId,
  presets,
  customParams,
  selectedPartId,
  draftSpecs,
  onSelectPart,
  onSelectPlatform,
  onChangeCustomDraft,
  onStageSpec,
}: {
  frame: TelemetryFrame | null
  catalog: readonly DesignPartCatalogItem[]
  presetId: VehiclePresetId
  presets: readonly PresetSpec[]
  customParams: CustomVehicleParams
  selectedPartId: PartId
  draftSpecs: Partial<Record<PartId, string>>
  onSelectPart: (partId: PartId) => void
  onSelectPlatform: (nextPreset: VehiclePresetId) => void
  onChangeCustomDraft: (next: CustomVehicleParams) => void
  onStageSpec: (partId: PartId, specId: string) => void
}) {
  const [showAllParts, setShowAllParts] = useState<boolean>(true)
  const livePartMap = new Map((frame?.parts ?? []).map((p) => [p.part_id, p]))

  const currentPlatformMass =
    presetId === 'custom'
      ? customParams.mass_kg
      : (presets.find((p) => p.id === presetId)?.mass_kg ??
        (presetId === 'compact_suv_30' ? 1390 : 1480))
  const currentPlatformCd =
    presetId === 'custom'
      ? customParams.drag_coefficient
      : (presets.find((p) => p.id === presetId)?.drag_coefficient ?? 0.31)

  const displayCatalog = showAllParts
    ? catalog
    : catalog.filter((entry) =>
        ['battery_pack', 'traction_inverter', 'cooling_loop', 'brake_system', 'tyres_hubs'].includes(
          entry.part_id,
        ),
      )

  return (
    <aside className="w-[280px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
          VEHICLE PLATFORM & CHASSIS
        </span>

        <div className="grid grid-cols-3 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
          {PLATFORM_OPTIONS.map((opt) => {
            const active = presetId === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectPlatform(opt.id)}
                className={`py-1.5 text-[10px] font-mono border transition-colors ${
                  active
                    ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                    : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-[#8B949E]">BASE CHASSIS MASS</span>
              <span className="tabular-nums text-[#E6EDF3] font-semibold">
                {currentPlatformMass.toFixed(0)} kg
              </span>
            </div>
            <input
              type="range"
              min={900}
              max={2800}
              step={20}
              value={currentPlatformMass}
              onChange={(e) => {
                onSelectPlatform('custom')
                onChangeCustomDraft({ ...customParams, mass_kg: Number(e.target.value) })
              }}
              className="w-full accent-[#38BDF8]"
            />
          </label>

          <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-[#8B949E]">DRAG COEFF (Cd)</span>
              <span className="tabular-nums text-[#E6EDF3] font-semibold">
                {currentPlatformCd.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.18}
              max={0.5}
              step={0.01}
              value={currentPlatformCd}
              onChange={(e) => {
                onSelectPlatform('custom')
                onChangeCustomDraft({ ...customParams, drag_coefficient: Number(e.target.value) })
              }}
              className="w-full accent-[#38BDF8]"
            />
          </label>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
            <Wrench className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>HARDWARE SPEC CATALOG</span>
          </div>
          <button
            type="button"
            onClick={() => setShowAllParts((prev) => !prev)}
            className="text-[9px] font-mono uppercase text-[#38BDF8] hover:underline"
          >
            {showAllParts ? 'CORE 5' : 'ALL 12'}
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          {displayCatalog.map((entry) => {
            const liveSpec = livePartMap.get(entry.part_id)?.active_spec ?? entry.default_spec
            const stagedSpec = draftSpecs[entry.part_id] ?? liveSpec
            const isSelected = selectedPartId === entry.part_id
            return (
              <div
                key={entry.part_id}
                onClick={() => onSelectPart(entry.part_id)}
                className={`border p-2.5 flex flex-col gap-2 cursor-pointer transition-colors ${
                  isSelected
                    ? 'border-[#38BDF8] bg-[#171C24]'
                    : 'border-[#222933] bg-[#0B0E11] hover:bg-[#171C24]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-semibold text-[#E6EDF3] truncate">
                    {entry.name}
                  </span>
                  {stagedSpec !== liveSpec && (
                    <span className="text-[9px] font-mono uppercase text-[#F59E0B] shrink-0">
                      STAGED
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  {entry.specs.map((spec) => {
                    const active = stagedSpec === spec.spec_id
                    return (
                      <button
                        key={spec.spec_id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onSelectPart(entry.part_id)
                          onStageSpec(entry.part_id, spec.spec_id)
                        }}
                        title={spec.summary}
                        className={`px-2 py-1.5 text-left text-[10px] font-mono border transition-colors flex items-center justify-between gap-1 ${
                          active
                            ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                            : 'border-[#222933] bg-[#12161C] text-[#8B949E] hover:text-[#E6EDF3]'
                        }`}
                      >
                        <span className="truncate">{spec.label}</span>
                        <span className="text-[9px] tabular-nums shrink-0">
                          {spec.mass_delta_kg >= 0 ? '+' : ''}
                          {spec.mass_delta_kg.toFixed(0)}kg
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </section>
    </aside>
  )
}

export function DesignStudioRightScorecardPanel({
  frame,
  catalog,
  presetId,
  presets,
  customParams,
  draftSpecs,
  apiBase,
  onAppliedBuild,
  onSyncWsBuild,
}: {
  frame: TelemetryFrame | null
  catalog: readonly DesignPartCatalogItem[]
  presetId: VehiclePresetId
  presets: readonly PresetSpec[]
  customParams: CustomVehicleParams
  draftSpecs: Partial<Record<PartId, string>>
  apiBase: string
  onAppliedBuild: (appliedSpecs: Partial<Record<PartId, string>>) => void
  onSyncWsBuild: () => void
}) {
  const [applying, setApplying] = useState<boolean>(false)
  const [applyMsg, setApplyMsg] = useState<string | null>(null)
  const [applyErr, setApplyErr] = useState<string | null>(null)

  const livePartMap = useMemo(
    () => new Map((frame?.parts ?? []).map((p) => [p.part_id, p])),
    [frame],
  )
  const effectiveDraft = useMemo(() => {
    const base = buildInitialDraftSpecs(catalog, frame?.parts)
    return { ...base, ...draftSpecs }
  }, [catalog, frame?.parts, draftSpecs])

  const platformBase =
    presetId === 'custom'
      ? {
          massKg: customParams.mass_kg,
          cd: customParams.drag_coefficient,
          capKwh: customParams.pack_capacity_kwh,
        }
      : (() => {
          const matched = presets.find((p) => p.id === presetId)
          if (matched) {
            return {
              massKg: matched.mass_kg,
              cd: matched.drag_coefficient,
              capKwh: matched.pack_capacity_kwh,
            }
          }
          if (presetId === 'compact_suv_30') {
            return { massKg: 1390, cd: 0.31, capKwh: 30.2 }
          }
          return { massKg: 1480, cd: 0.31, capKwh: 45.0 }
        })()

  let stagedMassDeltaKg = 0
  let liveMassDeltaKg = 0
  let stagedCostUsd = 0
  let liveCostUsd = 0
  let stagedEffDeltaPct = 0
  let liveEffDeltaPct = 0

  const pendingChanges: Array<{ partName: string; fromLabel: string; toLabel: string }> = []

  for (const item of catalog) {
    const stagedId = effectiveDraft[item.part_id] ?? item.default_spec
    const liveId = livePartMap.get(item.part_id)?.active_spec ?? item.default_spec

    const stagedMeta = item.specs.find((s) => s.spec_id === stagedId) ?? item.specs[0]
    const liveMeta = item.specs.find((s) => s.spec_id === liveId) ?? item.specs[0]

    if (stagedMeta) {
      stagedMassDeltaKg += stagedMeta.mass_delta_kg
      stagedCostUsd += stagedMeta.cost_delta_usd
      stagedEffDeltaPct += stagedMeta.efficiency_delta_pct
    }
    if (liveMeta) {
      liveMassDeltaKg += liveMeta.mass_delta_kg
      liveCostUsd += liveMeta.cost_delta_usd
      liveEffDeltaPct += liveMeta.efficiency_delta_pct
    }
    if (stagedId !== liveId && stagedMeta && liveMeta) {
      pendingChanges.push({
        partName: item.name,
        fromLabel: liveMeta.label,
        toLabel: stagedMeta.label,
      })
    }
  }

  const curbMassKg = platformBase.massKg + stagedMassDeltaKg
  const liveCurbMassKg = platformBase.massKg + liveMassDeltaKg
  const costDeltaLakhs = stagedCostUsd * USD_TO_INR_LAKHS
  const liveCostDeltaLakhs = liveCostUsd * USD_TO_INR_LAKHS

  const peakEfficiencyPct = Math.min(98.5, Math.max(76.0, 91.2 + stagedEffDeltaPct))
  const liveEfficiencyPct = Math.min(98.5, Math.max(76.0, 91.2 + liveEffDeltaPct))

  const currentMaxPartTemp =
    frame && frame.parts.length > 0 ? Math.max(...frame.parts.map((p) => p.temp_c)) : 32
  const coolBonusC =
    effectiveDraft.cooling_loop === 'dual_loop_liquid'
      ? 6.0
      : effectiveDraft.cooling_loop === 'air_cooled'
        ? -8.0
        : 0.0
  const invBonusC = effectiveDraft.traction_inverter === 'sic_performance' ? 4.5 : 0.0
  const thermalMarginC = Math.max(0, 75.0 - currentMaxPartTemp + coolBonusC + invBonusC)

  const massRangeFactor = liveCurbMassKg / Math.max(curbMassKg, 500)
  const effRangeFactor = peakEfficiencyPct / Math.max(liveEfficiencyPct, 60)
  const cdRangeFactor = 0.31 / Math.max(platformBase.cd, 0.18)
  const baseRangeKm = frame?.remaining_range_km ?? (platformBase.capKwh * 1000 * 0.85) / 150
  const predictedRangeKm = baseRangeKm * (0.45 * massRangeFactor + 0.35 * effRangeFactor + 0.2 * cdRangeFactor)

  const handleApplyBuild = async () => {
    setApplying(true)
    setApplyErr(null)
    setApplyMsg(null)
    try {
      const res = await fetch(`${apiBase}/api/design/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          part_specs: effectiveDraft,
          preset_id: presetId,
        }),
      })
      if (!res.ok) {
        setApplyErr(`Design apply rejected (HTTP ${res.status})`)
      } else {
        onAppliedBuild(effectiveDraft)
        onSyncWsBuild()
        setApplyMsg(
          `Build synced :: ${curbMassKg.toFixed(0)} kg | ${costDeltaLakhs >= 0 ? '+' : ''}₹${costDeltaLakhs.toFixed(2)} L`,
        )
      }
    } catch {
      onAppliedBuild(effectiveDraft)
      onSyncWsBuild()
      setApplyMsg('Synced via WebSocket transport')
    } finally {
      setApplying(false)
    }
  }

  return (
    <aside className="w-[340px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <GitCompareArrows className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>DESIGN TRADE-OFF SCORECARD</span>
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
            {pendingChanges.length} STAGED
          </span>
        </div>

        <div className="flex flex-col gap-2 font-mono tabular-nums">
          <div className="bg-[#171C24] border border-[#222933] p-3 flex items-center justify-between">
            <div>
              <div className="text-[9px] text-[#8B949E]">CURB MASS</div>
              <div className="text-base font-semibold text-[#E6EDF3] mt-0.5">
                {curbMassKg.toFixed(0)} kg
              </div>
            </div>
            <span
              className="text-[10px]"
              style={{
                color: curbMassKg <= liveCurbMassKg ? '#38BDF8' : '#F59E0B',
              }}
            >
              {curbMassKg - liveCurbMassKg >= 0 ? '+' : ''}
              {(curbMassKg - liveCurbMassKg).toFixed(0)} kg vs live
            </span>
          </div>

          <div className="bg-[#171C24] border border-[#222933] p-3 flex items-center justify-between">
            <div>
              <div className="text-[9px] text-[#8B949E]">ESTIMATED COST DELTA</div>
              <div className="text-base font-semibold text-[#E6EDF3] mt-0.5">
                {costDeltaLakhs >= 0 ? '+' : '-'}₹{Math.abs(costDeltaLakhs).toFixed(2)} L
              </div>
            </div>
            <span className="text-[10px] text-[#8B949E]">
              Live {liveCostDeltaLakhs >= 0 ? '+' : '-'}₹{Math.abs(liveCostDeltaLakhs).toFixed(2)} L
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="bg-[#171C24] border border-[#222933] p-3">
              <div className="text-[9px] text-[#8B949E]">PEAK EFFICIENCY</div>
              <div className="text-base font-semibold text-[#38BDF8] mt-0.5">
                {peakEfficiencyPct.toFixed(1)}%
              </div>
            </div>

            <div className="bg-[#171C24] border border-[#222933] p-3">
              <div className="text-[9px] text-[#8B949E]">THERMAL MARGIN</div>
              <div
                className="text-base font-semibold mt-0.5"
                style={{ color: thermalMarginC < 15 ? '#EF4444' : '#38BDF8' }}
              >
                +{thermalMarginC.toFixed(1)} °C
              </div>
            </div>
          </div>

          <div className="bg-[#171C24] border border-[#222933] p-3 flex items-center justify-between">
            <div>
              <div className="text-[9px] text-[#8B949E]">PREDICTED RANGE</div>
              <div className="text-base font-semibold text-[#E6EDF3] mt-0.5">
                {predictedRangeKm.toFixed(0)} km
              </div>
            </div>
            <span
              className="text-[10px]"
              style={{
                color: predictedRangeKm >= baseRangeKm ? '#38BDF8' : '#F59E0B',
              }}
            >
              {predictedRangeKm - baseRangeKm >= 0 ? '+' : ''}
              {(predictedRangeKm - baseRangeKm).toFixed(1)} km
            </span>
          </div>
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          PENDING HARDWARE DELTAS
        </span>

        {pendingChanges.length === 0 ? (
          <div className="border border-[#222933] bg-[#0B0E11] p-3 text-[11px] font-mono text-[#8B949E]">
            All 12 subsystems match active Digital Twin hardware. Select options on left to stage upgrades.
          </div>
        ) : (
          <div className="flex flex-col gap-1.5 font-mono text-[10px]">
            {pendingChanges.map((chg) => (
              <div
                key={chg.partName}
                className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2 flex flex-col gap-0.5"
              >
                <span className="text-[#E6EDF3] font-semibold">{chg.partName}</span>
                <span className="text-[#8B949E]">
                  {chg.fromLabel} -&gt; <span className="text-[#38BDF8]">{chg.toLabel}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          disabled={applying}
          onClick={() => void handleApplyBuild()}
          className="w-full flex items-center justify-center gap-2 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] py-2.5 px-3 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#38BDF8] disabled:opacity-60 transition-colors"
        >
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{applying ? 'APPLYING BUILD...' : 'APPLY BUILD TO DIGITAL TWIN'}</span>
        </button>

        {applyErr !== null && (
          <div className="border border-[#EF4444] bg-[#0B0E11] p-2.5 text-[10px] font-mono text-[#EF4444]">
            {applyErr}
          </div>
        )}

        {applyMsg !== null && (
          <div className="border border-[#38BDF8] bg-[#0B0E11] p-2.5 text-[10px] font-mono text-[#38BDF8]">
            {applyMsg}
          </div>
        )}
      </section>
    </aside>
  )
}
