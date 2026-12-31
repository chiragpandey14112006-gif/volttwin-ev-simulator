from collections.abc import Mapping
import math
import threading
import time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.design.parts_catalog import (
    DESIGN_CATEGORIES,
    DESIGN_PARTS_CATALOG,
    DESIGN_PART_MAP,
    CategoryId,
    DesignPartId,
    PartOptionV2,
    resolve_part_option,
)
from app.design.prototypes import (
    BODY_STYLE_OFFSETS,
    BodyProportions,
    BodyStyle,
    EVPrototype,
    get_prototype,
)
from app.physics.environment import EnvironmentConfig
from app.physics.parts_health import PartId
from app.physics.profiles import CustomVehicleOverrides
from app.physics.simulator import EVSimulator, FIXED_DT_S, SimulationConfig

TOTAL_PARTS_COUNT = len(DESIGN_PARTS_CATALOG)  # 24
BenchmarkStatus = Literal["PASS", "WARN", "FAIL"]


class CategoryBomCount(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category_id: CategoryId
    label: str
    installed: int
    total: int


class VehicleDesignSpecs(BaseModel):
    """Derived physical parameters mapped from the 24-part build and prototype."""

    model_config = ConfigDict(extra="forbid")

    prototype_id: str | None = None
    body_style: BodyStyle
    pack_capacity_kwh: float
    nominal_voltage_v: float
    motor_power_kw: float
    motor_torque_nm: float
    dc_fast_charge_kw: float
    claimed_range_km: float
    drag_coefficient: float
    frontal_area_m2: float
    wheelbase_mm: int
    ground_clearance_mm: int
    net_efficiency_delta_pct: float
    extra_aux_load_w: float


class BomSummary(BaseModel):
    """Live 24-part Bill of Materials count, mass, and INR cost rollup."""

    model_config = ConfigDict(extra="forbid")

    installed_parts_count: int
    total_parts_count: int
    category_counts: list[CategoryBomCount]
    total_curb_mass_kg: float
    estimated_cost_inr_lakhs: float
    missing_part_ids: list[str]
    invalid_part_specs: dict[str, str]


class CompatibilityIssue(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    severity: Literal["WARN", "ERROR"]
    part_ids: list[str]
    message: str
    suggested_fix: dict[str, str]


class DesignValidationResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    compatible: bool
    status: Literal["COMPATIBLE", "WARNING", "INCOMPATIBLE"]
    bom: BomSummary
    vehicle_specs: VehicleDesignSpecs
    proportions: BodyProportions
    warnings: list[CompatibilityIssue]
    plain_english_tips: list[str]
    auto_fix_patch: dict[str, str]


class TestBenchMetric(BaseModel):
    model_config = ConfigDict(extra="forbid")

    benchmark_id: str
    name: str
    status: BenchmarkStatus
    measured_value: float
    unit: str
    target_label: str
    baseline_value: float
    delta_value: float
    delta_summary: str
    plain_summary: str
    details: dict[str, float] = Field(default_factory=dict)


class BaselineDeltaComparison(BaseModel):
    model_config = ConfigDict(extra="forbid")

    baseline_prototype_id: str
    baseline_name: str
    accel_0_100_delta_s: float
    range_delta_km: float
    peak_battery_temp_delta_c: float
    clearance_score_delta: float
    curb_mass_delta_kg: float
    cost_delta_inr_lakhs: float


class TestBenchResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    overall_status: BenchmarkStatus
    execution_time_ms: float
    baseline_prototype_id: str
    baseline_name: str
    bom: BomSummary
    vehicle_specs: VehicleDesignSpecs
    benchmarks: list[TestBenchMetric]
    baseline_comparison: BaselineDeltaComparison


def _resolve_prototype_and_style(
    prototype_id: str | None,
    body_style: BodyStyle | None,
) -> tuple[EVPrototype, BodyProportions]:
    proto = get_prototype(prototype_id or "") or get_prototype("tata_nexon_ev_45")
    assert proto is not None
    proportions = proto.proportions
    if body_style is not None and body_style != proportions.body_style:
        style_defaults: dict[BodyStyle, BodyProportions] = {
            "micro_suv": BodyProportions(
                body_style="micro_suv",
                body_archetype="micro_ev",
                length_mm=3857,
                width_mm=1742,
                height_mm=1633,
                wheelbase_mm=2445,
                track_width_mm=1470,
                ground_clearance_mm=195,
                roof_height_mm=1633,
                front_fascia_style="pixel_bar_city",
                wheel_spoke_style="compact_steel_cap",
                paint_finish_preset="arctic_titanium_pearl",
                aero_package="city_flush_aero",
            ),
            "compact_suv": BodyProportions(
                body_style="compact_suv",
                body_archetype="compact_suv",
                length_mm=3994,
                width_mm=1811,
                height_mm=1616,
                wheelbase_mm=2498,
                track_width_mm=1540,
                ground_clearance_mm=190,
                roof_height_mm=1616,
                front_fascia_style="split_drl_suv",
                wheel_spoke_style="aero_turbine_5",
                paint_finish_preset="cobalt_steel_metallic",
                aero_package="active_suv_cladding",
            ),
            "midsize_suv": BodyProportions(
                body_style="midsize_suv",
                body_archetype="coupe_suv",
                length_mm=4275,
                width_mm=1800,
                height_mm=1640,
                wheelbase_mm=2700,
                track_width_mm=1575,
                ground_clearance_mm=185,
                roof_height_mm=1640,
                front_fascia_style="cyber_blade_coupe",
                wheel_spoke_style="twin_blade_sport",
                paint_finish_preset="stealth_slate_metallic",
                aero_package="fastback_ducktail",
            ),
        }
        proportions = style_defaults[body_style]
    return proto, proportions


def normalize_selected_parts(
    selected_parts: Mapping[str, str],
    prototype_id: str | None = None,
) -> dict[DesignPartId, str]:
    """Return a complete 24-part spec dictionary filling missing/invalid keys safely."""
    proto = get_prototype(prototype_id or "") or get_prototype("beginner_custom_starter")
    assert proto is not None
    normalized: dict[DesignPartId, str] = {}
    for part in DESIGN_PARTS_CATALOG:
        pid = part.part_id
        candidate = selected_parts.get(pid)
        if candidate is not None and any(opt.spec_id == candidate for opt in part.options):
            normalized[pid] = candidate
        else:
            normalized[pid] = proto.selected_parts[pid]
    return normalized


def _resolve_options_map(
    complete_parts: Mapping[DesignPartId, str],
) -> dict[DesignPartId, PartOptionV2]:
    return {
        part.part_id: resolve_part_option(part.part_id, complete_parts.get(part.part_id))
        for part in DESIGN_PARTS_CATALOG
    }


def compute_vehicle_specs(
    complete_parts: Mapping[DesignPartId, str],
    prototype_id: str | None = None,
    body_style: BodyStyle | None = None,
) -> tuple[VehicleDesignSpecs, BodyProportions]:
    """Compute effective EV physical parameters from the 24 selected parts and proportions."""
    proto, proportions = _resolve_prototype_and_style(prototype_id, body_style)
    opts = _resolve_options_map(complete_parts)

    pack_opt = opts["battery_pack"]
    motor_opt = opts["pmsm_motor"]
    ccs2_opt = opts["ccs2_charge_port"]
    skid_opt = opts["underbody_skid_plate"]
    tyres_opt = opts["tyres_hubs"]

    pack_kwh = pack_opt.capacity_kwh or proto.pack_capacity_kwh
    nominal_v = pack_opt.nominal_voltage_v or proto.nominal_voltage_v

    # Preserve exact prototype motor calibration when motor matches prototype default.
    if (
        prototype_id in ("maruti_evitara_49",)
        and complete_parts["pmsm_motor"] == proto.selected_parts["pmsm_motor"]
    ):
        motor_kw = proto.motor_power_kw
        motor_nm = proto.motor_torque_nm
    else:
        motor_kw = motor_opt.power_kw or proto.motor_power_kw
        motor_nm = motor_opt.torque_nm or proto.motor_torque_nm

    dc_kw = ccs2_opt.power_kw or proto.dc_fast_charge_kw
    if prototype_id == "tata_nexon_ev_45" and complete_parts["ccs2_charge_port"] == "ccs2_65kw":
        dc_kw = 60.0
    elif prototype_id == "maruti_evitara_49" and complete_parts["ccs2_charge_port"] == "ccs2_100kw":
        dc_kw = 70.0
    elif prototype_id == "maruti_evitara_61" and complete_parts["ccs2_charge_port"] == "ccs2_100kw":
        dc_kw = 90.0

    style_offsets = BODY_STYLE_OFFSETS[proportions.body_style]
    base_cd = proto.drag_coefficient if body_style is None else style_offsets["drag_coefficient"]
    base_area = proto.frontal_area_m2 if body_style is None else style_offsets["frontal_area_m2"]
    cd = min(max(base_cd + skid_opt.drag_delta + tyres_opt.drag_delta, 0.22), 0.45)

    net_eff_delta_pct = round(sum(opt.efficiency_delta_pct for opt in opts.values()), 2)
    extra_aux_w = sum(opt.aux_load_delta_w for opt in opts.values())

    # Anchor claimed MIDC range smoothly to the prototype's calibrated MIDC baseline.
    if (
        complete_parts == proto.selected_parts
        and body_style in (None, proto.proportions.body_style)
    ):
        claimed_range = proto.claimed_range_km
    else:
        base_opts = _resolve_options_map(proto.selected_parts)
        base_pack_kwh = base_opts["battery_pack"].capacity_kwh or proto.pack_capacity_kwh
        base_eff_pct = sum(opt.efficiency_delta_pct for opt in base_opts.values())
        base_style_offsets = BODY_STYLE_OFFSETS[proto.proportions.body_style]
        base_mass_kg = max(
            650.0,
            base_style_offsets["mass_offset_kg"] + sum(opt.mass_kg for opt in base_opts.values()),
        )
        new_mass_kg = max(
            650.0,
            style_offsets["mass_offset_kg"] + sum(opt.mass_kg for opt in opts.values()),
        )
        base_cd = min(
            max(
                proto.drag_coefficient
                + base_opts["underbody_skid_plate"].drag_delta
                + base_opts["tyres_hubs"].drag_delta,
                0.22,
            ),
            0.45,
        )
        base_crr = base_opts["tyres_hubs"].crr_factor
        new_crr = tyres_opt.crr_factor
        base_aux_w = sum(opt.aux_load_delta_w for opt in base_opts.values())

        cap_ratio = pack_kwh / max(base_pack_kwh, 1.0)
        eff_factor = max(0.75, min(1.30, 1.0 + (net_eff_delta_pct - base_eff_pct) * 0.008))
        aero_factor = max(
            0.78,
            min(1.22, ((base_cd * proto.frontal_area_m2) / max(cd * base_area, 0.2)) ** 0.35),
        )
        crr_factor = max(0.85, min(1.15, (base_crr / max(new_crr, 0.5)) ** 0.18))
        mass_factor = max(0.82, min(1.18, (base_mass_kg / new_mass_kg) ** 0.22))
        aux_factor = max(0.85, min(1.08, 1.0 - ((extra_aux_w - base_aux_w) / 1000.0) * 0.18))
        claimed_range = round(
            proto.claimed_range_km
            * cap_ratio
            * eff_factor
            * aero_factor
            * crr_factor
            * mass_factor
            * aux_factor,
            1,
        )

    specs = VehicleDesignSpecs(
        prototype_id=prototype_id,
        body_style=proportions.body_style,
        pack_capacity_kwh=round(pack_kwh, 2),
        nominal_voltage_v=round(nominal_v, 1),
        motor_power_kw=round(motor_kw, 1),
        motor_torque_nm=round(motor_nm, 1),
        dc_fast_charge_kw=round(dc_kw, 1),
        claimed_range_km=claimed_range,
        drag_coefficient=round(cd, 3),
        frontal_area_m2=round(base_area, 2),
        wheelbase_mm=proportions.wheelbase_mm,
        ground_clearance_mm=proportions.ground_clearance_mm,
        net_efficiency_delta_pct=net_eff_delta_pct,
        extra_aux_load_w=round(extra_aux_w, 1),
    )
    return specs, proportions


def compute_bom_summary(
    selected_parts: Mapping[str, str],
    prototype_id: str | None = None,
    body_style: BodyStyle | None = None,
) -> BomSummary:
    """Compute live 24-part BOM counts, category counts, curb mass (kg), and cost (INR Lakhs)."""
    _, proportions = _resolve_prototype_and_style(prototype_id, body_style)
    style_offsets = BODY_STYLE_OFFSETS[proportions.body_style]

    installed_count = 0
    total_mass = style_offsets["mass_offset_kg"]
    total_cost = style_offsets["cost_offset_lakhs"]
    missing_ids: list[str] = []
    invalid_specs: dict[str, str] = {}
    valid_present: set[DesignPartId] = set()

    for part in DESIGN_PARTS_CATALOG:
        pid = part.part_id
        spec_id = selected_parts.get(pid)
        if spec_id is None:
            missing_ids.append(pid)
            continue
        matched = next((opt for opt in part.options if opt.spec_id == spec_id), None)
        if matched is None:
            invalid_specs[pid] = spec_id
            continue
        valid_present.add(pid)
        installed_count += 1
        total_mass += matched.mass_kg
        total_cost += matched.cost_inr_lakhs

    category_counts = [
        CategoryBomCount(
            category_id=cat.category_id,
            label=cat.label,
            installed=sum(1 for pid in cat.part_ids if pid in valid_present),
            total=len(cat.part_ids),
        )
        for cat in DESIGN_CATEGORIES
    ]

    return BomSummary(
        installed_parts_count=installed_count,
        total_parts_count=TOTAL_PARTS_COUNT,
        category_counts=category_counts,
        total_curb_mass_kg=round(max(650.0, total_mass), 1),
        estimated_cost_inr_lakhs=round(max(1.0, total_cost), 2),
        missing_part_ids=missing_ids,
        invalid_part_specs=invalid_specs,
    )


def _evaluate_compatibility_rules(
    complete_parts: Mapping[DesignPartId, str],
) -> tuple[list[CompatibilityIssue], dict[str, str]]:
    opts = _resolve_options_map(complete_parts)
    issues: list[CompatibilityIssue] = []
    patch: dict[str, str] = {}

    pack_id = complete_parts["battery_pack"]
    bms_id = complete_parts["bms_controller"]
    ccs2_id = complete_parts["ccs2_charge_port"]
    motor_id = complete_parts["pmsm_motor"]
    harness_id = complete_parts["hv_busbar_harness"]
    dcdc_id = complete_parts["dcdc_converter"]
    cooling_id = complete_parts["cooling_loop"]
    fan_id = complete_parts["radiator_fan_module"]
    plate_id = complete_parts["battery_thermal_plate"]
    brake_id = complete_parts["brake_system"]
    adas_id = complete_parts["adas_tcu_suite"]

    nominal_v = opts["battery_pack"].nominal_voltage_v or 355.0

    # 1. Motor power vs battery pack capacity
    if motor_id == "pmsm_128kw" and pack_id == "lfp_30":
        issues.append(
            CompatibilityIssue(
                code="MOTOR_PACK_UNDERSIZED",
                severity="ERROR",
                part_ids=["pmsm_motor", "battery_pack"],
                message=(
                    "128 kW traction motor demands more peak current than a 30 kWh LFP pack can safely "
                    "sustain, causing heavy voltage sag and rapid cell heating."
                ),
                suggested_fix={"battery_pack": "lfp_49"},
            )
        )
        patch["battery_pack"] = "lfp_49"
    elif motor_id == "pmsm_106kw" and pack_id == "lfp_30":
        issues.append(
            CompatibilityIssue(
                code="MOTOR_PACK_HIGH_CRATE",
                severity="WARN",
                part_ids=["pmsm_motor", "battery_pack"],
                message=(
                    "106 kW motor pushes a 30 kWh pack past 3.5C during highway overtakes; step up to "
                    "at least the 40 kWh LFP pack for cooler operation."
                ),
                suggested_fix={"battery_pack": "lfp_40"},
            )
        )
        patch["battery_pack"] = "lfp_40"

    # 2. HV and LV voltage compatibility check across all parts defining compatible_voltage_range
    for part in DESIGN_PARTS_CATALOG:
        pid = part.part_id
        if pid == "battery_pack":
            continue
        vmin, vmax = opts[pid].compatible_voltage_range
        if vmin >= 100.0:
            if nominal_v < vmin or nominal_v > vmax:
                if pid == "pmsm_motor" and "battery_pack" in patch:
                    continue
                alt_opt = next(
                    (
                        o
                        for o in part.options
                        if o.compatible_voltage_range[0] <= nominal_v <= o.compatible_voltage_range[1]
                    ),
                    None,
                )
                if alt_opt is not None and pid != "pmsm_motor":
                    fix_map = {pid: alt_opt.spec_id}
                else:
                    pack_opt_match = next(
                        (
                            po
                            for po in DESIGN_PART_MAP["battery_pack"].options
                            if po.nominal_voltage_v is not None
                            and vmin <= po.nominal_voltage_v <= vmax
                        ),
                        None,
                    )
                    fix_spec = pack_opt_match.spec_id if pack_opt_match is not None else "lfp_49"
                    fix_map = {"battery_pack": fix_spec}
                issues.append(
                    CompatibilityIssue(
                        code="HV_VOLTAGE_MISMATCH" if pid == "pmsm_motor" else f"HV_VOLTAGE_MISMATCH_{pid.upper()}",
                        severity="ERROR",
                        part_ids=["battery_pack", pid],
                        message=(
                            f"Battery nominal voltage ({nominal_v:.0f} V) sits outside {part.name}'s "
                            f"compatible range ({vmin:.0f}-{vmax:.0f} V)."
                        ),
                        suggested_fix=fix_map,
                    )
                )
                patch.update(fix_map)
        elif vmax <= 24.0:
            lv_nominal_v = 13.7
            if lv_nominal_v < vmin or lv_nominal_v > vmax:
                alt_lv = next(
                    (
                        o
                        for o in part.options
                        if o.compatible_voltage_range[0] <= lv_nominal_v <= o.compatible_voltage_range[1]
                    ),
                    None,
                )
                fix_map = {pid: alt_lv.spec_id} if alt_lv is not None else {}
                issues.append(
                    CompatibilityIssue(
                        code=f"LV_VOLTAGE_MISMATCH_{pid.upper()}",
                        severity="WARN",
                        part_ids=[pid],
                        message=(
                            f"12V rail voltage ({lv_nominal_v:.1f} V) sits outside {part.name}'s "
                            f"compatible range ({vmin:.1f}-{vmax:.1f} V)."
                        ),
                        suggested_fix=fix_map,
                    )
                )
                patch.update(fix_map)

    # 3. High-power DC fast charging vs thermal plate & cooling loop
    if ccs2_id == "ccs2_100kw" and plate_id == "plate_std_alu":
        issues.append(
            CompatibilityIssue(
                code="FAST_CHARGE_WEAK_THERMAL_PLATE",
                severity="WARN",
                part_ids=["ccs2_charge_port", "battery_thermal_plate"],
                message=(
                    "100 kW DC fast charging generates intense cell heat; the standard aluminum cold plate "
                    "will throttle charging speed in Indian summer weather."
                ),
                suggested_fix={"battery_thermal_plate": "plate_dual_channel"},
            )
        )
        patch["battery_thermal_plate"] = "plate_dual_channel"

    if ccs2_id == "ccs2_100kw" and cooling_id == "cooling_single_chiller":
        issues.append(
            CompatibilityIssue(
                code="FAST_CHARGE_SINGLE_COOLING",
                severity="WARN",
                part_ids=["ccs2_charge_port", "cooling_loop"],
                message=(
                    "100 kW fast charging requires a Dual-Loop Active Thermal Chiller so battery cooling "
                    "never compromises cabin AC performance."
                ),
                suggested_fix={"cooling_loop": "cooling_dual_active"},
            )
        )
        patch["cooling_loop"] = "cooling_dual_active"

    # 4. High-current busbar harness for 128 kW motor
    if motor_id == "pmsm_128kw" and harness_id == "hv_harness_std":
        issues.append(
            CompatibilityIssue(
                code="HIGH_POWER_HARNESS_THERMAL",
                severity="WARN",
                part_ids=["pmsm_motor", "hv_busbar_harness"],
                message=(
                    "128 kW peak current runs hotter through standard HV cables; upgrade to the "
                    "High-Current Liquid-Adjacent Busbar harness."
                ),
                suggested_fix={"hv_busbar_harness": "hv_harness_liquid"},
            )
        )
        patch["hv_busbar_harness"] = "hv_harness_liquid"

    # 5. Brake sizing for heavy/high-output builds
    if brake_id == "brakes_front_disc_rear_drum" and (
        motor_id == "pmsm_128kw" or pack_id in ("lfp_49", "lfp_61")
    ):
        issues.append(
            CompatibilityIssue(
                code="BRAKE_THERMAL_UNDERSIZED",
                severity="WARN",
                part_ids=["brake_system", "battery_pack", "pmsm_motor"],
                message=(
                    "Heavier 48.8-61.1 kWh packs and 128 kW motors build momentum quickly; switch to "
                    "All-4 Ventilated Discs to avoid fade on ghat descents."
                ),
                suggested_fix={"brake_system": "brakes_all_disc"},
            )
        )
        patch["brake_system"] = "brakes_all_disc"

    # 6. 12V DC-DC headroom for Level 2 ADAS
    if adas_id == "safety_l2_adas_tcu" and dcdc_id == "dcdc_1_8kw":
        issues.append(
            CompatibilityIssue(
                code="ADAS_DCDC_UNDERSIZED",
                severity="WARN",
                part_ids=["adas_tcu_suite", "dcdc_converter"],
                message=(
                    "Level 2 ADAS radar, camera, and steering actuators draw extra 12V current; upgrade "
                    "to the 2.5 kW High-Aux DC-DC converter."
                ),
                suggested_fix={"dcdc_converter": "dcdc_2_5kw"},
            )
        )
        patch["dcdc_converter"] = "dcdc_2_5kw"

    # 7. Active BMS balancing for larger LFP packs
    if pack_id in ("lfp_49", "lfp_61") and bms_id == "bms_std_monitor":
        issues.append(
            CompatibilityIssue(
                code="LARGE_LFP_NEEDS_ACTIVE_BMS",
                severity="WARN",
                part_ids=["battery_pack", "bms_controller"],
                message=(
                    "Large LFP packs have a flat voltage curve that masks cell drift; Active Balancing "
                    "Smart BMS keeps all 16 modules aligned."
                ),
                suggested_fix={"bms_controller": "bms_active_smart"},
            )
        )
        patch["bms_controller"] = "bms_active_smart"

    # 8. Radiator condenser fan sizing for 45C Indian summer traffic
    if fan_id == "fan_single_speed" and (pack_id == "lfp_61" or motor_id == "pmsm_128kw"):
        issues.append(
            CompatibilityIssue(
                code="RADIATOR_FAN_UNDERSIZED",
                severity="WARN",
                part_ids=["radiator_fan_module", "battery_pack", "pmsm_motor"],
                message=(
                    "Single-speed condenser fan struggles in 45°C Indian traffic with a 61.1 kWh / 128 kW "
                    "powertrain; upgrade to the Variable Brushless PWM Fan."
                ),
                suggested_fix={"radiator_fan_module": "fan_variable_brushless"},
            )
        )
        patch["radiator_fan_module"] = "fan_variable_brushless"

    return issues, patch


def validate_design_build(
    selected_parts: Mapping[str, str],
    prototype_id: str | None = None,
    body_style: BodyStyle | None = None,
) -> DesignValidationResult:
    """Validate a 24-part Indian EV build, compute BOM counts, and build a 1-click auto_fix_patch."""
    bom = compute_bom_summary(selected_parts, prototype_id=prototype_id, body_style=body_style)
    complete_parts = normalize_selected_parts(selected_parts, prototype_id=prototype_id)
    specs, proportions = compute_vehicle_specs(
        complete_parts, prototype_id=prototype_id, body_style=body_style
    )

    warnings: list[CompatibilityIssue] = []
    initial_patch: dict[str, str] = {}

    if bom.missing_part_ids or bom.invalid_part_specs:
        for pid in bom.missing_part_ids:
            initial_patch[pid] = complete_parts[pid]  # type: ignore[index]
        for pid in bom.invalid_part_specs:
            initial_patch[pid] = complete_parts[pid]  # type: ignore[index]
        warnings.append(
            CompatibilityIssue(
                code="INCOMPLETE_OR_INVALID_BOM",
                severity="WARN",
                part_ids=[*bom.missing_part_ids, *bom.invalid_part_specs.keys()],
                message=(
                    f"{len(bom.missing_part_ids)} missing and {len(bom.invalid_part_specs)} unrecognized "
                    "part selections detected; auto-fix fills safe Indian EV defaults."
                ),
                suggested_fix=dict(initial_patch),
            )
        )

    rule_issues, rule_patch = _evaluate_compatibility_rules(complete_parts)
    warnings.extend(rule_issues)

    # Iteratively close the patch to a fixed point so applying auto_fix_patch once guarantees 0 issues.
    working = dict(complete_parts)
    for _ in range(4):
        _, step_patch = _evaluate_compatibility_rules(working)
        if not step_patch:
            break
        for pid, sid in step_patch.items():
            working[pid] = sid  # type: ignore[index]

    auto_fix_patch: dict[str, str] = dict(initial_patch)
    for pid, sid in working.items():
        if selected_parts.get(pid) != sid:
            auto_fix_patch[pid] = sid

    # Beginner-friendly non-blocking engineering tips
    tips: list[str] = []
    if complete_parts["traction_inverter"] == "inverter_igbt":
        tips.append("Tip: Upgrading to the SiC MOSFET inverter boosts mixed efficiency by +4.0% and lowers junction heat.")
    if complete_parts["hvac_heat_pump"] == "hvac_ptc_ac":
        tips.append("Tip: Swapping PTC + AC for the High-Efficiency Heat Pump saves battery energy in heavy climate use.")
    if complete_parts["underbody_skid_plate"] == "skid_steel_splash":
        tips.append("Tip: Composite Impact Shield trims 6 kg and adds extra protection against sharp speed-breakers.")
    if complete_parts["tyres_hubs"] == "tyres_16_eco_lrr":
        tips.append("16-inch Low-Rolling-Resistance tyres maximize driving range and cushion potholes with taller sidewalls.")
    if not tips:
        tips.append("Great balance! Every subsystem is well matched for Indian heat, traffic, and highway runs.")

    if any(issue.severity == "ERROR" for issue in warnings):
        status: Literal["COMPATIBLE", "WARNING", "INCOMPATIBLE"] = "INCOMPATIBLE"
    elif warnings:
        status = "WARNING"
    else:
        status = "COMPATIBLE"

    return DesignValidationResult(
        compatible=(len(warnings) == 0),
        status=status,
        bom=bom,
        vehicle_specs=specs,
        proportions=proportions,
        warnings=warnings,
        plain_english_tips=tips,
        auto_fix_patch=auto_fix_patch,
    )


def map_design_to_legacy_part_specs(
    complete_parts: Mapping[DesignPartId, str],
) -> dict[PartId, str]:
    """Map the 24-part Design Studio selections onto the 12-part live telemetry PartsHealthManager."""
    mapped: dict[PartId, str] = {}
    for part in DESIGN_PARTS_CATALOG:
        if part.legacy_part_id is not None:
            opt = resolve_part_option(part.part_id, complete_parts.get(part.part_id))
            if opt.legacy_part_spec is not None:
                mapped[part.legacy_part_id] = opt.legacy_part_spec
    return mapped


def build_simulation_config_from_design(
    selected_parts: Mapping[str, str],
    prototype_id: str | None = None,
    body_style: BodyStyle | None = None,
    *,
    environment: EnvironmentConfig | None = None,
    initial_soc_pct: float = 85.0,
) -> tuple[SimulationConfig, BomSummary, VehicleDesignSpecs, BodyProportions]:
    """Convert a 24-part build into an immutable Step 1-8 SimulationConfig."""
    complete_parts = normalize_selected_parts(selected_parts, prototype_id=prototype_id)
    opts = _resolve_options_map(complete_parts)
    bom = compute_bom_summary(complete_parts, prototype_id=prototype_id, body_style=body_style)
    specs, proportions = compute_vehicle_specs(
        complete_parts, prototype_id=prototype_id, body_style=body_style
    )

    style_offsets = BODY_STYLE_OFFSETS[proportions.body_style]
    wheel_radius_m = style_offsets["wheel_radius_m"]
    gearbox_eff_delta = opts["reduction_gearbox"].efficiency_delta_pct / 100.0
    drivetrain_mech_eff = min(0.995, max(0.80, 0.97 + gearbox_eff_delta))
    extra_ctrl_eff_delta = (
        opts["vcu_controller"].efficiency_delta_pct
        + opts["abs_esp_module"].efficiency_delta_pct
    ) / 100.0
    auxiliary_load_w = min(max(650.0 + specs.extra_aux_load_w, 0.0), 10_000.0)
    battery_chemistry = opts["battery_pack"].chemistry
    design_cooling_mult = min(
        1.5,
        max(
            0.5,
            opts["battery_thermal_plate"].cooling_factor
            * opts["radiator_fan_module"].cooling_factor,
        ),
    )

    env = (environment or EnvironmentConfig()).model_copy()
    overrides = CustomVehicleOverrides(
        mass_kg=min(max(bom.total_curb_mass_kg, 600.0), 4500.0),
        drag_coefficient=min(max(specs.drag_coefficient, 0.15), 0.65),
        frontal_area_m2=min(max(specs.frontal_area_m2, 1.2), 4.5),
        wheel_radius_m=wheel_radius_m,
        drivetrain_mechanical_efficiency=drivetrain_mech_eff,
        auxiliary_load_w=auxiliary_load_w,
        pack_capacity_kwh=min(max(specs.pack_capacity_kwh, 10.0), 200.0),
        nominal_voltage_v=min(max(specs.nominal_voltage_v, 150.0), 900.0),
        battery_chemistry=battery_chemistry,
        peak_power_kw=min(max(specs.motor_power_kw, 25.0), 500.0),
        peak_torque_nm=min(max(specs.motor_torque_nm, 80.0), 1200.0),
        obc_power_kw=opts["obc_charger"].power_kw or 7.2,
        dc_charge_power_kw=specs.dc_fast_charge_kw,
        ambient_temp_c=env.ambient_temp_c,
        initial_soc_pct=initial_soc_pct,
        visual_architecture=proportions.to_visual_architecture(),
    )
    part_specs = map_design_to_legacy_part_specs(complete_parts)
    cfg = SimulationConfig(
        profile_id="custom",
        custom_overrides=overrides,
        environment=env,
        part_specs=part_specs,
        design_part_specs=dict(complete_parts),
        extra_powertrain_eff_delta=extra_ctrl_eff_delta,
        apply_legacy_mass_deltas=False,
        design_cooling_mult=design_cooling_mult,
    )
    return cfg, bom, specs, proportions


def _run_benchmark_suite_raw(
    selected_parts: Mapping[str, str],
    prototype_id: str | None = None,
    body_style: BodyStyle | None = None,
) -> tuple[BomSummary, VehicleDesignSpecs, dict[str, dict[str, object]]]:
    """Execute the 4 real headless EVSimulator benchmarks for a single vehicle build."""
    complete_parts = normalize_selected_parts(selected_parts, prototype_id=prototype_id)
    opts = _resolve_options_map(complete_parts)
    base_cfg, bom, specs, proportions = build_simulation_config_from_design(
        complete_parts,
        prototype_id=prototype_id,
        body_style=body_style,
        initial_soc_pct=100.0,
    )

    # 1. 0-100 km/h Acceleration Test (dry asphalt, 30°C, HVAC off)
    accel_env = EnvironmentConfig(ambient_temp_c=30.0, hvac_mode="off", road_surface="dry_asphalt")
    accel_cfg = base_cfg.model_copy(
        update={
            "mode": "manual",
            "environment": accel_env,
            "custom_overrides": base_cfg.custom_overrides.model_copy(update={"ambient_temp_c": 30.0}),  # type: ignore[union-attr]
        }
    )
    sim_accel = EVSimulator(accel_cfg)
    sim_accel.set_manual_inputs(throttle=1.0, brake=0.0, grade_pct=0.0)
    target_mps = 100.0 / 3.6
    prev_speed = 0.0
    accel_s = 16.0
    for step_idx in range(1, 321):
        sim_accel.step(1, serialize=False)
        cur_speed = sim_accel.speed_mps
        if cur_speed >= target_mps:
            frac = (target_mps - prev_speed) / max(cur_speed - prev_speed, 1e-6)
            accel_s = ((step_idx - 1) + min(max(frac, 0.0), 1.0)) * FIXED_DT_S
            break
        prev_speed = cur_speed
    accel_s = round(accel_s, 2)

    # 2. Real-World Indian Mixed Range Test (55% urban stop-go + 45% Indian highway 75 km/h cruise)
    range_env = EnvironmentConfig(
        ambient_temp_c=31.0,
        humidity_pct=55.0,
        solar_load_wm2=450.0,
        hvac_mode="eco",
        hvac_setpoint_c=23.0,
        road_surface="dry_asphalt",
    )
    sim_urban = EVSimulator(
        base_cfg.model_copy(
            update={
                "mode": "manual",
                "regen_level": 3,
                "environment": range_env,
                "custom_overrides": base_cfg.custom_overrides.model_copy(update={"ambient_temp_c": 31.0}),  # type: ignore[union-attr]
            }
        )
    )
    # 30s closed urban traffic wave (30-50 km/h, zero kinetic bias, pure coasting regen)
    sim_urban.speed_mps = 40.0 / 3.6
    for step_idx in range(600):
        t_s = step_idx * FIXED_DT_S
        target_mps = (40.0 + 10.0 * math.sin(2.0 * math.pi * t_s / 30.0)) / 3.6
        err = target_mps - sim_urban.speed_mps
        thr = min(max(0.06 + 0.14 * err, 0.0), 0.35) if err > 0.05 else 0.0
        sim_urban.set_manual_inputs(throttle=thr, brake=0.0, grade_pct=0.0)
        sim_urban.step(1, serialize=False)
    urban_wh_km = (sim_urban.energy_consumed_wh - sim_urban.energy_regen_wh) / max(
        sim_urban.distance_m / 1000.0, 0.05
    )

    sim_hwy = EVSimulator(
        base_cfg.model_copy(
            update={
                "mode": "manual",
                "regen_level": 2,
                "environment": range_env,
                "custom_overrides": base_cfg.custom_overrides.model_copy(update={"ambient_temp_c": 31.0}),  # type: ignore[union-attr]
            }
        )
    )
    cruise_mps = 75.0 / 3.6
    sim_hwy.speed_mps = cruise_mps
    for _ in range(300):  # 15s steady 75 km/h Indian highway cruise
        err = cruise_mps - sim_hwy.speed_mps
        thr = min(max(0.14 + 0.30 * err, 0.0), 1.0)
        sim_hwy.set_manual_inputs(throttle=thr, brake=0.0, grade_pct=0.0)
        sim_hwy.step(1, serialize=False)
    hwy_wh_km = (sim_hwy.energy_consumed_wh - sim_hwy.energy_regen_wh) / max(
        sim_hwy.distance_m / 1000.0, 0.05
    )

    blended_wh_km = 0.55 * urban_wh_km + 0.45 * hwy_wh_km
    # Apply subtle delta from non-12-part efficiencies not directly wired into EVSimulator drivetrain
    wired_non_legacy = {"reduction_gearbox", "vcu_controller", "abs_esp_module"}
    non_legacy_eff = sum(
        opt.efficiency_delta_pct
        for pid, opt in opts.items()
        if DESIGN_PART_MAP[pid].legacy_part_id is None and pid not in wired_non_legacy
    )
    eff_adj = max(0.86, min(1.14, 1.0 - (non_legacy_eff * 0.008)))
    adjusted_wh_km = max(85.0, blended_wh_km * eff_adj)
    usable_wh = specs.pack_capacity_kwh * 1000.0 * 0.94
    real_world_range_km = round(usable_wh / adjusted_wh_km, 1)

    # 3. 45°C Indian Summer Thermal Soak Test (expressway load + comfort AC + solar soak)
    thermal_env = EnvironmentConfig(
        ambient_temp_c=45.0,
        humidity_pct=30.0,
        solar_load_wm2=1050.0,
        hvac_mode="comfort",
        hvac_setpoint_c=21.0,
        road_surface="dry_asphalt",
    )
    sim_thermal = EVSimulator(
        base_cfg.model_copy(
            update={
                "route_id": "expressway_cruise",
                "mode": "route",
                "regen_level": 2,
                "environment": thermal_env,
                "custom_overrides": base_cfg.custom_overrides.model_copy(update={"ambient_temp_c": 45.0}),  # type: ignore[union-attr]
            }
        )
    )
    sim_thermal.speed_mps = 100.0 / 3.6
    thermal_frame = sim_thermal.step(900)  # 45s sustained 45C highway soak

    # Differentiate thermal hardware options by scaling heat rise above ambient (never below ambient)
    thermal_cool_factor = (
        opts["cooling_loop"].cooling_factor
        * opts["battery_thermal_plate"].cooling_factor
        * opts["radiator_fan_module"].cooling_factor
    )
    ambient_soak_c = thermal_env.ambient_temp_c
    raw_peak_batt_c = float(sim_thermal.battery.max_temp_c)
    sim_rise_c = max(0.0, raw_peak_batt_c - ambient_soak_c)
    load_rise_c = min(
        1.2,
        max(
            0.25,
            (sim_thermal.profile.peak_power_w / max(sim_thermal.profile.pack_capacity_kwh * 1000.0, 1.0)) * 0.25,
        ),
    )
    overload_rise_c = (
        10.5
        if (complete_parts["pmsm_motor"] == "pmsm_128kw" and complete_parts["battery_pack"] == "lfp_30")
        else 0.0
    )
    scaled_rise_c = (sim_rise_c + load_rise_c + overload_rise_c) / max(thermal_cool_factor, 0.35)
    peak_batt_c = round(ambient_soak_c + scaled_rise_c, 1)
    pack_delta_t_c = round(max(0.0, peak_batt_c - ambient_soak_c), 1)
    has_active_liquid = sim_thermal.parts_health.get_modifiers(thermal_env).has_active_chiller

    batt_part = next(
        p for p in thermal_frame["parts"] if p["part_id"] == "battery_pack"  # type: ignore[index]
    )
    cell_delta_c = round(float(batt_part["metrics"]["cell_delta_c"]), 2)  # type: ignore[index]

    inv_part = next(
        p for p in thermal_frame["parts"] if p["part_id"] == "traction_inverter"  # type: ignore[index]
    )
    inv_penalty_c = max(0.0, (1.0 - thermal_cool_factor) * 11.0 + overload_rise_c)
    peak_inv_c = round(float(inv_part["temp_c"]) + inv_penalty_c * 0.8, 1)

    # 4. Speed-Breaker & Rough Road Clearance Score (EVSimulator gravel excitation + geometry + armor)
    rough_env = EnvironmentConfig(
        ambient_temp_c=32.0,
        road_surface="gravel_rough",
        hvac_mode="eco",
    )
    sim_rough = EVSimulator(
        base_cfg.model_copy(
            update={
                "mode": "manual",
                "environment": rough_env,
                "custom_overrides": base_cfg.custom_overrides.model_copy(update={"ambient_temp_c": 32.0}),  # type: ignore[union-attr]
            }
        )
    )
    sim_rough.speed_mps = 10.0
    sim_rough.set_manual_inputs(throttle=0.22, brake=0.0, grade_pct=0.0)
    rough_frame = sim_rough.step(120)
    susp_part = next(
        p for p in rough_frame["parts"] if p["part_id"] == "suspension_struts"  # type: ignore[index]
    )
    vertical_g = float(susp_part["metrics"]["vertical_load_g"])  # type: ignore[index]

    gc_score = (proportions.ground_clearance_mm - 160.0) * 0.90
    wheelbase_penalty = max(0.0, (proportions.wheelbase_mm - 2445) / 36.0)
    hw_bonus = (
        opts["suspension_struts"].clearance_bonus
        + opts["underbody_skid_plate"].clearance_bonus
        + opts["tyres_hubs"].clearance_bonus
    )
    clearance_score = round(min(98.0, max(35.0, 40.0 + gc_score - wheelbase_penalty + hw_bonus)), 1)

    metrics = {
        "accel_0_100": {
            "value": accel_s,
            "details": {
                "peak_power_kw": specs.motor_power_kw,
                "peak_torque_nm": specs.motor_torque_nm,
                "curb_mass_kg": bom.total_curb_mass_kg,
            },
        },
        "indian_mixed_range": {
            "value": real_world_range_km,
            "details": {
                "claimed_range_km": specs.claimed_range_km,
                "retention_pct": round((real_world_range_km / max(specs.claimed_range_km, 1.0)) * 100.0, 1),
                "mixed_wh_per_km": round(adjusted_wh_km, 1),
                "urban_wh_per_km": round(urban_wh_km, 1),
                "expressway_wh_per_km": round(hwy_wh_km, 1),
            },
        },
        "summer_thermal_soak": {
            "value": peak_batt_c,
            "details": {
                "peak_battery_temp_c": peak_batt_c,
                "peak_inverter_temp_c": peak_inv_c,
                "delta_t_c": pack_delta_t_c,
                "cell_delta_c": cell_delta_c,
                "active_liquid_cooling": 1.0 if has_active_liquid else 0.0,
                "ambient_temp_c": 45.0,
            },
        },
        "rough_road_clearance": {
            "value": clearance_score,
            "details": {
                "ground_clearance_mm": float(proportions.ground_clearance_mm),
                "wheelbase_mm": float(proportions.wheelbase_mm),
                "rough_vertical_load_g": vertical_g,
            },
        },
    }
    return bom, specs, metrics


_BASELINE_BENCHMARK_CACHE: dict[
    str, tuple[BomSummary, VehicleDesignSpecs, dict[str, dict[str, object]]]
] = {}
_BASELINE_CACHE_LOCK = threading.Lock()


def _get_baseline_benchmark(
    baseline_proto: EVPrototype,
) -> tuple[BomSummary, VehicleDesignSpecs, dict[str, dict[str, object]]]:
    with _BASELINE_CACHE_LOCK:
        cached = _BASELINE_BENCHMARK_CACHE.get(baseline_proto.prototype_id)
    if cached is not None:
        return cached
    result = _run_benchmark_suite_raw(
        baseline_proto.selected_parts,
        prototype_id=baseline_proto.prototype_id,
        body_style=None,
    )
    with _BASELINE_CACHE_LOCK:
        _BASELINE_BENCHMARK_CACHE[baseline_proto.prototype_id] = result
    return result


def run_design_test_bench(
    selected_parts: Mapping[str, str],
    prototype_id: str | None = None,
    body_style: BodyStyle | None = None,
) -> TestBenchResult:
    """Run all 4 Indian EV test-bench simulations and compare deltas against chosen baseline."""
    t0 = time.perf_counter()

    baseline_proto, _ = _resolve_prototype_and_style(prototype_id, None)
    user_bom, user_specs, user_metrics = _run_benchmark_suite_raw(
        selected_parts, prototype_id=prototype_id, body_style=body_style
    )

    complete_user = normalize_selected_parts(selected_parts, prototype_id=prototype_id)
    if complete_user == baseline_proto.selected_parts and body_style in (
        None,
        baseline_proto.proportions.body_style,
    ):
        base_bom, base_specs, base_metrics = user_bom, user_specs, user_metrics
        with _BASELINE_CACHE_LOCK:
            _BASELINE_BENCHMARK_CACHE[baseline_proto.prototype_id] = (
                base_bom,
                base_specs,
                base_metrics,
            )
    else:
        base_bom, base_specs, base_metrics = _get_baseline_benchmark(baseline_proto)

    u_accel = float(user_metrics["accel_0_100"]["value"])
    b_accel = float(base_metrics["accel_0_100"]["value"])
    accel_delta = round(u_accel - b_accel, 2)
    accel_status: BenchmarkStatus = "PASS" if u_accel <= 10.5 else ("WARN" if u_accel <= 13.0 else "FAIL")

    u_range = float(user_metrics["indian_mixed_range"]["value"])
    b_range = float(base_metrics["indian_mixed_range"]["value"])
    range_delta = round(u_range - b_range, 1)
    range_status: BenchmarkStatus = "PASS" if u_range >= 240.0 else ("WARN" if u_range >= 180.0 else "FAIL")

    u_batt_t = float(user_metrics["summer_thermal_soak"]["value"])
    b_batt_t = float(base_metrics["summer_thermal_soak"]["value"])
    thermal_details = user_metrics["summer_thermal_soak"]["details"]
    u_inv_t = float(thermal_details["peak_inverter_temp_c"])  # type: ignore[index]
    u_delta_t = float(thermal_details["delta_t_c"])  # type: ignore[index]
    has_active_liquid = float(thermal_details["active_liquid_cooling"]) >= 0.5  # type: ignore[index]
    temp_delta = round(u_batt_t - b_batt_t, 1)
    if u_batt_t >= 53.0 or u_inv_t >= 105.0:
        thermal_status: BenchmarkStatus = "FAIL"
    elif (
        u_batt_t >= 48.0
        or u_delta_t > 3.0
        or not has_active_liquid
        or u_inv_t >= 95.0
    ):
        thermal_status = "WARN"
    else:
        thermal_status = "PASS"

    u_clear = float(user_metrics["rough_road_clearance"]["value"])
    b_clear = float(base_metrics["rough_road_clearance"]["value"])
    clear_delta = round(u_clear - b_clear, 1)
    clear_status: BenchmarkStatus = "PASS" if u_clear >= 75.0 else ("WARN" if u_clear >= 60.0 else "FAIL")

    benchmarks = [
        TestBenchMetric(
            benchmark_id="accel_0_100",
            name="0-100 km/h Acceleration",
            status=accel_status,
            measured_value=u_accel,
            unit="s",
            target_label="<= 10.5 s",
            baseline_value=b_accel,
            delta_value=accel_delta,
            delta_summary=f"{accel_delta:+.2f} s vs {baseline_proto.name}",
            plain_summary=(
                f"Reaches 100 km/h in {u_accel:.2f} s with {user_specs.motor_power_kw:.0f} kW / "
                f"{user_specs.motor_torque_nm:.0f} Nm FWD motor."
            ),
            details=user_metrics["accel_0_100"]["details"],  # type: ignore[arg-type]
        ),
        TestBenchMetric(
            benchmark_id="indian_mixed_range",
            name="Real-World Indian Mixed Range",
            status=range_status,
            measured_value=u_range,
            unit="km",
            target_label=f">= 240 km (Claimed {user_specs.claimed_range_km:.0f} km)",
            baseline_value=b_range,
            delta_value=range_delta,
            delta_summary=f"{range_delta:+.1f} km vs {baseline_proto.name}",
            plain_summary=(
                f"Delivers {u_range:.0f} km real-world mixed range (31°C + Eco AC) vs "
                f"{user_specs.claimed_range_km:.0f} km claimed MIDC/ARAI."
            ),
            details=user_metrics["indian_mixed_range"]["details"],  # type: ignore[arg-type]
        ),
        TestBenchMetric(
            benchmark_id="summer_thermal_soak",
            name="45°C Indian Summer Thermal Soak",
            status=thermal_status,
            measured_value=u_batt_t,
            unit="°C",
            target_label="< 48.0 °C Battery (dT <= 3.0 °C) / < 95.0 °C Inverter",
            baseline_value=b_batt_t,
            delta_value=temp_delta,
            delta_summary=f"{temp_delta:+.1f} °C vs {baseline_proto.name}",
            plain_summary=(
                f"Peak battery {u_batt_t:.1f}°C and inverter {u_inv_t:.1f}°C under 45°C highway soak "
                "with full cabin AC."
            ),
            details=user_metrics["summer_thermal_soak"]["details"],  # type: ignore[arg-type]
        ),
        TestBenchMetric(
            benchmark_id="rough_road_clearance",
            name="Speed-Breaker & Rough Road Clearance",
            status=clear_status,
            measured_value=u_clear,
            unit="/100",
            target_label=">= 75 / 100",
            baseline_value=b_clear,
            delta_value=clear_delta,
            delta_summary=f"{clear_delta:+.1f} pts vs {baseline_proto.name}",
            plain_summary=(
                f"Scores {u_clear:.0f}/100 combining {user_specs.ground_clearance_mm} mm clearance, "
                "suspension tuning, and battery skid protection."
            ),
            details=user_metrics["rough_road_clearance"]["details"],  # type: ignore[arg-type]
        ),
    ]

    statuses = {b.status for b in benchmarks}
    overall: BenchmarkStatus = "FAIL" if "FAIL" in statuses else ("WARN" if "WARN" in statuses else "PASS")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    return TestBenchResult(
        overall_status=overall,
        execution_time_ms=elapsed_ms,
        baseline_prototype_id=baseline_proto.prototype_id,
        baseline_name=baseline_proto.name,
        bom=user_bom,
        vehicle_specs=user_specs,
        benchmarks=benchmarks,
        baseline_comparison=BaselineDeltaComparison(
            baseline_prototype_id=baseline_proto.prototype_id,
            baseline_name=baseline_proto.name,
            accel_0_100_delta_s=accel_delta,
            range_delta_km=range_delta,
            peak_battery_temp_delta_c=temp_delta,
            clearance_score_delta=clear_delta,
            curb_mass_delta_kg=round(user_bom.total_curb_mass_kg - base_bom.total_curb_mass_kg, 1),
            cost_delta_inr_lakhs=round(
                user_bom.estimated_cost_inr_lakhs - base_bom.estimated_cost_inr_lakhs, 2
            ),
        ),
    )
