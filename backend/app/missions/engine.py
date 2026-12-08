from __future__ import annotations

from dataclasses import dataclass, field
import time
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.design.prototypes import get_prototype
from app.design.validator import (
    normalize_selected_parts,
    run_design_test_bench,
    validate_design_build,
)
from app.physics.simulator import EVSimulator

MissionId = Literal[
    "mission_hidden_dtc_90s",
    "mission_budget_45c_soak",
    "mission_lonavala_regen_brake",
    "mission_himalayan_winter_range",
]

MissionStatus = Literal["READY", "ACTIVE", "PASSED", "FAILED"]


@dataclass(frozen=True, slots=True)
class MissionDefinition:
    """Static briefing, time limit, and hints for a VoltTwin Guided Lab Mission."""

    mission_id: MissionId
    title: str
    subtitle: str
    category: str
    brief: str
    hint_one_liner: str
    time_limit_s: float
    target_tab: str


MISSION_CATALOG: tuple[MissionDefinition, ...] = (
    MissionDefinition(
        mission_id="mission_hidden_dtc_90s",
        title="Hidden DTC Rescue (90s)",
        subtitle="Diagnose & Repair Active Faults Before Pack Overheats",
        category="Fault Diagnostics",
        brief="A coolant pump fault was injected under expressway load. Open Fault Lab or Parts & Health, repair all DTC alerts, and keep pack < 48 C within 90s.",
        hint_one_liner="Injects a live thermal DTC fault so you diagnose and repair within 90s.",
        time_limit_s=90.0,
        target_tab="faults",
    ),
    MissionDefinition(
        mission_id="mission_budget_45c_soak",
        title="₹14.5L 45°C Thermal Survivor",
        subtitle="Build a Compliant EV Under ₹14.50 Lakhs Passing Summer Soak",
        category="Design Studio",
        brief="Configure a 24-part EV in Design Studio costing <= ₹14.50 Lakhs with zero compatibility errors that passes the 45 C Indian Summer Soak.",
        hint_one_liner="Challenges you to engineer a compatible sub-14.5L EV that passes 45 C soak.",
        time_limit_s=180.0,
        target_tab="design",
    ),
    MissionDefinition(
        mission_id="mission_lonavala_regen_brake",
        title="Lonavala Ghat Regen Mastery",
        subtitle="Recover >= 15 Wh Downhill While Keeping Discs Cool (< 85°C)",
        category="Energy & Braking",
        brief="Descending Lonavala Ghat: select high regen (L2/L3) in Overview and travel >= 650 m reclaiming >= 15 Wh without exceeding 85 C brake disc temp.",
        hint_one_liner="Starts on the Lonavala descent to balance strong regen against brake fade.",
        time_limit_s=120.0,
        target_tab="overview",
    ),
    MissionDefinition(
        mission_id="mission_himalayan_winter_range",
        title="Himalayan Winter Range Target",
        subtitle="Sustain >= 220 km Projected Range at -5°C & 3,500 m",
        category="Environment & HVAC",
        brief="Climbing Rohtang Pass at -5 C with heavy defrost drains range. Cut HVAC load (Eco/Off) in Environment and travel >= 350 m with >= 220 km projected range.",
        hint_one_liner="Drops ambient to -5 C with defrost on to test HVAC range management.",
        time_limit_s=120.0,
        target_tab="environment",
    ),
)

MISSION_DEF_MAP: dict[MissionId, MissionDefinition] = {
    m.mission_id: m for m in MISSION_CATALOG
}


class MissionChecklistItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str
    met: bool
    current_display: str


class MissionEvaluationState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mission_id: MissionId
    title: str
    subtitle: str
    category: str
    brief: str
    hint_one_liner: str
    target_tab: str
    status: MissionStatus
    elapsed_s: float
    remaining_s: float
    time_limit_s: float
    score: int
    checklist: list[MissionChecklistItem]
    status_reason: str


class MissionsSnapshotResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    active_mission_id: MissionId | None
    best_scores: dict[str, int]
    missions: list[MissionEvaluationState]


@dataclass
class ActiveMissionRuntime:
    mission_id: MissionId
    started_wall_s: float
    start_sim_elapsed_s: float
    start_distance_m: float
    start_regen_wh: float
    latched_status: MissionStatus = "ACTIVE"
    latched_score: int = 0
    latched_elapsed_s: float = 0.0
    latched_reason: str = ""
    latched_checklist: list[MissionChecklistItem] = field(default_factory=list)
    cached_bench_key: str = ""
    cached_bench_pass: bool = False
    cached_soak_temp_c: float = 0.0


