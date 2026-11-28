from collections import deque
from collections.abc import Mapping
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from app.physics.battery import lfp_cell_ocv
from app.physics.routes import RouteId, sample_route
from app.physics.simulator import DriveMode, FIXED_DT_S

FEATURE_NAMES: tuple[str, ...] = (
    "pack_temp_max_c",
    "pack_temp_mean_c",
    "ambient_temp_c",
    "temp_above_ambient_c",
    "pack_dt_dt_c_per_min",
    "max_mod_dt_dt_c_per_min",
    "delta_t_spread_c",
    "voltage_sag_ratio_ohm",
    "mod_sag_spread_ohm",
    "pack_current_a",
    "pack_power_kw",
    "current_rms_10s_a",
    "speed_kmh",
    "soc_pct",
    "remaining_energy_kwh",
    "rolling_wh_per_km",
    "naive_range_km",
    "grade_pct",
    "upcoming_grade_delta_pct",
    "upcoming_grade_mean_pct",
    "upcoming_grade_mean_2km_pct",
    "upcoming_grade_abs_2km_pct",
    "vehicle_mass_kg",
)

LOOKAHEAD_SHORT_M: tuple[float, ...] = (100.0, 250.0, 500.0)
LOOKAHEAD_LONG_M: tuple[float, ...] = (400.0, 800.0, 1200.0, 1600.0, 2000.0)


def _as_float(value: object) -> float:
    if isinstance(value, (int, float)):
        return float(value)
    raise TypeError(f"Expected numeric telemetry value, got {type(value).__name__}")


@dataclass(frozen=True, slots=True)
class BufferSample:
    timestamp_s: float
    mean_temp_c: float
    max_temp_c: float
    delta_t_spread_c: float
    wh_step: float
    km_step: float
    pack_current_a: float
    pack_power_kw: float
    speed_kmh: float
    grade_pct: float
    soc_pct: float


