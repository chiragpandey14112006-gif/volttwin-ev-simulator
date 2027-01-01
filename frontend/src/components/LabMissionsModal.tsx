import { CheckCircle2, Play, RotateCcw, Target, X } from 'lucide-react'
import type {
  MissionEvaluationState,
  MissionId,
  MissionsSnapshotResponse,
  MissionStatus,
  WorkbenchTab,
} from '../types/telemetry'
import { ToggleHint } from './ToggleHint'

interface LabMissionsModalProps {
  snapshot: MissionsSnapshotResponse | null
  loading: boolean
  errorMsg: string | null
  onStartMission: (missionId: MissionId, targetTab: WorkbenchTab) => void
  onResetMission: () => void
  onNavigateTab: (tab: WorkbenchTab) => void
  onClose: () => void
}

const TAB_LABELS: Record<WorkbenchTab, string> = {
  overview: 'Overview',
  parts: 'Parts & Health',
  environment: 'Environment',
  faults: 'Fault Lab',
  charging: 'Charging',
  economics: 'TCO & Aging',
  compare: 'Compare',
  design: 'Design Studio',
}

function statusBadgeColors(status: MissionStatus): { border: string; text: string; bg: string } {
  if (status === 'PASSED') {
    return {
      border: 'var(--cae-status-nominal-border)',
      text: 'var(--cae-status-nominal)',
      bg: 'var(--cae-status-nominal-bg)',
    }
  }
  if (status === 'FAILED') {
    return {
      border: 'var(--cae-status-fault-border)',
      text: 'var(--cae-status-fault)',
      bg: 'var(--cae-status-fault-bg)',
    }
  }
  if (status === 'ACTIVE') {
    return {
      border: 'var(--cae-accent-primary-border)',
      text: 'var(--cae-accent-primary)',
      bg: 'var(--cae-accent-primary-bg)',
    }
  }
  return {
    border: 'var(--cae-border-hairline)',
    text: 'var(--cae-text-secondary)',
    bg: 'var(--cae-bg-recessed)',
  }
}

function MissionCard({
  mission,
  bestScore,
  loading,
  onStart,
  onOpenTab,
}: {
  mission: MissionEvaluationState
  bestScore: number
  loading: boolean
  onStart: () => void
  onOpenTab: () => void
}) {
  const badge = statusBadgeColors(mission.status)
  const metCount = mission.checklist.filter((c) => c.met).length

  return (
    <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-3 flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-2 border-b border-[var(--cae-border-hairline)] pb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs cae-status font-semibold text-[var(--cae-text-primary)] truncate">
              {mission.title}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--cae-text-secondary)]">
            {mission.subtitle}
          </p>
        </div>
        <span
          className="shrink-0 border rounded-[var(--cae-radius-xs)] px-1.5 py-px text-[9.5px] cae-telemetry font-semibold uppercase"
          style={{ borderColor: badge.border, color: badge.text, backgroundColor: badge.bg }}
        >
          {mission.status === 'ACTIVE'
            ? `ACTIVE · ${mission.remaining_s.toFixed(0)}S`
            : mission.status}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5 cae-telemetry text-[10px]">
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-1">
          <div className="text-[8.5px] text-[var(--cae-text-muted)] uppercase">TIME LIMIT</div>
          <div className="text-xs text-[var(--cae-text-primary)] font-semibold">
            {mission.time_limit_s.toFixed(0)}s
          </div>
        </div>
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-1">
          <div className="text-[8.5px] text-[var(--cae-text-muted)] uppercase">
            {mission.checklist.length > 0 ? 'CHECKLIST' : 'CATEGORY'}
          </div>
          <div className="text-xs text-[var(--cae-accent-primary)] font-semibold truncate">
            {mission.checklist.length > 0
              ? `${metCount}/${mission.checklist.length} MET`
              : mission.category}
          </div>
        </div>
        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-1">
          <div className="text-[8.5px] text-[var(--cae-text-muted)] uppercase">BEST SCORE</div>
          <div className="text-xs text-[var(--cae-text-primary)] font-semibold">
            {Math.max(mission.score, bestScore)} PTS
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-2">
        {mission.checklist.length > 0 ? (
          mission.checklist.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  style={{
                    color: item.met ? 'var(--cae-status-nominal)' : 'var(--cae-text-muted)',
                  }}
                />
                <span
                  className={`truncate ${
                    item.met ? 'text-[var(--cae-text-primary)]' : 'text-[var(--cae-text-secondary)]'
                  }`}
                >
                  {item.label}
                </span>
              </div>
              <span
                className="shrink-0 cae-telemetry text-[10px]"
                style={{
                  color: item.met ? 'var(--cae-status-nominal)' : 'var(--cae-status-caution)',
                }}
              >
                {item.current_display}
              </span>
            </div>
          ))
        ) : (
          <p className="text-[11px] leading-snug text-[var(--cae-text-secondary)]">
            {mission.brief}
          </p>
        )}
      </div>

      {mission.status_reason.length > 0 && (
        <div
          className="border rounded-[var(--cae-radius-xs)] px-2 py-1.5 text-[11px] cae-telemetry bg-[var(--cae-bg-recessed)]"
          style={{
            borderColor: badge.border,
            color:
              mission.status === 'FAILED'
                ? 'var(--cae-status-fault)'
                : 'var(--cae-text-primary)',
          }}
        >
          {mission.status === 'PASSED' ? `SCORE ${mission.score} PTS — ` : ''}
          {mission.status_reason}
        </div>
      )}

      <div className="flex items-center gap-1.5 pt-0.5">
        <button
          type="button"
          disabled={loading}
          data-active="true"
          data-tone="cyan"
          onClick={onStart}
          className="cae-detent flex-1 h-7 px-2.5 gap-1.5 cae-status text-[10.5px] font-semibold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
        >
          <Play className="h-3 w-3 shrink-0" />
          <span>{mission.status === 'READY' ? 'Start Mission' : 'Restart Mission'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenTab}
          className="cae-detent h-7 px-2.5 cae-status text-[10.5px] uppercase tracking-wider cursor-pointer"
        >
          {TAB_LABELS[mission.target_tab]}
        </button>
      </div>

      <ToggleHint
        active={mission.status === 'ACTIVE'}
        labelPrefix={mission.title}
        hint={mission.hint_one_liner}
      />
    </div>
  )
}

