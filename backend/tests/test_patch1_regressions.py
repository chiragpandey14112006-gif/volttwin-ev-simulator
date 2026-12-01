import json
from pathlib import Path

from fastapi.testclient import TestClient
import jsonschema
import pytest

from app.api.main import app
from app.design.prototypes import BODY_STYLE_OFFSETS, get_prototype
from app.design.validator import (
    build_simulation_config_from_design,
    run_design_test_bench,
    validate_design_build,
)
from app.physics.battery import FaultFlags
from app.physics.environment import EnvironmentConfig
from app.physics.simulator import EVSimulator, SimulationConfig

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "shared" / "telemetry_contract.json"


def _load_schema() -> dict[str, object]:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def test_ws_rest_split_brain_resolved_and_inspect_command_works() -> None:
    schema = _load_schema()
    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            first_frame = ws.receive_json()
            jsonschema.validate(instance=first_frame, schema=schema)
            session_id = first_frame.get("session_id")
            assert isinstance(session_id, str) and len(session_id) > 0

            ws.send_json({"type": "set_route", "route_id": "expressway_cruise"})
            ws.send_json({"type": "set_speed_mult", "speed_multiplier": 5.0})
            ws.send_json({"type": "apply_env_preset", "preset_id": "indian_summer_heatwave"})
            ws.send_json({"type": "toggle_fault", "fault": "hot_cell_mod04", "enabled": True})
            ws.send_json({"type": "toggle_fault", "fault": "coolant_pump_failure", "enabled": True})
            ws.send_json({"type": "toggle_fault", "fault": "aggressive_thermal_load", "enabled": True})

            live_frame = {}
            for _ in range(35):
                live_frame = ws.receive_json()
            jsonschema.validate(instance=live_frame, schema=schema)
            live_batt_part = next(
                p for p in live_frame["parts"] if p["part_id"] == "battery_pack"
            )
            assert live_batt_part["temp_c"] > 46.0

            # REST inspection without session_id resolves to active WS session (not idle 25 C rest_sim)
            inspect_res = client.post("/api/health/parts/battery_pack/inspect")
            assert inspect_res.status_code == 200
            inspect_data = inspect_res.json()
            assert inspect_data["overall_result"] in ("FAIL", "WARN")
            thermal_check = next(
                c for c in inspect_data["checks"] if c["check"] == "Thermal Envelope"
            )
            measured_c = float(thermal_check["measured"].split()[0])
            assert measured_c > 46.0

            # Explicit session_id query param and header resolve accurately
            inspect_by_hdr = client.post(
                "/api/health/parts/battery_pack/inspect",
                headers={"X-Session-Id": session_id},
            )
            assert inspect_by_hdr.status_code == 200
            assert inspect_by_hdr.json()["overall_result"] == inspect_data["overall_result"]

            # Live vehicle health, parts list, and environment reflect active WS session
            vh_res = client.get(f"/api/health/vehicle?session_id={session_id}")
            assert vh_res.status_code == 200
            assert vh_res.json()["timestamp_s"] > 0.0
            assert any("P0A7F" in code for code in vh_res.json()["active_dtc_alerts"])

            parts_res = client.get("/api/health/parts")
            assert parts_res.status_code == 200
            rest_batt = next(
                p for p in parts_res.json()["parts"] if p["part_id"] == "battery_pack"
            )
            assert rest_batt["temp_c"] > 46.0

            env_res = client.get("/api/environment")
            assert env_res.status_code == 200
            assert env_res.json()["ambient_temp_c"] == pytest.approx(46.0)

            # Direct WebSocket inspect_part command returns typed part_inspection_result
            ws.send_json({"cmd": "inspect_part", "part_id": "battery_pack"})
            ws_inspect = None
            for _ in range(25):
                msg = ws.receive_json()
                if msg.get("type") == "part_inspection_result":
                    ws_inspect = msg
                    break
            assert ws_inspect is not None
            assert ws_inspect["part_id"] == "battery_pack"
            assert ws_inspect["session_id"] == session_id
            assert ws_inspect["overall_result"] == "FAIL"

            # PUT /api/environment must sync ambient into session config so set_preset won't revert it
            put_env = client.put("/api/environment", json={"ambient_temp_c": 12.0})
            assert put_env.status_code == 200
            assert put_env.json()["ambient_temp_c"] == pytest.approx(12.0)

            ws.send_json({"type": "set_preset", "profile_id": "compact_suv_30"})
            post_preset_frames = [ws.receive_json() for _ in range(10)]
            assert any(
                f["environment"]["ambient_temp_c"] == pytest.approx(12.0)
                for f in post_preset_frames[-4:]
            )


