import json
from pathlib import Path
import time

from fastapi.testclient import TestClient
import jsonschema
import pytest

from app.api.main import app

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "shared" / "telemetry_contract.json"


def _load_contract_schema() -> dict[str, object]:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def test_catalog_has_24_parts_across_6_categories_with_beginner_metadata() -> None:
    with TestClient(app) as client:
        res = client.get("/api/design/v2/catalog")
        assert res.status_code == 200
        data = res.json()

        assert data["total_categories"] == 6
        assert data["total_parts"] == 24
        categories = data["categories"]
        parts = data["parts"]
        assert len(categories) == 6
        assert len(parts) == 24

        expected_category_ids = {
            "energy_charging",
            "powertrain_drive",
            "power_electronics",
            "thermal_cabin",
            "chassis_brakes",
            "body_safety",
        }
        assert {c["category_id"] for c in categories} == expected_category_ids
        for cat in categories:
            assert cat["parts_count"] == 4
            assert len(cat["part_ids"]) == 4

        seen_part_ids: set[str] = set()
        for part in parts:
            seen_part_ids.add(part["part_id"])
            assert len(part["plain_role"].strip()) > 10
            assert len(part["options"]) >= 2
            for opt in part["options"]:
                assert len(opt["plain_summary"].strip()) > 10
                assert len(opt["india_tip"].strip()) > 10
                assert len(opt["badge"].strip()) >= 2
                assert opt["mass_kg"] > 0
                assert opt["cost_inr_lakhs"] > 0
                assert isinstance(opt["efficiency_delta_pct"], (int, float))
                assert len(opt["thermal_rating"].strip()) >= 4
                v_range = opt["compatible_voltage_range"]
                assert isinstance(v_range, list) and len(v_range) == 2 and v_range[0] < v_range[1]

        assert len(seen_part_ids) == 24


