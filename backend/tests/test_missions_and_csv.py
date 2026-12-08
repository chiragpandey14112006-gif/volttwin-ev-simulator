from fastapi.testclient import TestClient

from app.api.main import app


def test_24_parts_live_20hz_telemetry_and_sensors() -> None:
    with TestClient(app) as client:
        all_parts_res = client.get("/api/health/all-parts")
        assert all_parts_res.status_code == 200
        body = all_parts_res.json()
        assert body["total_parts"] == 24
        assert len(body["parts"]) == 24
        by_id = {p["part_id"]: p for p in body["parts"]}

        # Verify all newly added 12 sensors exist with expected domain telemetry metrics
        assert "pin_temp_c" in by_id["ccs2_charge_port"]["metrics"]
        assert "oil_temp_c" in by_id["reduction_gearbox"]["metrics"]
        assert "aux_12v_soc_pct" in by_id["aux_12v_battery"]["metrics"]
        assert "cpu_load_pct" in by_id["vcu_controller"]["metrics"]
        assert "adas_power_w" in by_id["adas_tcu_suite"]["metrics"]
        assert "eps_load_a" in by_id["eps_steering_rack"]["metrics"]
        assert "chassis_stress_mpa" in by_id["body_safety_cage"]["metrics"]
        assert "heat_rejected_kw" in by_id["battery_thermal_plate"]["metrics"]
        assert "fan_duty_pct" in by_id["radiator_fan_module"]["metrics"]

        with client.websocket_connect("/ws/telemetry") as ws:
            ws.send_json({"type": "apply_env_preset", "preset_id": "rough_highway_headwind"})
            ws.send_json({"type": "trigger_part_fault", "part_id": "dcdc_converter", "enabled": True})
            frames = [ws.receive_json() for _ in range(10)]
            latest = frames[-1]
            assert len(latest["parts"]) == 12
            assert len(latest["all_parts"]) == 24
            all_map = {p["part_id"]: p for p in latest["all_parts"]}
            # DCDC fault drains 12V aux SoC below initial 96.5%
            assert all_map["aux_12v_battery"]["metrics"]["aux_12v_soc_pct"] < 96.5


def test_guided_lab_missions_lifecycle_and_dtc_win() -> None:
    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            hello = ws.receive_json()
            sid = hello["session_id"]

            list_res = client.get(f"/api/missions?session_id={sid}")
            assert list_res.status_code == 200
            assert len(list_res.json()["missions"]) == 4

            # Launch Mission 1: Hidden DTC Rescue (90s)
            start_res = client.post(f"/api/missions/mission_hidden_dtc_90s/start?session_id={sid}")
            assert start_res.status_code == 200
            m1 = next(m for m in start_res.json()["missions"] if m["mission_id"] == "mission_hidden_dtc_90s")
            assert m1["status"] == "ACTIVE"
            assert m1["checklist"][0]["met"] is False

            # Repair all faults via WebSocket -> verify Mission 1 transitions to PASSED with score
            ws.send_json({"type": "repair_all_parts"})
            for _ in range(30):
                f = ws.receive_json()
                if len(f["active_dtc_alerts"]) == 0:
                    break
            after_res = client.get(f"/api/missions?session_id={sid}")
            m1_after = next(m for m in after_res.json()["missions"] if m["mission_id"] == "mission_hidden_dtc_90s")
            assert m1_after["status"] == "PASSED"
            assert m1_after["score"] >= 600
            assert len(m1_after["checklist"]) == 3
            assert all(c["met"] is True for c in m1_after["checklist"])
            # Subsequent latched poll preserves checklist items cleanly
            latched_res = client.get(f"/api/missions?session_id={sid}")
            m1_latched = next(m for m in latched_res.json()["missions"] if m["mission_id"] == "mission_hidden_dtc_90s")
            assert len(m1_latched["checklist"]) == 3

            # Test Mission 2 (<= 14.5L 45C soak): starts > 14.5L, passes once Punch.ev 40 is loaded
            start_m2 = client.post(f"/api/missions/mission_budget_45c_soak/start?session_id={sid}")
            assert start_m2.status_code == 200
            m2_init = next(m for m in start_m2.json()["missions"] if m["mission_id"] == "mission_budget_45c_soak")
            assert m2_init["status"] == "ACTIVE"
            assert m2_init["checklist"][0]["met"] is False

            load_punch = client.post("/api/design/v2/prototypes/tata_punch_ev_40/load")
            assert load_punch.status_code == 200
            m2_res = client.get(f"/api/missions?session_id={sid}")
            m2_done = next(m for m in m2_res.json()["missions"] if m["mission_id"] == "mission_budget_45c_soak")
            assert m2_done["status"] == "PASSED"
            assert m2_done["score"] >= 750

            reset_res = client.post(f"/api/missions/reset?session_id={sid}")
            assert reset_res.status_code == 200
            assert reset_res.json()["active_mission_id"] is None


def test_csv_telemetry_parse_and_replay_contract() -> None:
    csv_sample = "\n".join(
        [
            "timestamp,speed_kmh,grade_pct,motor_power_kw,regen_power_kw,torque_nm,motor_rpm,pack_voltage_v,pack_current_a,soc_pct,remaining_range_km,thermal_risk_score,vehicle_health_score,max_mod_temp_c,inv_temp_c,motor_temp_c,brake_temp_c,ccs2_pin_temp_c,ambient_temp_c,is_charging,charging_grid_kw,active_faults",
            "0.00,45.2,1.5,24.5,0.0,95.0,4100,352.1,69.5,82.4,284.0,0.08,99.2,31.2,44.0,46.5,32.0,28.0,26.0,0,0.0,",
            "0.05,52.8,-4.0,0.0,14.2,-55.0,4800,358.4,-39.6,82.5,285.2,0.07,99.1,31.4,43.8,46.2,38.0,28.0,26.0,0,0.0,",
        ]
    )
    with TestClient(app) as client:
        res = client.post("/api/telemetry/csv/parse", json={"csv_text": csv_sample})
        assert res.status_code == 200
        body = res.json()
        assert body["frame_count"] == 2
        assert body["duration_s"] == 0.05
        assert body["frames"][0]["speed_kmh"] == 45.2
        assert body["frames"][1]["regen_power_kw"] == 14.2

        # Also validate full 21-frame trip fixture used for CSV replay
        from pathlib import Path
        fixture_csv = (Path(__file__).resolve().parent / "sample_trip_replay.csv").read_text(encoding="utf-8")
        res2 = client.post("/api/telemetry/csv/parse", json={"csv_text": fixture_csv})
        assert res2.status_code == 200
        body2 = res2.json()
        assert body2["frame_count"] == 21
        assert body2["duration_s"] == 1.0
        assert len(body2["frames"][15]["all_parts"]) == 24
        assert body2["frames"][15]["speed_kmh"] == 65.4
        assert body2["frames"][15]["regen_power_kw"] == 29.5
        assert len(body["frames"][1]["all_parts"]) == 24
        assert len(body["frames"][1]["modules"]) == 16
