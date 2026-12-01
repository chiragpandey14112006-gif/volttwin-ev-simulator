from collections.abc import Mapping, Sequence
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
        self._maxlen: int = max(maxlen, 10)
        self._i2_maxlen: int = 200
        self._count: int = 0
        self._head: int = 0
        self._i2_count: int = 0
        self._i2_head: int = 0

        self._ts_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._mean_t_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._max_t_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._spread_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._wh_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._km_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._curr_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._pwr_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._spd_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._grade_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._soc_arr: NDArray[np.float64] = np.zeros(self._maxlen, dtype=np.float64)
        self._i2_arr: NDArray[np.float64] = np.zeros(self._i2_maxlen, dtype=np.float64)

        self._last_sag_ratio_ohm: float = 0.18
        self._last_mod_sag_spread_ohm: float = 0.0

    def clear(self) -> None:
        self._count = 0
        self._head = 0
        self._i2_count = 0
        self._i2_head = 0
        self._ts_arr.fill(0.0)
        self._mean_t_arr.fill(0.0)
        self._max_t_arr.fill(0.0)
        self._spread_arr.fill(0.0)
        self._wh_arr.fill(0.0)
        self._km_arr.fill(0.0)
        self._curr_arr.fill(0.0)
        self._pwr_arr.fill(0.0)
        self._spd_arr.fill(0.0)
        self._grade_arr.fill(0.0)
        self._soc_arr.fill(0.0)
        self._i2_arr.fill(0.0)
        self._last_sag_ratio_ohm = 0.18
        self._last_mod_sag_spread_ohm = 0.0

    @property
    def is_empty(self) -> bool:
        return self._count == 0

    def _write_values(
        self,
        temps_c: NDArray[np.float64] | Sequence[float],
        volts_v: NDArray[np.float64] | Sequence[float],
        *,
        timestamp_s: float,
        speed_kmh: float,
        grade_pct: float,
        pack_voltage_v: float,
        pack_current_a: float,
        soc_pct: float,
        nominal_voltage_v: float,
    ) -> tuple[float, float, float, float, float, float]:
        temps_arr = np.asarray(temps_c, dtype=np.float64)
        volts_arr = np.asarray(volts_v, dtype=np.float64)

        mean_temp_c = float(np.mean(temps_arr))
        max_temp_c = float(np.max(temps_arr))
        median_temp_c = float(np.median(temps_arr))
        delta_t_spread_c = max_temp_c - median_temp_c

        speed_mps = speed_kmh / 3.6
        pack_power_w = pack_voltage_v * pack_current_a
        wh_step = pack_power_w * FIXED_DT_S / 3600.0
        km_step = speed_mps * FIXED_DT_S / 1000.0
        pack_power_kw = pack_power_w / 1000.0

        pos = self._head
        self._ts_arr[pos] = timestamp_s
        self._mean_t_arr[pos] = mean_temp_c
        self._max_t_arr[pos] = max_temp_c
        self._spread_arr[pos] = delta_t_spread_c
        self._wh_arr[pos] = wh_step
        self._km_arr[pos] = km_step
        self._curr_arr[pos] = pack_current_a
        self._pwr_arr[pos] = pack_power_kw
        self._spd_arr[pos] = speed_kmh
        self._grade_arr[pos] = grade_pct
        self._soc_arr[pos] = soc_pct

        self._head = (pos + 1) % self._maxlen
        if self._count < self._maxlen:
            self._count += 1

        self._i2_arr[self._i2_head] = pack_current_a ** 2
        self._i2_head = (self._i2_head + 1) % self._i2_maxlen
        if self._i2_count < self._i2_maxlen:
            self._i2_count += 1

        soc = min(max(soc_pct / 100.0, 0.0), 1.0)
        v_oc_pack = nominal_voltage_v * (lfp_cell_ocv(soc) / lfp_cell_ocv(0.5))

        if abs(pack_current_a) >= 5.0:
            sag = (v_oc_pack - pack_voltage_v) / pack_current_a
            self._last_sag_ratio_ohm = min(max(sag, 0.0), 1.5)

        if abs(pack_current_a) >= 2.0 and volts_arr.size > 0:
            mod_spread = float(np.ptp(volts_arr)) / abs(pack_current_a)
            self._last_mod_sag_spread_ohm = min(max(mod_spread, 0.0), 0.5)

        return mean_temp_c, max_temp_c, delta_t_spread_c, wh_step, km_step, pack_power_kw

    def push_values(
        self,
        temps_c: NDArray[np.float64] | Sequence[float],
        volts_v: NDArray[np.float64] | Sequence[float],
        *,
        timestamp_s: float,
        speed_kmh: float,
        grade_pct: float,
        pack_voltage_v: float,
        pack_current_a: float,
        soc_pct: float,
        nominal_voltage_v: float,
    ) -> None:
        """Append one 20 Hz simulation step directly from numeric arrays without dict allocation."""
        self._write_values(
            temps_c,
            volts_v,
            timestamp_s=timestamp_s,
            speed_kmh=speed_kmh,
            grade_pct=grade_pct,
            pack_voltage_v=pack_voltage_v,
            pack_current_a=pack_current_a,
            soc_pct=soc_pct,
            nominal_voltage_v=nominal_voltage_v,
        )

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

        timestamp_s = _as_float(telemetry["timestamp"])
        speed_kmh = _as_float(telemetry["speed_kmh"])
        grade_pct = _as_float(telemetry["grade_pct"])
        pack_voltage_v = _as_float(telemetry["pack_voltage_v"])
        pack_current_a = _as_float(telemetry["pack_current_a"])
        soc_pct = _as_float(telemetry["soc_pct"])

        mean_temp_c, max_temp_c, delta_t_spread_c, wh_step, km_step, pack_power_kw = self._write_values(
            temps,
            volts,
            timestamp_s=timestamp_s,
            speed_kmh=speed_kmh,
            grade_pct=grade_pct,
            pack_voltage_v=pack_voltage_v,
            pack_current_a=pack_current_a,
            soc_pct=soc_pct,
            nominal_voltage_v=nominal_voltage_v,
        )
        return BufferSample(
            timestamp_s=timestamp_s,
            mean_temp_c=mean_temp_c,
            max_temp_c=max_temp_c,
            delta_t_spread_c=delta_t_spread_c,
            wh_step=wh_step,
            km_step=km_step,
            pack_current_a=pack_current_a,
            pack_power_kw=pack_power_kw,
            speed_kmh=speed_kmh,
            grade_pct=grade_pct,
            soc_pct=soc_pct,
        )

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
        n_buf = self._count
        latest_idx = (self._head - 1) % self._maxlen
        latest_ts = float(self._ts_arr[latest_idx])
        latest_mean_t = float(self._mean_t_arr[latest_idx])
        latest_max_t = float(self._max_t_arr[latest_idx])
        latest_spread = float(self._spread_arr[latest_idx])
        latest_curr = float(self._curr_arr[latest_idx])
        latest_pwr_kw = float(self._pwr_arr[latest_idx])
        latest_speed_kmh = float(self._spd_arr[latest_idx])
        latest_grade_pct = float(self._grade_arr[latest_idx])
        latest_soc_pct = float(self._soc_arr[latest_idx])

        pack_dt_dt = 0.0
        max_mod_dt_dt = 0.0
        if n_buf >= 10:
            offset_from_oldest = max(0, n_buf - 200)
            oldest_idx = self._head if n_buf == self._maxlen else 0
            ref_idx = (oldest_idx + offset_from_oldest) % self._maxlen
            dt_span_s = latest_ts - float(self._ts_arr[ref_idx])
            if dt_span_s >= 0.4:
                pack_dt_dt = (latest_mean_t - float(self._mean_t_arr[ref_idx])) / (dt_span_s / 60.0)
                max_mod_dt_dt = (latest_max_t - float(self._max_t_arr[ref_idx])) / (dt_span_s / 60.0)

        sum_i2_10s = float(
            np.sum(self._i2_arr if self._i2_count == self._i2_maxlen else self._i2_arr[: self._i2_count])
        )
        current_rms_10s = (max(sum_i2_10s, 0.0) / max(self._i2_count, 1)) ** 0.5

        sum_wh = float(np.sum(self._wh_arr if n_buf == self._maxlen else self._wh_arr[:n_buf]))
        sum_km = float(np.sum(self._km_arr if n_buf == self._maxlen else self._km_arr[:n_buf]))
        if sum_km >= 0.02:
            rolling_wh_per_km = min(max(sum_wh / sum_km, -200.0), 600.0)
        else:
            rolling_wh_per_km = 145.0 * (vehicle_mass_kg / 1480.0)

        if mode == "route":
            short_grades = [
                sample_route(route_id, latest_ts, distance_m + offset_m).grade_pct
                for offset_m in LOOKAHEAD_SHORT_M
            ]
            long_grades = [
                sample_route(route_id, latest_ts, distance_m + offset_m).grade_pct
                for offset_m in LOOKAHEAD_LONG_M
            ]
            upcoming_grade_mean = sum(short_grades) / len(short_grades)
            upcoming_grade_delta = upcoming_grade_mean - latest_grade_pct
            upcoming_grade_mean_2km = sum(long_grades) / len(long_grades)
            upcoming_grade_abs_2km = sum(abs(g) for g in long_grades) / len(long_grades)
        else:
            upcoming_grade_mean = latest_grade_pct
            upcoming_grade_delta = 0.0
            upcoming_grade_mean_2km = latest_grade_pct
            upcoming_grade_abs_2km = abs(latest_grade_pct)

        soc = min(max(latest_soc_pct / 100.0, 0.0), 1.0)
        remaining_energy_kwh = soc * pack_capacity_kwh
        clamped_wh_per_km = min(max(rolling_wh_per_km, 95.0), 380.0)
        naive_range_km = min(max((remaining_energy_kwh * 1000.0) / clamped_wh_per_km, 0.0), 700.0)

        return np.array(
            [[
                latest_max_t,
                latest_mean_t,
                ambient_temp_c,
                latest_mean_t - ambient_temp_c,
                pack_dt_dt,
                max_mod_dt_dt,
                latest_spread,
                self._last_sag_ratio_ohm,
                self._last_mod_sag_spread_ohm,
                latest_curr,
                latest_pwr_kw,
                current_rms_10s,
                latest_speed_kmh,
                latest_soc_pct,
                remaining_energy_kwh,
                rolling_wh_per_km,
                naive_range_km,
                latest_grade_pct,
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