def test_prototypes_load_updates_simulator_and_pushes_websocket_updates() -> None:
    schema = _load_contract_schema()

    with TestClient(app) as client:
        protos_res = client.get("/api/design/v2/prototypes")
        assert protos_res.status_code == 200
        protos_data = protos_res.json()
        assert protos_data["total_prototypes"] == 5
        proto_ids = {p["prototype_id"] for p in protos_data["prototypes"]}
        assert proto_ids == {
            "tata_nexon_ev_45",
            "tata_punch_ev_40",
            "maruti_evitara_49",
            "maruti_evitara_61",
            "beginner_custom_starter",
        }
        expected_arch_keys = {
            "body_archetype",
            "wheelbase_mm",
            "track_width_mm",
            "ground_clearance_mm",
            "roof_height_mm",
            "front_fascia_style",
            "wheel_spoke_style",
            "paint_finish_preset",
            "aero_package",
        }
        assert len({p["visual_architecture"]["body_archetype"] for p in protos_data["prototypes"]}) == 5
        assert len({p["visual_architecture"]["front_fascia_style"] for p in protos_data["prototypes"]}) == 5
        assert len({p["visual_architecture"]["wheel_spoke_style"] for p in protos_data["prototypes"]}) == 5
        for proto in protos_data["prototypes"]:
            assert expected_arch_keys.issubset(proto["visual_architecture"].keys())
            assert expected_arch_keys.issubset(proto["proportions"].keys())

        assert client.post("/api/design/v2/prototypes/does_not_exist/load").status_code == 404

        with client.websocket_connect("/ws/design/v2") as ws_design, client.websocket_connect(
            "/ws/telemetry"
        ) as ws_telemetry:
            initial_msg = ws_design.receive_json()
            assert initial_msg["type"] == "design_v2_state"
            assert initial_msg["bom"]["installed_parts_count"] == 24

            # Load Tata Nexon.ev 45
            nexon_res = client.post("/api/design/v2/prototypes/tata_nexon_ev_45/load")
            assert nexon_res.status_code == 200
            nexon_data = nexon_res.json()
            assert nexon_data["bom"]["installed_parts_count"] == 24
            assert nexon_data["bom"]["total_parts_count"] == 24
            assert nexon_data["proportions"]["wheelbase_mm"] == 2498
            assert nexon_data["proportions"]["ground_clearance_mm"] == 190
            assert nexon_data["proportions"]["body_style"] == "compact_suv"

            nexon_sim = app.state.rest_sim
            assert nexon_sim.profile.pack_capacity_kwh == pytest.approx(45.0)
            assert nexon_sim.profile.peak_power_w == pytest.approx(106_000.0)
            assert nexon_sim.profile.peak_torque_nm == pytest.approx(215.0)
            nexon_mass = nexon_sim.profile.mass_kg
            assert 1500.0 <= nexon_mass <= 1600.0

            ws_nexon = ws_design.receive_json()
            assert ws_nexon["type"] == "prototype_loaded"
            assert ws_nexon["prototype_id"] == "tata_nexon_ev_45"
            assert ws_nexon["simulator_profile"]["pack_capacity_kwh"] == pytest.approx(45.0)

            # Load Maruti e VITARA 61
            vitara_res = client.post("/api/design/v2/prototypes/maruti_evitara_61/load")
            assert vitara_res.status_code == 200
            vitara_data = vitara_res.json()
            assert vitara_data["proportions"]["wheelbase_mm"] == 2700
            assert vitara_data["proportions"]["body_style"] == "midsize_suv"
            assert vitara_data["selected_parts"]["adas_tcu_suite"] == "safety_l2_adas_tcu"

            vitara_sim = app.state.rest_sim
            assert vitara_sim.profile.pack_capacity_kwh == pytest.approx(61.1)
            assert vitara_sim.profile.nominal_voltage_v == pytest.approx(400.0)
            assert vitara_sim.profile.peak_power_w == pytest.approx(128_000.0)
            assert vitara_sim.profile.peak_torque_nm == pytest.approx(193.0)
            assert vitara_sim.profile.mass_kg > nexon_mass + 120.0

            ws_vitara = ws_design.receive_json()
            assert ws_vitara["type"] == "prototype_loaded"
            assert ws_vitara["prototype_id"] == "maruti_evitara_61"
            assert ws_vitara["simulator_profile"]["pack_capacity_kwh"] == pytest.approx(61.1)
            assert ws_vitara["simulator_profile"]["peak_power_kw"] == pytest.approx(128.0)

            # Verify live /ws/telemetry stream picked up the 400V / 61.1 kWh build without schema drift
            frames = [ws_telemetry.receive_json() for _ in range(4)]
            latest_frame = frames[-1]
            jsonschema.validate(instance=latest_frame, schema=schema)
            assert latest_frame["visual_architecture"]["body_archetype"] == "coupe_suv"
            assert latest_frame["visual_architecture"]["wheel_spoke_style"] == "twin_blade_sport"
            assert latest_frame["pack_voltage_v"] > 380.0
            parts_map = {p["part_id"]: p for p in latest_frame["parts"]}
            assert parts_map["traction_inverter"]["active_spec"] == "sic_performance"
            assert parts_map["hvac_heat_pump"]["active_spec"] == "heat_pump_r1234yf"


def test_compatibility_checker_catches_mismatch_and_autofix_resolves_it() -> None:
    with TestClient(app) as client:
        protos = client.get("/api/design/v2/prototypes").json()["prototypes"]
        starter = next(p for p in protos if p["prototype_id"] == "beginner_custom_starter")
        mismatched = dict(starter["selected_parts"])
        mismatched["pmsm_motor"] = "pmsm_128kw"
        mismatched["battery_pack"] = "lfp_30"
        mismatched["ccs2_charge_port"] = "ccs2_100kw"
        mismatched["battery_thermal_plate"] = "plate_std_alu"

        val_res = client.post(
            "/api/design/v2/validate",
            json={"selected_parts": mismatched, "prototype_id": "beginner_custom_starter"},
        )
        assert val_res.status_code == 200
        val_data = val_res.json()
        assert val_data["compatible"] is False
        assert val_data["bom"]["installed_parts_count"] == 24
        assert val_data["bom"]["total_parts_count"] == 24
        assert len(val_data["warnings"]) >= 2
        codes = {w["code"] for w in val_data["warnings"]}
        assert "MOTOR_PACK_UNDERSIZED" in codes
        assert "FAST_CHARGE_WEAK_THERMAL_PLATE" in codes
        assert len(val_data["auto_fix_patch"]) >= 2

        fixed_parts = {**mismatched, **val_data["auto_fix_patch"]}
        reval_res = client.post(
            "/api/design/v2/validate",
            json={"selected_parts": fixed_parts, "prototype_id": "beginner_custom_starter"},
        )
        assert reval_res.status_code == 200
        reval_data = reval_res.json()
        assert reval_data["compatible"] is True
        assert reval_data["warnings"] == []
        assert reval_data["auto_fix_patch"] == {}

        # Apply with auto_fix=True directly updates live simulator safely
        apply_res = client.post(
            "/api/design/v2/apply",
            json={
                "selected_parts": mismatched,
                "prototype_id": "beginner_custom_starter",
                "auto_fix": True,
            },
        )
        assert apply_res.status_code == 200
        apply_data = apply_res.json()
        assert apply_data["status"] == "applied"
        assert apply_data["validation"]["compatible"] is True
        assert apply_data["simulator_profile"]["peak_power_kw"] == pytest.approx(128.0)
        assert apply_data["simulator_profile"]["pack_capacity_kwh"] >= 48.8


