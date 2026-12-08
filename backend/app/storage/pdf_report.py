from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from app.design.parts_catalog import DESIGN_PARTS_CATALOG, resolve_part_option
from app.design.prototypes import BodyStyle
from app.design.validator import (
    BenchmarkStatus,
    TestBenchResult,
    build_simulation_config_from_design,
    normalize_selected_parts,
    run_design_test_bench,
    validate_design_build,
)
from app.physics.economics import TcoCalculationRequest, calculate_ev_tco_and_aging
from app.physics.environment import EnvironmentConfig
from app.physics.simulator import EVSimulator


class EngineeringPdfRequest(BaseModel):
    """Build parameters used to generate the Engineering Test Certificate PDF."""

    model_config = ConfigDict(extra="forbid")

    build_name: str = Field(default="Custom EV Build", min_length=1, max_length=90)
    prototype_id: str | None = None
    body_style: BodyStyle | None = None
    selected_parts: dict[str, str] = Field(
        default_factory=dict,
        validation_alias=AliasChoices("selected_parts", "part_specs", "parts"),
    )
    home_charge_share_pct: float = Field(default=80.0, ge=0.0, le=100.0)
    solar_hours_discount: bool = False
    monthly_km: float = Field(default=1500.0, ge=100.0, le=15000.0)


def _pdf_escape(text: str) -> str:
    clean = (
        text.replace("₹", "INR ")
        .replace("°", " deg")
        .replace("•", "-")
        .replace("–", "-")
        .replace("—", "-")
    )
    ascii_safe = clean.encode("ascii", errors="replace").decode("ascii")
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


