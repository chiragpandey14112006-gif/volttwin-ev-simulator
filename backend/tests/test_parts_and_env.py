import json
from pathlib import Path

from fastapi.testclient import TestClient
import jsonschema
import pytest

from app.api.main import app
from app.api.schemas import (
    AllPartsHealthListResponse,
    DesignCatalogResponse,
    EnvironmentPresetsResponse,
    EnvironmentResponse,
    PartDetailResponse,
    PartInspectResponse,
    PartsHealthListResponse,
    VehicleHealthResponse,
)
from app.design.parts_catalog import DESIGN_PARTS_CATALOG, get_catalog_payload
from app.physics.environment import EnvironmentConfig
from app.physics.simulator import EVSimulator, FaultFlags, SimulationConfig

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


def test_parts_catalog_mechanical_metadata_and_sub_components() -> None:
    expected_subsystems = {
        "Battery & HV Pack",
        "Electric Drive Unit (EDU)",
        "Power Electronics",
        "Thermal Management",
        "Chassis/Suspension/Brakes",
        "Body/Aero/ADAS",
    }

    assert len(DESIGN_PARTS_CATALOG) == 24
    seen_subsystems: dict[str, int] = {}
    for part in DESIGN_PARTS_CATALOG:
        seen_subsystems[part.subsystem] = seen_subsystems.get(part.subsystem, 0) + 1
        assert part.dimensions_mm.length_mm > 0.0
        assert part.dimensions_mm.width_mm > 0.0
        assert part.dimensions_mm.height_mm > 0.0
        assert len(part.material_spec.strip()) > 10
        assert len(part.mount_zone.strip()) > 5
        assert len(part.inspection_notes.strip()) > 10
        assert part.operating_temp_c.min_c < part.operating_temp_c.nominal_c < part.operating_temp_c.max_c
        assert len(part.sub_components) >= 4
        sub_ids = [sub.sub_id for sub in part.sub_components]
        assert len(sub_ids) == len(set(sub_ids))
        for sub in part.sub_components:
            assert sub.name.strip()
            assert sub.material.strip()
            assert sub.role.strip()
            assert sub.inspection_check.strip()

    assert set(seen_subsystems.keys()) == expected_subsystems
    assert all(count == 4 for count in seen_subsystems.values())

    with TestClient(app) as client:
        res = client.get("/api/design/v2/catalog")
        assert res.status_code == 200
        payload = res.json()
        assert payload["total_categories"] == 6
        assert payload["total_parts"] == 24
        for item in payload["parts"]:
            assert item["subsystem"] in expected_subsystems
            dims = item["dimensions_mm"]
            assert dims["length_mm"] > 0 and dims["width_mm"] > 0 and dims["height_mm"] > 0
            assert len(item["sub_components"]) >= 4
            assert item["material_spec"]
            assert item["mount_zone"]
            assert item["inspection_notes"]

    direct_payload = get_catalog_payload()
    assert len(direct_payload["parts"]) == 24


