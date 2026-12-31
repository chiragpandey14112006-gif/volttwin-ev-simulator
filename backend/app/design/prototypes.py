from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field

from app.design.parts_catalog import DESIGN_PART_MAP, DesignPartId
from app.physics.profiles import (
    AeroPackage,
    BodyArchetype,
    FrontFasciaStyle,
    PaintFinishPreset,
    VehicleVisualArchitecture,
    WheelSpokeStyle,
)

BodyStyle = Literal["micro_suv", "compact_suv", "midsize_suv"]
PrototypeId = Literal[
    "tata_nexon_ev_45",
    "tata_punch_ev_40",
    "maruti_evitara_49",
    "maruti_evitara_61",
    "beginner_custom_starter",
]


class BodyProportions(BaseModel):
    """Vehicle outer dimensions and 3D viewport proportion/architecture parameters."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    body_style: BodyStyle
    body_archetype: BodyArchetype = "compact_suv"
    length_mm: int = Field(gt=2500, lt=6000)
    width_mm: int = Field(gt=1400, lt=2400)
    height_mm: int = Field(gt=1300, lt=2200)
    wheelbase_mm: int = Field(gt=2000, lt=3600)
    track_width_mm: int = Field(default=1540, gt=1200, lt=2000)
    ground_clearance_mm: int = Field(ge=130, le=260)
    roof_height_mm: int = Field(default=1616, gt=1250, lt=2200)
    front_fascia_style: FrontFasciaStyle = "split_drl_suv"
    wheel_spoke_style: WheelSpokeStyle = "aero_turbine_5"
    paint_finish_preset: PaintFinishPreset = "cobalt_steel_metallic"
    aero_package: AeroPackage = "active_suv_cladding"

    def to_visual_architecture(self) -> VehicleVisualArchitecture:
        return VehicleVisualArchitecture(
            body_archetype=self.body_archetype,
            wheelbase_mm=self.wheelbase_mm,
            track_width_mm=self.track_width_mm,
            ground_clearance_mm=self.ground_clearance_mm,
            roof_height_mm=self.roof_height_mm,
            front_fascia_style=self.front_fascia_style,
            wheel_spoke_style=self.wheel_spoke_style,
            paint_finish_preset=self.paint_finish_preset,
            aero_package=self.aero_package,
        )


BODY_STYLE_OFFSETS: dict[BodyStyle, dict[str, float]] = {
    "micro_suv": {
        "mass_offset_kg": -115.0,
        "cost_offset_lakhs": -0.85,
        "drag_coefficient": 0.32,
        "frontal_area_m2": 2.28,
        "wheel_radius_m": 0.325,
    },
    "compact_suv": {
        "mass_offset_kg": 0.0,
        "cost_offset_lakhs": 0.0,
        "drag_coefficient": 0.31,
        "frontal_area_m2": 2.38,
        "wheel_radius_m": 0.345,
    },
    "midsize_suv": {
        "mass_offset_kg": 45.0,
        "cost_offset_lakhs": 0.65,
        "drag_coefficient": 0.29,
        "frontal_area_m2": 2.46,
        "wheel_radius_m": 0.355,
    },
}


class EVPrototype(BaseModel):
    """Verified Indian-market or starter EV prototype mapped across all 24 parts."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    prototype_id: PrototypeId
    name: str
    manufacturer: str
    badge: str
    tagline: str
    platform: str
    proportions: BodyProportions
    pack_capacity_kwh: float
    nominal_voltage_v: float
    motor_power_kw: float
    motor_torque_nm: float
    dc_fast_charge_kw: float
    dc_10_80_min: int
    claimed_range_km: float
    claimed_0_100_s: float
    drag_coefficient: float
    frontal_area_m2: float
    selected_parts: dict[DesignPartId, str]

    @computed_field
    @property
    def visual_architecture(self) -> VehicleVisualArchitecture:
        return self.proportions.to_visual_architecture()