def test_air_cooled_and_failed_pump_never_cool_below_46c_ambient() -> None:
    heatwave_env = EnvironmentConfig(ambient_temp_c=46.0, hvac_mode="off")

    # 1. Air-cooled pack at 46 C ambient (idle & driving) must never drop below 46 C
    sim_air = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            route_id="urban_stop_go",
            environment=heatwave_env,
            part_specs={"cooling_loop": "air_cooled"},
        )
    )
    for _ in range(40):
        frame = sim_air.step(10)
        assert min(m["temp_c"] for m in frame["modules"]) >= 46.0 - 1e-6

    # 2. Liquid chiller with coolant_pump_failure=True at 46 C ambient must never drop below 46 C
    sim_pump_fail = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            route_id="urban_stop_go",
            environment=heatwave_env,
            faults=FaultFlags(coolant_pump_failure=True),
            part_specs={"cooling_loop": "dual_loop_liquid"},
        )
    )
    for _ in range(40):
        frame = sim_pump_fail.step(10)
        assert min(m["temp_c"] for m in frame["modules"]) >= 46.0 - 1e-6

    # 3. Healthy active liquid chiller CAN pull cells below 46 C toward 32 C chiller sink
    sim_chiller = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            mode="manual",
            environment=heatwave_env,
            part_specs={"cooling_loop": "dual_loop_liquid"},
        )
    )
    sim_chiller.set_manual_inputs(throttle=0.0, brake=0.0, grade_pct=0.0)
    chiller_frame = sim_chiller.step(200)
    assert max(m["temp_c"] for m in chiller_frame["modules"]) < 45.5


def test_claimed_midc_range_monotonicity_on_upgrades_and_downgrades() -> None:
    nexon = get_prototype("tata_nexon_ev_45")
    punch = get_prototype("tata_punch_ev_40")
    assert nexon is not None and punch is not None

    nexon_sic = dict(nexon.selected_parts)
    nexon_sic["traction_inverter"] = "inverter_sic"
    nexon_sic_val = validate_design_build(nexon_sic, prototype_id="tata_nexon_ev_45")
    assert nexon_sic_val.vehicle_specs.claimed_range_km > 489.0

    punch_sic = dict(punch.selected_parts)
    punch_sic["traction_inverter"] = "inverter_sic"
    punch_sic_val = validate_design_build(punch_sic, prototype_id="tata_punch_ev_40")
    assert punch_sic_val.vehicle_specs.claimed_range_km > 468.0

    nexon_downgrade = dict(nexon.selected_parts)
    nexon_downgrade["battery_pack"] = "lfp_30"
    nexon_downgrade_val = validate_design_build(nexon_downgrade, prototype_id="tata_nexon_ev_45")
    assert nexon_downgrade_val.vehicle_specs.claimed_range_km < 489.0

    nexon_grip_tyre = dict(nexon.selected_parts)
    nexon_grip_tyre["tyres_hubs"] = "tyres_17_all_season_itpms"
    nexon_tyre_val = validate_design_build(nexon_grip_tyre, prototype_id="tata_nexon_ev_45")
    assert nexon_tyre_val.vehicle_specs.claimed_range_km < 489.0


