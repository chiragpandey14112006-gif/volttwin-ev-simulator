import { CloudRain, Mountain, Sun, Thermometer, Wind } from 'lucide-react'
import type { EnvironmentPatch } from '../hooks/useVoltTwinSocket'
import type {
  EnvironmentOptionsResponse,
  EnvironmentPresetId,
  EnvironmentPresetInfo,
  HvacMode,
  PartId,
  RoadSurfaceId,
  TelemetryFrame,
} from '../types/telemetry'
import { CaeSectionHeader, CaeStatusBadge } from './CaeControls'
import { statusToCaeColor } from './caeTokens'
import { SegmentedHintStrip, type SegmentedHintOption, ToggleHint } from './ToggleHint'

const PRESET_ONE_LINERS: Record<EnvironmentPresetId, string> = {
  nominal_city: 'Mild 25°C dry road baseline with light Eco cabin cooling.',
  indian_summer_heatwave: '46°C air and sun force heavy AC draw and battery heat.',
  monsoon_ghat: 'Heavy rain slashes tyre grip, capping regen and heating brake discs.',
  himalayan_winter: 'Sub-zero air spikes cell resistance; thin air reduces cooling efficiency.',
  rough_highway_headwind: '35 km/h headwind increases aero drag; gravel spikes suspension fatigue.',
}

const SURFACE_HINT_OPTIONS: readonly SegmentedHintOption[] = [
  { id: 'dry_asphalt', label: 'Dry', hint: 'Maximum tyre grip enables full motor launch and regenerative braking.' },
  { id: 'wet_monsoon', label: 'Wet', hint: 'Water film halves grip and increases rolling drag and brake blend.' },
  { id: 'gravel_rough', label: 'Gravel', hint: 'Loose aggregate boosts rolling drag and accelerates suspension fatigue.' },
  { id: 'snow_ice', label: 'Snow/Ice', hint: 'Very low friction caps regen early to prevent wheel lockup.' },
]

const HVAC_HINT_OPTIONS: readonly SegmentedHintOption[] = [
  { id: 'off', label: 'OFF', hint: 'Cabin climate disabled; zero compressor draw from high-voltage battery.' },
  { id: 'eco', label: 'ECO', hint: 'Reduces compressor power by 45% to preserve driving range.' },
  { id: 'comfort', label: 'COMFORT', hint: 'Full cabin cooling/heating maintains setpoint while drawing extra HV power.' },
  { id: 'defrost', label: 'DEFROST', hint: 'Maximum blower and heater power clears windshield, spiking aux draw.' },
]

const FALLBACK_SURFACES: ReadonlyArray<{
  id: RoadSurfaceId
  label: string
  friction_mu: number
  rolling_mult: number
  roughness_index: number
}> = [
  { id: 'dry_asphalt', label: 'Dry Asphalt', friction_mu: 0.92, rolling_mult: 1.0, roughness_index: 0.12 },
  { id: 'wet_monsoon', label: 'Wet Monsoon', friction_mu: 0.45, rolling_mult: 1.2, roughness_index: 0.22 },
  { id: 'gravel_rough', label: 'Rough Gravel', friction_mu: 0.55, rolling_mult: 1.48, roughness_index: 0.78 },
  { id: 'snow_ice', label: 'Snow / Ice', friction_mu: 0.26, rolling_mult: 1.35, roughness_index: 0.45 },
]

const FALLBACK_HVAC: ReadonlyArray<{ id: HvacMode; label: string }> = [
  { id: 'off', label: 'OFF' },
  { id: 'eco', label: 'ECO' },
  { id: 'comfort', label: 'COMFORT' },
  { id: 'defrost', label: 'DEFROST' },
]

const ENV_WATCH_PARTS: readonly PartId[] = [
  'cooling_loop',
  'hvac_heat_pump',
  'suspension_struts',
  'tyres_hubs',
]

function presetsMatch(
  env: Required<EnvironmentPatch>,
  cfg: EnvironmentPresetInfo['config'],
): boolean {
  return (
    Math.abs(env.ambient_temp_c - cfg.ambient_temp_c) < 0.5 &&
    Math.abs(env.humidity_pct - cfg.humidity_pct) < 1 &&
    Math.abs(env.wind_speed_kmh - cfg.wind_speed_kmh) < 1 &&
    Math.abs(env.wind_heading_deg - cfg.wind_heading_deg) < 1 &&
    env.road_surface === cfg.road_surface &&
    Math.abs(env.precipitation_mmh - cfg.precipitation_mmh) < 0.5 &&
    Math.abs(env.altitude_m - cfg.altitude_m) < 25 &&
    Math.abs(env.hvac_setpoint_c - cfg.hvac_setpoint_c) < 0.5 &&
    Math.abs(env.solar_load_wm2 - cfg.solar_load_wm2) < 10 &&
    env.hvac_mode === cfg.hvac_mode
  )
}

