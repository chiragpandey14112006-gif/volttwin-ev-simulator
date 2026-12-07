import { ChevronDown, ChevronRight, Layers, Wrench } from 'lucide-react'
import { useHints } from '../../hooks/hintsContext'
import type { BodyStyle, DesignCategoryId, DesignPartId } from '../../types/telemetry'
import { SegmentedHintStrip, type SegmentedHintOption, ToggleHint } from '../ToggleHint'
import type {
  DesignV2CategoryMeta,
  DesignV2PartItem,
  DesignV2Prototype,
  DesignV2ValidationResult,
} from './types'

const MODE_HINT_OPTIONS: readonly SegmentedHintOption[] = [
  { id: 'simple', label: 'Simple Mode', hint: 'Shows plain-English part roles and Indian road buying tips.' },
  { id: 'pro', label: 'Pro Specs', hint: 'Displays mass, INR Lakhs cost, efficiency, voltage range, and ratings.' },
]

function formatBodyStyleLabel(bodyStyle: BodyStyle): string {
  if (bodyStyle === 'micro_suv') return 'Urban Micro-SUV'
  if (bodyStyle === 'midsize_suv') return 'Mid-Size SUV'
  return 'Compact SUV'
}

function formatPrototypeSubtitle(proto: DesignV2Prototype): string {
  if (proto.prototype_id === 'tata_nexon_ev_45') return '45 kWh | 106 kW | Compact SUV'
  if (proto.prototype_id === 'tata_punch_ev_40') return '40 kWh | 95 kW | Urban Micro-SUV'
  if (proto.prototype_id === 'maruti_evitara_49') return '48.8 kWh | 105.8 kW | Mid-Size SUV'
  if (proto.prototype_id === 'maruti_evitara_61') return '61.1 kWh | 128 kW | Long-Range SUV'
  return `${proto.pack_capacity_kwh} kWh | ${proto.motor_power_kw} kW | ${formatBodyStyleLabel(proto.proportions.body_style)}`
}

function formatPrototypeDisplayName(proto: DesignV2Prototype): string {
  if (proto.prototype_id === 'beginner_custom_starter') return 'Custom Starter EV'
  return proto.name
}

