import { useCallback, useEffect, useRef, useState } from 'react'
import { MessageSquare, Send, Trash2, X } from 'lucide-react'
import type {
  AssistantAskResponse,
  AssistantBadgeTone,
  TelemetryFrame,
} from '../types/telemetry'
import { ToggleHint } from './ToggleHint'

interface AskVoltTwinDrawerProps {
  open: boolean
  apiBase: string
  sessionId: string | null
  frame: TelemetryFrame | null
  onClose: () => void
}

const QUICK_QUESTIONS: readonly string[] = [
  'Why did my range drop in Monsoon mode?',
  'Which 2 upgrades give the best range per rupee?',
  'Why is my regen limited right now?',
  'Explain my active DTC codes',
]

function toneColors(tone: AssistantBadgeTone): { border: string; text: string; bg: string } {
  if (tone === 'critical') {
    return {
      border: 'var(--cae-status-fault-border)',
      text: 'var(--cae-status-fault)',
      bg: 'var(--cae-status-fault-bg)',
    }
  }
  if (tone === 'warn') {
    return {
      border: 'var(--cae-status-caution-border)',
      text: 'var(--cae-status-caution)',
      bg: 'var(--cae-status-caution-bg)',
    }
  }
  if (tone === 'good') {
    return {
      border: 'var(--cae-status-nominal-border)',
      text: 'var(--cae-status-nominal)',
      bg: 'var(--cae-status-nominal-bg)',
    }
  }
  if (tone === 'info') {
    return {
      border: 'var(--cae-accent-primary-border)',
      text: 'var(--cae-accent-primary)',
      bg: 'var(--cae-accent-primary-bg)',
    }
  }
  return {
    border: 'var(--cae-border-hairline)',
    text: 'var(--cae-text-primary)',
    bg: 'var(--cae-bg-raised)',
  }
}

