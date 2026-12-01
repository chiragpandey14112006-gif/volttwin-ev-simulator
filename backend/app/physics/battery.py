import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from pydantic import BaseModel, ConfigDict

from app.physics.profiles import BatteryChemistry, CELSIUS_TO_KELVIN_OFFSET, VehicleProfile

NUM_MODULES = 16
GRID_ROWS = 2
GRID_COLS = 8
HOT_CELL_TARGET_MODULE_ID = 4
HOT_CELL_RESISTANCE_MULTIPLIER = 3.0
PUMP_FAILURE_COOLING_RETENTION = 0.15
AGGRESSIVE_LOAD_POWER_W = 45_000.0

MODULE_THERMAL_MASS_J_K = 1_800.0
MODULE_CONDUCTANCE_W_K = 4.5
NOMINAL_COOLING_W_K = 22.0
AMBIENT_HEAT_SOAK_W_K = 0.5


def build_grid_neighbors() -> tuple[tuple[int, ...], ...]:
    """Return 4-connected neighbor indices for a 2x8 battery module layout."""
    neighbors: list[tuple[int, ...]] = []
    for idx in range(NUM_MODULES):
        row = idx // GRID_COLS
        col = idx % GRID_COLS
        adj: list[int] = []
        if col > 0:
            adj.append(idx - 1)
        if col < GRID_COLS - 1:
            adj.append(idx + 1)
        adj.append((1 - row) * GRID_COLS + col)
        neighbors.append(tuple(adj))
    return tuple(neighbors)


MODULE_NEIGHBORS: tuple[tuple[int, ...], ...] = build_grid_neighbors()


def build_conduction_laplacian() -> NDArray[np.float64]:
    """Return precomputed 16x16 neighbor conduction Laplacian matrix in W/K."""
    laplacian = np.zeros((NUM_MODULES, NUM_MODULES), dtype=np.float64)
    for idx, neighbors in enumerate(MODULE_NEIGHBORS):
        laplacian[idx, idx] = -float(len(neighbors)) * MODULE_CONDUCTANCE_W_K
        for neighbor in neighbors:
            laplacian[idx, neighbor] = MODULE_CONDUCTANCE_W_K
    laplacian.setflags(write=False)
    return laplacian


MODULE_LAPLACIAN: NDArray[np.float64] = build_conduction_laplacian()


class FaultFlags(BaseModel):
    """Toggleable HIL battery and thermal fault injection flags."""

    model_config = ConfigDict(extra="forbid")

    coolant_pump_failure: bool = False
    hot_cell_mod04: bool = False
    aggressive_thermal_load: bool = False


@dataclass(frozen=True, slots=True)
class BatteryStepResult:
    """Instantaneous pack and per-module electrical/thermal state after one step."""

    pack_voltage_v: float
    pack_current_a: float
    soc: float
    module_temps_c: tuple[float, ...]
    module_voltages_v: tuple[float, ...]
    module_resistances_mohm: tuple[float, ...]


def lfp_cell_ocv(soc: float) -> float:
    """Compute representative LFP single-cell open-circuit voltage in V for SoC in [0, 1]."""
    s = min(max(soc, 0.0), 1.0)
    return 3.22 + 0.09 * s - 0.35 * math.exp(-18.0 * s) + 0.14 * math.exp(-16.0 * (1.0 - s))


def nmc_cell_ocv(soc: float) -> float:
    """Compute representative NMC-811 single-cell open-circuit voltage in V for SoC in [0, 1]."""
    s = min(max(soc, 0.0), 1.0)
    return 3.45 + 0.65 * s - 0.35 * math.exp(-12.0 * s) + 0.10 * (s ** 2)


def _cell_ocv_for_chemistry(soc: float, chemistry: BatteryChemistry) -> float:
    return nmc_cell_ocv(soc) if chemistry == "nmc" else lfp_cell_ocv(soc)