export function DesignLeftBuilderPanel({
  categories,
  parts,
  prototypes,
  activePrototypeId,
  selectedParts,
  expandedCategory,
  selectedPartId,
  simpleMode,
  validation,
  loading,
  onToggleMode,
  onSelectPrototype,
  onToggleCategory,
  onSelectPart,
  onSwapOption,
}: {
  categories: readonly DesignV2CategoryMeta[]
  parts: readonly DesignV2PartItem[]
  prototypes: readonly DesignV2Prototype[]
  activePrototypeId: string
  selectedParts: Partial<Record<DesignPartId, string>>
  expandedCategory: DesignCategoryId | null
  selectedPartId: DesignPartId | null
  simpleMode: boolean
  validation: DesignV2ValidationResult | null
  loading: boolean
  onToggleMode: (simple: boolean) => void
  onSelectPrototype: (prototypeId: string) => void
  onToggleCategory: (categoryId: DesignCategoryId) => void
  onSelectPart: (partId: DesignPartId) => void
  onSwapOption: (partId: DesignPartId, specId: string) => void
}) {
  const { hintsEnabled } = useHints()
  const installedCount = validation?.bom.installed_parts_count ?? Object.keys(selectedParts).length
  const totalCount = validation?.bom.total_parts_count ?? (parts.length || 24)
  const categoryCountsMap = new Map(
    (validation?.bom.category_counts ?? []).map((c) => [c.category_id, c]),
  )

  return (
    <aside className="w-[280px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
            <Wrench className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>DESIGN BUILDER</span>
          </div>
          <span
            className={`px-2 py-0.5 border text-[10px] font-mono tabular-nums font-semibold ${
              installedCount === totalCount
                ? 'border-[#10B981] bg-[#0B0E11] text-[#10B981]'
                : 'border-[#F59E0B] bg-[#0B0E11] text-[#F59E0B]'
            }`}
          >
            {installedCount} / {totalCount} Active Parts
          </span>
        </div>

        <div className="grid grid-cols-2 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
          <button
            type="button"
            onClick={() => onToggleMode(true)}
            className={`py-1.5 text-[10px] font-mono uppercase tracking-wide border transition-colors ${
              simpleMode
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            Simple Mode
          </button>
          <button
            type="button"
            onClick={() => onToggleMode(false)}
            className={`py-1.5 text-[10px] font-mono uppercase tracking-wide border transition-colors ${
              !simpleMode
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            Pro Specs
          </button>
        </div>

        <SegmentedHintStrip
          options={MODE_HINT_OPTIONS}
          activeId={simpleMode ? 'simple' : 'pro'}
        />
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
            INDIAN EV PROTOTYPES
          </span>
          <span className="text-[9px] font-mono text-[#8B949E] uppercase">
            {prototypes.length} BASELINES
          </span>
        </div>

        {loading && prototypes.length === 0 ? (
          <div className="border border-[#222933] bg-[#0B0E11] p-3 text-[10px] font-mono text-[#8B949E]">
            Loading Indian EV baselines...
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {prototypes.map((proto) => {
              const isActive = proto.prototype_id === activePrototypeId
              return (
                <button
                  key={proto.prototype_id}
                  type="button"
                  onClick={() => onSelectPrototype(proto.prototype_id)}
                  className={`w-full text-left border px-3 py-2.5 transition-colors flex flex-col gap-1 ${
                    isActive
                      ? 'border-[#38BDF8] bg-[#171C24]'
                      : 'border-[#222933] bg-[#0B0E11] hover:bg-[#171C24]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-mono font-semibold truncate ${
                        isActive ? 'text-[#38BDF8]' : 'text-[#E6EDF3]'
                      }`}
                    >
                      {formatPrototypeDisplayName(proto)}
                    </span>
                    <span className="text-[9px] font-mono uppercase px-1.5 py-px border border-[#222933] bg-[#12161C] text-[#8B949E] shrink-0">
                      {proto.proportions.ground_clearance_mm}mm
                    </span>
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-[#8B949E]">
                    {formatPrototypeSubtitle(proto)}
                  </span>
                  {isActive && (
                    <ToggleHint
                      active
                      labelPrefix="LOADED"
                      hint="Swaps all 24 parts and resizes the 3D car body."
                      className="mt-1"
                    />
                  )}
                </button>
              )
            })}
          </div>
        )}
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
            <Layers className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>24 CAR PARTS</span>
          </div>
          <span className="text-[9px] font-mono text-[#8B949E] uppercase">
            6 CATEGORIES
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {categories.map((cat) => {
            const isExpanded = expandedCategory === cat.category_id
            const catCount = categoryCountsMap.get(cat.category_id)
            const catInstalled = catCount?.installed ?? cat.parts_count
            const catTotal = catCount?.total ?? cat.parts_count
            const catParts = parts.filter((p) => p.category_id === cat.category_id)

            return (
              <div
                key={cat.category_id}
                className={`border transition-colors ${
                  isExpanded
                    ? 'border-[#38BDF8] bg-[#171C24]'
                    : 'border-[#222933] bg-[#0B0E11]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleCategory(cat.category_id)}
                  aria-expanded={isExpanded}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#171C24] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-[#8B949E] shrink-0" />
                    )}
                    <span
                      className={`text-[11px] font-mono font-semibold truncate ${
                        isExpanded ? 'text-[#38BDF8]' : 'text-[#E6EDF3]'
                      }`}
                    >
                      {cat.label}
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 border border-[#222933] bg-[#12161C] text-[9px] font-mono tabular-nums text-[#8B949E] shrink-0">
                    {catInstalled}/{catTotal} parts
                  </span>
                </button>

                {isExpanded && (
                  <div className="border-t border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-2">
                    {catParts.map((part) => {
                      const activeSpecId = selectedParts[part.part_id] ?? part.default_spec
                      const activeOption =
                        part.options.find((o) => o.spec_id === activeSpecId) ?? part.options[0]
                      const isPartOpen = selectedPartId === part.part_id

                      return (
                        <div
                          key={part.part_id}
                          className={`border transition-colors ${
                            isPartOpen
                              ? 'border-[#38BDF8] bg-[#12161C]'
                              : 'border-[#222933] bg-[#12161C]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectPart(part.part_id)}
                            className="w-full px-2.5 py-2 flex items-start justify-between gap-2 text-left hover:bg-[#171C24] transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-mono font-semibold text-[#E6EDF3] truncate">
                                {part.name}
                              </div>
                              <div className="text-[10px] font-mono text-[#38BDF8] truncate mt-0.5">
                                {activeOption?.label ?? activeSpecId}
                              </div>
                            </div>
                            <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 border border-[#222933] bg-[#0B0E11] text-[#8B949E] shrink-0">
                              {isPartOpen ? 'EDIT' : 'SWAP'}
                            </span>
                          </button>

                          {isPartOpen && (
                            <div className="border-t border-[#222933] p-2.5 flex flex-col gap-2 bg-[#0B0E11]">
                              {simpleMode && (
                                <p className="text-[11px] leading-snug text-[#8B949E]">
                                  <span className="text-[#E6EDF3] font-medium">
                                    What this part does:{' '}
                                  </span>
                                  {part.plain_role}
                                </p>
                              )}

                              <div className="flex flex-col gap-1.5">
                                {part.options.map((opt) => {
                                  const selected = opt.spec_id === activeSpecId
                                  return (
                                    <button
                                      key={opt.spec_id}
                                      type="button"
                                      onClick={() => onSwapOption(part.part_id, opt.spec_id)}
                                      className={`w-full text-left border px-2.5 py-2 transition-colors flex flex-col gap-1 ${
                                        selected
                                          ? 'border-[#38BDF8] bg-[#171C24]'
                                          : 'border-[#222933] bg-[#12161C] hover:bg-[#171C24]'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span
                                          className={`text-[10px] font-mono font-semibold ${
                                            selected ? 'text-[#38BDF8]' : 'text-[#E6EDF3]'
                                          }`}
                                        >
                                          {opt.label}
                                        </span>
                                        <span className="px-1.5 py-px border border-[#222933] bg-[#0B0E11] text-[8px] font-mono uppercase text-[#8B949E] shrink-0">
                                          {opt.badge}
                                        </span>
                                      </div>

                                      {simpleMode ? (
                                        <span className="text-[10px] leading-snug text-[#8B949E]">
                                          {opt.plain_summary}
                                        </span>
                                      ) : (
                                        <>
                                          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9px] font-mono tabular-nums text-[#8B949E]">
                                            <span>Mass: {opt.mass_kg.toFixed(1)} kg</span>
                                            <span>Cost: ₹{opt.cost_inr_lakhs.toFixed(2)} L</span>
                                            <span>
                                              Eff: {opt.efficiency_delta_pct >= 0 ? '+' : ''}
                                              {opt.efficiency_delta_pct.toFixed(1)}%
                                            </span>
                                            <span>
                                              {opt.compatible_voltage_range[0]}-
                                              {opt.compatible_voltage_range[1]}V
                                            </span>
                                            <span className="col-span-2 text-[#E6EDF3]">
                                              {opt.thermal_rating}
                                            </span>
                                          </div>
                                          {hintsEnabled && (
                                            <span className="text-[10px] leading-snug text-[#9FB0C3] pt-0.5">
                                              {opt.plain_summary}
                                            </span>
                                          )}
                                        </>
                                      )}
                                    </button>
                                  )
                                })}
                              </div>

                              {activeOption && (
                                <div className="border border-[#222933] bg-[#12161C] px-2.5 py-1.5 text-[10px] leading-snug text-[#8B949E]">
                                  <span className="font-mono uppercase text-[9px] text-[#38BDF8]">
                                    India Road Tip:{' '}
                                  </span>
                                  {activeOption.india_tip}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </aside>
  )
}
