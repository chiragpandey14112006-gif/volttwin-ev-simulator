import { Download, FileText, X } from 'lucide-react'
import type { BenchmarkStatus, DesignV2TestBenchResult } from './types'

function statusColor(status: BenchmarkStatus): string {
  if (status === 'FAIL') return '#EF4444'
  if (status === 'WARN') return '#F59E0B'
  return '#10B981'
}

function formatDelta(val: number, unit: string, lowerIsBetter = false): string {
  if (Math.abs(val) < 0.005) return `Matches baseline`
  const sign = val > 0 ? '+' : ''
  const quality = lowerIsBetter
    ? val < 0
      ? 'faster/cooler'
      : 'slower/warmer'
    : val > 0
      ? 'gain'
      : 'lower'
  return `${sign}${val} ${unit} (${quality})`
}

export function DesignTestReportModal({
  result,
  exportingPdf = false,
  onClose,
  onExportJson,
  onExportPdf,
}: {
  result: DesignV2TestBenchResult
  exportingPdf?: boolean
  onClose: () => void
  onExportJson: () => void
  onExportPdf: () => void
}) {
  const overallColor = statusColor(result.overall_status)
  const cmp = result.baseline_comparison

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Indian EV Automated Test Report"
      className="fixed inset-0 z-50 bg-[#0B0E11]/90 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col border border-[#222933] bg-[#12161C]">
        <header className="px-5 py-4 border-b border-[#222933] flex items-center justify-between gap-4 shrink-0">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5" style={{ backgroundColor: overallColor }} />
              <h2 className="text-sm font-mono font-semibold uppercase tracking-wider text-[#E6EDF3]">
                Indian EV Test Report
              </h2>
              <span
                className="px-2 py-0.5 border text-[10px] font-mono font-semibold uppercase"
                style={{
                  borderColor: overallColor,
                  color: overallColor,
                  backgroundColor: '#0B0E11',
                }}
              >
                {result.overall_status}
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#8B949E]">
              Compared against baseline: <span className="text-[#E6EDF3]">{result.baseline_name}</span>{' '}
              | Sim time: {result.execution_time_ms.toFixed(0)} ms
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close test report"
            className="border border-[#222933] bg-[#0B0E11] p-1.5 text-[#8B949E] hover:text-[#E6EDF3] hover:border-[#38BDF8] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {result.benchmarks.map((bench) => {
              const bColor = statusColor(bench.status)
              const lowerBetter =
                bench.benchmark_id === 'accel_0_100' ||
                bench.benchmark_id === 'summer_thermal_soak'
              return (
                <div
                  key={bench.benchmark_id}
                  className="border border-[#222933] bg-[#0B0E11] p-4 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-semibold text-[#E6EDF3]">
                      {bench.name}
                    </span>
                    <span
                      className="px-2 py-0.5 border text-[9px] font-mono font-semibold uppercase shrink-0"
                      style={{
                        borderColor: bColor,
                        color: bColor,
                        backgroundColor: '#12161C',
                      }}
                    >
                      {bench.status}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 border-b border-[#222933] pb-2">
                    <span className="text-xl font-mono font-semibold tabular-nums text-[#E6EDF3]">
                      {bench.measured_value} {bench.unit}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[#8B949E]">
                      Baseline: {bench.baseline_value} {bench.unit}
                    </span>
                  </div>

                  <p className="text-[11px] leading-snug text-[#8B949E]">{bench.plain_summary}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-mono tabular-nums">
                    <span className="text-[#8B949E]">Target: {bench.target_label}</span>
                    <span style={{ color: bColor }}>
                      {formatDelta(bench.delta_value, bench.unit, lowerBetter)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>

          <section className="border border-[#222933] bg-[#171C24] p-3.5 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
            <span className="text-[#8B949E] uppercase text-[10px]">
              DELTA VS {cmp.baseline_name.toUpperCase()}
            </span>
            <div className="flex flex-wrap items-center gap-4 text-[#E6EDF3]">
              <span>
                Mass: {cmp.curb_mass_delta_kg >= 0 ? '+' : ''}
                {cmp.curb_mass_delta_kg} kg
              </span>
              <span>
                Cost: {cmp.cost_delta_inr_lakhs >= 0 ? '+' : '-'}₹
                {Math.abs(cmp.cost_delta_inr_lakhs).toFixed(2)} L
              </span>
              <span>
                Range: {cmp.range_delta_km >= 0 ? '+' : ''}
                {cmp.range_delta_km} km
              </span>
              <span>
                0-100: {cmp.accel_0_100_delta_s >= 0 ? '+' : ''}
                {cmp.accel_0_100_delta_s} s
              </span>
            </div>
          </section>
        </div>

        <footer className="px-5 py-3.5 border-t border-[#222933] bg-[#0B0E11] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onExportJson}
              className="flex items-center gap-2 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] px-3.5 py-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#38BDF8] transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Build JSON</span>
            </button>

            <button
              type="button"
              disabled={exportingPdf}
              onClick={onExportPdf}
              className="flex items-center gap-2 border border-[#10B981] bg-[#0E241C] hover:bg-[#143227] px-3.5 py-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#10B981] disabled:opacity-60 transition-colors"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF Engineering Report'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="border border-[#222933] bg-[#12161C] hover:border-[#38BDF8] px-4 py-2 text-[11px] font-mono uppercase tracking-wider text-[#E6EDF3] transition-colors"
          >
            Close Report
          </button>
        </footer>
      </div>
    </div>
  )
}
