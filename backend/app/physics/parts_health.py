from dataclasses import dataclass
from typing import Literal

import numpy as np

from app.physics.battery import BatteryPack, FaultFlags
from app.physics.drivetrain import DrivetrainStepResult
from app.physics.environment import (
    EnvironmentConfig,
    ROAD_SURFACES,
    compute_effective_friction_mu,
    compute_effective_wind_mps,
    compute_hvac_power_w,
    compute_moist_air_density,
)
from app.physics.profiles import BatteryChemistry, CELSIUS_TO_KELVIN_OFFSET

PartId = Literal[
    "battery_pack",
    "bms_controller",
    "obc_charger",
    "traction_inverter",
    "dcdc_converter",
    "hv_busbar_harness",
    "pmsm_motor",
    "cooling_loop",
    "hvac_heat_pump",
    "brake_system",
    "suspension_struts",
    "tyres_hubs",
]

ExtendedPartId = Literal[
    "ccs2_charge_port",
    "reduction_gearbox",
    "vcu_controller",
    "hv_pdu_junction",
    "aux_12v_battery",
    "radiator_fan_module",
    "battery_thermal_plate",
    "abs_esp_module",
    "body_safety_cage",
    "underbody_skid_plate",
    "eps_steering_rack",
    "adas_tcu_suite",
]

AnyDesignPartId = Literal[
    "battery_pack",
    "bms_controller",
    "obc_charger",
    "ccs2_charge_port",
    "aux_12v_battery",
    "traction_inverter",
    "dcdc_converter",
    "hv_busbar_harness",
    "hv_pdu_junction",
    "vcu_controller",
    "adas_tcu_suite",
    "pmsm_motor",
    "reduction_gearbox",
    "cooling_loop",
    "hvac_heat_pump",
    "radiator_fan_module",
    "battery_thermal_plate",
    "brake_system",
    "abs_esp_module",
    "suspension_struts",
    "tyres_hubs",
    "eps_steering_rack",
    "body_safety_cage",
    "underbody_skid_plate",
]

SubsystemGroup = Literal[
    "Energy Storage",
    "Power Electronics",
    "Drivetrain & Thermal",
    "Chassis & Friction",
]

PartStatus = Literal["NOMINAL", "ELEVATED", "DEGRADED", "CRITICAL"]


@dataclass(frozen=True, slots=True)
class PartSpecOption:
    spec_id: str
    label: str
    summary: str
    efficiency_delta: float = 0.0
    thermal_cap_mult: float = 1.0
    wear_rate_mult: float = 1.0
    crr_mult: float = 1.0
    grip_mult: float = 1.0
    cooling_mult: float = 1.0
    esr_mult: float = 1.0
    hvac_cop: float = 2.6
    mass_delta_kg: float = 0.0
    cost_delta_usd: float = 0.0


@dataclass(frozen=True, slots=True)
class PartDefinition:
    part_id: PartId
    name: str
    subsystem: SubsystemGroup
    default_spec: str
    dtc_alert: str
    fault_label: str
    fault_detail: str
    weight: float
    max_safe_temp_c: float
    specs: tuple[PartSpecOption, ...]


