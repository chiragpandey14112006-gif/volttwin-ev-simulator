from fastapi.testclient import TestClient
import pytest

from app.api.main import app
from app.physics.economics import TcoCalculationRequest, calculate_ev_tco_and_aging
from app.physics.routes import ROUTE_CATALOG, sample_route
from app.physics.simulator import EVSimulator, SimulationConfig


def test_indian_corridor_routes_physics_and_elevation_profiles() -> None:
    corridor_ids = (
        "mumbai_pune_corridor",
        "bengaluru_orr_traffic",
        "delhi_jaipur_nh48",
        "manali_rohtang_climb",
    )
    assert len(ROUTE_CATALOG) == 7

    for rid in corridor_ids:
        sim = EVSimulator(SimulationConfig(profile_id="compact_suv_45", route_id=rid, mode="route"))
        frame = sim.step(120)
        assert frame["soc_pct"] > 0.0
        assert sim.distance_m >= 0.0

    # Mumbai-Pune includes steep Ghat climb and descent regen phases
    mum_climb = [sample_route("mumbai_pune_corridor", 0.0, d).grade_pct for d in range(4400, 7400, 300)]
    mum_desc = [sample_route("mumbai_pune_corridor", 0.0, d).grade_pct for d in range(8600, 11000, 300)]
    assert max(mum_climb) > 7.5
    assert min(mum_desc) < -6.5

    # Manali-Rohtang reaches steep Himalayan grades (> 9%)
    manali_grades = [sample_route("manali_rohtang_climb", 0.0, d).grade_pct for d in range(1000, 8000, 500)]
    assert max(manali_grades) > 9.0

    with TestClient(app) as client:
        res = client.get("/api/routes")
        assert res.status_code == 200
        routes = {r["id"]: r for r in res.json()["routes"]}
        assert set(routes.keys()) >= set(corridor_ids)
        assert routes["manali_rohtang_climb"]["max_elevation_m"] > 2600.0
        assert routes["bengaluru_orr_traffic"]["min_elevation_m"] > 880.0
        assert routes["mumbai_pune_corridor"]["peak_grade_pct"] > 8.0

        with client.websocket_connect("/ws/telemetry") as ws:
            _ = ws.receive_json()
            ws.send_json({"type": "set_route", "route_id": "delhi_jaipur_nh48"})
            frame = None
            for _ in range(15):
                frame = ws.receive_json()
            assert frame is not None
            assert frame["speed_kmh"] > 0.0


def test_tco_running_costs_petrol_savings_and_co2() -> None:
    home_heavy = calculate_ev_tco_and_aging(
        TcoCalculationRequest(
            pack_capacity_kwh=45.0,
            battery_chemistry="lfp",
            vehicle_efficiency_wh_per_km=142.0,
            monthly_km=1500.0,
            home_charge_share_pct=100.0,
            home_tariff_inr_kwh=7.0,
            petrol_price_inr_per_l=105.0,
            ice_mileage_km_per_l=14.5,
        )
    )
    assert home_heavy.annual_km == 18000
    assert home_heavy.five_year_km == 90000
    # 142 Wh/km / 0.90 = 0.1578 kWh/km * Rs 7 = ~1.10 INR/km vs petrol ~7.24 INR/km
    assert 0.95 <= home_heavy.ev_running_cost_inr_per_km <= 1.25
    assert home_heavy.petrol_running_cost_inr_per_km == pytest.approx(105.0 / 14.5, abs=0.05)
    assert home_heavy.five_year_fuel_savings_inr > 500_000.0
    assert home_heavy.tailpipe_co2_avoided_kg_5yr > 12_000.0

    with_solar = calculate_ev_tco_and_aging(
        TcoCalculationRequest(
            pack_capacity_kwh=45.0,
            home_charge_share_pct=80.0,
            solar_hours_discount=True,
        )
    )
    without_solar = calculate_ev_tco_and_aging(
        TcoCalculationRequest(
            pack_capacity_kwh=45.0,
            home_charge_share_pct=80.0,
            solar_hours_discount=False,
        )
    )
    assert with_solar.ev_running_cost_inr_per_km < without_solar.ev_running_cost_inr_per_km
    assert with_solar.net_co2_avoided_kg_5yr > without_solar.net_co2_avoided_kg_5yr


def test_five_year_soh_degradation_physics_and_endpoint() -> None:
    lfp_home = calculate_ev_tco_and_aging(
        TcoCalculationRequest(
            battery_chemistry="lfp",
            climate_zone="mild",
            home_charge_share_pct=90.0,
            monthly_km=1500.0,
        )
    )
    nmc_hot_dc = calculate_ev_tco_and_aging(
        TcoCalculationRequest(
            battery_chemistry="nmc",
            climate_zone="hot_indian_summer",
            home_charge_share_pct=10.0,
            monthly_km=1500.0,
        )
    )

    assert len(lfp_home.soh_curve) == 6
    assert lfp_home.soh_curve[0].soh_pct == 100.0
    assert lfp_home.soh_curve[5].cumulative_km == 90000
    assert all(
        lfp_home.soh_curve[i].soh_pct >= lfp_home.soh_curve[i + 1].soh_pct for i in range(5)
    )
    # LFP mild AC retains significantly higher Year-5 SoH than hot-climate heavy-DC NMC
    assert lfp_home.year_5_soh_pct > nmc_hot_dc.year_5_soh_pct
    assert 80.0 <= nmc_hot_dc.year_5_soh_pct <= 92.0
    assert 91.0 <= lfp_home.year_5_soh_pct <= 97.5

    with TestClient(app) as client:
        res = client.post(
            "/api/economics/tco",
            json={
                "pack_capacity_kwh": 61.0,
                "battery_chemistry": "lfp",
                "vehicle_efficiency_wh_per_km": 146.0,
                "ev_price_inr_lakhs": 18.49,
                "ice_comparable_price_inr_lakhs": 16.50,
                "monthly_km": 1800.0,
                "home_charge_share_pct": 75.0,
                "solar_hours_discount": True,
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["five_year_km"] == 108000
        assert len(body["soh_curve"]) == 6
        assert body["year_5_soh_pct"] > 90.0
        assert body["breakeven_months"] is not None and body["breakeven_months"] > 0
