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
import type { DesignV2PartItem, DesignV2Prototype } from './design'
import { ComplexControlCard, ToggleHint } from './ToggleHint'

export type CompareSlotSource = 'active_design' | string

function statusToneClasses(status: 'PASS' | 'WARN' | 'FAIL'): string {
  if (status === 'PASS') return 'border-[#10B981] text-[#10B981] bg-[#0E241C]'
  if (status === 'WARN') return 'border-[#F59E0B] text-[#F59E0B] bg-[#1E160D]'
  return 'border-[#EF4444] text-[#EF4444] bg-[#240F13]'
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
      className={`border p-4 space-y-3 bg-[#12161C] transition-colors ${
        isWinner ? 'border-[#10B981]' : 'border-[#222933]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase">
            <span className="px-1.5 py-0.5 border border-[#222933] bg-[#0B0E11] text-[#38BDF8]">
              BUILD {build.slot}
            </span>
            {isWinner && (
              <span className="px-1.5 py-0.5 border border-[#10B981] bg-[#0E241C] text-[#10B981] flex items-center gap-1">
                <Award className="h-3 w-3" />
                <span>WINNER</span>
              </span>
            )}
            <span className={`px-1.5 py-0.5 border ${statusToneClasses(build.overall_benchmark_status)}`}>
              {build.overall_benchmark_status}
            </span>
          </div>
          <h3 className="text-sm font-mono font-semibold text-[#E6EDF3] mt-1.5 truncate">
            {build.label}
          </h3>
        </div>

        <div className="text-right shrink-0 font-mono tabular-nums">
          <div className="text-[9px] uppercase text-[#8B949E]">SCORE</div>
          <div
            className="text-lg font-semibold"
            style={{ color: isWinner ? '#10B981' : '#E6EDF3' }}
          >
            {build.composite_score.toFixed(1)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono tabular-nums">
        <div className="border border-[#222933] bg-[#0B0E11] px-2 py-1.5">
          <div className="text-[9px] text-[#8B949E]">PACK</div>
          <div className="text-[#E6EDF3]">{build.pack_capacity_kwh.toFixed(1)} kWh</div>
        </div>
        <div className="border border-[#222933] bg-[#0B0E11] px-2 py-1.5">
          <div className="text-[9px] text-[#8B949E]">MOTOR</div>
          <div className="text-[#E6EDF3]">{build.motor_power_kw.toFixed(0)} kW</div>
        </div>
        <div className="border border-[#222933] bg-[#0B0E11] px-2 py-1.5">
          <div className="text-[9px] text-[#8B949E]">DC PEAK</div>
          <div className="text-[#E6EDF3]">{build.dc_fast_charge_kw.toFixed(0)} kW</div>
        </div>
        <div className="border border-[#222933] bg-[#0B0E11] px-2 py-1.5">
          <div className="text-[9px] text-[#8B949E]">EFFICIENCY</div>
          <div className="text-[#38BDF8]">{build.mixed_wh_per_km.toFixed(0)} Wh/km</div>
        </div>
      </div>

      <ComplexControlCard
        active={isLoaded}
        tone={isLoaded ? 'emerald' : 'nominal'}
        hint={`Loads Build ${build.slot} 24-part spec directly into the 3D twin and physics engine.`}
      >
        <button
          type="button"
          disabled={loadingIntoTwin}
          onClick={() => onLoadIntoTwin(build.slot)}
          className={`w-full py-1.5 px-2.5 border text-[10px] font-mono uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
            isLoaded
              ? 'border-[#10B981] bg-[#0E241C] text-[#10B981]'
              : 'border-[#222933] bg-[#0B0E11] text-[#E6EDF3] hover:border-[#38BDF8] hover:text-[#38BDF8]'
          }`}
        >
          <Zap className="h-3 w-3" />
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
  const isActiveVsStock =
    sourceA === baselineProtoId && sourceB === 'active_design'
  const isPunchVsNexon =
    sourceA === 'tata_punch_ev_40' && sourceB === 'tata_nexon_ev_45'

  return (
    <aside className="w-[310px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-3.5">
      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <ArrowLeftRight className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span>QUICK MATCHUPS</span>
        </div>

        <ComplexControlCard
          active={isNexonVsVitara}
          tone="nominal"
          hint="Benchmarks Tata Nexon.ev 45 against Maruti e VITARA 61 under identical loads."
        >
          <button
            type="button"
            onClick={() => onApplyQuickPair('tata_nexon_ev_45', 'maruti_evitara_61')}
            className={`w-full text-left px-2.5 py-1.5 border text-[10px] font-mono transition-colors ${
              isNexonVsVitara
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-[#222933] bg-[#0B0E11] text-[#E6EDF3] hover:border-[#38BDF8]/60'
            }`}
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
            onClick={() => onApplyQuickPair(baselineProtoId, 'active_design')}
            className={`w-full text-left px-2.5 py-1.5 border text-[10px] font-mono transition-colors ${
              isActiveVsStock
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-[#222933] bg-[#0B0E11] text-[#E6EDF3] hover:border-[#38BDF8]/60'
            }`}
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
            onClick={() => onApplyQuickPair('tata_punch_ev_40', 'tata_nexon_ev_45')}
            className={`w-full text-left px-2.5 py-1.5 border text-[10px] font-mono transition-colors ${
              isPunchVsNexon
                ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                : 'border-[#222933] bg-[#0B0E11] text-[#E6EDF3] hover:border-[#38BDF8]/60'
            }`}
          >
            Punch.ev 40 vs Nexon.ev 45
          </button>
        </ComplexControlCard>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span>SELECT BUILD A & BUILD B</span>
        </div>

        <label className="space-y-1 block">
          <span className="text-[10px] font-mono uppercase text-[#38BDF8] block">BUILD A</span>
          <select
            id="compare-build-a"
            name="compare_build_a"
            value={sourceA}
            onChange={(e) => onSelectSourceA(e.target.value)}
            className="w-full border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5 text-[11px] font-mono text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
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
          <span className="text-[10px] font-mono uppercase text-[#F59E0B] block">BUILD B</span>
          <select
            id="compare-build-b"
            name="compare_build_b"
            value={sourceB}
            onChange={(e) => onSelectSourceB(e.target.value)}
            className="w-full border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5 text-[11px] font-mono text-[#E6EDF3] focus:border-[#38BDF8] focus:outline-none"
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
          hint="Includes live 24-part edits from Design Studio directly in head-to-head physics."
        />
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-3.5 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase">
            <span className="text-[#8B949E]">HOME AC SHARE (₹/KM)</span>
            <span className="text-[#E6EDF3] tabular-nums">
              {homeChargeSharePct.toFixed(0)}% Home / {(100 - homeChargeSharePct).toFixed(0)}% DC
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
            className="w-full accent-[#38BDF8] cursor-pointer"
          />
          <ToggleHint
            active={homeChargeSharePct < 60}
            tone={homeChargeSharePct < 60 ? 'warn' : 'nominal'}
            hint="Adjusts home AC vs public DC electricity mix for running cost calculation."
          />
        </div>

        <ComplexControlCard
          active={solarDiscount}
          tone="emerald"
          labelPrefix="SOLAR"
          hint="Applies 20% daytime solar discount to both vehicles' charging tariffs."
        >
          <button
            type="button"
            onClick={onToggleSolarDiscount}
            className={`w-full px-2.5 py-1.5 border text-[10px] font-mono uppercase flex items-center justify-between transition-colors ${
              solarDiscount
                ? 'border-[#10B981] bg-[#0E241C] text-[#10B981]'
                : 'border-[#222933] bg-[#0B0E11] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Sun className="h-3.5 w-3.5" />
              <span>Solar Tariff Discount (-20%)</span>
            </span>
            <span>{solarDiscount ? 'ON' : 'OFF'}</span>
          </button>
        </ComplexControlCard>

        <ComplexControlCard
          active={comparing}
          tone="nominal"
          hint="Runs 4 identical Indian physics tests against Build A and Build B."
        >
          <button
            type="button"
            disabled={comparing}
            onClick={onRunCompare}
            className="w-full py-2 px-3 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2733] text-[#38BDF8] text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{comparing ? 'RUNNING PHYSICS BENCH...' : 'COMPARE BUILDS NOW'}</span>
          </button>
        </ComplexControlCard>
      </section>
    </aside>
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
      <section className="flex-1 min-w-0 h-full overflow-y-auto bg-[#0B0E11] p-6 flex items-center justify-center">
        <div className="border border-[#222933] bg-[#12161C] p-6 max-w-md text-center space-y-2 font-mono">
          <div className="text-xs uppercase text-[#38BDF8]">
            {comparing ? 'RUNNING PARALLEL VEHICLE BENCHMARKS...' : 'SELECT TWO BUILDS TO COMPARE'}
          </div>
          <p className="text-[11px] text-[#8B949E]">
            Pick Build A and Build B on the left panel to execute 0-100 acceleration, Indian mixed range, 45°C summer soak, clearance, and running-cost deltas.
          </p>
          {errorMsg && <p className="text-[11px] text-[#EF4444]">{errorMsg}</p>}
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
    <section className="flex-1 min-w-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
      <div className="border border-[#10B981]/60 bg-[#12161C] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase">
            <Award className="h-3.5 w-3.5 text-[#10B981]" />
            <span className="text-[#10B981] font-semibold">
              {result.winner === 'TIE'
                ? 'OVERALL VERDICT :: BALANCED TIE'
                : `OVERALL WINNER :: BUILD ${result.winner} — ${result.winner_label}`}
            </span>
            <span className="text-[#8B949E] tabular-nums">
              ({result.a_wins_count}A vs {result.b_wins_count}B • {result.execution_time_ms.toFixed(0)} ms)
            </span>
          </div>
          <p className="text-[11px] font-mono text-[#E6EDF3]">{result.winner_reason}</p>
          {errorMsg && <p className="text-[10px] font-mono text-[#EF4444]">{errorMsg}</p>}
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
              className={`px-3.5 py-2 border text-[11px] font-mono font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
                winnerLoaded
                  ? 'border-[#10B981] bg-[#0E241C] text-[#10B981]'
                  : 'border-[#10B981] bg-[#171C24] text-[#10B981] hover:bg-[#0E241C]'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {loadingIntoTwin
                  ? 'SYNCING...'
                  : winnerLoaded
                    ? 'WINNER LOADED IN LIVE TWIN'
                    : 'LOAD WINNER INTO LIVE TWIN'}
              </span>
            </button>
          </ComplexControlCard>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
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

      <div className="border border-[#222933] bg-[#12161C] p-4 space-y-3">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#8B949E]">
          <span>SIDE-BY-SIDE PHYSICS & COST DELTAS</span>
          <span>B MINUS A NORMALIZED</span>
        </div>

        <div className="divide-y divide-[#171C24] border border-[#222933] bg-[#0B0E11] font-mono tabular-nums">
          <div className="grid grid-cols-[1.35fr_1fr_0.95fr_1fr] gap-2 px-3 py-2 text-[10px] uppercase text-[#8B949E] bg-[#12161C]">
            <span>Metric</span>
            <span className="text-right">Build A</span>
            <span className="text-center">Delta (B - A)</span>
            <span className="text-right">Build B</span>
          </div>
          {result.deltas.map((row) => {
            const aWon = row.winner === 'A'
            const bWon = row.winner === 'B'
            return (
              <div
                key={row.metric_id}
                className="grid grid-cols-[1.35fr_1fr_0.95fr_1fr] gap-2 px-3 py-2.5 items-center text-[11px]"
              >
                <div className="text-[#E6EDF3]">
                  <div>{row.label}</div>
                  <div className="text-[9px] text-[#8B949E] uppercase">
                    {row.higher_is_better ? 'Higher is better' : 'Lower is better'}
                  </div>
                </div>
                <div
                  className={`text-right font-semibold ${
                    aWon ? 'text-[#10B981]' : 'text-[#E6EDF3]'
                  }`}
                >
                  {row.a_display}
                </div>
                <div className="flex flex-col items-center">
                  <span
                    className={`px-2 py-0.5 text-[10px] border ${
                      row.winner === 'TIE'
                        ? 'border-[#222933] text-[#8B949E] bg-[#12161C]'
                        : 'border-[#38BDF8]/50 text-[#38BDF8] bg-[#121923]'
                    }`}
                  >
                    {row.delta_display}
                  </span>
                  <span className="text-[9px] uppercase text-[#8B949E] mt-0.5">
                    {row.winner === 'TIE' ? 'TIE' : `${row.winner} ADVANTAGE`}
                  </span>
                </div>
                <div
                  className={`text-right font-semibold ${
                    bWon ? 'text-[#10B981]' : 'text-[#E6EDF3]'
                  }`}
                >
                  {row.b_display}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="border border-[#222933] bg-[#12161C] p-4 space-y-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[#8B949E]">
          <div className="flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>24-PART HARDWARE SPEC DIFFERENCES</span>
          </div>
          <span className="tabular-nums text-[#E6EDF3]">{diffRows.length} DIFFERING PARTS</span>
        </div>

        {diffRows.length === 0 ? (
          <div className="border border-[#222933] bg-[#0B0E11] px-3 py-2 text-[11px] font-mono text-[#8B949E]">
            Both builds currently share identical 24-part hardware specifications.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-mono text-[11px]">
              <thead>
                <tr className="border-b border-[#222933] text-[10px] uppercase text-[#8B949E]">
                  <th className="py-1.5 pr-3">Component</th>
                  <th className="py-1.5 pr-3 text-[#38BDF8]">Build A Spec</th>
                  <th className="py-1.5 text-[#F59E0B]">Build B Spec</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171C24]">
                {diffRows.map((d) => (
                  <tr key={d.partId} className="text-[#E6EDF3]">
                    <td className="py-1.5 pr-3 text-[#8B949E]">{d.partName}</td>
                    <td className="py-1.5 pr-3">{d.optionA}</td>
                    <td className="py-1.5">{d.optionB}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