export function LabMissionsModal({
  snapshot,
  loading,
  errorMsg,
  onStartMission,
  onResetMission,
  onNavigateTab,
  onClose,
}: LabMissionsModalProps) {
  const missions = snapshot?.missions ?? []
  const bestScores = snapshot?.best_scores ?? {}
  const passedCount = missions.filter(
    (m) => m.status === 'PASSED' || (bestScores[m.mission_id] ?? 0) > 0,
  ).length
  const totalBestScore = missions.reduce(
    (sum, m) => sum + Math.max(m.score, bestScores[m.mission_id] ?? 0),
    0,
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guided Lab Missions"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col border border-[var(--cae-border-strong)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-canvas)]">
        <header className="shrink-0 flex items-center justify-between gap-3 border-b border-[var(--cae-border-hairline)] bg-[var(--cae-bg-raised)] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[var(--cae-accent-primary)] shrink-0" />
            <div>
              <h2 className="text-[11px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-primary)]">
                Guided EV Engineering Lab Missions
              </h2>
              <p className="text-[10.5px] text-[var(--cae-text-secondary)]">
                Timed diagnostic, thermal soak, downhill regen, and winter efficiency labs.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2 py-1 text-[10px] cae-telemetry text-[var(--cae-text-primary)]">
              CLEARED {passedCount}/4 · {totalBestScore} PTS
            </div>
            {snapshot?.active_mission_id !== null && (
              <button
                type="button"
                disabled={loading}
                onClick={onResetMission}
                className="cae-detent h-6 px-2 gap-1 text-[10px] cae-status uppercase cursor-pointer"
              >
                <RotateCcw className="h-3 w-3 text-[var(--cae-text-secondary)]" />
                <span>Reset Timer</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Missions Modal"
              className="cae-detent h-6 w-6 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
          {errorMsg !== null && (
            <div className="border border-[var(--cae-status-fault-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-status-fault-bg)] px-3 py-2 text-[11px] cae-telemetry text-[var(--cae-status-fault)]">
              {errorMsg}
            </div>
          )}

          {missions.length === 0 ? (
            <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-sm)] bg-[var(--cae-bg-panel)] p-6 text-center text-xs cae-status text-[var(--cae-text-secondary)]">
              {loading ? 'LOADING ENGINEERING MISSIONS...' : 'NO LAB MISSIONS AVAILABLE.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {missions.map((mission) => (
                <MissionCard
                  key={mission.mission_id}
                  mission={mission}
                  bestScore={bestScores[mission.mission_id] ?? 0}
                  loading={loading}
                  onStart={() => onStartMission(mission.mission_id, mission.target_tab)}
                  onOpenTab={() => {
                    onNavigateTab(mission.target_tab)
                    onClose()
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