def test_design_apply_and_load_preserve_ws_ambient_and_return_legacy_specs() -> None:
    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            hello = ws.receive_json()
            session_id = hello["session_id"]

            ws.send_json({"type": "apply_env_preset", "preset_id": "indian_summer_heatwave"})
            hot_frames = [ws.receive_json() for _ in range(6)]
            assert hot_frames[-1]["environment"]["ambient_temp_c"] == pytest.approx(46.0)

            # Applying a Design Studio v2 build must preserve active WS 46 C ambient
            nexon = get_prototype("tata_nexon_ev_45")
            assert nexon is not None
            upgraded = dict(nexon.selected_parts)
            upgraded["traction_inverter"] = "inverter_sic"
            apply_res = client.post(
                "/api/design/v2/apply",
                json={"prototype_id": "tata_nexon_ev_45", "selected_parts": upgraded},
            )
            assert apply_res.status_code == 200
            assert apply_res.json()["applied_legacy_specs"]["traction_inverter"] == "sic_performance"

            post_apply = [ws.receive_json() for _ in range(8)]
            assert post_apply[-1]["environment"]["ambient_temp_c"] == pytest.approx(46.0)
            env_res = client.get(f"/api/environment?session_id={session_id}")
            assert env_res.status_code == 200
            assert env_res.json()["ambient_temp_c"] == pytest.approx(46.0)

            # Loading a prototype must also preserve 46 C ambient and return applied_legacy_specs
            load_res = client.post("/api/design/v2/prototypes/tata_punch_ev_40/load")
            assert load_res.status_code == 200
            load_data = load_res.json()
            assert "applied_legacy_specs" in load_data
            assert load_data["applied_legacy_specs"]["cooling_loop"] == "single_circuit_liquid"
            assert load_data["simulator_profile"]["wheel_radius_m"] == pytest.approx(0.325)

            post_load = [ws.receive_json() for _ in range(8)]
            assert post_load[-1]["environment"]["ambient_temp_c"] == pytest.approx(46.0)


