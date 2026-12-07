import math
from dataclasses import dataclass
from typing import Literal

RouteId = Literal[
    "urban_stop_go",
    "expressway_cruise",
    "ghat_climb",
    "mumbai_pune_corridor",
    "bengaluru_orr_traffic",
    "delhi_jaipur_nh48",
    "manali_rohtang_climb",
]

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


def _mumbai_pune_corridor(_elapsed_s: float, distance_m: float) -> RouteSample:
    s = distance_m % 12000.0
    if s < 3500.0:
        speed_kmh = 98.0 + 7.0 * math.sin(2.0 * math.pi * s / 3500.0)
        grade_pct = 0.8 + 1.1 * math.sin(2.0 * math.pi * s / 1750.0)
    elif s < 4100.0:
        ramp = _smoothstep(3500.0, 4100.0, s)
        speed_kmh = _lerp(98.0, 66.0, ramp)
        grade_pct = _lerp(0.8, 8.2, ramp)
    elif s < 7700.0:
        phase = 2.0 * math.pi * (s - 4100.0) / 1800.0
        speed_kmh = 66.0 - 5.0 * math.sin(phase)
        grade_pct = 8.2 + 1.8 * math.sin(phase)
    elif s < 8300.0:
        ramp = _smoothstep(7700.0, 8300.0, s)
        speed_kmh = _lerp(66.0, 72.0, ramp)
        grade_pct = _lerp(8.2, -7.4, ramp)
    elif s < 11400.0:
        phase = 2.0 * math.pi * (s - 8300.0) / 1550.0
        speed_kmh = 72.0 + 4.0 * math.sin(phase)
        grade_pct = -7.4 - 1.3 * math.sin(phase)
    else:
        ramp = _smoothstep(11400.0, 12000.0, s)
        speed_kmh = _lerp(72.0, 98.0, ramp)
        grade_pct = _lerp(-7.4, 0.8, ramp)
    return RouteSample(target_speed_mps=speed_kmh * KMH_TO_MPS, grade_pct=grade_pct)


def _bengaluru_orr_traffic(elapsed_s: float, distance_m: float) -> RouteSample:
    t = elapsed_s % 95.0
    if t < 12.0:
        speed_kmh = 0.0
    elif t < 28.0:
        speed_kmh = _lerp(0.0, 24.0, _smoothstep(12.0, 28.0, t))
    elif t < 44.0:
        speed_kmh = _lerp(24.0, 44.0, _smoothstep(28.0, 44.0, t))
    elif t < 58.0:
        speed_kmh = _lerp(44.0, 12.0, _smoothstep(44.0, 58.0, t))
    elif t < 78.0:
        speed_kmh = _lerp(12.0, 38.0, _smoothstep(58.0, 78.0, t))
    elif t < 88.0:
        speed_kmh = _lerp(38.0, 0.0, _smoothstep(78.0, 88.0, t))
    else:
        speed_kmh = 0.0
    grade_pct = 2.6 * math.sin(2.0 * math.pi * distance_m / 1200.0) + 1.2 * math.sin(
        2.0 * math.pi * distance_m / 500.0
    )
    return RouteSample(target_speed_mps=speed_kmh * KMH_TO_MPS, grade_pct=grade_pct)


def _delhi_jaipur_nh48(elapsed_s: float, distance_m: float) -> RouteSample:
    t = elapsed_s % 210.0
    if t < 18.0:
        speed_kmh = _lerp(110.0, 42.0, _smoothstep(0.0, 18.0, t))
    elif t < 36.0:
        speed_kmh = _lerp(42.0, 112.0, _smoothstep(18.0, 36.0, t))
    else:
        speed_kmh = 110.0 + 7.5 * math.sin(2.0 * math.pi * (t - 36.0) / 174.0)
    grade_pct = 0.2 + 2.2 * math.sin(2.0 * math.pi * distance_m / 3600.0) + 1.0 * math.sin(
        2.0 * math.pi * distance_m / 1800.0
    )
    return RouteSample(target_speed_mps=speed_kmh * KMH_TO_MPS, grade_pct=grade_pct)


def _manali_rohtang_climb(_elapsed_s: float, distance_m: float) -> RouteSample:
    s = distance_m % 14000.0
    if s < 500.0:
        ramp = _smoothstep(0.0, 500.0, s)
        grade_pct = _lerp(1.5, 8.8, ramp)
        speed_kmh = _lerp(52.0, 44.0, ramp)
    elif s < 8600.0:
        hairpin = math.sin(2.0 * math.pi * (s - 500.0) / 900.0)
        grade_pct = 8.6 + 2.6 * hairpin
        speed_kmh = 43.0 - 6.0 * hairpin
    elif s < 9300.0:
        ramp = _smoothstep(8600.0, 9300.0, s)
        grade_pct = _lerp(8.6, -9.2, ramp)
        speed_kmh = _lerp(43.0, 46.0, ramp)
    elif s < 13400.0:
        hairpin = math.sin(2.0 * math.pi * (s - 9300.0) / 850.0)
        grade_pct = -9.2 - 1.8 * hairpin
        speed_kmh = 46.0 + 4.0 * math.sin(2.0 * math.pi * (s - 9300.0) / 1200.0)
    else:
        ramp = _smoothstep(13400.0, 14000.0, s)
        grade_pct = _lerp(-9.2, 1.5, ramp)
        speed_kmh = _lerp(46.0, 52.0, ramp)
    return RouteSample(target_speed_mps=speed_kmh * KMH_TO_MPS, grade_pct=grade_pct)


