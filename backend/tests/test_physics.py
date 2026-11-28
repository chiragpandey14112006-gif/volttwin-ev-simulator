import json
from pathlib import Path

import pytest

from app.physics.battery import (
    HOT_CELL_TARGET_MODULE_ID,
    MODULE_NEIGHBORS,
    NUM_MODULES,
    FaultFlags,
)
from app.physics.drivetrain import compute_regen_derate_factor
from app.physics.profiles import CustomVehicleOverrides, build_vehicle_profile
from app.physics.routes import sample_route
from app.physics.simulator import EVSimulator, FIXED_DT_S, SimulationConfig


def test_vehicle_presets_and_custom_overrides() -> None:
    p30 = build_vehicle_profile("compact_suv_30")
    assert p30.pack_capacity_kwh == pytest.approx(30.2)
    assert p30.nominal_voltage_v == pytest.approx(320.0)
    assert p30.mass_kg == pytest.approx(1350.0)
    assert p30.drag_coefficient == pytest.approx(0.31)
    assert p30.frontal_area_m2 == pytest.approx(2.38)
    assert p30.peak_power_w == pytest.approx(95_000.0)
    assert p30.peak_torque_nm == pytest.approx(215.0)

    p45 = build_vehicle_profile("compact_suv_45")
    assert p45.pack_capacity_kwh == pytest.approx(45.0)
    assert p45.nominal_voltage_v == pytest.approx(355.0)
    assert p45.mass_kg == pytest.approx(1480.0)
    assert p45.peak_power_w == pytest.approx(106_000.0)

    custom = build_vehicle_profile(
        "custom",
        CustomVehicleOverrides(
            mass_kg=1620.0,
            drag_coefficient=0.28,
            pack_capacity_kwh=60.0,
            nominal_voltage_v=400.0,
            ambient_temp_c=38.0,
        ),
    )
    assert custom.id == "custom"
    assert custom.mass_kg == pytest.approx(1620.0)
    assert custom.drag_coefficient == pytest.approx(0.28)
    assert custom.pack_capacity_kwh == pytest.approx(60.0)
    assert custom.nominal_voltage_v == pytest.approx(400.0)
    assert custom.ambient_temp_c == pytest.approx(38.0)

    # Vehicle overrides must not leak into fixed presets, while ambient override applies cleanly.
    p30_with_overrides = build_vehicle_profile(
        "compact_suv_30",
        CustomVehicleOverrides(
            mass_kg=2200.0,
            pack_capacity_kwh=95.0,
            nominal_voltage_v=600.0,
            ambient_temp_c=40.0,
        ),
    )
    assert p30_with_overrides.mass_kg == pytest.approx(1350.0)
    assert p30_with_overrides.pack_capacity_kwh == pytest.approx(30.2)
    assert p30_with_overrides.nominal_voltage_v == pytest.approx(320.0)
    assert p30_with_overrides.ambient_temp_c == pytest.approx(40.0)


def test_route_profiles_characteristics() -> None:
    urban_speeds = [sample_route("urban_stop_go", t, t * 5.0).target_speed_mps * 3.6 for t in range(0, 120, 2)]
    assert min(urban_speeds) == pytest.approx(0.0)
    assert 45.0 <= max(urban_speeds) <= 56.0

    cruise_speeds = [sample_route("expressway_cruise", t, t * 28.0).target_speed_mps * 3.6 for t in range(0, 180, 5)]
    assert min(cruise_speeds) >= 94.9
    assert max(cruise_speeds) <= 115.1

    climb_grades = [sample_route("ghat_climb", 0.0, s).grade_pct for s in range(500, 3200, 200)]
    descent_grades = [sample_route("ghat_climb", 0.0, s).grade_pct for s in range(4400, 7200, 200)]
    assert max(climb_grades) >= 10.0
    assert min(climb_grades) >= 6.0
    assert max(descent_grades) <= -6.0