export function AskVoltTwinDrawer({
  open,
  apiBase,
  sessionId,
  frame,
  onClose,
}: AskVoltTwinDrawerProps) {
  const [question, setQuestion] = useState<string>('')
  const [loading, setLoading] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [entries, setEntries] = useState<AssistantAskResponse[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (scrollRef.current && entries.length > 0) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [entries])

  const submitQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim()
      if (trimmed.length < 2 || loading) return

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      setLoading(true)
      setErrorMsg(null)
      setQuestion('')
      try {
        const res = await fetch(`${apiBase}/api/assistant/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: trimmed,
            session_id: sessionId,
          }),
          signal: controller.signal,
        })
        if (!res.ok) {
          setErrorMsg(`Assistant API returned HTTP ${res.status}`)
          return
        }
        const data = (await res.json()) as AssistantAskResponse
        setEntries((prev) => [...prev, data])
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setErrorMsg('Unable to reach VoltTwin Assistant API')
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    },
    [apiBase, loading, sessionId],
  )

  if (!open) return null

  const socPct = frame?.soc_pct ?? 0
  const rangeKm = frame?.remaining_range_km ?? 0
  const riskPct = Math.round((frame?.thermal_risk_score ?? 0) * 100)
  const dtcCount = frame?.active_dtc_alerts.length ?? 0

  return (
    <aside
      aria-label="Ask VoltTwin Engineering Assistant"
      className="absolute inset-y-0 right-0 z-40 w-[392px] max-w-[92vw] border-l border-[var(--cae-border-strong)] bg-[var(--cae-bg-panel)] flex flex-col"
    >
      <header className="shrink-0 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[var(--cae-accent-primary)]" />
          <div className="min-w-0">
            <h2 className="text-[11px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-primary)] truncate">
              Ask VoltTwin
            </h2>
            <p className="text-[9.5px] cae-status uppercase tracking-wider text-[var(--cae-text-secondary)] truncate">
              Local Deterministic Physics Engine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => setEntries([])}
              aria-label="Clear assistant conversation"
              title="Clear assistant conversation"
              className="cae-detent h-6 w-6 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask VoltTwin Drawer"
            title="Close Ask VoltTwin Drawer"
            className="cae-detent h-6 w-6 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <div className="shrink-0 grid grid-cols-4 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-hairline)] cae-telemetry text-[10px]">
        <div className="px-2.5 py-1.5">
          <div className="text-[8.5px] text-[var(--cae-text-muted)] uppercase">SOC</div>
          <div className="text-[var(--cae-text-primary)] font-semibold">{socPct.toFixed(1)}%</div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[8.5px] text-[var(--cae-text-muted)] uppercase">RANGE</div>
          <div className="text-[var(--cae-accent-primary)] font-semibold">{rangeKm.toFixed(0)} km</div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[8.5px] text-[var(--cae-text-muted)] uppercase">ML RISK</div>
          <div
            className="font-semibold"
            style={{
              color:
                riskPct >= 75
                  ? 'var(--cae-status-fault)'
                  : riskPct >= 40
                    ? 'var(--cae-status-caution)'
                    : 'var(--cae-accent-primary)',
            }}
          >
            {riskPct}%
          </div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[8.5px] text-[var(--cae-text-muted)] uppercase">DTCS</div>
          <div
            className="font-semibold"
            style={{
              color: dtcCount > 0 ? 'var(--cae-status-fault)' : 'var(--cae-status-nominal)',
            }}
          >
            {dtcCount}
          </div>
        </div>
      </div>

      <div className="shrink-0 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] p-2.5 space-y-1.5">
        <div className="text-[9px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-muted)]">
          Quick Engineering Queries
        </div>
        <div className="flex flex-wrap gap-1">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => {
                void submitQuestion(q)
              }}
              className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] hover:border-[var(--cae-border-strong)] hover:bg-[var(--cae-bg-raised)] px-2 py-1 text-left text-[10px] text-[var(--cae-text-primary)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto bg-[var(--cae-bg-canvas)] p-2.5 space-y-2.5">
        {errorMsg !== null && (
          <div className="border border-[var(--cae-status-fault-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-status-fault-bg)] px-2.5 py-2 text-[11px] cae-telemetry text-[var(--cae-status-fault)]">
            {errorMsg}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 space-y-1.5 text-[11px] text-[var(--cae-text-secondary)]">
            <p className="text-[10px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-primary)]">
              Live Telemetry Advisor Ready
            </p>
            <p className="leading-relaxed">
              Ask any question or click a prompt above. Responses inspect your live 20 Hz bus,
              road traction/HVAC losses, active DTC codes, and 24-part Design Studio BOM.
            </p>
          </div>
        ) : (
          entries.map((entry, idx) => (
            <article
              key={`${entry.timestamp_s}-${idx}`}
              className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-2.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[var(--cae-border-hairline)] pb-1.5">
                <span className="text-[11px] cae-telemetry font-semibold text-[var(--cae-accent-primary)]">
                  &gt; {entry.question}
                </span>
                <span className="shrink-0 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-1.5 py-px text-[8.5px] cae-status uppercase text-[var(--cae-text-secondary)]">
                  {entry.engine_mode === 'gemini_synthesized' ? 'GEMINI HYBRID' : 'LOCAL ENGINE'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {entry.evidence_badges.map((badge) => {
                  const colors = toneColors(badge.tone)
                  return (
                    <span
                      key={badge.label}
                      className="border rounded-[var(--cae-radius-xs)] px-1.5 py-px text-[9px] cae-telemetry"
                      style={{
                        borderColor: colors.border,
                        color: colors.text,
                        backgroundColor: colors.bg,
                      }}
                    >
                      {badge.label}: {badge.value}
                    </span>
                  )
                })}
              </div>

              <p className="text-[11px] font-semibold leading-snug text-[var(--cae-text-primary)]">
                {entry.headline}
              </p>

              <ul className="space-y-1 text-[11px] leading-snug text-[var(--cae-text-secondary)]">
                {entry.answer_lines.map((line) => (
                  <li
                    key={line}
                    className="border-l border-[var(--cae-border-strong)] pl-2 text-[var(--cae-text-primary)]/90"
                  >
                    {line}
                  </li>
                ))}
              </ul>

              {entry.recommendations.length > 0 && (
                <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2.5 py-1.5 space-y-1">
                  <div className="text-[9px] cae-status font-semibold uppercase tracking-[0.06em] text-[var(--cae-accent-primary)]">
                    Recommended Action
                  </div>
                  {entry.recommendations.map((rec) => (
                    <div key={rec} className="text-[10px] leading-snug text-[var(--cae-text-secondary)]">
                      {rec}
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitQuestion(question)
        }}
        className="shrink-0 border-t border-[var(--cae-border-hairline)] bg-[var(--cae-bg-panel)] p-2.5 space-y-2"
      >
        <div className="flex items-center gap-1.5">
          <label htmlFor="ask-volttwin-input" className="sr-only">
            Ask VoltTwin engineering question
          </label>
          <input
            id="ask-volttwin-input"
            type="text"
            value={question}
            disabled={loading}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about range, upgrades, regen, or DTCs..."
            className="flex-1 min-w-0 h-7 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 text-[11px] text-[var(--cae-text-primary)] placeholder:text-[var(--cae-text-muted)] focus:border-[var(--cae-accent-primary)] focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length < 2}
            data-active="true"
            data-tone="cyan"
            className="cae-detent h-7 px-2.5 gap-1 cae-status text-[10px] font-semibold uppercase tracking-wider disabled:opacity-45 cursor-pointer"
          >
            <Send className="h-3 w-3 shrink-0" />
            <span>{loading ? '...' : 'Ask'}</span>
          </button>
        </div>

        <ToggleHint
          active={entries.length > 0}
          labelPrefix="Ask VoltTwin"
          hint="Answers strictly from live simulator physics, DTCs, and 24-part catalog."
        />
      </form>
    </aside>
  )
}
