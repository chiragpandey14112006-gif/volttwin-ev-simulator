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
    return { border: '#10B981', text: '#10B981', bg: '#0E241C' }
  }
  if (status === 'FAILED') {
    return { border: '#EF4444', text: '#EF4444', bg: '#261215' }
  }
  if (status === 'ACTIVE') {
    return { border: '#38BDF8', text: '#38BDF8', bg: '#10202B' }
  }
  return { border: '#222933', text: '#8B949E', bg: '#0B0E11' }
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
    <div className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2 border-b border-[#222933] pb-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-semibold text-[#E6EDF3] truncate">
              {mission.title}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#8B949E]">{mission.subtitle}</p>
        </div>
        <span
          className="shrink-0 border px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tabular-nums"
          style={{ borderColor: badge.border, color: badge.text, backgroundColor: badge.bg }}
        >
          {mission.status === 'ACTIVE'
            ? `ACTIVE · ${mission.remaining_s.toFixed(0)}S`
            : mission.status}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[10px]">
        <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
          <div className="text-[9px] text-[#8B949E] uppercase">TIME LIMIT</div>
          <div className="text-xs text-[#E6EDF3] font-semibold">
            {mission.time_limit_s.toFixed(0)}s
          </div>
        </div>
        <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
          <div className="text-[9px] text-[#8B949E] uppercase">
            {mission.checklist.length > 0 ? 'CHECKLIST' : 'CATEGORY'}
          </div>
          <div className="text-xs text-[#38BDF8] font-semibold truncate">
            {mission.checklist.length > 0
              ? `${metCount}/${mission.checklist.length} MET`
              : mission.category}
          </div>
        </div>
        <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1.5">
          <div className="text-[9px] text-[#8B949E] uppercase">BEST SCORE</div>
          <div className="text-xs text-[#E6EDF3] font-semibold">
            {Math.max(mission.score, bestScore)} PTS
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border border-[#222933] bg-[#0B0E11] p-2.5">
        {mission.checklist.length > 0 ? (
          mission.checklist.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: item.met ? '#10B981' : '#334155' }}
                />
                <span
                  className={`truncate font-mono ${item.met ? 'text-[#E6EDF3]' : 'text-[#8B949E]'}`}
                >
                  {item.label}
                </span>
              </div>
              <span
                className="shrink-0 font-mono text-[10px] tabular-nums"
                style={{ color: item.met ? '#10B981' : '#F59E0B' }}
              >
                {item.current_display}
              </span>
            </div>
          ))
        ) : (
          <p className="text-[11px] leading-snug text-[#8B949E]">{mission.brief}</p>
        )}
      </div>

      {mission.status_reason.length > 0 && (
        <div
          className="border px-2.5 py-1.5 text-[11px] font-mono"
          style={{
            borderColor: badge.border,
            backgroundColor: '#0B0E11',
            color: mission.status === 'FAILED' ? '#EF4444' : '#E6EDF3',
          }}
        >
          {mission.status === 'PASSED' ? `SCORE ${mission.score} PTS — ` : ''}
          {mission.status_reason}
        </div>
      )}

      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={loading}
          onClick={onStart}
          className="flex-1 flex items-center justify-center gap-1.5 border border-[#38BDF8] bg-[#171C24] hover:bg-[#1E2631] px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-[#38BDF8] disabled:opacity-60 transition-colors"
        >
          <Play className="h-3.5 w-3.5 shrink-0" />
          <span>{mission.status === 'READY' ? 'START MISSION' : 'RESTART MISSION'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenTab}
          className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-[#E6EDF3] transition-colors"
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col border border-[#222933] bg-[#0B0E11]">
        <header className="shrink-0 flex items-center justify-between gap-3 border-b border-[#222933] bg-[#12161C] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Target className="h-4 w-4 text-[#38BDF8]" />
            <div>
              <h2 className="text-xs font-mono font-semibold uppercase tracking-widest text-[#E6EDF3]">
                Guided EV Engineering Lab Missions
              </h2>
              <p className="text-[11px] text-[#8B949E]">
                Timed diagnostic, thermal soak, downhill regen, and winter efficiency labs.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="border border-[#222933] bg-[#0B0E11] px-2.5 py-1 text-[10px] font-mono tabular-nums text-[#E6EDF3]">
              CLEARED {passedCount}/4 · {totalBestScore} PTS
            </div>
            {snapshot?.active_mission_id !== null && (
              <button
                type="button"
                disabled={loading}
                onClick={onResetMission}
                className="flex items-center gap-1 border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] px-2.5 py-1 text-[10px] font-mono uppercase text-[#E6EDF3]"
              >
                <RotateCcw className="h-3 w-3 text-[#8B949E]" />
                <span>RESET TIMER</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Missions Modal"
              className="border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] p-1.5 text-[#8B949E] hover:text-[#E6EDF3]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {errorMsg !== null && (
            <div className="border border-[#EF4444] bg-[#171C24] px-3 py-2 text-[11px] font-mono text-[#EF4444]">
              {errorMsg}
            </div>
          )}

          {missions.length === 0 ? (
            <div className="border border-[#222933] bg-[#12161C] p-6 text-center text-xs font-mono text-[#8B949E]">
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
