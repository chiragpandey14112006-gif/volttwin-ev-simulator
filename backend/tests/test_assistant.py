from fastapi.testclient import TestClient

from app.api.main import app


def test_ask_volttwin_deterministic_offline_scenarios() -> None:
    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            hello = ws.receive_json()
            sid = hello["session_id"]

            # 1. Monsoon range drop analysis
            ws.send_json({"type": "apply_env_preset", "preset_id": "monsoon_ghat"})
            for _ in range(5):
                ws.receive_json()

            r_monsoon = client.post(
                "/api/assistant/ask",
                json={
                    "question": "Why did my range drop in Monsoon mode?",
                    "session_id": sid,
                },
            )
            assert r_monsoon.status_code == 200
            monsoon_body = r_monsoon.json()
            assert monsoon_body["intent"] == "range_environment"
            assert monsoon_body["engine_mode"] == "deterministic_local"
            assert "Wet Monsoon" in monsoon_body["headline"] or any(
                "1.20x" in line for line in monsoon_body["answer_lines"]
            )
            assert len(monsoon_body["evidence_badges"]) >= 3

            # 2. Top 2 upgrades for range per rupee on starter build
            client.post("/api/design/v2/prototypes/beginner_custom_starter/load")
            r_upgrade = client.post(
                "/api/assistant/ask",
                json={
                    "question": "Which 2 upgrades give the best range per rupee?",
                    "session_id": sid,
                },
            )
            assert r_upgrade.status_code == 200
            up_body = r_upgrade.json()
            assert up_body["intent"] == "upgrade_roi"
            assert len(up_body["answer_lines"]) == 2
            assert "#1 " in up_body["answer_lines"][0]
            assert "#2 " in up_body["answer_lines"][1]
            assert "km/₹1L" in up_body["answer_lines"][0]

            # 3. Regen limits under L0 / wet traction
            ws.send_json({"type": "set_regen", "regen_level": 0})
            for _ in range(4):
                ws.receive_json()
            r_regen = client.post(
                "/api/assistant/ask",
                json={"question": "Why is my regen limited right now?", "session_id": sid},
            )
            assert r_regen.status_code == 200
            regen_body = r_regen.json()
            assert regen_body["intent"] == "regen_limits"
            assert any("L0" in line for line in regen_body["answer_lines"])

            # 4. Explain active DTC codes
            ws.send_json({"type": "trigger_part_fault", "part_id": "cooling_loop", "enabled": True})
            for _ in range(6):
                ws.receive_json()
            r_dtc = client.post(
                "/api/assistant/ask",
                json={"question": "Explain my active DTC codes", "session_id": sid},
            )
            assert r_dtc.status_code == 200
            dtc_body = r_dtc.json()
            assert dtc_body["intent"] == "dtc_thermal_faults"
            assert any("P2681" in line for line in dtc_body["answer_lines"])

            # 5. General fallback status
            r_gen = client.post(
                "/api/assistant/ask",
                json={"question": "Give me a live vehicle summary", "session_id": sid},
            )
            assert r_gen.status_code == 200
            assert r_gen.json()["intent"] == "general_telemetry"
