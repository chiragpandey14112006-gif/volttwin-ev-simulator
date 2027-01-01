import {
  ArrowLeftRight,
  Award,
  CheckCircle2,
  Cpu,
  Play,
  SlidersHorizontal,
  Sun,
  Zap,
} from 'lucide-react'
import type {
  CompareBuildSummary,
  DesignCompareResponse,
  DesignPartId,
} from '../types/telemetry'
import { CaeSectionHeader, CaeStatusBadge, CaeTactileSwitch } from './CaeControls'
import type { DesignV2PartItem, DesignV2Prototype } from './design'
import { ComplexControlCard, ToggleHint } from './ToggleHint'

export type CompareSlotSource = 'active_design' | string

function statusTone(status: 'PASS' | 'WARN' | 'FAIL'): 'emerald' | 'amber' | 'crimson' {
  if (status === 'PASS') return 'emerald'
  if (status === 'WARN') return 'amber'
  return 'crimson'
}

function CompareBuildSummaryCard({
  build,
  isWinner,
  loadingIntoTwin,
  justLoadedSlot,
  onLoadIntoTwin,
}: {
  build: CompareBuildSummary
  isWinner: boolean
  loadingIntoTwin: boolean
  justLoadedSlot: 'A' | 'B' | null
  onLoadIntoTwin: (slot: 'A' | 'B') => void
}) {
  const isLoaded = justLoadedSlot === build.slot

  return (
    <div
      className="border rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 space-y-2.5 transition-colors"
      style={{
        borderColor: isWinner ? 'var(--cae-status-nominal-border)' : 'var(--cae-border-hairline)',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap text-[9px] cae-status uppercase">
            <CaeStatusBadge label={`BUILD ${build.slot}`} tone="cyan" />
            {isWinner && <CaeStatusBadge label="WINNER" tone="emerald" />}
            <CaeStatusBadge
              label={build.overall_benchmark_status}
              tone={statusTone(build.overall_benchmark_status)}
            />
          </div>
          <h3 className="text-xs cae-status font-semibold text-[var(--cae-text-primary)] mt-1.5 truncate">
            {build.label}
          </h3>
        </div>

        <div className="text-right shrink-0 cae-telemetry">
          <div className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)]">SCORE</div>
          <div
            className="text-base font-semibold"
            style={{ color: isWinner ? 'var(--cae-status-nominal)' : 'var(--cae-text-primary)' }}
          >
            {build.composite_score.toFixed(1)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-subtle)] text-[10px] cae-telemetry">
        <div className="px-2 py-1.5">
          <div className="text-[8px] cae-status text-[var(--cae-text-muted)]">PACK</div>
          <div className="text-[var(--cae-text-primary)] font-semibold">
            {build.pack_capacity_kwh.toFixed(1)} kWh
          </div>
        </div>
        <div className="px-2 py-1.5">
          <div className="text-[8px] cae-status text-[var(--cae-text-muted)]">MOTOR</div>
          <div className="text-[var(--cae-text-primary)] font-semibold">
            {build.motor_power_kw.toFixed(0)} kW
          </div>
        </div>
        <div className="px-2 py-1.5">
          <div className="text-[8px] cae-status text-[var(--cae-text-muted)]">DC PEAK</div>
          <div className="text-[var(--cae-text-primary)] font-semibold">
            {build.dc_fast_charge_kw.toFixed(0)} kW
          </div>
        </div>
        <div className="px-2 py-1.5">
          <div className="text-[8px] cae-status text-[var(--cae-text-muted)]">EFF</div>
          <div className="text-[var(--cae-accent-primary)] font-semibold">
            {build.mixed_wh_per_km.toFixed(0)} Wh/km
          </div>
        </div>
      </div>

      <ComplexControlCard
        active={isLoaded}
        tone={isLoaded ? 'emerald' : 'nominal'}
        hint={`Loads Build ${build.slot} 24-part spec directly into the 3D twin and physics engine.`}
      >
        <button
          type="button"
          data-active={isLoaded ? 'true' : 'false'}
          data-tone="cyan"
          disabled={loadingIntoTwin}
          onClick={() => onLoadIntoTwin(build.slot)}
          className="cae-detent w-full h-7 px-2.5 gap-1.5 text-[10px] cae-status uppercase tracking-wider cursor-pointer"
          style={{
            color: isLoaded ? 'var(--cae-status-nominal)' : 'var(--cae-text-primary)',
            borderColor: isLoaded ? 'var(--cae-status-nominal-border)' : undefined,
          }}
        >
          <Zap className="h-3 w-3 shrink-0" />
          <span>
            {isLoaded ? `BUILD ${build.slot} LOADED IN TWIN` : `LOAD BUILD ${build.slot} INTO TWIN`}
          </span>
        </button>
      </ComplexControlCard>
    </div>
  )
}

