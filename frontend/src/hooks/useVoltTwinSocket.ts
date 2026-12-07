import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ViewportEngine } from '../engine/ViewportEngine'
import type {
  ChargerId,
  ConnectionStatus,
  CustomVehicleParams,
  DriveMode,
  EnvironmentPresetId,
  EventLogEntry,
  EventSeverity,
  FaultName,
  HvacMode,
  PartId,
  PartStatus,
  RegenLevel,
  RoadSurfaceId,
  RouteId,
  SpeedMultiplier,
  TelemetryFrame,
  TelemetryHistoryPoint,
  VehiclePresetId,
} from '../types/telemetry'

const DEFAULT_WS_ORIGIN = 'ws://localhost:8000'
const MAX_HISTORY_POINTS = 150
const MAX_PART_TEMP_HISTORY = 64
const MAX_EVENT_LOG_ENTRIES = 40
const UI_FLUSH_INTERVAL_MS = 55

function getWsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL
  const base =
    typeof configured === 'string' && configured.trim().length > 0
      ? configured.trim().replace(/\/+$/, '')
      : DEFAULT_WS_ORIGIN
  return base.endsWith('/ws/telemetry') ? base : `${base}/ws/telemetry`
}

class CircularBuffer<T> {
  private readonly items: Array<T | undefined>
  private head = 0
  private count = 0
  readonly capacity: number

  constructor(capacity: number) {
    this.capacity = Math.max(1, capacity)
    this.items = new Array<T | undefined>(this.capacity)
  }

  push(value: T): void {
    this.items[this.head] = value
    this.head = (this.head + 1) % this.capacity
    if (this.count < this.capacity) {
      this.count += 1
    }
  }

  clear(): void {
    this.items.fill(undefined)
    this.head = 0
    this.count = 0
  }

  toArray(): T[] {
    if (this.count === 0) return []
    const out = new Array<T>(this.count)
    const start = this.count < this.capacity ? 0 : this.head
    for (let i = 0; i < this.count; i++) {
      out[i] = this.items[(start + i) % this.capacity] as T
    }
    return out
  }
}

function isTelemetryFrame(value: unknown): value is TelemetryFrame {
  if (typeof value !== 'object' || value === null) return false
  const obj = value as Record<string, unknown>
  return (
    typeof obj.timestamp === 'number' &&
    typeof obj.speed_kmh === 'number' &&
    typeof obj.pack_voltage_v === 'number' &&
    typeof obj.soc_pct === 'number' &&
    Array.isArray(obj.modules) &&
    obj.modules.length === 16 &&
    Array.isArray(obj.active_faults) &&
    typeof obj.environment === 'object' &&
    obj.environment !== null &&
    Array.isArray(obj.parts) &&
    obj.parts.length === 12 &&
    Array.isArray(obj.active_dtc_alerts) &&
    typeof obj.charging === 'object' &&
    obj.charging !== null
  )
}

export interface ChargingPatch {
  charger_id?: ChargerId
  target_soc_pct?: number
  solar_hours_discount?: boolean
  home_tariff_inr_kwh?: number
  public_dc_tariff_inr_kwh?: number
  active?: boolean
  reset_session?: boolean
  soc_pct?: number
}

export interface EnvironmentPatch {
  ambient_temp_c?: number
  humidity_pct?: number
  wind_speed_kmh?: number
  wind_heading_deg?: number
  road_surface?: RoadSurfaceId
  precipitation_mmh?: number
  altitude_m?: number
  hvac_setpoint_c?: number
  solar_load_wm2?: number
  hvac_mode?: HvacMode
}

export interface VoltTwinCommands {
  play: () => void
  pause: () => void
  reset: () => void
  setSpeedMult: (multiplier: SpeedMultiplier) => void
  setDriveInput: (input: {
    mode?: DriveMode
    throttle?: number
    brake?: number
    grade_pct?: number
  }) => void
  setRegen: (level: RegenLevel) => void
  setCharging: (patch: ChargingPatch) => void
  setPreset: (profileId: VehiclePresetId) => void
  setRoute: (routeId: RouteId) => void
  setAmbient: (ambientTempC: number) => void
  setEnvironment: (patch: EnvironmentPatch) => void
  applyEnvPreset: (presetId: EnvironmentPresetId) => void
  swapPartSpec: (partId: PartId, specId: string) => void
  triggerPartFault: (partId: PartId, enabled?: boolean) => void
  repairPart: (partId: PartId) => void
  repairAllParts: () => void
  toggleFault: (fault: FaultName, enabled?: boolean) => void
  updateCustomParams: (params: Partial<CustomVehicleParams>) => void
  syncPartHistory: (partId: PartId) => void
}

