from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.api.main import app
from app.design.prototypes import get_prototype
from app.storage.garage import GarageSaveRequest, GarageStore


def test_sqlite_garage_persists_builds_across_store_restarts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_file = tmp_path / "test_garage.db"
    monkeypatch.setenv("VOLTTWIN_GARAGE_DB_PATH", str(db_file))

    nexon = get_prototype("tata_nexon_ev_45")
    assert nexon is not None
    upgraded = dict(nexon.selected_parts)
    upgraded["traction_inverter"] = "inverter_sic"
    upgraded["hvac_heat_pump"] = "hvac_heat_pump_pro"

    store_1 = GarageStore(db_path=db_file)
    saved = store_1.save_build(
        GarageSaveRequest(
            name="Desert Highway Nexon SiC",
            notes="Upgraded inverter and pro heat pump",
            prototype_id="tata_nexon_ev_45",
            selected_parts=upgraded,
        )
    )
    assert saved.build_id.startswith("bld_")
    assert saved.bom.installed_parts_count == 24
    assert saved.selected_parts["traction_inverter"] == "inverter_sic"

    # Simulate fresh process reopening the same SQLite DB file
    store_2 = GarageStore(db_path=db_file)
    reloaded = store_2.list_builds()
    assert len(reloaded) == 1
    assert reloaded[0].build_id == saved.build_id
    assert reloaded[0].name == "Desert Highway Nexon SiC"
    assert reloaded[0].selected_parts["hvac_heat_pump"] == "hvac_heat_pump_pro"


def test_garage_rest_crud_load_and_pdf_engineering_certificate(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_file = tmp_path / "api_garage.db"
    monkeypatch.setenv("VOLTTWIN_GARAGE_DB_PATH", str(db_file))

    vitara = get_prototype("maruti_evitara_61")
    assert vitara is not None
    parts = dict(vitara.selected_parts)
    parts["underbody_skid_plate"] = "skid_composite_impact"

    with TestClient(app) as client:
        bench_res = client.post(
            "/api/design/v2/test-bench",
            json={"prototype_id": "maruti_evitara_61", "selected_parts": parts},
        )
        assert bench_res.status_code == 200
        bench_payload = bench_res.json()

        save_res = client.post(
            "/api/garage/builds",
            json={
                "name": "e VITARA 61 Armor Spec",
                "notes": "Saved after bench pass",
                "prototype_id": "maruti_evitara_61",
                "selected_parts": parts,
                "test_bench": bench_payload,
            },
        )
        assert save_res.status_code == 200
        saved = save_res.json()
        build_id = saved["build_id"]
        assert saved["test_bench"]["overall_status"] == "PASS"

        list_res = client.get("/api/garage/builds")
        assert list_res.status_code == 200
        assert list_res.json()["total_builds"] == 1

        dup_res = client.post(f"/api/garage/builds/{build_id}/duplicate")
        assert dup_res.status_code == 200
        dup_id = dup_res.json()["build_id"]
        assert dup_res.json()["name"].endswith("(Copy)")

        load_res = client.post(f"/api/garage/builds/{build_id}/load")
        assert load_res.status_code == 200
        assert load_res.json()["status"] == "applied"
        assert load_res.json()["prototype_id"] == "maruti_evitara_61"

        del_res = client.delete(f"/api/garage/builds/{dup_id}")
        assert del_res.status_code == 200
        assert del_res.json()["status"] == "deleted"
        assert client.get("/api/garage/builds").json()["total_builds"] == 1

        # 1-Click Branded PDF Engineering Test Certificate
        pdf_res = client.post(
            "/api/reports/pdf",
            json={
                "build_name": "e VITARA 61 Armor Spec",
                "prototype_id": "maruti_evitara_61",
                "selected_parts": parts,
            },
        )
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"
        assert pdf_res.headers.get("x-report-pages") == "2"
        pdf_bytes = pdf_res.content
        assert pdf_bytes.startswith(b"%PDF-1.4")
        assert pdf_bytes.rstrip().endswith(b"%%EOF")
        assert b"/Count 2" in pdf_bytes
        assert b"VOLTTWIN EV ENGINEERING TEST CERTIFICATE" in pdf_bytes
        assert b"24-PART BILL OF MATERIALS SPECIFICATION SCHEDULE" in pdf_bytes
        assert b"45 DEG C SUMMER THERMAL SOAK CURVE" in pdf_bytes
        assert b"INDIAN OWNERSHIP ECONOMICS \\(TCO\\)" in pdf_bytes