class _PdfPageCanvas:
    """Minimal vector + Type1 typography stream helper for A4 pages (595 x 842 pt)."""

    WIDTH = 595.0
    HEIGHT = 842.0

    def __init__(self) -> None:
        self.ops: list[str] = []

    def rect(
        self,
        x: float,
        y: float,
        w: float,
        h: float,
        *,
        fill_rgb: tuple[float, float, float] | None = None,
        stroke_rgb: tuple[float, float, float] | None = None,
        line_w: float = 0.7,
    ) -> None:
        if fill_rgb is not None:
            self.ops.append(f"{fill_rgb[0]:.3f} {fill_rgb[1]:.3f} {fill_rgb[2]:.3f} rg")
        if stroke_rgb is not None:
            self.ops.append(f"{stroke_rgb[0]:.3f} {stroke_rgb[1]:.3f} {stroke_rgb[2]:.3f} RG")
            self.ops.append(f"{line_w:.2f} w")
        self.ops.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re")
        if fill_rgb is not None and stroke_rgb is not None:
            self.ops.append("B")
        elif fill_rgb is not None:
            self.ops.append("f")
        else:
            self.ops.append("S")

    def line(
        self,
        x1: float,
        y1: float,
        x2: float,
        y2: float,
        *,
        rgb: tuple[float, float, float] = (0.82, 0.85, 0.89),
        line_w: float = 0.7,
    ) -> None:
        self.ops.append(f"{rgb[0]:.3f} {rgb[1]:.3f} {rgb[2]:.3f} RG {line_w:.2f} w")
        self.ops.append(f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S")

    def polyline(
        self,
        pts: list[tuple[float, float]],
        *,
        rgb: tuple[float, float, float],
        line_w: float = 1.6,
    ) -> None:
        if len(pts) < 2:
            return
        self.ops.append(f"{rgb[0]:.3f} {rgb[1]:.3f} {rgb[2]:.3f} RG {line_w:.2f} w")
        self.ops.append(f"{pts[0][0]:.2f} {pts[0][1]:.2f} m")
        for px, py in pts[1:]:
            self.ops.append(f"{px:.2f} {py:.2f} l")
        self.ops.append("S")

    def text(
        self,
        x: float,
        y: float,
        content: str,
        *,
        size: float = 9.0,
        font: Literal["F1", "F2", "F3"] = "F1",
        rgb: tuple[float, float, float] = (0.10, 0.13, 0.18),
    ) -> None:
        self.ops.append(
            f"BT /{font} {size:.1f} Tf {rgb[0]:.3f} {rgb[1]:.3f} {rgb[2]:.3f} rg "
            f"1 0 0 1 {x:.2f} {y:.2f} Tm ({_pdf_escape(content)}) Tj ET"
        )

    def stream_bytes(self) -> bytes:
        return ("\n".join(self.ops) + "\n").encode("latin-1")


def _status_rgb(status: BenchmarkStatus | Literal["COMPATIBLE", "WARNING", "INCOMPATIBLE"]) -> tuple[float, float, float]:
    if status in ("FAIL", "INCOMPATIBLE"):
        return (0.86, 0.18, 0.22)
    if status in ("WARN", "WARNING"):
        return (0.85, 0.52, 0.05)
    return (0.06, 0.62, 0.43)


def _sample_thermal_soak_curve(
    selected_parts: dict[str, str],
    prototype_id: str | None,
    body_style: BodyStyle | None,
) -> list[tuple[float, float, float]]:
    """Sample 0..45s real thermal soak trace under 45 deg C highway comfort AC load."""
    thermal_env = EnvironmentConfig(
        ambient_temp_c=45.0,
        humidity_pct=30.0,
        solar_load_wm2=1050.0,
        hvac_mode="comfort",
        hvac_setpoint_c=21.0,
        road_surface="dry_asphalt",
    )
    cfg, _, _, _ = build_simulation_config_from_design(
        selected_parts,
        prototype_id=prototype_id,
        body_style=body_style,
        environment=thermal_env,
    )
    if cfg.custom_overrides is not None:
        cfg = cfg.model_copy(
            update={
                "route_id": "expressway_cruise",
                "mode": "route",
                "regen_level": 2,
                "custom_overrides": cfg.custom_overrides.model_copy(
                    update={"ambient_temp_c": 45.0}
                ),
            }
        )
    sim = EVSimulator(cfg)
    sim.speed_mps = 100.0 / 3.6
    inv0 = sim.parts_health._temps_c["traction_inverter"]
    trace: list[tuple[float, float, float]] = [(0.0, round(float(sim.battery.max_temp_c), 2), round(float(inv0), 2))]
    for sec in range(5, 46, 5):
        frame = sim.step(100)  # 5s * 20Hz
        inv_part = next(p for p in frame["parts"] if p["part_id"] == "traction_inverter")  # type: ignore[index]
        trace.append(
            (
                float(sec),
                round(float(sim.battery.max_temp_c), 2),
                round(float(inv_part["temp_c"]), 2),  # type: ignore[index]
            )
        )
    return trace


def _assemble_pdf(pages: list[bytes]) -> bytes:
    """Assemble standard PDF 1.4 document with clean byte-offset cross-reference table."""
    objects: list[bytes] = []

    def add_obj(body: bytes) -> int:
        objects.append(body)
        return len(objects)

    # 1: Catalog, 2: Pages placeholder
    add_obj(b"<< /Type /Catalog /Pages 2 0 R >>")
    add_obj(b"<< /Type /Pages /Kids [] /Count 0 >>")  # replaced below
    # Fonts: 3 Helvetica, 4 Helvetica-Bold, 5 Courier
    f1_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    f2_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
    f3_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>")

    page_ids: list[int] = []
    for content_bytes in pages:
        content_id = add_obj(
            b"<< /Length "
            + str(len(content_bytes)).encode("ascii")
            + b" >>\nstream\n"
            + content_bytes
            + b"endstream"
        )
        page_id = add_obj(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
                f"/Resources << /Font << /F1 {f1_id} 0 R /F2 {f2_id} 0 R /F3 {f3_id} 0 R >> >> "
                f"/Contents {content_id} 0 R >>"
            ).encode("ascii")
        )
        page_ids.append(page_id)

    kids_str = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects[1] = f"<< /Type /Pages /Kids [ {kids_str} ] /Count {len(page_ids)} >>".encode("ascii")

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets: list[int] = [0]
    for idx, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out.extend(f"{idx} 0 obj\n".encode("ascii"))
        out.extend(body)
        out.extend(b"\nendobj\n")

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))

    out.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(out)