def test_energy_conservation_uphill_vs_flat() -> None:
    def run_cruise_at_grade(grade_pct: float) -> float:
        sim = EVSimulator(
            SimulationConfig(
                profile_id="compact_suv_45",
                mode="manual",
                regen_level=2,
            )
        )
        target_speed_mps = 15.0
        sim.speed_mps = target_speed_mps
        for _ in range(1200):
            err = target_speed_mps - sim.speed_mps
            throttle = min(max(0.15 + 0.35 * err, 0.0), 1.0)
            brake = min(max(-0.35 * err, 0.0), 1.0) if err < -0.1 else 0.0
            sim.set_manual_inputs(throttle=throttle, brake=brake, grade_pct=grade_pct)
            sim.step(1)
        net_wh = sim.energy_consumed_wh - sim.energy_regen_wh
        distance_km = sim.distance_m / 1000.0
        return net_wh / distance_km

    wh_per_km_flat = run_cruise_at_grade(0.0)
    wh_per_km_uphill = run_cruise_at_grade(8.0)

    assert 90.0 <= wh_per_km_flat <= 220.0
    assert wh_per_km_uphill > wh_per_km_flat * 2.5


def test_downhill_regen_level_3_increases_soc_and_respects_caps() -> None:
    sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            mode="manual",
            regen_level=3,
        )
    )
    sim.speed_mps = 20.0
    sim.set_manual_inputs(throttle=0.0, brake=0.3, regen_level=3, grade_pct=-9.0)
    initial_soc = sim.battery.soc

    telemetry = sim.step(200)
    assert telemetry["regen_power_kw"] > 5.0
    assert telemetry["pack_current_a"] < 0.0
    assert sim.battery.soc > initial_soc

    assert compute_regen_derate_factor(0.90, 25.0, 25.0) == pytest.approx(1.0)
    assert 0.0 < compute_regen_derate_factor(0.97, 25.0, 25.0) < 1.0
    assert compute_regen_derate_factor(0.995, 25.0, 25.0) == pytest.approx(0.0)
    assert compute_regen_derate_factor(0.70, 25.0, 60.0) == pytest.approx(0.0)

    sim_l0 = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            mode="manual",
            regen_level=0,
        )
    )
    sim_l0.speed_mps = 20.0
    sim_l0.set_manual_inputs(throttle=0.0, brake=0.3, regen_level=0, grade_pct=-9.0)
    telemetry_l0 = sim_l0.step(200)
    assert telemetry_l0["regen_power_kw"] == pytest.approx(0.0)


def test_voltage_sag_under_heavy_throttle_and_recovery_at_idle() -> None:
    sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_30",
            mode="manual",
        )
    )
    idle_baseline = sim.to_telemetry_dict()
    sim.speed_mps = 18.0
    sim.set_manual_inputs(throttle=1.0, brake=0.0, grade_pct=4.0)
    heavy_load = sim.step(10)

    assert heavy_load["pack_current_a"] > 150.0
    assert heavy_load["pack_voltage_v"] < idle_baseline["pack_voltage_v"] - 10.0

    sim.speed_mps = 0.0
    sim.set_manual_inputs(throttle=0.0, brake=0.5, grade_pct=0.0)
    recovered = sim.step(10)

    assert recovered["pack_current_a"] < 10.0
    assert recovered["pack_voltage_v"] > heavy_load["pack_voltage_v"] + 8.0


def test_hot_cell_mod04_heats_faster_and_conducts_to_neighbors() -> None:
    sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            mode="route",
            route_id="expressway_cruise",
            faults=FaultFlags(hot_cell_mod04=True, aggressive_thermal_load=True),
        )
    )
    telemetry = sim.step(2400)
    modules = telemetry["modules"]
    assert isinstance(modules, list)
    assert len(modules) == NUM_MODULES

    mod04_temp = modules[HOT_CELL_TARGET_MODULE_ID]["temp_c"]
    mod01_temp = modules[1]["temp_c"]
    neighbor_temps = [modules[idx]["temp_c"] for idx in MODULE_NEIGHBORS[HOT_CELL_TARGET_MODULE_ID]]

    assert mod04_temp > mod01_temp + 3.0
    for neighbor_temp in neighbor_temps:
        assert neighbor_temp > mod01_temp + 0.1