class TelemetryRingBuffer:
    """O(1) causal rolling-window feature extractor shared by training and online ML inference."""

    def __init__(self, maxlen: int = 400) -> None:
        self._buffer: deque[BufferSample] = deque(maxlen=maxlen)
        self._i2_window: deque[float] = deque(maxlen=200)
        self._sum_wh: float = 0.0
        self._sum_km: float = 0.0
        self._sum_i2_10s: float = 0.0
        self._last_sag_ratio_ohm: float = 0.18
        self._last_mod_sag_spread_ohm: float = 0.0

    def clear(self) -> None:
        self._buffer.clear()
        self._i2_window.clear()
        self._sum_wh = 0.0
        self._sum_km = 0.0
        self._sum_i2_10s = 0.0
        self._last_sag_ratio_ohm = 0.18
        self._last_mod_sag_spread_ohm = 0.0

    @property
    def is_empty(self) -> bool:
        return len(self._buffer) == 0

    def push_frame(
        self,
        telemetry: Mapping[str, object],
        *,
        nominal_voltage_v: float,
    ) -> BufferSample:
        """Append one 20 Hz telemetry frame in O(1) time without running route lookahead."""
        modules = telemetry["modules"]
        assert isinstance(modules, list)

        temps = [_as_float(m["temp_c"]) for m in modules]
        volts = [_as_float(m["voltage_v"]) for m in modules]
        temps_sorted = sorted(temps)
        n_mods = len(temps_sorted)
        if n_mods % 2 == 1:
            median_temp_c = temps_sorted[n_mods // 2]
        else:
            median_temp_c = 0.5 * (temps_sorted[n_mods // 2 - 1] + temps_sorted[n_mods // 2])

        mean_temp_c = sum(temps) / n_mods
        max_temp_c = max(temps)
        delta_t_spread_c = max_temp_c - median_temp_c

        timestamp_s = _as_float(telemetry["timestamp"])
        speed_kmh = _as_float(telemetry["speed_kmh"])
        speed_mps = speed_kmh / 3.6
        grade_pct = _as_float(telemetry["grade_pct"])
        pack_voltage_v = _as_float(telemetry["pack_voltage_v"])
        pack_current_a = _as_float(telemetry["pack_current_a"])
        soc_pct = _as_float(telemetry["soc_pct"])
        pack_power_w = pack_voltage_v * pack_current_a

        wh_step = pack_power_w * FIXED_DT_S / 3600.0
        km_step = speed_mps * FIXED_DT_S / 1000.0

        if len(self._buffer) == self._buffer.maxlen:
            evicted = self._buffer[0]
            self._sum_wh -= evicted.wh_step
            self._sum_km -= evicted.km_step

        sample = BufferSample(
            timestamp_s=timestamp_s,
            mean_temp_c=mean_temp_c,
            max_temp_c=max_temp_c,
            delta_t_spread_c=delta_t_spread_c,
            wh_step=wh_step,
            km_step=km_step,
            pack_current_a=pack_current_a,
            pack_power_kw=pack_power_w / 1000.0,
            speed_kmh=speed_kmh,
            grade_pct=grade_pct,
            soc_pct=soc_pct,
        )
        self._buffer.append(sample)
        self._sum_wh += wh_step
        self._sum_km += km_step

        i2 = pack_current_a ** 2
        if len(self._i2_window) == self._i2_window.maxlen:
            self._sum_i2_10s -= self._i2_window[0]
        self._i2_window.append(i2)
        self._sum_i2_10s += i2

        soc = min(max(soc_pct / 100.0, 0.0), 1.0)
        v_oc_pack = nominal_voltage_v * (lfp_cell_ocv(soc) / lfp_cell_ocv(0.5))

        if abs(pack_current_a) >= 5.0:
            sag = (v_oc_pack - pack_voltage_v) / pack_current_a
            self._last_sag_ratio_ohm = min(max(sag, 0.0), 1.5)

        if abs(pack_current_a) >= 2.0:
            mod_spread = (max(volts) - min(volts)) / abs(pack_current_a)
            self._last_mod_sag_spread_ohm = min(max(mod_spread, 0.0), 0.5)

        return sample

    def extract_vector(
        self,
        *,
        pack_capacity_kwh: float,
        ambient_temp_c: float,
        vehicle_mass_kg: float,
        route_id: RouteId,
        mode: DriveMode,
        distance_m: float,
    ) -> NDArray[np.float32]:
        """Extract a (1, 23) float32 feature vector from current causal ring buffer state."""
        latest = self._buffer[-1]
        n_buf = len(self._buffer)

        pack_dt_dt = 0.0
        max_mod_dt_dt = 0.0
        if n_buf >= 10:
            ref_idx = max(0, n_buf - 200)
            ref = self._buffer[ref_idx]
            dt_span_s = latest.timestamp_s - ref.timestamp_s
            if dt_span_s >= 0.4:
                pack_dt_dt = (latest.mean_temp_c - ref.mean_temp_c) / (dt_span_s / 60.0)
                max_mod_dt_dt = (latest.max_temp_c - ref.max_temp_c) / (dt_span_s / 60.0)

        current_rms_10s = (max(self._sum_i2_10s, 0.0) / len(self._i2_window)) ** 0.5

        if self._sum_km >= 0.02:
            rolling_wh_per_km = min(max(self._sum_wh / self._sum_km, -200.0), 600.0)
        else:
            rolling_wh_per_km = 145.0 * (vehicle_mass_kg / 1480.0)

        if mode == "route":
            short_grades = [
                sample_route(route_id, latest.timestamp_s, distance_m + offset_m).grade_pct
                for offset_m in LOOKAHEAD_SHORT_M
            ]
            long_grades = [
                sample_route(route_id, latest.timestamp_s, distance_m + offset_m).grade_pct
                for offset_m in LOOKAHEAD_LONG_M
            ]
            upcoming_grade_mean = sum(short_grades) / len(short_grades)
            upcoming_grade_delta = upcoming_grade_mean - latest.grade_pct
            upcoming_grade_mean_2km = sum(long_grades) / len(long_grades)
            upcoming_grade_abs_2km = sum(abs(g) for g in long_grades) / len(long_grades)
        else:
            upcoming_grade_mean = latest.grade_pct
            upcoming_grade_delta = 0.0
            upcoming_grade_mean_2km = latest.grade_pct
            upcoming_grade_abs_2km = abs(latest.grade_pct)

        soc = min(max(latest.soc_pct / 100.0, 0.0), 1.0)
        remaining_energy_kwh = soc * pack_capacity_kwh
        clamped_wh_per_km = min(max(rolling_wh_per_km, 95.0), 380.0)
        naive_range_km = min(max((remaining_energy_kwh * 1000.0) / clamped_wh_per_km, 0.0), 500.0)

        return np.array(
            [[
                latest.max_temp_c,
                latest.mean_temp_c,
                ambient_temp_c,
                latest.mean_temp_c - ambient_temp_c,
                pack_dt_dt,
                max_mod_dt_dt,
                latest.delta_t_spread_c,
                self._last_sag_ratio_ohm,
                self._last_mod_sag_spread_ohm,
                latest.pack_current_a,
                latest.pack_power_kw,
                current_rms_10s,
                latest.speed_kmh,
                latest.soc_pct,
                remaining_energy_kwh,
                rolling_wh_per_km,
                naive_range_km,
                latest.grade_pct,
                upcoming_grade_delta,
                upcoming_grade_mean,
                upcoming_grade_mean_2km,
                upcoming_grade_abs_2km,
                vehicle_mass_kg,
            ]],
            dtype=np.float32,
        )

    def push_and_extract(
        self,
        telemetry: Mapping[str, object],
        *,
        nominal_voltage_v: float,
        pack_capacity_kwh: float,
        ambient_temp_c: float,
        vehicle_mass_kg: float,
        route_id: RouteId,
        mode: DriveMode,
        distance_m: float,
    ) -> NDArray[np.float32]:
        """Append one frame and immediately return the updated (1, 23) float32 feature row."""
        self.push_frame(telemetry, nominal_voltage_v=nominal_voltage_v)
        return self.extract_vector(
            pack_capacity_kwh=pack_capacity_kwh,
            ambient_temp_c=ambient_temp_c,
            vehicle_mass_kg=vehicle_mass_kg,
            route_id=route_id,
            mode=mode,
            distance_m=distance_m,
        )
