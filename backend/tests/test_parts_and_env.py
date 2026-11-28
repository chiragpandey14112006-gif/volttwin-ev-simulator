import json
from pathlib import Path

from fastapi.testclient import TestClient
import jsonschema
import pytest

from app.api.main import app
from app.api.schemas import (
    DesignCatalogResponse,
    EnvironmentPresetsResponse,
    EnvironmentResponse,
    PartDetailResponse,
    PartInspectResponse,
    PartsHealthListResponse,
    VehicleHealthResponse,
)
from app.physics.simulator import EVSimulator, SimulationConfig

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "shared" / "telemetry_contract.json"


def _load_schema() -> dict[str, object]:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def test_headwind_increases_wh_per_km_vs_calm_wind() -> None:
    def run_expressway(wind_kmh: float) -> float:
        sim = EVSimulator(
            SimulationConfig(
                profile_id="compact_suv_45",
                route_id="expressway_cruise",
                mode="route",
            )
        )
        sim.set_environment(wind_speed_kmh=wind_kmh, wind_heading_deg=0.0)
        sim.step(1200)
        net_wh = sim.energy_consumed_wh - sim.energy_regen_wh
        return net_wh / (sim.distance_m / 1000.0)

    wh_km_calm = run_expressway(0.0)
    wh_km_headwind = run_expressway(35.0)

    assert wh_km_headwind > wh_km_calm * 1.12


def test_monsoon_ghat_limits_regen_and_heats_hydraulic_brakes() -> None:
    def run_ghat_descent(preset: str) -> tuple[float, float, float]:
        sim = EVSimulator(
            SimulationConfig(
                profile_id="compact_suv_45",
                route_id="ghat_climb",
                mode="route",
                regen_level=3,
            )
        )
        if preset == "monsoon_ghat":
            sim.apply_env_preset("monsoon_ghat")
        else:
            sim.set_environment(road_surface="dry_asphalt", precipitation_mmh=0.0, hvac_mode="off")

        while sim.distance_m < 4400.0:
            sim.step(20)

        regen_kw_samples: list[float] = []
        last_frame: dict[str, object] = {}
        while sim.distance_m < 7200.0:
            last_frame = sim.step(20)
            regen_kw_samples.append(float(last_frame["regen_power_kw"]))

        parts = {p["part_id"]: p for p in last_frame["parts"]}  # type: ignore[index]
        brake_temp_c = float(parts["brake_system"]["temp_c"])
        peak_regen_kw = max(regen_kw_samples)
        friction_mu = float(last_frame["environment"]["friction_mu"])  # type: ignore[index]
        return peak_regen_kw, brake_temp_c, friction_mu

    dry_regen_kw, dry_brake_c, dry_mu = run_ghat_descent("dry")
    wet_regen_kw, wet_brake_c, wet_mu = run_ghat_descent("monsoon_ghat")

    assert wet_mu < dry_mu * 0.5
    assert wet_regen_kw < dry_regen_kw * 0.65
    assert wet_brake_c > dry_brake_c + 1.0


def test_himalayan_winter_raises_hvac_draw_and_battery_resistance() -> None:
    sim_city = EVSimulator(SimulationConfig(profile_id="compact_suv_45", route_id="urban_stop_go"))
    sim_city.apply_env_preset("nominal_city")
    f_city = sim_city.step(100)

    sim_winter = EVSimulator(SimulationConfig(profile_id="compact_suv_45", route_id="urban_stop_go"))
    sim_winter.apply_env_preset("himalayan_winter")
    f_winter = sim_winter.step(100)

    city_env = f_city["environment"]
    winter_env = f_winter["environment"]
    assert isinstance(city_env, dict) and isinstance(winter_env, dict)

    assert winter_env["hvac_power_kw"] > city_env["hvac_power_kw"] * 2.0
    assert winter_env["air_density_kgm3"] < city_env["air_density_kgm3"] * 0.8

    city_esr = sum(m["resistance_mohm"] for m in f_city["modules"]) / 16.0  # type: ignore[index]
    winter_esr = sum(m["resistance_mohm"] for m in f_winter["modules"]) / 16.0  # type: ignore[index]
    assert winter_esr > city_esr * 1.4