PART_DEFINITIONS: tuple[PartDefinition, ...] = (
    PartDefinition(
        part_id="battery_pack",
        name="HV Skateboard Battery Pack",
        subsystem="Energy Storage",
        default_spec="lfp_prism",
        dtc_alert="P0A7F Battery Pack Deterioration",
        fault_label="Cell Imbalance / Hot Cell (MOD-04)",
        fault_detail="3.0x internal ESR spike on Module 04 accelerating capacity fade",
        weight=0.18,
        max_safe_temp_c=52.0,
        specs=(
            PartSpecOption("lfp_prism", "LFP Prismatic Pack", "High cycle life LFP prismatic cells", cost_delta_usd=0.0),
            PartSpecOption(
                "nmc_high_density",
                "NMC-811 High-Density Pack",
                "-85 kg pack weight, -14% ESR, +35% high-temp degradation rate",
                wear_rate_mult=1.35,
                esr_mult=0.86,
                mass_delta_kg=-85.0,
                cost_delta_usd=2100.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="bms_controller",
        name="Battery Management System (BMS)",
        subsystem="Energy Storage",
        default_spec="bms_passive",
        dtc_alert="U0111 BMS Cell Balancing & Contactor Fault",
        fault_label="Balancing & Contactor Fault",
        fault_detail="Cell balancing stall and accelerated contactor contact erosion",
        weight=0.07,
        max_safe_temp_c=68.0,
        specs=(
            PartSpecOption("bms_passive", "Gen-3 Passive BMS", "100 mA passive resistive balancing"),
            PartSpecOption(
                "bms_active_bilateral",
                "Active Bidirectional BMS",
                "2.0 A active redistribution and -35% contactor wear",
                wear_rate_mult=0.65,
                thermal_cap_mult=1.2,
                cost_delta_usd=340.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="obc_charger",
        name="On-Board Charger (OBC)",
        subsystem="Energy Storage",
        default_spec="obc_7kw_si",
        dtc_alert="P0D22 OBC Rectifier Thermal Fault",
        fault_label="Rectifier Leakage & Thermal Soak",
        fault_detail="AC/DC bridge leakage current increasing standby heating",
        weight=0.05,
        max_safe_temp_c=72.0,
        specs=(
            PartSpecOption("obc_7kw_si", "7.2 kW Si On-Board Charger", "Standard silicon AC/DC bridge"),
            PartSpecOption(
                "obc_11kw_sic",
                "11 kW Bi-Dir SiC Charger",
                "+30% thermal headroom and lower rectification losses",
                thermal_cap_mult=1.3,
                wear_rate_mult=0.72,
                cost_delta_usd=480.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="traction_inverter",
        name="Traction Inverter",
        subsystem="Power Electronics",
        default_spec="igbt_standard",
        dtc_alert="P0A78 Inverter Junction Overtemp",
        fault_label="Gate Driver Derate / Junction Overheat",
        fault_detail="-8% switching efficiency and rapid junction temperature rise",
        weight=0.12,
        max_safe_temp_c=95.0,
        specs=(
            PartSpecOption("igbt_standard", "Silicon IGBT Bridge", "Standard automotive IGBT traction inverter"),
            PartSpecOption(
                "sic_performance",
                "SiC MOSFET Performance",
                "+4.0% switching efficiency, +35% thermal headroom, lower junction temp",
                efficiency_delta=0.04,
                thermal_cap_mult=1.35,
                wear_rate_mult=0.68,
                cost_delta_usd=950.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="dcdc_converter",
        name="HV-to-12V DC-DC Converter",
        subsystem="Power Electronics",
        default_spec="dcdc_air_2kw",
        dtc_alert="P0A94 DC/DC Converter Performance",
        fault_label="12V Bus Droop & Buck Overtemp",
        fault_detail="Transformer core saturation and 12V bus sag under HVAC load",
        weight=0.06,
        max_safe_temp_c=78.0,
        specs=(
            PartSpecOption("dcdc_air_2kw", "2.2 kW Air-Cooled DC-DC", "Standard air-cooled converter"),
            PartSpecOption(
                "dcdc_liquid_3kw",
                "3.0 kW Liquid-Cooled DC-DC",
                "+2.5% conversion efficiency and active liquid cooling",
                efficiency_delta=0.025,
                cooling_mult=1.35,
                wear_rate_mult=0.70,
                cost_delta_usd=280.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="hv_busbar_harness",
        name="HV Orange Busbar Harness",
        subsystem="Power Electronics",
        default_spec="cu_busbar_std",
        dtc_alert="P0AA6 HV Isolation / Busbar Joint Overtemp",
        fault_label="High-Resistance Busbar Splice",
        fault_detail="3.5x splice resistance producing severe I^2R heating",
        weight=0.06,
        max_safe_temp_c=75.0,
        specs=(
            PartSpecOption("cu_busbar_std", "50 mm2 Cu Busbar", "Standard copper HV busbar harness"),
            PartSpecOption(
                "cu_busbar_laminated",
                "70 mm2 Laminated Busbar",
                "-30% ohmic resistance and superior thermal dissipation",
                esr_mult=0.70,
                thermal_cap_mult=1.25,
                cost_delta_usd=220.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="pmsm_motor",
        name="PMSM Stator & Gearbox",
        subsystem="Drivetrain & Thermal",
        default_spec="pmsm_ipm_std",
        dtc_alert="P0A2F PMSM Stator Overtemp / Bearing Wear",
        fault_label="Stator Phase Drag & Bearing Wear",
        fault_detail="-6% electromagnetic efficiency and elevated shaft vibration",
        weight=0.12,
        max_safe_temp_c=110.0,
        specs=(
            PartSpecOption("pmsm_ipm_std", "IPM Water-Jacket PMSM", "Standard internal permanent-magnet drive"),
            PartSpecOption(
                "pmsm_hairpin_oil",
                "Oil-Cooled Hairpin PMSM",
                "+2.5% motor efficiency and improved stator heat rejection",
                efficiency_delta=0.025,
                cooling_mult=1.35,
                wear_rate_mult=0.75,
                cost_delta_usd=890.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="cooling_loop",
        name="Thermal Cooling Loop & Chiller",
        subsystem="Drivetrain & Thermal",
        default_spec="dual_loop_liquid",
        dtc_alert="P2681 Coolant Pump Flow Reduction",
        fault_label="Coolant Pump Failure",
        fault_detail="Pump seizure cuts active liquid flow by 85%",
        weight=0.10,
        max_safe_temp_c=52.0,
        specs=(
            PartSpecOption("dual_loop_liquid", "Dual-Loop Liquid Chiller", "Active 16 L/min liquid pump & chiller"),
            PartSpecOption(
                "single_circuit_liquid",
                "Single-Circuit Liquid Chiller",
                "Shared 11 L/min liquid chiller (-22% thermal rejection vs dual-loop)",
                cooling_mult=0.78,
                wear_rate_mult=1.10,
                cost_delta_usd=-220.0,
            ),
            PartSpecOption(
                "air_cooled",
                "Passive Air Cooling Only",
                "-24 kg mass saving, 28% thermal rejection capacity",
                cooling_mult=0.28,
                wear_rate_mult=1.25,
                mass_delta_kg=-24.0,
                cost_delta_usd=-550.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="hvac_heat_pump",
        name="Cabin HVAC Heat Pump",
        subsystem="Drivetrain & Thermal",
        default_spec="heat_pump_r1234yf",
        dtc_alert="P0E32 HVAC Compressor / Valve Fault",
        fault_label="Compressor Stall / COP Collapse",
        fault_detail="COP degrades to 0.85 forcing high electrical auxiliary draw",
        weight=0.06,
        max_safe_temp_c=72.0,
        specs=(
            PartSpecOption("heat_pump_r1234yf", "R1234yf Heat Pump (COP 2.8)", "Reversible vapor-compression cabin loop", hvac_cop=2.8),
            PartSpecOption(
                "ptc_resistive_heater",
                "HV PTC Resistive Heater (COP 1.0)",
                "Direct resistive thermal core with higher battery energy draw",
                hvac_cop=1.0,
                wear_rate_mult=1.15,
                cost_delta_usd=-380.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="brake_system",
        name="Regen + Hydraulic Brakes",
        subsystem="Chassis & Friction",
        default_spec="cast_iron",
        dtc_alert="C1234 Friction Brake Overheat",
        fault_label="Hydraulic Caliper Drag / Fade",
        fault_detail="280 N parasitic brake drag and rapid rotor heating",
        weight=0.06,
        max_safe_temp_c=190.0,
        specs=(
            PartSpecOption("cast_iron", "Cast-Iron Vented Discs", "Standard vented cast-iron discs & 12 mm pads"),
            PartSpecOption(
                "front_disc_rear_drum",
                "Front Disc / Rear Drum",
                "Ventilated front discs with sealed rear drums (-20% thermal capacity)",
                thermal_cap_mult=0.80,
                wear_rate_mult=1.20,
                cost_delta_usd=-180.0,
            ),
            PartSpecOption(
                "carbon_ceramic",
                "Carbon-Ceramic Rotors",
                "+45% thermal capacity, -12 kg unsprung mass, -50% pad wear",
                thermal_cap_mult=1.45,
                wear_rate_mult=0.50,
                mass_delta_kg=-12.0,
                cost_delta_usd=1800.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="suspension_struts",
        name="MacPherson / Multi-Link Struts",
        subsystem="Chassis & Friction",
        default_spec="twin_tube_std",
        dtc_alert="C0575 Suspension Damper Fatigue Fault",
        fault_label="Damper Seal Leak & Cavitation",
        fault_detail="2.5x cumulative shock fatigue under rough surface excitation",
        weight=0.06,
        max_safe_temp_c=68.0,
        specs=(
            PartSpecOption("twin_tube_std", "Twin-Tube Hydraulic Struts", "Standard SUV passive coilover struts"),
            PartSpecOption(
                "adaptive_monotube",
                "Adaptive Monotube Dampers",
                "-35% rough-road fatigue rate and +20% thermal damping capacity",
                wear_rate_mult=0.65,
                thermal_cap_mult=1.20,
                cost_delta_usd=650.0,
            ),
        ),
    ),
    PartDefinition(
        part_id="tyres_hubs",
        name="Tyres & Wheel Hubs",
        subsystem="Chassis & Friction",
        default_spec="eco_low_crr",
        dtc_alert="C0077 Tyre Grip / Pressure Warning",
        fault_label="Under-Inflation & Slip Fault",
        fault_detail="+45% rolling resistance and -25% peak surface friction",
        weight=0.06,
        max_safe_temp_c=72.0,
        specs=(
            PartSpecOption("eco_low_crr", "Eco Low-Crr 215/60 R17", "Lowest rolling drag (Crr 0.92x, Grip 0.95x)", crr_mult=0.92, grip_mult=0.95),
            PartSpecOption(
                "all_terrain_grip",
                "All-Terrain High-Grip",
                "+15% peak wet/loose grip, +18% rolling drag",
                crr_mult=1.18,
                grip_mult=1.15,
                wear_rate_mult=1.15,
                cost_delta_usd=420.0,
            ),
        ),
    ),
)

PART_DEF_MAP: dict[PartId, PartDefinition] = {part.part_id: part for part in PART_DEFINITIONS}


class PartDesignCatalog:
    """Catalog and physics parameter resolver for swappable EV hardware architectures."""

    @staticmethod
    def list_catalog() -> list[dict[str, object]]:
        return [
            {
                "part_id": part.part_id,
                "name": part.name,
                "subsystem": part.subsystem,
                "default_spec": part.default_spec,
                "dtc_alert": part.dtc_alert,
                "fault_label": part.fault_label,
                "fault_detail": part.fault_detail,
                "specs": [
                    {
                        "spec_id": spec.spec_id,
                        "label": spec.label,
                        "summary": spec.summary,
                        "mass_delta_kg": spec.mass_delta_kg,
                        "cost_delta_usd": spec.cost_delta_usd,
                        "efficiency_delta_pct": round(spec.efficiency_delta * 100.0, 2),
                    }
                    for spec in part.specs
                ],
            }
            for part in PART_DEFINITIONS
        ]

    @staticmethod
    def resolve_spec(part_id: PartId, spec_id: str) -> PartSpecOption:
        part_def = PART_DEF_MAP[part_id]
        for spec in part_def.specs:
            if spec.spec_id == spec_id:
                return spec
        return part_def.specs[0]

    @staticmethod
    def is_valid_spec(part_id: PartId, spec_id: str) -> bool:
        part_def = PART_DEF_MAP.get(part_id)
        if part_def is None:
            return False
        return any(s.spec_id == spec_id for s in part_def.specs)


def _classify_status(health_pct: float, stress_pct: float, fault_active: bool) -> PartStatus:
    if fault_active and (health_pct < 75.0 or stress_pct >= 72.0):
        return "CRITICAL"
    if health_pct < 60.0 or stress_pct >= 85.0:
        return "CRITICAL"
    if fault_active or health_pct < 80.0 or stress_pct >= 65.0:
        return "DEGRADED"
    if health_pct < 92.0 or stress_pct >= 40.0:
        return "ELEVATED"
    return "NOMINAL"


@dataclass(frozen=True, slots=True)
class _ExtendedPartThreshold:
    """Engineering thermal limit, DTC code, and baseline efficiency for an extended 24-part module."""

    max_safe_temp_c: float
    dtc_code: str
    default_eff_pct: float


_EXT_PART_THRESHOLDS: dict[str, _ExtendedPartThreshold] = {
    "ccs2_charge_port": _ExtendedPartThreshold(80.0, "P0CF3 Charge Inlet Pin Overtemp", 98.8),
    "reduction_gearbox": _ExtendedPartThreshold(118.0, "P0711 Gearbox ATF Overheat / Gear Wear", 97.4),
    "vcu_controller": _ExtendedPartThreshold(82.0, "U0100 VCU Thermal / Compute Overload", 99.5),
    "hv_pdu_junction": _ExtendedPartThreshold(95.0, "P0AA6 HV PDU Contactor Thermal / Iso Risk", 99.3),
    "aux_12v_battery": _ExtendedPartThreshold(58.0, "P0562 12V Aux Battery Undervoltage / Sulfation", 96.5),
    "radiator_fan_module": _ExtendedPartThreshold(98.0, "P0480 Condenser Fan Overduty / Restriction", 89.5),
    "battery_thermal_plate": _ExtendedPartThreshold(68.0, "P0A9A Cold Plate Thermal Resistance / Flow Fault", 96.0),
    "abs_esp_module": _ExtendedPartThreshold(110.0, "C0035 ABS/ESP Hydraulic Valve & Slip Intervention", 98.2),
    "body_safety_cage": _ExtendedPartThreshold(88.0, "C1095 BIW Structural Fatigue / Peak Torsional Load", 100.0),
    "underbody_skid_plate": _ExtendedPartThreshold(95.0, "P0AC0 Underbody Shield High-G Belly Impact", 99.6),
    "eps_steering_rack": _ExtendedPartThreshold(105.0, "C0545 EPS Rack Motor Thermal / Assist Overload", 94.5),
    "adas_tcu_suite": _ExtendedPartThreshold(82.0, "U0401 ADAS Radar / Camera Thermal Derate", 95.8),
}

_LEGACY_TO_EXT_SUBSYSTEM: dict[PartId, tuple[str, ...]] = {
    "battery_pack": ("ccs2_charge_port",),
    "bms_controller": ("ccs2_charge_port",),
    "obc_charger": ("ccs2_charge_port",),
    "pmsm_motor": ("reduction_gearbox",),
    "traction_inverter": ("reduction_gearbox", "hv_pdu_junction"),
    "hv_busbar_harness": ("hv_pdu_junction",),
    "dcdc_converter": ("aux_12v_battery", "vcu_controller"),
    "cooling_loop": ("radiator_fan_module", "battery_thermal_plate"),
    "hvac_heat_pump": ("radiator_fan_module",),
    "brake_system": ("abs_esp_module",),
    "tyres_hubs": ("abs_esp_module", "eps_steering_rack"),
    "suspension_struts": ("eps_steering_rack", "body_safety_cage", "underbody_skid_plate", "adas_tcu_suite"),
}


@dataclass(frozen=True, slots=True)
class SubsystemModifiers:
    """Physical performance modifiers derived from active part specs, faults, and environment."""

    motor_eff_delta: float
    inverter_eff_delta: float
    cooling_mult: float
    pack_esr_mult: float
    crr_mult: float
    grip_mult: float
    hvac_power_w: float
    mass_delta_kg: float
    extra_drag_force_n: float
    has_active_chiller: bool
    battery_chemistry: BatteryChemistry


class PartsHealthManager:
    """Tracks coupled thermal, efficiency, wear, faults, and DTC alerts for all 12 EV components."""

    def __init__(self, ambient_temp_c: float = 25.0) -> None:
        self._specs: dict[PartId, str] = {p.part_id: p.default_spec for p in PART_DEFINITIONS}
        self._faults: dict[PartId, bool] = {p.part_id: False for p in PART_DEFINITIONS}
        self._temps_c: dict[PartId, float] = {p.part_id: ambient_temp_c for p in PART_DEFINITIONS}
        self._health_pct: dict[PartId, float] = {p.part_id: 100.0 for p in PART_DEFINITIONS}
        self._stress_pct: dict[PartId, float] = {p.part_id: 2.0 for p in PART_DEFINITIONS}
        self._wear_rate: dict[PartId, float] = {p.part_id: 0.0 for p in PART_DEFINITIONS}
        self._eff_pct: dict[PartId, float] = {p.part_id: 96.0 for p in PART_DEFINITIONS}
        self._metrics: dict[PartId, dict[str, float]] = {}

        self._contactor_wear_pct = 0.0
        self._inverter_cycles = 0.0
        self._pad_thickness_mm = 12.0
        self._tread_mm = 8.0
        self._damper_fatigue = 0.0
        self._prev_inverter_temp = ambient_temp_c
        self._aux_12v_soc_pct = 96.5
        self._gearbox_oil_c = ambient_temp_c
        self._ext_specs: dict[str, str] = {
            "ccs2_charge_port": "ccs2_65kw",
            "reduction_gearbox": "gearbox_std_helical",
            "vcu_controller": "vcu_standard_modes",
            "hv_pdu_junction": "pdu_std_pyro",
            "aux_12v_battery": "aux_12v_agm",
            "radiator_fan_module": "fan_variable_brushless",
            "battery_thermal_plate": "plate_dual_channel",
            "abs_esp_module": "esp_standard",
            "body_safety_cage": "cage_uhts_5star_bncap",
            "underbody_skid_plate": "skid_composite_impact",
            "eps_steering_rack": "eps_city_light",
            "adas_tcu_suite": "safety_6airbags_tcu",
        }
        self._ext_temps_c: dict[str, float] = {}
        self._ext_health_pct: dict[str, float] = {}
        self._ext_stress_pct: dict[str, float] = {}
        self._ext_wear_rate: dict[str, float] = {}
        self._ext_eff_pct: dict[str, float] = {}
        self._ext_dtc_codes: dict[str, list[str]] = {}
        self._ext_metrics: dict[str, dict[str, float]] = {}
        self._populate_initial_metrics(ambient_temp_c)

    @staticmethod
    def _initial_ext_metrics_map(t_amb: float) -> dict[str, dict[str, float]]:
        return {
            "ccs2_charge_port": {"pin_temp_c": round(t_amb, 2), "port_current_a": 0.0, "thermal_derate_pct": 0.0, "contact_loss_w": 0.0, "contact_res_mohm": 0.44},
            "reduction_gearbox": {"oil_temp_c": round(t_amb, 2), "gear_mesh_torque_nm": 0.0, "ratio": 8.9, "gear_loss_kw": 0.0, "bearing_load_pct": 4.0},
            "vcu_controller": {"cpu_load_pct": 31.0, "can_bus_load_pct": 24.0, "loop_rate_hz": 20.0, "soc_margin_c": round(82.0 - (t_amb + 6.0), 1)},
            "hv_pdu_junction": {"contactor_temp_c": round(t_amb + 1.5, 2), "bus_current_a": 0.0, "insulation_mohm": 495.0, "contact_drop_mv": 0.0, "pdu_loss_w": 6.0},
            "aux_12v_battery": {"aux_12v_soc_pct": 96.5, "terminal_v": 13.7, "ripple_mv": 18.0, "crank_reserve_pct": 96.5, "esr_mohm": 5.2},
            "radiator_fan_module": {"fan_duty_pct": 25.0, "airflow_cfm": 380.0, "motor_power_w": 36.0, "condenser_dp_pa": 115.0},
            "battery_thermal_plate": {"plate_temp_c": round(t_amb, 2), "heat_rejected_kw": 0.0, "thermal_res_ckw": 0.012, "cell_delta_c": 0.0},
            "abs_esp_module": {"slip_intervention_pct": 0.0, "regen_blend_ratio": 1.0, "hydraulic_bar": 0.0, "hcu_valve_duty_pct": 0.0},
            "body_safety_cage": {"chassis_stress_mpa": 18.5, "torsional_load_pct": 6.0, "peak_g": 1.0, "fatigue_index": 0.0},
            "underbody_skid_plate": {"impact_load_g": 1.0, "shield_temp_c": round(t_amb, 2), "clearance_margin_pct": 96.0, "absorbed_energy_j": 0.0},
            "eps_steering_rack": {"eps_load_a": 2.4, "steering_assist_pct": 35.0, "rack_temp_c": round(t_amb + 1.0, 2), "assist_torque_nm": 4.2},
            "adas_tcu_suite": {"adas_power_w": 18.0, "radar_temp_c": round(t_amb + 4.0, 2), "packet_rate_hz": 20.0, "sensor_snr_db": 26.0},
        }

    def _populate_initial_metrics(self, t_amb: float) -> None:
        self._eff_pct = {
            "battery_pack": 97.5,
            "bms_controller": 99.2,
            "obc_charger": 94.5,
            "traction_inverter": 93.8,
            "dcdc_converter": 93.5,
            "hv_busbar_harness": 99.4,
            "pmsm_motor": 91.5,
            "cooling_loop": 95.0,
            "hvac_heat_pump": 92.0,
            "brake_system": 96.0,
            "suspension_struts": 97.0,
            "tyres_hubs": 96.5,
        }
        self._metrics = {
            "battery_pack": {"soh_pct": 100.0, "mean_esr_mohm": 11.5, "cell_delta_c": 0.0, "c_rate": 0.0},
            "bms_controller": {"contactor_wear_pct": 0.0, "balance_delta_mv": 4.0, "bus_load_pct": 22.0, "pcb_temp_c": round(t_amb, 2)},
            "obc_charger": {"port_temp_c": round(t_amb, 2), "rectifier_temp_c": round(t_amb, 2), "standby_draw_w": 14.0, "insulation_mohm": 457.0},
            "traction_inverter": {"junction_temp_c": round(t_amb, 2), "switching_loss_kw": 0.045, "thermal_cycles": 0.0},
            "dcdc_converter": {"lv_load_w": 650.0, "transformer_temp_c": round(t_amb, 2), "bus_voltage_12v": 13.7},
            "hv_busbar_harness": {"busbar_temp_c": round(t_amb, 2), "ohmic_loss_w": 0.0, "current_load_a": 0.0, "insulation_pct": 100.0},
            "pmsm_motor": {"stator_temp_c": round(t_amb, 2), "vibration_g": 0.05, "shaft_rpm": 0.0},
            "cooling_loop": {"flow_l_min": 16.0, "coolant_temp_c": round(min(t_amb, 32.0), 2), "heat_rejected_kw": 0.0, "pump_duty_pct": 25.0},
            "hvac_heat_pump": {"aux_draw_kw": 0.0, "compressor_temp_c": round(t_amb, 2), "cop_ratio": 2.8, "humidity_load_pct": 45.0},
            "brake_system": {"disc_temp_c": round(t_amb, 2), "pad_thickness_mm": 12.0, "hydraulic_blend_pct": 0.0, "friction_kw": 0.0},
            "suspension_struts": {"damper_temp_c": round(t_amb, 2), "fatigue_index": 0.0, "vertical_load_g": 1.0, "road_roughness": 0.12},
            "tyres_hubs": {"tire_temp_c": round(t_amb, 2), "tread_mm": 8.0, "effective_mu": 0.87, "rolling_loss_kw": 0.0},
        }
        self._ext_temps_c = {
            "ccs2_charge_port": round(t_amb, 2),
            "reduction_gearbox": round(t_amb, 2),
            "vcu_controller": round(t_amb + 6.0, 2),
            "hv_pdu_junction": round(t_amb + 1.5, 2),
            "aux_12v_battery": round(t_amb, 2),
            "radiator_fan_module": round(t_amb, 2),
            "battery_thermal_plate": round(t_amb, 2),
            "abs_esp_module": round(t_amb + 2.0, 2),
            "body_safety_cage": round(t_amb, 2),
            "underbody_skid_plate": round(t_amb, 2),
            "eps_steering_rack": round(t_amb + 1.0, 2),
            "adas_tcu_suite": round(t_amb + 4.0, 2),
        }
        self._ext_health_pct = {k: 100.0 for k in self._ext_temps_c}
        self._ext_stress_pct = {k: 4.0 for k in self._ext_temps_c}
        self._ext_wear_rate = {k: 0.0 for k in self._ext_temps_c}
        self._ext_dtc_codes = {k: [] for k in self._ext_temps_c}
        self._ext_eff_pct = {k: meta.default_eff_pct for k, meta in _EXT_PART_THRESHOLDS.items()}
        self._ext_metrics = self._initial_ext_metrics_map(t_amb)
        self._refresh_ext_spec_baselines()

    def _refresh_ext_spec_baselines(self) -> None:
        self._ext_eff_pct["ccs2_charge_port"] = 99.2 if self._ext_specs.get("ccs2_charge_port") == "ccs2_100kw" else (98.4 if self._ext_specs.get("ccs2_charge_port") == "ccs2_50kw" else 98.8)
        self._ext_eff_pct["reduction_gearbox"] = 98.3 if ("precision" in self._ext_specs.get("reduction_gearbox", "") or "2spd" in self._ext_specs.get("reduction_gearbox", "")) else 97.4
        self._ext_eff_pct["vcu_controller"] = 99.7 if self._ext_specs.get("vcu_controller") == "vcu_custom_regen_tv" else 99.5
        self._ext_eff_pct["hv_pdu_junction"] = 99.6 if self._ext_specs.get("hv_pdu_junction") == "pdu_dual_relay_smart" else 99.3
        self._ext_eff_pct["aux_12v_battery"] = 98.4 if self._ext_specs.get("aux_12v_battery") == "aux_12v_lfp" else 96.5
        self._ext_eff_pct["radiator_fan_module"] = 89.5 if self._ext_specs.get("radiator_fan_module") == "fan_variable_brushless" else 78.0
        self._ext_eff_pct["battery_thermal_plate"] = 96.0 if "dual" in self._ext_specs.get("battery_thermal_plate", "") else 91.5
        self._ext_eff_pct["abs_esp_module"] = 98.8 if self._ext_specs.get("abs_esp_module") == "esp_ibooster_regen" else 97.6
        self._ext_eff_pct["body_safety_cage"] = 100.0 if self._ext_specs.get("body_safety_cage") == "cage_uhts_5star_bncap" else 99.2
        self._ext_eff_pct["underbody_skid_plate"] = 99.6 if self._ext_specs.get("underbody_skid_plate") == "skid_composite_impact" else 98.2
        self._ext_eff_pct["eps_steering_rack"] = 96.4 if self._ext_specs.get("eps_steering_rack") == "eps_dual_pinion" else 94.2
        self._ext_eff_pct["adas_tcu_suite"] = 95.8 if self._ext_specs.get("adas_tcu_suite") == "safety_l2_adas_tcu" else 96.0
        if "battery_thermal_plate" in self._ext_metrics:
            self._ext_metrics["battery_thermal_plate"]["thermal_res_ckw"] = 0.012 if "dual" in self._ext_specs.get("battery_thermal_plate", "") else 0.018

    def set_design_part_specs(self, specs: dict[str, str] | object) -> None:
        if isinstance(specs, dict):
            for pid, spec_id in specs.items():
                if pid in self._ext_specs and isinstance(spec_id, str):
                    self._ext_specs[pid] = spec_id
            self._refresh_ext_spec_baselines()

    def _reset_extended_part(self, ext_id: str, ambient_temp_c: float) -> None:
        offsets = {"vcu_controller": 6.0, "hv_pdu_junction": 1.5, "abs_esp_module": 2.0, "eps_steering_rack": 1.0, "adas_tcu_suite": 4.0}
        self._ext_temps_c[ext_id] = round(ambient_temp_c + offsets.get(ext_id, 0.0), 2)
        self._ext_health_pct[ext_id] = 100.0
        self._ext_stress_pct[ext_id] = 4.0
        self._ext_wear_rate[ext_id] = 0.0
        self._ext_dtc_codes[ext_id] = []
        fresh_metrics = self._initial_ext_metrics_map(ambient_temp_c)
        if ext_id in fresh_metrics:
            self._ext_metrics[ext_id] = fresh_metrics[ext_id]
        if ext_id == "aux_12v_battery":
            self._aux_12v_soc_pct = 96.5
        elif ext_id == "reduction_gearbox":
            self._gearbox_oil_c = ambient_temp_c
        self._refresh_ext_spec_baselines()

    def swap_spec(self, part_id: PartId, spec_id: str) -> bool:
        if PartDesignCatalog.is_valid_spec(part_id, spec_id):
            self._specs[part_id] = spec_id
            return True
        return False

    def set_part_fault(self, part_id: PartId, enabled: bool) -> None:
        self._faults[part_id] = enabled

    def repair_part(self, part_id: PartId, ambient_temp_c: float) -> None:
        self._faults[part_id] = False
        self._health_pct[part_id] = 100.0
        self._stress_pct[part_id] = 2.0
        self._wear_rate[part_id] = 0.0
        self._temps_c[part_id] = ambient_temp_c
        if part_id == "bms_controller":
            self._contactor_wear_pct = 0.0
        elif part_id == "brake_system":
            self._pad_thickness_mm = 12.0
        elif part_id == "suspension_struts":
            self._damper_fatigue = 0.0
        elif part_id == "tyres_hubs":
            self._tread_mm = 8.0
        for ext_id in _LEGACY_TO_EXT_SUBSYSTEM.get(part_id, ()):
            self._reset_extended_part(ext_id, ambient_temp_c)

    def repair_all(self, ambient_temp_c: float) -> None:
        for pid in PART_DEF_MAP:
            self.repair_part(pid, ambient_temp_c)
        for ext_id in tuple(self._ext_temps_c):
            self._reset_extended_part(ext_id, ambient_temp_c)

    def get_specs(self) -> dict[PartId, str]:
        return dict(self._specs)

    def get_part_faults(self) -> dict[PartId, bool]:
        return dict(self._faults)

    def get_modifiers(
        self,
        env: EnvironmentConfig,
        *,
        apply_mass_deltas: bool = True,
        air_density_kg_m3: float | None = None,
    ) -> SubsystemModifiers:
        pack_spec = PartDesignCatalog.resolve_spec("battery_pack", self._specs["battery_pack"])
        inv_spec = PartDesignCatalog.resolve_spec("traction_inverter", self._specs["traction_inverter"])
        mot_spec = PartDesignCatalog.resolve_spec("pmsm_motor", self._specs["pmsm_motor"])
        cool_spec = PartDesignCatalog.resolve_spec("cooling_loop", self._specs["cooling_loop"])
        brk_spec = PartDesignCatalog.resolve_spec("brake_system", self._specs["brake_system"])
        tire_spec = PartDesignCatalog.resolve_spec("tyres_hubs", self._specs["tyres_hubs"])
        hvac_spec = PartDesignCatalog.resolve_spec("hvac_heat_pump", self._specs["hvac_heat_pump"])

        air_density = (
            air_density_kg_m3
            if air_density_kg_m3 is not None
            else compute_moist_air_density(env.altitude_m, env.ambient_temp_c, env.humidity_pct)
        )
        rho_ratio = air_density / 1.184
        effective_cool_mult = cool_spec.cooling_mult * max(0.65, min(1.10, rho_ratio))
        has_active_chiller = cool_spec.spec_id != "air_cooled"
        battery_chemistry: BatteryChemistry = (
            "nmc" if pack_spec.spec_id == "nmc_high_density" else "lfp"
        )

        hvac_cop = 0.85 if self._faults["hvac_heat_pump"] else hvac_spec.hvac_cop
        hvac_w = compute_hvac_power_w(
            env.ambient_temp_c,
            env.humidity_pct,
            env.hvac_setpoint_c,
            env.solar_load_wm2,
            env.hvac_mode,
            hvac_cop,
        )

        inv_eff_delta = inv_spec.efficiency_delta - (0.08 if self._faults["traction_inverter"] else 0.0)
        mot_eff_delta = mot_spec.efficiency_delta - (0.06 if self._faults["pmsm_motor"] else 0.0)
        tire_crr_mult = tire_spec.crr_mult * (1.45 if self._faults["tyres_hubs"] else 1.0)
        tire_grip_mult = tire_spec.grip_mult * (0.75 if self._faults["tyres_hubs"] else 1.0)
        mass_delta = (
            (pack_spec.mass_delta_kg + cool_spec.mass_delta_kg + brk_spec.mass_delta_kg)
            if apply_mass_deltas
            else 0.0
        )
        extra_drag_n = 280.0 if self._faults["brake_system"] else 0.0

        return SubsystemModifiers(
            motor_eff_delta=mot_eff_delta,
            inverter_eff_delta=inv_eff_delta,
            cooling_mult=max(0.15, effective_cool_mult),
            pack_esr_mult=pack_spec.esr_mult,
            crr_mult=tire_crr_mult,
            grip_mult=tire_grip_mult,
            hvac_power_w=hvac_w,
            mass_delta_kg=mass_delta,
            extra_drag_force_n=extra_drag_n,
            has_active_chiller=has_active_chiller,
            battery_chemistry=battery_chemistry,
        )

    def step(
        self,
        *,
        dt_s: float,
        env: EnvironmentConfig,
        battery: BatteryPack,
        drive: DrivetrainStepResult,
        speed_mps: float,
        faults: FaultFlags,
        pack_capacity_kwh: float,
        nominal_voltage_v: float,
        air_density_kg_m3: float | None = None,
        wind_speed_mps: float | None = None,
        hvac_power_w: float | None = None,
        effective_mu: float | None = None,
        charging_grid_kw: float = 0.0,
        charging_supply_type: str = "DC",
        ccs2_pin_temp_c: float | None = None,
    ) -> None:
        """Advance coupled thermal, efficiency, and degradation physics for all 12 EV components."""
        self._faults["battery_pack"] = faults.hot_cell_mod04
        self._faults["cooling_loop"] = faults.coolant_pump_failure

        t_amb = env.ambient_temp_c
        solar_soak_c = 0.004 * env.solar_load_wm2
        air_density = (
            air_density_kg_m3
            if air_density_kg_m3 is not None
            else compute_moist_air_density(env.altitude_m, t_amb, env.humidity_pct)
        )
        rho_ratio = air_density / 1.184
        wind_mps = (
            wind_speed_mps
            if wind_speed_mps is not None
            else compute_effective_wind_mps(env.wind_speed_kmh, env.wind_heading_deg)
        )

        pack_v = battery.pack_voltage_v
        pack_i = battery.pack_current_a
        pack_i_abs = abs(pack_i)
        pack_ah = (pack_capacity_kwh * 1000.0) / max(nominal_voltage_v, 1.0)
        c_rate = pack_i_abs / max(pack_ah, 1.0)

        mods_temp = battery.temps_k - CELSIUS_TO_KELVIN_OFFSET
        mean_pack_c = float(np.mean(mods_temp))
        max_pack_c = float(np.max(mods_temp))
        cell_delta_c = max_pack_c - float(np.min(mods_temp))
        mean_r0_mohm = float(np.mean(battery.module_resistances_ohm)) * 1000.0

        # 8. Cooling Loop
        cool_spec = PartDesignCatalog.resolve_spec("cooling_loop", self._specs["cooling_loop"])
        pump_fault = self._faults["cooling_loop"] or faults.coolant_pump_failure
        is_air_cooled = cool_spec.spec_id == "air_cooled"
        is_single_circuit = cool_spec.spec_id == "single_circuit_liquid"
        pump_factor = 0.0 if is_air_cooled else (0.15 if pump_fault else 1.0)
        base_flow_l_min = 0.0 if is_air_cooled else (11.0 if is_single_circuit else 16.0)
        flow_l_min = base_flow_l_min * (0.15 if pump_fault else 1.0)
        base_sink_c = (
            t_amb + solar_soak_c * 0.4
            if (pump_fault or is_air_cooled)
            else min(t_amb + solar_soak_c * 0.4, 34.0)
        )
        t_coolant_c = base_sink_c + max(0.0, mean_pack_c - 28.0) * (
            0.42 if (pump_fault or is_air_cooled) else (0.16 if is_single_circuit else 0.12)
        )
        self._temps_c["cooling_loop"] = t_coolant_c
        charge_fan_boost = (
            min(48.0, charging_grid_kw * 0.65)
            if (charging_grid_kw > 1.0 and charging_supply_type == "DC" and not is_air_cooled)
            else 0.0
        )
        pump_duty = (
            0.0
            if is_air_cooled
            else min(
                100.0,
                (25.0 + max(0.0, max_pack_c - 26.0) * 3.8 + charge_fan_boost)
                / max(pump_factor, 0.15),
            )
        )
        cool_stress = min(100.0, ((88.0 if pump_fault else 35.0 if is_air_cooled else 0.0) + max(0.0, t_coolant_c - 34.0) * 5.0))
        self._stress_pct["cooling_loop"] = cool_stress
        cool_wear = (0.15 if pump_fault else (0.008 if cool_stress > 45.0 else 0.0)) * cool_spec.wear_rate_mult
        self._wear_rate["cooling_loop"] = cool_wear
        self._health_pct["cooling_loop"] = max(25.0, self._health_pct["cooling_loop"] - cool_wear * dt_s)
        base_cool_eff = 28.0 if is_air_cooled else (86.0 if is_single_circuit else 95.0)
        self._eff_pct["cooling_loop"] = round(max(30.0, base_cool_eff * (0.35 if pump_fault else 1.0)), 1)
        self._metrics["cooling_loop"] = {
            "flow_l_min": round(flow_l_min, 2),
            "coolant_temp_c": round(t_coolant_c, 2),
            "heat_rejected_kw": round(max(0.0, (mean_pack_c - t_coolant_c) * 0.35 * max(pump_factor, 0.28)), 2),
            "pump_duty_pct": round(pump_duty, 1),
        }

        # 1. Battery Pack
        pack_spec = PartDesignCatalog.resolve_spec("battery_pack", self._specs["battery_pack"])
        is_nmc = pack_spec.spec_id == "nmc_high_density"
        self._temps_c["battery_pack"] = max_pack_c + solar_soak_c * 0.12
        pack_stress_temp_base = 30.0 if is_nmc else 32.0
        pack_stress_temp_span = 22.0 if is_nmc else 28.0
        pack_stress = min(
            100.0,
            max(
                max(0.0, max_pack_c - pack_stress_temp_base) / pack_stress_temp_span,
                max(0.0, 2.0 - t_amb) / 22.0,
                cell_delta_c / 14.0,
                c_rate / 3.2,
            ) * 100.0,
        )
        self._stress_pct["battery_pack"] = pack_stress
        pack_wear_temp = 38.0 if is_nmc else 42.0
        pack_wear = ((0.005 + 0.022 * (pack_stress / 100.0)) * pack_spec.wear_rate_mult) if (max_pack_c > pack_wear_temp or c_rate > 2.0 or cell_delta_c > 4.0 or self._faults["battery_pack"]) else 0.0
        self._wear_rate["battery_pack"] = pack_wear
        self._health_pct["battery_pack"] = max(50.0, self._health_pct["battery_pack"] - pack_wear * dt_s)
        p_elec = max(abs(pack_v * pack_i), 1.0)
        q_loss_pack = (pack_i_abs ** 2) * (mean_r0_mohm * 16.0 / 1000.0)
        self._eff_pct["battery_pack"] = round(min(99.5, max(78.0, (p_elec / (p_elec + q_loss_pack)) * 100.0)), 2)
        self._metrics["battery_pack"] = {
            "soh_pct": round(self._health_pct["battery_pack"], 2),
            "mean_esr_mohm": round(mean_r0_mohm, 2),
            "cell_delta_c": round(cell_delta_c, 2),
            "c_rate": round(c_rate, 2),
        }

        # 2. BMS Controller
        bms_spec = PartDesignCatalog.resolve_spec("bms_controller", self._specs["bms_controller"])
        bms_fault = self._faults["bms_controller"]
        bms_loss_w = 18.0 + 0.0008 * (pack_i_abs ** 2) + 6.0 * cell_delta_c + (45.0 if bms_fault else 0.0)
        self._temps_c["bms_controller"] += ((bms_loss_w - 2.2 * (self._temps_c["bms_controller"] - (t_amb + solar_soak_c * 0.3))) / 450.0) * dt_s
        bms_wear = 0.0002 * ((c_rate ** 2) + (3.5 if bms_fault else 0.0)) * (3.0 if bms_fault else 1.0) * bms_spec.wear_rate_mult
        self._contactor_wear_pct = min(100.0, self._contactor_wear_pct + bms_wear * dt_s)
        self._wear_rate["bms_controller"] = bms_wear
        self._stress_pct["bms_controller"] = min(100.0, max(75.0 if bms_fault else 0.0, (cell_delta_c / 12.0) * 100.0, max(0.0, self._temps_c["bms_controller"] - 45.0) * 2.8))
        self._health_pct["bms_controller"] = max(55.0, (100.0 - self._contactor_wear_pct * 0.5) - (14.0 if bms_fault else 0.0))
        self._eff_pct["bms_controller"] = 96.5 if bms_fault else 99.4
        self._metrics["bms_controller"] = {
            "contactor_wear_pct": round(self._contactor_wear_pct, 3),
            "balance_delta_mv": round(cell_delta_c * 3.8 + (28.0 if faults.hot_cell_mod04 else 4.0) + (22.0 if bms_fault else 0.0), 1),
            "bus_load_pct": round(min(99.0, 22.0 + c_rate * 12.0 + (28.0 if bms_fault else 0.0)), 1),
            "pcb_temp_c": round(self._temps_c["bms_controller"], 2),
        }

        # 3. OBC Charger
        obc_spec = PartDesignCatalog.resolve_spec("obc_charger", self._specs["obc_charger"])
        obc_fault = self._faults["obc_charger"]
        ac_charging_w = charging_grid_kw * 1000.0 if (charging_grid_kw > 0.1 and charging_supply_type == "AC") else 0.0
        obc_eff_ratio = 0.84 if obc_fault else 0.955
        ac_loss_w = ac_charging_w * (1.0 - obc_eff_ratio)
        obc_soak_w = 14.0 + 0.25 * max(0.0, self._temps_c["pmsm_motor"] - t_amb) + 0.35 * ac_loss_w + (115.0 if obc_fault else 0.0)
        self._temps_c["obc_charger"] += ((obc_soak_w - 1.8 * (self._temps_c["obc_charger"] - (t_amb + solar_soak_c))) / (600.0 * obc_spec.thermal_cap_mult)) * dt_s
        obc_stress = min(100.0, max(74.0 if obc_fault else 0.0, max(0.0, self._temps_c["obc_charger"] - 35.0) * 2.8))
        self._stress_pct["obc_charger"] = obc_stress
        obc_wear = ((0.04 if obc_fault else 0.003) * obc_spec.wear_rate_mult) if (obc_stress > 50.0 or obc_fault) else 0.0
        self._wear_rate["obc_charger"] = obc_wear
        self._health_pct["obc_charger"] = max(55.0, self._health_pct["obc_charger"] - obc_wear * dt_s)
        self._eff_pct["obc_charger"] = 84.0 if obc_fault else 95.5
        port_temp = (
            max(self._temps_c["obc_charger"] - 2.0, ccs2_pin_temp_c)
            if ccs2_pin_temp_c is not None
            else self._temps_c["obc_charger"] - 2.0
        )
        self._metrics["obc_charger"] = {
            "port_temp_c": round(port_temp, 2),
            "rectifier_temp_c": round(self._temps_c["obc_charger"], 2),
            "standby_draw_w": 129.0 if obc_fault else 14.0,
            "insulation_mohm": round(max(45.0, 520.0 - env.humidity_pct * 1.4 - (280.0 if obc_fault else 0.0)), 1),
        }

        # 4. Traction Inverter (IGBT vs SiC)
        inv_spec = PartDesignCatalog.resolve_spec("traction_inverter", self._specs["traction_inverter"])
        inv_fault = self._faults["traction_inverter"]
        elec_power_w = abs(drive.motor_power_w)
        inv_loss_frac = max(0.015, (0.068 - inv_spec.efficiency_delta) + (0.08 if inv_fault else 0.0))
        inv_loss_w = 55.0 + elec_power_w * inv_loss_frac + 0.014 * (drive.motor_torque_nm ** 2) + (420.0 if inv_fault else 0.0)
        inv_cool = 32.0 * max(cool_spec.cooling_mult, 0.25) * max(pump_factor, 0.22) * rho_ratio
        self._temps_c["traction_inverter"] += ((inv_loss_w - inv_cool * (self._temps_c["traction_inverter"] - t_coolant_c)) / (700.0 * inv_spec.thermal_cap_mult)) * dt_s
        dt_inv_rate = abs(self._temps_c["traction_inverter"] - self._prev_inverter_temp) / max(dt_s, 1e-3)
        self._prev_inverter_temp = self._temps_c["traction_inverter"]
        self._inverter_cycles += dt_inv_rate * dt_s * 0.05
        inv_max_t = 115.0 * inv_spec.thermal_cap_mult
        inv_stress = min(100.0, max(76.0 if inv_fault else 0.0, max(0.0, self._temps_c["traction_inverter"] - 38.0) / max(inv_max_t - 38.0, 25.0) * 100.0))
        self._stress_pct["traction_inverter"] = inv_stress
        inv_wear = ((0.05 if inv_fault else 0.015) * max(inv_stress / 100.0, 0.5) * inv_spec.wear_rate_mult) if (inv_stress > 55.0 or inv_fault) else 0.0
        self._wear_rate["traction_inverter"] = inv_wear
        self._health_pct["traction_inverter"] = max(45.0, self._health_pct["traction_inverter"] - inv_wear * dt_s)
        self._eff_pct["traction_inverter"] = round((1.0 - inv_loss_frac) * 100.0, 2)
        self._metrics["traction_inverter"] = {
            "junction_temp_c": round(self._temps_c["traction_inverter"], 2),
            "switching_loss_kw": round(inv_loss_w / 1000.0, 3),
            "thermal_cycles": round(self._inverter_cycles, 2),
        }

        # 5. DC-DC Converter
        dcdc_spec = PartDesignCatalog.resolve_spec("dcdc_converter", self._specs["dcdc_converter"])
        hvac_spec = PartDesignCatalog.resolve_spec("hvac_heat_pump", self._specs["hvac_heat_pump"])
        dcdc_fault = self._faults["dcdc_converter"]
        hvac_cop_eff = 0.85 if self._faults["hvac_heat_pump"] else hvac_spec.hvac_cop
        hvac_w = (
            hvac_power_w
            if hvac_power_w is not None
            else compute_hvac_power_w(
                t_amb,
                env.humidity_pct,
                env.hvac_setpoint_c,
                env.solar_load_wm2,
                env.hvac_mode,
                hvac_cop_eff,
            )
        )
        lv_load_w = 650.0 + 0.18 * hvac_w + (350.0 if dcdc_fault else 0.0)
        dcdc_eff = min(0.97, max(0.76, (0.935 + dcdc_spec.efficiency_delta) - (0.14 if dcdc_fault else 0.0)))
        dcdc_loss_w = lv_load_w * ((1.0 / dcdc_eff) - 1.0)
        dcdc_cool = 6.5 * dcdc_spec.cooling_mult * (0.4 + 0.6 * max(pump_factor, 0.25)) * rho_ratio
        self._temps_c["dcdc_converter"] += ((dcdc_loss_w - dcdc_cool * (self._temps_c["dcdc_converter"] - t_amb)) / 380.0) * dt_s
        dcdc_stress = min(100.0, max(78.0 if dcdc_fault else 0.0, (lv_load_w / 2400.0) * 100.0, max(0.0, self._temps_c["dcdc_converter"] - 42.0) * 2.2))
        self._stress_pct["dcdc_converter"] = dcdc_stress
        dcdc_wear = ((0.04 if dcdc_fault else 0.004) * dcdc_spec.wear_rate_mult) if (dcdc_stress > 65.0 or dcdc_fault) else 0.0
        self._wear_rate["dcdc_converter"] = dcdc_wear
        self._health_pct["dcdc_converter"] = max(55.0, self._health_pct["dcdc_converter"] - dcdc_wear * dt_s)
        self._eff_pct["dcdc_converter"] = round(dcdc_eff * 100.0, 2)
        self._metrics["dcdc_converter"] = {
            "lv_load_w": round(lv_load_w, 1),
            "transformer_temp_c": round(self._temps_c["dcdc_converter"], 2),
            "bus_voltage_12v": round(11.9 if dcdc_fault else max(13.1, 13.8 - (lv_load_w / 6000.0)), 2),
        }

        # 6. HV Orange Busbar Harness
        bus_spec = PartDesignCatalog.resolve_spec("hv_busbar_harness", self._specs["hv_busbar_harness"])
        bus_fault = self._faults["hv_busbar_harness"]
        bus_r_ohm = 0.0042 * bus_spec.esr_mult * (3.5 if bus_fault else 1.0)
        bus_loss_w = (pack_i_abs ** 2) * bus_r_ohm + (120.0 if bus_fault else 0.0)
        self._temps_c["hv_busbar_harness"] += ((bus_loss_w - 8.5 * rho_ratio * (self._temps_c["hv_busbar_harness"] - t_amb)) / (520.0 * bus_spec.thermal_cap_mult)) * dt_s
        bus_stress = min(100.0, max(75.0 if bus_fault else 0.0, (pack_i_abs / 320.0) * 100.0, max(0.0, self._temps_c["hv_busbar_harness"] - 40.0) * 2.2))
        self._stress_pct["hv_busbar_harness"] = bus_stress
        bus_wear = ((0.04 if bus_fault else 0.005) * bus_spec.wear_rate_mult) if (bus_stress > 65.0 or bus_fault) else 0.0
        self._wear_rate["hv_busbar_harness"] = bus_wear
        self._health_pct["hv_busbar_harness"] = max(55.0, self._health_pct["hv_busbar_harness"] - bus_wear * dt_s)
        self._eff_pct["hv_busbar_harness"] = round(min(99.9, max(92.0, (p_elec / (p_elec + bus_loss_w)) * 100.0)), 2)
        self._metrics["hv_busbar_harness"] = {
            "busbar_temp_c": round(self._temps_c["hv_busbar_harness"], 2),
            "ohmic_loss_w": round(bus_loss_w, 1),
            "current_load_a": round(pack_i_abs, 1),
            "insulation_pct": round(self._health_pct["hv_busbar_harness"], 2),
        }

        # 7. PMSM Motor & Gearbox
        mot_spec = PartDesignCatalog.resolve_spec("pmsm_motor", self._specs["pmsm_motor"])
        mot_fault = self._faults["pmsm_motor"]
        road_spec = ROAD_SURFACES[env.road_surface]
        omega_motor = abs(drive.motor_rpm) * (2.0 * np.pi / 60.0)
        mot_loss_w = (180.0 + 0.055 * (drive.motor_torque_nm ** 2) + 0.001 * (omega_motor ** 2)) * max(0.65, 1.0 - mot_spec.efficiency_delta * 6.0) * (1.85 if mot_fault else 1.0)
        mot_cool = 28.0 * mot_spec.cooling_mult * max(cool_spec.cooling_mult, 0.25) * max(pump_factor, 0.22) * rho_ratio
        self._temps_c["pmsm_motor"] += ((mot_loss_w - mot_cool * (self._temps_c["pmsm_motor"] - t_coolant_c)) / 2400.0) * dt_s
        vib_g = round(0.05 + 0.35 * road_spec.roughness_index * min(speed_mps / 20.0, 1.5) + 0.08 * (abs(drive.motor_torque_nm) / 215.0) + (0.65 if mot_fault else 0.0), 3)
        mot_stress = min(100.0, max(76.0 if mot_fault else 0.0, max(0.0, self._temps_c["pmsm_motor"] - 45.0) / 65.0 * 100.0, (vib_g / 0.85) * 100.0))
        self._stress_pct["pmsm_motor"] = mot_stress
        mot_wear = ((0.045 if mot_fault else 0.008) * mot_spec.wear_rate_mult) if (mot_stress > 60.0 or mot_fault) else 0.0
        self._wear_rate["pmsm_motor"] = mot_wear
        self._health_pct["pmsm_motor"] = max(50.0, self._health_pct["pmsm_motor"] - mot_wear * dt_s)
        self._eff_pct["pmsm_motor"] = round(min(96.0, max(78.0, 91.5 + mot_spec.efficiency_delta * 100.0 - (6.0 if mot_fault else 0.0))), 1)
        self._metrics["pmsm_motor"] = {
            "stator_temp_c": round(self._temps_c["pmsm_motor"], 2),
            "vibration_g": vib_g,
            "shaft_rpm": round(drive.motor_rpm, 0),
        }

        # 9. Cabin HVAC Heat Pump
        hvac_fault = self._faults["hvac_heat_pump"]
        hvac_loss_w = hvac_w * (0.28 if hvac_cop_eff > 1.5 else 0.22) + (280.0 if hvac_fault else 0.0)
        self._temps_c["hvac_heat_pump"] += ((hvac_loss_w - 14.0 * rho_ratio * (self._temps_c["hvac_heat_pump"] - (t_amb + solar_soak_c * 0.5))) / 650.0) * dt_s
        hvac_stress = min(100.0, max(74.0 if hvac_fault else 0.0, (hvac_w / 4200.0) * (1.0 + 0.25 * (env.humidity_pct / 100.0)) * 100.0))
        self._stress_pct["hvac_heat_pump"] = hvac_stress
        hvac_wear = ((0.035 if hvac_fault else 0.004) * hvac_spec.wear_rate_mult) if (hvac_stress > 65.0 or hvac_fault) else 0.0
        self._wear_rate["hvac_heat_pump"] = hvac_wear
        self._health_pct["hvac_heat_pump"] = max(55.0, self._health_pct["hvac_heat_pump"] - hvac_wear * dt_s)
        self._eff_pct["hvac_heat_pump"] = round(min(98.0, max(55.0, (hvac_cop_eff / 3.0) * 95.0)), 1)
        self._metrics["hvac_heat_pump"] = {
            "aux_draw_kw": round(hvac_w / 1000.0, 2),
            "compressor_temp_c": round(self._temps_c["hvac_heat_pump"], 2),
            "cop_ratio": round(hvac_cop_eff, 2),
            "humidity_load_pct": round(env.humidity_pct, 1),
        }

        # 10. Regen + Hydraulic Brakes
        brk_spec = PartDesignCatalog.resolve_spec("brake_system", self._specs["brake_system"])
        brk_fault = self._faults["brake_system"]
        drag_heat_w = (280.0 * speed_mps) if brk_fault else 0.0
        friction_heat_w = drive.f_friction_brake_n * speed_mps + drag_heat_w
        airflow_cool = (10.0 + 2.8 * (speed_mps + max(0.0, wind_mps))) * rho_ratio
        self._temps_c["brake_system"] += ((friction_heat_w - airflow_cool * (self._temps_c["brake_system"] - t_amb)) / (1150.0 * brk_spec.thermal_cap_mult)) * dt_s
        pad_wear = (friction_heat_w / 1_200_000.0) * (1.8 if brk_fault else 1.0) * brk_spec.wear_rate_mult
        self._pad_thickness_mm = max(2.0, self._pad_thickness_mm - pad_wear * dt_s)
        self._wear_rate["brake_system"] = round(pad_wear * 100.0, 4)
        self._stress_pct["brake_system"] = min(100.0, max(72.0 if brk_fault else 0.0, max(0.0, self._temps_c["brake_system"] - 40.0) / (200.0 * brk_spec.thermal_cap_mult) * 100.0))
        self._health_pct["brake_system"] = max(20.0, ((self._pad_thickness_mm - 2.0) / 10.0) * 100.0 - (12.0 if brk_fault else 0.0))
        total_brake_w = friction_heat_w + drive.regen_power_w
        hydraulic_blend_pct = (friction_heat_w / total_brake_w * 100.0) if total_brake_w > 10.0 else 0.0
        self._eff_pct["brake_system"] = round(min(98.0, max(50.0, 96.0 - 0.35 * hydraulic_blend_pct)), 1)
        self._metrics["brake_system"] = {
            "disc_temp_c": round(self._temps_c["brake_system"], 2),
            "pad_thickness_mm": round(self._pad_thickness_mm, 3),
            "hydraulic_blend_pct": round(hydraulic_blend_pct, 1),
            "friction_kw": round(friction_heat_w / 1000.0, 2),
        }

        # 11. Suspension Struts
        susp_spec = PartDesignCatalog.resolve_spec("suspension_struts", self._specs["suspension_struts"])
        susp_fault = self._faults["suspension_struts"]
        damper_heat_w = 18.0 + 260.0 * road_spec.roughness_index * (speed_mps / 18.0) + (90.0 if susp_fault else 0.0)
        self._temps_c["suspension_struts"] += ((damper_heat_w - airflow_cool * 0.45 * (self._temps_c["suspension_struts"] - t_amb)) / (750.0 * susp_spec.thermal_cap_mult)) * dt_s
        fatigue_inc = 0.015 * road_spec.roughness_index * (speed_mps / 15.0) * (2.5 if susp_fault else 1.0) * susp_spec.wear_rate_mult + (0.04 if susp_fault else 0.0)
        self._damper_fatigue = min(100.0, self._damper_fatigue + fatigue_inc * dt_s)
        self._wear_rate["suspension_struts"] = round(fatigue_inc, 4)
        self._stress_pct["suspension_struts"] = min(100.0, max(72.0 if susp_fault else 0.0, road_spec.roughness_index * min(speed_mps / 20.0, 1.3) * 100.0))
        self._health_pct["suspension_struts"] = max(40.0, 100.0 - self._damper_fatigue - (12.0 if susp_fault else 0.0))
        self._eff_pct["suspension_struts"] = 78.0 if susp_fault else 97.0
        self._metrics["suspension_struts"] = {
            "damper_temp_c": round(self._temps_c["suspension_struts"], 2),
            "fatigue_index": round(self._damper_fatigue, 3),
            "vertical_load_g": round(1.0 + road_spec.roughness_index * 0.45 * min(speed_mps / 15.0, 1.4) + (0.25 if susp_fault else 0.0), 2),
            "road_roughness": road_spec.roughness_index,
        }

        # 12. Tyres & Wheel Hubs
        tire_spec = PartDesignCatalog.resolve_spec("tyres_hubs", self._specs["tyres_hubs"])
        tire_fault = self._faults["tyres_hubs"]
        roll_loss_w = drive.f_roll_n * speed_mps
        tire_heat_w = 0.35 * roll_loss_w + (60.0 if tire_fault else 0.0)
        self._temps_c["tyres_hubs"] += ((tire_heat_w - airflow_cool * 0.85 * (self._temps_c["tyres_hubs"] - (t_amb + solar_soak_c * 0.6))) / 950.0) * dt_s
        tread_wear = 0.000018 * speed_mps * (1.0 + road_spec.roughness_index * 2.2) * (1.6 if tire_fault else 1.0) * tire_spec.wear_rate_mult
        self._tread_mm = max(1.6, self._tread_mm - tread_wear * dt_s)
        self._wear_rate["tyres_hubs"] = round(tread_wear * 100.0, 5)
        tire_eff_mu = (
            effective_mu
            if effective_mu is not None
            else compute_effective_friction_mu(
                env.road_surface,
                env.precipitation_mmh,
                tire_spec.grip_mult * (0.75 if tire_fault else 1.0),
            )
        )
        self._stress_pct["tyres_hubs"] = min(100.0, max(75.0 if tire_fault else 0.0, max(0.0, self._temps_c["tyres_hubs"] - 42.0) / 45.0 * 100.0, max(0.0, 0.75 - tire_eff_mu) * 140.0))
        self._health_pct["tyres_hubs"] = max(25.0, ((self._tread_mm - 1.6) / 6.4) * 100.0 - (14.0 if tire_fault else 0.0))
        self._eff_pct["tyres_hubs"] = round(min(98.5, max(82.0, 96.5 - (roll_loss_w / 4000.0) * 5.0)), 1)
        self._metrics["tyres_hubs"] = {
            "tire_temp_c": round(self._temps_c["tyres_hubs"], 2),
            "tread_mm": round(self._tread_mm, 3),
            "effective_mu": round(tire_eff_mu, 2),
            "rolling_loss_kw": round(roll_loss_w / 1000.0, 2),
        }

        # =====================================================================
        # EXTENDED 12 DESIGN STUDIO TELEMETRY SENSORS (24-PART 20 HZ STREAM)
        # =====================================================================
        self._step_extended_parts(
            dt_s=dt_s,
            env=env,
            drive=drive,
            speed_mps=speed_mps,
            t_amb=t_amb,
            solar_soak_c=solar_soak_c,
            pack_v=pack_v,
            pack_i_abs=pack_i_abs,
            c_rate=c_rate,
            max_pack_c=max_pack_c,
            bus_wear=bus_wear,
            tire_eff_mu=tire_eff_mu,
            airflow_cool=airflow_cool,
            hydraulic_blend_pct=hydraulic_blend_pct,
            road_roughness=road_spec.roughness_index,
            pump_fault=pump_fault,
            dcdc_fault=dcdc_fault,
            charging_grid_kw=charging_grid_kw,
            charging_supply_type=charging_supply_type,
            ccs2_pin_temp_c=ccs2_pin_temp_c,
        )

    def _record_ext_state(
        self,
        part_id: str,
        *,
        temp_c: float,
        stress_pct: float,
        wear_rate: float,
        eff_pct: float,
        dt_s: float,
        metrics: dict[str, float],
        health_cap_pct: float | None = None,
    ) -> None:
        """Persist thermal, wear, cumulative SoH decay, DTC evaluation, and metrics for an extended part."""
        clamped_stress = min(100.0, max(2.0, stress_pct))
        clamped_wear = max(0.0, wear_rate)
        decayed_health = max(25.0, self._ext_health_pct.get(part_id, 100.0) - clamped_wear * dt_s)
        if health_cap_pct is not None:
            decayed_health = min(decayed_health, health_cap_pct)
        self._ext_temps_c[part_id] = temp_c
        self._ext_stress_pct[part_id] = clamped_stress
        self._ext_wear_rate[part_id] = clamped_wear
        self._ext_health_pct[part_id] = max(25.0, min(100.0, decayed_health))
        self._ext_eff_pct[part_id] = round(max(40.0, min(100.0, eff_pct)), 2)
        self._ext_metrics[part_id] = metrics

        meta = _EXT_PART_THRESHOLDS[part_id]
        status = _classify_status(self._ext_health_pct[part_id], clamped_stress, False)
        if status == "CRITICAL" or temp_c >= meta.max_safe_temp_c:
            self._ext_dtc_codes[part_id] = [meta.dtc_code]
        else:
            self._ext_dtc_codes[part_id] = []

    def _step_extended_parts(
        self,
        *,
        dt_s: float,
        env: EnvironmentConfig,
        drive: DrivetrainStepResult,
        speed_mps: float,
        t_amb: float,
        solar_soak_c: float,
        pack_v: float,
        pack_i_abs: float,
        c_rate: float,
        max_pack_c: float,
        bus_wear: float,
        tire_eff_mu: float,
        airflow_cool: float,
        hydraulic_blend_pct: float,
        road_roughness: float,
        pump_fault: bool,
        dcdc_fault: bool,
        charging_grid_kw: float,
        charging_supply_type: str,
        ccs2_pin_temp_c: float | None,
    ) -> None:
        """Advance coupled thermal, mechanical load, wear, and DTC telemetry for the 12 extended EV parts."""
        dry_heat_dust = max(0.0, (t_amb - 34.0) / 14.0) * max(0.0, 1.0 - env.precipitation_mmh / 4.0)

        # 13. CCS2 DC / Type-2 AC Charge Inlet
        ccs2_spec = self._ext_specs.get("ccs2_charge_port", "ccs2_65kw")
        pin_r_ohm = 0.00028 if ccs2_spec == "ccs2_100kw" else (0.00058 if ccs2_spec == "ccs2_50kw" else 0.00044)
        ccs2_wear_mult = 0.72 if ccs2_spec == "ccs2_100kw" else (1.22 if ccs2_spec == "ccs2_50kw" else 1.0)
        pin_derate_thresh = 68.0 if ccs2_spec == "ccs2_100kw" else (60.0 if ccs2_spec == "ccs2_50kw" else 63.0)
        ccs2_base_eff = 99.2 if ccs2_spec == "ccs2_100kw" else (98.4 if ccs2_spec == "ccs2_50kw" else 98.8)
        pin_c = float(ccs2_pin_temp_c) if ccs2_pin_temp_c is not None else self._temps_c["obc_charger"]
        port_i_a = (charging_grid_kw * 1000.0) / max(pack_v, 220.0) if charging_grid_kw > 0.05 else 0.0
        pin_loss_w = (port_i_a ** 2) * pin_r_ohm
        pin_derate_pct = (
            min(100.0, max(0.0, (pin_c - pin_derate_thresh) / 15.0 * 65.0))
            if (charging_supply_type == "DC" and pin_c >= pin_derate_thresh)
            else 0.0
        )
        ccs2_stress = min(100.0, max(3.0, (pin_c - 28.0) / 48.0 * 78.0 + (port_i_a / 220.0) * 28.0))
        ccs2_wear = (
            (0.000018 + (port_i_a / 160.0) ** 1.7 * 0.00028 + max(0.0, pin_c - 52.0) * 0.00009)
            * ccs2_wear_mult
            if (charging_grid_kw > 0.05 or abs(pin_c - t_amb) > 5.0)
            else 0.000004
        )
        ccs2_health_cap = max(72.0, 100.0 - max(0.0, pin_c - 58.0) * 0.45) if pin_c > 58.0 else None
        self._record_ext_state(
            "ccs2_charge_port",
            temp_c=pin_c,
            stress_pct=ccs2_stress,
            wear_rate=ccs2_wear,
            eff_pct=max(94.0, ccs2_base_eff - max(0.0, pin_c - 50.0) * 0.04),
            dt_s=dt_s,
            health_cap_pct=ccs2_health_cap,
            metrics={
                "pin_temp_c": round(pin_c, 2),
                "port_current_a": round(port_i_a, 1),
                "thermal_derate_pct": round(pin_derate_pct, 1),
                "contact_loss_w": round(pin_loss_w, 2),
                "contact_res_mohm": round(pin_r_ohm * 1000.0, 2),
            },
        )

        # 14. Single-Speed / Precision Reduction Gearbox & Differential
        gb_spec_id = self._ext_specs.get("reduction_gearbox", "gearbox_std_helical")
        shaft_power_w = abs(drive.motor_torque_nm * (drive.motor_rpm * 0.10472))
        is_precision_gb = "precision" in gb_spec_id or "2spd" in gb_spec_id
        gb_loss_w = shaft_power_w * (0.017 if is_precision_gb else 0.024) + 18.0
        gb_cool = (9.0 + airflow_cool * 0.65) * (self._gearbox_oil_c - t_amb)
        self._gearbox_oil_c += ((gb_loss_w - gb_cool) / 1450.0) * dt_s
        gb_ratio = 9.2 if is_precision_gb else 8.9
        mesh_torque_nm = abs(drive.motor_torque_nm) * gb_ratio
        gb_stress = min(
            100.0,
            max(
                4.0,
                abs(drive.motor_torque_nm) / 260.0 * 62.0
                + max(0.0, self._gearbox_oil_c - 75.0) * 1.15
                + road_roughness * 6.0,
            ),
        )
        gb_wear = (
            0.000010
            + (mesh_torque_nm / 1800.0) ** 1.4 * 0.00022
            + max(0.0, self._gearbox_oil_c - 85.0) * 0.00008
            + (0.00014 if pump_fault else 0.0)
        ) * (0.68 if is_precision_gb else 1.0)
        gb_base_eff = 98.3 if is_precision_gb else 97.4
        self._record_ext_state(
            "reduction_gearbox",
            temp_c=self._gearbox_oil_c,
            stress_pct=gb_stress,
            wear_rate=gb_wear,
            eff_pct=max(92.0, gb_base_eff - max(0.0, self._gearbox_oil_c - 90.0) * 0.05),
            dt_s=dt_s,
            metrics={
                "oil_temp_c": round(self._gearbox_oil_c, 2),
                "gear_mesh_torque_nm": round(mesh_torque_nm, 1),
                "ratio": gb_ratio,
                "gear_loss_kw": round(gb_loss_w / 1000.0, 3),
                "bearing_load_pct": round(min(100.0, gb_stress * 0.92), 1),
            },
        )

        # 15. Vehicle Control Unit (VCU)
        vcu_spec = self._ext_specs.get("vcu_controller", "vcu_standard_modes")
        is_custom_vcu = vcu_spec == "vcu_custom_regen_tv"
        active_fault_count = sum(1 for v in self._faults.values() if v)
        raw_vcu_cpu = (
            28.0
            + (18.0 if speed_mps > 0.5 else 4.0)
            + min(18.0, c_rate * 8.0)
            + active_fault_count * 12.0
            + (10.0 if charging_grid_kw > 0.5 else 0.0)
        )
        vcu_cpu_pct = min(98.0, raw_vcu_cpu * (0.86 if is_custom_vcu else 1.0))
        vcu_temp_c = t_amb + (6.2 if is_custom_vcu else 7.5) + (vcu_cpu_pct - 25.0) * 0.18
        vcu_wear = (
            0.000008
            + (vcu_cpu_pct / 100.0) * 0.00004
            + max(0.0, vcu_temp_c - 65.0) * 0.00008
        ) * (0.80 if is_custom_vcu else 1.0)
        self._record_ext_state(
            "vcu_controller",
            temp_c=vcu_temp_c,
            stress_pct=min(100.0, vcu_cpu_pct),
            wear_rate=vcu_wear,
            eff_pct=99.7 if is_custom_vcu else 99.5,
            dt_s=dt_s,
            metrics={
                "cpu_load_pct": round(vcu_cpu_pct, 1),
                "can_bus_load_pct": round(min(92.0, 22.0 + vcu_cpu_pct * 0.45), 1),
                "loop_rate_hz": 20.0,
                "soc_margin_c": round(82.0 - vcu_temp_c, 1),
            },
        )

        # 16. HV Power Distribution Unit (PDU)
        pdu_spec = self._ext_specs.get("hv_pdu_junction", "pdu_std_pyro")
        is_smart_pdu = pdu_spec == "pdu_dual_relay_smart"
        pdu_r_ohm = 0.00028 if is_smart_pdu else 0.00045
        pdu_heat_w = (pack_i_abs ** 2) * pdu_r_ohm + 6.0
        pdu_temp = self._ext_temps_c["hv_pdu_junction"] + (
            (pdu_heat_w - (4.5 + airflow_cool * 0.2) * (self._ext_temps_c["hv_pdu_junction"] - t_amb)) / 420.0
        ) * dt_s
        pdu_stress = min(100.0, max(3.0, c_rate * (18.5 if is_smart_pdu else 22.0) + max(0.0, pdu_temp - 55.0) * 1.4))
        pdu_wear = (
            0.000010
            + (c_rate ** 1.6) * 0.00018
            + max(0.0, pdu_temp - 68.0) * 0.00009
        ) * (0.65 if is_smart_pdu else 1.0)
        self._record_ext_state(
            "hv_pdu_junction",
            temp_c=pdu_temp,
            stress_pct=pdu_stress,
            wear_rate=pdu_wear,
            eff_pct=(99.6 if is_smart_pdu else 99.3) - max(0.0, pdu_temp - 70.0) * 0.02,
            dt_s=dt_s,
            metrics={
                "contactor_temp_c": round(pdu_temp, 2),
                "bus_current_a": round(pack_i_abs, 1),
                "insulation_mohm": round(max(120.0, (515.0 if is_smart_pdu else 495.0) - bus_wear * 25.0), 1),
                "contact_drop_mv": round(pack_i_abs * pdu_r_ohm * 1000.0, 2),
                "pdu_loss_w": round(pdu_heat_w, 2),
            },
        )

        # 17. 12V Auxiliary Battery
        aux_spec = self._ext_specs.get("aux_12v_battery", "aux_12v_agm")
        is_lfp_12v = aux_spec == "aux_12v_lfp"
        bus_12v = float(self._metrics["dcdc_converter"]["bus_voltage_12v"])
        soc_12v_delta = (0.04 if bus_12v >= 13.2 else -0.35) * dt_s
        self._aux_12v_soc_pct = min(99.5, max(25.0, self._aux_12v_soc_pct + soc_12v_delta))
        aux_temp_c = t_amb + (2.5 if dcdc_fault else (0.7 if is_lfp_12v else 0.9))
        aux_stress = min(
            100.0,
            max(
                4.0,
                (98.0 - self._aux_12v_soc_pct) * (2.2 if is_lfp_12v else 3.0)
                + (28.0 if dcdc_fault else 0.0)
                + max(0.0, t_amb - 38.0) * (0.45 if is_lfp_12v else 1.1),
            ),
        )
        aux_wear = (
            0.000012
            + max(0.0, 82.0 - self._aux_12v_soc_pct) * 0.00008
            + max(0.0, t_amb - 35.0) * 0.00004
            + (0.00035 if dcdc_fault else 0.0)
        ) * (0.38 if is_lfp_12v else 1.0)
        aux_soc_floor = min(100.0, max(40.0, self._aux_12v_soc_pct * 0.95 + 5.0))
        self._record_ext_state(
            "aux_12v_battery",
            temp_c=aux_temp_c,
            stress_pct=aux_stress,
            wear_rate=aux_wear,
            eff_pct=98.4 if is_lfp_12v else 96.5,
            dt_s=dt_s,
            health_cap_pct=aux_soc_floor,
            metrics={
                "aux_12v_soc_pct": round(self._aux_12v_soc_pct, 2),
                "terminal_v": round(
                    (12.6 if is_lfp_12v else 11.8) if dcdc_fault else (bus_12v + (0.1 if is_lfp_12v else 0.0)),
                    2,
                ),
                "ripple_mv": round(48.0 if dcdc_fault else (14.0 if is_lfp_12v else 18.0), 1),
                "crank_reserve_pct": round(min(100.0, self._aux_12v_soc_pct), 1),
                "esr_mohm": round((4.1 if is_lfp_12v else 5.8) + max(0.0, 100.0 - self._aux_12v_soc_pct) * 0.05, 2),
            },
        )

        # 18. Front Condenser & Cooling Fan Assembly
        fan_spec = self._ext_specs.get("radiator_fan_module", "fan_variable_brushless")
        is_brushless_fan = fan_spec == "fan_variable_brushless"
        fan_duty_pct = float(self._metrics["cooling_loop"]["pump_duty_pct"])
        fan_power_w = (22.0 if is_brushless_fan else 42.0) + (fan_duty_pct / 100.0) ** 2.1 * (
            235.0 if is_brushless_fan else 310.0
        )
        fan_airflow_cfm = (180.0 + fan_duty_pct * 11.5) * (1.08 if is_brushless_fan else 0.84)
        fan_temp_c = t_amb + (0.075 if is_brushless_fan else 0.11) * fan_duty_pct + dry_heat_dust * 2.5
        fan_stress = min(
            100.0,
            max(5.0, fan_duty_pct * (0.72 if is_brushless_fan else 0.88) + dry_heat_dust * 9.0),
        )
        fan_wear = (
            0.000014
            + (fan_duty_pct / 100.0) ** 1.8 * 0.00022
            + dry_heat_dust * 0.00016
        ) * (0.75 if is_brushless_fan else 1.32)
        self._record_ext_state(
            "radiator_fan_module",
            temp_c=fan_temp_c,
            stress_pct=fan_stress,
            wear_rate=fan_wear,
            eff_pct=(89.5 if is_brushless_fan else 78.0) - dry_heat_dust * 2.5,
            dt_s=dt_s,
            metrics={
                "fan_duty_pct": round(fan_duty_pct, 1),
                "airflow_cfm": round(fan_airflow_cfm, 0),
                "motor_power_w": round(fan_power_w, 1),
                "condenser_dp_pa": round(95.0 + fan_duty_pct * 1.4 + dry_heat_dust * 38.0, 1),
            },
        )

        # 19. Under-Cell Cold Plate & TIM Interface
        plate_spec = self._ext_specs.get("battery_thermal_plate", "plate_dual_channel")
        is_dual_plate = "dual" in plate_spec
        coolant_c = float(self._metrics["cooling_loop"]["coolant_temp_c"])
        plate_temp_c = (0.62 if is_dual_plate else 0.50) * coolant_c + (0.38 if is_dual_plate else 0.50) * max_pack_c
        heat_rej_kw = float(self._metrics["cooling_loop"]["heat_rejected_kw"])
        cell_delta_c = max(0.0, max_pack_c - plate_temp_c)
        plate_stress = min(
            100.0,
            max(
                4.0,
                max(0.0, max_pack_c - 32.0) * (3.2 if is_dual_plate else 4.2) + (25.0 if pump_fault else 0.0),
            ),
        )
        plate_wear = (
            0.000010
            + max(0.0, cell_delta_c - 3.5) * 0.00007
            + abs(heat_rej_kw) * 0.00004
            + (0.00024 if pump_fault else 0.0)
        ) * (0.72 if is_dual_plate else 1.25)
        self._record_ext_state(
            "battery_thermal_plate",
            temp_c=plate_temp_c,
            stress_pct=plate_stress,
            wear_rate=plate_wear,
            eff_pct=(96.0 if is_dual_plate else 91.5) - (8.0 if pump_fault else 0.0),
            dt_s=dt_s,
            metrics={
                "plate_temp_c": round(plate_temp_c, 2),
                "heat_rejected_kw": round(heat_rej_kw, 2),
                "thermal_res_ckw": 0.012 if is_dual_plate else 0.018,
                "cell_delta_c": round(cell_delta_c, 2),
            },
        )

        # 20. ABS / EBD / ESP Stability Control Unit
        esp_spec = self._ext_specs.get("abs_esp_module", "esp_standard")
        is_ibooster = esp_spec == "esp_ibooster_regen"
        slip_pct = min(95.0, max(0.0, (0.75 - tire_eff_mu) * 120.0 * (1.0 if speed_mps > 2.0 else 0.1)))
        base_blend_ratio = 1.0 - (hydraulic_blend_pct / 100.0)
        effective_regen_blend = min(1.0, base_blend_ratio + (0.08 if (is_ibooster and hydraulic_blend_pct > 2.0) else 0.0))
        hydraulic_bar = hydraulic_blend_pct * (0.72 if is_ibooster else 0.85)
        esp_temp_c = t_amb + 3.0 + slip_pct * 0.14 + (hydraulic_bar / 90.0) * 3.5
        esp_stress = min(100.0, max(4.0, slip_pct + hydraulic_blend_pct * (0.32 if is_ibooster else 0.44)))
        esp_wear = (
            0.000010
            + (slip_pct / 100.0) * 0.00025
            + (hydraulic_bar / 120.0) * 0.00018
        ) * (0.74 if is_ibooster else 1.15)
        self._record_ext_state(
            "abs_esp_module",
            temp_c=esp_temp_c,
            stress_pct=esp_stress,
            wear_rate=esp_wear,
            eff_pct=98.8 if is_ibooster else 97.6,
            dt_s=dt_s,
            metrics={
                "slip_intervention_pct": round(slip_pct, 1),
                "regen_blend_ratio": round(effective_regen_blend, 2),
                "hydraulic_bar": round(hydraulic_bar, 1),
                "hcu_valve_duty_pct": round(min(100.0, slip_pct * 0.9 + hydraulic_blend_pct * 0.25), 1),
            },
        )

        # 21. BIW High-Strength Safety Cage
        cage_spec = self._ext_specs.get("body_safety_cage", "cage_uhts_5star_bncap")
        is_uhts_cage = cage_spec == "cage_uhts_5star_bncap"
        vert_g = float(self._metrics["suspension_struts"]["vertical_load_g"])
        chassis_mpa = (18.0 + road_roughness * (speed_mps / 18.0) * 65.0 + abs(drive.motor_torque_nm) * 0.045) * (
            0.88 if is_uhts_cage else 1.10
        )
        torsional_pct = min(100.0, max(4.0, (chassis_mpa - 15.0) / 90.0 * 100.0))
        cage_wear = (
            0.000006
            + max(0.0, chassis_mpa - 25.0) / 100.0 * 0.00014
            + max(0.0, vert_g - 1.1) * 0.00030
        ) * (0.68 if is_uhts_cage else 1.22)
        self._record_ext_state(
            "body_safety_cage",
            temp_c=t_amb + solar_soak_c * 0.5,
            stress_pct=torsional_pct,
            wear_rate=cage_wear,
            eff_pct=100.0 if is_uhts_cage else 99.2,
            dt_s=dt_s,
            metrics={
                "chassis_stress_mpa": round(chassis_mpa, 1),
                "torsional_load_pct": round(torsional_pct, 1),
                "peak_g": round(vert_g, 2),
                "fatigue_index": round(min(100.0, 100.0 - self._ext_health_pct.get("body_safety_cage", 100.0) + torsional_pct * 0.12), 2),
            },
        )

        # 22. Underbody Battery Armor Plate
        skid_spec = self._ext_specs.get("underbody_skid_plate", "skid_composite_impact")
        is_composite_skid = skid_spec == "skid_composite_impact"
        impact_g = round(vert_g * (1.0 + road_roughness * (0.38 if is_composite_skid else 0.52)), 2)
        skid_temp_c = t_amb + (0.14 if is_composite_skid else 0.22) * max(0.0, max_pack_c - t_amb)
        skid_stress = min(100.0, max(4.0, (impact_g - 1.0) * (72.0 if is_composite_skid else 92.0)))
        skid_wear = (
            0.000012
            + max(0.0, impact_g - 1.05) * 0.00038
            + road_roughness * 0.00010
            + (0.00008 if env.precipitation_mmh > 5.0 else 0.0)
        ) * (0.65 if is_composite_skid else 1.28)
        self._record_ext_state(
            "underbody_skid_plate",
            temp_c=skid_temp_c,
            stress_pct=skid_stress,
            wear_rate=skid_wear,
            eff_pct=99.6 if is_composite_skid else 98.2,
            dt_s=dt_s,
            metrics={
                "impact_load_g": impact_g,
                "shield_temp_c": round(skid_temp_c, 2),
                "clearance_margin_pct": round(max(45.0, (98.0 if is_composite_skid else 95.0) - road_roughness * 26.0), 1),
                "absorbed_energy_j": round(max(0.0, (impact_g - 1.0) * 185.0), 1),
            },
        )

        # 23. Electric Power Steering Rack
        eps_spec = self._ext_specs.get("eps_steering_rack", "eps_city_light")
        is_dual_pinion = eps_spec == "eps_dual_pinion"
        active_steer_load = (
            (18.0 / max(speed_mps + 2.8, 2.8)) * 4.2 + road_roughness * 14.0
            if speed_mps > 0.35
            else 0.6
        )
        eps_load_a = min(65.0, (2.2 + active_steer_load) * (0.84 if is_dual_pinion else 1.0))
        eps_temp_c = t_amb + 2.0 + eps_load_a * (0.26 if is_dual_pinion else 0.35)
        eps_stress = min(100.0, max(4.0, (eps_load_a / (72.0 if is_dual_pinion else 65.0)) * 100.0))
        eps_wear = (
            0.000010
            + (eps_load_a / 65.0) ** 1.5 * 0.00018
            + road_roughness * 0.00012
        ) * (0.72 if is_dual_pinion else 1.18)
        self._record_ext_state(
            "eps_steering_rack",
            temp_c=eps_temp_c,
            stress_pct=eps_stress,
            wear_rate=eps_wear,
            eff_pct=96.4 if is_dual_pinion else 94.2,
            dt_s=dt_s,
            metrics={
                "eps_load_a": round(eps_load_a, 1),
                "steering_assist_pct": round(min(95.0, max(20.0, 88.0 - speed_mps * 1.6)), 1),
                "rack_temp_c": round(eps_temp_c, 2),
                "assist_torque_nm": round(eps_load_a * (0.68 if is_dual_pinion else 0.58), 1),
            },
        )

        # 24. Safety & Connected ADAS/TCU Suite
        adas_spec = self._ext_specs.get("adas_tcu_suite", "safety_6airbags_tcu")
        is_l2_adas = adas_spec == "safety_l2_adas_tcu"
        adas_w = (22.0 if is_l2_adas else 16.0) + (
            (14.0 if is_l2_adas else 9.0) if env.precipitation_mmh > 2.0 else 0.0
        ) + (
            (11.0 if is_l2_adas else 6.0) if speed_mps > 12.0 else 2.0
        )
        adas_temp_c = t_amb + 5.0 + adas_w * (0.34 if is_l2_adas else 0.36)
        adas_stress = min(100.0, max(6.0, (adas_w / 48.0) * 82.0 + max(0.0, t_amb - 40.0) * 1.2))
        adas_wear = (
            0.000008
            + max(0.0, adas_temp_c - 58.0) * 0.00006
            + (0.00005 if env.precipitation_mmh > 5.0 else 0.0)
        ) * (1.02 if is_l2_adas else 0.85)
        self._record_ext_state(
            "adas_tcu_suite",
            temp_c=adas_temp_c,
            stress_pct=adas_stress,
            wear_rate=adas_wear,
            eff_pct=95.8 if is_l2_adas else 96.0,
            dt_s=dt_s,
            metrics={
                "adas_power_w": round(adas_w, 1),
                "radar_temp_c": round(adas_temp_c, 2),
                "packet_rate_hz": 20.0,
                "sensor_snr_db": round(max(12.0, (28.5 if is_l2_adas else 24.0) - env.precipitation_mmh * 0.45), 1),
            },
        )

    def _effective_max_safe_temp_c(self, part_def: PartDefinition) -> float:
        pid = part_def.part_id
        if pid == "battery_pack" and self._specs[pid] == "nmc_high_density":
            return 47.0
        if pid == "brake_system":
            if self._specs[pid] == "front_disc_rear_drum":
                return 175.0
            if self._specs[pid] == "carbon_ceramic":
                return 240.0
        return part_def.max_safe_temp_c

    def _dtc_codes_for_part(self, part_def: PartDefinition, max_mod_temp_c: float) -> list[str]:
        pid = part_def.part_id
        max_safe_temp_c = self._effective_max_safe_temp_c(part_def)
        status = _classify_status(self._health_pct[pid], self._stress_pct[pid], self._faults[pid])
        codes: list[str] = []
        if self._faults[pid] or status == "CRITICAL" or self._temps_c[pid] >= max_safe_temp_c:
            codes.append(part_def.dtc_alert)
        if pid == "battery_pack" and max_mod_temp_c >= 50.0 and "P0A80 Battery Cell Imbalance" not in codes:
            codes.append("P0A80 Battery Cell Imbalance")
        return codes

    def compute_vehicle_health_score(self) -> float:
        total = sum(self._health_pct[p.part_id] * p.weight for p in PART_DEFINITIONS)
        weight_sum = sum(p.weight for p in PART_DEFINITIONS)
        return round(min(max(total / max(weight_sum, 1e-6), 0.0), 100.0), 2)

    def collect_active_dtc_alerts(self, faults: FaultFlags, max_mod_temp_c: float) -> list[str]:
        alerts: list[str] = []
        for part_def in PART_DEFINITIONS:
            for code in self._dtc_codes_for_part(part_def, max_mod_temp_c):
                if code not in alerts:
                    alerts.append(code)
        for ext_codes in self._ext_dtc_codes.values():
            for code in ext_codes:
                if code not in alerts:
                    alerts.append(code)
        if faults.aggressive_thermal_load:
            alerts.append("P0A7E HV Pack Sustained Overload")
        return alerts

    def serialize_parts(self, max_mod_temp_c: float = 25.0) -> list[dict[str, object]]:
        result: list[dict[str, object]] = []
        for part_def in PART_DEFINITIONS:
            pid = part_def.part_id
            health = round(self._health_pct[pid], 2)
            stress = round(self._stress_pct[pid], 2)
            temp_c = round(self._temps_c[pid], 2)
            fault_active = self._faults[pid]
            status = _classify_status(health, stress, fault_active)
            result.append(
                {
                    "part_id": pid,
                    "name": part_def.name,
                    "subsystem": part_def.subsystem,
                    "health_pct": health,
                    "temp_c": temp_c,
                    "stress_pct": stress,
                    "wear_rate": round(self._wear_rate[pid], 5),
                    "status": status,
                    "efficiency_pct": round(self._eff_pct[pid], 2),
                    "active_spec": self._specs[pid],
                    "dtc_codes": self._dtc_codes_for_part(part_def, max_mod_temp_c),
                    "metrics": dict(self._metrics.get(pid, {})),
                }
            )
        return result

    def serialize_all_parts(self, max_mod_temp_c: float = 25.0) -> list[dict[str, object]]:
        """Serialize all 24 Design Studio components with live 20 Hz telemetry while preserving legacy parts."""
        legacy_by_id = {str(item["part_id"]): item for item in self.serialize_parts(max_mod_temp_c)}
        ext_defs: tuple[tuple[str, str, SubsystemGroup], ...] = (
            ("ccs2_charge_port", "CCS2 DC / Type-2 AC Charge Inlet", "Energy Storage"),
            ("aux_12v_battery", "12V Auxiliary Battery", "Energy Storage"),
            ("hv_pdu_junction", "HV Power Distribution Unit (PDU)", "Power Electronics"),
            ("vcu_controller", "Vehicle Control Unit (VCU)", "Power Electronics"),
            ("adas_tcu_suite", "ADAS Sensor & Telematics Suite", "Power Electronics"),
            ("reduction_gearbox", "Reduction Gearbox & Differential", "Drivetrain & Thermal"),
            ("radiator_fan_module", "Radiator Fan & Shroud Assembly", "Drivetrain & Thermal"),
            ("battery_thermal_plate", "Battery Liquid Cold Plate", "Drivetrain & Thermal"),
            ("abs_esp_module", "ABS / ESP Braking & Stability ECU", "Chassis & Friction"),
            ("eps_steering_rack", "Electric Power Steering (EPS) Rack", "Chassis & Friction"),
            ("body_safety_cage", "BIW High-Strength Safety Cage", "Chassis & Friction"),
            ("underbody_skid_plate", "Underbody Battery Skid Shield", "Chassis & Friction"),
        )
        all_rows: dict[str, dict[str, object]] = dict(legacy_by_id)
        for pid, label, subsystem in ext_defs:
            health = round(self._ext_health_pct.get(pid, 100.0), 2)
            stress = round(self._ext_stress_pct.get(pid, 4.0), 2)
            temp_c = round(self._ext_temps_c.get(pid, 25.0), 2)
            ext_dtcs = list(self._ext_dtc_codes.get(pid, []))
            all_rows[pid] = {
                "part_id": pid,
                "name": label,
                "subsystem": subsystem,
                "health_pct": health,
                "temp_c": temp_c,
                "stress_pct": stress,
                "wear_rate": round(self._ext_wear_rate.get(pid, 0.0), 5),
                "status": _classify_status(health, stress, bool(ext_dtcs)),
                "efficiency_pct": round(self._ext_eff_pct.get(pid, 96.0), 2),
                "active_spec": self._ext_specs.get(pid, "standard"),
                "dtc_codes": ext_dtcs,
                "metrics": dict(self._ext_metrics.get(pid, {})),
            }
        ordered_ids = (
            "battery_pack",
            "bms_controller",
            "obc_charger",
            "ccs2_charge_port",
            "aux_12v_battery",
            "traction_inverter",
            "dcdc_converter",
            "hv_busbar_harness",
            "hv_pdu_junction",
            "vcu_controller",
            "adas_tcu_suite",
            "pmsm_motor",
            "reduction_gearbox",
            "cooling_loop",
            "hvac_heat_pump",
            "radiator_fan_module",
            "battery_thermal_plate",
            "brake_system",
            "abs_esp_module",
            "suspension_struts",
            "tyres_hubs",
            "eps_steering_rack",
            "body_safety_cage",
            "underbody_skid_plate",
        )
        return [all_rows[pid] for pid in ordered_ids]

    def serialize_part_detail(self, part_id: PartId, max_mod_temp_c: float = 25.0) -> dict[str, object]:
        part_def = PART_DEF_MAP[part_id]
        max_safe_temp_c = self._effective_max_safe_temp_c(part_def)
        parts = self.serialize_parts(max_mod_temp_c)
        snapshot = next(p for p in parts if p["part_id"] == part_id)
        spec_obj = PartDesignCatalog.resolve_spec(part_id, self._specs[part_id])
        action = (
            "NOMINAL - Continue standard interval monitoring"
            if snapshot["status"] == "NOMINAL"
            else f"INSPECT {part_def.name} ({part_def.dtc_alert}) and verify cooling/load limits"
        )
        return {
            **snapshot,
            "operating_limits": {
                "max_safe_temp_c": max_safe_temp_c,
                "min_healthy_soh_pct": 80.0,
            },
            "active_spec_label": spec_obj.label,
            "recommended_action": action,
            "fault_injected": self._faults[part_id],
        }

    def inspect_part(self, part_id: PartId, max_mod_temp_c: float = 25.0) -> dict[str, object]:
        part_def = PART_DEF_MAP[part_id]
        max_safe_temp_c = self._effective_max_safe_temp_c(part_def)
        detail = self.serialize_part_detail(part_id, max_mod_temp_c)
        temp_c = float(self._temps_c[part_id])
        health_pct = float(self._health_pct[part_id])
        checks = [
            {
                "check": "Thermal Envelope",
                "status": "FAIL" if temp_c >= max_safe_temp_c else ("WARN" if temp_c >= max_safe_temp_c * 0.85 else "PASS"),
                "measured": f"{temp_c:.1f} C",
                "limit": f"< {max_safe_temp_c:.1f} C",
            },
            {
                "check": "State of Health (SoH)",
                "status": "FAIL" if health_pct < 60.0 else ("WARN" if health_pct < 85.0 else "PASS"),
                "measured": f"{health_pct:.1f} %",
                "limit": ">= 80.0 %",
            },
            {
                "check": "Active Hardware Fault",
                "status": "FAIL" if self._faults[part_id] else "PASS",
                "measured": "FAULT" if self._faults[part_id] else "CLEAR",
                "limit": "CLEAR",
            },
        ]
        return {
            "part_id": part_id,
            "name": part_def.name,
            "overall_result": "FAIL" if any(c["status"] == "FAIL" for c in checks) else ("WARN" if any(c["status"] == "WARN" for c in checks) else "PASS"),
            "checks": checks,
            "recommended_action": detail["recommended_action"],
        }