def test_bench_runs_under_1500ms_and_returns_realistic_indian_ev_results() -> None:
    with TestClient(app) as client:
        for proto_id, min_range_km, max_range_km in (
            ("tata_nexon_ev_45", 290.0, 440.0),
            ("tata_punch_ev_40", 260.0, 410.0),
            ("maruti_evitara_61", 400.0, 540.0),
        ):
            t0 = time.perf_counter()
            res = client.post(
                "/api/design/v2/test-bench",
                json={"prototype_id": proto_id},
            )
            elapsed_s = time.perf_counter() - t0
            assert res.status_code == 200
            assert elapsed_s < 1.5, f"{proto_id} test bench took {elapsed_s:.3f}s"

            data = res.json()
            assert data["execution_time_ms"] < 1500.0
            assert len(data["benchmarks"]) == 4

            by_id = {b["benchmark_id"]: b for b in data["benchmarks"]}
            accel_s = by_id["accel_0_100"]["measured_value"]
            range_km = by_id["indian_mixed_range"]["measured_value"]
            batt_temp_c = by_id["summer_thermal_soak"]["measured_value"]
            clearance = by_id["rough_road_clearance"]["measured_value"]

            assert 6.5 <= accel_s <= 11.5
            assert min_range_km <= range_km <= max_range_km
            assert 25.0 <= batt_temp_c <= 47.9
            assert 70.0 <= clearance <= 99.0
            assert by_id["summer_thermal_soak"]["status"] == "PASS"
            assert by_id["summer_thermal_soak"]["details"]["delta_t_c"] <= 3.0

        # Test modified build delta comparison against baseline
        protos = client.get("/api/design/v2/prototypes").json()["prototypes"]
        nexon = next(p for p in protos if p["prototype_id"] == "tata_nexon_ev_45")
        upgraded = dict(nexon["selected_parts"])
        upgraded["traction_inverter"] = "inverter_sic"
        upgraded["hvac_heat_pump"] = "hvac_heat_pump_pro"
        upgraded["underbody_skid_plate"] = "skid_composite_impact"

        t0 = time.perf_counter()
        mod_res = client.post(
            "/api/design/v2/test-bench",
            json={"prototype_id": "tata_nexon_ev_45", "selected_parts": upgraded},
        )
        assert (time.perf_counter() - t0) < 1.5
        assert mod_res.status_code == 200
        cmp_data = mod_res.json()["baseline_comparison"]
        assert cmp_data["baseline_prototype_id"] == "tata_nexon_ev_45"
        assert cmp_data["range_delta_km"] > 0.0
        assert cmp_data["clearance_score_delta"] > 0.0

        # Test thermal soak WARN (weak cooling) and FAIL (>= 53 C overload) tiers
        starter = next(p for p in protos if p["prototype_id"] == "beginner_custom_starter")
        weak_cool = dict(starter["selected_parts"])
        weak_cool["cooling_loop"] = "cooling_single_chiller"
        weak_cool["battery_thermal_plate"] = "plate_std_alu"
        weak_cool["radiator_fan_module"] = "fan_single_speed"
        weak_res = client.post(
            "/api/design/v2/test-bench",
            json={"prototype_id": "beginner_custom_starter", "selected_parts": weak_cool},
        )
        assert weak_res.status_code == 200
        weak_therm = next(
            b for b in weak_res.json()["benchmarks"] if b["benchmark_id"] == "summer_thermal_soak"
        )
        assert weak_therm["status"] == "WARN"

        severe_overload = dict(weak_cool)
        severe_overload["pmsm_motor"] = "pmsm_128kw"
        severe_overload["battery_pack"] = "lfp_30"
        fail_res = client.post(
            "/api/design/v2/test-bench",
            json={"prototype_id": "beginner_custom_starter", "selected_parts": severe_overload},
        )
        assert fail_res.status_code == 200
        fail_therm = next(
            b for b in fail_res.json()["benchmarks"] if b["benchmark_id"] == "summer_thermal_soak"
        )
        assert fail_therm["measured_value"] >= 53.0
        assert fail_therm["status"] == "FAIL"


