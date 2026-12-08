from concurrent.futures import ThreadPoolExecutor
import time
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from app.design.prototypes import BodyStyle, EVPrototype, get_prototype
from app.design.validator import (
    BenchmarkStatus,
    TestBenchResult,
    normalize_selected_parts,
    run_design_test_bench,
    validate_design_build,
)
from app.physics.economics import TcoCalculationRequest, calculate_ev_tco_and_aging

WinnerSide = Literal["A", "B", "TIE"]


class CompareBuildInput(BaseModel):
    """Configuration for one side (Build A or Build B) of a comparative benchmark run."""

    model_config = ConfigDict(extra="forbid")

    label: str | None = None
    prototype_id: str | None = None
    body_style: BodyStyle | None = None
    selected_parts: dict[str, str] | None = Field(
        default=None,
        validation_alias=AliasChoices("selected_parts", "part_specs", "parts"),
    )


class DesignCompareRequest(BaseModel):
    """Side-by-side comparison request across two EV builds and shared charging assumptions."""

    model_config = ConfigDict(extra="forbid")

    build_a: CompareBuildInput = Field(
        default_factory=lambda: CompareBuildInput(prototype_id="tata_nexon_ev_45")
    )
    build_b: CompareBuildInput = Field(
        default_factory=lambda: CompareBuildInput(prototype_id="maruti_evitara_61")
    )
    home_charge_share_pct: float = Field(default=80.0, ge=0.0, le=100.0)
    solar_hours_discount: bool = False


class CompareBuildSummary(BaseModel):
    """Normalized physics, BOM, and TCO summary for one evaluated EV build."""

    model_config = ConfigDict(extra="forbid")

    slot: Literal["A", "B"]
    label: str
    prototype_id: str | None
    body_style: BodyStyle
    selected_parts: dict[str, str]
    compatible: bool
    validation_status: Literal["COMPATIBLE", "WARNING", "INCOMPATIBLE"]
    overall_benchmark_status: BenchmarkStatus
    real_world_range_km: float
    claimed_range_km: float
    price_inr_lakhs: float
    accel_0_100_s: float
    thermal_soak_temp_c: float
    thermal_safety_status: BenchmarkStatus
    thermal_delta_t_c: float
    curb_mass_kg: float
    running_cost_inr_per_km: float
    mixed_wh_per_km: float
    clearance_score: float
    dc_fast_charge_kw: float
    pack_capacity_kwh: float
    motor_power_kw: float
    composite_score: float
    test_bench: TestBenchResult


class CompareDeltaMetric(BaseModel):
    """Side-by-side normalized delta badge for a single headline metric."""

    model_config = ConfigDict(extra="forbid")

    metric_id: str
    label: str
    unit: str
    higher_is_better: bool
    a_value: float
    b_value: float
    delta_b_minus_a: float
    a_display: str
    b_display: str
    delta_display: str
    winner: WinnerSide


class DesignCompareResponse(BaseModel):
    """Full side-by-side physics benchmark comparison response."""

    model_config = ConfigDict(extra="forbid")

    execution_time_ms: float
    build_a: CompareBuildSummary
    build_b: CompareBuildSummary
    deltas: list[CompareDeltaMetric]
    a_wins_count: int
    b_wins_count: int
    winner: WinnerSide
    winner_label: str
    winner_reason: str


def _resolve_build_parts_and_label(
    spec: CompareBuildInput,
    *,
    default_proto_id: str,
    fallback_parts: dict[str, str] | None,
    fallback_proto_id: str | None,
    fallback_body_style: BodyStyle | None,
) -> tuple[str, str | None, BodyStyle | None, dict[str, str]]:
    resolved_proto_id = spec.prototype_id if spec.prototype_id is not None else fallback_proto_id
    proto: EVPrototype | None = None
    if resolved_proto_id is not None:
        proto = get_prototype(resolved_proto_id)
        if proto is None:
            raise ValueError(f"Unknown prototype_id: {resolved_proto_id}")
    elif fallback_parts is None:
        proto = get_prototype(default_proto_id)
        resolved_proto_id = default_proto_id

    if spec.selected_parts is not None:
        raw_parts = dict(spec.selected_parts)
    elif proto is not None:
        raw_parts = dict(proto.selected_parts)
    elif fallback_parts is not None:
        raw_parts = dict(fallback_parts)
    else:
        raw_parts = {}

    normalized = normalize_selected_parts(raw_parts, prototype_id=resolved_proto_id)
    resolved_body_style = spec.body_style
    if resolved_body_style is None:
        if proto is not None and spec.prototype_id is not None:
            resolved_body_style = proto.proportions.body_style
        else:
            resolved_body_style = fallback_body_style

    if spec.label and spec.label.strip():
        resolved_label = spec.label.strip()
    elif proto is not None:
        is_modified = any(
            normalized.get(pid) != part_spec for pid, part_spec in proto.selected_parts.items()
        )
        resolved_label = f"{proto.name} (Modified)" if is_modified else proto.name
    else:
        resolved_label = "Custom EV Build"

    return resolved_label, resolved_proto_id, resolved_body_style, normalized