class BatteryPack:
    """Coupled 16-module 1st-order ECM and 2x8 conductive/liquid-cooled thermal battery model."""

    def __init__(self, profile: VehicleProfile, aging_factor: float = 1.0) -> None:
        self._profile = profile
        self._aging_factor = max(aging_factor, 1.0)
        self._chemistry: BatteryChemistry = profile.battery_chemistry
        self.soc: float = profile.initial_soc
        self.temps_k: NDArray[np.float64] = np.full(
            NUM_MODULES, profile.ambient_temp_k, dtype=np.float64
        )
        self.faults = FaultFlags()

        pack_ah = profile.pack_capacity_kwh * 1000.0 / profile.nominal_voltage_v
        self._base_module_r0_ohm = (
            0.0155 * (94.375 / pack_ah) * (profile.nominal_voltage_v / 320.0)
        )
        self._ocv_scale_per_mod = (profile.nominal_voltage_v / NUM_MODULES) / _cell_ocv_for_chemistry(
            0.5, self._chemistry
        )

        self._last_pack_voltage_v: float = profile.nominal_voltage_v
        self._last_pack_current_a: float = 0.0
        self._last_module_voltages_v: NDArray[np.float64] = np.full(
            NUM_MODULES, profile.nominal_voltage_v / NUM_MODULES, dtype=np.float64
        )
        self._cooling_capacity_mult: float = 1.0
        self._esr_spec_mult: float = 1.0
        self._has_active_chiller: bool = True
        self._cond_laplacian: NDArray[np.float64] = MODULE_LAPLACIAN
        self._last_module_r0_ohm: NDArray[np.float64] = self._compute_module_resistances()
        self._refresh_idle_terminal_state()

    @property
    def pack_voltage_v(self) -> float:
        return self._last_pack_voltage_v

    @property
    def pack_current_a(self) -> float:
        return self._last_pack_current_a

    @property
    def module_voltages_v(self) -> NDArray[np.float64]:
        return self._last_module_voltages_v

    @property
    def module_resistances_ohm(self) -> NDArray[np.float64]:
        return self._last_module_r0_ohm

    def _compute_module_resistances(self) -> NDArray[np.float64]:
        inv_delta_t = (1.0 / self.temps_k) - (1.0 / 298.15)
        temp_factor = np.clip(np.exp(1600.0 * inv_delta_t), 0.75, 4.0)
        r0 = self._base_module_r0_ohm * self._aging_factor * self._esr_spec_mult * temp_factor
        if self.faults.hot_cell_mod04:
            r0[HOT_CELL_TARGET_MODULE_ID] *= HOT_CELL_RESISTANCE_MULTIPLIER
        return r0

    def _module_ocv_array(self) -> NDArray[np.float64]:
        v_mod_oc = _cell_ocv_for_chemistry(self.soc, self._chemistry) * self._ocv_scale_per_mod
        return np.full(NUM_MODULES, v_mod_oc, dtype=np.float64)

    def _refresh_idle_terminal_state(self) -> None:
        v_oc = self._module_ocv_array()
        self._last_module_r0_ohm = self._compute_module_resistances()
        self._last_module_voltages_v = v_oc
        self._last_pack_voltage_v = float(np.sum(v_oc))
        self._last_pack_current_a = 0.0

    def advance_state(self, power_demand_w: float, dt_s: float) -> None:
        """Advance pack ECM and coupled 2x8 module thermal ODEs by dt_s without allocating tuples."""
        r0 = self._compute_module_resistances()
        v_oc_mods = self._module_ocv_array()
        v_oc_pack = float(np.sum(v_oc_mods))
        r_total = float(np.sum(r0))

        effective_power_w = power_demand_w
        if self.faults.aggressive_thermal_load and self.soc > 0.02:
            effective_power_w += AGGRESSIVE_LOAD_POWER_W

        if self.soc <= 0.002 and effective_power_w > 0.0:
            effective_power_w = 0.0
        if self.soc >= 0.999 and effective_power_w < 0.0:
            effective_power_w = 0.0

        max_discharge_w = 0.95 * (v_oc_pack ** 2) / (4.0 * r_total)
        p_clamped = min(effective_power_w, max_discharge_w)

        discriminant = max(0.0, (v_oc_pack ** 2) - 4.0 * r_total * p_clamped)
        pack_current_a = (v_oc_pack - math.sqrt(discriminant)) / (2.0 * r_total)

        v_term_mods = np.maximum(0.0, v_oc_mods - pack_current_a * r0)
        pack_voltage_v = float(np.sum(v_term_mods))

        next_soc = self.soc - (pack_current_a * dt_s) / self._profile.pack_charge_capacity_coulombs
        self.soc = min(max(next_soc, 0.0), 1.0)

        q_gen = (pack_current_a ** 2) * r0
        q_cond = self._cond_laplacian @ self.temps_k

        cool_coeff = (
            NOMINAL_COOLING_W_K
            * self._cooling_capacity_mult
            * (PUMP_FAILURE_COOLING_RETENTION if self.faults.coolant_pump_failure else 1.0)
        )
        t_ambient_k = self._profile.ambient_temp_k
        if self._has_active_chiller and not self.faults.coolant_pump_failure:
            t_coolant_k = min(t_ambient_k, 32.0 + CELSIUS_TO_KELVIN_OFFSET)
        else:
            t_coolant_k = t_ambient_k

        q_cool = -cool_coeff * (self.temps_k - t_coolant_k)
        q_amb = AMBIENT_HEAT_SOAK_W_K * (t_ambient_k - self.temps_k)

        d_temp = ((q_gen + q_cond + q_cool + q_amb) / MODULE_THERMAL_MASS_J_K) * dt_s
        self.temps_k = self.temps_k + d_temp

        self._last_pack_voltage_v = pack_voltage_v
        self._last_pack_current_a = pack_current_a
        self._last_module_voltages_v = v_term_mods
        self._last_module_r0_ohm = r0

    def step(self, power_demand_w: float, dt_s: float) -> BatteryStepResult:
        """Solve pack ECM current/voltage and advance coupled 2x8 module thermal ODEs by dt_s."""
        self.advance_state(power_demand_w, dt_s)
        return self.snapshot()

    def snapshot(self) -> BatteryStepResult:
        """Return current pack electrical and thermal telemetry in display-ready units."""
        temps_c = tuple(float(t - CELSIUS_TO_KELVIN_OFFSET) for t in self.temps_k)
        voltages_v = tuple(float(v) for v in self._last_module_voltages_v)
        resistances_mohm = tuple(float(r * 1000.0) for r in self._last_module_r0_ohm)
        return BatteryStepResult(
            pack_voltage_v=self._last_pack_voltage_v,
            pack_current_a=self._last_pack_current_a,
            soc=self.soc,
            module_temps_c=temps_c,
            module_voltages_v=voltages_v,
            module_resistances_mohm=resistances_mohm,
        )

    def set_profile(self, profile: VehicleProfile) -> None:
        self._profile = profile
        if profile.battery_chemistry != self._chemistry:
            self._chemistry = profile.battery_chemistry
            self._ocv_scale_per_mod = (profile.nominal_voltage_v / NUM_MODULES) / _cell_ocv_for_chemistry(
                0.5, self._chemistry
            )

    def set_spec_modifiers(
        self,
        cooling_mult: float,
        esr_mult: float,
        *,
        active_chiller: bool = True,
        chemistry: BatteryChemistry | None = None,
    ) -> None:
        self._cooling_capacity_mult = max(cooling_mult, 0.2)
        self._esr_spec_mult = max(esr_mult, 0.3)
        self._has_active_chiller = active_chiller
        if chemistry is not None and chemistry != self._chemistry:
            self._chemistry = chemistry
            self._ocv_scale_per_mod = (self._profile.nominal_voltage_v / NUM_MODULES) / _cell_ocv_for_chemistry(
                0.5, self._chemistry
            )
            if self._last_pack_current_a == 0.0:
                self._refresh_idle_terminal_state()

    @property
    def min_temp_c(self) -> float:
        return float(np.min(self.temps_k) - CELSIUS_TO_KELVIN_OFFSET)

    @property
    def max_temp_c(self) -> float:
        return float(np.max(self.temps_k) - CELSIUS_TO_KELVIN_OFFSET)