def test_partial_bom_counting_and_design_ws_commands() -> None:
    with TestClient(app) as client:
        protos = client.get("/api/design/v2/prototypes").json()["prototypes"]
        nexon = next(p for p in protos if p["prototype_id"] == "tata_nexon_ev_45")
        partial_parts = dict(nexon["selected_parts"])
        del partial_parts["adas_tcu_suite"]
        del partial_parts["underbody_skid_plate"]

        val_res = client.post(
            "/api/design/v2/validate",
            json={"selected_parts": partial_parts, "prototype_id": "tata_nexon_ev_45"},
        )
        assert val_res.status_code == 200
        val_data = val_res.json()
        assert val_data["bom"]["installed_parts_count"] == 22
        assert val_data["bom"]["total_parts_count"] == 24
        body_cat = next(
            c for c in val_data["bom"]["category_counts"] if c["category_id"] == "body_safety"
        )
        assert body_cat["installed"] == 2
        assert body_cat["total"] == 4
        assert set(val_data["auto_fix_patch"].keys()) == {"adas_tcu_suite", "underbody_skid_plate"}

        with client.websocket_connect("/ws/design/v2") as ws:
            hello = ws.receive_json()
            assert hello["type"] == "design_v2_state"

            ws.send_json({"type": "load_prototype", "prototype_id": "tata_punch_ev_40"})
            loaded = ws.receive_json()
            assert loaded["type"] == "prototype_loaded"
            assert loaded["prototype_id"] == "tata_punch_ev_40"
            assert loaded["proportions"]["body_style"] == "micro_suv"

            ws.send_json({"type": "run_test_bench", "prototype_id": "tata_punch_ev_40"})
            tb_msg = ws.receive_json()
            assert tb_msg["type"] == "test_bench_result"
            assert tb_msg["test_bench"]["execution_time_ms"] < 1500.0
            assert len(tb_msg["test_bench"]["benchmarks"]) == 4


def test_custom_diy_empty_shell_and_body_style_workflow() -> None:
    with TestClient(app) as client:
        # 1. Start from completely empty 0/24 custom Mid-Size SUV shell
        empty_res = client.post(
            "/api/design/v2/validate",
            json={
                "selected_parts": {},
                "prototype_id": None,
                "body_style": "midsize_suv",
            },
        )
        assert empty_res.status_code == 200
        empty_data = empty_res.json()
        assert empty_data["bom"]["installed_parts_count"] == 0
        assert empty_data["bom"]["total_parts_count"] == 24
        assert len(empty_data["bom"]["missing_part_ids"]) == 24
        assert empty_data["proportions"]["body_style"] == "midsize_suv"
        assert empty_data["proportions"]["wheelbase_mm"] == 2700

        # 2. Install custom pack + motor and verify incremental count + test bench works for custom build
        custom_parts = {
            "battery_pack": "lfp_61",
            "pmsm_motor": "pmsm_128kw",
            "traction_inverter": "inverter_sic",
        }
        part_res = client.post(
            "/api/design/v2/validate",
            json={
                "selected_parts": custom_parts,
                "prototype_id": "custom",
                "body_style": "micro_suv",
            },
        )
        assert part_res.status_code == 200
        part_data = part_res.json()
        assert part_data["bom"]["installed_parts_count"] == 3
        assert part_data["proportions"]["body_style"] == "micro_suv"
        assert part_data["vehicle_specs"]["pack_capacity_kwh"] == pytest.approx(61.1)

        tb_custom = client.post(
            "/api/design/v2/test-bench",
            json={
                "selected_parts": custom_parts,
                "prototype_id": None,
                "body_style": "micro_suv",
            },
        )
        assert tb_custom.status_code == 200
        assert len(tb_custom.json()["benchmarks"]) == 4