export interface UseVoltTwinSocketResult {
  status: ConnectionStatus
  sessionId: string | null
  latestFrame: TelemetryFrame | null
  history: readonly TelemetryHistoryPoint[]
  partTempHistory: Partial<Record<PartId, number[]>>
  distanceM: number
  eventLog: readonly EventLogEntry[]
  commands: VoltTwinCommands
}

export interface UseVoltTwinSocketOptions {
  activePartId?: PartId
  trackPartHistory?: boolean
}

export function useVoltTwinSocket(
  viewportRef: React.RefObject<ViewportEngine | null>,
  options?: UseVoltTwinSocketOptions,
): UseVoltTwinSocketResult {
  const activePartId = options?.activePartId
  const trackPartHistory = options?.trackPartHistory ?? true

  const [status, setStatus] = useState<ConnectionStatus>('RECONNECTING')
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [latestFrame, setLatestFrame] = useState<TelemetryFrame | null>(null)
  const [history, setHistory] = useState<TelemetryHistoryPoint[]>([])
  const [partTempHistory, setPartTempHistory] = useState<Partial<Record<PartId, number[]>>>({})
  const [distanceM, setDistanceM] = useState<number>(0)
  const [eventLog, setEventLog] = useState<EventLogEntry[]>([])

  const socketRef = useRef<WebSocket | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const historyRingRef = useRef<CircularBuffer<TelemetryHistoryPoint>>(
    new CircularBuffer<TelemetryHistoryPoint>(MAX_HISTORY_POINTS),
  )
  const partTempRingsRef = useRef<Partial<Record<PartId, CircularBuffer<number>>>>({})
  const prevPartStatusRef = useRef<Partial<Record<PartId, PartStatus>>>({})
  const eventLogRef = useRef<EventLogEntry[]>([])
  const eventLogDirtyRef = useRef<boolean>(false)
  const nextEventIdRef = useRef<number>(1)
  const lastUiFlushMsRef = useRef<number>(0)
  const lastTelemetryTimestampRef = useRef<number | null>(null)
  const prevSpeedMpsRef = useRef<number>(0)
  const distanceMRef = useRef<number>(0)
  const prevFaultsRef = useRef<Set<string>>(new Set())
  const prevRiskTierRef = useRef<'nominal' | 'warn' | 'critical'>('nominal')
  const activePartIdRef = useRef<PartId | undefined>(activePartId)
  const trackPartHistoryRef = useRef<boolean>(trackPartHistory)

  const snapshotSelectedPartHistory = useCallback(
    (targetPartId: PartId | undefined): Partial<Record<PartId, number[]>> => {
      if (targetPartId !== undefined) {
        const ring = partTempRingsRef.current[targetPartId]
        return ring ? { [targetPartId]: ring.toArray() } : {}
      }
      const out: Partial<Record<PartId, number[]>> = {}
      for (const pid of Object.keys(partTempRingsRef.current) as PartId[]) {
        const ring = partTempRingsRef.current[pid]
        if (ring) {
          out[pid] = ring.toArray()
        }
      }
      return out
    },
    [],
  )

  useEffect(() => {
    activePartIdRef.current = activePartId
    trackPartHistoryRef.current = trackPartHistory
  }, [activePartId, trackPartHistory])

  const appendEvent = useCallback(
    (timestampS: number, severity: EventSeverity, source: string, message: string) => {
      const entry: EventLogEntry = {
        id: nextEventIdRef.current++,
        timestamp_s: timestampS,
        severity,
        source,
        message,
      }
      const next = [entry, ...eventLogRef.current]
      if (next.length > MAX_EVENT_LOG_ENTRIES) {
        next.length = MAX_EVENT_LOG_ENTRIES
      }
      eventLogRef.current = next
      eventLogDirtyRef.current = true
    },
    [],
  )

  useEffect(() => {
    let disposed = false
    let reconnectTimer: number | null = null
    let attempt = 0

    const connect = () => {
      if (disposed) return
      setStatus('RECONNECTING')

      const ws = new WebSocket(getWsUrl())
      socketRef.current = ws

      ws.onopen = () => {
        if (disposed) {
          ws.close()
          return
        }
        attempt = 0
        setStatus('LIVE')
        appendEvent(
          lastTelemetryTimestampRef.current ?? 0,
          'nominal',
          'LINK',
          'WebSocket telemetry stream synchronized (20 Hz)',
        )
        eventLogDirtyRef.current = false
        setEventLog([...eventLogRef.current])
      }

      ws.onmessage = (event: MessageEvent) => {
        if (disposed || typeof event.data !== 'string') return
        let parsed: unknown
        try {
          parsed = JSON.parse(event.data)
        } catch {
          return
        }
        if (!isTelemetryFrame(parsed)) return

        if (typeof parsed.session_id === 'string' && parsed.session_id.length > 0) {
          if (sessionIdRef.current !== parsed.session_id) {
            sessionIdRef.current = parsed.session_id
            setSessionId(parsed.session_id)
          }
        }

        viewportRef.current?.updateTelemetry(parsed)

        const lastTs = lastTelemetryTimestampRef.current
        const curSpeedMps = parsed.speed_kmh / 3.6
        const isReset = lastTs !== null && parsed.timestamp < lastTs - 0.01
        const isAdvancing = lastTs === null || isReset || parsed.timestamp > lastTs

        if (isReset) {
          distanceMRef.current = 0
          historyRingRef.current.clear()
          for (const pid of Object.keys(partTempRingsRef.current) as PartId[]) {
            partTempRingsRef.current[pid]?.clear()
          }
          prevPartStatusRef.current = {}
        } else if (lastTs !== null && isAdvancing) {
          const dt = parsed.timestamp - lastTs
          if (dt > 0 && dt < 2.0) {
            distanceMRef.current += 0.5 * (prevSpeedMpsRef.current + curSpeedMps) * dt
          }
        }

        const buf = historyRingRef.current
        const partRings = partTempRingsRef.current

        if (isAdvancing) {
          lastTelemetryTimestampRef.current = parsed.timestamp
          prevSpeedMpsRef.current = curSpeedMps

          buf.push({
            timestamp: parsed.timestamp,
            pack_voltage_v: parsed.pack_voltage_v,
            pack_current_a: parsed.pack_current_a,
            motor_power_kw: parsed.motor_power_kw,
            regen_power_kw: parsed.regen_power_kw,
            thermal_risk_score: parsed.thermal_risk_score,
          })

          for (const part of parsed.parts) {
            let ring = partRings[part.part_id]
            if (!ring) {
              ring = new CircularBuffer<number>(MAX_PART_TEMP_HISTORY)
              partRings[part.part_id] = ring
            }
            ring.push(part.temp_c)
          }
        }

        for (const part of parsed.parts) {
          const prevStatus = prevPartStatusRef.current[part.part_id]
          if (
            prevStatus !== part.status &&
            (part.status === 'DEGRADED' || part.status === 'CRITICAL')
          ) {
            appendEvent(
              parsed.timestamp,
              part.status === 'CRITICAL' ? 'critical' : 'warn',
              'PART',
              `${part.name} -> ${part.status} (${part.temp_c.toFixed(1)} C, ${part.health_pct.toFixed(1)}% SoH)`,
            )
          }
          prevPartStatusRef.current[part.part_id] = part.status
        }

        const currentFaults = new Set(parsed.active_faults)
        for (const fault of currentFaults) {
          if (!prevFaultsRef.current.has(fault)) {
            const severity: EventSeverity =
              fault === 'thermal_critical' || fault === 'hot_cell_mod04' ? 'critical' : 'warn'
            appendEvent(parsed.timestamp, severity, 'FAULT', `${fault.toUpperCase()} active`)
          }
        }
        for (const oldFault of prevFaultsRef.current) {
          if (!currentFaults.has(oldFault)) {
            appendEvent(parsed.timestamp, 'nominal', 'FAULT', `${oldFault.toUpperCase()} cleared`)
          }
        }
        prevFaultsRef.current = currentFaults

        const riskTier: 'nominal' | 'warn' | 'critical' =
          parsed.thermal_risk_score >= 0.75
            ? 'critical'
            : parsed.thermal_risk_score >= 0.4
              ? 'warn'
              : 'nominal'
        if (riskTier !== prevRiskTierRef.current) {
          if (riskTier === 'critical') {
            appendEvent(
              parsed.timestamp,
              'critical',
              'ML-RISK',
              `Thermal risk critical (${Math.round(parsed.thermal_risk_score * 100)}%)`,
            )
          } else if (riskTier === 'warn' && prevRiskTierRef.current === 'nominal') {
            appendEvent(
              parsed.timestamp,
              'warn',
              'ML-RISK',
              `Thermal risk elevated (${Math.round(parsed.thermal_risk_score * 100)}%)`,
            )
          } else if (riskTier === 'nominal') {
            appendEvent(parsed.timestamp, 'nominal', 'ML-RISK', 'Thermal risk nominal')
          }
          prevRiskTierRef.current = riskTier
        }

        const nowMs = performance.now()
        if (nowMs - lastUiFlushMsRef.current >= UI_FLUSH_INTERVAL_MS) {
          lastUiFlushMsRef.current = nowMs
          setLatestFrame(parsed)
          if (isAdvancing) {
            setHistory(buf.toArray())
            if (trackPartHistoryRef.current) {
              setPartTempHistory(snapshotSelectedPartHistory(activePartIdRef.current))
            }
            setDistanceM(distanceMRef.current)
          }
          if (eventLogDirtyRef.current) {
            eventLogDirtyRef.current = false
            setEventLog([...eventLogRef.current])
          }
        }
      }

      ws.onclose = () => {
        if (disposed) return
        socketRef.current = null
        setStatus('RECONNECTING')
        const delayMs = Math.min(8000, 400 * 2 ** attempt)
        attempt += 1
        reconnectTimer = window.setTimeout(connect, delayMs)
      }

      ws.onerror = () => {
        ws.close()
      }
    }

    connect()

    return () => {
      disposed = true
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
      }
      if (socketRef.current !== null) {
        const activeSocket = socketRef.current
        socketRef.current = null
        if (activeSocket.readyState === WebSocket.OPEN) {
          activeSocket.close()
        }
      }
    }
  }, [appendEvent, snapshotSelectedPartHistory, viewportRef])

  const sendCommand = useCallback((payload: Record<string, unknown>) => {
    const ws = socketRef.current
    if (ws !== null && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload))
    }
  }, [])

  const commands = useMemo<VoltTwinCommands>(
    () => ({
      play: () => {
        sendCommand({ type: 'play' })
      },
      pause: () => {
        sendCommand({ type: 'pause' })
      },
      reset: () => {
        distanceMRef.current = 0
        historyRingRef.current.clear()
        for (const pid of Object.keys(partTempRingsRef.current) as PartId[]) {
          partTempRingsRef.current[pid]?.clear()
        }
        prevPartStatusRef.current = {}
        lastTelemetryTimestampRef.current = null
        prevSpeedMpsRef.current = 0
        prevFaultsRef.current = new Set()
        prevRiskTierRef.current = 'nominal'
        setDistanceM(0)
        setHistory([])
        setPartTempHistory({})
        sendCommand({ type: 'reset' })
      },
      setSpeedMult: (multiplier) => {
        sendCommand({ type: 'set_speed_mult', speed_multiplier: multiplier })
      },
      setDriveInput: (input) => {
        sendCommand({ type: 'set_drive_input', ...input })
      },
      setRegen: (level) => {
        sendCommand({ type: 'set_regen', regen_level: level })
      },
      setCharging: (patch) => {
        sendCommand({ type: 'set_charging', ...patch })
      },
      setPreset: (profileId) => {
        distanceMRef.current = 0
        historyRingRef.current.clear()
        for (const pid of Object.keys(partTempRingsRef.current) as PartId[]) {
          partTempRingsRef.current[pid]?.clear()
        }
        prevPartStatusRef.current = {}
        lastTelemetryTimestampRef.current = null
        prevSpeedMpsRef.current = 0
        setDistanceM(0)
        setHistory([])
        setPartTempHistory({})
        sendCommand({ type: 'set_preset', profile_id: profileId })
      },
      setRoute: (routeId) => {
        distanceMRef.current = 0
        setDistanceM(0)
        sendCommand({ type: 'set_route', route_id: routeId })
      },
      setAmbient: (ambientTempC) => {
        sendCommand({ type: 'set_ambient', ambient_temp_c: ambientTempC })
      },
      setEnvironment: (patch) => {
        sendCommand({ type: 'set_environment', ...patch })
      },
      applyEnvPreset: (presetId) => {
        sendCommand({ type: 'apply_env_preset', preset_id: presetId })
      },
      swapPartSpec: (partId, specId) => {
        sendCommand({ type: 'swap_part_spec', part_id: partId, spec_id: specId })
      },
      triggerPartFault: (partId, enabled) => {
        sendCommand(
          enabled === undefined
            ? { type: 'trigger_part_fault', part_id: partId }
            : { type: 'trigger_part_fault', part_id: partId, enabled },
        )
      },
      repairPart: (partId) => {
        sendCommand({ type: 'repair_part', part_id: partId })
      },
      repairAllParts: () => {
        sendCommand({ type: 'repair_all_parts' })
      },
      toggleFault: (fault, enabled) => {
        sendCommand(
          enabled === undefined
            ? { type: 'toggle_fault', fault }
            : { type: 'toggle_fault', fault, enabled },
        )
      },
      updateCustomParams: (params) => {
        sendCommand({ type: 'update_custom_params', params })
      },
      syncPartHistory: (partId) => {
        setPartTempHistory(snapshotSelectedPartHistory(partId))
      },
    }),
    [sendCommand, snapshotSelectedPartHistory],
  )

  return {
    status,
    sessionId,
    latestFrame,
    history,
    partTempHistory,
    distanceM,
    eventLog,
    commands,
  }
}
