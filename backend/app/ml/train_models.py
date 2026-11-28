from dataclasses import dataclass
import json
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score, mean_absolute_error, mean_squared_error, r2_score, roc_auc_score
from sklearn.model_selection import GroupKFold
import xgboost as xgb

from app.ml.features import FEATURE_NAMES, TelemetryRingBuffer
from app.physics.battery import FaultFlags
from app.physics.drivetrain import RegenLevel
from app.physics.profiles import CustomVehicleOverrides, VehiclePresetId
from app.physics.routes import RouteId
from app.physics.simulator import EVSimulator, SimulationConfig

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"

STEPS_PER_SECOND = 20
RUN_DURATION_S = 840
HORIZON_S = 120
RANGE_HORIZON_S = 150
REGEN_LEVELS: tuple[RegenLevel, ...] = (0, 1, 2, 3)


@dataclass(frozen=True, slots=True)
class DriveScenario:
    run_id: int
    preset_id: VehiclePresetId
    route_id: RouteId
    ambient_temp_c: float
    initial_soc_pct: float
    regen_level: RegenLevel
    fault_inject_s: int | None
    fault_flags: FaultFlags
    custom_overrides: CustomVehicleOverrides | None = None


def _build_scenarios() -> list[DriveScenario]:
    rng = np.random.default_rng(42)
    routes: tuple[RouteId, ...] = ("urban_stop_go", "expressway_cruise", "ghat_climb")
    presets: tuple[VehiclePresetId, ...] = ("compact_suv_30", "compact_suv_45")
    ambients = (20.0, 24.0, 29.0, 35.0, 41.0, 46.0)
    socs = (45.0, 65.0, 82.0, 94.0)

    fault_catalog: tuple[FaultFlags, ...] = (
        FaultFlags(coolant_pump_failure=True),
        FaultFlags(hot_cell_mod04=True),
        FaultFlags(aggressive_thermal_load=True),
        FaultFlags(coolant_pump_failure=True, hot_cell_mod04=True),
        FaultFlags(coolant_pump_failure=True, aggressive_thermal_load=True),
        FaultFlags(coolant_pump_failure=True, hot_cell_mod04=True, aggressive_thermal_load=True),
    )

    scenarios: list[DriveScenario] = []
    num_runs = 30
    for run_id in range(num_runs):
        route_id = routes[run_id % len(routes)]
        preset_id = presets[(run_id // len(routes)) % len(presets)]
        ambient_temp_c = float(ambients[int(rng.integers(0, len(ambients)))])
        initial_soc_pct = float(socs[int(rng.integers(0, len(socs)))])
        regen_level = REGEN_LEVELS[int(rng.integers(0, len(REGEN_LEVELS)))]

        overrides = CustomVehicleOverrides(
            ambient_temp_c=ambient_temp_c,
            initial_soc_pct=initial_soc_pct,
        )
        if run_id % 5 == 4:
            preset_id = "custom"
            overrides = CustomVehicleOverrides(
                mass_kg=float(rng.uniform(1300.0, 1650.0)),
                drag_coefficient=float(rng.uniform(0.28, 0.34)),
                pack_capacity_kwh=float(rng.uniform(30.0, 52.0)),
                nominal_voltage_v=float(rng.uniform(315.0, 385.0)),
                ambient_temp_c=ambient_temp_c,
                initial_soc_pct=initial_soc_pct,
            )

        # Keep ~35% of runs completely healthy across all ambients (including 41-46C).
        if run_id % 3 == 0:
            fault_inject_s = None
            fault_flags = FaultFlags()
        else:
            fault_inject_s = int(rng.integers(5, 220))
            fault_flags = fault_catalog[int(rng.integers(0, len(fault_catalog)))]

        scenarios.append(
            DriveScenario(
                run_id=run_id,
                preset_id=preset_id,
                route_id=route_id,
                ambient_temp_c=ambient_temp_c,
                initial_soc_pct=initial_soc_pct,
                regen_level=regen_level,
                fault_inject_s=fault_inject_s,
                fault_flags=fault_flags,
                custom_overrides=overrides,
            )
        )
    return scenarios


def _simulate_scenario(
    scenario: DriveScenario,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Run one full physics simulation and extract 1 Hz causal features and forward labels."""
    sim = EVSimulator(
        SimulationConfig(
            profile_id=scenario.preset_id,
            custom_overrides=scenario.custom_overrides,
            route_id=scenario.route_id,
            mode="route",
            regen_level=scenario.regen_level,
        )
    )
    ring = TelemetryRingBuffer()

    feature_rows: list[np.ndarray] = []
    max_temps: list[float] = []
    mean_temps: list[float] = []
    spreads: list[float] = []
    socs: list[float] = []
    net_whs: list[float] = []
    distances_m: list[float] = []

    for sec in range(RUN_DURATION_S):
        if scenario.fault_inject_s is not None and sec == scenario.fault_inject_s:
            sim.set_faults(scenario.fault_flags)

        for step_idx in range(STEPS_PER_SECOND):
            frame = sim.step(1)
            if step_idx < STEPS_PER_SECOND - 1:
                ring.push_frame(frame, nominal_voltage_v=sim.profile.nominal_voltage_v)
            else:
                last_feat = ring.push_and_extract(
                    frame,
                    nominal_voltage_v=sim.profile.nominal_voltage_v,
                    pack_capacity_kwh=sim.profile.pack_capacity_kwh,
                    ambient_temp_c=sim.profile.ambient_temp_c,
                    vehicle_mass_kg=sim.profile.mass_kg,
                    route_id=sim.route_id,
                    mode=sim.mode,
                    distance_m=sim.distance_m,
                )

        feature_rows.append(last_feat[0])
        max_temps.append(float(last_feat[0, 0]))
        mean_temps.append(float(last_feat[0, 1]))
        spreads.append(float(last_feat[0, 6]))
        socs.append(sim.battery.soc)
        net_whs.append(sim.energy_consumed_wh - sim.energy_regen_wh)
        distances_m.append(sim.distance_m)

    usable_len = RUN_DURATION_S - RANGE_HORIZON_S
    x_run = np.vstack(feature_rows[:usable_len]).astype(np.float32)
    y_risk = np.zeros(usable_len, dtype=np.int32)
    y_range = np.zeros(usable_len, dtype=np.float32)
    range_mask = np.ones(usable_len, dtype=bool)

    pack_wh = sim.profile.pack_capacity_kwh * 1000.0
    inject_s = scenario.fault_inject_s
    has_agg_load = scenario.fault_flags.aggressive_thermal_load
    for i in range(usable_len):
        end_idx = i + HORIZON_S
        sustained_hot = max(max_temps[i + 60 : end_idx + 1]) >= 42.5
        localized_spread = max(spreads[i : end_idx + 1]) >= 1.35
        rapid_heating = (mean_temps[end_idx] - mean_temps[i]) >= 1.5 and max_temps[end_idx] >= 32.0
        y_risk[i] = 1 if (sustained_hot or localized_spread or rapid_heating) else 0

        r_end = i + RANGE_HORIZON_S
        if distances_m[r_end] - distances_m[i] < 500.0:
            r_end = RUN_DURATION_S - 1
        delta_km = max((distances_m[r_end] - distances_m[i]) / 1000.0, 0.5)
        delta_wh = net_whs[r_end] - net_whs[i]
        wh_per_km = min(max(delta_wh / delta_km, 95.0), 380.0)
        y_range[i] = min(max((socs[i] * pack_wh) / wh_per_km, 0.0), 500.0)
        if inject_s is not None and has_agg_load and i < inject_s <= r_end:
            range_mask[i] = False

    groups = np.full(usable_len, scenario.run_id, dtype=np.int32)
    return x_run, y_risk, y_range, range_mask, groups


def train_and_evaluate() -> dict[str, object]:
    """Generate physics dataset, run 5-fold GroupKFold CV, and persist XGBoost artifacts."""
    scenarios = _build_scenarios()
    x_parts: list[np.ndarray] = []
    y_risk_parts: list[np.ndarray] = []
    y_range_parts: list[np.ndarray] = []
    mask_parts: list[np.ndarray] = []
    group_parts: list[np.ndarray] = []

    for scenario in scenarios:
        x_r, y_rk, y_rg, m_rg, grp = _simulate_scenario(scenario)
        x_parts.append(x_r)
        y_risk_parts.append(y_rk)
        y_range_parts.append(y_rg)
        mask_parts.append(m_rg)
        group_parts.append(grp)

    x_all = np.vstack(x_parts)
    y_risk_all = np.concatenate(y_risk_parts)
    y_range_all = np.concatenate(y_range_parts)
    range_mask_all = np.concatenate(mask_parts)
    groups_all = np.concatenate(group_parts)

    gkf = GroupKFold(n_splits=5)
    oof_risk_logits = np.zeros(len(y_risk_all), dtype=np.float64)
    oof_risk_probs = np.zeros(len(y_risk_all), dtype=np.float64)

    x_range = x_all[range_mask_all]
    y_range_clean = y_range_all[range_mask_all]
    groups_range = groups_all[range_mask_all]
    oof_range_preds = np.zeros(len(y_range_clean), dtype=np.float64)

    clf_params: dict[str, object] = {
        "n_estimators": 90,
        "max_depth": 4,
        "learning_rate": 0.08,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "min_child_weight": 5,
        "reg_lambda": 2.0,
        "eval_metric": "logloss",
        "random_state": 42,
        "n_jobs": 1,
    }
    reg_params: dict[str, object] = {
        "n_estimators": 140,
        "max_depth": 6,
        "learning_rate": 0.06,
        "subsample": 0.85,
        "colsample_bytree": 0.90,
        "min_child_weight": 5,
        "reg_lambda": 2.0,
        "objective": "reg:squarederror",
        "random_state": 42,
        "n_jobs": 1,
    }

    for train_idx, val_idx in gkf.split(x_all, y_risk_all, groups=groups_all):
        clf = xgb.XGBClassifier(**clf_params)
        clf.fit(x_all[train_idx], y_risk_all[train_idx])
        booster = clf.get_booster()
        train_logits = booster.inplace_predict(x_all[train_idx], predict_type="margin")
        val_logits = booster.inplace_predict(x_all[val_idx], predict_type="margin")
        oof_risk_logits[val_idx] = val_logits

        platt = LogisticRegression(random_state=42)
        platt.fit(train_logits.reshape(-1, 1), y_risk_all[train_idx])
        oof_risk_probs[val_idx] = platt.predict_proba(val_logits.reshape(-1, 1))[:, 1]

    for train_idx, val_idx in gkf.split(x_range, y_range_clean, groups=groups_range):
        reg = xgb.XGBRegressor(**reg_params)
        reg.fit(x_range[train_idx], y_range_clean[train_idx])
        oof_range_preds[val_idx] = reg.get_booster().inplace_predict(x_range[val_idx])

    roc_auc = float(roc_auc_score(y_risk_all, oof_risk_probs))
    f1 = float(f1_score(y_risk_all, (oof_risk_probs >= 0.5).astype(np.int32)))
    range_mae_km = float(mean_absolute_error(y_range_clean, oof_range_preds))
    range_rmse_km = float(np.sqrt(mean_squared_error(y_range_clean, oof_range_preds)))
    range_r2 = float(r2_score(y_range_clean, oof_range_preds))

    final_clf = xgb.XGBClassifier(**clf_params)
    final_clf.fit(x_all, y_risk_all)
    final_platt = LogisticRegression(random_state=42)
    final_platt.fit(oof_risk_logits.reshape(-1, 1), y_risk_all)

    final_reg = xgb.XGBRegressor(**reg_params)
    final_reg.fit(x_range, y_range_clean)

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    final_clf.get_booster().save_model(str(ARTIFACTS_DIR / "thermal_risk_model.json"))
    final_reg.get_booster().save_model(str(ARTIFACTS_DIR / "dynamic_range_model.json"))

    calibrator_payload = {
        "coef": float(final_platt.coef_[0, 0]),
        "intercept": float(final_platt.intercept_[0]),
    }
    (ARTIFACTS_DIR / "thermal_risk_calibrator.json").write_text(
        json.dumps(calibrator_payload, indent=2), encoding="utf-8"
    )
    (ARTIFACTS_DIR / "feature_metadata.json").write_text(
        json.dumps({"feature_names": list(FEATURE_NAMES)}, indent=2), encoding="utf-8"
    )

    risk_importances = {
        name: round(float(score), 4)
        for name, score in zip(FEATURE_NAMES, final_clf.feature_importances_, strict=True)
    }
    metrics_payload: dict[str, object] = {
        "cv_scheme": "5-fold GroupKFold (grouped by drive run_id)",
        "num_runs": len(scenarios),
        "num_samples": int(len(y_risk_all)),
        "positive_risk_rate": round(float(np.mean(y_risk_all)), 4),
        "thermal_risk_model": {
            "roc_auc": round(roc_auc, 4),
            "f1_score": round(f1, 4),
        },
        "dynamic_range_model": {
            "mae_km": round(range_mae_km, 4),
            "rmse_km": round(range_rmse_km, 4),
            "r2": round(range_r2, 4),
        },
        "feature_importances_thermal": risk_importances,
    }
    (ARTIFACTS_DIR / "cv_metrics.json").write_text(
        json.dumps(metrics_payload, indent=2), encoding="utf-8"
    )
    return metrics_payload


if __name__ == "__main__":
    metrics = train_and_evaluate()
    print(json.dumps(metrics, indent=2))