def test_coolant_pump_failure_causes_sustained_pack_thermal_rise() -> None:
    healthy_sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            mode="route",
            route_id="expressway_cruise",
            faults=FaultFlags(coolant_pump_failure=False),
        )
    )
    faulty_sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            mode="route",
            route_id="expressway_cruise",
            faults=FaultFlags(coolant_pump_failure=True),
        )
    )

    healthy_t_mid = healthy_sim.step(6000)["modules"][0]["temp_c"]
    healthy_t_end = healthy_sim.step(6000)["modules"][0]["temp_c"]

    faulty_t_mid = faulty_sim.step(6000)["modules"][0]["temp_c"]
    faulty_t_end = faulty_sim.step(6000)["modules"][0]["temp_c"]

    assert faulty_t_end > faulty_t_mid + 0.5
    assert faulty_t_end > healthy_t_end + 2.0
    assert (faulty_t_end - faulty_t_mid) > (healthy_t_end - healthy_t_mid) * 2.0


def test_speed_multiplier_and_telemetry_contract_compliance() -> None:
    contract_path = Path(__file__).resolve().parents[2] / "shared" / "telemetry_contract.json"
    schema = json.loads(contract_path.read_text(encoding="utf-8"))

    sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            route_id="ghat_climb",
            mode="route",
            speed_multiplier=5.0,
        )
    )
    frame = sim.advance_wall_time(FIXED_DT_S)
    assert frame["timestamp"] == pytest.approx(0.25)

    for required_key in schema["required"]:
        assert required_key in frame
    assert set(frame.keys()) == set(schema["properties"].keys())

    assert len(frame["modules"]) == 16
    module_keys = set(schema["$defs"]["ModuleTelemetry"]["properties"].keys())
    for idx, mod in enumerate(frame["modules"]):
        assert set(mod.keys()) == module_keys
        assert mod["id"] == idx
        assert mod["voltage_v"] >= 0.0
        assert mod["resistance_mohm"] >= 0.0

    sim_half = EVSimulator(SimulationConfig(speed_multiplier=0.5))
    f1 = sim_half.advance_wall_time(FIXED_DT_S)
    assert f1["timestamp"] == pytest.approx(0.0)
    f2 = sim_half.advance_wall_time(FIXED_DT_S)
    assert f2["timestamp"] == pytest.approx(0.05)

    with pytest.raises(ValueError):
        SimulationConfig(speed_multiplier=3.0)
    with pytest.raises(ValueError):
        sim_half.step(-1)
    assert sim_half.step(0)["timestamp"] == pytest.approx(0.05)
    sim_half.set_route("expressway_cruise")
    assert sim_half.distance_m == pytest.approx(0.0)


def test_urban_stop_go_completes_stop_and_restart_cycle() -> None:
    sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_30",
            route_id="urban_stop_go",
            mode="route",
        )
    )
    speeds_0_to_36 = [sim.step(20)["speed_kmh"] for _ in range(36)]
    speeds_36_to_56 = [sim.step(20)["speed_kmh"] for _ in range(20)]
    speeds_56_to_80 = [sim.step(20)["speed_kmh"] for _ in range(24)]

    assert max(speeds_0_to_36) > 35.0
    assert min(speeds_36_to_56) < 2.0
    assert max(speeds_56_to_80) > 40.0


def test_ghat_climb_route_mode_recovers_soc_on_descent() -> None:
    sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            route_id="ghat_climb",
            mode="route",
            regen_level=3,
        )
    )
    while sim.distance_m < 4200.0:
        sim.step(20)
    soc_summit = sim.battery.soc

    while sim.distance_m < 7200.0:
        frame = sim.step(20)
    soc_bottom = sim.battery.soc

    assert soc_bottom > soc_summit + 0.005
    assert frame["regen_power_kw"] > 3.0


