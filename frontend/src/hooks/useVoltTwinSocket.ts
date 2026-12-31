import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ViewportEngine } from '../engine/ViewportEngine'
import type {
  ChargerId,
  ConnectionStatus,
  CsvParseResponse,
  CustomVehicleParams,
  DesignPartId,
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

function getHttpBase(): string {
  const configuredApi = import.meta.env.VITE_API_URL
  if (typeof configuredApi === 'string' && configuredApi.trim().length > 0) {
    return configuredApi.trim().replace(/\/+$/, '')
  }
  return getWsUrl()
    .replace(/^wss:\/\//, 'https://')
    .replace(/^ws:\/\//, 'http://')
    .replace(/\/ws\/telemetry$/, '')
}

const CSV_HEADER =
  'timestamp,speed_kmh,grade_pct,motor_power_kw,regen_power_kw,torque_nm,motor_rpm,pack_voltage_v,pack_current_a,soc_pct,remaining_range_km,thermal_risk_score,vehicle_health_score,max_mod_temp_c,inv_temp_c,motor_temp_c,brake_temp_c,ccs2_pin_temp_c,ambient_temp_c,is_charging,charging_grid_kw,active_faults'

function escapeCsvCell(raw: string): string {
  if (raw.includes(',') || raw.includes('"') || raw.includes('\n')) {
    return `"${raw.replace(/"/g, '""')}"`
  }
  return raw
}

function formatTelemetryCsvRow(frame: TelemetryFrame): string {
  const maxModTemp = frame.modules.reduce(
    (mx, m) => (m.temp_c > mx ? m.temp_c : mx),
    frame.modules[0]?.temp_c ?? frame.environment.ambient_temp_c,
  )
  const partsList =
    frame.all_parts && frame.all_parts.length > 0 ? frame.all_parts : frame.parts
  const byId = new Map(partsList.map((p) => [p.part_id, p]))
  const invTemp = byId.get('traction_inverter')?.temp_c ?? frame.environment.ambient_temp_c
  const motorTemp = byId.get('pmsm_motor')?.temp_c ?? frame.environment.ambient_temp_c
  const brakeTemp = byId.get('brake_system')?.temp_c ?? frame.environment.ambient_temp_c
  const ccs2PinTemp =
    byId.get('ccs2_charge_port')?.metrics.pin_temp_c ??
    byId.get('ccs2_charge_port')?.temp_c ??
    frame.charging.ccs2_pin_temp_c ??
    frame.environment.ambient_temp_c
  const faultsField = escapeCsvCell(frame.active_faults.join(';'))
  return [
    frame.timestamp.toFixed(2),
    frame.speed_kmh.toFixed(2),
    frame.grade_pct.toFixed(2),
    frame.motor_power_kw.toFixed(3),
    frame.regen_power_kw.toFixed(3),
    frame.torque_nm.toFixed(2),
    frame.motor_rpm.toFixed(1),
    frame.pack_voltage_v.toFixed(2),
    frame.pack_current_a.toFixed(2),
    frame.soc_pct.toFixed(3),
    frame.remaining_range_km.toFixed(2),
    frame.thermal_risk_score.toFixed(4),
    frame.vehicle_health_score.toFixed(2),
    maxModTemp.toFixed(2),
    invTemp.toFixed(2),
    motorTemp.toFixed(2),
    brakeTemp.toFixed(2),
    ccs2PinTemp.toFixed(2),
    frame.environment.ambient_temp_c.toFixed(2),
    frame.charging.is_charging ? '1' : '0',
    frame.charging.grid_power_kw.toFixed(3),
    faultsField,
  ].join(',')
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
    (!('all_parts' in obj) ||
      obj.all_parts === undefined ||
      (Array.isArray(obj.all_parts) && obj.all_parts.length === 24)) &&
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

export interface CsvSessionState {
  recording: boolean
  recordedCount: number
  replaying: boolean
  replayPaused: boolean
  replayFilename: string | null
  replayIndex: number
  replayTotal: number
  replayDurationS: number
  replayError: string | null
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
  syncPartHistory: (partId: DesignPartId) => void
  startCsvRecording: () => void
  stopAndDownloadCsv: () => void
  loadCsvReplay: (filename: string, csvText: string) => Promise<void>
  toggleCsvReplayPause: () => void
  seekCsvReplay: (index: number) => void
  stopCsvReplay: () => void
}

export interface UseVoltTwinSocketResult {
  status: ConnectionStatus
  sessionId: string | null
  latestFrame: TelemetryFrame | null
  history: readonly TelemetryHistoryPoint[]
  partTempHistory: Partial<Record<DesignPartId, number[]>>
  distanceM: number
  eventLog: readonly EventLogEntry[]
  csvState: CsvSessionState
  commands: VoltTwinCommands
}

export interface UseVoltTwinSocketOptions {
  activePartId?: DesignPartId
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
  const [partTempHistory, setPartTempHistory] = useState<
    Partial<Record<DesignPartId, number[]>>
  >({})
  const [distanceM, setDistanceM] = useState<number>(0)
  const [eventLog, setEventLog] = useState<EventLogEntry[]>([])
  const [csvState, setCsvState] = useState<CsvSessionState>({
    recording: false,
    recordedCount: 0,
    replaying: false,
    replayPaused: false,
    replayFilename: null,
    replayIndex: 0,
    replayTotal: 0,
    replayDurationS: 0,
    replayError: null,
  })

  const socketRef = useRef<WebSocket | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const historyRingRef = useRef<CircularBuffer<TelemetryHistoryPoint>>(
    new CircularBuffer<TelemetryHistoryPoint>(MAX_HISTORY_POINTS),
  )
  const partTempRingsRef = useRef<Partial<Record<DesignPartId, CircularBuffer<number>>>>({})
  const prevPartStatusRef = useRef<Partial<Record<DesignPartId, PartStatus>>>({})
  const eventLogRef = useRef<EventLogEntry[]>([])
  const eventLogDirtyRef = useRef<boolean>(false)
  const nextEventIdRef = useRef<number>(1)
  const lastUiFlushMsRef = useRef<number>(0)
  const lastTelemetryTimestampRef = useRef<number | null>(null)
  const prevSpeedMpsRef = useRef<number>(0)
  const distanceMRef = useRef<number>(0)
  const prevFaultsRef = useRef<Set<string>>(new Set())
  const prevRiskTierRef = useRef<'nominal' | 'warn' | 'critical'>('nominal')
  const activePartIdRef = useRef<DesignPartId | undefined>(activePartId)
  const trackPartHistoryRef = useRef<boolean>(trackPartHistory)
  const lastBackendArchKeyRef = useRef<string | null>(null)
  const recordingCsvRef = useRef<boolean>(false)
  const recordedCsvRowsRef = useRef<string[]>([])
  const replayingCsvRef = useRef<boolean>(false)
  const replayFramesRef = useRef<TelemetryFrame[]>([])
  const replayCursorRef = useRef<number>(0)

  const snapshotSelectedPartHistory = useCallback(
    (targetPartId: DesignPartId | undefined): Partial<Record<DesignPartId, number[]>> => {
      if (targetPartId !== undefined) {
        const ring = partTempRingsRef.current[targetPartId]
        return ring ? { [targetPartId]: ring.toArray() } : {}
      }
      const out: Partial<Record<DesignPartId, number[]>> = {}
      for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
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

  const consumeTelemetryFrame = useCallback(
    (parsed: TelemetryFrame, forceFlush = false) => {
      if (parsed.visual_architecture) {
        const va = parsed.visual_architecture
        const archKey = `${va.body_archetype}|${va.wheelbase_mm}|${va.track_width_mm}|${va.ground_clearance_mm}|${va.roof_height_mm}|${va.front_fascia_style}|${va.wheel_spoke_style}|${va.paint_finish_preset}|${va.aero_package}`
        if (lastBackendArchKeyRef.current !== archKey) {
          lastBackendArchKeyRef.current = archKey
          viewportRef.current?.setVisualArchitecture(va, true)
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
        for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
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
      const partsList =
        parsed.all_parts && parsed.all_parts.length > 0 ? parsed.all_parts : parsed.parts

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

        for (const part of partsList) {
          let ring = partRings[part.part_id]
          if (!ring) {
            ring = new CircularBuffer<number>(MAX_PART_TEMP_HISTORY)
            partRings[part.part_id] = ring
          }
          ring.push(part.temp_c)
        }
      }

      for (const part of partsList) {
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
      if (forceFlush || nowMs - lastUiFlushMsRef.current >= UI_FLUSH_INTERVAL_MS) {
        lastUiFlushMsRef.current = nowMs
        setLatestFrame(parsed)
        if (isAdvancing || forceFlush) {
          setHistory(buf.toArray())
          if (trackPartHistoryRef.current) {
            setPartTempHistory(snapshotSelectedPartHistory(activePartIdRef.current))
          }
          setDistanceM(distanceMRef.current)
        }
        if (eventLogDirtyRef.current || forceFlush) {
          eventLogDirtyRef.current = false
          setEventLog([...eventLogRef.current])
        }
      }
    },
    [appendEvent, snapshotSelectedPartHistory, viewportRef],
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

        if (recordingCsvRef.current) {
          recordedCsvRowsRef.current.push(formatTelemetryCsvRow(parsed))
          const count = recordedCsvRowsRef.current.length
          if (count % 4 === 0 || count === 1) {
            setCsvState((prev) =>
              prev.recording && prev.recordedCount !== count
                ? { ...prev, recordedCount: count }
                : prev,
            )
          }
        }

        if (replayingCsvRef.current) {
          return
        }

        consumeTelemetryFrame(parsed, false)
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
  }, [appendEvent, consumeTelemetryFrame])

  useEffect(() => {
    if (!csvState.replaying || csvState.replayPaused) return
    const timer = window.setInterval(() => {
      const frames = replayFramesRef.current
      if (frames.length === 0) return
      const nextIdx = replayCursorRef.current + 1
      if (nextIdx >= frames.length) {
        setCsvState((prev) => ({
          ...prev,
          replayPaused: true,
          replayIndex: Math.max(frames.length - 1, 0),
        }))
        return
      }
      replayCursorRef.current = nextIdx
      const frame = frames[nextIdx]
      if (frame) {
        consumeTelemetryFrame(frame, true)
      }
      setCsvState((prev) => ({ ...prev, replayIndex: nextIdx }))
    }, 50)
    return () => {
      window.clearInterval(timer)
    }
  }, [csvState.replaying, csvState.replayPaused, consumeTelemetryFrame])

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
        for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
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
        for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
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
      startCsvRecording: () => {
        recordedCsvRowsRef.current = []
        recordingCsvRef.current = true
        setCsvState((prev) => ({
          ...prev,
          recording: true,
          recordedCount: 0,
          replayError: null,
        }))
        appendEvent(
          lastTelemetryTimestampRef.current ?? 0,
          'nominal',
          'CSV',
          'Started 20 Hz software telemetry CSV capture',
        )
        eventLogDirtyRef.current = false
        setEventLog([...eventLogRef.current])
      },
      stopAndDownloadCsv: () => {
        recordingCsvRef.current = false
        const rows = [...recordedCsvRowsRef.current]
        recordedCsvRowsRef.current = []
        setCsvState((prev) => ({ ...prev, recording: false, recordedCount: 0 }))
        if (rows.length === 0) return
        const csvBody = `${CSV_HEADER}\n${rows.join('\n')}\n`
        const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `volttwin_trip_${Math.floor(Date.now() / 1000)}.csv`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        appendEvent(
          lastTelemetryTimestampRef.current ?? 0,
          'nominal',
          'CSV',
          `Exported ${rows.length} telemetry rows to CSV`,
        )
        eventLogDirtyRef.current = false
        setEventLog([...eventLogRef.current])
      },
      loadCsvReplay: async (filename, csvText) => {
        setCsvState((prev) => ({ ...prev, replayError: null }))
        const res = await fetch(`${getHttpBase()}/api/telemetry/csv/parse`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ csv_text: csvText }),
        })
        if (!res.ok) {
          let detail = `CSV parse error (${res.status})`
          try {
            const errJson = (await res.json()) as { detail?: unknown }
            if (typeof errJson.detail === 'string') {
              detail = errJson.detail
            }
          } catch {
            // keep default status text
          }
          setCsvState((prev) => ({ ...prev, replayError: detail }))
          throw new Error(detail)
        }
        const parsed = (await res.json()) as CsvParseResponse
        if (parsed.frames.length === 0) {
          const msg = 'CSV file contained 0 valid telemetry frames'
          setCsvState((prev) => ({ ...prev, replayError: msg }))
          throw new Error(msg)
        }
        recordingCsvRef.current = false
        recordedCsvRowsRef.current = []
        replayingCsvRef.current = true
        replayFramesRef.current = parsed.frames
        replayCursorRef.current = 0
        distanceMRef.current = 0
        historyRingRef.current.clear()
        for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
          partTempRingsRef.current[pid]?.clear()
        }
        prevPartStatusRef.current = {}
        lastTelemetryTimestampRef.current = null
        prevSpeedMpsRef.current = 0
        consumeTelemetryFrame(parsed.frames[0], true)
        setCsvState({
          recording: false,
          recordedCount: 0,
          replaying: true,
          replayPaused: false,
          replayFilename: filename,
          replayIndex: 0,
          replayTotal: parsed.frames.length,
          replayDurationS: parsed.duration_s,
          replayError: null,
        })
        appendEvent(
          parsed.frames[0].timestamp,
          'nominal',
          'REPLAY',
          `Loaded ${filename} (${parsed.frame_count} frames, ${parsed.duration_s.toFixed(1)}s)`,
        )
        eventLogDirtyRef.current = false
        setEventLog([...eventLogRef.current])
      },
      toggleCsvReplayPause: () => {
        setCsvState((prev) => {
          if (!prev.replaying) return prev
          const atEnd = replayCursorRef.current >= replayFramesRef.current.length - 1
          if (prev.replayPaused && atEnd && replayFramesRef.current.length > 0) {
            replayCursorRef.current = 0
            historyRingRef.current.clear()
            for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
              partTempRingsRef.current[pid]?.clear()
            }
            lastTelemetryTimestampRef.current = null
            distanceMRef.current = 0
            consumeTelemetryFrame(replayFramesRef.current[0], true)
            return { ...prev, replayPaused: false, replayIndex: 0 }
          }
          return { ...prev, replayPaused: !prev.replayPaused }
        })
      },
      seekCsvReplay: (index) => {
        const frames = replayFramesRef.current
        if (!replayingCsvRef.current || frames.length === 0) return
        const clamped = Math.max(0, Math.min(index, frames.length - 1))
        replayCursorRef.current = clamped
        historyRingRef.current.clear()
        for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
          partTempRingsRef.current[pid]?.clear()
        }
        prevPartStatusRef.current = {}
        lastTelemetryTimestampRef.current = null
        distanceMRef.current = 0
        const startWin = Math.max(0, clamped - MAX_HISTORY_POINTS + 1)
        for (let i = startWin; i <= clamped; i++) {
          const f = frames[i]
          if (f) {
            consumeTelemetryFrame(f, i === clamped)
          }
        }
        setCsvState((prev) => ({ ...prev, replayIndex: clamped }))
      },
      stopCsvReplay: () => {
        replayingCsvRef.current = false
        replayFramesRef.current = []
        replayCursorRef.current = 0
        historyRingRef.current.clear()
        for (const pid of Object.keys(partTempRingsRef.current) as DesignPartId[]) {
          partTempRingsRef.current[pid]?.clear()
        }
        prevPartStatusRef.current = {}
        lastTelemetryTimestampRef.current = null
        prevSpeedMpsRef.current = 0
        distanceMRef.current = 0
        setDistanceM(0)
        setHistory([])
        setPartTempHistory({})
        setCsvState((prev) => ({
          ...prev,
          replaying: false,
          replayPaused: false,
          replayFilename: null,
          replayIndex: 0,
          replayTotal: 0,
          replayDurationS: 0,
          replayError: null,
        }))
        appendEvent(0, 'nominal', 'REPLAY', 'Stopped CSV replay; resumed live 20 Hz telemetry')
        eventLogDirtyRef.current = false
        setEventLog([...eventLogRef.current])
      },
    }),
    [appendEvent, consumeTelemetryFrame, sendCommand, snapshotSelectedPartHistory],
  )

  return {
    status,
    sessionId,
    latestFrame,
    history,
    partTempHistory,
    distanceM,
    eventLog,
    csvState,
    commands,
  }
}
