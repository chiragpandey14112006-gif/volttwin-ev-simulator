import numpy as np
import pytest

from app.api.design_routes import get_design_v2_catalog, get_design_v2_prototypes
from app.api.main import _resolve_allowed_origins, get_routes
from app.ml.features import TelemetryRingBuffer
from app.ml.inference import ModelBundle, create_ml_simulator
from app.physics.battery import (
    BatteryPack,
    FaultFlags,
    MODULE_CONDUCTANCE_W_K,
    MODULE_LAPLACIAN,
    MODULE_NEIGHBORS,
)
from app.physics.environment import EnvironmentConfig
from app.physics.profiles import build_vehicle_profile
from app.physics.simulator import EVSimulator, FIXED_DT_S, SimulationConfig


def test_battery_laplacian_matches_explicit_neighbor_conduction() -> None:
    profile = build_vehicle_profile("compact_suv_45")
    pack = BatteryPack(profile)
    temps = np.linspace(295.0, 325.0, 16, dtype=np.float64)
    pack.temps_k = temps.copy()

    expected = np.zeros(16, dtype=np.float64)
    for idx, neighbors in enumerate(MODULE_NEIGHBORS):
        expected[idx] = sum(MODULE_CONDUCTANCE_W_K * (temps[n] - temps[idx]) for n in neighbors)

    actual = MODULE_LAPLACIAN @ temps
    assert np.allclose(actual, expected, atol=1e-11)


def test_ring_buffer_circular_arrays_prevent_float_drift() -> None:
    ring = TelemetryRingBuffer(maxlen=400)
    temps = np.full(16, 30.0, dtype=np.float64)
    volts = np.full(16, 22.2, dtype=np.float64)

    wh_history: list[float] = []
    for step_idx in range(1200):
        # Mix large positive/negative powers that exacerbate naive += / -= float drift
        current_a = 140.0 if step_idx % 3 != 0 else -85.0
        pack_v = 355.0 - 0.1 * current_a
        speed_kmh = 48.0 + (step_idx % 25)
        ring.push_values(
            temps,
            volts,
            timestamp_s=(step_idx + 1) * FIXED_DT_S,
            speed_kmh=speed_kmh,
            grade_pct=0.0,
            pack_voltage_v=pack_v,
            pack_current_a=current_a,
            soc_pct=75.0,
            nominal_voltage_v=355.0,
        )
        wh_history.append((pack_v * current_a) * FIXED_DT_S / 3600.0)

    expected_wh = float(np.sum(wh_history[-400:]))
    actual_wh = float(np.sum(ring._wh_arr))
    assert actual_wh == pytest.approx(expected_wh, abs=1e-12)


def test_multistep_ml_numeric_observer_and_stationary_fault_detection() -> None:
    bundle = ModelBundle()
    metrics = bundle.cv_metrics
    assert float(metrics["thermal_risk_model"]["roc_auc"]) > 0.90  # type: ignore[index]
    assert float(metrics["thermal_risk_model"]["f1_score"]) > 0.85  # type: ignore[index]
    assert float(metrics["dynamic_range_model"]["mae_km"]) < 25.0  # type: ignore[index]

    # Stationary 0 km/h thermal fault in hot ambient must raise thermal_risk_score cleanly
    sim = create_ml_simulator(
        bundle,
        config=SimulationConfig(
            profile_id="compact_suv_45",
            mode="manual",
            environment=EnvironmentConfig(ambient_temp_c=46.0, hvac_mode="off"),
            part_specs={"cooling_loop": "air_cooled"},
            faults=FaultFlags(hot_cell_mod04=True, aggressive_thermal_load=True),
        ),
    )
    sim.set_manual_inputs(throttle=0.0, brake=0.0, grade_pct=0.0)

    frame = sim.step(1)
    for _ in range(40):
        frame = sim.step(10)  # 5x/10x multi-step path exercising numeric_observer

    assert frame["speed_kmh"] == pytest.approx(0.0)
    assert frame["thermal_risk_score"] > 0.55


def test_cached_endpoints_return_independent_copies_and_cors_env(monkeypatch: pytest.MonkeyPatch) -> None:
    routes_a = get_routes()
    routes_a["routes"] = []  # type: ignore[index]
    routes_b = get_routes()
    assert len(routes_b["routes"]) == 3  # type: ignore[arg-type]

    cat_a = get_design_v2_catalog()
    cat_a["total_parts"] = -1
    cat_b = get_design_v2_catalog()
    assert cat_b["total_parts"] == 24

    protos_a = get_design_v2_prototypes()
    protos_a["total_prototypes"] = -1
    protos_b = get_design_v2_prototypes()
    assert protos_b["total_prototypes"] == 5

    monkeypatch.setenv("VOLTTWIN_ALLOWED_ORIGINS", "https://app.example.com, http://127.0.0.1:5173 ")
    assert _resolve_allowed_origins() == ["https://app.example.com", "http://127.0.0.1:5173"]
