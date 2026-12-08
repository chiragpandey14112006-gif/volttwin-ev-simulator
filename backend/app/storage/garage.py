from __future__ import annotations

from datetime import UTC, datetime
import json
import os
from pathlib import Path
import sqlite3
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.design.prototypes import BodyProportions, BodyStyle
from app.design.validator import (
    BomSummary,
    DesignValidationResult,
    TestBenchResult,
    VehicleDesignSpecs,
    normalize_selected_parts,
    validate_design_build,
)

DEFAULT_GARAGE_DB_PATH = Path(__file__).resolve().parents[2] / "volttwin_garage.db"


def resolve_garage_db_path() -> Path:
    """Resolve local SQLite garage database path (overrideable for isolated tests)."""
    env_override = os.getenv("VOLTTWIN_GARAGE_DB_PATH", "").strip()
    if env_override:
        return Path(env_override)
    return DEFAULT_GARAGE_DB_PATH


class GarageBuildRecord(BaseModel):
    """Persisted EV custom build, validation snapshot, and optional benchmark record."""

    model_config = ConfigDict(extra="forbid")

    build_id: str
    name: str
    notes: str = ""
    prototype_id: str | None = None
    body_style: BodyStyle
    selected_parts: dict[str, str]
    compatible: bool
    validation_status: Literal["COMPATIBLE", "WARNING", "INCOMPATIBLE"]
    bom: BomSummary
    vehicle_specs: VehicleDesignSpecs
    proportions: BodyProportions
    test_bench: TestBenchResult | None = None
    created_at: str
    updated_at: str


class GarageSaveRequest(BaseModel):
    """Payload to save or snapshot a 24-part EV build into SQLite garage."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    notes: str = Field(default="", max_length=240)
    prototype_id: str | None = None
    body_style: BodyStyle | None = None
    selected_parts: dict[str, str] = Field(default_factory=dict)
    test_bench: TestBenchResult | None = None


class GarageListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total_builds: int
    builds: list[GarageBuildRecord]


class GarageDeleteResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["deleted"]
    build_id: str


class GarageStore:
    """Lightweight SQLite persistence manager for saved EV builds and benchmarks."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or resolve_garage_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=5.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS garage_builds (
                    build_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    notes TEXT NOT NULL DEFAULT '',
                    prototype_id TEXT,
                    body_style TEXT NOT NULL,
                    selected_parts_json TEXT NOT NULL,
                    compatible INTEGER NOT NULL,
                    validation_status TEXT NOT NULL,
                    bom_json TEXT NOT NULL,
                    specs_json TEXT NOT NULL,
                    proportions_json TEXT NOT NULL,
                    test_bench_json TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def _row_to_record(self, row: sqlite3.Row) -> GarageBuildRecord:
        tb_raw = row["test_bench_json"]
        tb_obj = TestBenchResult.model_validate_json(tb_raw) if tb_raw else None
        return GarageBuildRecord(
            build_id=str(row["build_id"]),
            name=str(row["name"]),
            notes=str(row["notes"]),
            prototype_id=str(row["prototype_id"]) if row["prototype_id"] is not None else None,
            body_style=row["body_style"],
            selected_parts=json.loads(str(row["selected_parts_json"])),
            compatible=bool(row["compatible"]),
            validation_status=row["validation_status"],
            bom=BomSummary.model_validate_json(str(row["bom_json"])),
            vehicle_specs=VehicleDesignSpecs.model_validate_json(str(row["specs_json"])),
            proportions=BodyProportions.model_validate_json(str(row["proportions_json"])),
            test_bench=tb_obj,
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    def list_builds(self) -> list[GarageBuildRecord]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM garage_builds ORDER BY updated_at DESC, created_at DESC"
            ).fetchall()
        return [self._row_to_record(r) for r in rows]

    def get_build(self, build_id: str) -> GarageBuildRecord | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM garage_builds WHERE build_id = ?", (build_id,)
            ).fetchone()
        return self._row_to_record(row) if row is not None else None

    def save_build(self, req: GarageSaveRequest) -> GarageBuildRecord:
        normalized = normalize_selected_parts(req.selected_parts, prototype_id=req.prototype_id)
        validation: DesignValidationResult = validate_design_build(
            normalized,
            prototype_id=req.prototype_id,
            body_style=req.body_style,
        )
        now_iso = datetime.now(UTC).isoformat()
        build_id = f"bld_{uuid.uuid4().hex[:10]}"
        record = GarageBuildRecord(
            build_id=build_id,
            name=req.name.strip(),
            notes=req.notes.strip(),
            prototype_id=req.prototype_id,
            body_style=validation.proportions.body_style,
            selected_parts=dict(normalized),
            compatible=validation.compatible,
            validation_status=validation.status,
            bom=validation.bom,
            vehicle_specs=validation.vehicle_specs,
            proportions=validation.proportions,
            test_bench=req.test_bench,
            created_at=now_iso,
            updated_at=now_iso,
        )
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO garage_builds (
                    build_id, name, notes, prototype_id, body_style,
                    selected_parts_json, compatible, validation_status,
                    bom_json, specs_json, proportions_json, test_bench_json,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record.build_id,
                    record.name,
                    record.notes,
                    record.prototype_id,
                    record.body_style,
                    json.dumps(record.selected_parts),
                    1 if record.compatible else 0,
                    record.validation_status,
                    record.bom.model_dump_json(),
                    record.vehicle_specs.model_dump_json(),
                    record.proportions.model_dump_json(),
                    record.test_bench.model_dump_json() if record.test_bench is not None else None,
                    record.created_at,
                    record.updated_at,
                ),
            )
            conn.commit()
        return record

    def duplicate_build(self, build_id: str) -> GarageBuildRecord | None:
        existing = self.get_build(build_id)
        if existing is None:
            return None
        copy_name = existing.name
        if not copy_name.endswith("(Copy)"):
            copy_name = f"{copy_name[:72]} (Copy)"
        req = GarageSaveRequest(
            name=copy_name,
            notes=existing.notes,
            prototype_id=existing.prototype_id,
            body_style=existing.body_style,
            selected_parts=dict(existing.selected_parts),
            test_bench=existing.test_bench,
        )
        return self.save_build(req)

    def delete_build(self, build_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM garage_builds WHERE build_id = ?", (build_id,))
            conn.commit()
            return cur.rowcount > 0