def test_hardware_mapping_voltage_rules_and_thermal_soak_floor() -> None:
    punch = get_prototype("tata_punch_ev_40")
    nexon = get_prototype("tata_nexon_ev_45")
    vitara61 = get_prototype("maruti_evitara_61")
    assert punch is not None and nexon is not None and vitara61 is not None

    # 1. Wheel radius propagates per body style
    for proto, expected_r in (
        (punch, BODY_STYLE_OFFSETS["micro_suv"]["wheel_radius_m"]),
        (nexon, BODY_STYLE_OFFSETS["compact_suv"]["wheel_radius_m"]),
        (vitara61, BODY_STYLE_OFFSETS["midsize_suv"]["wheel_radius_m"]),
    ):
        cfg, _, _, _ = build_simulation_config_from_design(
            proto.selected_parts, prototype_id=proto.prototype_id
        )
        sim = EVSimulator(cfg)
        assert sim.profile.wheel_radius_m == pytest.approx(expected_r)

    # 2. Single chiller vs dual chiller & drum vs disc brake map to distinct specs/modifiers
    drum_parts = dict(nexon.selected_parts)
    drum_parts["brake_system"] = "brakes_front_disc_rear_drum"
    drum_parts["cooling_loop"] = "cooling_single_chiller"
    cfg_drum, _, _, _ = build_simulation_config_from_design(drum_parts, prototype_id="tata_nexon_ev_45")
    cfg_dual, _, _, _ = build_simulation_config_from_design(nexon.selected_parts, prototype_id="tata_nexon_ev_45")
    assert cfg_drum.part_specs["cooling_loop"] == "single_circuit_liquid"
    assert cfg_dual.part_specs["cooling_loop"] == "dual_loop_liquid"
    assert cfg_drum.part_specs["brake_system"] == "front_disc_rear_drum"
    assert cfg_dual.part_specs["brake_system"] == "cast_iron"
    assert cfg_drum.apply_legacy_mass_deltas is False

    sim_drum = EVSimulator(cfg_drum)
    sim_dual = EVSimulator(cfg_dual)
    assert sim_drum.parts_health.get_modifiers(sim_drum.environment).cooling_mult < sim_dual.parts_health.get_modifiers(sim_dual.environment).cooling_mult

    # 3. L2 ADAS aux load & non-legacy drivetrain efficiency propagate into EVSimulator
    cfg_vitara, _, specs_vitara, _ = build_simulation_config_from_design(
        vitara61.selected_parts, prototype_id="maruti_evitara_61"
    )
    sim_vitara = EVSimulator(cfg_vitara)
    assert specs_vitara.extra_aux_load_w == pytest.approx(55.0)
    assert sim_vitara.profile.auxiliary_load_w == pytest.approx(705.0)
    assert sim_vitara.profile.drivetrain_mechanical_efficiency > 0.97
    assert cfg_vitara.extra_powertrain_eff_delta > 0.0

    # 4. NMC vs LFP chemistry differentiates voltage curve and thermal envelope
    nmc_parts = dict(nexon.selected_parts)
    nmc_parts["battery_pack"] = "nmc_55"
    cfg_nmc, _, _, _ = build_simulation_config_from_design(
        nmc_parts, prototype_id="tata_nexon_ev_45", initial_soc_pct=95.0
    )
    cfg_lfp, _, _, _ = build_simulation_config_from_design(
        nexon.selected_parts, prototype_id="tata_nexon_ev_45", initial_soc_pct=95.0
    )
    sim_nmc = EVSimulator(cfg_nmc)
    sim_lfp = EVSimulator(cfg_lfp)
    assert sim_nmc.profile.battery_chemistry == "nmc"
    assert sim_lfp.profile.battery_chemistry == "lfp"
    # NMC has steeper SoC->OCV slope than flat LFP at 95% SoC relative to nominal
    nmc_ratio = sim_nmc.battery.snapshot().pack_voltage_v / sim_nmc.profile.nominal_voltage_v
    lfp_ratio = sim_lfp.battery.snapshot().pack_voltage_v / sim_lfp.profile.nominal_voltage_v
    assert nmc_ratio > lfp_ratio + 0.05
    nmc_detail = sim_nmc.parts_health.serialize_part_detail("battery_pack")
    lfp_detail = sim_lfp.parts_health.serialize_part_detail("battery_pack")
    assert nmc_detail["operating_limits"]["max_safe_temp_c"] < lfp_detail["operating_limits"]["max_safe_temp_c"]

    # 5. Non-motor HV voltage mismatch triggers compatibility warnings & auto_fix resolves it
    bad_obc = dict(nexon.selected_parts)
    bad_obc["battery_pack"] = "lfp_30"  # 320 V
    bad_obc["obc_charger"] = "obc_11kw"  # 340-480 V
    val_res = validate_design_build(bad_obc, prototype_id="tata_nexon_ev_45")
    assert val_res.compatible is False
    codes = {w.code for w in val_res.warnings}
    assert "HV_VOLTAGE_MISMATCH_OBC_CHARGER" in codes
    fixed = {**bad_obc, **val_res.auto_fix_patch}
    assert validate_design_build(fixed, prototype_id="tata_nexon_ev_45").compatible is True

    # 6. Thermal soak never drops below 45.0 C ambient and range summary reflects 31 C
    tb = run_design_test_bench(nexon.selected_parts, prototype_id="tata_nexon_ev_45")
    by_id = {b.benchmark_id: b for b in tb.benchmarks}
    assert by_id["summer_thermal_soak"].measured_value >= 45.0
    assert "31°C" in by_id["indian_mixed_range"].plain_summary
