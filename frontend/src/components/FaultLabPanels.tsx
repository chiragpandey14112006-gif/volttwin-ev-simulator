import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Flame, Focus, ShieldAlert, Terminal, Wrench } from 'lucide-react'
import {
  type DesignPartCatalogItem,
  type DesignPartId,
  type EnvironmentPresetId,
  type EnvironmentPresetInfo,
  type EventLogEntry,
  type FaultName,
  isLegacyPartId,
  type PartId,
  type SubsystemGroup,
  type TelemetryFrame,
} from '../types/telemetry'
import { CaeSectionHeader, CaeStatusBadge, CaeTactileSwitch } from './CaeControls'
import { statusToCaeTone } from './caeTokens'
import { ComplexControlCard, ToggleHint } from './ToggleHint'

const EXTENDED_FAULT_PART_MAP: Record<Exclude<DesignPartId, PartId>, PartId> = {
  ccs2_charge_port: 'obc_charger',
  reduction_gearbox: 'pmsm_motor',
  vcu_controller: 'traction_inverter',
  hv_pdu_junction: 'hv_busbar_harness',
  aux_12v_battery: 'dcdc_converter',
  radiator_fan_module: 'cooling_loop',
  battery_thermal_plate: 'battery_pack',
  abs_esp_module: 'brake_system',
  body_safety_cage: 'suspension_struts',
  underbody_skid_plate: 'battery_pack',
  eps_steering_rack: 'suspension_struts',
  adas_tcu_suite: 'bms_controller',
}

function resolveFaultTargetPartId(selectedPartId: DesignPartId | null | undefined): PartId | null {
  if (!selectedPartId) return null
  if (isLegacyPartId(selectedPartId)) return selectedPartId
  return EXTENDED_FAULT_PART_MAP[selectedPartId]
}

interface ScenarioShortcut {
  id: string
  label: string
  detail: string
  hint: string
  presetId: EnvironmentPresetId
  overload: boolean
  focusPartId: DesignPartId
}

const FAULT_SCENARIOS: readonly ScenarioShortcut[] = [
  {
    id: 'heatwave_46',
    label: '46°C Highway Heatwave',
    detail: 'Indian Summer + 45 kW Pack Overload',
    hint: 'Applies 46°C sun plus +45 kW overload to trigger thermal risk.',
    presetId: 'indian_summer_heatwave',
    overload: true,
    focusPartId: 'battery_pack',
  },
  {
    id: 'monsoon_ghat',
    label: 'Monsoon Wet Ghat',
    detail: '55 mm/h rain, μ=0.45 traction & brake heat',
    hint: 'Simulates slick 55 mm/h rain forcing hydraulic brakes to overheat.',
    presetId: 'monsoon_ghat',
    overload: false,
    focusPartId: 'brake_system',
  },
  {
    id: 'subzero_winter',
    label: 'Sub-Zero Cold Soak (-5°C)',
    detail: '3200m snow/ice & cold ESR spike',
    hint: 'Freezes pack at -5°C, spiking internal resistance and HVAC draw.',
    presetId: 'himalayan_winter',
    overload: false,
    focusPartId: 'hvac_heat_pump',
  },
]

const PART_FAULT_ONE_LINERS: Record<PartId, string> = {
  battery_pack: 'Triples Module 04 internal resistance, creating a localized hot-spot.',
  bms_controller: 'Stalls cell balancing and accelerates high-voltage contactor wear.',
  obc_charger: 'Simulates AC/DC rectifier leakage causing standby heating and insulation drop.',
  traction_inverter: 'Drops switching efficiency 8%, rapidly overheating inverter junctions.',
  dcdc_converter: 'Causes 12V bus voltage sag and converter core overheating.',
  hv_busbar_harness: 'Raises splice resistance 3.5x, causing severe I2R cable heating.',
  pmsm_motor: 'Cuts motor efficiency 6% while adding stator heat and shaft vibration.',
  cooling_loop: 'Seizes coolant pump, cutting active liquid cooling flow by 85%.',
  hvac_heat_pump: 'Collapses heat pump efficiency, spiking auxiliary battery draw.',
  brake_system: 'Adds 280 N caliper drag, rapidly heating rotors and wearing pads.',
  suspension_struts: 'Simulates damper seal leak, multiplying rough-road shock fatigue 2.5x.',
  tyres_hubs: 'Simulates low tyre pressure, increasing rolling drag 45% and cutting grip.',
}

const SUBSYSTEM_GROUPS: readonly SubsystemGroup[] = [
  'Energy Storage',
  'Power Electronics',
  'Drivetrain & Thermal',
  'Chassis & Friction',
]

