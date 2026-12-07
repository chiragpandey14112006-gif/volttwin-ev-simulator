import json
from pathlib import Path

from fastapi.testclient import TestClient
import jsonschema
import pytest

from app.api.main import app
from app.design.prototypes import get_prototype
from app.design.validator import build_simulation_config_from_design
from app.physics.charging import ChargingConfig, estimate_charging_etas_min
from app.physics.environment import EnvironmentConfig
from app.physics.profiles import build_vehicle_profile
from app.physics.simulator import EVSimulator, SimulationConfig

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "shared" / "telemetry_contract.json"


def _load_schema() -> dict[str, object]:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def test_charging_etas_match_indian_ev_baselines() -> None:
    nexon = get_prototype("tata_nexon_ev_45")
    vitara61 = get_prototype("maruti_evitara_61")
    assert nexon is not None and vitara61 is not None

    nexon_cfg, _, _, _ = build_simulation_config_from_design(
        nexon.selected_parts, prototype_id="tata_nexon_ev_45"
    )
    nexon_prof = build_vehicle_profile(nexon_cfg.profile_id, nexon_cfg.custom_overrides)
    nx_dc_80, _ = estimate_charging_etas_min(
        current_soc=0.10,
        profile=nexon_prof,
        config=ChargingConfig(charger_id="dc_highway_60kw"),
        obc_eff=0.955,
        min_mod_temp_c=28.0,
        max_mod_temp_c=30.0,
        ccs2_pin_temp_c=30.0,
        obc_temp_c=30.0,
    )
    _, nx_ac_100 = estimate_charging_etas_min(
        current_soc=0.10,
        profile=nexon_prof,
        config=ChargingConfig(charger_id="ac_wallbox_7_2kw"),
        obc_eff=0.955,
        min_mod_temp_c=28.0,
        max_mod_temp_c=30.0,
        ccs2_pin_temp_c=30.0,
        obc_temp_c=30.0,
    )
    assert 36.0 <= nx_dc_80 <= 44.0
    assert 370.0 <= nx_ac_100 <= 425.0  # ~6.2h - 7.1h (nominal ~6.6h)

    v_cfg, _, _, _ = build_simulation_config_from_design(
        vitara61.selected_parts, prototype_id="maruti_evitara_61"
    )
    v_prof = build_vehicle_profile(v_cfg.profile_id, v_cfg.custom_overrides)
    v_dc60_80, _ = estimate_charging_etas_min(
        current_soc=0.10,
        profile=v_prof,
        config=ChargingConfig(charger_id="dc_highway_60kw"),
        obc_eff=0.955,
        min_mod_temp_c=28.0,
        max_mod_temp_c=30.0,
        ccs2_pin_temp_c=30.0,
        obc_temp_c=30.0,
    )
    v_dc120_80, _ = estimate_charging_etas_min(
        current_soc=0.10,
        profile=v_prof,
        config=ChargingConfig(charger_id="dc_ultrafast_120kw"),
        obc_eff=0.955,
        min_mod_temp_c=28.0,
        max_mod_temp_c=30.0,
        ccs2_pin_temp_c=30.0,
        obc_temp_c=30.0,
    )
    _, v_ac_100 = estimate_charging_etas_min(
        current_soc=0.10,
        profile=v_prof,
        config=ChargingConfig(charger_id="ac_wallbox_7_2kw"),
        obc_eff=0.955,
        min_mod_temp_c=28.0,
        max_mod_temp_c=30.0,
        ccs2_pin_temp_c=30.0,
        obc_temp_c=30.0,
    )
    assert 42.0 <= v_dc60_80 <= 52.0
    assert v_dc120_80 < v_dc60_80 - 5.0
    assert 500.0 <= v_ac_100 <= 575.0  # ~8.3h - 9.6h (nominal ~9.0h)


