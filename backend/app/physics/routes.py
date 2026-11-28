import math
from dataclasses import dataclass
from typing import Literal

RouteId = Literal["urban_stop_go", "expressway_cruise", "ghat_climb"]

KMH_TO_MPS = 1.0 / 3.6


@dataclass(frozen=True, slots=True)
class RouteSample:
    """Instantaneous route target speed (m/s) and road grade (percent)."""

    target_speed_mps: float
    grade_pct: float


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if x <= edge0:
        return 0.0
    if x >= edge1:
        return 1.0
    t = (x - edge0) / (edge1 - edge0)
    return t * t * (3.0 - 2.0 * t)


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _urban_stop_go(elapsed_s: float, distance_m: float) -> RouteSample:
    t = elapsed_s % 120.0
    if t < 8.0:
        speed_kmh = 0.0
    elif t < 20.0:
        speed_kmh = _lerp(0.0, 44.0, _smoothstep(8.0, 20.0, t))
    elif t < 34.0:
        speed_kmh = 44.0 + 3.0 * math.sin(2.0 * math.pi * (t - 20.0) / 14.0)
    elif t < 46.0:
        speed_kmh = _lerp(44.0, 0.0, _smoothstep(34.0, 46.0, t))
    elif t < 54.0:
        speed_kmh = 0.0
    elif t < 70.0:
        speed_kmh = _lerp(0.0, 54.0, _smoothstep(54.0, 70.0, t))
    elif t < 90.0:
        speed_kmh = 52.0 + 3.0 * math.sin(2.0 * math.pi * (t - 70.0) / 20.0)
    elif t < 104.0:
        speed_kmh = _lerp(52.0, 0.0, _smoothstep(90.0, 104.0, t))
    elif t < 112.0:
        speed_kmh = _lerp(0.0, 22.0, _smoothstep(104.0, 112.0, t))
    else:
        speed_kmh = _lerp(22.0, 0.0, _smoothstep(112.0, 120.0, t))

    grade_pct = 0.5 + 2.5 * math.sin(2.0 * math.pi * distance_m / 650.0)
    return RouteSample(target_speed_mps=speed_kmh * KMH_TO_MPS, grade_pct=grade_pct)


def _expressway_cruise(elapsed_s: float, distance_m: float) -> RouteSample:
    t = elapsed_s % 180.0
    speed_kmh = 105.0 + 10.0 * math.sin(2.0 * math.pi * t / 180.0)
    grade_pct = 0.5 + 2.8 * math.sin(2.0 * math.pi * distance_m / 1800.0)
    return RouteSample(target_speed_mps=speed_kmh * KMH_TO_MPS, grade_pct=grade_pct)


def _ghat_climb(_elapsed_s: float, distance_m: float) -> RouteSample:
    s = distance_m % 8000.0
    if s < 300.0:
        ramp = _smoothstep(0.0, 300.0, s)
        grade_pct = _lerp(0.0, 8.5, ramp)
        speed_kmh = _lerp(62.0, 70.0, ramp)
    elif s < 3400.0:
        grade_pct = 8.5 + 2.5 * math.sin(2.0 * math.pi * (s - 300.0) / 1550.0)
        speed_kmh = 70.0 - 3.0 * math.sin(2.0 * math.pi * (s - 300.0) / 1550.0)
    elif s < 4100.0:
        ramp = _smoothstep(3400.0, 4100.0, s)
        grade_pct = _lerp(8.5, -8.5, ramp)
        speed_kmh = _lerp(70.0, 58.0, ramp)
    elif s < 7500.0:
        grade_pct = -8.5 - 1.5 * math.sin(2.0 * math.pi * (s - 4100.0) / 1700.0)
        speed_kmh = 58.0
    else:
        ramp = _smoothstep(7500.0, 8000.0, s)
        grade_pct = _lerp(-8.5, 0.0, ramp)
        speed_kmh = _lerp(58.0, 62.0, ramp)

    return RouteSample(target_speed_mps=speed_kmh * KMH_TO_MPS, grade_pct=grade_pct)


_ROUTE_EVALUATORS = {
    "urban_stop_go": _urban_stop_go,
    "expressway_cruise": _expressway_cruise,
    "ghat_climb": _ghat_climb,
}


def sample_route(route_id: RouteId, elapsed_s: float, distance_m: float) -> RouteSample:
    """Evaluate deterministic target speed and road grade for the given route state."""
    return _ROUTE_EVALUATORS[route_id](elapsed_s, distance_m)
