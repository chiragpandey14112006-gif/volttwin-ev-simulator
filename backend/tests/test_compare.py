from fastapi.testclient import TestClient

from app.api.main import app
from app.design.prototypes import get_prototype


def test_compare_two_indian_evs_returns_normalized_deltas() -> None:
    with TestClient(app) as client:
        res = client.post(
            "/api/design/compare",
            json={
                "build_a": {"prototype_id": "tata_nexon_ev_45"},
                "build_b": {"prototype_id": "maruti_evitara_61"},
                "home_charge_share_pct": 80.0,
                "solar_hours_discount": False,
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["execution_time_ms"] < 3000.0
        assert len(data["deltas"]) == 6

        by_metric = {d["metric_id"]: d for d in data["deltas"]}
        assert set(by_metric.keys()) == {
            "real_world_range_km",
            "price_inr_lakhs",
            "accel_0_100_s",
            "thermal_soak_temp_c",
            "curb_mass_kg",
            "running_cost_inr_per_km",
        }
        # e VITARA 61 carries more energy & costs more than Nexon.ev 45
        assert data["build_b"]["real_world_range_km"] > data["build_a"]["real_world_range_km"]
        assert data["build_b"]["price_inr_lakhs"] > data["build_a"]["price_inr_lakhs"]
        assert by_metric["real_world_range_km"]["winner"] == "B"
        assert by_metric["price_inr_lakhs"]["winner"] == "A"
        assert data["winner"] in ("A", "B", "TIE")
        assert len(data["build_a"]["selected_parts"]) == 24
        assert len(data["build_b"]["selected_parts"]) == 24


def test_compare_stock_vs_modified_build_and_load_winner_flow() -> None:
    nexon = get_prototype("tata_nexon_ev_45")
    assert nexon is not None
    upgraded = dict(nexon.selected_parts)
    upgraded["traction_inverter"] = "inverter_sic"
    upgraded["hvac_heat_pump"] = "hvac_heat_pump_pro"
    upgraded["underbody_skid_plate"] = "skid_composite_impact"

    with TestClient(app) as client:
        res = client.post(
            "/api/design/compare",
            json={
                "build_a": {
                    "label": "Nexon.ev 45 Stock",
                    "prototype_id": "tata_nexon_ev_45",
                },
                "build_b": {
                    "label": "Nexon.ev 45 SiC Upgraded",
                    "prototype_id": "tata_nexon_ev_45",
                    "selected_parts": upgraded,
                },
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["build_b"]["real_world_range_km"] > body["build_a"]["real_world_range_km"]
        assert body["build_b"]["thermal_soak_temp_c"] <= body["build_a"]["thermal_soak_temp_c"]

        # Load winning build directly into live simulator via /api/design/v2/apply
        win_build = body["build_b"] if body["winner"] == "B" else body["build_a"]
        apply_res = client.post(
            "/api/design/v2/apply",
            json={
                "prototype_id": win_build["prototype_id"],
                "body_style": win_build["body_style"],
                "selected_parts": win_build["selected_parts"],
            },
        )
        assert apply_res.status_code == 200
        assert apply_res.json()["status"] == "applied"