def test_obc_and_ccs2_limits_and_tariffs_with_solar_discount() -> None:
    nexon = get_prototype("tata_nexon_ev_45")
    assert nexon is not None
    parts_3kw = dict(nexon.selected_parts)
    parts_3kw["obc_charger"] = "obc_3_3kw"
    parts_3kw["ccs2_charge_port"] = "ccs2_50kw"
    cfg, _, _, _ = build_simulation_config_from_design(
        parts_3kw, prototype_id="tata_nexon_ev_45", initial_soc_pct=20.0
    )
    sim = EVSimulator(cfg.model_copy(update={"mode": "charging"}))

    # 7.2 kW Wallbox bottlenecked by 3.3 kW OBC + Home INR 7/kWh tariff (0% GST)
    sim.set_charging_config(charger_id="ac_wallbox_7_2kw", solar_hours_discount=False)
    ac_frame = sim.step(20)
    ac_ch = ac_frame["charging"]
    assert isinstance(ac_ch, dict)
    assert ac_ch["is_charging"] is True
    assert ac_ch["grid_power_kw"] == pytest.approx(3.3, abs=0.1)
    assert ac_ch["effective_tariff_inr_kwh"] == pytest.approx(7.0)

    # Solar-hours discount applies 25% rebate
    sim.set_charging_config(solar_hours_discount=True)
    ac_solar = sim.step(20)["charging"]
    assert ac_solar["effective_tariff_inr_kwh"] == pytest.approx(5.25)

    # 120 kW Ultra-Fast DC bottlenecked by 50 kW CCS2 port + INR 19/kWh + 18% GST
    sim.set_charging_config(
        charger_id="dc_ultrafast_120kw",
        solar_hours_discount=False,
        reset_session=True,
    )
    dc_frame = sim.step(40)
    dc_ch = dc_frame["charging"]
    assert dc_ch["grid_power_kw"] <= 50.1
    assert dc_ch["grid_power_kw"] >= 47.0
    assert dc_ch["effective_tariff_inr_kwh"] == pytest.approx(22.42, abs=0.05)
    assert dc_frame["soc_pct"] > 20.0
    assert dc_frame["pack_current_a"] < 0.0
    assert dc_ch["session_cost_inr"] > 0.0


def test_summer_pin_heating_throttles_and_fans_ramp_up() -> None:
    sim = EVSimulator(
        SimulationConfig(
            profile_id="compact_suv_45",
            mode="charging",
            environment=EnvironmentConfig(
                ambient_temp_c=45.0,
                solar_load_wm2=1050.0,
                hvac_mode="comfort",
            ),
            charging=ChargingConfig(charger_id="dc_ultrafast_120kw", target_soc_pct=95.0),
        )
    )
    sim.set_charging_config(soc_pct=15.0)
    # Force hot CCS2 pin soak scenario to verify pin thermal throttling & cooling fan ramp
    sim.charging.ccs2_pin_temp_c = 71.0
    frame = sim.step(40)
    ch = frame["charging"]
    assert ch["thermal_throttling"] is True
    assert "CCS2 pin" in ch["throttle_reason"]
    cool_part = next(p for p in frame["parts"] if p["part_id"] == "cooling_loop")
    assert cool_part["metrics"]["pump_duty_pct"] > 50.0


def test_charging_rest_and_websocket_contract() -> None:
    schema = _load_schema()

    with TestClient(app) as client:
        with client.websocket_connect("/ws/telemetry") as ws:
            hello = ws.receive_json()
            jsonschema.validate(instance=hello, schema=schema)
            sid = hello["session_id"]

            prof_res = client.get(f"/api/charging/profiles?session_id={sid}")
            assert prof_res.status_code == 200
            prof_data = prof_res.json()
            assert len(prof_data["profiles"]) == 4
            assert len(prof_data["cc_cv_curve"]) == 19  # 10%..100% step 5%

            put_res = client.put(
                f"/api/charging/config?session_id={sid}",
                json={
                    "charger_id": "dc_highway_60kw",
                    "target_soc_pct": 85.0,
                    "solar_hours_discount": True,
                    "active": True,
                    "soc_pct": 25.0,
                },
            )
            assert put_res.status_code == 200
            put_data = put_res.json()
            assert put_data["current"]["is_charging"] is True
            assert put_data["current"]["solar_hours_discount"] is True

            ws.send_json({"type": "set_speed_mult", "speed_multiplier": 5.0})
            frames = [ws.receive_json() for _ in range(8)]
            for f in frames:
                jsonschema.validate(instance=f, schema=schema)

            latest = frames[-1]
            assert latest["speed_kmh"] == pytest.approx(0.0)
            assert latest["charging"]["is_charging"] is True
            assert latest["charging"]["grid_power_kw"] > 35.0
            assert latest["charging"]["energy_delivered_kwh"] > 0.0
            assert latest["charging"]["session_cost_inr"] > 0.0

            ws.send_json({"type": "set_charging", "active": False})
            unplugged = [ws.receive_json() for _ in range(5)][-1]
            assert unplugged["charging"]["is_charging"] is False