@dataclass(frozen=True, slots=True)
class RouteCatalogEntry:
    id: RouteId
    label: str
    short_label: str
    region: str
    description: str
    one_liner: str
    length_m: float
    step_m: float
    speed_time_scale: float
    base_elevation_m: float


ROUTE_CATALOG: tuple[RouteCatalogEntry, ...] = (
    RouteCatalogEntry(
        id="urban_stop_go",
        label="Urban Stop & Go",
        short_label="Urban",
        region="Metro City Cycle",
        description="Frequent 0-55 km/h stop-start cycles with -2% to +3% road grade.",
        one_liner="Frequent 0-55 km/h stops test regen recovery and city efficiency.",
        length_m=1950.0,
        step_m=25.0,
        speed_time_scale=1.5,
        base_elevation_m=0.0,
    ),
    RouteCatalogEntry(
        id="expressway_cruise",
        label="Expressway Cruise",
        short_label="Expressway",
        region="High-Speed Benchmark",
        description="Sustained 95-115 km/h high-load run with moderate undulations.",
        one_liner="Sustained 95-115 km/h speeds test high aero drag and inverter heat.",
        length_m=5400.0,
        step_m=60.0,
        speed_time_scale=2.0,
        base_elevation_m=0.0,
    ),
    RouteCatalogEntry(
        id="ghat_climb",
        label="Ghat Climb & Regen Descent",
        short_label="Ghat Climb",
        region="Western Ghats Loop",
        description="Sustained +6% to +11% hill climb followed by a long regen descent.",
        one_liner="Steep +11% uphill pulls stress pack; long descent tests regen.",
        length_m=8000.0,
        step_m=80.0,
        speed_time_scale=1.0,
        base_elevation_m=0.0,
    ),
    RouteCatalogEntry(
        id="mumbai_pune_corridor",
        label="Mumbai-Pune Expressway & Lonavala Ghat",
        short_label="Mum-Pune Ghat",
        region="Maharashtra (eWay + Ghat)",
        description="Fast 98-105 km/h concrete expressway transitioning into +10% Lonavala climb and steep regen descent.",
        one_liner="Combines 100 km/h expressway heat with +10% Lonavala climb and regen.",
        length_m=12000.0,
        step_m=120.0,
        speed_time_scale=1.6,
        base_elevation_m=45.0,
    ),
    RouteCatalogEntry(
        id="bengaluru_orr_traffic",
        label="Bengaluru Outer Ring Road Traffic",
        short_label="BLR ORR",
        region="Bengaluru Tech Corridor",
        description="Heavy Silk Board to Marathahalli stop-crawl waves with flyover ramps and frequent junction waits.",
        one_liner="Gridlock crawls stress idle HVAC drain, torque bursts, and light regen.",
        length_m=6000.0,
        step_m=60.0,
        speed_time_scale=2.4,
        base_elevation_m=915.0,
    ),
    RouteCatalogEntry(
        id="delhi_jaipur_nh48",
        label="Delhi-Jaipur NH48 Highway",
        short_label="DEL-JPR NH48",
        region="North India NH48",
        description="Sustained 105-117 km/h highway cruise across Aravalli undulations with periodic toll booth decelerations.",
        one_liner="High 115 km/h NH48 cruise maximizes wind drag and continuous motor heat.",
        length_m=10000.0,
        step_m=100.0,
        speed_time_scale=1.8,
        base_elevation_m=235.0,
    ),
    RouteCatalogEntry(
        id="manali_rohtang_climb",
        label="Manali-Rohtang Pass Climb",
        short_label="Manali-Rohtang",
        region="Himachal High Altitude",
        description="Continuous +11% Himalayan switchback ascent from 2,050 m followed by steep regenerative descent.",
        one_liner="Long +11% hairpin ascent challenges thermal cooling and steep regen control.",
        length_m=14000.0,
        step_m=140.0,
        speed_time_scale=2.0,
        base_elevation_m=2050.0,
    ),
)


_ROUTE_EVALUATORS = {
    "urban_stop_go": _urban_stop_go,
    "expressway_cruise": _expressway_cruise,
    "ghat_climb": _ghat_climb,
    "mumbai_pune_corridor": _mumbai_pune_corridor,
    "bengaluru_orr_traffic": _bengaluru_orr_traffic,
    "delhi_jaipur_nh48": _delhi_jaipur_nh48,
    "manali_rohtang_climb": _manali_rohtang_climb,
}


def sample_route(route_id: RouteId, elapsed_s: float, distance_m: float) -> RouteSample:
    """Evaluate deterministic target speed and road grade for the given route state."""
    return _ROUTE_EVALUATORS[route_id](elapsed_s, distance_m)