export function CompareLeftControlsPanel({
  prototypes,
  activePrototypeId,
  sourceA,
  sourceB,
  homeChargeSharePct,
  solarDiscount,
  comparing,
  onSelectSourceA,
  onSelectSourceB,
  onChangeHomeShare,
  onToggleSolarDiscount,
  onApplyQuickPair,
  onRunCompare,
}: {
  prototypes: readonly DesignV2Prototype[]
  activePrototypeId: string | null
  sourceA: CompareSlotSource
  sourceB: CompareSlotSource
  homeChargeSharePct: number
  solarDiscount: boolean
  comparing: boolean
  onSelectSourceA: (src: CompareSlotSource) => void
  onSelectSourceB: (src: CompareSlotSource) => void
  onChangeHomeShare: (pct: number) => void
  onToggleSolarDiscount: () => void
  onApplyQuickPair: (a: CompareSlotSource, b: CompareSlotSource) => void
  onRunCompare: () => void
}) {
  const baselineProtoId = activePrototypeId ?? 'tata_nexon_ev_45'
  const isNexonVsVitara =
    sourceA === 'tata_nexon_ev_45' && sourceB === 'maruti_evitara_61'
  const isActiveVsStock = sourceA === baselineProtoId && sourceB === 'active_design'
  const isPunchVsNexon =
    sourceA === 'tata_punch_ev_40' && sourceB === 'tata_nexon_ev_45'

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 space-y-2">
        <CaeSectionHeader icon={ArrowLeftRight} title="QUICK MATCHUPS" />

        <ComplexControlCard
          active={isNexonVsVitara}
          tone="nominal"
          hint="Benchmarks Tata Nexon.ev 45 against Maruti e VITARA 61 under identical loads."
        >
          <button
            type="button"
            data-active={isNexonVsVitara ? 'true' : 'false'}
            data-tone="cyan"
            onClick={() => onApplyQuickPair('tata_nexon_ev_45', 'maruti_evitara_61')}
            className="cae-detent w-full px-2 py-1.5 justify-start text-left text-[10px] cae-status truncate cursor-pointer"
          >
            Nexon.ev 45 vs e VITARA 61
          </button>
        </ComplexControlCard>

        <ComplexControlCard
          active={isActiveVsStock}
          tone="nominal"
          hint="Compares your live 24-part Design Studio build against its factory stock baseline."
        >
          <button
            type="button"
            data-active={isActiveVsStock ? 'true' : 'false'}
            data-tone="cyan"
            onClick={() => onApplyQuickPair(baselineProtoId, 'active_design')}
            className="cae-detent w-full px-2 py-1.5 justify-start text-left text-[10px] cae-status truncate cursor-pointer"
          >
            Stock Baseline vs Current Design
          </button>
        </ComplexControlCard>

        <ComplexControlCard
          active={isPunchVsNexon}
          tone="nominal"
          hint="Compares micro-SUV Punch.ev 40 against compact Nexon.ev 45 range and cost."
        >
          <button
            type="button"
            data-active={isPunchVsNexon ? 'true' : 'false'}
            data-tone="cyan"
            onClick={() => onApplyQuickPair('tata_punch_ev_40', 'tata_nexon_ev_45')}
            className="cae-detent w-full px-2 py-1.5 justify-start text-left text-[10px] cae-status truncate cursor-pointer"
          >
            Punch.ev 40 vs Nexon.ev 45
          </button>
        </ComplexControlCard>
      </section>

      <section className="px-3 py-2.5 space-y-2">
        <CaeSectionHeader icon={SlidersHorizontal} title="SELECT BUILDS" />

        <label className="space-y-1 block">
          <span className="text-[9px] cae-status uppercase text-[var(--cae-accent-primary)] block">
            BUILD A
          </span>
          <select
            id="compare-build-a"
            name="compare_build_a"
            value={sourceA}
            onChange={(e) => onSelectSourceA(e.target.value)}
            className="w-full h-7 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 text-[10px] cae-telemetry text-[var(--cae-text-primary)] cursor-pointer"
          >
            <option value="active_design">Current Design Studio Build</option>
            {prototypes.map((p) => (
              <option key={p.prototype_id} value={p.prototype_id}>
                {p.name} ({p.pack_capacity_kwh} kWh)
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 block">
          <span className="text-[9px] cae-status uppercase text-[var(--cae-status-caution)] block">
            BUILD B
          </span>
          <select
            id="compare-build-b"
            name="compare_build_b"
            value={sourceB}
            onChange={(e) => onSelectSourceB(e.target.value)}
            className="w-full h-7 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 text-[10px] cae-telemetry text-[var(--cae-text-primary)] cursor-pointer"
          >
            <option value="active_design">Current Design Studio Build</option>
            {prototypes.map((p) => (
              <option key={p.prototype_id} value={p.prototype_id}>
                {p.name} ({p.pack_capacity_kwh} kWh)
              </option>
            ))}
          </select>
        </label>

        <ToggleHint
          active={sourceA === 'active_design' || sourceB === 'active_design'}
          hint="Includes live 24-part edits from Design Studio directly in physics."
        />
      </section>

      <section className="px-3 py-2.5 space-y-2">
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[9px] cae-status uppercase">
            <span className="text-[var(--cae-text-secondary)] truncate">HOME AC SHARE</span>
            <span className="text-[var(--cae-text-primary)] cae-telemetry shrink-0">
              {homeChargeSharePct.toFixed(0)}% / {(100 - homeChargeSharePct).toFixed(0)}%
            </span>
          </div>
          <input
            id="compare-home-share"
            name="home_charge_share_pct"
            aria-label="Home AC Charging Percentage for Running Cost"
            type="range"
            min={0}
            max={100}
            step={5}
            value={homeChargeSharePct}
            onChange={(e) => onChangeHomeShare(Number(e.target.value))}
            className="cae-slider w-full"
          />
        </div>
        <ToggleHint
          active={homeChargeSharePct < 60}
          tone={homeChargeSharePct < 60 ? 'warn' : 'nominal'}
          hint="Adjusts home AC vs public DC electricity mix for running cost."
        />

        <ComplexControlCard
          active={solarDiscount}
          tone="emerald"
          labelPrefix="SOLAR"
          hint="Applies 20% daytime solar discount to both vehicles' charging tariffs."
        >
          <div
            onClick={onToggleSolarDiscount}
            className="w-full px-2 py-1.5 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] hover:bg-[var(--cae-bg-hover)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-1.5 text-[9.5px] cae-status uppercase text-[var(--cae-text-primary)] min-w-0 truncate">
              <Sun
                className="h-3 w-3 shrink-0"
                style={{
                  color: solarDiscount ? 'var(--cae-status-nominal)' : 'var(--cae-text-secondary)',
                }}
              />
              <span className="truncate">Solar Tariff (-20%)</span>
            </span>
            <CaeTactileSwitch
              checked={solarDiscount}
              tone="cyan"
              ariaLabel="Toggle Solar Tariff Discount"
              stopPropagation
              onToggle={onToggleSolarDiscount}
            />
          </div>
        </ComplexControlCard>

        <ComplexControlCard
          active={comparing}
          tone="nominal"
          hint="Runs 4 identical Indian physics tests against Build A and Build B."
        >
          <button
            type="button"
            data-active="true"
            data-tone="cyan"
            disabled={comparing}
            onClick={onRunCompare}
            className="cae-detent w-full h-7 px-2.5 gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider cursor-pointer"
          >
            <Play className="h-3 w-3 shrink-0" />
            <span>{comparing ? 'RUNNING BENCH...' : 'COMPARE BUILDS NOW'}</span>
          </button>
        </ComplexControlCard>
      </section>
    </div>
  )
}

export function CompareRightWorkspacePanel({
  result,
  catalogParts,
  comparing,
  loadingIntoTwin,
  justLoadedSlot,
  errorMsg,
  onLoadSlotIntoTwin,
  onLoadWinnerIntoTwin,
}: {
  result: DesignCompareResponse | null
  catalogParts: readonly DesignV2PartItem[]
  comparing: boolean
  loadingIntoTwin: boolean
  justLoadedSlot: 'A' | 'B' | null
  errorMsg: string | null
  onLoadSlotIntoTwin: (slot: 'A' | 'B') => void
  onLoadWinnerIntoTwin: () => void
}) {
  if (!result) {
    return (
      <section className="flex-1 min-w-0 h-full overflow-y-auto bg-[var(--cae-bg-canvas)] p-6 flex items-center justify-center">
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-6 max-w-md text-center space-y-2 cae-telemetry">
          <div className="text-xs uppercase text-[var(--cae-accent-primary)] font-semibold">
            {comparing ? 'RUNNING PARALLEL VEHICLE BENCHMARKS...' : 'SELECT TWO BUILDS TO COMPARE'}
          </div>
          <p className="text-[11px] text-[var(--cae-text-secondary)]">
            Pick Build A and Build B on the left panel to execute 0-100 acceleration, Indian mixed range, 45°C summer soak, clearance, and running-cost deltas.
          </p>
          {errorMsg && (
            <p className="text-[11px] text-[var(--cae-status-fault)]">{errorMsg}</p>
          )}
        </div>
      </section>
    )
  }

  const partMap = new Map<string, DesignV2PartItem>()
  for (const item of catalogParts) {
    partMap.set(item.part_id, item)
  }

  const diffRows: Array<{
    partId: DesignPartId
    partName: string
    optionA: string
    optionB: string
  }> = []
  for (const item of catalogParts) {
    const specA = result.build_a.selected_parts[item.part_id]
    const specB = result.build_b.selected_parts[item.part_id]
    if (specA && specB && specA !== specB) {
      const labelA = item.options.find((o) => o.spec_id === specA)?.label ?? specA
      const labelB = item.options.find((o) => o.spec_id === specB)?.label ?? specB
      diffRows.push({
        partId: item.part_id,
        partName: item.name,
        optionA: labelA,
        optionB: labelB,
      })
    }
  }

  const winnerSlot: 'A' | 'B' = result.winner === 'B' ? 'B' : 'A'
  const winnerLoaded = justLoadedSlot === winnerSlot

  return (
    <section className="flex-1 min-w-0 h-full overflow-y-auto bg-[var(--cae-bg-canvas)]">
      <div className="max-w-[1440px] mx-auto p-4 space-y-3.5">
        <div
          className="border rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--cae-status-nominal-border)' }}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 text-[10px] cae-status uppercase flex-wrap">
              <Award className="h-3.5 w-3.5 text-[var(--cae-status-nominal)] shrink-0" />
              <span className="text-[var(--cae-status-nominal)] font-semibold">
                {result.winner === 'TIE'
                  ? 'OVERALL VERDICT :: BALANCED TIE'
                  : `OVERALL WINNER :: BUILD ${result.winner} — ${result.winner_label}`}
              </span>
              <span className="text-[var(--cae-text-secondary)] cae-telemetry">
                ({result.a_wins_count}A vs {result.b_wins_count}B · {result.execution_time_ms.toFixed(0)} ms)
              </span>
            </div>
            <p className="text-[11px] cae-telemetry text-[var(--cae-text-primary)]">
              {result.winner_reason}
            </p>
            {errorMsg && (
              <p className="text-[10px] cae-telemetry text-[var(--cae-status-fault)]">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="shrink-0 w-full sm:w-auto">
            <ComplexControlCard
              active={winnerLoaded}
              tone="emerald"
              hint="Applies winning 24-part spec directly to live 3D twin and physics simulator."
            >
              <button
                type="button"
                disabled={loadingIntoTwin}
                onClick={onLoadWinnerIntoTwin}
                className="cae-detent h-7 px-3 gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-status-nominal)] cursor-pointer"
                style={{ borderColor: 'var(--cae-status-nominal-border)' }}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {loadingIntoTwin
                    ? 'SYNCING...'
                    : winnerLoaded
                      ? 'WINNER LOADED IN TWIN'
                      : 'LOAD WINNER INTO TWIN'}
                </span>
              </button>
            </ComplexControlCard>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <CompareBuildSummaryCard
            build={result.build_a}
            isWinner={result.winner === 'A'}
            loadingIntoTwin={loadingIntoTwin}
            justLoadedSlot={justLoadedSlot}
            onLoadIntoTwin={onLoadSlotIntoTwin}
          />
          <CompareBuildSummaryCard
            build={result.build_b}
            isWinner={result.winner === 'B'}
            loadingIntoTwin={loadingIntoTwin}
            justLoadedSlot={justLoadedSlot}
            onLoadIntoTwin={onLoadSlotIntoTwin}
          />
        </div>

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 space-y-2">
          <CaeSectionHeader
            title="SIDE-BY-SIDE PHYSICS & COST DELTAS"
            right={
              <span className="text-[9px] cae-status text-[var(--cae-text-muted)] shrink-0">
                B MINUS A NORMALIZED
              </span>
            }
          />

          <div className="overflow-x-auto border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)]">
            <table className="w-full text-left border-collapse cae-telemetry text-[11px]">
              <thead>
                <tr className="border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] text-[9px] cae-status uppercase text-[var(--cae-text-muted)]">
                  <th className="py-1.5 px-3 font-semibold">Metric</th>
                  <th className="py-1.5 px-3 font-semibold text-right border-l border-[var(--cae-border-subtle)] text-[var(--cae-accent-primary)]">
                    Build A
                  </th>
                  <th className="py-1.5 px-3 font-semibold text-center border-l border-[var(--cae-border-subtle)]">
                    Delta (B - A)
                  </th>
                  <th className="py-1.5 px-3 font-semibold text-right border-l border-[var(--cae-border-subtle)] text-[var(--cae-status-caution)]">
                    Build B
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cae-border-subtle)]">
                {result.deltas.map((row) => {
                  const aWon = row.winner === 'A'
                  const bWon = row.winner === 'B'
                  return (
                    <tr
                      key={row.metric_id}
                      className="hover:bg-[var(--cae-bg-hover)] transition-colors"
                    >
                      <td className="py-1.5 px-3 text-[var(--cae-text-primary)]">
                        <div>{row.label}</div>
                        <div className="text-[8px] cae-status text-[var(--cae-text-muted)] uppercase">
                          {row.higher_is_better ? 'Higher is better' : 'Lower is better'}
                        </div>
                      </td>
                      <td
                        className="py-1.5 px-3 text-right font-semibold border-l border-[var(--cae-border-subtle)] whitespace-nowrap"
                        style={{
                          color: aWon ? 'var(--cae-status-nominal)' : 'var(--cae-text-primary)',
                          backgroundColor: aWon ? 'var(--cae-status-nominal-bg)' : undefined,
                        }}
                      >
                        {row.a_display}
                      </td>
                      <td className="py-1.5 px-3 text-center border-l border-[var(--cae-border-subtle)] whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <CaeStatusBadge
                            label={row.delta_display}
                            tone={row.winner === 'TIE' ? 'muted' : 'cyan'}
                          />
                          <span className="text-[8.5px] cae-status uppercase text-[var(--cae-text-muted)]">
                            {row.winner === 'TIE' ? 'TIE' : `${row.winner} ADV`}
                          </span>
                        </div>
                      </td>
                      <td
                        className="py-1.5 px-3 text-right font-semibold border-l border-[var(--cae-border-subtle)] whitespace-nowrap"
                        style={{
                          color: bWon ? 'var(--cae-status-nominal)' : 'var(--cae-text-primary)',
                          backgroundColor: bWon ? 'var(--cae-status-nominal-bg)' : undefined,
                        }}
                      >
                        {row.b_display}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 space-y-2">
          <CaeSectionHeader
            icon={Cpu}
            title="24-PART HARDWARE SPEC DIFFERENCES"
            right={
              <CaeStatusBadge label={`${diffRows.length} DELTAS`} tone="cyan" />
            }
          />

          {diffRows.length === 0 ? (
            <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-3 py-2 text-[10px] cae-telemetry text-[var(--cae-text-secondary)]">
              Both builds currently share identical 24-part hardware specifications.
            </div>
          ) : (
            <div className="overflow-x-auto border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)]">
              <table className="w-full text-left border-collapse cae-telemetry text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] text-[9px] cae-status uppercase text-[var(--cae-text-muted)]">
                    <th className="py-1.5 px-3">Component</th>
                    <th className="py-1.5 px-3 border-l border-[var(--cae-border-subtle)] text-[var(--cae-accent-primary)]">
                      Build A Spec
                    </th>
                    <th className="py-1.5 px-3 border-l border-[var(--cae-border-subtle)] text-[var(--cae-status-caution)]">
                      Build B Spec
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--cae-border-subtle)]">
                  {diffRows.map((d) => (
                    <tr
                      key={d.partId}
                      className="text-[var(--cae-text-primary)] hover:bg-[var(--cae-bg-hover)] transition-colors"
                    >
                      <td className="py-1.5 px-3 text-[var(--cae-text-secondary)]">{d.partName}</td>
                      <td className="py-1.5 px-3 border-l border-[var(--cae-border-subtle)]">
                        {d.optionA}
                      </td>
                      <td className="py-1.5 px-3 border-l border-[var(--cae-border-subtle)]">
                        {d.optionB}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