def _evaluate_single_build(
    slot: Literal["A", "B"],
    label: str,
    prototype_id: str | None,
    body_style: BodyStyle | None,
    selected_parts: dict[str, str],
    *,
    home_charge_share_pct: float,
    solar_hours_discount: bool,
) -> CompareBuildSummary:
    validation = validate_design_build(
        selected_parts,
        prototype_id=prototype_id,
        body_style=body_style,
    )
    bench = run_design_test_bench(
        selected_parts,
        prototype_id=prototype_id,
        body_style=body_style,
    )
    by_id = {b.benchmark_id: b for b in bench.benchmarks}
    range_b = by_id["indian_mixed_range"]
    accel_b = by_id["accel_0_100"]
    thermal_b = by_id["summer_thermal_soak"]
    clear_b = by_id["rough_road_clearance"]

    mixed_wh_per_km = float(range_b.details.get("mixed_wh_per_km", 142.0))
    delta_t_c = float(thermal_b.details.get("delta_t_c", 0.0))
    chemistry: Literal["lfp", "nmc"] = (
        "nmc" if "nmc" in selected_parts.get("battery_pack", "") else "lfp"
    )
    tco = calculate_ev_tco_and_aging(
        TcoCalculationRequest(
            pack_capacity_kwh=bench.vehicle_specs.pack_capacity_kwh,
            battery_chemistry=chemistry,
            vehicle_efficiency_wh_per_km=min(max(mixed_wh_per_km, 75.0), 350.0),
            ev_price_inr_lakhs=bench.bom.estimated_cost_inr_lakhs,
            home_charge_share_pct=home_charge_share_pct,
            solar_hours_discount=solar_hours_discount,
        )
    )

    # Composite engineering score [0..100] balancing real range, safety, pace, cost, and efficiency.
    range_pts = min(max((range_b.measured_value - 150.0) / 360.0, 0.0), 1.0) * 30.0
    accel_pts = min(max((13.0 - accel_b.measured_value) / 6.5, 0.0), 1.0) * 18.0
    thermal_pts = (
        24.0
        if thermal_b.status == "PASS"
        else (13.0 if thermal_b.status == "WARN" else 2.0)
    )
    price_pts = min(max((26.0 - bench.bom.estimated_cost_inr_lakhs) / 14.5, 0.0), 1.0) * 16.0
    run_cost_pts = min(max((3.2 - tco.ev_running_cost_inr_per_km) / 2.2, 0.0), 1.0) * 12.0
    compat_penalty = 0.0 if validation.compatible else 22.0
    composite = round(
        max(0.0, min(100.0, range_pts + accel_pts + thermal_pts + price_pts + run_cost_pts - compat_penalty)),
        1,
    )

    return CompareBuildSummary(
        slot=slot,
        label=label,
        prototype_id=prototype_id,
        body_style=bench.vehicle_specs.body_style,
        selected_parts=dict(selected_parts),
        compatible=validation.compatible,
        validation_status=validation.status,
        overall_benchmark_status=bench.overall_status,
        real_world_range_km=range_b.measured_value,
        claimed_range_km=bench.vehicle_specs.claimed_range_km,
        price_inr_lakhs=bench.bom.estimated_cost_inr_lakhs,
        accel_0_100_s=accel_b.measured_value,
        thermal_soak_temp_c=thermal_b.measured_value,
        thermal_safety_status=thermal_b.status,
        thermal_delta_t_c=delta_t_c,
        curb_mass_kg=bench.bom.total_curb_mass_kg,
        running_cost_inr_per_km=tco.ev_running_cost_inr_per_km,
        mixed_wh_per_km=round(mixed_wh_per_km, 1),
        clearance_score=clear_b.measured_value,
        dc_fast_charge_kw=bench.vehicle_specs.dc_fast_charge_kw,
        pack_capacity_kwh=bench.vehicle_specs.pack_capacity_kwh,
        motor_power_kw=bench.vehicle_specs.motor_power_kw,
        composite_score=composite,
        test_bench=bench,
    )


