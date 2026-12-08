from __future__ import annotations

import copy
import csv
import io

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from app.ml.inference import create_ml_simulator

router = APIRouter(tags=["csv-replay"])

MAX_REPLAY_ROWS = 7200


class CsvParseRequest(BaseModel):
    """Pure-software CSV telemetry upload payload for offline trip replay."""

    model_config = ConfigDict(extra="forbid")

    csv_text: str = Field(min_length=10, max_length=2_000_000)


class CsvParseResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    frame_count: int
    duration_s: float
    frames: list[dict[str, object]]


def _as_float(row: dict[str, str], key: str, default: float) -> float:
    raw = row.get(key)
    if raw is None or raw.strip() == "":
        return default
    try:
        return float(raw)
    except ValueError:
        return default


@router.post("/api/telemetry/csv/parse", response_model=CsvParseResponse)
def parse_telemetry_csv_for_replay(
    payload: CsvParseRequest, request: Request
) -> CsvParseResponse:
    """Parse an exported VoltTwin CSV log purely in software into 20 Hz TelemetryFrame payloads."""
    reader = csv.DictReader(io.StringIO(payload.csv_text.strip()))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV header row is missing")

    required_cols = {"timestamp", "speed_kmh", "soc_pct", "pack_voltage_v"}
    missing = required_cols - set(reader.fieldnames)
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required CSV telemetry columns: {', '.join(sorted(missing))}",
        )

    rest_sim = getattr(request.app.state, "rest_sim", None)
    if rest_sim is None:
        rest_sim = create_ml_simulator()
    template = rest_sim.to_telemetry_dict()

    frames: list[dict[str, object]] = []
    for row in reader:
        if len(frames) >= MAX_REPLAY_ROWS:
            break
        ts = _as_float(row, "timestamp", len(frames) * 0.05)
        speed_kmh = max(0.0, _as_float(row, "speed_kmh", 0.0))
        grade_pct = max(-45.0, min(45.0, _as_float(row, "grade_pct", 0.0)))
        motor_kw = _as_float(row, "motor_power_kw", 0.0)
        regen_kw = max(0.0, _as_float(row, "regen_power_kw", 0.0))
        torque_nm = _as_float(row, "torque_nm", 0.0)
        motor_rpm = max(0.0, _as_float(row, "motor_rpm", speed_kmh * 92.0))
        pack_v = max(150.0, _as_float(row, "pack_voltage_v", 355.0))
        pack_a = _as_float(row, "pack_current_a", 0.0)
        soc_pct = max(0.0, min(100.0, _as_float(row, "soc_pct", 80.0)))
        range_km = max(0.0, _as_float(row, "remaining_range_km", 280.0))
        risk_score = max(0.0, min(1.0, _as_float(row, "thermal_risk_score", 0.05)))
        health_score = max(0.0, min(100.0, _as_float(row, "vehicle_health_score", 99.0)))
        ambient_c = _as_float(row, "ambient_temp_c", 25.0)
        max_pack_c = _as_float(row, "max_mod_temp_c", ambient_c + 4.0)
        inv_c = _as_float(row, "inv_temp_c", ambient_c + 8.0)
        motor_c = _as_float(row, "motor_temp_c", ambient_c + 10.0)
        brake_c = _as_float(row, "brake_temp_c", ambient_c + 3.0)
        ccs2_pin_c = _as_float(row, "ccs2_pin_temp_c", ambient_c + 2.0)
        is_charging = _as_float(row, "is_charging", 0.0) >= 0.5
        grid_kw = max(0.0, _as_float(row, "charging_grid_kw", 0.0))

        raw_faults = (row.get("active_faults") or "").strip()
        active_faults = [f.strip() for f in raw_faults.split("|") if f.strip()] if raw_faults else []

        frame = copy.deepcopy(template)
        frame["session_id"] = "csv_replay"
        frame["timestamp"] = round(ts, 4)
        frame["speed_kmh"] = round(speed_kmh, 2)
        frame["grade_pct"] = round(grade_pct, 2)
        frame["motor_power_kw"] = round(motor_kw, 3)
        frame["regen_power_kw"] = round(regen_kw, 3)
        frame["torque_nm"] = round(torque_nm, 2)
        frame["motor_rpm"] = round(motor_rpm, 1)
        frame["pack_voltage_v"] = round(pack_v, 2)
        frame["pack_current_a"] = round(pack_a, 2)
        frame["soc_pct"] = round(soc_pct, 2)
        frame["remaining_range_km"] = round(range_km, 2)
        frame["thermal_risk_score"] = round(risk_score, 4)
        frame["vehicle_health_score"] = round(health_score, 2)
        frame["active_faults"] = active_faults

        env_obj = frame["environment"]
        if isinstance(env_obj, dict):
            env_obj["ambient_temp_c"] = round(ambient_c, 2)

        mods_obj = frame["modules"]
        if isinstance(mods_obj, list):
            for idx, m in enumerate(mods_obj):
                if isinstance(m, dict):
                    spread = ((idx % 4) - 1.5) * 0.25
                    m["temp_c"] = round(max_pack_c - abs(spread), 2)
                    m["voltage_v"] = round(pack_v / 16.0, 3)

        temp_overrides = {
            "battery_pack": round(max_pack_c, 2),
            "traction_inverter": round(inv_c, 2),
            "pmsm_motor": round(motor_c, 2),
            "brake_system": round(brake_c, 2),
            "ccs2_charge_port": round(ccs2_pin_c, 2),
        }
        for key in ("parts", "all_parts"):
            plist = frame.get(key)
            if isinstance(plist, list):
                for p in plist:
                    if isinstance(p, dict):
                        pid = str(p.get("part_id", ""))
                        if pid in temp_overrides:
                            p["temp_c"] = temp_overrides[pid]

        chg_obj = frame.get("charging")
        if isinstance(chg_obj, dict):
            chg_obj["is_charging"] = is_charging
            chg_obj["grid_power_kw"] = round(grid_kw, 2)
            chg_obj["pack_charge_power_kw"] = round(grid_kw * 0.96, 2)
            chg_obj["ccs2_pin_temp_c"] = round(ccs2_pin_c, 1)

        frames.append(frame)

    if not frames:
        raise HTTPException(status_code=400, detail="CSV file contains zero data rows")

    duration_s = round(max(0.0, float(frames[-1]["timestamp"]) - float(frames[0]["timestamp"])), 2)
    return CsvParseResponse(
        frame_count=len(frames),
        duration_s=duration_s,
        frames=frames,
    )

