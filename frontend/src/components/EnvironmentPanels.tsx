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
  { id: 'gravel_rough', label: 'Gravel', hint: 'Loose aggregate boosts rolling drag and accelerates suspension damper fatigue.' },
  { id: 'snow_ice', label: 'Snow/Ice', hint: 'Very low friction caps regen early to prevent wheel lockup.' },
]

const HVAC_HINT_OPTIONS: readonly SegmentedHintOption[] = [
  { id: 'off', label: 'OFF', hint: 'Cabin climate disabled; zero compressor draw from high-voltage battery.' },
  { id: 'eco', label: 'ECO', hint: 'Reduces compressor power by 45% to preserve driving range.' },
  { id: 'comfort', label: 'COMFORT', hint: 'Full cabin cooling/heating maintains setpoint while drawing extra HV power.' },
  { id: 'defrost', label: 'DEFROST', hint: 'Maximum blower and heater power clears windshield, spiking auxiliary draw.' },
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
    <aside className="w-[280px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-4 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#8B949E]">
            CLIMATE SCENARIO PRESETS
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
            {envPresets.length}
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          {envPresets.map((preset) => {
            const active = presetsMatch(envState, preset.config)
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset.id, preset.config)}
                className={`border p-3 text-left transition-colors flex flex-col gap-2 ${
                  active
                    ? 'border-[#38BDF8] bg-[#171C24]'
                    : 'border-[#222933] bg-[#0B0E11] hover:border-[#38BDF8]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-[#E6EDF3]">
                    {preset.label}
                  </span>
                  {active && (
                    <span className="text-[9px] font-mono uppercase text-[#38BDF8]">ACTIVE</span>
                  )}
                </div>

                <p className="text-[10px] font-mono leading-relaxed text-[#8B949E]">
                  {preset.description}
                </p>

                <div className="grid grid-cols-3 gap-1 pt-1 border-t border-[#171C24] text-[9px] font-mono tabular-nums text-[#8B949E]">
                  <span>{preset.config.ambient_temp_c.toFixed(0)}°C AMB</span>
                  <span>{preset.config.wind_speed_kmh.toFixed(0)} km/h</span>
                  <span>{preset.config.altitude_m.toFixed(0)}m ALT</span>
                </div>

                <ToggleHint
                  active={active}
                  labelPrefix={active ? 'ACTIVE' : 'EFFECT'}
                  hint={PRESET_ONE_LINERS[preset.id]}
                  className="mt-1"
                />
              </button>
            )
          })}
        </div>
      </section>
    </aside>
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
  const windMps = (envState.wind_speed_kmh / 3.6) * Math.cos((envState.wind_heading_deg * Math.PI) / 180)
  const relSpeedMps = Math.max(0, refSpeedMps + windMps)
  const aeroRatio = (rho * relSpeedMps * relSpeedMps) / (1.184 * refSpeedMps * refSpeedMps)
  const aeroDeltaPct = (aeroRatio - 1) * 100
  const muVal = env?.friction_mu ?? 0.92
  const hvacKw = env?.hvac_power_kw ?? 0

  return (
    <aside className="w-[340px] shrink-0 h-full overflow-y-auto bg-[#0B0E11] p-5 space-y-4">
      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <Wind className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>ATMOSPHERIC BOUNDARY</span>
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
            {rho.toFixed(3)} kg/m³
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-[#8B949E] flex items-center gap-1">
                <Thermometer className="h-3 w-3 text-[#38BDF8]" />
                AMBIENT TEMP
              </span>
              <span className="tabular-nums text-[#E6EDF3] font-semibold">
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
              className="w-full accent-[#38BDF8]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#8B949E]">HUMIDITY</span>
                <span className="tabular-nums text-[#E6EDF3] font-semibold">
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
                className="w-full accent-[#38BDF8]"
              />
            </label>

            <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#8B949E] flex items-center gap-1">
                  <Mountain className="h-3 w-3 text-[#38BDF8]" />
                  ALTITUDE
                </span>
                <span className="tabular-nums text-[#E6EDF3] font-semibold">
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
                className="w-full accent-[#38BDF8]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#8B949E]">WIND SPEED</span>
                <span className="tabular-nums text-[#38BDF8] font-semibold">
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
                className="w-full accent-[#38BDF8]"
              />
            </label>

            <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#8B949E]">WIND HDG</span>
                <span className="tabular-nums text-[#E6EDF3]">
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
                className="w-full accent-[#38BDF8]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#8B949E] flex items-center gap-1">
                  <Sun className="h-3 w-3 text-[#F59E0B]" />
                  SOLAR
                </span>
                <span className="tabular-nums text-[#E6EDF3]">
                  {envState.solar_load_wm2.toFixed(0)} W/m²
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1200}
                step={50}
                value={envState.solar_load_wm2}
                onChange={(e) => onUpdateEnv({ solar_load_wm2: Number(e.target.value) })}
                className="w-full accent-[#38BDF8]"
              />
            </label>

            <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#8B949E]">RAIN</span>
                <span className="tabular-nums text-[#E6EDF3]">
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
                className="w-full accent-[#38BDF8]"
              />
            </label>
          </div>
        </div>

        <ToggleHint
          labelPrefix="Atmosphere"
          hint="Altitude thins air; wind and solar load alter drag and AC draw."
        />
      </section>

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
            <CloudRain className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>ROAD SURFACE & CABIN HVAC</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {surfaces.map((surf) => {
            const active = envState.road_surface === surf.id
            return (
              <button
                key={surf.id}
                type="button"
                onClick={() => onUpdateEnv({ road_surface: surf.id })}
                className={`border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? 'border-[#38BDF8] bg-[#171C24]'
                    : 'border-[#222933] bg-[#0B0E11] hover:bg-[#171C24]'
                }`}
              >
                <div className="text-[11px] font-mono font-semibold text-[#E6EDF3]">
                  {surf.label}
                </div>
                <div className="text-[9px] font-mono tabular-nums text-[#8B949E] mt-0.5">
                  μ={surf.friction_mu.toFixed(2)} | Crr x{surf.rolling_mult.toFixed(2)}
                </div>
              </button>
            )
          })}
        </div>

        <SegmentedHintStrip options={SURFACE_HINT_OPTIONS} activeId={envState.road_surface} />

        <label className="border border-[#222933] bg-[#0B0E11] p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <span className="text-[#8B949E]">CABIN HVAC SETPOINT</span>
            <span className="tabular-nums text-[#E6EDF3] font-semibold">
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
            className="w-full accent-[#38BDF8]"
          />
        </label>

        <div className="grid grid-cols-4 border border-[#222933] bg-[#0B0E11] p-0.5 gap-0.5">
          {hvacModes.map((modeOpt) => {
            const active = envState.hvac_mode === modeOpt.id
            return (
              <button
                key={modeOpt.id}
                type="button"
                onClick={() => onUpdateEnv({ hvac_mode: modeOpt.id })}
                className={`py-1.5 text-[10px] font-mono uppercase border transition-colors ${
                  active
                    ? 'border-[#38BDF8] bg-[#171C24] text-[#38BDF8]'
                    : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                {modeOpt.label.replace('MAX ', '')}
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

      <section className="border border-[#222933] bg-[#12161C] p-4 flex flex-col gap-3">
        <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E]">
          ENVIRONMENTAL IMPACT SUMMARY
        </span>

        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
          <div className="bg-[#171C24] border border-[#222933] p-2">
            <div className="text-[9px] text-[#8B949E]">AERO DRAG</div>
            <div
              className="text-xs font-semibold mt-0.5"
              style={{ color: aeroDeltaPct > 10 ? '#F59E0B' : '#38BDF8' }}
            >
              {aeroDeltaPct >= 0 ? '+' : ''}
              {aeroDeltaPct.toFixed(0)}%
            </div>
          </div>
          <div className="bg-[#171C24] border border-[#222933] p-2">
            <div className="text-[9px] text-[#8B949E]">TRACTION μ</div>
            <div
              className="text-xs font-semibold mt-0.5"
              style={{ color: muVal < 0.5 ? '#EF4444' : '#E6EDF3' }}
            >
              {muVal.toFixed(2)}
            </div>
          </div>
          <div className="bg-[#171C24] border border-[#222933] p-2">
            <div className="text-[9px] text-[#8B949E]">HVAC DRAW</div>
            <div className="text-xs font-semibold text-[#38BDF8] mt-0.5">
              {hvacKw.toFixed(2)} kW
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {envParts.map((part) => {
            const stressPct = Math.round(part.stress_pct)
            const barColor =
              part.status === 'CRITICAL'
                ? '#EF4444'
                : part.status === 'DEGRADED' || part.status === 'ELEVATED'
                  ? '#F59E0B'
                  : '#38BDF8'
            return (
              <button
                key={part.part_id}
                type="button"
                onClick={() => onInspectPart(part.part_id)}
                className="border border-[#222933] bg-[#171C24] hover:border-[#38BDF8] p-2 flex flex-col gap-1.5 text-left transition-colors"
              >
                <div className="text-[10px] font-mono text-[#E6EDF3] truncate">{part.name}</div>
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#8B949E]">
                  <span>{part.temp_c.toFixed(1)}°C</span>
                  <span>{part.health_pct.toFixed(1)}%</span>
                </div>
                <div className="h-1.5 w-full bg-[#0B0E11] border border-[#222933]">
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
    </aside>
  )
}