export function EnvironmentLeftPresetsPanel({
  envState,
  envPresets,
  onApplyPreset,
}: {
  envState: Required<EnvironmentPatch>
  envPresets: readonly EnvironmentPresetInfo[]
  onApplyPreset: (presetId: EnvironmentPresetId, config: EnvironmentPresetInfo['config']) => void
}) {
  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          title="CLIMATE PRESETS"
          right={
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-accent-primary)] shrink-0">
              {envPresets.length}
            </span>
          }
        />

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] divide-y divide-[var(--cae-border-hairline)] bg-[var(--cae-bg-recessed)]">
          {envPresets.map((preset) => {
            const active = presetsMatch(envState, preset.config)
            return (
              <button
                key={preset.id}
                type="button"
                data-active={active ? 'true' : 'false'}
                data-tone="cyan"
                onClick={() => onApplyPreset(preset.id, preset.config)}
                className={`w-full px-2.5 py-2 flex flex-col items-stretch text-left gap-1.5 border-l-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--cae-bg-raised)] border-l-[var(--cae-accent-primary)]'
                    : 'bg-transparent hover:bg-[var(--cae-bg-hover)] border-l-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[11px] cae-status font-semibold text-[var(--cae-text-primary)] truncate">
                    {preset.label}
                  </span>
                  {active && <CaeStatusBadge label="ACTIVE" tone="cyan" />}
                </div>

                <p className="text-[9.5px] leading-snug text-[var(--cae-text-secondary)]">
                  {preset.description}
                </p>

                <div className="grid grid-cols-3 divide-x divide-[var(--cae-border-subtle)] pt-1 border-t border-[var(--cae-border-subtle)] text-[8.5px] cae-telemetry text-[var(--cae-text-muted)]">
                  <span className="pr-1.5 truncate">{preset.config.ambient_temp_c.toFixed(0)}°C AMB</span>
                  <span className="px-1.5 truncate">{preset.config.wind_speed_kmh.toFixed(0)} km/h</span>
                  <span className="pl-1.5 truncate">{preset.config.altitude_m.toFixed(0)} m ALT</span>
                </div>

                <ToggleHint
                  active={active}
                  labelPrefix={active ? 'ACTIVE' : 'EFFECT'}
                  hint={PRESET_ONE_LINERS[preset.id]}
                  className="mt-0.5"
                />
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}

export function EnvironmentRightControlsPanel({
  frame,
  envState,
  envOptions,
  onUpdateEnv,
  onInspectPart,
}: {
  frame: TelemetryFrame | null
  envState: Required<EnvironmentPatch>
  envOptions: EnvironmentOptionsResponse | null
  onUpdateEnv: (patch: EnvironmentPatch) => void
  onInspectPart: (partId: PartId) => void
}) {
  const surfaces = envOptions?.road_surfaces ?? FALLBACK_SURFACES
  const hvacModes = envOptions?.hvac_modes ?? FALLBACK_HVAC
  const env = frame?.environment
  const envParts = frame?.parts.filter((p) => ENV_WATCH_PARTS.includes(p.part_id)) ?? []

  const rho = env?.air_density_kgm3 ?? 1.184
  const refSpeedMps = Math.max((frame?.speed_kmh ?? 60) / 3.6, 16.67)
  const windMps =
    (envState.wind_speed_kmh / 3.6) * Math.cos((envState.wind_heading_deg * Math.PI) / 180)
  const relSpeedMps = Math.max(0, refSpeedMps + windMps)
  const aeroRatio = (rho * relSpeedMps * relSpeedMps) / (1.184 * refSpeedMps * refSpeedMps)
  const aeroDeltaPct = (aeroRatio - 1) * 100
  const muVal = env?.friction_mu ?? 0.92
  const hvacKw = env?.hvac_power_kw ?? 0

  return (
    <div className="divide-y divide-[var(--cae-border-hairline)]">
      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader
          icon={Wind}
          title="ATMOSPHERIC BOUNDARY"
          right={
            <span className="text-[9.5px] cae-telemetry text-[var(--cae-accent-primary)] shrink-0">
              {rho.toFixed(3)} kg/m³
            </span>
          }
        />

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)]">
          <label className="px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
            <div className="flex items-center justify-between gap-2 text-[9px] cae-status">
              <span className="text-[var(--cae-text-secondary)] flex items-center gap-1 min-w-0 truncate">
                <Thermometer className="h-3 w-3 text-[var(--cae-accent-primary)] shrink-0" />
                <span className="truncate">AMBIENT TEMP</span>
              </span>
              <span className="cae-telemetry text-[var(--cae-text-primary)] font-semibold shrink-0">
                {envState.ambient_temp_c.toFixed(0)} °C
              </span>
            </div>
            <input
              type="range"
              min={-10}
              max={50}
              step={1}
              value={Math.min(50, Math.max(-10, envState.ambient_temp_c))}
              onChange={(e) => onUpdateEnv({ ambient_temp_c: Number(e.target.value) })}
              className="cae-slider w-full"
            />
          </label>

          <div className="grid grid-cols-2 divide-x divide-[var(--cae-border-subtle)]">
            <label className="px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
              <div className="flex items-center justify-between text-[9px] cae-status">
                <span className="text-[var(--cae-text-secondary)]">HUMID</span>
                <span className="cae-telemetry text-[var(--cae-text-primary)] font-semibold">
                  {envState.humidity_pct.toFixed(0)}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={1}
                value={Math.min(100, Math.max(10, envState.humidity_pct))}
                onChange={(e) => onUpdateEnv({ humidity_pct: Number(e.target.value) })}
                className="cae-slider w-full"
              />
            </label>

            <label className="px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
              <div className="flex items-center justify-between text-[9px] cae-status">
                <span className="text-[var(--cae-text-secondary)] flex items-center gap-0.5">
                  <Mountain className="h-2.5 w-2.5 text-[var(--cae-accent-primary)]" />
                  ALT
                </span>
                <span className="cae-telemetry text-[var(--cae-text-primary)] font-semibold">
                  {envState.altitude_m.toFixed(0)} m
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={4500}
                step={100}
                value={Math.min(4500, Math.max(0, envState.altitude_m))}
                onChange={(e) => onUpdateEnv({ altitude_m: Number(e.target.value) })}
                className="cae-slider w-full"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 divide-x divide-[var(--cae-border-subtle)]">
            <label className="px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
              <div className="flex items-center justify-between text-[9px] cae-status">
                <span className="text-[var(--cae-text-secondary)]">WIND</span>
                <span className="cae-telemetry text-[var(--cae-accent-primary)] font-semibold">
                  {envState.wind_speed_kmh.toFixed(0)} km/h
                </span>
              </div>
              <input
                type="range"
                min={-60}
                max={90}
                step={1}
                value={envState.wind_speed_kmh}
                onChange={(e) => onUpdateEnv({ wind_speed_kmh: Number(e.target.value) })}
                className="cae-slider w-full"
              />
            </label>

            <label className="px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
              <div className="flex items-center justify-between text-[9px] cae-status">
                <span className="text-[var(--cae-text-secondary)]">HDG</span>
                <span className="cae-telemetry text-[var(--cae-text-primary)]">
                  {envState.wind_heading_deg.toFixed(0)}°
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={15}
                value={envState.wind_heading_deg}
                onChange={(e) => onUpdateEnv({ wind_heading_deg: Number(e.target.value) })}
                className="cae-slider w-full"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 divide-x divide-[var(--cae-border-subtle)]">
            <label className="px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
              <div className="flex items-center justify-between text-[9px] cae-status">
                <span className="text-[var(--cae-text-secondary)] flex items-center gap-0.5">
                  <Sun className="h-2.5 w-2.5 text-[var(--cae-status-caution)]" />
                  SOLAR
                </span>
                <span className="cae-telemetry text-[var(--cae-text-primary)]">
                  {envState.solar_load_wm2.toFixed(0)} W
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1200}
                step={50}
                value={envState.solar_load_wm2}
                onChange={(e) => onUpdateEnv({ solar_load_wm2: Number(e.target.value) })}
                className="cae-slider w-full"
              />
            </label>

            <label className="px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
              <div className="flex items-center justify-between text-[9px] cae-status">
                <span className="text-[var(--cae-text-secondary)]">RAIN</span>
                <span className="cae-telemetry text-[var(--cae-text-primary)]">
                  {envState.precipitation_mmh.toFixed(0)} mm/h
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={150}
                step={5}
                value={envState.precipitation_mmh}
                onChange={(e) => onUpdateEnv({ precipitation_mmh: Number(e.target.value) })}
                className="cae-slider w-full"
              />
            </label>
          </div>
        </div>

        <ToggleHint
          labelPrefix="Atmosphere"
          hint="Altitude thins air; wind and solar load alter drag and AC draw."
        />
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader icon={CloudRain} title="SURFACE & CABIN HVAC" />

        <div className="grid grid-cols-2 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
          {surfaces.map((surf) => {
            const active = envState.road_surface === surf.id
            return (
              <button
                key={surf.id}
                type="button"
                data-active={active ? 'true' : 'false'}
                data-tone="cyan"
                onClick={() => onUpdateEnv({ road_surface: surf.id })}
                className="cae-detent cae-detent-segment px-2 py-1.5 flex-col items-start text-left cursor-pointer"
              >
                <div className="text-[10px] cae-status font-semibold text-[var(--cae-text-primary)] truncate w-full">
                  {surf.label}
                </div>
                <div className="text-[8.5px] cae-telemetry text-[var(--cae-text-muted)] mt-0.5">
                  μ={surf.friction_mu.toFixed(2)} · Crr x{surf.rolling_mult.toFixed(2)}
                </div>
              </button>
            )
          })}
        </div>

        <SegmentedHintStrip options={SURFACE_HINT_OPTIONS} activeId={envState.road_surface} />

        <label className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] px-2.5 py-2 flex flex-col gap-1.5 cursor-pointer">
          <div className="flex items-center justify-between text-[9px] cae-status">
            <span className="text-[var(--cae-text-secondary)]">HVAC SETPOINT</span>
            <span className="cae-telemetry text-[var(--cae-text-primary)] font-semibold">
              {envState.hvac_setpoint_c.toFixed(0)} °C
            </span>
          </div>
          <input
            type="range"
            min={16}
            max={28}
            step={1}
            value={envState.hvac_setpoint_c}
            onChange={(e) => onUpdateEnv({ hvac_setpoint_c: Number(e.target.value) })}
            className="cae-slider w-full"
          />
        </label>

        <div className="grid grid-cols-4 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] p-[2px] gap-[2px]">
          {hvacModes.map((modeOpt) => {
            const active = envState.hvac_mode === modeOpt.id
            const shortLabel = modeOpt.label.replace('MAX ', '').slice(0, 7)
            return (
              <button
                key={modeOpt.id}
                type="button"
                data-active={active ? 'true' : 'false'}
                data-tone="cyan"
                title={modeOpt.label}
                onClick={() => onUpdateEnv({ hvac_mode: modeOpt.id })}
                className="cae-detent cae-detent-segment h-6 px-1 text-[8.5px] cae-status uppercase truncate cursor-pointer"
              >
                {shortLabel}
              </button>
            )
          })}
        </div>

        <SegmentedHintStrip
          options={HVAC_HINT_OPTIONS}
          activeId={envState.hvac_mode}
          alwaysShowActive={envState.hvac_mode !== 'off'}
        />
      </section>

      <section className="px-3 py-2.5 flex flex-col gap-2">
        <CaeSectionHeader title="ENVIRONMENT IMPACT" />

        <div className="grid grid-cols-3 border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-x divide-[var(--cae-border-subtle)] cae-telemetry">
          <div className="px-2 py-1.5 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">AERO DRAG</div>
            <div
              className="text-[11px] font-semibold mt-0.5 truncate"
              style={{
                color: aeroDeltaPct > 10 ? 'var(--cae-status-caution)' : 'var(--cae-accent-primary)',
              }}
            >
              {aeroDeltaPct >= 0 ? '+' : ''}
              {aeroDeltaPct.toFixed(0)}%
            </div>
          </div>
          <div className="px-2 py-1.5 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">GRIP μ</div>
            <div
              className="text-[11px] font-semibold mt-0.5 truncate"
              style={{
                color: muVal < 0.5 ? 'var(--cae-status-fault)' : 'var(--cae-text-primary)',
              }}
            >
              {muVal.toFixed(2)}
            </div>
          </div>
          <div className="px-2 py-1.5 min-w-0">
            <div className="text-[8px] cae-status text-[var(--cae-text-muted)] truncate">HVAC</div>
            <div className="text-[11px] font-semibold text-[var(--cae-accent-primary)] mt-0.5 truncate">
              {hvacKw.toFixed(2)} kW
            </div>
          </div>
        </div>

        <div className="border border-[var(--cae-border-hairline)] rounded-[var(--cae-radius-xs)] bg-[var(--cae-bg-recessed)] divide-y divide-[var(--cae-border-subtle)]">
          {envParts.map((part) => {
            const stressPct = Math.round(part.stress_pct)
            const barColor = statusToCaeColor(part.status)
            return (
              <button
                key={part.part_id}
                type="button"
                onClick={() => onInspectPart(part.part_id)}
                className="w-full px-2.5 py-1.5 flex flex-col gap-1 text-left hover:bg-[var(--cae-bg-hover)] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="cae-status font-medium text-[var(--cae-text-primary)] truncate">
                    {part.name}
                  </span>
                  <div className="flex items-center gap-2 shrink-0 cae-telemetry text-[9.5px] text-[var(--cae-text-secondary)]">
                    <span>{part.temp_c.toFixed(1)}°C</span>
                    <span className="font-semibold text-[var(--cae-text-primary)]">
                      {part.health_pct.toFixed(0)}%
                    </span>
                  </div>
                </div>
                <div className="h-[2px] w-full rounded-[1px] bg-[var(--cae-bg-panel)] overflow-hidden">
                  <div
                    className="h-full"
                    style={{ width: `${stressPct}%`, backgroundColor: barColor }}
                  />
                </div>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
