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
  if (tone === 'critical') return { border: '#EF4444', text: '#EF4444', bg: '#261215' }
  if (tone === 'warn') return { border: '#F59E0B', text: '#F59E0B', bg: '#241B0D' }
  if (tone === 'good') return { border: '#10B981', text: '#10B981', bg: '#0E241C' }
  if (tone === 'info') return { border: '#38BDF8', text: '#38BDF8', bg: '#10202B' }
  return { border: '#222933', text: '#E6EDF3', bg: '#171C24' }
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
      className="fixed top-[var(--cae-topbar-h)] right-0 bottom-0 z-40 w-[400px] max-w-[92vw] border-l border-[var(--cae-accent-cyan-border)] bg-[var(--cae-bg-chassis)] flex flex-col"
    >
      <header className="shrink-0 border-b border-[#222933] bg-[#12161C] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-4 w-4 shrink-0 text-[#38BDF8]" />
          <div className="min-w-0">
            <h2 className="text-xs font-mono font-semibold uppercase tracking-widest text-[#E6EDF3] truncate">
              Ask VoltTwin
            </h2>
            <p className="text-[10px] font-mono text-[#8B949E] truncate">
              LOCAL DETERMINISTIC PHYSICS ENGINE
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => setEntries([])}
              aria-label="Clear assistant conversation"
              className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] p-1 text-[#8B949E] hover:text-[#E6EDF3]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask VoltTwin Drawer"
            className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] p-1 text-[#8B949E] hover:text-[#E6EDF3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="shrink-0 grid grid-cols-4 border-b border-[#222933] bg-[#12161C] divide-x divide-[#222933] font-mono tabular-nums text-[10px]">
        <div className="px-2.5 py-1.5">
          <div className="text-[8px] text-[#8B949E] uppercase">SOC</div>
          <div className="text-[#E6EDF3] font-semibold">{socPct.toFixed(1)}%</div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[8px] text-[#8B949E] uppercase">RANGE</div>
          <div className="text-[#38BDF8] font-semibold">{rangeKm.toFixed(0)} km</div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[8px] text-[#8B949E] uppercase">ML RISK</div>
          <div
            className="font-semibold"
            style={{ color: riskPct >= 75 ? '#EF4444' : riskPct >= 40 ? '#F59E0B' : '#38BDF8' }}
          >
            {riskPct}%
          </div>
        </div>
        <div className="px-2.5 py-1.5">
          <div className="text-[8px] text-[#8B949E] uppercase">DTCS</div>
          <div
            className="font-semibold"
            style={{ color: dtcCount > 0 ? '#EF4444' : '#10B981' }}
          >
            {dtcCount}
          </div>
        </div>
      </div>

      <div className="shrink-0 border-b border-[#222933] bg-[#12161C] p-3 space-y-2">
        <div className="text-[9px] font-mono uppercase tracking-widest text-[#8B949E]">
          QUICK ENGINEERING QUERIES
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => {
                void submitQuestion(q)
              }}
              className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] hover:bg-[#171C24] px-2 py-1 text-left text-[10px] font-mono text-[#E6EDF3] disabled:opacity-60 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
        {errorMsg !== null && (
          <div className="border border-[#EF4444] bg-[#261215] px-3 py-2 text-[11px] font-mono text-[#EF4444]">
            {errorMsg}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="border border-[#222933] bg-[#12161C] p-4 space-y-2 text-[11px] font-mono text-[#8B949E]">
            <p className="text-[#E6EDF3] font-semibold">LIVE TELEMETRY ADVISOR READY</p>
            <p className="leading-relaxed">
              Ask any question or click a prompt above. Responses inspect your live 20 Hz bus,
              road traction/HVAC losses, active DTC codes, and 24-part Design Studio BOM.
            </p>
          </div>
        ) : (
          entries.map((entry, idx) => (
            <article
              key={`${entry.timestamp_s}-${idx}`}
              className="border border-[#222933] bg-[#12161C] p-3 space-y-2.5 font-mono"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[#222933] pb-2">
                <span className="text-[11px] font-semibold text-[#38BDF8]">
                  &gt; {entry.question}
                </span>
                <span className="shrink-0 border border-[#222933] bg-[#0B0E11] px-1.5 py-px text-[8px] uppercase text-[#8B949E]">
                  {entry.engine_mode === 'gemini_synthesized' ? 'GEMINI HYBRID' : 'LOCAL ENGINE'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {entry.evidence_badges.map((badge) => {
                  const colors = toneColors(badge.tone)
                  return (
                    <span
                      key={badge.label}
                      className="border px-1.5 py-0.5 text-[9px] tabular-nums"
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

              <p className="text-[11px] font-semibold leading-snug text-[#E6EDF3]">
                {entry.headline}
              </p>

              <ul className="space-y-1.5 text-[11px] leading-snug text-[#8B949E]">
                {entry.answer_lines.map((line) => (
                  <li key={line} className="border-l border-[#222933] pl-2 text-[#E6EDF3]/90">
                    {line}
                  </li>
                ))}
              </ul>

              {entry.recommendations.length > 0 && (
                <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-2 space-y-1">
                  <div className="text-[9px] uppercase tracking-wider text-[#38BDF8]">
                    RECOMMENDED ACTION
                  </div>
                  {entry.recommendations.map((rec) => (
                    <div key={rec} className="text-[10px] leading-snug text-[#8B949E]">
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
        className="shrink-0 border-t border-[#222933] bg-[#12161C] p-3 space-y-2"
      >
        <div className="flex items-center gap-2">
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
            className="flex-1 min-w-0 border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5 text-[11px] font-mono text-[#E6EDF3] placeholder:text-[#8B949E]/70 focus:border-[#38BDF8] focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length < 2}
            className="flex items-center gap-1 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] px-3 py-1.5 text-[10px] font-mono uppercase text-[#38BDF8] disabled:opacity-50"
          >
            <Send className="h-3 w-3 shrink-0" />
            <span>{loading ? '...' : 'ASK'}</span>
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