def _metric_winner(
    a_val: float,
    b_val: float,
    *,
    higher_is_better: bool,
    tie_eps: float,
) -> WinnerSide:
    diff = b_val - a_val
    if abs(diff) <= tie_eps:
        return "TIE"
    if higher_is_better:
        return "B" if diff > 0 else "A"
    return "B" if diff < 0 else "A"


def compare_ev_builds(
    req: DesignCompareRequest,
    *,
    active_parts: dict[str, str] | None = None,
    active_prototype_id: str | None = None,
    active_body_style: BodyStyle | None = None,
) -> DesignCompareResponse:
    """Run identical physics benchmark suites against Build A and Build B and compute deltas."""
    t0 = time.perf_counter()

    label_a, proto_a, style_a, parts_a = _resolve_build_parts_and_label(
        req.build_a,
        default_proto_id="tata_nexon_ev_45",
        fallback_parts=active_parts,
        fallback_proto_id=active_prototype_id or "tata_nexon_ev_45",
        fallback_body_style=active_body_style,
    )
    label_b, proto_b, style_b, parts_b = _resolve_build_parts_and_label(
        req.build_b,
        default_proto_id="maruti_evitara_61",
        fallback_parts=None,
        fallback_proto_id=req.build_b.prototype_id or "maruti_evitara_61",
        fallback_body_style=None,
    )

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(
            _evaluate_single_build,
            "A",
            label_a,
            proto_a,
            style_a,
            parts_a,
            home_charge_share_pct=req.home_charge_share_pct,
            solar_hours_discount=req.solar_hours_discount,
        )
        fut_b = pool.submit(
            _evaluate_single_build,
            "B",
            label_b,
            proto_b,
            style_b,
            parts_b,
            home_charge_share_pct=req.home_charge_share_pct,
            solar_hours_discount=req.solar_hours_discount,
        )
        res_a = fut_a.result()
        res_b = fut_b.result()

    tier_rank: dict[BenchmarkStatus, int] = {"PASS": 3, "WARN": 2, "FAIL": 1}
    rank_a = tier_rank[res_a.thermal_safety_status]
    rank_b = tier_rank[res_b.thermal_safety_status]
    if rank_a != rank_b:
        thermal_winner: WinnerSide = "A" if rank_a > rank_b else "B"
    else:
        thermal_winner = _metric_winner(
            res_a.thermal_soak_temp_c,
            res_b.thermal_soak_temp_c,
            higher_is_better=False,
            tie_eps=0.15,
        )

    deltas = [
        CompareDeltaMetric(
            metric_id="real_world_range_km",
            label="Real-World Range",
            unit="km",
            higher_is_better=True,
            a_value=res_a.real_world_range_km,
            b_value=res_b.real_world_range_km,
            delta_b_minus_a=round(res_b.real_world_range_km - res_a.real_world_range_km, 1),
            a_display=f"{res_a.real_world_range_km:.0f} km",
            b_display=f"{res_b.real_world_range_km:.0f} km",
            delta_display=f"{res_b.real_world_range_km - res_a.real_world_range_km:+.0f} km",
            winner=_metric_winner(
                res_a.real_world_range_km,
                res_b.real_world_range_km,
                higher_is_better=True,
                tie_eps=1.0,
            ),
        ),
        CompareDeltaMetric(
            metric_id="price_inr_lakhs",
            label="Estimated Price",
            unit="₹ Lakhs",
            higher_is_better=False,
            a_value=res_a.price_inr_lakhs,
            b_value=res_b.price_inr_lakhs,
            delta_b_minus_a=round(res_b.price_inr_lakhs - res_a.price_inr_lakhs, 2),
            a_display=f"₹{res_a.price_inr_lakhs:.2f} L",
            b_display=f"₹{res_b.price_inr_lakhs:.2f} L",
            delta_display=f"{res_b.price_inr_lakhs - res_a.price_inr_lakhs:+.2f} L",
            winner=_metric_winner(
                res_a.price_inr_lakhs,
                res_b.price_inr_lakhs,
                higher_is_better=False,
                tie_eps=0.05,
            ),
        ),
        CompareDeltaMetric(
            metric_id="accel_0_100_s",
            label="0-100 km/h Sprint",
            unit="s",
            higher_is_better=False,
            a_value=res_a.accel_0_100_s,
            b_value=res_b.accel_0_100_s,
            delta_b_minus_a=round(res_b.accel_0_100_s - res_a.accel_0_100_s, 2),
            a_display=f"{res_a.accel_0_100_s:.2f} s",
            b_display=f"{res_b.accel_0_100_s:.2f} s",
            delta_display=f"{res_b.accel_0_100_s - res_a.accel_0_100_s:+.2f} s",
            winner=_metric_winner(
                res_a.accel_0_100_s,
                res_b.accel_0_100_s,
                higher_is_better=False,
                tie_eps=0.05,
            ),
        ),
        CompareDeltaMetric(
            metric_id="thermal_soak_temp_c",
            label="45°C Thermal Safety",
            unit="°C",
            higher_is_better=False,
            a_value=res_a.thermal_soak_temp_c,
            b_value=res_b.thermal_soak_temp_c,
            delta_b_minus_a=round(res_b.thermal_soak_temp_c - res_a.thermal_soak_temp_c, 1),
            a_display=f"{res_a.thermal_safety_status} ({res_a.thermal_soak_temp_c:.1f}°C)",
            b_display=f"{res_b.thermal_safety_status} ({res_b.thermal_soak_temp_c:.1f}°C)",
            delta_display=f"{res_b.thermal_soak_temp_c - res_a.thermal_soak_temp_c:+.1f} °C",
            winner=thermal_winner,
        ),
        CompareDeltaMetric(
            metric_id="curb_mass_kg",
            label="Curb Mass",
            unit="kg",
            higher_is_better=False,
            a_value=res_a.curb_mass_kg,
            b_value=res_b.curb_mass_kg,
            delta_b_minus_a=round(res_b.curb_mass_kg - res_a.curb_mass_kg, 1),
            a_display=f"{res_a.curb_mass_kg:.0f} kg",
            b_display=f"{res_b.curb_mass_kg:.0f} kg",
            delta_display=f"{res_b.curb_mass_kg - res_a.curb_mass_kg:+.0f} kg",
            winner=_metric_winner(
                res_a.curb_mass_kg,
                res_b.curb_mass_kg,
                higher_is_better=False,
                tie_eps=2.0,
            ),
        ),
        CompareDeltaMetric(
            metric_id="running_cost_inr_per_km",
            label="Running Cost",
            unit="₹/km",
            higher_is_better=False,
            a_value=res_a.running_cost_inr_per_km,
            b_value=res_b.running_cost_inr_per_km,
            delta_b_minus_a=round(
                res_b.running_cost_inr_per_km - res_a.running_cost_inr_per_km, 2
            ),
            a_display=f"₹{res_a.running_cost_inr_per_km:.2f}/km",
            b_display=f"₹{res_b.running_cost_inr_per_km:.2f}/km",
            delta_display=f"{res_b.running_cost_inr_per_km - res_a.running_cost_inr_per_km:+.2f} ₹/km",
            winner=_metric_winner(
                res_a.running_cost_inr_per_km,
                res_b.running_cost_inr_per_km,
                higher_is_better=False,
                tie_eps=0.01,
            ),
        ),
    ]

    a_wins = sum(1 for d in deltas if d.winner == "A")
    b_wins = sum(1 for d in deltas if d.winner == "B")
    score_diff = res_b.composite_score - res_a.composite_score

    if abs(score_diff) <= 0.4 and a_wins == b_wins:
        overall_winner: WinnerSide = "TIE"
        winner_label = "Balanced Tie"
        winner_reason = (
            f"Both builds tied evenly across {a_wins} headline categories and composite score "
            f"({res_a.composite_score:.1f} vs {res_b.composite_score:.1f})."
        )
    elif score_diff > 0 or (abs(score_diff) <= 0.4 and b_wins > a_wins):
        overall_winner = "B"
        winner_label = res_b.label
        winner_reason = (
            f"{res_b.label} leads composite physics score ({res_b.composite_score:.1f} vs "
            f"{res_a.composite_score:.1f}) with {b_wins}/{len(deltas)} category wins."
        )
    else:
        overall_winner = "A"
        winner_label = res_a.label
        winner_reason = (
            f"{res_a.label} leads composite physics score ({res_a.composite_score:.1f} vs "
            f"{res_b.composite_score:.1f}) with {a_wins}/{len(deltas)} category wins."
        )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return DesignCompareResponse(
        execution_time_ms=elapsed_ms,
        build_a=res_a,
        build_b=res_b,
        deltas=deltas,
        a_wins_count=a_wins,
        b_wins_count=b_wins,
        winner=overall_winner,
        winner_label=winner_label,
        winner_reason=winner_reason,
    )