export function FaultLabLeftSwitchesPanel({
  frame,
  catalog,
  envPresets,
  selectedPartId,
  hoveredPartId = null,
  isolatedPartId = null,
  onSelectPart,
  onHoverPart,
  onInspectFaultPart,
  onClearIsolation,
  onTriggerPartFault,
  onToggleLegacyFault,
  onApplyStressScenario,
}: {
  frame: TelemetryFrame | null
  catalog: readonly DesignPartCatalogItem[]
  envPresets: readonly EnvironmentPresetInfo[]
  selectedPartId?: DesignPartId | null
  hoveredPartId?: DesignPartId | null
  isolatedPartId?: DesignPartId | null
  onSelectPart: (partId: PartId) => void
  onHoverPart?: (partId: DesignPartId | null) => void
  onInspectFaultPart?: (partId: DesignPartId) => void
  onClearIsolation?: () => void
  onTriggerPartFault: (partId: PartId, enabled: boolean) => void
  onToggleLegacyFault: (fault: FaultName, enabled: boolean) => void
  onApplyStressScenario: (
    presetId: EnvironmentPresetId,
    config: EnvironmentPresetInfo['config'] | undefined,
    overload: boolean,
  ) => void
}) {
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null)
  const switchRowRefs = useRef<Partial<Record<PartId, HTMLDivElement | null>>>({})
  const focusedFaultPartId = resolveFaultTargetPartId(selectedPartId)
  const hoveredFaultPartId = resolveFaultTargetPartId(hoveredPartId)

  useEffect(() => {
    if (!focusedFaultPartId) return
    const el = switchRowRefs.current[focusedFaultPartId]
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [focusedFaultPartId])

  const parts = frame?.parts ?? []
  const partMap = new Map(parts.map((p) => [p.part_id, p]))
  const activeFaultSet = new Set(frame?.active_faults ?? [])
  const overloadActive = activeFaultSet.has('aggressive_thermal_load')

  const isPartFaultActive = (partId: PartId) =>
    activeFaultSet.has(`${partId}_fault`) ||
    (partId === 'battery_pack' && activeFaultSet.has('hot_cell_mod04')) ||
    (partId === 'cooling_loop' && activeFaultSet.has('coolant_pump_failure'))

  const totalInjectedCount =
    catalog.filter((entry) => isPartFaultActive(entry.part_id)).length + (overloadActive ? 1 : 0)

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Flame}
          title="STRESS PRESETS"
          tone="amber"
          right={
            activeScenarioId !== null ? <CaeStatusBadge label="ARMED" tone="amber" /> : undefined
          }
        />

        <div className="flex flex-col gap-1.5">
          {FAULT_SCENARIOS.map((scen) => {
            const isSelected = activeScenarioId === scen.id
            return (
              <ComplexControlCard
                key={scen.id}
                active={isSelected}
                tone="warn"
                labelPrefix={isSelected ? 'ACTIVE' : undefined}
                hint={scen.hint}
              >
                <button
                  type="button"
                  data-active={isSelected ? 'true' : 'false'}
                  data-tone="amber"
                  onMouseEnter={() => onHoverPart?.(scen.focusPartId)}
                  onMouseLeave={() => onHoverPart?.(null)}
                  onClick={() => {
                    setActiveScenarioId(scen.id)
                    const matched = envPresets.find((p) => p.id === scen.presetId)
                    onApplyStressScenario(scen.presetId, matched?.config, scen.overload)
                    onInspectFaultPart?.(scen.focusPartId)
                  }}
                  className="cae-detent w-full px-2.5 py-1.5 flex-col items-start text-left cursor-pointer"
                >
                  <div className="text-[10px] cae-status font-semibold text-[var(--cae-text-primary)] truncate w-full">
                    {scen.label}
                  </div>
                  <div className="text-[9px] cae-telemetry text-[var(--cae-text-secondary)] mt-0.5 truncate w-full">
                    {scen.detail}
                  </div>
                </button>
              </ComplexControlCard>
            )
          })}
        </div>

        <ComplexControlCard
          active={overloadActive}
          tone="critical"
          labelPrefix={overloadActive ? 'OVERLOAD ON' : undefined}
          hint="Draws continuous 45 kW extra load, rapidly heating cells and busbars."
        >
          <div
            onMouseEnter={() => onHoverPart?.('battery_pack')}
            onMouseLeave={() => onHoverPart?.(null)}
            onClick={() => {
              const next = !overloadActive
              onToggleLegacyFault('aggressive_thermal_load', next)
              if (next) {
                onInspectFaultPart?.('battery_pack')
              } else if (isolatedPartId === 'battery_pack') {
                onClearIsolation?.()
              }
            }}
            className="w-full border rounded-[var(--cae-radius-xs)] px-2.5 py-1.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
            style={{
              backgroundColor: overloadActive ? 'var(--cae-status-fault-bg)' : 'var(--cae-bg-recessed)',
              borderColor: overloadActive
                ? 'var(--cae-status-fault-border)'
                : 'var(--cae-border-hairline)',
            }}
          >
            <div className="min-w-0">
              <div className="text-[10px] cae-status font-semibold text-[var(--cae-text-primary)] truncate">
                +45 kW Pack Overload
              </div>
              <div className="text-[9px] cae-telemetry text-[var(--cae-text-secondary)] truncate">
                P0A7E Sustained HV Load
              </div>
            </div>
            <CaeTactileSwitch
              checked={overloadActive}
              tone="crimson"
              ariaLabel="Toggle +45 kW Pack Overload"
              stopPropagation
              onToggle={() => {
                const next = !overloadActive
                onToggleLegacyFault('aggressive_thermal_load', next)
                if (next) {
                  onInspectFaultPart?.('battery_pack')
                } else if (isolatedPartId === 'battery_pack') {
                  onClearIsolation?.()
                }
              }}
            />
          </div>
        </ComplexControlCard>
      </section>

      <section
        className="divide-y divide-[var(--cae-border-hairline)]"
        onMouseLeave={() => onHoverPart?.(null)}
      >
        <div className="px-3 py-2 bg-[var(--cae-bg-raised)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-secondary)] min-w-0">
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--cae-status-fault)] shrink-0" />
            <span className="truncate">FAULT MATRIX</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <CaeStatusBadge
              label={`${totalInjectedCount} ON`}
              tone={totalInjectedCount > 0 ? 'crimson' : 'muted'}
            />
            {isolatedPartId !== null && onClearIsolation && (
              <button
                type="button"
                data-active="true"
                data-tone="cyan"
                onClick={onClearIsolation}
                className="cae-detent h-5 px-1.5 gap-1 text-[8.5px] cae-status uppercase shrink-0 cursor-pointer"
                title="Exit 3D fault isolation and show entire vehicle"
              >
                <Focus className="h-2.5 w-2.5" />
                <span>SHOW ALL</span>
              </button>
            )}
          </div>
        </div>

        <div className="px-3 py-1 bg-[var(--cae-bg-panel)] grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-[8px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-muted)]">
          <span>SUBSYSTEM / FAULT CHANNEL</span>
          <span>TEMP · SOH · ARM</span>
        </div>

        {SUBSYSTEM_GROUPS.map((group) => {
          const groupEntries = catalog.filter((entry) => entry.subsystem === group)
          const groupActiveCount = groupEntries.filter((entry) => isPartFaultActive(entry.part_id)).length
          return (
            <div key={group} className="flex flex-col">
              <div className="bg-[var(--cae-bg-recessed)] border-b border-[var(--cae-border-subtle)] px-3 py-1 flex items-center justify-between text-[8.5px] cae-status font-semibold uppercase tracking-[0.08em] text-[var(--cae-text-muted)]">
                <span className="truncate">{group}</span>
                <span
                  className="cae-telemetry shrink-0"
                  style={{
                    color:
                      groupActiveCount > 0 ? 'var(--cae-status-fault)' : 'var(--cae-text-muted)',
                  }}
                >
                  {groupActiveCount}/{groupEntries.length} ARMED
                </span>
              </div>
              <div className="divide-y divide-[var(--cae-border-subtle)]">
                {groupEntries.map((entry) => {
                  const live = partMap.get(entry.part_id)
                  const active = isPartFaultActive(entry.part_id)
                  const hasAutoDtc = (live?.dtc_codes.length ?? 0) > 0 && !active
                  const isFocused = focusedFaultPartId === entry.part_id
                  const isHovered = hoveredFaultPartId === entry.part_id
                  const isIso = isolatedPartId === entry.part_id

                  return (
                    <div
                      key={entry.part_id}
                      ref={(el) => {
                        switchRowRefs.current[entry.part_id] = el
                      }}
                      onMouseEnter={() => onHoverPart?.(entry.part_id)}
                      onMouseLeave={() => onHoverPart?.(null)}
                      onClick={() => {
                        onSelectPart(entry.part_id)
                        onInspectFaultPart?.(entry.part_id)
                      }}
                      className={`px-2.5 py-1.5 flex flex-col gap-1 cursor-pointer transition-colors border-l-2 ${
                        active
                          ? 'bg-[var(--cae-status-fault-bg)] border-l-[var(--cae-status-fault)]'
                          : isFocused
                            ? 'bg-[var(--cae-bg-raised)] border-l-[var(--cae-accent-primary)]'
                            : isHovered
                              ? 'bg-[var(--cae-bg-hover)] border-l-[var(--cae-border-active)]'
                              : 'bg-[var(--cae-bg-panel)] hover:bg-[var(--cae-bg-hover)] border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="h-1.5 w-1.5 rounded-[1px] shrink-0"
                              style={{
                                backgroundColor: active
                                  ? 'var(--cae-status-fault)'
                                  : hasAutoDtc
                                    ? 'var(--cae-status-caution)'
                                    : 'var(--cae-border-strong)',
                              }}
                            />
                            <span className="text-[10px] cae-status font-semibold text-[var(--cae-text-primary)] truncate">
                              {entry.fault_label}
                            </span>
                            {active && <CaeStatusBadge label="FAULT" tone="crimson" />}
                            {hasAutoDtc && <CaeStatusBadge label="DTC" tone="amber" />}
                            {isIso && (
                              <Focus className="h-2.5 w-2.5 text-[var(--cae-accent-primary)] shrink-0" />
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[9px] cae-telemetry text-[var(--cae-text-secondary)]">
                            {(live?.temp_c ?? 25).toFixed(0)}°C · {(live?.health_pct ?? 100).toFixed(0)}%
                          </span>
                          <CaeTactileSwitch
                            checked={active}
                            tone="crimson"
                            ariaLabel={`Toggle ${entry.fault_label}`}
                            stopPropagation
                            onToggle={() => {
                              const nextActive = !active
                              onSelectPart(entry.part_id)
                              onTriggerPartFault(entry.part_id, nextActive)
                              if (nextActive) {
                                onInspectFaultPart?.(entry.part_id)
                              } else if (isolatedPartId === entry.part_id) {
                                onClearIsolation?.()
                              }
                            }}
                          />
                        </div>
                      </div>

                      <ToggleHint
                        active={active}
                        tone={active ? 'critical' : 'neutral'}
                        labelPrefix={active ? 'FAULT ON' : undefined}
                        hint={PART_FAULT_ONE_LINERS[entry.part_id]}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}

export function FaultLabRightDiagnosticsPanel({
  frame,
  catalog,
  eventLog,
  highlightRisk = false,
  onInspectFailingPart,
  onHoverPart,
  onRepairAllParts,
}: {
  frame: TelemetryFrame | null
  catalog: readonly DesignPartCatalogItem[]
  eventLog: readonly EventLogEntry[]
  highlightRisk?: boolean
  onInspectFailingPart: (partId: PartId) => void
  onHoverPart?: (partId: PartId | null) => void
  onRepairAllParts: () => void
}) {
  const parts = frame?.parts ?? []
  const dtcAlerts = frame?.active_dtc_alerts ?? []
  const riskScore = frame?.thermal_risk_score ?? 0
  const riskPct = Math.round(riskScore * 100)
  const riskTone = riskScore >= 0.75 ? 'crimson' : riskScore >= 0.4 ? 'amber' : 'cyan'
  const riskColor =
    riskTone === 'crimson'
      ? 'var(--cae-status-fault)'
      : riskTone === 'amber'
        ? 'var(--cae-status-caution)'
        : 'var(--cae-accent-primary)'
  const riskTier = riskScore >= 0.75 ? 'CRITICAL' : riskScore >= 0.4 ? 'ELEVATED' : 'NOMINAL'

  const resolvePartIdForAlert = (alertStr: string): PartId | null => {
    const matchedLive = parts.find((p) => p.dtc_codes.includes(alertStr))
    if (matchedLive !== undefined) return matchedLive.part_id
    const code = alertStr.split(' ')[0]
    const matchedCatalog = catalog.find((c) => c.dtc_alert.startsWith(code))
    return matchedCatalog?.part_id ?? null
  }

  const recentEvents = eventLog.slice(0, 24)

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section
        className={`px-3 py-2.5 flex flex-col gap-2 transition-colors ${
          highlightRisk ? 'bg-[var(--cae-bg-raised)]' : ''
        }`}
      >
        <CaeSectionHeader
          title="THERMAL RISK MODEL"
          right={<CaeStatusBadge label={riskTier} tone={riskTone} />}
        />

        <div className="flex items-baseline justify-between cae-telemetry">
          <span className="text-lg font-semibold text-[var(--cae-text-primary)]">{riskPct}%</span>
          <span className="text-[10px] text-[var(--cae-text-secondary)]">
            VEH HEALTH {(frame?.vehicle_health_score ?? 100).toFixed(1)}%
          </span>
        </div>

        <div className="h-1.5 w-full rounded-[1px] bg-[var(--cae-bg-recessed)] border border-[var(--cae-border-hairline)]">
          <div
            className="h-full transition-all duration-150"
            style={{ width: `${riskPct}%`, backgroundColor: riskColor }}
          />
        </div>

        <ToggleHint
          labelPrefix="AI Risk"
          hint="Forecasts likelihood of thermal threshold breach over the next 120 seconds."
        />
      </section>

      <section
        className="px-3 py-2.5 flex flex-col gap-2"
        onMouseLeave={() => onHoverPart?.(null)}
      >
        <CaeSectionHeader
          icon={AlertTriangle}
          title="ACTIVE DTC FEED"
          tone="crimson"
          right={
            <CaeStatusBadge
              label={`${dtcAlerts.length} ACTIVE`}
              tone={dtcAlerts.length > 0 ? 'crimson' : 'cyan'}
            />
          }
        />

        <div className="flex flex-col gap-1">
          {dtcAlerts.length === 0 ? (
            <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2.5 py-1.5 text-[10px] cae-status text-[var(--cae-status-nominal)]">
              ALL SYSTEMS NOMINAL :: ZERO DTCS
            </div>
          ) : (
            <div className="border border-[var(--cae-status-fault-border)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)]">
              {dtcAlerts.map((alertStr) => {
                const splitIdx = alertStr.indexOf(' ')
                const code = splitIdx > 0 ? alertStr.slice(0, splitIdx) : alertStr
                const desc = splitIdx > 0 ? alertStr.slice(splitIdx + 1) : ''
                const targetPart = resolvePartIdForAlert(alertStr)
                return (
                  <button
                    key={alertStr}
                    type="button"
                    onMouseEnter={() => {
                      if (targetPart !== null) onHoverPart?.(targetPart)
                    }}
                    onMouseLeave={() => onHoverPart?.(null)}
                    onClick={() => {
                      if (targetPart !== null) {
                        onInspectFailingPart(targetPart)
                      }
                    }}
                    className="w-full hover:bg-[var(--cae-bg-hover)] px-2 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 text-[10px] cae-telemetry">
                      <span className="px-1 py-px rounded-[var(--cae-radius-xs)] font-semibold shrink-0 bg-[var(--cae-status-fault)] text-[var(--cae-text-inverse)]">
                        {code}
                      </span>
                      <span className="text-[var(--cae-text-primary)] truncate">{desc}</span>
                    </div>
                    {targetPart !== null && (
                      <span className="text-[8.5px] cae-status uppercase text-[var(--cae-accent-primary)] shrink-0">
                        ISOLATE
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Terminal}
          title="EVENT LOG"
          right={
            <button
              type="button"
              data-active="false"
              data-tone="cyan"
              onClick={onRepairAllParts}
              className="cae-detent h-5 px-1.5 gap-1 text-[8.5px] cae-status uppercase text-[var(--cae-accent-primary)] shrink-0 cursor-pointer"
            >
              <Wrench className="h-2.5 w-2.5" />
              <span>CLEAR ALL</span>
            </button>
          }
        />

        <ToggleHint
          labelPrefix="Clear Faults"
          hint="Resets all injected faults and restores temperatures and health."
        />

        <div className="max-h-56 overflow-y-auto border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)] cae-telemetry text-[9.5px]">
          {recentEvents.length === 0 ? (
            <div className="p-2.5 text-[var(--cae-text-muted)]">
              Awaiting telemetry stream events...
            </div>
          ) : (
            recentEvents.map((ev) => {
              const tone = statusToCaeTone(
                ev.severity === 'critical'
                  ? 'CRITICAL'
                  : ev.severity === 'warn'
                    ? 'ELEVATED'
                    : 'NOMINAL',
              )
              const sevColor =
                tone === 'crimson'
                  ? 'var(--cae-status-fault)'
                  : tone === 'amber'
                    ? 'var(--cae-status-caution)'
                    : 'var(--cae-accent-primary)'
              return (
                <div key={ev.id} className="px-2 py-1.5 flex items-start gap-1.5">
                  <span className="text-[var(--cae-text-muted)] shrink-0">
                    {ev.timestamp_s.toFixed(1)}s
                  </span>
                  <span className="font-semibold shrink-0" style={{ color: sevColor }}>
                    {ev.source}
                  </span>
                  <span className="text-[var(--cae-text-primary)] leading-snug min-w-0 break-words">
                    {ev.message}
                  </span>
                </div>
              )
            })
          )}
        </div>
      </section>
    </div>
  )
}