@dataclass
class MissionSessionTracker:
    """Tracks live win/fail conditions and scores across all 4 Guided Lab Missions."""

    active: ActiveMissionRuntime | None = None
    best_scores: dict[str, int] = field(default_factory=dict)

    def reset(self) -> None:
        self.active = None

    def start_mission(
        self,
        mission_id: MissionId,
        *,
        sims: list[EVSimulator],
        design_parts: dict[str, str],
        design_proto_id: str | None,
        design_body_style: str | None,
    ) -> tuple[dict[str, str] | None, str | None]:
        """Configure live simulator(s) for the selected challenge and start the timer."""
        updated_parts: dict[str, str] | None = None
        updated_proto: str | None = None

        for sim in sims:
            sim.repair_all_parts()
            sim.set_mode("route")

        if mission_id == "mission_hidden_dtc_90s":
            for sim in sims:
                sim.apply_env_preset("nominal_city")
                sim.set_route("expressway_cruise")
                sim.set_speed_multiplier(2.0)
                sim.speed_mps = 88.0 / 3.6
                sim.set_part_fault("cooling_loop", True)
                sim.set_part_fault("traction_inverter", True)
                sim.step(20)
        elif mission_id == "mission_budget_45c_soak":
            starter = get_prototype("beginner_custom_starter")
            if starter is not None:
                updated_parts = dict(starter.selected_parts)
                updated_proto = starter.prototype_id
        elif mission_id == "mission_lonavala_regen_brake":
            for sim in sims:
                sim.apply_env_preset("monsoon_ghat")
                sim.set_route("mumbai_pune_corridor")
                sim.distance_m = 7750.0  # Lonavala crest entering steep descent
                sim.speed_mps = 68.0 / 3.6
                sim.set_manual_inputs(regen_level=1)
                sim.set_speed_multiplier(2.0)
                sim.parts_health._temps_c["brake_system"] = 42.0
        elif mission_id == "mission_himalayan_winter_range":
            for sim in sims:
                sim.apply_env_preset("himalayan_winter")
                sim.set_environment(hvac_mode="defrost")
                sim.set_route("manali_rohtang_climb")
                sim.set_manual_inputs(regen_level=2)
                sim.set_speed_multiplier(2.0)
                sim.battery.soc = max(sim.battery.soc, 0.82)
                sim.battery._refresh_idle_terminal_state()
                sim.speed_mps = 46.0 / 3.6

        ref_sim = sims[0]
        self.active = ActiveMissionRuntime(
            mission_id=mission_id,
            started_wall_s=time.monotonic(),
            start_sim_elapsed_s=ref_sim.elapsed_s,
            start_distance_m=ref_sim.distance_m,
            start_regen_wh=ref_sim.energy_regen_wh,
        )
        return updated_parts, updated_proto

    def _evaluate_mission_item(
        self,
        defn: MissionDefinition,
        *,
        sim: EVSimulator,
        design_parts: dict[str, str],
        design_proto_id: str | None,
        design_body_style: str | None,
    ) -> MissionEvaluationState:
        is_active = self.active is not None and self.active.mission_id == defn.mission_id
        best = self.best_scores.get(defn.mission_id, 0)

        if not is_active or self.active is None:
            return MissionEvaluationState(
                mission_id=defn.mission_id,
                title=defn.title,
                subtitle=defn.subtitle,
                category=defn.category,
                brief=defn.brief,
                hint_one_liner=defn.hint_one_liner,
                target_tab=defn.target_tab,
                status="PASSED" if best > 0 else "READY",
                elapsed_s=0.0,
                remaining_s=defn.time_limit_s,
                time_limit_s=defn.time_limit_s,
                score=best,
                checklist=[],
                status_reason="Completed previously" if best > 0 else "Click Start Mission to launch scenario",
            )

        rt = self.active
        if rt.latched_status in ("PASSED", "FAILED"):
            return MissionEvaluationState(
                mission_id=defn.mission_id,
                title=defn.title,
                subtitle=defn.subtitle,
                category=defn.category,
                brief=defn.brief,
                hint_one_liner=defn.hint_one_liner,
                target_tab=defn.target_tab,
                status=rt.latched_status,
                elapsed_s=round(rt.latched_elapsed_s, 1),
                remaining_s=round(max(0.0, defn.time_limit_s - rt.latched_elapsed_s), 1),
                time_limit_s=defn.time_limit_s,
                score=rt.latched_score,
                checklist=list(rt.latched_checklist),
                status_reason=rt.latched_reason,
            )

        elapsed_s = max(0.0, time.monotonic() - rt.started_wall_s)
        remaining_s = max(0.0, defn.time_limit_s - elapsed_s)
        frame = sim.to_telemetry_dict()
        parts_map = {str(p["part_id"]): p for p in frame["parts"]}  # type: ignore[union-attr]
        checklist: list[MissionChecklistItem] = []
        status: MissionStatus = "ACTIVE"
        score = 0
        reason = "In progress"

        if defn.mission_id == "mission_hidden_dtc_90s":
            dtcs = list(frame["active_dtc_alerts"])  # type: ignore[arg-type]
            peak_pack_c = float(sim.battery.max_temp_c)
            all_nominal = (
                not any(sim.parts_health.get_part_faults().values())
                and all(float(p["health_pct"]) >= 90.0 for p in parts_map.values())
            )
            dtcs_cleared = len(dtcs) == 0
            pack_safe = peak_pack_c < 48.0
            checklist = [
                MissionChecklistItem(
                    label="Clear all active DTC fault codes",
                    met=dtcs_cleared,
                    current_display="0 DTCs" if dtcs_cleared else f"{len(dtcs)} active",
                ),
                MissionChecklistItem(
                    label="Repair faulted parts (>= 90% health, 0 faults)",
                    met=all_nominal,
                    current_display="HEALTHY" if all_nominal else "FAULTED",
                ),
                MissionChecklistItem(
                    label="Keep peak pack temp < 48.0°C",
                    met=pack_safe,
                    current_display=f"{peak_pack_c:.1f}°C",
                ),
            ]
            if dtcs_cleared and all_nominal and pack_safe:
                status = "PASSED"
                score = min(1000, int(round(600 + (remaining_s / defn.time_limit_s) * 400)))
                reason = f"All faults cleared cleanly in {elapsed_s:.1f}s (Pack {peak_pack_c:.1f}°C)."
            elif peak_pack_c >= 58.0:
                status = "FAILED"
                reason = f"Pack overheated to {peak_pack_c:.1f}°C before faults were repaired."
            elif elapsed_s >= defn.time_limit_s:
                status = "FAILED"
                reason = "90s diagnostic timer expired with unresolved DTC faults."

        elif defn.mission_id == "mission_budget_45c_soak":
            normalized = normalize_selected_parts(design_parts, prototype_id=design_proto_id)
            typed_style = design_body_style if design_body_style in ("micro_suv", "compact_suv", "midsize_suv") else None
            val = validate_design_build(normalized, prototype_id=design_proto_id, body_style=typed_style)  # type: ignore[arg-type]
            price_l = val.bom.estimated_cost_inr_lakhs
            under_budget = price_l <= 14.50
            is_compatible = val.compatible

            cache_key = f"{design_proto_id}:{design_body_style}:{hash(tuple(sorted(normalized.items())))}"
            if under_budget and is_compatible and rt.cached_bench_key != cache_key:
                bench = run_design_test_bench(normalized, prototype_id=design_proto_id, body_style=typed_style)  # type: ignore[arg-type]
                soak = next(b for b in bench.benchmarks if b.benchmark_id == "summer_thermal_soak")
                rt.cached_bench_key = cache_key
                rt.cached_bench_pass = soak.status == "PASS"
                rt.cached_soak_temp_c = soak.measured_value
            soak_pass = under_budget and is_compatible and rt.cached_bench_pass
            soak_display = f"{rt.cached_soak_temp_c:.1f}°C" if rt.cached_bench_key == cache_key else "Need <=14.5L & valid"
            checklist = [
                MissionChecklistItem(
                    label="Total vehicle cost <= ₹14.50 L",
                    met=under_budget,
                    current_display=f"₹{price_l:.2f} L",
                ),
                MissionChecklistItem(
                    label="Zero Design Studio errors/warnings",
                    met=is_compatible,
                    current_display=val.status,
                ),
                MissionChecklistItem(
                    label="45°C Summer Soak PASS (< 48°C)",
                    met=soak_pass,
                    current_display=soak_display,
                ),
            ]
            if soak_pass:
                status = "PASSED"
                budget_bonus = max(0.0, (14.50 - price_l) * 140.0)
                score = min(1000, int(round(750 + budget_bonus)))
                reason = f"Compatible ₹{price_l:.2f}L build passed 45°C soak ({rt.cached_soak_temp_c:.1f}°C)."
            elif elapsed_s >= defn.time_limit_s:
                status = "FAILED"
                reason = "Mission timer expired before meeting budget and 45°C soak criteria."

        elif defn.mission_id == "mission_lonavala_regen_brake":
            dist_gained_m = max(0.0, sim.distance_m - rt.start_distance_m)
            regen_gained_wh = max(0.0, sim.energy_regen_wh - rt.start_regen_wh)
            brake_temp_c = float(parts_map["brake_system"]["temp_c"])  # type: ignore[index]
            dist_ok = dist_gained_m >= 650.0
            regen_ok = regen_gained_wh >= 15.0
            brake_ok = brake_temp_c < 85.0
            checklist = [
                MissionChecklistItem(
                    label="Reclaim >= 15 Wh downhill regen",
                    met=regen_ok,
                    current_display=f"{regen_gained_wh:.1f} Wh",
                ),
                MissionChecklistItem(
                    label="Cover >= 650 m descent distance",
                    met=dist_ok,
                    current_display=f"{dist_gained_m:.0f} m",
                ),
                MissionChecklistItem(
                    label="Keep brake disc temp < 85.0°C",
                    met=brake_ok,
                    current_display=f"{brake_temp_c:.1f}°C",
                ),
            ]
            if brake_temp_c >= 95.0:
                status = "FAILED"
                reason = f"Hydraulic brakes overheated to {brake_temp_c:.1f}°C on Lonavala descent."
            elif regen_ok and dist_ok and brake_ok:
                status = "PASSED"
                score = min(1000, int(round(650 + min(250.0, regen_gained_wh * 4.0) + max(0.0, 85.0 - brake_temp_c) * 2.5)))
                reason = f"Reclaimed {regen_gained_wh:.1f} Wh over {dist_gained_m:.0f}m with cool {brake_temp_c:.1f}°C discs."
            elif elapsed_s >= defn.time_limit_s:
                status = "FAILED"
                reason = "Lonavala descent window ended before reaching regen + distance targets."

        elif defn.mission_id == "mission_himalayan_winter_range":
            dist_gained_m = max(0.0, sim.distance_m - rt.start_distance_m)
            sim_elapsed_delta = max(0.0, sim.elapsed_s - rt.start_sim_elapsed_s)
            soc_pct = float(frame["soc_pct"])  # type: ignore[arg-type]
            range_km = float(frame["remaining_range_km"])  # type: ignore[arg-type]
            hvac_mode = str(frame["environment"]["hvac_mode"])  # type: ignore[index]
            hvac_trimmed = hvac_mode != "defrost"
            range_ok = range_km >= 220.0
            dist_ok = dist_gained_m >= 350.0 and sim_elapsed_delta >= 20.0
            soc_ok = soc_pct >= 55.0
            checklist = [
                MissionChecklistItem(
                    label="Reduce HVAC from DEFROST (ECO/OFF)",
                    met=hvac_trimmed,
                    current_display=hvac_mode.upper(),
                ),
                MissionChecklistItem(
                    label="Maintain projected range >= 220 km",
                    met=range_ok,
                    current_display=f"{range_km:.0f} km",
                ),
                MissionChecklistItem(
                    label="Climb >= 350 m keeping SoC >= 55%",
                    met=dist_ok and soc_ok,
                    current_display=f"{dist_gained_m:.0f} m ({soc_pct:.1f}%)",
                ),
            ]
            if not soc_ok:
                status = "FAILED"
                reason = f"Battery SoC dropped below 55% ({soc_pct:.1f}%) in Himalayan cold."
            elif hvac_trimmed and range_ok and dist_ok and soc_ok:
                status = "PASSED"
                score = min(1000, int(round(680 + min(220.0, (range_km - 220.0) * 2.5) + (remaining_s / defn.time_limit_s) * 100)))
                reason = f"Sustained {range_km:.0f} km projected range in -5°C Himalayan climb ({hvac_mode.upper()} HVAC)."
            elif elapsed_s >= defn.time_limit_s:
                status = "FAILED"
                reason = "Winter climb window ended before hitting range & distance targets."

        if status in ("PASSED", "FAILED"):
            rt.latched_status = status
            rt.latched_score = score
            rt.latched_elapsed_s = elapsed_s
            rt.latched_reason = reason
            rt.latched_checklist = list(checklist)
            if status == "PASSED" and score > self.best_scores.get(defn.mission_id, 0):
                self.best_scores[defn.mission_id] = score

        return MissionEvaluationState(
            mission_id=defn.mission_id,
            title=defn.title,
            subtitle=defn.subtitle,
            category=defn.category,
            brief=defn.brief,
            hint_one_liner=defn.hint_one_liner,
            target_tab=defn.target_tab,
            status=status,
            elapsed_s=round(elapsed_s, 1),
            remaining_s=round(remaining_s, 1),
            time_limit_s=defn.time_limit_s,
            score=score,
            checklist=checklist,
            status_reason=reason,
        )

    def evaluate_all(
        self,
        *,
        sim: EVSimulator,
        design_parts: dict[str, str],
        design_proto_id: str | None,
        design_body_style: str | None,
    ) -> MissionsSnapshotResponse:
        states = [
            self._evaluate_mission_item(
                defn,
                sim=sim,
                design_parts=design_parts,
                design_proto_id=design_proto_id,
                design_body_style=design_body_style,
            )
            for defn in MISSION_CATALOG
        ]
        return MissionsSnapshotResponse(
            active_mission_id=self.active.mission_id if self.active is not None else None,
            best_scores=dict(self.best_scores),
            missions=states,
        )
