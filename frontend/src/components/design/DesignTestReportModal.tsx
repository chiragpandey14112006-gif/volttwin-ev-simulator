import { Download, FileText, ShieldCheck, X } from 'lucide-react'
import { CaeStatusBadge } from '../CaeControls'
import type { BenchmarkStatus, DesignV2TestBenchResult } from './types'

function statusTone(status: BenchmarkStatus): 'emerald' | 'amber' | 'crimson' {
  if (status === 'FAIL') return 'crimson'
  if (status === 'WARN') return 'amber'
  return 'emerald'
}

function statusCssColor(status: BenchmarkStatus): string {
  if (status === 'FAIL') return 'var(--cae-status-fault)'
  if (status === 'WARN') return 'var(--cae-status-caution)'
  return 'var(--cae-status-nominal)'
}

function formatDelta(val: number, unit: string, lowerIsBetter = false): string {
  if (Math.abs(val) < 0.005) return 'Matches baseline'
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
  const overallColor = statusCssColor(result.overall_status)
  const cmp = result.baseline_comparison

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Indian EV Automated Test Report"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-canvas)]">
        {/* OEM Engineering Sign-Off Header */}
        <header className="px-4 py-3 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: overallColor }} />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xs cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-primary)]">
                  Indian EV Engineering Sign-Off Sheet
                </h2>
                <CaeStatusBadge label={result.overall_status} tone={statusTone(result.overall_status)} />
              </div>
              <span className="text-[10px] cae-telemetry text-[var(--cae-text-secondary)]">
                Baseline: <span className="text-[var(--cae-text-primary)]">{result.baseline_name}</span>
                {' · '}
                Solver {result.execution_time_ms.toFixed(0)} ms
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close test report"
            className="cae-detent h-6 w-6 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </header>

        {/* Sign-Off Document Metadata Strip */}
        <div className="shrink-0 grid grid-cols-2 sm:grid-cols-4 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-subtle)] cae-telemetry text-[10px]">
          <div className="px-3 py-1.5 min-w-0">
            <div className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] truncate">
              BASELINE PLATFORM
            </div>
            <div className="font-semibold text-[var(--cae-text-primary)] truncate">
              {result.baseline_name}
            </div>
          </div>
          <div className="px-3 py-1.5 min-w-0">
            <div className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] truncate">
              BOM COVERAGE
            </div>
            <div className="font-semibold text-[var(--cae-text-primary)]">
              {result.bom.installed_parts_count}/{result.bom.total_parts_count} PARTS
            </div>
          </div>
          <div className="px-3 py-1.5 min-w-0">
            <div className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] truncate">
              CURB / COST
            </div>
            <div className="font-semibold text-[var(--cae-text-primary)]">
              {result.bom.total_curb_mass_kg.toFixed(0)} kg · ₹
              {result.bom.estimated_cost_inr_lakhs.toFixed(2)} L
            </div>
          </div>
          <div className="px-3 py-1.5 min-w-0">
            <div className="text-[8px] cae-status uppercase text-[var(--cae-text-muted)] truncate">
              VALIDATION VERDICT
            </div>
            <div className="font-semibold" style={{ color: overallColor }}>
              {result.overall_status} ({result.benchmarks.length} TESTS)
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5">
          {/* Structured Benchmark Sign-Off Table */}
          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] overflow-x-auto">
            <table className="w-full text-left border-collapse cae-telemetry text-[11px]">
              <thead>
                <tr className="border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] text-[9px] cae-status uppercase text-[var(--cae-text-muted)]">
                  <th className="py-1.5 px-3">Benchmark Test</th>
                  <th className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                    Measured
                  </th>
                  <th className="py-1.5 px-3 text-right border-l border-[var(--cae-border-subtle)]">
                    Baseline
                  </th>
                  <th className="py-1.5 px-3 border-l border-[var(--cae-border-subtle)]">
                    Target
                  </th>
                  <th className="py-1.5 px-3 border-l border-[var(--cae-border-subtle)]">
                    Delta vs Baseline
                  </th>
                  <th className="py-1.5 px-3 text-center border-l border-[var(--cae-border-subtle)]">
                    Verdict
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--cae-border-subtle)]">
                {result.benchmarks.map((bench) => {
                  const bColor = statusCssColor(bench.status)
                  const lowerBetter =
                    bench.benchmark_id === 'accel_0_100' ||
                    bench.benchmark_id === 'summer_thermal_soak'
                  return (
                    <tr
                      key={bench.benchmark_id}
                      className="hover:bg-[var(--cae-bg-hover)] transition-colors align-top"
                    >
                      <td className="py-2 px-3 min-w-[200px]">
                        <div className="cae-status font-semibold text-[var(--cae-text-primary)]">
                          {bench.name}
                        </div>
                        <p className="mt-0.5 font-sans text-[10px] leading-snug text-[var(--cae-text-secondary)]">
                          {bench.plain_summary}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-right border-l border-[var(--cae-border-subtle)] font-semibold text-[var(--cae-text-primary)] whitespace-nowrap">
                        {bench.measured_value} {bench.unit}
                      </td>
                      <td className="py-2 px-3 text-right border-l border-[var(--cae-border-subtle)] text-[var(--cae-text-secondary)] whitespace-nowrap">
                        {bench.baseline_value} {bench.unit}
                      </td>
                      <td className="py-2 px-3 border-l border-[var(--cae-border-subtle)] text-[10px] text-[var(--cae-text-secondary)] whitespace-nowrap">
                        {bench.target_label}
                      </td>
                      <td
                        className="py-2 px-3 border-l border-[var(--cae-border-subtle)] text-[10px] whitespace-nowrap"
                        style={{ color: bColor }}
                      >
                        {formatDelta(bench.delta_value, bench.unit, lowerBetter)}
                      </td>
                      <td className="py-2 px-3 text-center border-l border-[var(--cae-border-subtle)] whitespace-nowrap">
                        <CaeStatusBadge label={bench.status} tone={statusTone(bench.status)} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Baseline Delta Summary Ledger */}
          <section className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-panel)] overflow-hidden">
            <div className="px-3 py-1.5 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] text-[9px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-secondary)]">
              SUMMARY DELTA VS {cmp.baseline_name.toUpperCase()}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-[var(--cae-border-subtle)] bg-[var(--cae-bg-recessed)] cae-telemetry text-[11px]">
              <div className="px-3 py-2">
                <div className="text-[8px] cae-status text-[var(--cae-text-muted)] uppercase">
                  CURB MASS Δ
                </div>
                <div className="font-semibold text-[var(--cae-text-primary)]">
                  {cmp.curb_mass_delta_kg >= 0 ? '+' : ''}
                  {cmp.curb_mass_delta_kg} kg
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[8px] cae-status text-[var(--cae-text-muted)] uppercase">
                  BOM COST Δ
                </div>
                <div className="font-semibold text-[var(--cae-text-primary)]">
                  {cmp.cost_delta_inr_lakhs >= 0 ? '+' : '-'}₹
                  {Math.abs(cmp.cost_delta_inr_lakhs).toFixed(2)} L
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[8px] cae-status text-[var(--cae-text-muted)] uppercase">
                  MIXED RANGE Δ
                </div>
                <div className="font-semibold text-[var(--cae-text-primary)]">
                  {cmp.range_delta_km >= 0 ? '+' : ''}
                  {cmp.range_delta_km} km
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[8px] cae-status text-[var(--cae-text-muted)] uppercase">
                  0–100 KM/H Δ
                </div>
                <div className="font-semibold text-[var(--cae-text-primary)]">
                  {cmp.accel_0_100_delta_s >= 0 ? '+' : ''}
                  {cmp.accel_0_100_delta_s} s
                </div>
              </div>
            </div>
          </section>
        </div>

        <footer className="px-4 py-2.5 border-t border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-active="true"
              data-tone="cyan"
              onClick={onExportJson}
              className="cae-detent h-7 px-3 gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Build JSON</span>
            </button>

            <button
              type="button"
              disabled={exportingPdf}
              onClick={onExportPdf}
              className="cae-detent h-7 px-3 gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-wider text-[var(--cae-status-nominal)] disabled:opacity-50 cursor-pointer"
              style={{ borderColor: 'var(--cae-status-nominal-border)' }}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF Engineering Report'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="cae-detent h-7 px-3.5 text-[10px] cae-status uppercase tracking-wider cursor-pointer"
          >
            Close Report
          </button>
        </footer>
      </div>
    </div>
  )
}