def test_extended_mechanical_parts_wear_thermal_stress_and_spec_deltas() -> None:
    baseline_ext_specs = {
        "ccs2_charge_port": "ccs2_50kw",
        "reduction_gearbox": "gearbox_std_helical",
        "vcu_controller": "vcu_standard_modes",
        "hv_pdu_junction": "pdu_std_pyro",
        "aux_12v_battery": "aux_12v_agm",
        "radiator_fan_module": "fan_single_speed",
        "battery_thermal_plate": "plate_std_alu",
        "abs_esp_module": "esp_standard",
        "body_safety_cage": "cage_high_tensile",
        "underbody_skid_plate": "skid_steel_splash",
        "eps_steering_rack": "eps_city_light",
        "adas_tcu_suite": "safety_6airbags_tcu",
    }
    upgraded_ext_specs = {
        "ccs2_charge_port": "ccs2_100kw",
        "reduction_gearbox": "gearbox_precision_low_noise",
        "vcu_controller": "vcu_custom_regen_tv",
        "hv_pdu_junction": "pdu_dual_relay_smart",
        "aux_12v_battery": "aux_12v_lfp",
        "radiator_fan_module": "fan_variable_brushless",
        "battery_thermal_plate": "plate_dual_channel",
        "abs_esp_module": "esp_ibooster_regen",
        "body_safety_cage": "cage_uhts_5star_bncap",
        "underbody_skid_plate": "skid_composite_impact",
        "eps_steering_rack": "eps_dual_pinion",
        "adas_tcu_suite": "safety_l2_adas_tcu",
    }
    harsh_env = EnvironmentConfig(
        ambient_temp_c=44.0,
        road_surface="gravel_rough",
        precipitation_mmh=6.0,
        solar_load_wm2=850.0,
    )

    def _run_mechanical_cycle(ext_specs: dict[str, str]) -> tuple[EVSimulator, dict[str, dict[str, object]]]:
        sim = EVSimulator(
            SimulationConfig(
                profile_id="compact_suv_45",
                mode="manual",
                environment=harsh_env,
                design_part_specs=ext_specs,
            )
        )
        sim.set_manual_inputs(throttle=0.85, brake=0.0, regen_level=2, grade_pct=7.5)
        sim.step(300, serialize=False)
        sim.set_manual_inputs(throttle=0.0, brake=0.55, regen_level=2, grade_pct=-6.0)
        sim.step(100, serialize=False)
        drive_rows = {
            str(item["part_id"]): item
            for item in sim.parts_health.serialize_all_parts(sim.battery.max_temp_c)
        }
        return sim, drive_rows

    base_sim, base_drive = _run_mechanical_cycle(baseline_ext_specs)
    upg_sim, upg_drive = _run_mechanical_cycle(upgraded_ext_specs)

    assert len(base_drive) == 24
    for pid in baseline_ext_specs:
        row = base_drive[pid]
        if pid != "ccs2_charge_port":
            assert float(row["wear_rate"]) > 0.0, f"{pid} should accumulate positive driving wear_rate"
        assert 2.0 <= float(row["stress_pct"]) <= 100.0
        assert float(row["health_pct"]) <= 100.0
        assert row["metrics"]

    assert float(upg_drive["reduction_gearbox"]["efficiency_pct"]) > float(
        base_drive["reduction_gearbox"]["efficiency_pct"]
    )
    assert float(upg_drive["reduction_gearbox"]["wear_rate"]) < float(
        base_drive["reduction_gearbox"]["wear_rate"]
    )
    assert float(upg_drive["battery_thermal_plate"]["metrics"]["thermal_res_ckw"]) < float(  # type: ignore[index]
        base_drive["battery_thermal_plate"]["metrics"]["thermal_res_ckw"]  # type: ignore[index]
    )
    assert float(upg_drive["underbody_skid_plate"]["metrics"]["impact_load_g"]) < float(  # type: ignore[index]
        base_drive["underbody_skid_plate"]["metrics"]["impact_load_g"]  # type: ignore[index]
    )
    assert float(upg_drive["underbody_skid_plate"]["wear_rate"]) < float(
        base_drive["underbody_skid_plate"]["wear_rate"]
    )
    assert float(upg_drive["eps_steering_rack"]["metrics"]["eps_load_a"]) < float(  # type: ignore[index]
        base_drive["eps_steering_rack"]["metrics"]["eps_load_a"]  # type: ignore[index]
    )
    assert float(upg_drive["eps_steering_rack"]["temp_c"]) < float(base_drive["eps_steering_rack"]["temp_c"])
    assert float(upg_drive["radiator_fan_module"]["metrics"]["airflow_cfm"]) > float(  # type: ignore[index]
        base_drive["radiator_fan_module"]["metrics"]["airflow_cfm"]  # type: ignore[index]
    )
    assert float(upg_drive["body_safety_cage"]["metrics"]["chassis_stress_mpa"]) < float(  # type: ignore[index]
        base_drive["body_safety_cage"]["metrics"]["chassis_stress_mpa"]  # type: ignore[index]
    )
    assert float(upg_drive["hv_pdu_junction"]["metrics"]["contact_drop_mv"]) < float(  # type: ignore[index]
        base_drive["hv_pdu_junction"]["metrics"]["contact_drop_mv"]  # type: ignore[index]
    )

    # Check DC fast-charging inlet loading and repair reset across all 24 parts
    base_sim.set_charging_config(charger_id="dc_ultrafast_120kw", soc_pct=25.0, reset_session=True)
    base_sim.set_mode("charging")
    base_sim.step(120, serialize=False)
    charge_rows = {
        str(item["part_id"]): item
        for item in base_sim.parts_health.serialize_all_parts(base_sim.battery.max_temp_c)
    }
    ccs2_metrics = charge_rows["ccs2_charge_port"]["metrics"]
    assert float(charge_rows["ccs2_charge_port"]["wear_rate"]) > 0.0
    assert float(ccs2_metrics["port_current_a"]) > 50.0  # type: ignore[index]
    assert float(ccs2_metrics["contact_loss_w"]) > 0.0  # type: ignore[index]

    base_sim.repair_all_parts()
    repaired_rows = base_sim.parts_health.serialize_all_parts(base_sim.battery.max_temp_c)
    for row in repaired_rows:
        assert row["health_pct"] == 100.0
        assert row["wear_rate"] == 0.0
        assert row["dtc_codes"] == []
    assert base_sim.parts_health.collect_active_dtc_alerts(FaultFlags(), base_sim.battery.max_temp_c) == []

    # Check extreme pin overtemp triggers extended DTC and /api/health/all validates cleanly
    upg_sim.parts_health.step(
        dt_s=0.5,
        env=harsh_env,
        battery=upg_sim.battery,
        drive=upg_sim._last_drivetrain,
        speed_mps=0.0,
        faults=FaultFlags(),
        pack_capacity_kwh=45.0,
        nominal_voltage_v=358.4,
        charging_grid_kw=95.0,
        charging_supply_type="DC",
        ccs2_pin_temp_c=84.5,
    )
    overtemp_rows = {
        str(item["part_id"]): item
        for item in upg_sim.parts_health.serialize_all_parts(upg_sim.battery.max_temp_c)
    }
    assert "P0CF3 Charge Inlet Pin Overtemp" in overtemp_rows["ccs2_charge_port"]["dtc_codes"]
    assert "P0CF3 Charge Inlet Pin Overtemp" in upg_sim.parts_health.collect_active_dtc_alerts(
        FaultFlags(), upg_sim.battery.max_temp_c
    )

    with TestClient(app) as client:
        all_health_res = client.get("/api/health/all-parts")
        assert all_health_res.status_code == 200
        validated = AllPartsHealthListResponse.model_validate(all_health_res.json())
        assert validated.total_parts == 24
        assert len(validated.parts) == 24
