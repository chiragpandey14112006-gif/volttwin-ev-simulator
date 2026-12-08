from __future__ import annotations

import json
import os
from typing import Literal
import urllib.error
import urllib.request

from pydantic import BaseModel, ConfigDict, Field

from app.design.parts_catalog import DESIGN_PARTS_CATALOG
from app.design.validator import (
    DesignValidationResult,
    normalize_selected_parts,
    validate_design_build,
)
from app.physics.drivetrain import REGEN_LEVEL_FACTORS, compute_regen_derate_factor
from app.physics.environment import (
    ROAD_SURFACES,
    compute_effective_friction_mu,
    compute_effective_wind_mps,
    compute_moist_air_density,
)
from app.physics.parts_health import PART_DEFINITIONS
from app.physics.simulator import EVSimulator

AssistantIntent = Literal[
    "range_environment",
    "upgrade_roi",
    "regen_limits",
    "dtc_thermal_faults",
    "general_telemetry",
]


class AssistantAskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=2, max_length=600)
    session_id: str | None = None


class AssistantMetricBadge(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str
    value: str
    tone: Literal["neutral", "info", "warn", "critical", "good"] = "neutral"


class AssistantAskResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str
    intent: AssistantIntent
    engine_mode: Literal["deterministic_local", "gemini_synthesized"]
    headline: str
    answer_lines: list[str]
    recommendations: list[str]
    evidence_badges: list[AssistantMetricBadge]
    timestamp_s: float


def _classify_intent(question: str) -> AssistantIntent:
    q = question.lower()
    if any(k in q for k in ("upgrade", "rupee", "roi", "best range per", "spend", "bom", "cheapest", "lakh")):
        return "upgrade_roi"
    if any(k in q for k in ("regen", "braking", "brake", "coasting", "recoup", "slip")):
        return "regen_limits"
    if any(k in q for k in ("dtc", "fault", "code", "error", "warning", "overheat", "thermal risk", "pump", "hot cell")):
        return "dtc_thermal_faults"
    if any(k in q for k in ("range", "monsoon", "drop", "drain", "winter", "wind", "hvac", "wet", "snow", "altitude", "efficiency", "km")):
        return "range_environment"
    return "general_telemetry"


def _analyze_range_and_environment(
    sim: EVSimulator,
    frame: dict[str, object],
    val: DesignValidationResult,
) -> tuple[str, list[str], list[str], list[AssistantMetricBadge]]:
    env = sim.environment
    surf = ROAD_SURFACES[env.road_surface]
    air_rho = compute_moist_air_density(env.altitude_m, env.ambient_temp_c, env.humidity_pct)
    wind_mps = compute_effective_wind_mps(env.wind_speed_kmh, env.wind_heading_deg)
    eff_mu = compute_effective_friction_mu(env.road_surface, env.precipitation_mmh)
    soc_pct = float(frame["soc_pct"])  # type: ignore[arg-type]
    range_km = float(frame["remaining_range_km"])  # type: ignore[arg-type]
    speed_kmh = float(frame["speed_kmh"])  # type: ignore[arg-type]
    env_dict = frame["environment"]  # type: ignore[assignment]
    hvac_kw = float(env_dict["hvac_power_kw"])  # type: ignore[index]

    roll_penalty_pct = round((surf.rolling_mult - 1.0) * 100.0, 1)
    headline = (
        f"Live projected range is {range_km:.1f} km at {soc_pct:.1f}% SoC on "
        f"{surf.label} ({env.ambient_temp_c:.1f}°C)."
    )

    lines: list[str] = [
        f"Road surface drag ({surf.label}): rolling resistance multiplier is {surf.rolling_mult:.2f}x "
        f"({roll_penalty_pct:+.1f}% rolling loss) with traction friction mu = {eff_mu:.2f}.",
        f"Auxiliary cabin HVAC load is drawing {hvac_kw:.2f} kW in {env.hvac_mode.upper()} mode "
        f"(ambient {env.ambient_temp_c:.1f}°C vs setpoint {env.hvac_setpoint_c:.0f}°C, solar {env.solar_load_wm2:.0f} W/m²).",
        f"Aero & wind load at {speed_kmh:.1f} km/h: air density {air_rho:.3f} kg/m³ at {env.altitude_m:.0f} m altitude; "
        f"effective longitudinal wind is {wind_mps * 3.6:+.1f} km/h.",
    ]
    if env.ambient_temp_c < 12.0:
        lines.append(
            f"Cold battery cell effect: low ambient ({env.ambient_temp_c:.1f}°C) raises Arrhenius internal ESR, increasing I²R sag."
        )
    if sim.battery.faults.hot_cell_mod04 or sim.battery.faults.coolant_pump_failure:
        lines.append(
            "Active vehicle faults are elevating electrical resistance or parasitic cooling drag."
        )

    recs: list[str] = []
    if hvac_kw > 0.8:
        recs.append("Switch cabin HVAC from Comfort/Defrost to ECO to recover ~0.5–1.5 kW continuous bus power.")
    if surf.rolling_mult > 1.1:
        recs.append(f"Account for +{roll_penalty_pct:.0f}% tyre rolling resistance on {surf.label} or fit Ultra Low-Crr highway tyres.")
    if not recs:
        recs.append(
            f"Current {val.vehicle_specs.pack_capacity_kwh:.1f} kWh build is near nominal ambient drag; keep steady 60–75 km/h speed."
        )

    badges = [
        AssistantMetricBadge(label="LIVE RANGE", value=f"{range_km:.1f} km", tone="info"),
        AssistantMetricBadge(
            label="SURFACE ROLL",
            value=f"{surf.rolling_mult:.2f}x",
            tone="warn" if surf.rolling_mult > 1.15 else "neutral",
        ),
        AssistantMetricBadge(
            label="HVAC DRAW",
            value=f"{hvac_kw:.2f} kW",
            tone="warn" if hvac_kw > 1.4 else "neutral",
        ),
        AssistantMetricBadge(label="GRIP MU", value=f"{eff_mu:.2f}", tone="warn" if eff_mu < 0.55 else "good"),
    ]
    return headline, lines, recs, badges


def _analyze_upgrade_roi(
    design_parts: dict[str, str],
    design_proto_id: str | None,
    design_body_style: str | None,
    base_val: DesignValidationResult,
) -> tuple[str, list[str], list[str], list[AssistantMetricBadge]]:
    base_range_km = base_val.vehicle_specs.claimed_range_km
    base_cost_l = base_val.bom.estimated_cost_inr_lakhs
    normalized = normalize_selected_parts(design_parts, prototype_id=design_proto_id)

    candidates: list[dict[str, object]] = []
    for part_def in DESIGN_PARTS_CATALOG:
        cur_spec = normalized.get(part_def.part_id, part_def.default_spec)
        for opt in part_def.options:
            if opt.spec_id == cur_spec:
                continue
            trial = dict(normalized)
            trial[part_def.part_id] = opt.spec_id
            trial_val = validate_design_build(
                trial,
                prototype_id=design_proto_id,
                body_style=design_body_style,  # type: ignore[arg-type]
            )
            if not trial_val.compatible:
                continue
            delta_km = trial_val.vehicle_specs.claimed_range_km - base_range_km
            delta_cost_l = trial_val.bom.estimated_cost_inr_lakhs - base_cost_l
            if delta_km <= 0.4:
                continue
            # Score range gained per rupee spent; reward cost-saving upgrades cleanly
            eff_cost_l = max(delta_cost_l, 0.08)
            km_per_lakh = delta_km / eff_cost_l
            candidates.append(
                {
                    "part_name": part_def.name,
                    "opt_label": opt.label,
                    "delta_km": round(delta_km, 1),
                    "delta_cost_l": round(delta_cost_l, 2),
                    "km_per_lakh": round(km_per_lakh, 1),
                    "spec_id": opt.spec_id,
                }
            )

    candidates.sort(key=lambda c: (float(c["km_per_lakh"]), float(c["delta_km"])), reverse=True)
    top_two = candidates[:2]

    if not top_two:
        headline = (
            f"Current build (₹{base_cost_l:.2f}L, {base_range_km:.0f} km MIDC) already maximizes single-part efficiency."
        )
        lines = [
            "No single compatible hardware swap yields > 0.4 km additional MIDC range from the current configuration.",
            f"Current pack capacity is {base_val.vehicle_specs.pack_capacity_kwh:.1f} kWh at {base_val.bom.total_curb_mass_kg:.0f} kg curb mass.",
        ]
        recs = ["Combine SiC inverter + Ultra Low-Crr tyres + Lightweight Pack in Design Studio for multi-part synergy."]
    else:
        headline = (
            f"Top 2 compatible range-per-rupee upgrades from ₹{base_cost_l:.2f}L / {base_range_km:.0f} km MIDC baseline:"
        )
        lines = []
        for idx, item in enumerate(top_two, start=1):
            cost_str = (
                f"+₹{item['delta_cost_l']:.2f}L"
                if float(item["delta_cost_l"]) >= 0.0
                else f"₹{item['delta_cost_l']:.2f}L"
            )
            lines.append(
                f"#{idx} {item['part_name']} -> {item['opt_label']}: "
                f"+{item['delta_km']} km MIDC for {cost_str} ({item['km_per_lakh']} km/₹1L)."
            )
        recs = [
            f"Apply {top_two[0]['opt_label']} in Design Studio and re-run the 4-Suite Bench to verify 45°C thermal soak.",
        ]

    badges = [
        AssistantMetricBadge(label="BUILD COST", value=f"₹{base_cost_l:.2f}L", tone="info"),
        AssistantMetricBadge(label="MIDC RANGE", value=f"{base_range_km:.0f} km", tone="good"),
        AssistantMetricBadge(
            label="TOP #1 GAIN",
            value=f"+{top_two[0]['delta_km']} km" if top_two else "MAXED",
            tone="good" if top_two else "neutral",
        ),
    ]
    return headline, lines, recs, badges


def _analyze_regen_limits(
    sim: EVSimulator,
    frame: dict[str, object],
) -> tuple[str, list[str], list[str], list[AssistantMetricBadge]]:
    soc = float(sim.battery.soc)
    soc_pct = soc * 100.0
    min_t = float(sim.battery.min_temp_c)
    max_t = float(sim.battery.max_temp_c)
    speed_kmh = float(frame["speed_kmh"])  # type: ignore[arg-type]
    regen_kw = float(frame["regen_power_kw"])  # type: ignore[arg-type]
    grade_pct = float(frame["grade_pct"])  # type: ignore[arg-type]
    level = int(sim.manual_inputs.regen_level)
    level_factor = REGEN_LEVEL_FACTORS.get(level, 0.67)
    derate = compute_regen_derate_factor(soc, min_t, max_t)
    env = sim.environment
    mods = sim.parts_health.get_modifiers(env)
    eff_mu = compute_effective_friction_mu(env.road_surface, env.precipitation_mmh, mods.grip_mult)
    traction_cap_note = (
        f"Slippery {ROAD_SURFACES[env.road_surface].label} (mu={eff_mu:.2f}) caps regen braking force at tire traction limit."
        if eff_mu < 0.65
        else f"Surface friction mu={eff_mu:.2f} supports full regenerative braking torque."
    )

    limiting_reasons: list[str] = []
    if sim.mode == "charging":
        limiting_reasons.append("Vehicle is stationary in EV Charging mode (0 km/h).")
    if level == 0:
        limiting_reasons.append("Regen selector is set to L0 (0% coasting recuperation).")
    elif level < 3:
        limiting_reasons.append(f"Regen selector L{level} scales coasting regen torque to {int(level_factor * 100)}%.")
    if soc > 0.95:
        limiting_reasons.append(f"High SoC ({soc_pct:.1f}% > 95%) tapers charge acceptance to prevent over-voltage.")
    if min_t < 15.0:
        limiting_reasons.append(f"Cold battery cell temp ({min_t:.1f}°C < 15°C) derates regen current to prevent lithium plating.")
    if max_t > 45.0:
        limiting_reasons.append(f"Hot pack thermal protection ({max_t:.1f}°C > 45°C) derates charging current.")
    if speed_kmh < 5.0 and sim.mode != "charging":
        limiting_reasons.append(f"Vehicle speed ({speed_kmh:.1f} km/h < 5 km/h) blends to mechanical friction hold.")
    if eff_mu < 0.65:
        limiting_reasons.append(traction_cap_note)

    if not limiting_reasons:
        headline = (
            f"Regen hardware capacity is unrestricted (100% thermal/SoC envelope); "
            f"live recovery is {regen_kw:.1f} kW at {grade_pct:+.1f}% grade."
        )
        lines = [
            f"Pack SoC {soc_pct:.1f}% (<= 95% ceiling) and cell window {min_t:.1f}–{max_t:.1f}°C allow full 1.00x charge acceptance.",
            traction_cap_note,
            f"Currently vehicle speed is {speed_kmh:.1f} km/h on {grade_pct:+.1f}% grade; coasting or downhill descent harvests energy.",
        ]
    else:
        headline = f"Regen cap active ({int(derate * 100)}% thermal/SoC allowance, L{level}, live {regen_kw:.1f} kW)."
        lines = limiting_reasons

    recs = [
        "Select Regen L3 before steep descents (Lonavala / Rohtang) when SoC <= 90% to cut friction disc heating.",
        "In sub-15°C winter starts, expect reduced regen until module heating warms cells above 15°C.",
    ]
    badges = [
        AssistantMetricBadge(label="LIVE REGEN", value=f"{regen_kw:.1f} kW", tone="good" if regen_kw > 2 else "neutral"),
        AssistantMetricBadge(
            label="CELL CAP",
            value=f"{int(derate * 100)}%",
            tone="warn" if derate < 0.95 else "good",
        ),
        AssistantMetricBadge(label="REGEN LVL", value=f"L{level}", tone="info"),
        AssistantMetricBadge(label="SOC", value=f"{soc_pct:.1f}%", tone="warn" if soc > 0.95 else "neutral"),
    ]
    return headline, lines, recs, badges


def _analyze_dtc_and_faults(
    sim: EVSimulator,
    frame: dict[str, object],
) -> tuple[str, list[str], list[str], list[AssistantMetricBadge]]:
    dtcs = [str(c) for c in frame["active_dtc_alerts"]]  # type: ignore[attr-defined]
    risk_pct = round(float(frame["thermal_risk_score"]) * 100.0, 1)  # type: ignore[arg-type]
    health_pct = float(frame["vehicle_health_score"])  # type: ignore[arg-type]
    max_temp_c = float(sim.battery.max_temp_c)
    all_parts = list(frame["all_parts"])  # type: ignore[arg-type]

    non_nominal = [
        p for p in all_parts if str(p["status"]) in ("ELEVATED", "DEGRADED", "CRITICAL")  # type: ignore[index]
    ]

    if not dtcs and not non_nominal:
        headline = f"Zero active DTC trouble codes (Vehicle Health {health_pct:.1f}%, ML Risk {risk_pct:.0f}%)."
        lines = [
            f"All 24 EV components are operating within NOMINAL temperature and stress margins (max pack cell {max_temp_c:.1f}°C).",
            f"Online XGBoost observer estimates {risk_pct:.0f}% probability of thermal threshold breach over the next 120 seconds.",
        ]
        recs = ["Use Fault Lab or Missions -> Hidden DTC Rescue to practice live failure diagnosis."]
    else:
        headline = (
            f"{len(dtcs)} active DTC code(s) and {len(non_nominal)} stressed component(s) "
            f"(Health {health_pct:.1f}%, ML Risk {risk_pct:.0f}%)."
        )
        lines = []
        for dtc in dtcs[:5]:
            matched_def = next(
                (d for d in PART_DEFINITIONS if d.dtc_alert == dtc or dtc.startswith(d.dtc_alert.split(" ")[0])),
                None,
            )
            if matched_def is not None:
                lines.append(f"{dtc}: {matched_def.fault_label} — {matched_def.fault_detail}.")
            else:
                lines.append(f"{dtc}: Active diagnostic fault detected on vehicle telemetry bus.")
        for p in non_nominal[:4]:
            lines.append(
                f"{p['name']} [{p['status']}]: {float(p['temp_c']):.1f}°C, {float(p['health_pct']):.1f}% SoH, stress {float(p['stress_pct']):.0f}%."  # type: ignore[index]
            )
        recs = [
            "Open Fault Lab and click Clear Faults / Repair Part, or inspect the flashing subsystem in Parts & Health.",
        ]

    badges = [
        AssistantMetricBadge(label="ACTIVE DTCS", value=f"{len(dtcs)}", tone="critical" if dtcs else "good"),
        AssistantMetricBadge(
            label="ML RISK",
            value=f"{risk_pct:.0f}%",
            tone="critical" if risk_pct >= 75 else "warn" if risk_pct >= 40 else "good",
        ),
        AssistantMetricBadge(label="PACK MAX", value=f"{max_temp_c:.1f}°C", tone="warn" if max_temp_c >= 45 else "neutral"),
        AssistantMetricBadge(label="HEALTH", value=f"{health_pct:.1f}%", tone="critical" if health_pct < 75 else "good"),
    ]
    return headline, lines, recs, badges


def _analyze_general_summary(
    sim: EVSimulator,
    frame: dict[str, object],
    val: DesignValidationResult,
) -> tuple[str, list[str], list[str], list[AssistantMetricBadge]]:
    soc_pct = float(frame["soc_pct"])  # type: ignore[arg-type]
    range_km = float(frame["remaining_range_km"])  # type: ignore[arg-type]
    speed_kmh = float(frame["speed_kmh"])  # type: ignore[arg-type]
    risk_pct = round(float(frame["thermal_risk_score"]) * 100.0, 1)  # type: ignore[arg-type]
    health_pct = float(frame["vehicle_health_score"])  # type: ignore[arg-type]
    dtcs = list(frame["active_dtc_alerts"])  # type: ignore[arg-type]
    chg = frame["charging"]  # type: ignore[assignment]
    is_chg = bool(chg["is_charging"])  # type: ignore[index]

    headline = (
        f"Live Twin ({val.vehicle_specs.pack_capacity_kwh:.1f} kWh, ₹{val.bom.estimated_cost_inr_lakhs:.2f}L): "
        f"{speed_kmh:.1f} km/h, {soc_pct:.1f}% SoC, {range_km:.1f} km remaining."
    )
    lines = [
        f"Operating Mode: {sim.mode.upper()} on route '{sim.route_id}' at {sim.speed_multiplier}x simulation speed.",
        f"Powertrain Health: {health_pct:.1f}% SoH, {len(dtcs)} active DTC(s), XGBoost 120s thermal risk {risk_pct:.0f}% (peak pack {sim.battery.max_temp_c:.1f}°C).",
    ]
    if is_chg:
        lines.append(
            f"Charging Active ({chg['charger_label']}): {float(chg['grid_power_kw']):.1f} kW grid intake, "  # type: ignore[index]
            f"CCS2 pin {float(chg['ccs2_pin_temp_c']):.1f}°C, session bill ₹{float(chg['session_cost_inr']):.2f}."  # type: ignore[index]
        )
    recs = [
        "Ask about Monsoon range drops, top rupee-for-range upgrades, active regen limits, or DTC diagnostics.",
    ]
    badges = [
        AssistantMetricBadge(label="SOC", value=f"{soc_pct:.1f}%", tone="info"),
        AssistantMetricBadge(label="RANGE", value=f"{range_km:.1f} km", tone="good"),
        AssistantMetricBadge(label="ML RISK", value=f"{risk_pct:.0f}%", tone="warn" if risk_pct >= 40 else "good"),
        AssistantMetricBadge(label="BOM", value=f"₹{val.bom.estimated_cost_inr_lakhs:.2f}L", tone="neutral"),
    ]
    return headline, lines, recs, badges


def _try_gemini_synthesis(
    *,
    question: str,
    headline: str,
    answer_lines: list[str],
    recommendations: list[str],
) -> tuple[str, list[str], list[str]] | None:
    """Optionally refine deterministic engineering facts via Gemini API when GEMINI_API_KEY is configured."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    prompt = (
        "You are VoltTwin's Principal Automotive EV Simulation Engineer. "
        "Rewrite ONLY the verified telemetry facts below into crisp engineering prose. "
        "Do NOT invent any numbers. Respond strictly in JSON with keys: "
        'headline (string), answer_lines (array of 2-4 concise strings), recommendations (array of 1-2 strings).\n\n'
        f"User question: {question}\n"
        f"Verified headline: {headline}\n"
        f"Verified facts: {json.dumps(answer_lines)}\n"
        f"Verified actions: {json.dumps(recommendations)}"
    )
    payload = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.15, "maxOutputTokens": 400},
        }
    ).encode("utf-8")
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={api_key}"
    )
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = str(raw["candidates"][0]["content"]["parts"][0]["text"]).strip()
        if text.startswith("```"):
            text = text.strip("`").lstrip("json").strip()
        parsed = json.loads(text)
        out_headline = str(parsed.get("headline", "")).strip() or headline
        out_lines = [str(x).strip() for x in parsed.get("answer_lines", []) if str(x).strip()]
        out_recs = [str(x).strip() for x in parsed.get("recommendations", []) if str(x).strip()]
        if not out_lines:
            return None
        return out_headline, out_lines[:4], out_recs[:3] or recommendations
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, IndexError):
        return None


def answer_engineering_question(
    *,
    question: str,
    sim: EVSimulator,
    design_parts: dict[str, str],
    design_proto_id: str | None,
    design_body_style: str | None,
) -> AssistantAskResponse:
    """Answer an EV engineering question deterministically from live physics, DTCs, and 24-part BOM."""
    intent = _classify_intent(question)
    frame = sim.to_telemetry_dict()
    normalized = normalize_selected_parts(design_parts, prototype_id=design_proto_id)
    typed_style = (
        design_body_style
        if design_body_style in ("micro_suv", "compact_suv", "midsize_suv")
        else None
    )
    base_val = validate_design_build(
        normalized,
        prototype_id=design_proto_id,
        body_style=typed_style,  # type: ignore[arg-type]
    )

    if intent == "upgrade_roi":
        headline, lines, recs, badges = _analyze_upgrade_roi(
            normalized, design_proto_id, typed_style, base_val
        )
    elif intent == "regen_limits":
        headline, lines, recs, badges = _analyze_regen_limits(sim, frame)
    elif intent == "dtc_thermal_faults":
        headline, lines, recs, badges = _analyze_dtc_and_faults(sim, frame)
    elif intent == "range_environment":
        headline, lines, recs, badges = _analyze_range_and_environment(sim, frame, base_val)
    else:
        headline, lines, recs, badges = _analyze_general_summary(sim, frame, base_val)

    engine_mode: Literal["deterministic_local", "gemini_synthesized"] = "deterministic_local"
    synthesized = _try_gemini_synthesis(
        question=question,
        headline=headline,
        answer_lines=lines,
        recommendations=recs,
    )
    if synthesized is not None:
        headline, lines, recs = synthesized
        engine_mode = "gemini_synthesized"

    return AssistantAskResponse(
        question=question.strip(),
        intent=intent,
        engine_mode=engine_mode,
        headline=headline,
        answer_lines=lines,
        recommendations=recs,
        evidence_badges=badges,
        timestamp_s=round(float(sim.elapsed_s), 2),
    )