def generate_engineering_pdf_certificate(req: EngineeringPdfRequest) -> bytes:
    """Run live validation, 4-benchmark suite, thermal curve trace, and TCO to build a 2-page PDF."""
    normalized = normalize_selected_parts(req.selected_parts, prototype_id=req.prototype_id)
    validation = validate_design_build(
        normalized, prototype_id=req.prototype_id, body_style=req.body_style
    )
    bench: TestBenchResult = run_design_test_bench(
        normalized, prototype_id=req.prototype_id, body_style=req.body_style
    )
    by_id = {b.benchmark_id: b for b in bench.benchmarks}
    mixed_wh = float(by_id["indian_mixed_range"].details.get("mixed_wh_per_km", 140.0))
    chemistry: Literal["lfp", "nmc"] = (
        "nmc" if "nmc" in normalized.get("battery_pack", "") else "lfp"
    )
    tco = calculate_ev_tco_and_aging(
        TcoCalculationRequest(
            pack_capacity_kwh=bench.vehicle_specs.pack_capacity_kwh,
            battery_chemistry=chemistry,
            vehicle_efficiency_wh_per_km=min(max(mixed_wh, 75.0), 350.0),
            ev_price_inr_lakhs=bench.bom.estimated_cost_inr_lakhs,
            home_charge_share_pct=req.home_charge_share_pct,
            solar_hours_discount=req.solar_hours_discount,
            monthly_km=req.monthly_km,
        )
    )
    thermal_trace = _sample_thermal_soak_curve(
        normalized, req.prototype_id, validation.proportions.body_style
    )
    timestamp_str = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")

    # =========================================================================
    # PAGE 1: Header, Specs, 4 Indian Benchmarks, 45C Thermal Curve & TCO Summary
    # =========================================================================
    p1 = _PdfPageCanvas()
    p1.rect(0, 762, 595, 80, fill_rgb=(0.06, 0.08, 0.11))
    p1.text(36, 808, "VOLTTWIN EV ENGINEERING TEST CERTIFICATE", size=14, font="F2", rgb=(0.92, 0.94, 0.96))
    p1.text(
        36,
        789,
        f"Build: {req.build_name}   |   Platform: {validation.proportions.body_style.upper()}   |   {timestamp_str}",
        size=9,
        font="F1",
        rgb=(0.64, 0.72, 0.80),
    )
    p1.text(
        36,
        774,
        f"Overall Bench Status: {bench.overall_status}   |   Compatibility: {validation.status} ({validation.bom.installed_parts_count}/24 parts)",
        size=9,
        font="F3",
        rgb=_status_rgb(bench.overall_status),
    )

    # Overall verdict pill top-right
    pill_rgb = _status_rgb(bench.overall_status)
    p1.rect(474, 782, 85, 32, fill_rgb=(0.09, 0.12, 0.16), stroke_rgb=pill_rgb, line_w=1.2)
    p1.text(496, 794, bench.overall_status, size=12, font="F2", rgb=pill_rgb)

    # Section 1: Vehicle Specifications Grid
    y = 736.0
    p1.text(36, y, "1. POWERTRAIN, ARCHITECTURE & MASS ROLLUP", size=10, font="F2", rgb=(0.12, 0.16, 0.22))
    p1.line(36, y - 4, 559, y - 4, rgb=(0.22, 0.45, 0.75), line_w=1.0)
    p1.rect(36, y - 74, 523, 64, fill_rgb=(0.97, 0.98, 0.99), stroke_rgb=(0.82, 0.85, 0.89))

    specs = bench.vehicle_specs
    spec_cells = [
        ("Battery Capacity", f"{specs.pack_capacity_kwh:.1f} kWh ({chemistry.upper()})"),
        ("Bus / DC Charge", f"{specs.nominal_voltage_v:.0f} V / {specs.dc_fast_charge_kw:.0f} kW"),
        ("Motor Output", f"{specs.motor_power_kw:.0f} kW / {specs.motor_torque_nm:.0f} Nm"),
        ("Curb Mass / GC", f"{bench.bom.total_curb_mass_kg:.0f} kg / {specs.ground_clearance_mm} mm"),
        ("BOM Price", f"INR {bench.bom.estimated_cost_inr_lakhs:.2f} Lakhs"),
        ("Mixed Economy", f"{mixed_wh:.1f} Wh/km"),
    ]
    for idx, (lbl, val) in enumerate(spec_cells):
        col = idx % 3
        row = idx // 3
        cx = 46 + col * 174
        cy = y - 24 - row * 28
        p1.text(cx, cy, lbl.upper(), size=7.5, font="F1", rgb=(0.42, 0.48, 0.56))
        p1.text(cx, cy - 11, val, size=9.5, font="F2", rgb=(0.08, 0.10, 0.14))

    # Section 2: 4 Indian Benchmarks Table
    y = 638.0
    p1.text(36, y, "2. INDIAN REAL-WORLD SIMULATION BENCHMARKS", size=10, font="F2", rgb=(0.12, 0.16, 0.22))
    p1.line(36, y - 4, 559, y - 4, rgb=(0.22, 0.45, 0.75), line_w=1.0)

    p1.rect(36, y - 26, 523, 18, fill_rgb=(0.93, 0.95, 0.97), stroke_rgb=(0.82, 0.85, 0.89))
    p1.text(44, y - 20, "BENCHMARK TEST", size=8, font="F2")
    p1.text(245, y - 20, "MEASURED", size=8, font="F2")
    p1.text(335, y - 20, "TARGET", size=8, font="F2")
    p1.text(442, y - 20, "DELTA", size=8, font="F2")
    p1.text(516, y - 20, "STATUS", size=8, font="F2")

    row_y = y - 46
    for bm in bench.benchmarks:
        p1.rect(36, row_y, 523, 20, fill_rgb=(1.0, 1.0, 1.0), stroke_rgb=(0.86, 0.89, 0.92), line_w=0.5)
        p1.text(44, row_y + 7, bm.name[:34], size=8.2, font="F1")
        p1.text(245, row_y + 7, f"{bm.measured_value} {bm.unit}", size=8.5, font="F3")
        p1.text(335, row_y + 7, bm.target_label[:18], size=7.8, font="F1", rgb=(0.35, 0.40, 0.46))
        p1.text(442, row_y + 7, f"{bm.delta_value:+.1f} {bm.unit}", size=8.2, font="F3")
        p1.text(518, row_y + 7, bm.status, size=8.5, font="F2", rgb=_status_rgb(bm.status))
        row_y -= 21

    # Section 3: 45 deg C Thermal Soak Vector Curve
    y = 510.0
    p1.text(36, y, "3. 45 DEG C SUMMER THERMAL SOAK CURVE (0-45S HIGHWAY LOAD)", size=10, font="F2")
    p1.line(36, y - 4, 559, y - 4, rgb=(0.22, 0.45, 0.75), line_w=1.0)

    chart_x, chart_y, chart_w, chart_h = 36.0, y - 135.0, 325.0, 120.0
    p1.rect(chart_x, chart_y, chart_w, chart_h, fill_rgb=(0.98, 0.99, 1.0), stroke_rgb=(0.82, 0.85, 0.89))

    temps_all = [t for _, pack_t, inv_t in thermal_trace for t in (pack_t, inv_t)]
    min_t = max(35.0, min(temps_all) - 2.0)
    max_t = max(max(temps_all) + 4.0, min_t + 10.0)
    pad_l, pad_r, pad_t, pad_b = 34.0, 12.0, 14.0, 20.0
    pw = chart_w - pad_l - pad_r
    ph = chart_h - pad_t - pad_b

    for tick in [min_t, (min_t + max_t) * 0.5, max_t]:
        gy = chart_y + pad_b + ((tick - min_t) / (max_t - min_t)) * ph
        p1.line(chart_x + pad_l, gy, chart_x + chart_w - pad_r, gy, rgb=(0.90, 0.92, 0.94), line_w=0.5)
        p1.text(chart_x + 5, gy - 2, f"{tick:.0f}C", size=7.2, font="F3", rgb=(0.45, 0.50, 0.56))

    pack_pts = [
        (
            chart_x + pad_l + (sec / 45.0) * pw,
            chart_y + pad_b + ((pack_t - min_t) / (max_t - min_t)) * ph,
        )
        for sec, pack_t, _ in thermal_trace
    ]
    inv_pts = [
        (
            chart_x + pad_l + (sec / 45.0) * pw,
            chart_y + pad_b + ((inv_t - min_t) / (max_t - min_t)) * ph,
        )
        for sec, _, inv_t in thermal_trace
    ]
    p1.polyline(inv_pts, rgb=(0.85, 0.52, 0.05), line_w=1.4)
    p1.polyline(pack_pts, rgb=(0.12, 0.52, 0.82), line_w=1.8)
    p1.text(chart_x + pad_l, chart_y + 6, "0s", size=7.2, font="F3", rgb=(0.45, 0.50, 0.56))
    p1.text(chart_x + chart_w - 28, chart_y + 6, "45s", size=7.2, font="F3", rgb=(0.45, 0.50, 0.56))
    p1.text(chart_x + pad_l + 6, chart_y + chart_h - 11, "Blue: Peak Pack C   |   Amber: Inverter C", size=7.3, font="F1", rgb=(0.30, 0.36, 0.44))

    # Thermal summary box to right of chart
    therm_bm = by_id["summer_thermal_soak"]
    therm_det = therm_bm.details
    p1.rect(372, chart_y, 187, chart_h, fill_rgb=(0.97, 0.98, 0.99), stroke_rgb=(0.82, 0.85, 0.89))
    p1.text(382, chart_y + 102, "THERMAL SOAK SUMMARY", size=8.5, font="F2")
    therm_lines = [
        f"Peak Battery: {therm_bm.measured_value:.1f} deg C",
        f"Ambient Soak: 45.0 deg C",
        f"Pack Delta-T: +{float(therm_det.get('delta_t_c', 0.0)):.1f} deg C",
        f"Cell Spread: {float(therm_det.get('cell_delta_c', 0.0)):.2f} deg C",
        f"Peak Inverter: {float(therm_det.get('peak_inverter_temp_c', 0.0)):.1f} deg C",
        f"Result Tier: {therm_bm.status}",
    ]
    for idx, line_txt in enumerate(therm_lines):
        p1.text(382, chart_y + 84 - idx * 14, line_txt, size=8.2, font="F3", rgb=(0.14, 0.18, 0.24))

    # Section 4: Ownership Economics & 5-Year Aging Summary
    y = 344.0
    p1.text(36, y, "4. INDIAN OWNERSHIP ECONOMICS (TCO) & 5-YEAR BATTERY AGING", size=10, font="F2")
    p1.line(36, y - 4, 559, y - 4, rgb=(0.22, 0.45, 0.75), line_w=1.0)
    p1.rect(36, y - 92, 523, 82, fill_rgb=(0.97, 0.98, 0.99), stroke_rgb=(0.82, 0.85, 0.89))

    tco_cells = [
        ("EV vs Petrol Run Cost", f"INR {tco.ev_running_cost_inr_per_km:.2f}/km vs INR {tco.petrol_running_cost_inr_per_km:.2f}/km"),
        ("Full Charge (Home / DC)", f"INR {tco.cost_per_full_charge_home_inr:.0f} / INR {tco.cost_per_full_charge_dc_inr:.0f}"),
        ("5-Yr Gross Savings", f"INR {tco.five_year_total_savings_inr / 100_000:.2f} Lakhs ({tco.five_year_km:,} km)"),
        ("Net CO2 Avoided (5 Yr)", f"{tco.net_co2_avoided_kg_5yr:,.0f} kg (Tailpipe {tco.tailpipe_co2_avoided_kg_5yr:,.0f} kg)"),
        ("Year-5 Battery SoH", f"{tco.year_5_soh_pct:.2f}% (+{tco.warranty_headroom_pct:.1f}% > 70%)"),
        ("Year-5 Effective Range", f"{tco.soh_curve[-1].effective_range_km:.1f} km real-world"),
    ]
    for idx, (lbl, val) in enumerate(tco_cells):
        col = idx % 2
        row = idx // 2
        cx = 48 + col * 260
        cy = y - 24 - row * 24
        p1.text(cx, cy, f"{lbl}:", size=8.0, font="F2", rgb=(0.35, 0.41, 0.48))
        p1.text(cx + 106, cy, val, size=8.2, font="F3", rgb=(0.08, 0.10, 0.14))

    p1.text(
        36,
        34,
        "Page 1 of 2   |   VoltTwin Digital Twin Simulator   |   Deterministic Physics & BOM Audit",
        size=8.0,
        font="F1",
        rgb=(0.45, 0.50, 0.56),
    )

    # =========================================================================
    # PAGE 2: Full 24-Part Bill of Materials Certificate Table
    # =========================================================================
    p2 = _PdfPageCanvas()
    p2.rect(0, 782, 595, 60, fill_rgb=(0.06, 0.08, 0.11))
    p2.text(36, 816, "24-PART BILL OF MATERIALS SPECIFICATION SCHEDULE", size=13, font="F2", rgb=(0.92, 0.94, 0.96))
    p2.text(
        36,
        797,
        f"Build: {req.build_name}   |   Installed: {validation.bom.installed_parts_count}/24   |   Curb Mass: {bench.bom.total_curb_mass_kg:.0f} kg   |   Price: INR {bench.bom.estimated_cost_inr_lakhs:.2f} L",
        size=8.5,
        font="F1",
        rgb=(0.64, 0.72, 0.80),
    )

    ty = 752.0
    p2.rect(36, ty, 523, 20, fill_rgb=(0.92, 0.94, 0.97), stroke_rgb=(0.80, 0.84, 0.88))
    p2.text(42, ty + 6, "#", size=7.8, font="F2")
    p2.text(62, ty + 6, "CATEGORY", size=7.8, font="F2")
    p2.text(146, ty + 6, "COMPONENT", size=7.8, font="F2")
    p2.text(266, ty + 6, "INSTALLED OPTION", size=7.8, font="F2")
    p2.text(416, ty + 6, "THERMAL", size=7.8, font="F2")
    p2.text(492, ty + 6, "MASS", size=7.8, font="F2")
    p2.text(528, ty + 6, "INR L", size=7.8, font="F2")

    cur_y = ty - 22.0
    for idx, part in enumerate(DESIGN_PARTS_CATALOG, start=1):
        spec_id = normalized.get(part.part_id, part.default_spec)
        opt = resolve_part_option(part.part_id, spec_id)
        bg = (0.99, 0.99, 1.0) if idx % 2 == 1 else (0.96, 0.97, 0.98)
        p2.rect(36, cur_y, 523, 22, fill_rgb=bg, stroke_rgb=(0.88, 0.90, 0.93), line_w=0.4)
        p2.text(42, cur_y + 7, f"{idx:02d}", size=7.6, font="F3", rgb=(0.45, 0.50, 0.56))
        p2.text(62, cur_y + 7, part.category_label[:15], size=7.3, font="F1", rgb=(0.32, 0.38, 0.45))
        p2.text(146, cur_y + 7, part.name[:22], size=7.7, font="F2")
        p2.text(266, cur_y + 7, opt.label[:27], size=7.7, font="F1")
        p2.text(416, cur_y + 7, opt.thermal_rating[:14], size=7.2, font="F3")
        p2.text(492, cur_y + 7, f"{opt.mass_kg:.0f}kg", size=7.6, font="F3")
        p2.text(528, cur_y + 7, f"{opt.cost_inr_lakhs:.2f}", size=7.6, font="F3")
        cur_y -= 23.0

    # Summary totals footer row
    p2.rect(36, cur_y - 4, 523, 24, fill_rgb=(0.93, 0.95, 0.98), stroke_rgb=(0.22, 0.45, 0.75), line_w=0.9)
    p2.text(42, cur_y + 4, "TOTAL VEHICLE ROLLUP (INCLUDING BASE CHASSIS + BODY ARCHITECTURE)", size=8.0, font="F2")
    p2.text(482, cur_y + 4, f"{bench.bom.total_curb_mass_kg:.0f} kg", size=8.2, font="F3")
    p2.text(522, cur_y + 4, f"{bench.bom.estimated_cost_inr_lakhs:.2f}L", size=8.2, font="F3")

    p2.text(
        36,
        34,
        "Page 2 of 2   |   VoltTwin Digital Twin Simulator   |   Signed Off Engineering BOM Record",
        size=8.0,
        font="F1",
        rgb=(0.45, 0.50, 0.56),
    )

    return _assemble_pdf([p1.stream_bytes(), p2.stream_bytes()])
