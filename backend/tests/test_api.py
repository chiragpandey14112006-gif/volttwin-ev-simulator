import json
from pathlib import Path
import time

from fastapi.testclient import TestClient
import jsonschema
import pytest

from app.api.main import app
from app.ml.inference import ModelBundle, create_ml_simulator
from app.physics.simulator import SimulationConfig

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "shared" / "telemetry_contract.json"


def _load_contract_schema() -> dict[str, object]:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def test_rest_endpoints_health_presets_routes_and_metrics() -> None:
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json() == {
            "status": "ok",
            "models_loaded": True,
            "telemetry_hz": 20,
        }

        presets = client.get("/api/presets")
        assert presets.status_code == 200
        preset_data = presets.json()
        preset_ids = {item["id"] for item in preset_data["presets"]}
        assert preset_ids == {"compact_suv_30", "compact_suv_45"}
        assert "custom_bounds" in preset_data

        routes = client.get("/api/routes")
        assert routes.status_code == 200
        route_data = routes.json()
        route_ids = {item["id"] for item in route_data["routes"]}
        assert route_ids == {
            "urban_stop_go",
            "expressway_cruise",
            "ghat_climb",
            "mumbai_pune_corridor",
            "bengaluru_orr_traffic",
            "delhi_jaipur_nh48",
            "manali_rohtang_climb",
        }
        for route in route_data["routes"]:
            assert len(route["points"]) >= 50
            assert "elevation_m" in route["points"][0]

        metrics = client.get("/api/model-metrics")
        assert metrics.status_code == 200
        metrics_data = metrics.json()
        assert metrics_data["thermal_risk_model"]["roc_auc"] > 0.80
        assert metrics_data["dynamic_range_model"]["mae_km"] < 25.0


def test_websocket_telemetry_contract_and_controls() -> None:
    schema = _load_contract_schema()

    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            first_frame = ws.receive_json()
            jsonschema.validate(instance=first_frame, schema=schema)

            ws.send_json({"type": "pause"})
            paused_a = ws.receive_json()
            paused_b = ws.receive_json()
            paused_c = ws.receive_json()
            assert paused_c["timestamp"] == pytest.approx(paused_b["timestamp"])
            assert paused_c["timestamp"] >= paused_a["timestamp"]

            ws.send_json({"type": "set_preset", "profile_id": "compact_suv_30"})
            ws.send_json({"type": "set_route", "route_id": "expressway_cruise"})
            ws.send_json({"type": "set_speed_mult", "speed_multiplier": 5.0})
            ws.send_json({"type": "set_regen", "regen_level": 3})
            ws.send_json({"type": "set_ambient", "ambient_temp_c": 32.0})
            ws.send_json({"type": "play"})

            frames = [ws.receive_json() for _ in range(8)]
            for frame in frames:
                jsonschema.validate(instance=frame, schema=schema)
            assert frames[-1]["timestamp"] > frames[0]["timestamp"]

            ws.send_json(
                {
                    "type": "update_custom_params",
                    "params": {
                        "mass_kg": 1650.0,
                        "nominal_voltage_v": 600.0,
                        "ambient_temp_c": 34.0,
                    },
                }
            )
            ws.send_json({"type": "set_drive_input", "mode": "manual", "throttle": 0.8, "brake": 0.0})
            manual_frames = [ws.receive_json() for _ in range(6)]
            for frame in manual_frames:
                jsonschema.validate(instance=frame, schema=schema)
            assert manual_frames[-1]["speed_kmh"] > 0.0
            assert manual_frames[-1]["pack_voltage_v"] > 450.0

            ws.send_json({"type": "set_preset", "profile_id": "compact_suv_30"})
            preset_frames = [ws.receive_json() for _ in range(6)]
            assert preset_frames[-1]["pack_voltage_v"] < 360.0

            ws.send_json({"type": "reset"})
            reset_frames = [ws.receive_json() for _ in range(4)]
            assert min(f["timestamp"] for f in reset_frames) < frames[-1]["timestamp"]


