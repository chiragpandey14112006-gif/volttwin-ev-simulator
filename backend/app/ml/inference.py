from collections.abc import Mapping
import json
import math
from pathlib import Path

import xgboost as xgb

from app.ml.features import TelemetryRingBuffer
from app.physics.profiles import CELSIUS_TO_KELVIN_OFFSET
from app.physics.simulator import EVSimulator, SimulationConfig

DEFAULT_ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"


class ModelBundle:
    """Thread-safe immutable container holding preloaded XGBoost boosters and CV metrics."""

    def __init__(self, artifacts_dir: Path = DEFAULT_ARTIFACTS_DIR) -> None:
        self.artifacts_dir = artifacts_dir
        self.thermal_booster = xgb.Booster()
        self.thermal_booster.load_model(str(artifacts_dir / "thermal_risk_model.json"))

        self.range_booster = xgb.Booster()
        self.range_booster.load_model(str(artifacts_dir / "dynamic_range_model.json"))

        calibrator = json.loads(
            (artifacts_dir / "thermal_risk_calibrator.json").read_text(encoding="utf-8")
        )
        self.platt_coef: float = float(calibrator["coef"])
        self.platt_intercept: float = float(calibrator["intercept"])

        self.cv_metrics: dict[str, object] = json.loads(
            (artifacts_dir / "cv_metrics.json").read_text(encoding="utf-8")
        )


class OnlineInferenceSession:
    """Stateful per-simulator ring buffer executing sub-5ms online XGBoost inference."""

    def __init__(self, bundle: ModelBundle) -> None:
        self._bundle = bundle
        self._ring = TelemetryRingBuffer()

    def reset(self) -> None:
        self._ring.clear()

    def observe_step(self, sim: EVSimulator, raw_telemetry: Mapping[str, object]) -> None:
        """Update O(1) causal ring buffer on every fixed 0.05s physics step."""
        self._ring.push_frame(
            raw_telemetry,
            nominal_voltage_v=sim.profile.nominal_voltage_v,
        )

    def observe_numeric(self, sim: EVSimulator) -> None:
        """Update O(1) causal ring buffer directly from NumPy/SI state arrays without serialization."""
        self._ring.push_values(
            sim.battery.temps_k - CELSIUS_TO_KELVIN_OFFSET,
            sim.battery.module_voltages_v,
            timestamp_s=sim.elapsed_s,
            speed_kmh=max(0.0, sim.speed_mps * 3.6),
            grade_pct=max(-45.0, min(45.0, sim.grade_pct)),
            pack_voltage_v=max(0.0, sim.battery.pack_voltage_v),
            pack_current_a=sim.battery.pack_current_a,
            soc_pct=min(max(sim.battery.soc * 100.0, 0.0), 100.0),
            nominal_voltage_v=sim.profile.nominal_voltage_v,
        )

    def predict(
        self, sim: EVSimulator, raw_telemetry: Mapping[str, object]
    ) -> tuple[float, float]:
        """Run sub-5ms calibrated risk probability and dynamic range inference."""
        if self._ring.is_empty:
            self._ring.push_frame(
                raw_telemetry,
                nominal_voltage_v=sim.profile.nominal_voltage_v,
            )
        features = self._ring.extract_vector(
            pack_capacity_kwh=sim.profile.pack_capacity_kwh,
            ambient_temp_c=sim.profile.ambient_temp_c,
            vehicle_mass_kg=sim.profile.mass_kg,
            route_id=sim.route_id,
            mode=sim.mode,
            distance_m=sim.distance_m,
        )

        margin = float(
            self._bundle.thermal_booster.inplace_predict(
                features, predict_type="margin"
            )[0]
        )
        logit = max(-30.0, min(30.0, self._bundle.platt_coef * margin + self._bundle.platt_intercept))
        risk_prob = 1.0 / (1.0 + math.exp(-logit))

        range_km = float(self._bundle.range_booster.inplace_predict(features)[0])
        return min(max(risk_prob, 0.0), 1.0), max(range_km, 0.0)


def create_ml_simulator(
    bundle: ModelBundle,
    config: SimulationConfig | None = None,
    session_id: str = "rest",
) -> EVSimulator:
    """Construct an EVSimulator wired to a dedicated OnlineInferenceSession."""
    session = OnlineInferenceSession(bundle)
    return EVSimulator(
        config=config,
        numeric_observer=session.observe_numeric,
        ml_predictor=session.predict,
        on_reset=session.reset,
        session_id=session_id,
    )
