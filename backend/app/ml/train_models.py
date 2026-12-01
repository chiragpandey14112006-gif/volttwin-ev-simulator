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
from app.physics.environment import EnvironmentConfig
from app.physics.parts_health import PartId
from app.physics.profiles import (
    CELSIUS_TO_KELVIN_OFFSET,
    CustomVehicleOverrides,
    VehiclePresetId,
)
from app.physics.routes import RouteId
from app.physics.simulator import DriveMode, EVSimulator, SimulationConfig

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
    mode: DriveMode
    ambient_temp_c: float
    initial_soc_pct: float
    regen_level: RegenLevel
    fault_inject_s: int | None
    fault_flags: FaultFlags
    part_specs: dict[PartId, str]
    custom_overrides: CustomVehicleOverrides | None = None


def _build_scenarios() -> list[DriveScenario]:
    rng = np.random.default_rng(42)
    routes: tuple[RouteId, ...] = ("urban_stop_go", "expressway_cruise", "ghat_climb")
    presets: tuple[VehiclePresetId, ...] = ("compact_suv_30", "compact_suv_45")
    ambients = (-5.0, 2.0, 12.0, 22.0, 29.0, 36.0, 42.0, 46.0, 48.0)
    socs = (40.0, 62.0, 80.0, 95.0)
    cooling_specs = (
        "dual_loop_liquid",
        "single_circuit_liquid",
        "air_cooled",
    )

    fault_catalog: tuple[FaultFlags, ...] = (
        FaultFlags(coolant_pump_failure=True),
        FaultFlags(hot_cell_mod04=True),
        FaultFlags(aggressive_thermal_load=True),
        FaultFlags(coolant_pump_failure=True, hot_cell_mod04=True),
        FaultFlags(coolant_pump_failure=True, aggressive_thermal_load=True),
        FaultFlags(coolant_pump_failure=True, hot_cell_mod04=True, aggressive_thermal_load=True),
    )

    scenarios: list[DriveScenario] = []
    num_driving_runs = 52
    num_stationary_runs = 8
    total_runs = num_driving_runs + num_stationary_runs

    for run_id in range(total_runs):
        is_stationary = run_id >= num_driving_runs
        route_id = routes[run_id % len(routes)]
        regen_level = REGEN_LEVELS[int(rng.integers(0, len(REGEN_LEVELS)))]
        ambient_temp_c = float(ambients[int(rng.integers(0, len(ambients)))])
        initial_soc_pct = float(socs[int(rng.integers(0, len(socs)))])

        part_specs: dict[PartId, str] = {}
        # Use coprime/orthogonal strides so cooling spec, chemistry, and faults never align with route_id % 3.
        cooling_choice = cooling_specs[(run_id // 3) % len(cooling_specs)]
        if cooling_choice != "dual_loop_liquid":
            part_specs["cooling_loop"] = cooling_choice
        if run_id % 5 == 1:
            part_specs["battery_pack"] = "nmc_high_density"
        if run_id % 7 == 2:
            part_specs["traction_inverter"] = "sic_performance"

        if is_stationary:
            # Stationary 0 km/h thermal fault & heat-soak scenarios across -5 C..48 C
            ambient_temp_c = float((-5.0, 25.0, 38.0, 44.0, 48.0, 48.0, 32.0, 46.0)[run_id - num_driving_runs])
            preset_id: VehiclePresetId = "custom" if run_id % 2 == 0 else "compact_suv_45"
            overrides = CustomVehicleOverrides(
                mass_kg=float(rng.uniform(1320.0, 2050.0)),
                drag_coefficient=float(rng.uniform(0.28, 0.34)),
                pack_capacity_kwh=float(rng.uniform(30.0, 65.0)),
                nominal_voltage_v=float(rng.uniform(320.0, 430.0)),
                ambient_temp_c=ambient_temp_c,
                initial_soc_pct=initial_soc_pct,
            )
            if (run_id - num_driving_runs) < 6:
                fault_inject_s: int | None = int(rng.integers(5, 90))
                fault_flags = fault_catalog[(run_id - num_driving_runs) % len(fault_catalog)]
                if "cooling_loop" not in part_specs and (run_id % 2 == 0):
                    part_specs["cooling_loop"] = "air_cooled"
            else:
                fault_inject_s = None
                fault_flags = FaultFlags()

            scenarios.append(
                DriveScenario(
                    run_id=run_id,
                    preset_id=preset_id,
                    route_id=route_id,
                    mode="manual",
                    ambient_temp_c=ambient_temp_c,
                    initial_soc_pct=initial_soc_pct,
                    regen_level=regen_level,
                    fault_inject_s=fault_inject_s,
                    fault_flags=fault_flags,
                    part_specs=part_specs,
                    custom_overrides=overrides,
                )
            )
            continue

        # First 3 runs anchor healthy nominal 25 C dual-loop liquid baselines across all 3 routes.
        if run_id < 3:
            preset_id = "compact_suv_45"
            ambient_temp_c = 25.0
            initial_soc_pct = 85.0
            regen_level = 2
            part_specs = {}
            overrides = CustomVehicleOverrides(
                ambient_temp_c=ambient_temp_c,
                initial_soc_pct=initial_soc_pct,
            )
            fault_inject_s = None
            fault_flags = FaultFlags()
        else:
            preset_id = presets[(run_id // len(routes)) % len(presets)]
            overrides = CustomVehicleOverrides(
                ambient_temp_c=ambient_temp_c,
                initial_soc_pct=initial_soc_pct,
            )
            if run_id % 3 == 1:
                preset_id = "custom"
                pack_kwh = float(rng.uniform(24.0, 65.0))
                nom_v = 400.0 + (pack_kwh - 50.0) * 2.5 if pack_kwh > 50.0 else float(rng.uniform(310.0, 385.0))
                overrides = CustomVehicleOverrides(
                    mass_kg=float(rng.uniform(1180.0, 2120.0)),
                    drag_coefficient=float(rng.uniform(0.27, 0.35)),
                    frontal_area_m2=float(rng.uniform(2.15, 2.55)),
                    pack_capacity_kwh=pack_kwh,
                    nominal_voltage_v=nom_v,
                    peak_power_kw=float(rng.uniform(65.0, 175.0)),
                    ambient_temp_c=ambient_temp_c,
                    initial_soc_pct=initial_soc_pct,
                )

            # Orthogonal healthy vs faulty split across all routes & ambients (-5 C..48 C).
            if (run_id // 3) % 3 == 0 or (run_id % 5 == 0):
                fault_inject_s = None
                fault_flags = FaultFlags()
            else:
                fault_inject_s = int(rng.integers(5, 160))
                fault_flags = fault_catalog[int(rng.integers(0, len(fault_catalog)))]

        scenarios.append(
            DriveScenario(
                run_id=run_id,
                preset_id=preset_id,
                route_id=route_id,
                mode="route",
                ambient_temp_c=ambient_temp_c,
                initial_soc_pct=initial_soc_pct,
                regen_level=regen_level,
                fault_inject_s=fault_inject_s,
                fault_flags=fault_flags,
                part_specs=part_specs,
                custom_overrides=overrides,
            )
        )
    return scenarios


def _simulate_scenario(
    scenario: DriveScenario,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Run one full physics simulation and extract 1 Hz causal features and forward labels."""
    ring = TelemetryRingBuffer()

    def _observe_numeric(s: EVSimulator) -> None:
        ring.push_values(
            s.battery.temps_k - CELSIUS_TO_KELVIN_OFFSET,
            s.battery.module_voltages_v,
            timestamp_s=s.elapsed_s,
            speed_kmh=max(0.0, s.speed_mps * 3.6),
            grade_pct=max(-45.0, min(45.0, s.grade_pct)),
            pack_voltage_v=max(0.0, s.battery.pack_voltage_v),
            pack_current_a=s.battery.pack_current_a,
            soc_pct=min(max(s.battery.soc * 100.0, 0.0), 100.0),
            nominal_voltage_v=s.profile.nominal_voltage_v,
        )

    sim = EVSimulator(
        SimulationConfig(
            profile_id=scenario.preset_id,
            custom_overrides=scenario.custom_overrides,
            route_id=scenario.route_id,
            mode=scenario.mode,
            regen_level=scenario.regen_level,
            environment=EnvironmentConfig(ambient_temp_c=scenario.ambient_temp_c),
            part_specs=scenario.part_specs,
        ),
        numeric_observer=_observe_numeric,
    )
    if scenario.mode == "manual":
        sim.set_manual_inputs(throttle=0.0, brake=0.0, regen_level=scenario.regen_level, grade_pct=0.0)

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

        sim.step(STEPS_PER_SECOND)
        last_feat = ring.extract_vector(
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
    is_stationary_run = scenario.mode == "manual" and distances_m[-1] < 250.0
    range_mask = np.full(usable_len, not is_stationary_run, dtype=bool)

    pack_wh = sim.profile.pack_capacity_kwh * 1000.0
    inject_s = scenario.fault_inject_s
    has_agg_load = scenario.fault_flags.aggressive_thermal_load
    for i in range(usable_len):
        end_idx = i + HORIZON_S
        sustained_hot = max(max_temps[i + 60 : end_idx + 1]) >= 42.5
        localized_spread = max(spreads[i : end_idx + 1]) >= 1.35
        rapid_heating = (mean_temps[end_idx] - mean_temps[i]) >= 1.5 and max_temps[end_idx] >= 32.0
        y_risk[i] = 1 if (sustained_hot or localized_spread or rapid_heating) else 0

        if not is_stationary_run:
            r_end = i + RANGE_HORIZON_S
            if distances_m[r_end] - distances_m[i] < 500.0:
                r_end = RUN_DURATION_S - 1
            seg_dist_m = distances_m[r_end] - distances_m[i]
            if seg_dist_m < 200.0:
                range_mask[i] = False
            else:
                delta_km = seg_dist_m / 1000.0
                delta_wh = net_whs[r_end] - net_whs[i]
                wh_per_km = min(max(delta_wh / delta_km, 95.0), 380.0)
                y_range[i] = min(max((socs[i] * pack_wh) / wh_per_km, 0.0), 700.0)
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
        "n_estimators": 120,
        "max_depth": 5,
        "learning_rate": 0.06,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "min_child_weight": 3,
        "reg_lambda": 2.0,
        "eval_metric": "logloss",
        "random_state": 42,
        "n_jobs": 4,
    }
    reg_params: dict[str, object] = {
        "n_estimators": 180,
        "max_depth": 6,
        "learning_rate": 0.05,
        "subsample": 0.85,
        "colsample_bytree": 0.90,
        "min_child_weight": 3,
        "reg_lambda": 2.0,
        "objective": "reg:squarederror",
        "random_state": 42,
        "n_jobs": 4,
    }

    for train_idx, val_idx in gkf.split(x_all, y_risk_all, groups=groups_all):
        clf = xgb.XGBClassifier(**clf_params)
        clf.fit(x_all[train_idx], y_risk_all[train_idx])
        booster = clf.get_booster()
        val_logits = booster.inplace_predict(x_all[val_idx], predict_type="margin")
        oof_risk_logits[val_idx] = val_logits

        inner_oof_logits = np.zeros(len(train_idx), dtype=np.float64)
        inner_gkf = GroupKFold(n_splits=4)
        for in_tr, in_va in inner_gkf.split(
            x_all[train_idx], y_risk_all[train_idx], groups=groups_all[train_idx]
        ):
            inner_clf = xgb.XGBClassifier(**clf_params)
            inner_clf.fit(x_all[train_idx[in_tr]], y_risk_all[train_idx[in_tr]])
            inner_oof_logits[in_va] = inner_clf.get_booster().inplace_predict(
                x_all[train_idx[in_va]], predict_type="margin"
            )

        platt = LogisticRegression(random_state=42)
        platt.fit(inner_oof_logits.reshape(-1, 1), y_risk_all[train_idx])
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