PROTOTYPES_V2: tuple[EVPrototype, ...] = (
    EVPrototype(
        prototype_id="tata_nexon_ev_45",
        name="Tata Nexon.ev 45",
        manufacturer="Tata Passenger Electric Mobility",
        badge="Best-Seller Benchmark",
        tagline="45 kWh liquid-cooled LFP compact SUV with 106 kW / 215 Nm FWD drive and all-4 disc brakes.",
        platform="Tata Gen-2 EV Architecture",
        proportions=BodyProportions(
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
        pack_capacity_kwh=45.0,
        nominal_voltage_v=355.0,
        motor_power_kw=106.0,
        motor_torque_nm=215.0,
        dc_fast_charge_kw=60.0,
        dc_10_80_min=40,
        claimed_range_km=489.0,
        claimed_0_100_s=8.9,
        drag_coefficient=0.31,
        frontal_area_m2=2.38,
        selected_parts={
            "battery_pack": "lfp_45",
            "bms_controller": "bms_active_smart",
            "obc_charger": "obc_7_2kw",
            "ccs2_charge_port": "ccs2_65kw",
            "pmsm_motor": "pmsm_106kw",
            "reduction_gearbox": "gearbox_std_helical",
            "traction_inverter": "inverter_igbt",
            "hv_busbar_harness": "hv_harness_std",
            "vcu_controller": "vcu_standard_modes",
            "hv_pdu_junction": "pdu_dual_relay_smart",
            "dcdc_converter": "dcdc_1_8kw",
            "aux_12v_battery": "aux_12v_agm",
            "cooling_loop": "cooling_dual_active",
            "hvac_heat_pump": "hvac_ptc_ac",
            "radiator_fan_module": "fan_variable_brushless",
            "battery_thermal_plate": "plate_dual_channel",
            "brake_system": "brakes_all_disc",
            "abs_esp_module": "esp_ibooster_regen",
            "suspension_struts": "susp_macpherson_twist",
            "tyres_hubs": "tyres_16_eco_lrr",
            "body_safety_cage": "cage_uhts_5star_bncap",
            "underbody_skid_plate": "skid_steel_splash",
            "eps_steering_rack": "eps_city_light",
            "adas_tcu_suite": "safety_6airbags_tcu",
        },
    ),
    EVPrototype(
        prototype_id="tata_punch_ev_40",
        name="Tata Punch.ev 40",
        manufacturer="Tata Passenger Electric Mobility",
        badge="Agile City SUV",
        tagline="40 kWh Acti.ev skateboard micro-SUV with 195 mm clearance and rapid 26-minute 65 kW DC charging.",
        platform="Tata Acti.ev Pure-EV Skateboard",
        proportions=BodyProportions(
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
        pack_capacity_kwh=40.0,
        nominal_voltage_v=350.0,
        motor_power_kw=95.0,
        motor_torque_nm=154.0,
        dc_fast_charge_kw=65.0,
        dc_10_80_min=26,
        claimed_range_km=468.0,
        claimed_0_100_s=9.0,
        drag_coefficient=0.32,
        frontal_area_m2=2.28,
        selected_parts={
            "battery_pack": "lfp_40",
            "bms_controller": "bms_active_smart",
            "obc_charger": "obc_7_2kw",
            "ccs2_charge_port": "ccs2_65kw",
            "pmsm_motor": "pmsm_95kw",
            "reduction_gearbox": "gearbox_std_helical",
            "traction_inverter": "inverter_igbt",
            "hv_busbar_harness": "hv_harness_std",
            "vcu_controller": "vcu_standard_modes",
            "hv_pdu_junction": "pdu_std_pyro",
            "dcdc_converter": "dcdc_1_8kw",
            "aux_12v_battery": "aux_12v_agm",
            "cooling_loop": "cooling_single_chiller",
            "hvac_heat_pump": "hvac_ptc_ac",
            "radiator_fan_module": "fan_variable_brushless",
            "battery_thermal_plate": "plate_dual_channel",
            "brake_system": "brakes_all_disc",
            "abs_esp_module": "esp_standard",
            "suspension_struts": "susp_macpherson_twist",
            "tyres_hubs": "tyres_16_eco_lrr",
            "body_safety_cage": "cage_uhts_5star_bncap",
            "underbody_skid_plate": "skid_composite_impact",
            "eps_steering_rack": "eps_city_light",
            "adas_tcu_suite": "safety_6airbags_tcu",
        },
    ),
    EVPrototype(
        prototype_id="maruti_evitara_49",
        name="Maruti e VITARA 49",
        manufacturer="Maruti Suzuki India",
        badge="HEARTECT-e 2WD",
        tagline="48.8 kWh LFP midsize SUV on HEARTECT-e with 2,700 mm wheelbase, heat pump HVAC, and 440 km MIDC range.",
        platform="Suzuki HEARTECT-e Born-EV",
        proportions=BodyProportions(
            body_style="midsize_suv",
            body_archetype="hatchback",
            length_mm=4275,
            width_mm=1800,
            height_mm=1640,
            wheelbase_mm=2700,
            track_width_mm=1555,
            ground_clearance_mm=185,
            roof_height_mm=1640,
            front_fascia_style="urban_c_bracket",
            wheel_spoke_style="urban_spiral_4",
            paint_finish_preset="satin_graphite_matte",
            aero_package="urban_hatch_spoiler",
        ),
        pack_capacity_kwh=48.8,
        nominal_voltage_v=365.0,
        motor_power_kw=105.8,
        motor_torque_nm=193.0,
        dc_fast_charge_kw=70.0,
        dc_10_80_min=45,
        claimed_range_km=440.0,
        claimed_0_100_s=9.6,
        drag_coefficient=0.29,
        frontal_area_m2=2.46,
        selected_parts={
            "battery_pack": "lfp_49",
            "bms_controller": "bms_active_smart",
            "obc_charger": "obc_7_2kw",
            "ccs2_charge_port": "ccs2_100kw",
            "pmsm_motor": "pmsm_106kw",
            "reduction_gearbox": "gearbox_precision_low_noise",
            "traction_inverter": "inverter_igbt",
            "hv_busbar_harness": "hv_harness_std",
            "vcu_controller": "vcu_standard_modes",
            "hv_pdu_junction": "pdu_dual_relay_smart",
            "dcdc_converter": "dcdc_1_8kw",
            "aux_12v_battery": "aux_12v_agm",
            "cooling_loop": "cooling_dual_active",
            "hvac_heat_pump": "hvac_heat_pump_pro",
            "radiator_fan_module": "fan_variable_brushless",
            "battery_thermal_plate": "plate_dual_channel",
            "brake_system": "brakes_all_disc",
            "abs_esp_module": "esp_ibooster_regen",
            "suspension_struts": "susp_multilink_indian",
            "tyres_hubs": "tyres_17_all_season_itpms",
            "body_safety_cage": "cage_high_tensile",
            "underbody_skid_plate": "skid_composite_impact",
            "eps_steering_rack": "eps_dual_pinion",
            "adas_tcu_suite": "safety_6airbags_tcu",
        },
    ),
    EVPrototype(
        prototype_id="maruti_evitara_61",
        name="Maruti e VITARA 61",
        manufacturer="Maruti Suzuki India",
        badge="Long-Range Highway",
        tagline="61.1 kWh LFP flagship with 128 kW PMSM, 60%+ high-tensile steel cage, Level 2 ADAS, and 543 km MIDC range.",
        platform="Suzuki HEARTECT-e Born-EV",
        proportions=BodyProportions(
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
        pack_capacity_kwh=61.1,
        nominal_voltage_v=400.0,
        motor_power_kw=128.0,
        motor_torque_nm=193.0,
        dc_fast_charge_kw=90.0,
        dc_10_80_min=45,
        claimed_range_km=543.0,
        claimed_0_100_s=8.8,
        drag_coefficient=0.29,
        frontal_area_m2=2.46,
        selected_parts={
            "battery_pack": "lfp_61",
            "bms_controller": "bms_active_smart",
            "obc_charger": "obc_11kw",
            "ccs2_charge_port": "ccs2_100kw",
            "pmsm_motor": "pmsm_128kw",
            "reduction_gearbox": "gearbox_precision_low_noise",
            "traction_inverter": "inverter_sic",
            "hv_busbar_harness": "hv_harness_liquid",
            "vcu_controller": "vcu_custom_regen_tv",
            "hv_pdu_junction": "pdu_dual_relay_smart",
            "dcdc_converter": "dcdc_2_5kw",
            "aux_12v_battery": "aux_12v_lfp",
            "cooling_loop": "cooling_dual_active",
            "hvac_heat_pump": "hvac_heat_pump_pro",
            "radiator_fan_module": "fan_variable_brushless",
            "battery_thermal_plate": "plate_dual_channel",
            "brake_system": "brakes_all_disc",
            "abs_esp_module": "esp_ibooster_regen",
            "suspension_struts": "susp_multilink_indian",
            "tyres_hubs": "tyres_17_all_season_itpms",
            "body_safety_cage": "cage_uhts_5star_bncap",
            "underbody_skid_plate": "skid_composite_impact",
            "eps_steering_rack": "eps_dual_pinion",
            "adas_tcu_suite": "safety_l2_adas_tcu",
        },
    ),
    EVPrototype(
        prototype_id="beginner_custom_starter",
        name="Beginner Custom Starter",
        manufacturer="VoltTwin Open Sandbox",
        badge="Starter Sandbox",
        tagline="Balanced 40 kWh LFP starter build with safe defaults ready for swapping parts and testing trade-offs.",
        platform="VoltTwin Modular Indian EV",
        proportions=BodyProportions(
            body_style="compact_suv",
            body_archetype="fastback_sedan",
            length_mm=4050,
            width_mm=1800,
            height_mm=1620,
            wheelbase_mm=2550,
            track_width_mm=1545,
            ground_clearance_mm=190,
            roof_height_mm=1620,
            front_fascia_style="aero_splitter_sedan",
            wheel_spoke_style="flush_aero_disc",
            paint_finish_preset="obsidian_clearcoat",
            aero_package="active_diffuser_splitter",
        ),
        pack_capacity_kwh=40.0,
        nominal_voltage_v=350.0,
        motor_power_kw=106.0,
        motor_torque_nm=215.0,
        dc_fast_charge_kw=65.0,
        dc_10_80_min=36,
        claimed_range_km=415.0,
        claimed_0_100_s=9.1,
        drag_coefficient=0.30,
        frontal_area_m2=2.36,
        selected_parts={
            "battery_pack": "lfp_40",
            "bms_controller": "bms_active_smart",
            "obc_charger": "obc_7_2kw",
            "ccs2_charge_port": "ccs2_65kw",
            "pmsm_motor": "pmsm_106kw",
            "reduction_gearbox": "gearbox_std_helical",
            "traction_inverter": "inverter_igbt",
            "hv_busbar_harness": "hv_harness_std",
            "vcu_controller": "vcu_standard_modes",
            "hv_pdu_junction": "pdu_dual_relay_smart",
            "dcdc_converter": "dcdc_1_8kw",
            "aux_12v_battery": "aux_12v_agm",
            "cooling_loop": "cooling_dual_active",
            "hvac_heat_pump": "hvac_ptc_ac",
            "radiator_fan_module": "fan_variable_brushless",
            "battery_thermal_plate": "plate_dual_channel",
            "brake_system": "brakes_all_disc",
            "abs_esp_module": "esp_ibooster_regen",
            "suspension_struts": "susp_macpherson_twist",
            "tyres_hubs": "tyres_16_eco_lrr",
            "body_safety_cage": "cage_uhts_5star_bncap",
            "underbody_skid_plate": "skid_steel_splash",
            "eps_steering_rack": "eps_city_light",
            "adas_tcu_suite": "safety_6airbags_tcu",
        },
    ),
)

PROTOTYPE_MAP: dict[str, EVPrototype] = {p.prototype_id: p for p in PROTOTYPES_V2}

# Module-load sanity guard ensuring every prototype defines all 24 valid parts.
for _proto in PROTOTYPES_V2:
    assert set(_proto.selected_parts.keys()) == set(DESIGN_PART_MAP.keys())
    for _pid, _sid in _proto.selected_parts.items():
        assert any(opt.spec_id == _sid for opt in DESIGN_PART_MAP[_pid].options), (
            f"Invalid spec {_sid} for {_pid} in {_proto.prototype_id}"
        )


def get_prototype(prototype_id: str) -> EVPrototype | None:
    """Look up a built-in Indian EV prototype by ID."""
    return PROTOTYPE_MAP.get(prototype_id)


def list_prototypes_payload() -> list[dict[str, object]]:
    """Serialize all 5 Indian EV prototypes with proportions and 24-part defaults."""
    return [proto.model_dump(mode="json") for proto in PROTOTYPES_V2]
