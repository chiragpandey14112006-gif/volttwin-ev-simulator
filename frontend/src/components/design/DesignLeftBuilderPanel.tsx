import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Eraser,
  Eye,
  Layers,
  Maximize2,
  Search,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react'
import { useHints } from '../../hooks/hintsContext'
import type { BodyStyle, DesignCategoryId, DesignPartId } from '../../types/telemetry'
import { CaeSectionHeader, CaeStatusBadge } from '../CaeControls'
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

const BODY_STYLE_OPTIONS: ReadonlyArray<{ id: BodyStyle; label: string }> = [
  { id: 'micro_suv', label: 'Micro-SUV' },
  { id: 'compact_suv', label: 'Compact SUV' },
  { id: 'midsize_suv', label: 'Mid-Size' },
]

function formatPrototypeDisplayName(proto: DesignV2Prototype): string {
  if (proto.prototype_id === 'beginner_custom_starter') return 'Custom Starter EV'
  return proto.name
}

export function DesignLeftBuilderPanel({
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
  validation,
  loading,
  onToggleMode,
  onSelectPrototype,
  onStartCustomFromScratch,
  onChangeBodyStyle,
  onFillMissingDefaults,
  onToggleCategory,
  onExpandAllCategories,
  onCollapseAllCategories,
  onToggleCategoryFocus,
  onSelectPart,
  onSwapOption,
  onRemovePart,
  onInspectPartOnBench,
}: {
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
  validation: DesignV2ValidationResult | null
  loading: boolean
  onToggleMode: (simple: boolean) => void
  onSelectPrototype: (prototypeId: string) => void
  onStartCustomFromScratch: () => void
  onChangeBodyStyle: (style: BodyStyle) => void
  onFillMissingDefaults: () => void
  onToggleCategory: (categoryId: DesignCategoryId) => void
  onExpandAllCategories: () => void
  onCollapseAllCategories: () => void
  onToggleCategoryFocus: (categoryId: DesignCategoryId) => void
  onSelectPart: (partId: DesignPartId) => void
  onSwapOption: (partId: DesignPartId, specId: string) => void
  onRemovePart: (partId: DesignPartId) => void
  onInspectPartOnBench?: (partId: DesignPartId) => void
}) {
  const { hintsEnabled } = useHints()
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [missingOnly, setMissingOnly] = useState<boolean>(false)

  const installedCount = validation?.bom.installed_parts_count ?? Object.keys(selectedParts).length
  const totalCount = validation?.bom.total_parts_count ?? (parts.length || 24)
  const missingCount = Math.max(0, totalCount - installedCount)
  const effectiveMissingOnly = missingOnly && missingCount > 0
  const categoryCountsMap = new Map(
    (validation?.bom.category_counts ?? []).map((c) => [c.category_id, c]),
  )

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const allExpanded =
    categories.length > 0 && categories.every((c) => expandedCategories.has(c.category_id))
  const selectedPartMeta =
    selectedPartId !== null ? parts.find((p) => p.part_id === selectedPartId) : undefined

  const partCardRefs = useRef<Partial<Record<DesignPartId, HTMLDivElement | null>>>({})

  useEffect(() => {
    if (!selectedPartId) return
    const el = partCardRefs.current[selectedPartId]
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [selectedPartId, expandedCategories])

  const visiblePartsByCategory = useMemo(() => {
    const out = new Map<DesignCategoryId, DesignV2PartItem[]>()
    for (const cat of categories) {
      const catParts = parts.filter((p) => {
        if (p.category_id !== cat.category_id) return false
        const isInstalled = selectedParts[p.part_id] !== undefined
        if (effectiveMissingOnly && isInstalled) return false
        if (normalizedQuery.length === 0) return true
        return (
          p.name.toLowerCase().includes(normalizedQuery) ||
          p.part_id.toLowerCase().includes(normalizedQuery) ||
          p.category_label.toLowerCase().includes(normalizedQuery) ||
          p.options.some((o) => o.label.toLowerCase().includes(normalizedQuery))
        )
      })
      out.set(cat.category_id, catParts)
    }
    return out
  }, [categories, effectiveMissingOnly, normalizedQuery, parts, selectedParts])

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)]">
      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Wrench}
          title="DESIGN BUILDER"
          right={
            <CaeStatusBadge
              label={`${installedCount} / ${totalCount} Active`}
              tone={installedCount === totalCount ? 'emerald' : 'amber'}
            />
          }
        />

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
          <button
            type="button"
            data-active={simpleMode ? 'true' : 'false'}
            data-tone="cyan"
            onClick={() => onToggleMode(true)}
            className="cae-detent cae-detent-segment h-6 text-[9.5px] cae-status uppercase tracking-wider cursor-pointer"
          >
            Simple Mode
          </button>
          <button
            type="button"
            data-active={!simpleMode ? 'true' : 'false'}
            data-tone="cyan"
            onClick={() => onToggleMode(false)}
            className="cae-detent cae-detent-segment h-6 text-[9.5px] cae-status uppercase tracking-wider cursor-pointer"
          >
            Pro Specs
          </button>
        </div>

        <SegmentedHintStrip
          options={MODE_HINT_OPTIONS}
          activeId={simpleMode ? 'simple' : 'pro'}
        />
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          title="MAKE YOUR OWN EV"
          right={
            <CaeStatusBadge
              label={activePrototypeId === 'custom' ? 'CUSTOM DIY' : 'BASELINE'}
              tone="cyan"
            />
          }
        />

        <div className="flex flex-col gap-1">
          <label
            htmlFor="design-baseline-select"
            className="text-[8.5px] cae-status uppercase tracking-[0.08em] text-[var(--cae-text-muted)]"
          >
            BASE PLATFORM / PRESET
          </label>
          <select
            id="design-baseline-select"
            value={activePrototypeId}
            disabled={loading && prototypes.length === 0}
            onChange={(e) => onSelectPrototype(e.target.value)}
            className="w-full h-7 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 text-[10.5px] cae-telemetry text-[var(--cae-text-primary)] focus:border-[var(--cae-accent-primary)] focus:outline-none cursor-pointer"
          >
            <option value="custom">My Custom EV (DIY Mode)</option>
            {prototypes.map((proto) => (
              <option key={proto.prototype_id} value={proto.prototype_id}>
                {formatPrototypeDisplayName(proto)} ({proto.pack_capacity_kwh} kWh ·{' '}
                {proto.proportions.ground_clearance_mm}mm)
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[8.5px] cae-status uppercase tracking-[0.08em] text-[var(--cae-text-muted)]">
            3D CHASSIS BODY STYLE
          </span>
          <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
            {BODY_STYLE_OPTIONS.map((opt) => {
              const selected = bodyStyle === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-active={selected ? 'true' : 'false'}
                  data-tone="cyan"
                  onClick={() => onChangeBodyStyle(opt.id)}
                  className="cae-detent cae-detent-segment h-6 px-1 text-[9px] cae-status uppercase truncate cursor-pointer"
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-active={installedCount === 0 ? 'true' : 'false'}
            data-tone="cyan"
            onClick={onStartCustomFromScratch}
            className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase cursor-pointer"
          >
            <Eraser className="h-3 w-3 shrink-0 text-[var(--cae-accent-primary)]" />
            <span className="truncate">Empty Shell (0/24)</span>
          </button>

          <button
            type="button"
            disabled={missingCount === 0}
            onClick={onFillMissingDefaults}
            className="cae-detent h-6 px-2 gap-1 text-[9.5px] cae-status uppercase text-[var(--cae-status-nominal)] disabled:opacity-45 cursor-pointer"
          >
            <Sparkles className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {missingCount > 0 ? `Fill ${missingCount} Left` : 'All 24 Filled'}
            </span>
          </button>
        </div>

        <ToggleHint
          active={activePrototypeId === 'custom' || installedCount < totalCount}
          labelPrefix="Custom Builder"
          hint="Start from an empty 0/24 chassis or customize any part and shape."
        />
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Layers}
          title={`ALL ${totalCount} CAR PARTS`}
          right={
            <button
              type="button"
              onClick={allExpanded ? onCollapseAllCategories : onExpandAllCategories}
              className="cae-detent h-5 px-1.5 text-[8.5px] cae-status uppercase text-[var(--cae-accent-primary)] cursor-pointer"
            >
              {allExpanded ? 'COLLAPSE ALL' : 'SHOW ALL 24'}
            </button>
          }
        />

        <div className="flex flex-col gap-1.5">
          {selectedPartMeta !== undefined && onInspectPartOnBench && (
            <button
              type="button"
              data-active="false"
              data-tone="cyan"
              onClick={() => onInspectPartOnBench(selectedPartMeta.part_id)}
              className="cae-detent w-full h-6 px-2 justify-between gap-1.5 text-[9.5px] cae-status uppercase tracking-wider text-[var(--cae-accent-primary)] cursor-pointer"
              title={`Inspect ${selectedPartMeta.name} alone on the macro 3D bench`}
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                <Maximize2 className="h-3 w-3 shrink-0" />
                <span className="truncate">Inspect Selected Part on Bench</span>
              </span>
              <span className="text-[8.5px] cae-telemetry text-[var(--cae-text-secondary)] shrink-0 max-w-[76px] truncate">
                {selectedPartMeta.name}
              </span>
            </button>
          )}

          <div className="relative flex items-center">
            <label htmlFor="design-parts-search" className="sr-only">
              Search 24 EV design parts
            </label>
            <Search className="pointer-events-none absolute left-2 h-3 w-3 text-[var(--cae-text-muted)]" />
            <input
              id="design-parts-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 24 parts (motor, ccs2, battery)..."
              className="w-full h-6 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] pl-6 pr-2 text-[10px] cae-telemetry text-[var(--cae-text-primary)] placeholder:text-[var(--cae-text-muted)] focus:border-[var(--cae-accent-primary)] focus:outline-none"
            />
          </div>

          {missingCount > 0 && (
            <button
              type="button"
              data-active={missingOnly ? 'true' : 'false'}
              data-tone="amber"
              onClick={() => setMissingOnly((prev) => !prev)}
              className="cae-detent w-full h-6 px-2 justify-between text-[9px] cae-status uppercase cursor-pointer"
            >
              <span>SHOW MISSING SLOTS ONLY</span>
              <span className="cae-telemetry">{missingCount} LEFT</span>
            </button>
          )}
        </div>

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] divide-y divide-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)]">
          {categories.map((cat) => {
            const catParts = visiblePartsByCategory.get(cat.category_id) ?? []
            if ((normalizedQuery.length > 0 || effectiveMissingOnly) && catParts.length === 0) {
              return null
            }
            const isExpanded =
              normalizedQuery.length > 0 ||
              effectiveMissingOnly ||
              expandedCategories.has(cat.category_id)
            const catCount = categoryCountsMap.get(cat.category_id)
            const catInstalled = catCount?.installed ?? cat.parts_count
            const catTotal = catCount?.total ?? cat.parts_count
            const isFocused = focusedCategory === cat.category_id

            return (
              <div key={cat.category_id} className="flex flex-col">
                <div
                  className={`flex items-stretch transition-colors ${
                    isExpanded ? 'bg-[var(--cae-bg-raised)]' : 'bg-[var(--cae-bg-panel)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleCategory(cat.category_id)}
                    aria-expanded={isExpanded}
                    className="flex-1 min-w-0 px-2 py-1.5 flex items-center justify-between gap-1.5 text-left hover:bg-[var(--cae-bg-hover)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-[var(--cae-accent-primary)] shrink-0" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-[var(--cae-text-muted)] shrink-0" />
                      )}
                      <span
                        className={`text-[10px] cae-status font-semibold uppercase tracking-[0.04em] truncate ${
                          isExpanded ? 'text-[var(--cae-text-primary)]' : 'text-[var(--cae-text-secondary)]'
                        }`}
                      >
                        {cat.label}
                      </span>
                    </div>
                    <CaeStatusBadge
                      label={`${catInstalled}/${catTotal}`}
                      tone={catInstalled === catTotal ? 'emerald' : 'amber'}
                    />
                  </button>

                  <button
                    type="button"
                    aria-label={`Solo 3D highlight ${cat.label}`}
                    title={`Solo 3D highlight ${cat.label}`}
                    onClick={() => onToggleCategoryFocus(cat.category_id)}
                    className={`border-l border-[var(--cae-border-subtle)] px-2 flex items-center justify-center transition-colors cursor-pointer ${
                      isFocused
                        ? 'bg-[var(--cae-accent-primary-bg)] text-[var(--cae-accent-primary)]'
                        : 'text-[var(--cae-text-muted)] hover:text-[var(--cae-accent-primary)] hover:bg-[var(--cae-bg-hover)]'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-[var(--cae-border-subtle)] divide-y divide-[var(--cae-border-subtle)] bg-[var(--cae-bg-recessed)]">
                    {catParts.map((part) => {
                      const activeSpecId = selectedParts[part.part_id]
                      const isInstalled = activeSpecId !== undefined
                      const activeOption = isInstalled
                        ? part.options.find((o) => o.spec_id === activeSpecId)
                        : undefined
                      const isPartOpen = selectedPartId === part.part_id

                      return (
                        <div
                          key={part.part_id}
                          ref={(el) => {
                            partCardRefs.current[part.part_id] = el
                          }}
                          className={`border-l-2 transition-colors ${
                            isPartOpen
                              ? 'border-l-[var(--cae-accent-primary)] bg-[var(--cae-bg-panel)]'
                              : 'border-l-transparent bg-[var(--cae-bg-recessed)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectPart(part.part_id)}
                            className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--cae-bg-hover)] transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="h-1.5 w-1.5 rounded-[1px] shrink-0"
                                  style={{
                                    backgroundColor: isInstalled
                                      ? 'var(--cae-accent-primary)'
                                      : 'var(--cae-status-caution)',
                                  }}
                                />
                                <span className="text-[10.5px] cae-status font-semibold text-[var(--cae-text-primary)] truncate">
                                  {part.name}
                                </span>
                              </div>
                              <div
                                className="text-[9.5px] cae-telemetry truncate mt-0.5 pl-3"
                                style={{
                                  color: isInstalled
                                    ? 'var(--cae-accent-primary)'
                                    : 'var(--cae-status-caution)',
                                }}
                              >
                                {isInstalled
                                  ? activeOption?.label ?? activeSpecId
                                  : 'EMPTY — CLICK TO INSTALL'}
                              </div>
                            </div>
                            <span className="text-[8.5px] cae-status uppercase px-1.5 py-px border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] text-[var(--cae-text-secondary)] shrink-0">
                              {isPartOpen ? 'EDIT' : isInstalled ? 'SWAP' : 'ADD'}
                            </span>
                          </button>

                          {isPartOpen && (
                            <div className="border-t border-[var(--cae-border-subtle)] px-2.5 py-2 flex flex-col gap-1.5 bg-[var(--cae-bg-canvas)]">
                              {onInspectPartOnBench && (
                                <button
                                  type="button"
                                  data-active="false"
                                  data-tone="cyan"
                                  onClick={() => onInspectPartOnBench(part.part_id)}
                                  className="cae-detent w-full h-6 px-2 gap-1.5 text-[9px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-accent-primary)] cursor-pointer"
                                >
                                  <Maximize2 className="h-3 w-3 shrink-0" />
                                  <span>Inspect Selected Part on Bench</span>
                                </button>
                              )}

                              {simpleMode && (
                                <p className="text-[10.5px] leading-snug text-[var(--cae-text-secondary)]">
                                  <span className="text-[var(--cae-text-primary)] font-medium">
                                    What this part does:{' '}
                                  </span>
                                  {part.plain_role}
                                </p>
                              )}

                              <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] divide-y divide-[var(--cae-border-subtle)] bg-[var(--cae-bg-panel)]">
                                {part.options.map((opt) => {
                                  const selected = opt.spec_id === activeSpecId
                                  return (
                                    <button
                                      key={opt.spec_id}
                                      type="button"
                                      onClick={() => onSwapOption(part.part_id, opt.spec_id)}
                                      className={`w-full text-left px-2 py-1.5 transition-colors flex flex-col gap-1 cursor-pointer border-l-2 ${
                                        selected
                                          ? 'border-l-[var(--cae-accent-primary)] bg-[var(--cae-bg-raised)]'
                                          : 'border-l-transparent hover:bg-[var(--cae-bg-hover)]'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span
                                          className={`text-[10px] cae-status font-semibold truncate ${
                                            selected
                                              ? 'text-[var(--cae-accent-primary)]'
                                              : 'text-[var(--cae-text-primary)]'
                                          }`}
                                        >
                                          {opt.label}
                                        </span>
                                        <span className="px-1 py-px border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] text-[8px] cae-status uppercase text-[var(--cae-text-secondary)] shrink-0">
                                          {opt.badge}
                                        </span>
                                      </div>

                                      {simpleMode ? (
                                        <span className="text-[9.5px] leading-snug text-[var(--cae-text-secondary)]">
                                          {opt.plain_summary}
                                        </span>
                                      ) : (
                                        <>
                                          <div className="grid grid-cols-3 gap-x-2 gap-y-0.5 text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
                                            <span className="truncate">{opt.mass_kg.toFixed(1)} kg</span>
                                            <span className="truncate">₹{opt.cost_inr_lakhs.toFixed(2)}L</span>
                                            <span className="truncate text-right">
                                              {opt.efficiency_delta_pct >= 0 ? '+' : ''}
                                              {opt.efficiency_delta_pct.toFixed(1)}%
                                            </span>
                                            <span className="truncate">
                                              {opt.compatible_voltage_range[0]}–{opt.compatible_voltage_range[1]}V
                                            </span>
                                            <span className="col-span-2 truncate text-right text-[var(--cae-text-primary)]">
                                              {opt.thermal_rating}
                                            </span>
                                          </div>
                                          {hintsEnabled && (
                                            <span className="text-[9.5px] leading-snug text-[var(--cae-text-secondary)] pt-0.5">
                                              {opt.plain_summary}
                                            </span>
                                          )}
                                        </>
                                      )}
                                    </button>
                                  )
                                })}
                              </div>

                              {isInstalled && (
                                <button
                                  type="button"
                                  data-tone="crimson"
                                  onClick={() => onRemovePart(part.part_id)}
                                  className="cae-detent w-full h-6 px-2 gap-1.5 text-[9.5px] cae-status uppercase text-[var(--cae-status-fault)] cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3 shrink-0" />
                                  <span>Remove Part From 3D Chassis</span>
                                </button>
                              )}

                              {activeOption && (
                                <div className="border border-[var(--cae-border-hairline)] border-l-2 border-l-[var(--cae-accent-primary)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-1 text-[9.5px] leading-snug text-[var(--cae-text-secondary)]">
                                  <span className="cae-status font-semibold uppercase text-[8.5px] text-[var(--cae-accent-primary)] mr-1">
                                    India Road Tip:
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
    </div>
  )
}