def test_sic_performance_swap_lowers_inverter_temp_under_expressway_load() -> None:
    sim_igbt = EVSimulator(SimulationConfig(profile_id="compact_suv_45", route_id="expressway_cruise"))
    assert sim_igbt.swap_part_spec("traction_inverter", "igbt_standard") is True
    f_igbt = sim_igbt.step(800)

    sim_sic = EVSimulator(SimulationConfig(profile_id="compact_suv_45", route_id="expressway_cruise"))
    assert sim_sic.swap_part_spec("traction_inverter", "sic_performance") is True
    f_sic = sim_sic.step(800)

    p_igbt = {p["part_id"]: p for p in f_igbt["parts"]}  # type: ignore[index]
    p_sic = {p["part_id"]: p for p in f_sic["parts"]}  # type: ignore[index]

    assert p_sic["traction_inverter"]["active_spec"] == "sic_performance"
    assert p_sic["traction_inverter"]["efficiency_pct"] > p_igbt["traction_inverter"]["efficiency_pct"]
    assert p_sic["traction_inverter"]["temp_c"] < p_igbt["traction_inverter"]["temp_c"] - 0.5


def test_phase2_rest_endpoints_pydantic_schemas_and_ws_commands() -> None:
    validator = jsonschema.Draft202012Validator(_load_schema())

    with TestClient(app) as client:
        vh = client.get("/api/health/vehicle")
        assert vh.status_code == 200
        VehicleHealthResponse.model_validate(vh.json())

        hp = client.get("/api/health/parts")
        assert hp.status_code == 200
        hp_model = PartsHealthListResponse.model_validate(hp.json())
        assert len(hp_model.parts) == 12

        inv_detail = client.get("/api/health/parts/traction_inverter")
        assert inv_detail.status_code == 200
        PartDetailResponse.model_validate(inv_detail.json())
        assert client.get("/api/health/parts/unknown_part").status_code == 404

        inspect_res = client.post("/api/health/parts/brake_system/inspect")
        assert inspect_res.status_code == 200
        PartInspectResponse.model_validate(inspect_res.json())

        env_get = client.get("/api/environment")
        assert env_get.status_code == 200
        EnvironmentResponse.model_validate(env_get.json())

        env_put = client.put(
            "/api/environment",
            json={"wind_speed_kmh": 28.0, "altitude_m": 2000.0, "road_surface": "gravel_rough"},
        )
        assert env_put.status_code == 200
        env_updated = EnvironmentResponse.model_validate(env_put.json())
        assert env_updated.wind_speed_kmh == pytest.approx(28.0)
        assert env_updated.altitude_m == pytest.approx(2000.0)

        presets_res = client.get("/api/environment/presets")
        assert presets_res.status_code == 200
        presets_model = EnvironmentPresetsResponse.model_validate(presets_res.json())
        assert {p.id for p in presets_model.presets} == {
            "nominal_city",
            "indian_summer_heatwave",
            "monsoon_ghat",
            "himalayan_winter",
            "rough_highway_headwind",
        }

        catalog_res = client.get("/api/design/catalog")
        assert catalog_res.status_code == 200
        catalog_model = DesignCatalogResponse.model_validate(catalog_res.json())
        assert len(catalog_model.parts) == 12

        apply_res = client.post(
            "/api/design/apply",
            json={"part_specs": {"traction_inverter": "sic_performance", "brake_system": "carbon_ceramic"}},
        )
        assert apply_res.status_code == 200
        assert apply_res.json()["applied_specs"]["traction_inverter"] == "sic_performance"

        with client.websocket_connect("/ws/telemetry") as ws:
            ws.send_json({"type": "apply_env_preset", "preset_id": "indian_summer_heatwave"})
            ws.send_json({"type": "swap_part_spec", "part_id": "traction_inverter", "spec_id": "sic_performance"})
            ws.send_json({"type": "trigger_part_fault", "part_id": "dcdc_converter", "enabled": True})
            frames = [ws.receive_json() for _ in range(8)]
            for frame in frames:
                validator.validate(frame)
            latest = frames[-1]
            assert latest["environment"]["ambient_temp_c"] == pytest.approx(46.0)
            assert any("P0A94" in alert for alert in latest["active_dtc_alerts"])

            ws.send_json({"type": "repair_part", "part_id": "dcdc_converter"})
            ws.send_json({"type": "repair_all_parts"})
            repaired_frames = [ws.receive_json() for _ in range(6)]
            validator.validate(repaired_frames[-1])
            assert not any("P0A94" in alert for alert in repaired_frames[-1]["active_dtc_alerts"])
