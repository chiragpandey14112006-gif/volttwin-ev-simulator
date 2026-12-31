import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Flame, ShieldAlert, Terminal, Wrench } from 'lucide-react'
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
}

const FAULT_SCENARIOS: readonly ScenarioShortcut[] = [
  {
    id: 'heatwave_46',
    label: '46°C Highway Heatwave',
    detail: 'Indian Summer + 45 kW HV Pack Thermal Overload',
    hint: 'Applies 46°C sun plus +45 kW overload to trigger thermal risk.',
    presetId: 'indian_summer_heatwave',
    overload: true,
  },
  {
    id: 'monsoon_ghat',
    label: 'Monsoon Wet Ghat',
    detail: '55 mm/h rain, μ=0.45 traction & brake heat',
    hint: 'Simulates slick 55 mm/h rain forcing hydraulic brakes to overheat.',
    presetId: 'monsoon_ghat',
    overload: false,
  },
  {
    id: 'subzero_winter',
    label: 'Sub-Zero Cold Soak (-5°C)',
    detail: '3200m altitude snow/ice & cold ESR spike',
    hint: 'Freezes pack at -5°C, spiking internal resistance and HVAC draw.',
    presetId: 'himalayan_winter',
    overload: false,
  },
]

const PART_FAULT_ONE_LINERS: Record<PartId, string> = {
  battery_pack: 'Triples Module 04 internal resistance, creating a localized hot-spot.',
  bms_controller: 'Stalls cell balancing and accelerates high-voltage contactor contact wear.',
  obc_charger: 'Simulates AC/DC rectifier leakage causing standby heating and insulation drop.',
  traction_inverter: 'Drops switching efficiency 8%, rapidly overheating inverter semiconductor junctions.',
  dcdc_converter: 'Causes 12V bus voltage sag and converter core overheating.',
  hv_busbar_harness: 'Raises splice resistance 3.5x, causing severe I2R cable heating.',
  pmsm_motor: 'Cuts motor efficiency 6% while adding stator heat and shaft vibration.',
  cooling_loop: 'Seizes coolant pump, cutting active liquid cooling flow by 85%.',
  hvac_heat_pump: 'Collapses heat pump efficiency, spiking auxiliary battery power draw.',
  brake_system: 'Adds 280 N caliper drag, rapidly heating rotors and wearing pads.',
  suspension_struts: 'Simulates damper seal leak, multiplying rough-road shock fatigue by 2.5x.',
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
  onSelectPart,
  onTriggerPartFault,
  onToggleLegacyFault,
  onApplyStressScenario,
}: {
  frame: TelemetryFrame | null
  catalog: readonly DesignPartCatalogItem[]
  envPresets: readonly EnvironmentPresetInfo[]
  selectedPartId?: DesignPartId | null
  onSelectPart: (partId: PartId) => void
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

  return (
    <aside className="w-[280px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
          <Flame className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>STRESS PRESETS & OVERLOAD</span>
        </div>

        <div className="flex flex-col gap-2">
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
                  onClick={() => {
                    setActiveScenarioId(scen.id)
                    const matched = envPresets.find((p) => p.id === scen.presetId)
                    onApplyStressScenario(scen.presetId, matched?.config, scen.overload)
                  }}
                  className={`w-full border p-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[#F59E0B] bg-[#171C24]'
                      : 'border-[#222933] bg-[#0B0E11] hover:border-[#F59E0B]'
                  }`}
                >
                  <div className="text-[11px] font-mono font-semibold text-[#E6EDF3]">{scen.label}</div>
                  <div className="text-[9px] font-mono text-[#8B949E] mt-0.5">{scen.detail}</div>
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
          <button
            type="button"
            role="switch"
            aria-checked={overloadActive}
            onClick={() => onToggleLegacyFault('aggressive_thermal_load', !overloadActive)}
            className="w-full border bg-[#171C24] p-2.5 flex items-center justify-between text-left transition-colors"
            style={{ borderColor: overloadActive ? '#EF4444' : '#222933' }}
          >
            <div className="min-w-0 pr-2">
              <div className="text-[11px] font-mono font-semibold text-[#E6EDF3]">
                +45 kW Pack Overload
              </div>
              <div className="text-[9px] font-mono text-[#8B949E]">P0A7E Sustained HV Load</div>
            </div>
            <div
              className="h-4 w-8 shrink-0 border p-0.5 flex items-center"
              style={{
                borderColor: overloadActive ? '#EF4444' : '#222933',
                backgroundColor: '#0B0E11',
                justifyContent: overloadActive ? 'flex-end' : 'flex-start',
              }}
            >
              <span
                className="h-2.5 w-3"
                style={{ backgroundColor: overloadActive ? '#EF4444' : '#8B949E' }}
              />
            </div>
          </button>
        </ComplexControlCard>
      </section>

      <section className="border border-[#222933] bg-[#12161C] divide-y divide-[#222933]">
        <div className="px-3 py-2.5 flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          <ShieldAlert className="h-3.5 w-3.5 text-[#EF4444]" />
          <span>PER-PART FAULT SWITCHES</span>
        </div>

        {SUBSYSTEM_GROUPS.map((group) => {
          const groupEntries = catalog.filter((entry) => entry.subsystem === group)
          return (
            <div key={group} className="flex flex-col">
              <div className="bg-[#171C24] px-3 py-1.5 text-[9px] font-mono uppercase tracking-widest text-[#8B949E]">
                {group}
              </div>
              <div className="divide-y divide-[#171C24]">
                {groupEntries.map((entry) => {
                  const live = partMap.get(entry.part_id)
                  const active =
                    activeFaultSet.has(`${entry.part_id}_fault`) ||
                    (entry.part_id === 'battery_pack' && activeFaultSet.has('hot_cell_mod04')) ||
                    (entry.part_id === 'cooling_loop' && activeFaultSet.has('coolant_pump_failure'))
                  const hasAutoDtc = (live?.dtc_codes.length ?? 0) > 0 && !active
                  const isFocused = focusedFaultPartId === entry.part_id
                  return (
                    <div
                      key={entry.part_id}
                      ref={(el) => {
                        switchRowRefs.current[entry.part_id] = el
                      }}
                      onClick={() => onSelectPart(entry.part_id)}
                      className={`px-3 py-2.5 flex flex-col gap-1.5 cursor-pointer transition-colors border-l-2 ${
                        isFocused
                          ? 'bg-[#171C24] border-[#38BDF8]'
                          : 'border-transparent hover:bg-[#171C24]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11px] font-mono text-[#E6EDF3] truncate">
                              {entry.fault_label}
                            </span>
                            {hasAutoDtc && (
                              <span className="shrink-0 px-1 py-0.5 border border-[#F59E0B] bg-[#0B0E11] text-[8px] font-mono uppercase tracking-[0.06em] text-[#F59E0B]">
                                AUTO DTC
                              </span>
                            )}
                          </div>
                          <div className="text-[9px] font-mono tabular-nums text-[#8B949E] mt-0.5">
                            {(live?.temp_c ?? 25).toFixed(1)}°C | {(live?.health_pct ?? 100).toFixed(1)}%
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={active}
                          onClick={(e) => {
                            e.stopPropagation()
                            onSelectPart(entry.part_id)
                            onTriggerPartFault(entry.part_id, !active)
                          }}
                          className="h-4 w-8 shrink-0 border p-0.5 flex items-center"
                          style={{
                            borderColor: active ? '#EF4444' : '#222933',
                            backgroundColor: '#0B0E11',
                            justifyContent: active ? 'flex-end' : 'flex-start',
                          }}
                        >
                          <span
                            className="h-2.5 w-3"
                            style={{ backgroundColor: active ? '#EF4444' : '#8B949E' }}
                          />
                        </button>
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
    </aside>
  )
}

export function FaultLabRightDiagnosticsPanel({
  frame,
  catalog,
  eventLog,
  highlightRisk = false,
  onInspectFailingPart,
  onRepairAllParts,
}: {
  frame: TelemetryFrame | null
  catalog: readonly DesignPartCatalogItem[]
  eventLog: readonly EventLogEntry[]
  highlightRisk?: boolean
  onInspectFailingPart: (partId: PartId) => void
  onRepairAllParts: () => void
}) {
  const parts = frame?.parts ?? []
  const dtcAlerts = frame?.active_dtc_alerts ?? []
  const riskScore = frame?.thermal_risk_score ?? 0
  const riskPct = Math.round(riskScore * 100)
  const riskColor = riskScore >= 0.75 ? '#EF4444' : riskScore >= 0.4 ? '#F59E0B' : '#38BDF8'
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
    <aside className="w-[340px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
      <section
        className={`border bg-[#12161C] p-4 flex flex-col gap-3 transition-colors ${
          highlightRisk ? 'border-[#38BDF8] bg-[#141D26]' : 'border-[#222933]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E] truncate">
              XGBOOST THERMAL RISK MODEL
            </span>
            {highlightRisk && (
              <span className="shrink-0 border border-[#38BDF8] bg-[#10202B] px-1.5 py-px text-[8px] font-mono font-semibold uppercase text-[#38BDF8]">
                FOCUS
              </span>
            )}
          </div>
          <span
            className="border px-2 py-0.5 text-[10px] font-mono font-semibold shrink-0"
            style={{ borderColor: riskColor, color: riskColor, backgroundColor: '#0B0E11' }}
          >
            {riskTier}
          </span>
        </div>

        <div className="flex items-baseline justify-between font-mono tabular-nums">
          <span className="text-2xl font-semibold text-[#E6EDF3]">{riskPct}%</span>
          <span className="text-[11px] text-[#8B949E]">
            VEH HEALTH {(frame?.vehicle_health_score ?? 100).toFixed(1)}%
          </span>
        </div>

        <div className="h-2.5 w-full bg-[#0B0E11] border border-[#222933]">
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

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <AlertTriangle className="h-3.5 w-3.5 text-[#EF4444]" />
            <span>ACTIVE DTC ALERT FEED</span>
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#E6EDF3]">
            {dtcAlerts.length} ACTIVE
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {dtcAlerts.length === 0 ? (
            <div className="border border-[#222933] bg-[#0B0E11] p-3 text-[11px] font-mono text-[#38BDF8]">
              ALL SYSTEMS NOMINAL :: ZERO ACTIVE DTCS
            </div>
          ) : (
            dtcAlerts.map((alertStr) => {
              const splitIdx = alertStr.indexOf(' ')
              const code = splitIdx > 0 ? alertStr.slice(0, splitIdx) : alertStr
              const desc = splitIdx > 0 ? alertStr.slice(splitIdx + 1) : ''
              const targetPart = resolvePartIdForAlert(alertStr)
              return (
                <button
                  key={alertStr}
                  type="button"
                  onClick={() => {
                    if (targetPart !== null) {
                      onInspectFailingPart(targetPart)
                    }
                  }}
                  className="border border-[#EF4444] bg-[#0B0E11] hover:bg-[#171C24] p-2.5 flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 text-[11px] font-mono">
                    <span className="px-1.5 py-0.5 font-semibold shrink-0 bg-[#EF4444] text-[#0B0E11]">
                      {code}
                    </span>
                    <span className="text-[#E6EDF3] truncate">{desc}</span>
                  </div>
                  {targetPart !== null && (
                    <span className="text-[9px] font-mono uppercase text-[#38BDF8] shrink-0">
                      INSPECT -&gt;
                    </span>
                  )}
                </button>
              )
            })
          )}
        </div>
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <Terminal className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>DIAGNOSTIC EVENT LOG</span>
          </div>
          <button
            type="button"
            onClick={onRepairAllParts}
            className="flex items-center gap-1 border border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8] px-2 py-1 text-[10px] font-mono uppercase text-[#38BDF8]"
          >
            <Wrench className="h-3 w-3" />
            <span>CLEAR FAULTS</span>
          </button>
        </div>

        <ToggleHint
          labelPrefix="Clear Faults"
          hint="Resets all injected faults and restores temperatures and health."
        />

        <div className="max-h-60 overflow-y-auto border border-[#222933] bg-[#0B0E11] divide-y divide-[#171C24] font-mono text-[10px]">
          {recentEvents.length === 0 ? (
            <div className="p-3 text-[#8B949E]">Awaiting telemetry stream events...</div>
          ) : (
            recentEvents.map((ev) => {
              const sevColor =
                ev.severity === 'critical'
                  ? '#EF4444'
                  : ev.severity === 'warn'
                    ? '#F59E0B'
                    : '#38BDF8'
              return (
                <div key={ev.id} className="px-2.5 py-2 flex items-start gap-2">
                  <span className="tabular-nums text-[#8B949E] shrink-0">
                    {ev.timestamp_s.toFixed(1)}s
                  </span>
                  <span className="font-semibold shrink-0" style={{ color: sevColor }}>
                    {ev.source}
                  </span>
                  <span className="text-[#E6EDF3] leading-snug">{ev.message}</span>
                </div>
              )
            })
          )}
        </div>
      </section>
    </aside>
  )
}