def test_websocket_fault_injection_elevates_thermal_risk_score() -> None:
    schema = _load_contract_schema()

    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            ws.send_json({"type": "set_route", "route_id": "expressway_cruise"})
            ws.send_json({"type": "set_speed_mult", "speed_multiplier": 5.0})

            baseline_frames = [ws.receive_json() for _ in range(15)]
            baseline_risk = sum(f["thermal_risk_score"] for f in baseline_frames[-5:]) / 5.0

            ws.send_json({"type": "toggle_fault", "fault": "hot_cell_mod04", "enabled": True})
            ws.send_json({"type": "toggle_fault", "fault": "coolant_pump_failure", "enabled": True})
            ws.send_json({"type": "toggle_fault", "fault": "aggressive_thermal_load", "enabled": True})

            fault_frames = [ws.receive_json() for _ in range(35)]
            for frame in fault_frames:
                jsonschema.validate(instance=frame, schema=schema)

            peak_risk = max(f["thermal_risk_score"] for f in fault_frames[-10:])
            assert "hot_cell_mod04" in fault_frames[-1]["active_faults"]
            assert "coolant_pump_failure" in fault_frames[-1]["active_faults"]
            assert peak_risk > baseline_risk + 0.25
            assert peak_risk > 0.50


def test_websocket_ghat_climb_faults_and_live_drive_regen() -> None:
    validator = jsonschema.Draft202012Validator(_load_contract_schema())

    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            ws.send_json({"type": "set_route", "route_id": "ghat_climb"})
            ws.send_json({"type": "set_speed_mult", "speed_multiplier": 5.0})
            baseline_frames = [ws.receive_json() for _ in range(10)]
            baseline_risk = baseline_frames[-1]["thermal_risk_score"]

            ws.send_json({"type": "toggle_fault", "fault": "hot_cell_mod04", "enabled": True})
            ws.send_json({"type": "toggle_fault", "fault": "coolant_pump_failure", "enabled": True})

            frames = [ws.receive_json() for _ in range(140)]
            for frame in frames:
                validator.validate(frame)

            last_frame = frames[-1]
            mod04_temp = last_frame["modules"][4]["temp_c"]
            mod00_temp = last_frame["modules"][0]["temp_c"]
            assert mod04_temp > mod00_temp + 1.0
            assert last_frame["thermal_risk_score"] > baseline_risk + 0.25
            assert last_frame["thermal_risk_score"] > 0.50

            ws.send_json({"type": "reset"})
            ws.send_json({"type": "set_speed_mult", "speed_multiplier": 2.0})
            ws.send_json({"type": "set_regen", "regen_level": 3})
            ws.send_json({"type": "set_drive_input", "mode": "manual", "throttle": 1.0, "brake": 0.0})

            post_reset = ws.receive_json()
            while post_reset["timestamp"] > 1.0:
                post_reset = ws.receive_json()

            accel_frames = [post_reset, *(ws.receive_json() for _ in range(20))]
            assert accel_frames[-1]["speed_kmh"] > 15.0
            assert accel_frames[-1]["motor_power_kw"] > 10.0

            ws.send_json({"type": "set_drive_input", "mode": "manual", "throttle": 0.0, "brake": 0.35})
            brake_frames = [ws.receive_json() for _ in range(8)]
            assert any(f["regen_power_kw"] > 1.0 for f in brake_frames)


def test_online_ml_inference_latency_under_10ms_per_tick() -> None:
    bundle = ModelBundle()
    sim = create_ml_simulator(
        bundle,
        config=SimulationConfig(
            profile_id="compact_suv_45",
            route_id="ghat_climb",
            mode="route",
        ),
    )

    sim.step(20)

    num_ticks = 200
    t0 = time.perf_counter()
    for _ in range(num_ticks):
        frame = sim.step(1)
        risk = frame["thermal_risk_score"]
        assert isinstance(risk, float) and 0.0 <= risk <= 1.0
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    ms_per_tick = elapsed_ms / num_ticks

    assert ms_per_tick < 10.0

