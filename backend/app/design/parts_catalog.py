from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.physics.parts_health import PartId

CategoryId = Literal[
    "energy_charging",
    "powertrain_drive",
    "power_electronics",
    "thermal_cabin",
    "chassis_brakes",
    "body_safety",
]

DesignPartId = Literal[
    # 1. Energy & Charging (4)
    "battery_pack",
    "bms_controller",
    "obc_charger",
    "ccs2_charge_port",
    # 2. Powertrain & Drive (4)
    "pmsm_motor",
    "reduction_gearbox",
    "traction_inverter",
    "hv_busbar_harness",
    # 3. Power Electronics & Control (4)
    "vcu_controller",
    "hv_pdu_junction",
    "dcdc_converter",
    "aux_12v_battery",
    # 4. Thermal & Cabin (4)
    "cooling_loop",
    "hvac_heat_pump",
    "radiator_fan_module",
    "battery_thermal_plate",
    # 5. Chassis, Brakes & Tyres (4)
    "brake_system",
    "abs_esp_module",
    "suspension_struts",
    "tyres_hubs",
    # 6. Body, Safety & Smart Tech (4)
    "body_safety_cage",
    "underbody_skid_plate",
    "eps_steering_rack",
    "adas_tcu_suite",
]


class DesignCategoryMeta(BaseModel):
    """Beginner-friendly category grouping containing exactly 4 EV parts."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    category_id: CategoryId
    label: str
    description: str
    part_ids: tuple[DesignPartId, DesignPartId, DesignPartId, DesignPartId]


class PartOptionV2(BaseModel):
    """Selectable hardware variant for a component in the 24-part Indian EV catalog."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    spec_id: str
    label: str
    plain_summary: str = Field(min_length=12)
    india_tip: str = Field(min_length=12)
    badge: str = Field(min_length=2)
    mass_kg: float = Field(gt=0.0)
    cost_inr_lakhs: float = Field(gt=0.0)
    efficiency_delta_pct: float
    thermal_rating: str
    compatible_voltage_range: tuple[float, float]
    max_temp_c: float = 50.0
    capacity_kwh: float | None = None
    nominal_voltage_v: float | None = None
    power_kw: float | None = None
    torque_nm: float | None = None
    cooling_factor: float = 1.0
    crr_factor: float = 1.0
    grip_factor: float = 1.0
    drag_delta: float = 0.0
    aux_load_delta_w: float = 0.0
    clearance_bonus: float = 0.0
    chemistry: Literal["lfp", "nmc"] = "lfp"
    legacy_part_spec: str | None = None


SubsystemName = Literal[
    "Battery & HV Pack",
    "Electric Drive Unit (EDU)",
    "Power Electronics",
    "Thermal Management",
    "Chassis/Suspension/Brakes",
    "Body/Aero/ADAS",
]

CATEGORY_TO_SUBSYSTEM: dict[CategoryId, SubsystemName] = {
    "energy_charging": "Battery & HV Pack",
    "powertrain_drive": "Electric Drive Unit (EDU)",
    "power_electronics": "Power Electronics",
    "thermal_cabin": "Thermal Management",
    "chassis_brakes": "Chassis/Suspension/Brakes",
    "body_safety": "Body/Aero/ADAS",
}


class PartDimensionsMm(BaseModel):
    """Overall engineering bounding dimensions in millimeters (L x W x H)."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    length_mm: float = Field(gt=0.0)
    width_mm: float = Field(gt=0.0)
    height_mm: float = Field(gt=0.0)


class OperatingTempRange(BaseModel):
    """Qualified continuous engineering operating temperature envelope in degrees Celsius."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    min_c: float
    max_c: float
    nominal_c: float


class SubComponentSpec(BaseModel):
    """Internal mechanical/electrical sub-element for isolated subsystem inspection."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    sub_id: str
    name: str
    material: str
    role: str
    inspection_check: str


class _PartMechanicalMetadata(BaseModel):
    """Engineering metadata bundle attached to each of the 24 EV component slots."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    subsystem: SubsystemName
    dimensions_mm: PartDimensionsMm
    material_spec: str
    operating_temp_c: OperatingTempRange
    mount_zone: str
    sub_components: tuple[SubComponentSpec, ...] = Field(min_length=3)
    inspection_notes: str


_PART_MECHANICAL_META: dict[DesignPartId, _PartMechanicalMetadata] = {
    # Subsystem 1: Battery & HV Pack
    "battery_pack": _PartMechanicalMetadata(
        subsystem="Battery & HV Pack",
        dimensions_mm=PartDimensionsMm(length_mm=1680.0, width_mm=1220.0, height_mm=165.0),
        material_spec="Extruded 6061-T6 aluminum floor tray, coated steel top lid, IP67 EPDM perimeter seal",
        operating_temp_c=OperatingTempRange(min_c=-10.0, max_c=55.0, nominal_c=32.0),
        mount_zone="Underbody Center Tunnel & Floorpan (M12 Shear Bolts)",
        sub_components=(
            SubComponentSpec(
                sub_id="cell_module_array",
                name="Prismatic / Pouch Cell Module Stack",
                material="Al-can LFP / NMC chemistry with mica thermal barriers",
                role="Stores 30-61 kWh traction energy across series-parallel HV cell groups",
                inspection_check="Measure resting delta-V (< 20 mV) and module compression frame",
            ),
            SubComponentSpec(
                sub_id="hv_pack_busbar_stack",
                name="Inter-Module HV Copper Busbars",
                material="Tin-plated C11000 ETP copper + PA66-GF30 insulated carriers",
                role="Conducts up to 420 A peak traction and fast-charge DC bus current",
                inspection_check="Check IR hotspot balance and laser-weld/nut torque witness marks",
            ),
            SubComponentSpec(
                sub_id="bdu_pyro_shunt",
                name="Internal BDU Shunt & Pyro-Fuse",
                material="Manganin precision shunt + pyrotechnic disconnect cartridge",
                role="Measures pack current within +/-0.5% and severs HV bus in < 2 ms upon impact",
                inspection_check="Verify zero-current shunt offset calibration and squib continuity",
            ),
            SubComponentSpec(
                sub_id="pack_structural_tray",
                name="Extruded 6061-T6 Structural Tray",
                material="AA6061-T6 extrusion with friction-stir welded floor seams",
                role="Resists 25 kN side-pole intrusion and maintains IP67 water ingress sealing",
                inspection_check="Inspect FSW perimeter seams and bottom lid dent clearance <= 3 mm",
            ),
            SubComponentSpec(
                sub_id="vent_breather_valve",
                name="Two-Stage Equalization & Burst Vent",
                material="Hydrophobic ePTFE membrane + spring-loaded safety burst disc",
                role="Equalizes barometric pressure and vents gases safely during cell abuse",
                inspection_check="Confirm ePTFE vent membrane is clear of dried monsoon mud",
            ),
        ),
        inspection_notes="Verify IP67 perimeter gasket seating, HV-to-chassis insulation > 500 Ohm/V, and undertray dent depth <= 3 mm.",
    ),
    "bms_controller": _PartMechanicalMetadata(
        subsystem="Battery & HV Pack",
        dimensions_mm=PartDimensionsMm(length_mm=210.0, width_mm=148.0, height_mm=42.0),
        material_spec="Die-cast ADC12 aluminum EMI-shielded housing with conformal-coated FR4 PCB",
        operating_temp_c=OperatingTempRange(min_c=-40.0, max_c=85.0, nominal_c=42.0),
        mount_zone="Battery Pack Rear Service Bay / High-Voltage Electronics Header",
        sub_components=(
            SubComponentSpec(
                sub_id="afe_daisy_chain",
                name="Cell Monitoring AFE IC Array",
                material="Isolated automotive CMOS AFE + isoSPI pulse transformers",
                role="Samples 96-112 series cell taps and NTC thermistors every 10 ms",
                inspection_check="Audit isoSPI CRC error counters and open-sense-wire diagnostics",
            ),
            SubComponentSpec(
                sub_id="balancing_network",
                name="Cell Balancing Drain / Flyback Stage",
                material="Pulse-rated thick-film resistors + low-Rds MOSFET bank",
                role="Equalizes module SoC divergence during top-of-charge CV taper",
                inspection_check="Verify balancing resistor thermal rise stays < 80 C during equalization",
            ),
            SubComponentSpec(
                sub_id="iso_monitor_circuit",
                name="HV-to-Chassis Isolation Sense Bridge",
                material="Opto-MOSFET switches + high-voltage precision divider",
                role="Continuously measures HV+ and HV- isolation impedance against chassis earth",
                inspection_check="Confirm > 500 kOhm wet insulation threshold under high-humidity check",
            ),
            SubComponentSpec(
                sub_id="bms_safety_mcu",
                name="ASIL-C Dual-Core Lockstep MCU",
                material="Dual-core safety microcontroller + isolated CAN-FD transceiver",
                role="Computes dynamic SoC/SoH, charge power limits, and HV interlocks",
                inspection_check="Check watchdog reset logs and flash calibration checksum integrity",
            ),
        ),
        inspection_notes="Inspect resting cell voltage spread (< 25 mV), isoSPI noise margin, and contactor precharge timing (< 450 ms).",
    ),
    "obc_charger": _PartMechanicalMetadata(
        subsystem="Battery & HV Pack",
        dimensions_mm=PartDimensionsMm(length_mm=310.0, width_mm=240.0, height_mm=92.0),
        material_spec="Vacuum-brazed EN AW-3003 liquid-cooled aluminum housing with potted magnetics",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=85.0, nominal_c=52.0),
        mount_zone="Front Motor Bay Upper Subframe / Power Stack",
        sub_components=(
            SubComponentSpec(
                sub_id="pfc_front_end",
                name="Bidirectional Totem-Pole PFC Stage",
                material="Si/SiC superjunction MOSFETs + toroidal boost PFC chokes",
                role="Rectifies 230V/400V AC grid input to regulated 400V DC link at > 0.99 PF",
                inspection_check="Inspect AC MOV surge arrestors for fatigue from grid brownouts/spikes",
            ),
            SubComponentSpec(
                sub_id="llc_resonant_xfmr",
                name="Planar HF Isolation Transformer",
                material="MnZn ferrite magnetic core + Litz-wire copper windings",
                role="Galvanically isolates grid AC from traction pack and steps DC link voltage",
                inspection_check="Verify winding RTD temperature delta at sustained 6-hour charge soak",
            ),
            SubComponentSpec(
                sub_id="emi_common_mode",
                name="AC Input EMI Filter Network",
                material="Nanocrystalline common-mode chokes + X2/Y2 safety film caps",
                role="Attenuates high-frequency switching noise conducted onto home wiring",
                inspection_check="Check earth-ground bonding resistance (< 0.1 Ohm) and Y-cap leakage",
            ),
            SubComponentSpec(
                sub_id="obc_cold_baseplate",
                name="Glycol Cooling Jacket & Gap Pad",
                material="EN AW-3003 brazed coolant channel + 3.5 W/mK silicone TIM pad",
                role="Rejects 350-650 W AC-DC conversion losses during overnight charging",
                inspection_check="Inspect quick-connect coolant O-rings and bleed air pockets",
            ),
        ),
        inspection_notes="Verify AC protective earth continuity (< 0.1 Ohm), brownout stability at 185V AC, and zero coolant weeping.",
    ),
    "ccs2_charge_port": _PartMechanicalMetadata(
        subsystem="Battery & HV Pack",
        dimensions_mm=PartDimensionsMm(length_mm=135.0, width_mm=128.0, height_mm=115.0),
        material_spec="PA66-GF30 UL94-V0 insulated body with silver-plated CuCrZr contact pins",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=85.0, nominal_c=45.0),
        mount_zone="Front Quarter Panel / Nose Charge Flap Assembly",
        sub_components=(
            SubComponentSpec(
                sub_id="dc_power_pins",
                name="DC+ / DC- High-Current Charge Pins",
                material="Silver-plated C18150 CuCrZr alloy + embedded Pt1000 RTDs",
                role="Carries up to 250 A DC fast-charge current while sensing pin thermal rise",
                inspection_check="Inspect silver contact surfaces for arc pitting or fretting oxidation",
            ),
            SubComponentSpec(
                sub_id="pilot_proximity_pins",
                name="CP / PP Handshake Signal Contacts",
                material="Gold-plated phosphor bronze recessed pins",
                role="Negotiates ISO 15118 PLC / IEC 61851 PWM pilot and gun cable ampacity",
                inspection_check="Verify clean +/-12V CP PWM duty waveform and PP coding resistance",
            ),
            SubComponentSpec(
                sub_id="motorized_lock_actuator",
                name="12V Plug Lock Solenoid Actuator",
                material="Worm-geared DC micro-motor + manual emergency release cable",
                role="Secures CCS2 plug mechanically while HV DC contactors are energized",
                inspection_check="Cycle lock pin 5x and verify manual emergency pull-cord release",
            ),
            SubComponentSpec(
                sub_id="flap_drain_boot",
                name="Monsoon Drain Boot & Dust Seal",
                material="Fluorosilicone rear cable gland + EPDM outer flap gasket",
                role="Prevents rain ingress into HV rear glands and clears condensation water",
                inspection_check="Clear bottom drain tube and inspect rear HV wire sealing grommets",
            ),
        ),
        inspection_notes="Track DC+/DC- RTD balance during > 50 kW DCFC; > 8 C pin-to-pin asymmetry signals gun wear or pin oxidation.",
    ),
    # Subsystem 2: Electric Drive Unit (EDU)
    "pmsm_motor": _PartMechanicalMetadata(
        subsystem="Electric Drive Unit (EDU)",
        dimensions_mm=PartDimensionsMm(length_mm=345.0, width_mm=298.0, height_mm=298.0),
        material_spec="A356-T6 aluminum water-jacketed case, M270-35A steel laminations, N42SH NdFeB magnets",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=155.0, nominal_c=88.0),
        mount_zone="Front Subframe Transverse E-Axle Cradle",
        sub_components=(
            SubComponentSpec(
                sub_id="hairpin_stator",
                name="Flat-Wire Hairpin Copper Stator",
                material="Oxygen-free rectangular enamel copper + Class-H Nomex slot liners",
                role="Creates rotating 3-phase stator field with 72% slot fill density",
                inspection_check="Test U/V/W phase inductance balance and 1000V DC Megger insulation",
            ),
            SubComponentSpec(
                sub_id="ipm_magnet_rotor",
                name="V-Shaped IPM Permanent Magnet Rotor",
                material="0.35 mm silicon steel laminations + Dy-doped NdFeB magnets",
                role="Delivers combined synchronous and reluctance torque up to 14,500 RPM",
                inspection_check="Verify coastdown back-EMF symmetry across all three phases",
            ),
            SubComponentSpec(
                sub_id="hybrid_shaft_bearings",
                name="High-Speed Ceramic Rotor Bearings",
                material="Si3N4 ceramic balls + GCr15 races + carbon shaft grounding ring",
                role="Supports rotor at 15,000 RPM while eliminating EDM fluting currents",
                inspection_check="Check for high-frequency EDM whistle and inspect shaft earth brush",
            ),
            SubComponentSpec(
                sub_id="resolver_angle_sensor",
                name="Variable-Reluctance Rotor Resolver",
                material="Wound laminated excitation & sine/cosine pickup stator",
                role="Feeds < 0.1 deg rotor electrical angle to traction FOC control loop",
                inspection_check="Audit sin/cos Lissajous gain balance and resolver zero offset",
            ),
        ),
        inspection_notes="Confirm phase RTD delta < 6 C, full coolant jacket bleed, and intact shaft grounding brush.",
    ),
    "reduction_gearbox": _PartMechanicalMetadata(
        subsystem="Electric Drive Unit (EDU)",
        dimensions_mm=PartDimensionsMm(length_mm=360.0, width_mm=280.0, height_mm=255.0),
        material_spec="Die-cast ADC12 rib-stiffened case, 20MnCr5 case-hardened ground helical gears",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=125.0, nominal_c=68.0),
        mount_zone="Integrated E-Axle Bolted to PMSM Drive End Flange",
        sub_components=(
            SubComponentSpec(
                sub_id="input_pinion_shaft",
                name="High-Speed Helical Input Pinion",
                material="Carburized 20MnCr5 alloy steel (60 HRC) with micro-ground flanks",
                role="Transfers up to 14,500 RPM motor rotation into first-stage reduction",
                inspection_check="Inspect input spline wear and check gear whine NVH spectrum",
            ),
            SubComponentSpec(
                sub_id="intermediate_gear_pair",
                name="Layshaft & Helical Bull Gearset",
                material="Forged case-hardened steel with bidirectional coast-flank crowning",
                role="Sustains high forward launch and full regenerative deceleration torque",
                inspection_check="Check magnetic drain plug for ferrous micro-spalling debris",
            ),
            SubComponentSpec(
                sub_id="open_bevel_differential",
                name="4-Pinion Open Differential Carrier",
                material="SG iron differential housing + forged 4-spider bevel gears",
                role="Splits axle drive torque smoothly across LH and RH CV half-shafts",
                inspection_check="Measure differential backlash and axle side-gear endplay",
            ),
            SubComponentSpec(
                sub_id="park_pawl_lubrication",
                name="Park Pawl Actuator & ATF Seal Galleries",
                material="Sintered alloy parking pawl + dual-lip FKM Viton axle oil seals",
                role="Locks driveline mechanically in Park and distributes EV ATF splash flow",
                inspection_check="Inspect CV stub-shaft Viton seals for oil seep and verify oil fill",
            ),
        ),
        inspection_notes="Inspect magnetic sump plug every 30,000 km; helical gear whine shift signals bearing preload wear.",
    ),
    "traction_inverter": _PartMechanicalMetadata(
        subsystem="Electric Drive Unit (EDU)",
        dimensions_mm=PartDimensionsMm(length_mm=295.0, width_mm=235.0, height_mm=98.0),
        material_spec="AlSiC pin-fin cold baseplate, Si3N4 DCB ceramic substrate, laminated Cu busbar",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=145.0, nominal_c=74.0),
        mount_zone="Piggybacked Above E-Axle Motor HV Phase Terminal Box",
        sub_components=(
            SubComponentSpec(
                sub_id="six_pack_power_stage",
                name="3-Phase IGBT / SiC Half-Bridge Module",
                material="Si Trench IGBT or SiC MOSFET dies sintered onto Cu/Si3N4 DCB",
                role="Synthesizes 10-24 kHz 3-phase PWM current from 320-400V DC bus",
                inspection_check="Audit NTC junction-to-coolant rise and phase saturation voltage",
            ),
            SubComponentSpec(
                sub_id="dc_link_film_cap",
                name="Low-ESL DC-Link Film Capacitor Bank",
                material="Self-healing metallized polypropylene film (480-650 uF)",
                role="Absorbs switching ripple currents and damps DC-bus inductive overshoot",
                inspection_check="Inspect bus voltage ripple delta under steep uphill launch",
            ),
            SubComponentSpec(
                sub_id="isolated_gate_drivers",
                name="Gate Driver & Desaturation PCB",
                material="Coreless transformer drivers + Miller clamp + ASC safety logic",
                role="Switches power dies cleanly with < 1.5 us short-circuit desat trip",
                inspection_check="Confirm +/-15V isolated bias rails and clear desat fault flags",
            ),
            SubComponentSpec(
                sub_id="phase_current_sensors",
                name="Closed-Loop Hall Phase Current Sensors",
                material="Permalloy flux core + linear Hall ASIC on U/V/W busbars",
                role="Closes 20 kHz FOC d-q torque current control loops",
                inspection_check="Verify zero-current offset calibration while contactors are open",
            ),
        ),
        inspection_notes="Monitor inverter-to-coolant delta-T closely; glycol scale buildup impairs AlSiC pin-fin convection first.",
    ),
    "hv_busbar_harness": _PartMechanicalMetadata(
        subsystem="Electric Drive Unit (EDU)",
        dimensions_mm=PartDimensionsMm(length_mm=1850.0, width_mm=420.0, height_mm=85.0),
        material_spec="50 mm2 XLPE orange cross-linked insulated copper with 360-deg EMI braid",
        operating_temp_c=OperatingTempRange(min_c=-40.0, max_c=150.0, nominal_c=56.0),
        mount_zone="Underbody Protected Tunnel Spine & Firewall Pass-Through",
        sub_components=(
            SubComponentSpec(
                sub_id="hv_shielded_conductors",
                name="XLPE Orange Screened HV+/HV- Feeders",
                material="Fine-strand Cu core + double XLPE sheath + tinned Cu braid",
                role="Transfers traction current from battery pack to PDU and aux HV loads",
                inspection_check="Megger 500V insulation test and check 360-deg shield ground bonds",
            ),
            SubComponentSpec(
                sub_id="hvil_interlock_loop",
                name="HVIL Interlock Continuity Loop",
                material="22 AWG daisy-chained pilot contacts inside every HV hood",
                role="Forces immediate HV contactor drop if any connector backs out or unlatches",
                inspection_check="Measure end-to-end HVIL loop resistance (< 5 Ohm) during latch test",
            ),
            SubComponentSpec(
                sub_id="three_phase_ac_whips",
                name="Inverter-to-Motor 3-Phase Shielded Whips",
                material="Flexible shielded U/V/W Cu conductors or bolted solid busbars",
                role="Delivers up to 380 A RMS PWM phase current into motor terminals",
                inspection_check="Verify M8 terminal paint marks and orange outer sleeve abrasion",
            ),
            SubComponentSpec(
                sub_id="corrugated_underfloor_loom",
                name="PA12 Conduit & Firewall Strain Glands",
                material="Split PA12 corrugated armor + silicone strain-relief glands",
                role="Protects HV conductors from gravel strikes, monsoon spray, and flex",
                inspection_check="Check underfloor P-clips and conduit seams past speed-breaker rubs",
            ),
        ),
        inspection_notes="Replace any HV cable with compromised orange insulation; never repair high-voltage harnesses with electrical tape.",
    ),
    # Subsystem 3: Power Electronics
    "vcu_controller": _PartMechanicalMetadata(
        subsystem="Power Electronics",
        dimensions_mm=PartDimensionsMm(length_mm=195.0, width_mm=142.0, height_mm=38.0),
        material_spec="Sealed anodized 5052 aluminum enclosure with automotive conformal PCB",
        operating_temp_c=OperatingTempRange(min_c=-40.0, max_c=85.0, nominal_c=46.0),
        mount_zone="Interior Right-Hand Kick Panel / Firewall E-Box",
        sub_components=(
            SubComponentSpec(
                sub_id="tricore_compute_soc",
                name="32-Bit Vehicle Supervisor MCU",
                material="Dual-core lockstep automotive MCU (300 MHz) + hardware HSM",
                role="Arbitrates torque curves, drive modes, regen maps, and thermal derates",
                inspection_check="Inspect RTOS CPU headroom (< 85%) and safety watchdog history",
            ),
            SubComponentSpec(
                sub_id="pedal_dual_hall_adc",
                name="Dual APPS Pedal Plausibility Front-End",
                material="Isolated 5V ratiometric dual-ADC input conditioning",
                role="Cross-checks redundant accelerator Hall tracks and brake override priority",
                inspection_check="Verify APPS1/APPS2 2:1 voltage tracking across full pedal stroke",
            ),
            SubComponentSpec(
                sub_id="can_lin_gateway",
                name="Quad CAN-FD & LIN Matrix Gateway",
                material="ISO 11898-2 transceivers + smart wake-capable SBC",
                role="Routes deterministic torque/thermal frames across EV powertrain CAN buses",
                inspection_check="Check CAN bus load (< 55%) and zero error-passive frames",
            ),
            SubComponentSpec(
                sub_id="wake_sleep_pmic",
                name="12V Power Sequencer & Sleep PMIC",
                material="Automotive ultra-low-Iq system basis chip (< 120 uA)",
                role="Manages HV wake triggers from key fob, charge pilot, and remote TCU",
                inspection_check="Measure parked 12V sleep quiescent current (< 25 mA after 10 min)",
            ),
        ),
        inspection_notes="Verify CAN-FD error counters remain zero and CPU utilization stays well below thermal clock-throttling limits.",
    ),
    "hv_pdu_junction": _PartMechanicalMetadata(
        subsystem="Power Electronics",
        dimensions_mm=PartDimensionsMm(length_mm=265.0, width_mm=190.0, height_mm=96.0),
        material_spec="PPS-GF40 high-CTI arc-resistant carrier inside stamped galvanized steel cover",
        operating_temp_c=OperatingTempRange(min_c=-40.0, max_c=105.0, nominal_c=54.0),
        mount_zone="Front Powertrain Frame Rail / Above Battery Header",
        sub_components=(
            SubComponentSpec(
                sub_id="main_hv_contactors",
                name="Ceramic Gas-Filled Main HV Contactors",
                material="Hydrogen-quenched Cu contact chambers + economizer PWM coils",
                role="Isolates or couples HV+ and HV- traction rails safely under VCU logic",
                inspection_check="Measure contact millivolt drop at 100 A and coil holding current",
            ),
            SubComponentSpec(
                sub_id="precharge_resistor_relay",
                name="Precharge Relay & Pulse Power Resistor",
                material="Aluminum-housed wirewound 40 Ohm resistor + aux relay",
                role="Ramps inverter DC-link cap voltage safely before closing main HV+ contactor",
                inspection_check="Audit precharge ramp duration (180-350 ms) and resistor recovery",
            ),
            SubComponentSpec(
                sub_id="auxiliary_hv_fuses",
                name="Fast HV Branch Fuses (OBC, HVAC, PTC, DCDC)",
                material="Silica-filled ceramic fast-acting semiconductor fuses",
                role="Isolates auxiliary HV load faults without blacking out main traction bus",
                inspection_check="Inspect fuse-holder stud torque and discoloration around lugs",
            ),
            SubComponentSpec(
                sub_id="contactor_weld_sense",
                name="Aux Mirror Contact & Weld Sense Bridge",
                material="Mechanically linked micro-switches + sense amplifier",
                role="Detects stuck/welded main contacts during every key-off shutdown test",
                inspection_check="Confirm weld-diagnostic cycle passes cleanly at power-down",
            ),
        ),
        inspection_notes="Sustained DC fast charging stresses HV+ contactor blades; inspect if contactor temp exceeds ambient by > 35 C.",
    ),
    "dcdc_converter": _PartMechanicalMetadata(
        subsystem="Power Electronics",
        dimensions_mm=PartDimensionsMm(length_mm=235.0, width_mm=178.0, height_mm=68.0),
        material_spec="Die-cast ADC12 liquid-cooled housing with thermally potted magnetics",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=85.0, nominal_c=58.0),
        mount_zone="Front Bay Aux Stack (Integrated or Adjacent to OBC)",
        sub_components=(
            SubComponentSpec(
                sub_id="hv_full_bridge_stage",
                name="ZVS Phase-Shifted Primary HV Bridge",
                material="650V superjunction MOSFET bridge + planar resonant inductor",
                role="Chops 280-420V HV bus at high frequency with zero-voltage soft switching",
                inspection_check="Verify primary baseplate thermal headroom above 1.5 kW load",
            ),
            SubComponentSpec(
                sub_id="sync_rectifier_bus",
                name="12V Synchronous Rectifier Busbar",
                material="Parallel low-Rds 40V MOSFETs soldered onto heavy Cu inlay PCB",
                role="Outputs up to 180 A steady @ 13.8-14.4 V to EPS, ABS, cabin, and 12V batt",
                inspection_check="Check 12V B+ stud torque and output ripple voltage (< 250 mVpp)",
            ),
            SubComponentSpec(
                sub_id="galvanic_iso_xfmr",
                name="Planar Step-Down Isolation Transformer",
                material="Low-loss ferrite core + stamped copper foil secondary windings",
                role="Provides > 2.5 kVrms safety galvanic isolation between HV bus and 12V ground",
                inspection_check="Confirm HV-to-12V dielectric withstand during component test",
            ),
            SubComponentSpec(
                sub_id="current_foldback_dsp",
                name="Smart Float Trim & Reverse-Current DSP",
                material="Fixed-point DSP regulator + active OR-ing MOSFET switch",
                role="Adjusts float voltage (13.4V AGM / 13.8V LFP) by 12V sensor temperature",
                inspection_check="Verify automatic parked 12V recharge wake thresholds",
            ),
        ),
        inspection_notes="Confirm output holds >= 13.8V when EPS steering peak (55+ A) and cooling fan peak overlap.",
    ),
    "aux_12v_battery": _PartMechanicalMetadata(
        subsystem="Power Electronics",
        dimensions_mm=PartDimensionsMm(length_mm=207.0, width_mm=175.0, height_mm=190.0),
        material_spec="DIN B20 PP copolymer casing; AGM PbCa glass-mat or 4S LiFePO4 pack",
        operating_temp_c=OperatingTempRange(min_c=-25.0, max_c=60.0, nominal_c=34.0),
        mount_zone="Front Motor Compartment Left Tray (Ventilated Bracket)",
        sub_components=(
            SubComponentSpec(
                sub_id="aux_cell_stack",
                name="AGM PbCa Plates or 4S LFP Cell Block",
                material="Absorbed glass-mat PbO2/Pb grids or 4S prismatic LiFePO4 cells",
                role="Supplies key-off standby, wakes VCU, and energizes HV contactor coils",
                inspection_check="Measure open-circuit voltage (> 12.6V) and internal ESR (< 8 mOhm)",
            ),
            SubComponentSpec(
                sub_id="ibs_current_sensor",
                name="Negative-Post Intelligent Battery Sensor",
                material="Low-ohm shunt + LIN voltage/temperature/SoC telemetry ASIC",
                role="Tracks 12V SoC, surge load sag, and state-of-health for HV top-up requests",
                inspection_check="Check negative terminal clamp tightness and LIN connector seal",
            ),
            SubComponentSpec(
                sub_id="pyro_or_fusible_link",
                name="Main 12V Bus MIDI/MEGA Fuse Block",
                material="Bolt-down zinc-alloy high-current fuse manifold (EPS 80A / ABS 60A)",
                role="Protects heavy transient 12V actuators against harness dead-shorts",
                inspection_check="Inspect stud corrosion and heat discoloration around EPS 80A link",
            ),
            SubComponentSpec(
                sub_id="hold_down_tray",
                name="Anti-Vibration Tray & Thermal Skirt",
                material="GF nylon tray + heat-reflective sleeve + steel J-clamp",
                role="Prevents vibration shedding on rough roads and shields under-hood heat",
                inspection_check="Verify zero battery movement and snug J-bolt clamping",
            ),
        ),
        inspection_notes="Indian ambient > 42 C accelerates AGM sulfation; schedule automated HV-to-12V wakes before SoC falls below 70%.",
    ),
    # Subsystem 4: Thermal Management
    "cooling_loop": _PartMechanicalMetadata(
        subsystem="Thermal Management",
        dimensions_mm=PartDimensionsMm(length_mm=980.0, width_mm=620.0, height_mm=240.0),
        material_spec="Low-permeation EPDM glycol hoses, PPA-GF35 valve body, 316L brazed plate chiller",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=95.0, nominal_c=36.0),
        mount_zone="Front Bay Pump Rack & Underbody Pack Supply/Return Rails",
        sub_components=(
            SubComponentSpec(
                sub_id="brushless_coolant_pumps",
                name="12V BLDC Centrifugal Coolant Pumps",
                material="PPS composite impeller + wet-rotor canned BLDC motor (8-22 L/min)",
                role="Pumps low-conductivity 50:50 OAT glycol across pack, e-axle, and chiller",
                inspection_check="Verify PWM pump speed telemetry and absence of air cavitation noise",
            ),
            SubComponentSpec(
                sub_id="proportional_4way_valve",
                name="Multi-Port 4-Way Thermal Mixing Valve",
                material="Stepper motor + PTFE rotary spool in glass-filled PPA housing",
                role="Routes series/parallel loops for passive cooling, active chill, or pack warm",
                inspection_check="Run diagnostic valve end-stop sweep and check actuator feedback",
            ),
            SubComponentSpec(
                sub_id="brazed_plate_chiller",
                name="Refrigerant-to-Glycol Brazed Chiller",
                material="Vacuum-brazed 316L stainless plates + proportional EXV",
                role="Dumps battery glycol heat directly into the active R1234yf AC cycle",
                inspection_check="Measure coolant delta-T across chiller during 50+ kW fast charge",
            ),
            SubComponentSpec(
                sub_id="pressurized_degas_tank",
                name="Pressurized Degas & Expansion Reservoir",
                material="Translucent PP tank + 1.4 bar cap + reed float level sensor",
                role="Maintains loop pressure and bleeds micro-bubbles from battery cold plate",
                inspection_check="Verify low-conductivity EV coolant level (< 100 uS/cm fluid spec)",
            ),
        ),
        inspection_notes="Never mix standard automotive antifreeze or tap water; elevated glycol conductivity causes HV isolation faults.",
    ),
    "hvac_heat_pump": _PartMechanicalMetadata(
        subsystem="Thermal Management",
        dimensions_mm=PartDimensionsMm(length_mm=640.0, width_mm=460.0, height_mm=310.0),
        material_spec="AlSi12 electric scroll compressor, brazed Al cores, PBT-GF cabin HVAC housing",
        operating_temp_c=OperatingTempRange(min_c=-25.0, max_c=90.0, nominal_c=40.0),
        mount_zone="Front Cradle (HV Compressor) & Firewall Cabin Plenum (HVAC Box)",
        sub_components=(
            SubComponentSpec(
                sub_id="hv_scroll_compressor",
                name="HV Variable-Speed Scroll Compressor",
                material="AlSi12 housing + integrated 380V inverter + precision orbiting scroll",
                role="Compresses R1234yf refrigerant for dual cabin AC and battery chiller",
                inspection_check="Confirm non-conductive POE oil spec only and listen for scroll knock",
            ),
            SubComponentSpec(
                sub_id="ptc_coolant_or_air_heater",
                name="HV Ceramic PTC Heater / Heat Core",
                material="Self-regulating BaTiO3 ceramic stones + corrugated aluminum fins",
                role="Provides rapid cabin demisting and winter battery preconditioning",
                inspection_check="Check HV PTC element insulation resistance and staged current steps",
            ),
            SubComponentSpec(
                sub_id="exv_solenoid_manifold",
                name="Heat-Pump EXV & Reversing Valve Block",
                material="Stepper-actuated brass needles + PT pressure/temp transducers",
                role="Balances refrigerant flow between cabin evaporator and battery chiller",
                inspection_check="Audit high/low side refrigerant pressures during full cooling soak",
            ),
            SubComponentSpec(
                sub_id="cabin_blower_hepa",
                name="BLDC Cabin Blower & PM2.5 Carbon Filter",
                material="Balanced PA impeller + brushless PWM driver + pleated HEPA media",
                role="Delivers quiet cabin airflow and filters urban Indian dust and PM2.5",
                inspection_check="Inspect filter pressure drop and leaf debris every 10,000 km",
            ),
        ),
        inspection_notes="Maintain clean refrigerant charge and strict POE compressor oil dielectric purity for reliable chiller handoff.",
    ),
    "radiator_fan_module": _PartMechanicalMetadata(
        subsystem="Thermal Management",
        dimensions_mm=PartDimensionsMm(length_mm=690.0, width_mm=135.0, height_mm=430.0),
        material_spec="Brazed 3003 Al micro-channel cores + PA66-GF30 shrouded brushless axial fan",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=105.0, nominal_c=52.0),
        mount_zone="Front Bumper Crash Beam Cooling Module Carrier",
        sub_components=(
            SubComponentSpec(
                sub_id="microchannel_radiator",
                name="Low-Temp Aluminum Glycol Radiator",
                material="Brazed 3003 Al flat tubes with high-density louvered fins",
                role="Rejects PMSM motor, traction inverter, and OBC heat to front ram air",
                inspection_check="Inspect lower core rows for flattened fins or monsoon mud clogging",
            ),
            SubComponentSpec(
                sub_id="ac_subcooler_condenser",
                name="Subcooling Micro-Port AC Condenser",
                material="Extruded multi-port 3003 Al + integrated desiccant drier column",
                role="Condenses compressed R1234yf under 45+ C Indian urban gridlock heat",
                inspection_check="Measure air-on-vs-air-off condenser delta under idle AC max test",
            ),
            SubComponentSpec(
                sub_id="pwm_brushless_fan",
                name="Brushless PWM Puller Fan & Shroud",
                material="Swept PA66-GF30 rotor blades + sealed Hall-commutated hub motor",
                role="Pulls dense forced cooling airflow during slow crawl and DC charging",
                inspection_check="Command 20%->100% PWM sweep and check blade-to-shroud clearance",
            ),
            SubComponentSpec(
                sub_id="active_grille_shutters",
                name="Lower Aero Grill Shutters & Debris Screen",
                material="Stepper-driven PP blades + coarse gravel mesh",
                role="Closes above 65 km/h to cut drag when cooling demand allows",
                inspection_check="Verify actuator pivots open smoothly without mud binding",
            ),
        ),
        inspection_notes="Even 25% dust blockage on the condenser face sharply elevates AC head pressure and triggers summer DCFC throttling.",
    ),
    "battery_thermal_plate": _PartMechanicalMetadata(
        subsystem="Thermal Management",
        dimensions_mm=PartDimensionsMm(length_mm=1520.0, width_mm=1080.0, height_mm=28.0),
        material_spec="Vacuum-brazed 3003 aluminum serpentine dual-channel cold plate + 2.8 W/mK TIM",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=75.0, nominal_c=31.0),
        mount_zone="Pack Internal Sub-Floor Beneath Cell Modules",
        sub_components=(
            SubComponentSpec(
                sub_id="serpentine_microchannels",
                name="Brazed Aluminum Serpentine Cold Plate",
                material="Cladded 3003 Al plates with internal dimple turbulator channels",
                role="Transfers heat uniformly out of cell bases during high C-rate load",
                inspection_check="Perform 2.2 bar helium/air pressure-decay leak check inside pack",
            ),
            SubComponentSpec(
                sub_id="tim_gap_filler_layer",
                name="Dielectric Structural TIM Gap Pad",
                material="2.8 W/mK silicone/PU thermal interface (> 10 kV/mm breakdown)",
                role="Eliminates air gaps between cell module bases and Al plate",
                inspection_check="Track thermal resistance drift (C/kW) across high-rate sessions",
            ),
            SubComponentSpec(
                sub_id="split_flow_manifolds",
                name="Parallel Coolant Distribution Manifold",
                material="PA66-GF35 quick-connects + dual fluorosilicone O-rings",
                role="Balances glycol mass flow equally across parallel left/right cell zones",
                inspection_check="Inspect internal quick-connect clips for weep or salt crust",
            ),
            SubComponentSpec(
                sub_id="underplate_aerogel_pad",
                name="Under-Plate Aerogel Thermal Blanket",
                material="2 mm silica aerogel glass-fiber felt barrier",
                role="Insulates bottom of cold plate against 65 C sun-baked tarmac radiation",
                inspection_check="Verify blanket stays dry and intact during skid-plate service",
            ),
        ),
        inspection_notes="Dual-channel cold plates cut module delta-T by ~33% during 100 kW fast charging and delay thermal derating.",
    ),
    # Subsystem 5: Chassis/Suspension/Brakes
    "brake_system": _PartMechanicalMetadata(
        subsystem="Chassis/Suspension/Brakes",
        dimensions_mm=PartDimensionsMm(length_mm=330.0, width_mm=330.0, height_mm=118.0),
        material_spec="FNC-treated GG25 high-carbon ventilated cast-iron discs, Al calipers, NAO pads",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=650.0, nominal_c=85.0),
        mount_zone="4-Corner Steering Knuckles & Rear Axle Hubs",
        sub_components=(
            SubComponentSpec(
                sub_id="ventilated_rotors",
                name="High-Carbon FNC Ventilated Brake Discs",
                material="GG25 grey cast iron + ferritic-nitrocarburized anti-rust skin",
                role="Handles emergency deceleration and wet ghat braking without rotor rust",
                inspection_check="Measure lateral disc runout (< 0.05 mm) and surface rust pitting",
            ),
            SubComponentSpec(
                sub_id="calipers_and_copper_free_pads",
                name="Low-Drag Calipers & Copper-Free NAO Pads",
                material="Nodular iron/Al floating body + ceramic copper-free friction pad",
                role="Retracts cleanly to eliminate parasitic brake drag while giving linear bite",
                inspection_check="Check caliper guide-pin boot suppleness and pad thickness >= 3 mm",
            ),
            SubComponentSpec(
                sub_id="epb_rear_actuators",
                name="Integrated Rear EPB Motor Actuators",
                material="Planetary gear-motor + ball-screw piston clamp mechanism",
                role="Provides automatic hill-hold and redundant emergency dynamic braking",
                inspection_check="Verify symmetrical LH/RH EPB clamping motor peak amperage",
            ),
            SubComponentSpec(
                sub_id="braided_brake_hoses",
                name="DOT 5.1 Low-Viscosity Hydraulic Hoses",
                material="Reinforced EPDM hose matrix + zinc-nickel flare fittings",
                role="Delivers crisp hydraulic modulation across -10 C to 120 C caliper heat",
                inspection_check="Flush DOT 5.1 fluid every 24 months and inspect hose abrasion",
            ),
        ),
        inspection_notes="Heavy EV regen leaves rear friction pads under-used; apply periodic firm stops in monsoon to sweep rotors clean.",
    ),
    "abs_esp_module": _PartMechanicalMetadata(
        subsystem="Chassis/Suspension/Brakes",
        dimensions_mm=PartDimensionsMm(length_mm=152.0, width_mm=118.0, height_mm=112.0),
        material_spec="Forged 6082-T6 aluminum HCU valve block + hermetically potted PBT ECU",
        operating_temp_c=OperatingTempRange(min_c=-40.0, max_c=125.0, nominal_c=50.0),
        mount_zone="Right-Hand Bulkhead Brake Booster Carrier",
        sub_components=(
            SubComponentSpec(
                sub_id="forged_hcu_valve_block",
                name="12-Solenoid Hydraulic Control Block",
                material="Forged 6082-T6 Al block + proportional inlet/outlet solenoid valves",
                role="Modulates per-wheel hydraulic pressure at up to 180 bar within 15 ms",
                inspection_check="Cycle HCU bleed valves via scan tool during DOT 5.1 replacement",
            ),
            SubComponentSpec(
                sub_id="brushless_return_pump",
                name="Return Pump & Decoupled iBooster Actuator",
                material="Eccentric multi-piston pump + pedal-feel travel simulator",
                role="Blends up to 0.30 g electric regen seamlessly before mechanical pad touch",
                inspection_check="Check accumulator hold pressure and pedal-feel simulator stroke",
            ),
            SubComponentSpec(
                sub_id="wss_tone_ring_pickups",
                name="Active Magnetoresistive Wheel Speed Sensors",
                material="AMR sensor probes + multipole magnetic hub bearing encoder rings",
                role="Measures individual wheel slip at 1 kHz for ABS, TCS, and regen safety",
                inspection_check="Clean magnetic encoder face of iron dust and check wire grommets",
            ),
            SubComponentSpec(
                sub_id="integrated_6dof_imu",
                name="6-DOF Yaw-Rate & Inertial Cluster",
                material="MEMS 3-axis accelerometer + yaw gyro on vibration-damped PCB",
                role="Triggers stability torque vectoring and hill-descent hold accurately",
                inspection_check="Perform zero-point SAS/IMU calibration after suspension alignment",
            ),
        ),
        inspection_notes="iBooster decoupled braking recovers noticeably more downhill energy while reducing thermal brake fade.",
    ),
    "suspension_struts": _PartMechanicalMetadata(
        subsystem="Chassis/Suspension/Brakes",
        dimensions_mm=PartDimensionsMm(length_mm=585.0, width_mm=210.0, height_mm=210.0),
        material_spec="Cold-drawn S45C damper tubes, Cr-Si alloy springs, hydraulic rubber bushings",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=110.0, nominal_c=42.0),
        mount_zone="4-Corner Shock Towers & Hydroformed Front/Rear Subframes",
        sub_components=(
            SubComponentSpec(
                sub_id="fsv_or_twintube_dampers",
                name="FSD / Gas-Pressurized Strut Cartridges",
                material="Hard-chromed rod + dual-tube or FSV valve stack + HRS stop",
                role="Damps heavier EV curb weight over sharp potholes and highway crests",
                inspection_check="Inspect strut piston rod seal for oil film or top-mount bearing play",
            ),
            SubComponentSpec(
                sub_id="cr_si_coil_springs",
                name="High-Tensile Cr-Si Helical Coil Springs",
                material="Shot-peened 55CrSi steel + zinc-rich epoxy powder coating",
                role="Supports +250-350 kg EV pack mass while holding 185-205 mm ground clearance",
                inspection_check="Check lower rubber spring isolator sleeves for gravel wear-through",
            ),
            SubComponentSpec(
                sub_id="hydro_subframe_bushings",
                name="Hydraulic Compliance Control-Arm Bushings",
                material="Dual-durometer NR/BR rubber + internal fluid damping chamber",
                role="Filters harsh expansion joints and unscientific rumble-strip chatter",
                inspection_check="Pry-inspect rear compliance bushing voids for radial rubber tearing",
            ),
            SubComponentSpec(
                sub_id="anti_roll_stabilizers",
                name="Tubular Stabilizer Bar & Forged Drop Links",
                material="Hollow spring-steel torsion bar + POM-lined ball-joint links",
                role="Controls body roll during aggressive ghat cornering transitions",
                inspection_check="Inspect stabilizer link dust boots and D-clamp knocks over ruts",
            ),
        ),
        inspection_notes="Heavy pothole impacts wear front top-mount thrust bearings and drop links first; inspect toe/camber every 15,000 km.",
    ),
    "tyres_hubs": _PartMechanicalMetadata(
        subsystem="Chassis/Suspension/Brakes",
        dimensions_mm=PartDimensionsMm(length_mm=675.0, width_mm=215.0, height_mm=675.0),
        material_spec="High-silica low-RR compound + acoustic PU foam; flow-formed A356.2 alloy wheel",
        operating_temp_c=OperatingTempRange(min_c=-20.0, max_c=95.0, nominal_c=48.0),
        mount_zone="4x5-Lug Hub Flanges (M12x1.5 @ 115 Nm)",
        sub_components=(
            SubComponentSpec(
                sub_id="ev_hl_carcass_tyre",
                name="EV HL Silica Carcass & Foam Tyre",
                material="Silica tread compound + reinforced aramid belt + PU cavity foam",
                role="Delivers low rolling resistance (Crr 0.0068-0.0076) and low road boom",
                inspection_check="Inspect inner shoulder torque wear and maintain tread >= 3.0 mm",
            ),
            SubComponentSpec(
                sub_id="aero_alloy_wheel",
                name="Aero-Clad Flow-Formed Alloy Wheel",
                material="A356.2 heat-treated Al + snapped PC/ABS flush aero covers",
                role="Reduces wheel-well vortex drag while stiffening lateral cornering bite",
                inspection_check="Verify inner rim barrel roundness after pothole hits and torque 115 Nm",
            ),
            SubComponentSpec(
                sub_id="gen3_hub_bearing",
                name="Sealed Gen-3 Flanged Wheel Bearing",
                material="Induction-hardened bearing steel + triple-lip mud seal + encoder",
                role="Handles 1,650-2,050 kg cornering & wet braking loads maintenance-free",
                inspection_check="Spin-listen for dry bearing rumble and test axial hub play",
            ),
            SubComponentSpec(
                sub_id="itpms_valve_transducers",
                name="433 MHz Internal Pressure/Temp iTPMS",
                material="Automotive MEMS pressure sensor + integral 8-year lithium cell",
                role="Streams live corner PSI and tyre casing temp to driver cluster",
                inspection_check="Re-index wheel positions after 10,000 km front-to-rear rotation",
            ),
        ),
        inspection_notes="Instant electric drive torque accelerates front outer-shoulder wear ~1.4x; rotate front-to-rear every 8,000-10,000 km.",
    ),
    # Subsystem 6: Body/Aero/ADAS
    "body_safety_cage": _PartMechanicalMetadata(
        subsystem="Body/Aero/ADAS",
        dimensions_mm=PartDimensionsMm(length_mm=3820.0, width_mm=1760.0, height_mm=1490.0),
        material_spec="DP600/DP980 AHSS + 1500 MPa press-hardened boron UHSS B-pillars & rocker sills",
        operating_temp_c=OperatingTempRange(min_c=-40.0, max_c=95.0, nominal_c=32.0),
        mount_zone="Full Monocoque BIW Structure & Underfloor Pack Ladder Cradle",
        sub_components=(
            SubComponentSpec(
                sub_id="boron_side_rockers",
                name="1500 MPa Boron UHSS Rocker Sills",
                material="Press-hardened Usibor 22MnB5 hot-stamped multi-cell box profiles",
                role="Protects underfloor battery cells during 32 km/h rigid side-pole impacts",
                inspection_check="Check rocker pinch-welds and dedicated lift-pad geometry on hoist",
            ),
            SubComponentSpec(
                sub_id="front_crash_rails",
                name="Multi-Stage Front Crash Rails & Crush Boxes",
                material="DP780 variable-gauge steel rails + bolt-on 6060-T6 Al crash cans",
                role="Absorbs 64 km/h offset frontal crash energy ahead of HV bay",
                inspection_check="Inspect bumper cross-beam symmetry and crash-box bolt alignment",
            ),
            SubComponentSpec(
                sub_id="underfloor_crossmembers",
                name="Cross-Car Pack Structural Crossmembers",
                material="Roll-formed 1180 MPa martensitic steel hat-section beams",
                role="Delivers > 24,000 Nm/deg BIW torsional rigidity and pack load sharing",
                inspection_check="Audit pack-to-rail shear fastener paint marks after heavy impacts",
            ),
            SubComponentSpec(
                sub_id="ecoat_cavity_sealing",
                name="Cathodic E-Coat & Cavity Wax Barrier",
                material="Zinc-phosphate primer + structural epoxy adhesive + hot-melt wax",
                role="Shields structural spot-welds against coastal salt and water wading",
                inspection_check="Inspect wheel-arch hem sealer and sill drain slots every service",
            ),
        ),
        inspection_notes="Sustained twisting over degraded hill tracks drives cage MPa fatigue; hoist ONLY via reinforced rocker lift pads.",
    ),
    "underbody_skid_plate": _PartMechanicalMetadata(
        subsystem="Body/Aero/ADAS",
        dimensions_mm=PartDimensionsMm(length_mm=1740.0, width_mm=1260.0, height_mm=24.0),
        material_spec="2.0 mm DP590 coated steel or 4.5 mm CFRP/Aramid honeycomb composite shield",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=110.0, nominal_c=38.0),
        mount_zone="Lowest Underbody Belly Plane Below HV Pack (10 Shear Mounts)",
        sub_components=(
            SubComponentSpec(
                sub_id="ballistic_strike_skin",
                name="Bottom Speed-Breaker & Stone Armor Skin",
                material="2 mm coated DP590 steel or woven glass/aramid-epoxy laminate",
                role="Deflects unscientific tall speed-breakers and 100 km/h highway ballast",
                inspection_check="Measure scrape gouges (> 2.5 mm composite fraying requires swap)",
            ),
            SubComponentSpec(
                sub_id="crush_energy_core",
                name="Compressible Honeycomb Stand-Off Core",
                material="12 mm aluminum or PP honeycomb crush spacer above lower lid",
                role="Spreads concentrated stone impacts 12x wider before touching pack tray",
                inspection_check="Check leading-edge crush marks during underbody lift checks",
            ),
            SubComponentSpec(
                sub_id="aero_flush_diffuser",
                name="Flush Underbody Aero Strakes & Exit",
                material="Molded low-drag venturi channels along rear pack wake",
                role="Cuts underbody air turbulence (-0.008 Cd) for extra expressway range",
                inspection_check="Confirm rear exit clips remain latched after flooded-road crossings",
            ),
            SubComponentSpec(
                sub_id="hydrostatic_standoffs",
                name="Galvanic Isolation & Monsoon Drain Slots",
                material="EPDM dielectric standoffs + chamfered forward-shed slots",
                role="Stops dissimilar steel-aluminum corrosion and drains trapped storm water",
                inspection_check="Verify EPDM spacers sit intact between steel skid plate and Al pack",
            ),
        ),
        inspection_notes="Essential protection against sharp speed-breakers; deep impact creases beneath front cell modules warrant borescope scan.",
    ),
    "eps_steering_rack": _PartMechanicalMetadata(
        subsystem="Body/Aero/ADAS",
        dimensions_mm=PartDimensionsMm(length_mm=1180.0, width_mm=165.0, height_mm=155.0),
        material_spec="Die-cast ADC12 housing, induction-hardened SCM440 steel toothed rack bar",
        operating_temp_c=OperatingTempRange(min_c=-35.0, max_c=115.0, nominal_c=48.0),
        mount_zone="Front Subframe Rear Crossmember (Column or Dual-Pinion Rack)",
        sub_components=(
            SubComponentSpec(
                sub_id="bldc_assist_motor",
                name="Brushless 12V EPS Powerpack Motor",
                material="Dual-winding 3-phase BLDC (up to 75 A) + integrated MCU",
                role="Delivers finger-light U-turn assist plus speed-variable highway feel",
                inspection_check="Monitor stationary lock-to-lock assist amperage and thermal derate",
            ),
            SubComponentSpec(
                sub_id="rack_ballscrew_drive",
                name="Precision Ball-Screw / Toothed Belt Drive",
                material="Kevlar-cord HTD belt + recirculating ball-nut carrier",
                role="Multiplies BLDC motor assist silently with zero gear backlash",
                inspection_check="Check intermediate column U-joint and rack mount bush torque",
            ),
            SubComponentSpec(
                sub_id="torsion_bar_torque_sensor",
                name="Non-Contact Magnetic Torque/Angle Sensor",
                material="Calibrated steel torsion bar + dual redundant Hall/AMR ASICs",
                role="Senses +/-0.05 Nm handwheel torque for speed-assist and ADAS lane keep",
                inspection_check="Verify steering center zero calibration and smooth torque linearity",
            ),
            SubComponentSpec(
                sub_id="tie_rod_bellows",
                name="Inner Axial Ball Joints & EPDM Bellows",
                material="Forged alloy axial ball-joints + ozone-resistant accordion boots",
                role="Seals polished steel rack teeth from flood water and fine silt ingress",
                inspection_check="Inspect rack boots carefully — a tiny split rusts the bar rapidly",
            ),
        ),
        inspection_notes="Heavy stationary dry-steering spikes 12V current > 55 A; Dual-Pinion R-EPS holds lower motor temp in hot traffic.",
    ),
    "adas_tcu_suite": _PartMechanicalMetadata(
        subsystem="Body/Aero/ADAS",
        dimensions_mm=PartDimensionsMm(length_mm=260.0, width_mm=185.0, height_mm=75.0),
        material_spec="Mg-Al die-cast ADAS heatsink box, PC-ABS radar bumper radome, shielded roof fin",
        operating_temp_c=OperatingTempRange(min_c=-30.0, max_c=85.0, nominal_c=51.0),
        mount_zone="Upper Windshield Header, Front Grille Beam & Roof Shark-Fin",
        sub_components=(
            SubComponentSpec(
                sub_id="windshield_vision_cam",
                name="Forward ADAS HDR Vision Camera",
                material="2.3-8 MP automotive CMOS sensor + windshield anti-fog mask",
                role="Classifies lanes, motorcycles, stray livestock, and pedestrians to 120 m",
                inspection_check="Keep windshield camera aperture spotless and verify heater loop",
            ),
            SubComponentSpec(
                sub_id="77ghz_corner_radars",
                name="77 GHz FMCW Front & Corner MMW Radars",
                material="MMIC radar transceiver PCB behind metallic-free radome cover",
                role="Measures object velocity vector for AEB braking, ACC, and blind-spot alerts",
                inspection_check="Confirm radar bracket plumb (< 0.5 deg) after any bumper tap",
            ),
            SubComponentSpec(
                sub_id="airbag_acms_srs",
                name="6-Airbag SRS Controller & Crash Output",
                material="Backup reserve capacitor bank (150 ms) + satellite pressure sensors",
                role="Fires airbags, pretensioners, and HV battery pyro-fuse on collision",
                inspection_check="Audit SRS health DTCs and redundant HV crash-signal continuity",
            ),
            SubComponentSpec(
                sub_id="lte_gnss_tcu_box",
                name="4G/5G eSIM TCU & NavIC/GNSS Telematics",
                material="Embedded automotive eSIM + multi-band roof antenna + Li-ion backup",
                role="Streams live diagnostics, OTA firmware, SOS eCall, and remote pre-cool",
                inspection_check="Check internal TCU emergency backup cell SoH every 4 years",
            ),
        ),
        inspection_notes="Never apply metallic grille foil over the front 77 GHz radar radome; re-calibrate camera after glass or alignment work.",
    ),
}


class PartDefinitionV2(BaseModel):
    """Definition of one component slot among the 24 Indian EV Design Studio parts."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    part_id: DesignPartId
    name: str
    category_id: CategoryId
    category_label: str
    plain_role: str
    default_spec: str
    legacy_part_id: PartId | None = None
    subsystem: SubsystemName
    dimensions_mm: PartDimensionsMm
    material_spec: str
    operating_temp_c: OperatingTempRange
    mount_zone: str
    sub_components: tuple[SubComponentSpec, ...] = Field(min_length=3)
    inspection_notes: str
    options: tuple[PartOptionV2, ...] = Field(min_length=2)

    @model_validator(mode="before")
    @classmethod
    def _populate_mechanical_metadata(cls, data: object) -> object:
        if isinstance(data, dict):
            pid = data.get("part_id")
            if isinstance(pid, str) and pid in _PART_MECHANICAL_META:
                merged = _PART_MECHANICAL_META[pid].model_dump()  # type: ignore[index]
                merged.update(data)
                return merged
        return data


DESIGN_CATEGORIES: tuple[DesignCategoryMeta, ...] = (
    DesignCategoryMeta(
        category_id="energy_charging",
        label="Energy & Charging",
        description="Stores electrical energy and manages AC/DC fast charging.",
        part_ids=("battery_pack", "bms_controller", "obc_charger", "ccs2_charge_port"),
    ),
    DesignCategoryMeta(
        category_id="powertrain_drive",
        label="Powertrain & Drive",
        description="Turns high-voltage battery power into smooth front-wheel motion.",
        part_ids=("pmsm_motor", "reduction_gearbox", "traction_inverter", "hv_busbar_harness"),
    ),
    DesignCategoryMeta(
        category_id="power_electronics",
        label="Power Electronics & Control",
        description="Coordinates driving modes, high-voltage safety switching, and 12V power.",
        part_ids=("vcu_controller", "hv_pdu_junction", "dcdc_converter", "aux_12v_battery"),
    ),
    DesignCategoryMeta(
        category_id="thermal_cabin",
        label="Thermal & Cabin",
        description="Keeps battery cells, electronics, and passengers cool in Indian summers.",
        part_ids=("cooling_loop", "hvac_heat_pump", "radiator_fan_module", "battery_thermal_plate"),
    ),
    DesignCategoryMeta(
        category_id="chassis_brakes",
        label="Chassis, Brakes & Tyres",
        description="Handles braking regen, rough road absorption, and wet monsoon grip.",
        part_ids=("brake_system", "abs_esp_module", "suspension_struts", "tyres_hubs"),
    ),
    DesignCategoryMeta(
        category_id="body_safety",
        label="Body, Safety & Smart Tech",
        description="Protects passengers and the underbody battery from impacts and bad roads.",
        part_ids=("body_safety_cage", "underbody_skid_plate", "eps_steering_rack", "adas_tcu_suite"),
    ),
)


DESIGN_PARTS_CATALOG: tuple[PartDefinitionV2, ...] = (
    # =========================================================================
    # 1. ENERGY & CHARGING (4)
    # =========================================================================
    PartDefinitionV2(
        part_id="battery_pack",
        name="Traction Battery Pack",
        category_id="energy_charging",
        category_label="Energy & Charging",
        plain_role="The main high-voltage LFP skateboard battery under the floor that stores your driving range.",
        default_spec="lfp_45",
        legacy_part_id="battery_pack",
        options=(
            PartOptionV2(
                spec_id="lfp_30",
                label="30 kWh LFP Pack",
                plain_summary="Compact 30 kWh Lithium-Iron-Phosphate battery pack built for daily city commuting.",
                india_tip="Light and affordable for city commutes, but highway speeds drain it quickly.",
                badge="Budget Pick",
                mass_kg=245.0,
                cost_inr_lakhs=3.20,
                efficiency_delta_pct=0.0,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(280.0, 380.0),
                max_temp_c=50.0,
                capacity_kwh=30.0,
                nominal_voltage_v=320.0,
                legacy_part_spec="lfp_prism",
            ),
            PartOptionV2(
                spec_id="lfp_40",
                label="40 kWh LFP Pack",
                plain_summary="Mid-size 40 kWh LFP pack balancing agile city weight with weekend trip range.",
                india_tip="Ideal size for compact EVs like Punch.ev tackling bumper-to-bumper traffic and short highway runs.",
                badge="Best for City",
                mass_kg=305.0,
                cost_inr_lakhs=4.05,
                efficiency_delta_pct=0.2,
                thermal_rating="48°C Ready",
                compatible_voltage_range=(300.0, 410.0),
                max_temp_c=52.0,
                capacity_kwh=40.0,
                nominal_voltage_v=350.0,
                legacy_part_spec="lfp_prism",
            ),
            PartOptionV2(
                spec_id="lfp_45",
                label="45 kWh LFP Pack",
                plain_summary="Versatile 45 kWh prismatic LFP pack engineered for mixed Indian city and expressway driving.",
                india_tip="LFP chemistry handles 45°C Indian summer parking and frequent fast charging without rapid wear.",
                badge="Balanced Pick",
                mass_kg=335.0,
                cost_inr_lakhs=4.50,
                efficiency_delta_pct=0.4,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(310.0, 420.0),
                max_temp_c=53.0,
                capacity_kwh=45.0,
                nominal_voltage_v=355.0,
                legacy_part_spec="lfp_prism",
            ),
            PartOptionV2(
                spec_id="lfp_49",
                label="48.8 kWh LFP Pack",
                plain_summary="Higher-energy 48.8 kWh LFP blade-cell pack designed for midsize family SUVs.",
                india_tip="Gives confident inter-city range between highway fast chargers without excessive kerb weight.",
                badge="Highway Ready",
                mass_kg=360.0,
                cost_inr_lakhs=4.90,
                efficiency_delta_pct=0.5,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(320.0, 430.0),
                max_temp_c=54.0,
                capacity_kwh=48.8,
                nominal_voltage_v=365.0,
                legacy_part_spec="lfp_prism",
            ),
            PartOptionV2(
                spec_id="lfp_61",
                label="61.1 kWh LFP Pack",
                plain_summary="Long-range 61.1 kWh high-capacity LFP pack built for full-day expressway touring.",
                india_tip="Lets you skip crowded highway chargers and run full cabin AC in summer heat with zero range anxiety.",
                badge="Max Range",
                mass_kg=445.0,
                cost_inr_lakhs=6.10,
                efficiency_delta_pct=0.6,
                thermal_rating="52°C Heavy Duty",
                compatible_voltage_range=(340.0, 450.0),
                max_temp_c=55.0,
                capacity_kwh=61.1,
                nominal_voltage_v=400.0,
                legacy_part_spec="lfp_prism",
            ),
            PartOptionV2(
                spec_id="nmc_55",
                label="55 kWh NMC-811 High-Density Pack",
                plain_summary="Energy-dense 55 kWh Nickel-Manganese-Cobalt pack delivering more kWh at lower floor weight.",
                india_tip="Lighter than LFP for agile handling and long range, though high 45°C heat accelerates degradation.",
                badge="High Energy Density",
                mass_kg=305.0,
                cost_inr_lakhs=5.65,
                efficiency_delta_pct=0.8,
                thermal_rating="46°C Liquid Required",
                compatible_voltage_range=(320.0, 445.0),
                max_temp_c=47.0,
                capacity_kwh=55.0,
                nominal_voltage_v=385.0,
                chemistry="nmc",
                legacy_part_spec="nmc_high_density",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="bms_controller",
        name="Battery Management System",
        category_id="energy_charging",
        category_label="Energy & Charging",
        plain_role="The battery's safety brain that watches every cell temperature and keeps cells balanced.",
        default_spec="bms_active_smart",
        legacy_part_id="bms_controller",
        options=(
            PartOptionV2(
                spec_id="bms_std_monitor",
                label="Standard Cell Monitor BMS",
                plain_summary="Monitors cell voltages and cuts off power if temperatures rise, using gentle passive balancing.",
                india_tip="Works fine for smaller 30-40 kWh packs plugged in overnight, though fast-charge balancing is slower.",
                badge="Budget Pick",
                mass_kg=5.5,
                cost_inr_lakhs=0.28,
                efficiency_delta_pct=0.0,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(280.0, 450.0),
                max_temp_c=65.0,
                legacy_part_spec="bms_passive",
            ),
            PartOptionV2(
                spec_id="bms_active_smart",
                label="Active Balancing Smart BMS",
                plain_summary="Actively moves energy from fuller cells to weaker ones so you never lose usable range.",
                india_tip="Essential for Indian LFP packs over 45 kWh where flat voltage curves hide cell drift until 10% SoC.",
                badge="45°C Heat Ready",
                mass_kg=6.5,
                cost_inr_lakhs=0.45,
                efficiency_delta_pct=0.8,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(280.0, 480.0),
                max_temp_c=72.0,
                legacy_part_spec="bms_active_bilateral",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="obc_charger",
        name="On-Board AC Charger",
        category_id="energy_charging",
        category_label="Energy & Charging",
        plain_role="Converts regular home wall-socket AC electricity into DC power to charge the battery.",
        default_spec="obc_7_2kw",
        legacy_part_id="obc_charger",
        options=(
            PartOptionV2(
                spec_id="obc_3_3kw",
                label="3.3 kW Standard AC Charger",
                plain_summary="Compact charger meant for ordinary 15A household sockets during overnight parking.",
                india_tip="Works in any Indian apartment 15A plug point, but takes 12+ hours to refill a 45 kWh pack.",
                badge="Budget Pick",
                mass_kg=7.0,
                cost_inr_lakhs=0.20,
                efficiency_delta_pct=-0.3,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(280.0, 450.0),
                max_temp_c=68.0,
                power_kw=3.3,
                legacy_part_spec="obc_7kw_si",
            ),
            PartOptionV2(
                spec_id="obc_7_2kw",
                label="7.2 kW Wallbox AC Charger",
                plain_summary="Single-phase wallbox charger that refills a family EV comfortably in 6 to 8 hours overnight.",
                india_tip="Matches standard Indian single-phase 7 kW home meter upgrades without tripping society breakers.",
                badge="Best for City",
                mass_kg=10.0,
                cost_inr_lakhs=0.35,
                efficiency_delta_pct=0.2,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(280.0, 450.0),
                max_temp_c=72.0,
                power_kw=7.2,
                legacy_part_spec="obc_7kw_si",
            ),
            PartOptionV2(
                spec_id="obc_11kw",
                label="11 kW Fast AC Charger",
                plain_summary="Three-phase SiC on-board charger that cuts home or office AC charging time nearly in half.",
                india_tip="Great if you have 3-phase society parking or office AC stations and want quick daytime top-ups.",
                badge="Fast AC",
                mass_kg=13.0,
                cost_inr_lakhs=0.52,
                efficiency_delta_pct=0.6,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(340.0, 480.0),
                max_temp_c=78.0,
                power_kw=11.0,
                legacy_part_spec="obc_11kw_sic",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="ccs2_charge_port",
        name="CCS2 DC / Type-2 AC Charge Inlet",
        category_id="energy_charging",
        category_label="Energy & Charging",
        plain_role="The universal Indian charging socket where home AC plugs and highway DC fast chargers connect.",
        default_spec="ccs2_65kw",
        options=(
            PartOptionV2(
                spec_id="ccs2_50kw",
                label="50 kW Rated CCS2 Inlet",
                plain_summary="Standard Indian public fast-charging socket with dual temperature sensors on the DC pins.",
                india_tip="Compatible with all 25 kW and 50 kW highway DC stations across India.",
                badge="Budget Pick",
                mass_kg=4.0,
                cost_inr_lakhs=0.12,
                efficiency_delta_pct=0.0,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(280.0, 450.0),
                max_temp_c=65.0,
                power_kw=50.0,
            ),
            PartOptionV2(
                spec_id="ccs2_65kw",
                label="65 kW Rated CCS2 Inlet",
                plain_summary="Higher-current silver-plated CCS2 port enabling 10-80% DC top-ups in under 40 minutes.",
                india_tip="Handles 60-65 kW highway chargers safely even in 45°C noon heat without pin thermal throttling.",
                badge="45°C Heat Ready",
                mass_kg=5.0,
                cost_inr_lakhs=0.18,
                efficiency_delta_pct=0.2,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(280.0, 460.0),
                max_temp_c=72.0,
                power_kw=65.0,
            ),
            PartOptionV2(
                spec_id="ccs2_100kw",
                label="100 kW High-Power CCS2 Inlet",
                plain_summary="Heavy-gauge fast-charge inlet built for high-speed 90-100 kW expressway DC stations.",
                india_tip="Future-proofs your EV for newer 120 kW corridor chargers on Mumbai-Pune and Delhi-Jaipur highways.",
                badge="Fastest Charge",
                mass_kg=6.5,
                cost_inr_lakhs=0.28,
                efficiency_delta_pct=0.4,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(300.0, 500.0),
                max_temp_c=80.0,
                power_kw=100.0,
            ),
        ),
    ),
    # =========================================================================
    # 2. POWERTRAIN & DRIVE (4)
    # =========================================================================
    PartDefinitionV2(
        part_id="pmsm_motor",
        name="Front AC PMSM Traction Motor",
        category_id="powertrain_drive",
        category_label="Powertrain & Drive",
        plain_role="The permanent-magnet electric motor driving the front wheels silently and recharging on downhill slopes.",
        default_spec="pmsm_106kw",
        legacy_part_id="pmsm_motor",
        options=(
            PartOptionV2(
                spec_id="pmsm_95kw",
                label="95 kW (127 bhp) FWD PMSM",
                plain_summary="Punchy, compact 95 kW motor delivering brisk city take-offs and smooth regenerative braking.",
                india_tip="Tailored for tight city overtaking and effortless climbs up multi-level mall ramps.",
                badge="Best for City",
                mass_kg=54.0,
                cost_inr_lakhs=1.05,
                efficiency_delta_pct=0.5,
                thermal_rating="48°C Ready",
                compatible_voltage_range=(280.0, 420.0),
                max_temp_c=108.0,
                power_kw=95.0,
                torque_nm=154.0,
                legacy_part_spec="pmsm_ipm_std",
            ),
            PartOptionV2(
                spec_id="pmsm_106kw",
                label="106 kW (143 bhp) / 215 Nm PMSM",
                plain_summary="High-torque 106 kW front motor delivering strong highway overtakes and confident ghat climbs.",
                india_tip="215 Nm instant torque easily pulls 5 passengers plus luggage up steep Lonavala or Ooty ghats.",
                badge="All-Rounder",
                mass_kg=60.0,
                cost_inr_lakhs=1.20,
                efficiency_delta_pct=0.8,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(300.0, 450.0),
                max_temp_c=112.0,
                power_kw=106.0,
                torque_nm=215.0,
                legacy_part_spec="pmsm_ipm_std",
            ),
            PartOptionV2(
                spec_id="pmsm_128kw",
                label="128 kW (172 bhp) Oil-Cooled PMSM",
                plain_summary="High-output 128 kW hairpin-winding motor built for rapid expressway cruising and low heat buildup.",
                india_tip="Oil-cooled hairpin windings stay efficient at sustained 110 km/h expressway speeds in summer.",
                badge="Highway Power",
                mass_kg=68.0,
                cost_inr_lakhs=1.55,
                efficiency_delta_pct=2.2,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(330.0, 480.0),
                max_temp_c=120.0,
                power_kw=128.0,
                torque_nm=193.0,
                cooling_factor=1.15,
                legacy_part_spec="pmsm_hairpin_oil",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="reduction_gearbox",
        name="Single-Speed Reduction Gearbox & Differential",
        category_id="powertrain_drive",
        category_label="Powertrain & Drive",
        plain_role="Matches the motor's high spin speed down to the wheels with no gear shifts needed.",
        default_spec="gearbox_std_helical",
        options=(
            PartOptionV2(
                spec_id="gearbox_std_helical",
                label="Standard Helical Single-Speed",
                plain_summary="Durable 9.6:1 single-speed reduction gearbox with an open front differential.",
                india_tip="Simple, rugged unit with zero clutch wear in stop-start metro traffic.",
                badge="Budget Pick",
                mass_kg=28.0,
                cost_inr_lakhs=0.38,
                efficiency_delta_pct=0.0,
                thermal_rating="48°C Ready",
                compatible_voltage_range=(280.0, 480.0),
                max_temp_c=95.0,
            ),
            PartOptionV2(
                spec_id="gearbox_precision_low_noise",
                label="Low-Noise Precision Helical",
                plain_summary="Precision-ground helical gearset with low-viscosity oil for whisper-quiet cabin refinement.",
                india_tip="Cuts drivetrain whine on smooth concrete expressways while boosting efficiency by 1.2%.",
                badge="Max Range",
                mass_kg=30.0,
                cost_inr_lakhs=0.52,
                efficiency_delta_pct=1.2,
                thermal_rating="52°C Heavy Duty",
                compatible_voltage_range=(280.0, 480.0),
                max_temp_c=102.0,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="traction_inverter",
        name="Motor Inverter",
        category_id="powertrain_drive",
        category_label="Powertrain & Drive",
        plain_role="Converts DC battery electricity into finely controlled 3-phase AC power for the motor.",
        default_spec="inverter_igbt",
        legacy_part_id="traction_inverter",
        options=(
            PartOptionV2(
                spec_id="inverter_igbt",
                label="Standard IGBT Inverter",
                plain_summary="Reliable silicon IGBT power stage trusted in mainstream Indian commuter EVs.",
                india_tip="Cost-effective and durable for city driving, though it runs warmer during sustained hill climbs.",
                badge="Budget Pick",
                mass_kg=12.0,
                cost_inr_lakhs=0.55,
                efficiency_delta_pct=0.0,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(280.0, 450.0),
                max_temp_c=95.0,
                legacy_part_spec="igbt_standard",
            ),
            PartOptionV2(
                spec_id="inverter_sic",
                label="High-Efficiency SiC MOSFET Inverter",
                plain_summary="Next-gen Silicon Carbide inverter that wastes much less energy as heat and adds driving range.",
                india_tip="Delivers up to 4% extra switching efficiency and runs noticeably cooler in 45°C traffic jams.",
                badge="Max Range",
                mass_kg=10.0,
                cost_inr_lakhs=1.05,
                efficiency_delta_pct=4.0,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(280.0, 500.0),
                max_temp_c=115.0,
                cooling_factor=1.1,
                legacy_part_spec="sic_performance",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="hv_busbar_harness",
        name="High-Voltage Orange Cable & Busbar Harness",
        category_id="powertrain_drive",
        category_label="Powertrain & Drive",
        plain_role="Thick orange shielded cables carrying 350V-400V power safely between battery, inverter, and charger.",
        default_spec="hv_harness_std",
        legacy_part_id="hv_busbar_harness",
        options=(
            PartOptionV2(
                spec_id="hv_harness_std",
                label="Standard Shielded HV Harness",
                plain_summary="50 mm2 double-insulated copper HV cable loom with IP67 waterproof connectors.",
                india_tip="Sealed against monsoon waterlogging while handling city and moderate highway power safely.",
                badge="Budget Pick",
                mass_kg=16.0,
                cost_inr_lakhs=0.22,
                efficiency_delta_pct=0.0,
                thermal_rating="48°C Ready",
                compatible_voltage_range=(280.0, 450.0),
                max_temp_c=75.0,
                legacy_part_spec="cu_busbar_std",
            ),
            PartOptionV2(
                spec_id="hv_harness_liquid",
                label="High-Current Liquid-Adjacent Busbar",
                plain_summary="Heavy-duty 70 mm2 laminated busbar loom built for 128 kW bursts and 100 kW fast charging.",
                india_tip="Reduces cable heating during repeated highway overtakes and hot-weather DC fast charges.",
                badge="45°C Heat Ready",
                mass_kg=19.0,
                cost_inr_lakhs=0.36,
                efficiency_delta_pct=0.9,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(280.0, 500.0),
                max_temp_c=85.0,
                legacy_part_spec="cu_busbar_laminated",
            ),
        ),
    ),
    # =========================================================================
    # 3. POWER ELECTRONICS & CONTROL (4)
    # =========================================================================
    PartDefinitionV2(
        part_id="vcu_controller",
        name="Vehicle Control Unit",
        category_id="power_electronics",
        category_label="Power Electronics & Control",
        plain_role="The car's master computer coordinating pedal response, drive modes, and regenerative braking.",
        default_spec="vcu_standard_modes",
        options=(
            PartOptionV2(
                spec_id="vcu_standard_modes",
                label="Eco / City / Sport Modes VCU",
                plain_summary="Tuned with familiar Eco, City, and Sport drive profiles plus 3-level paddle regen.",
                india_tip="Smooth Eco pedal map makes bumper-to-bumper crawling stress-free and predictable.",
                badge="Best for City",
                mass_kg=3.0,
                cost_inr_lakhs=0.26,
                efficiency_delta_pct=0.0,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=70.0,
            ),
            PartOptionV2(
                spec_id="vcu_custom_regen_tv",
                label="Custom Regen + Torque Vectoring VCU",
                plain_summary="Adds intelligent brake-based torque vectoring and adaptive one-pedal regen tuning.",
                india_tip="Recovers maximum energy on ghat descents and sharpens wet-road cornering stability.",
                badge="Max Range",
                mass_kg=3.5,
                cost_inr_lakhs=0.42,
                efficiency_delta_pct=1.4,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=78.0,
                grip_factor=1.04,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="hv_pdu_junction",
        name="Power Distribution Unit / HV Contactor Box",
        category_id="power_electronics",
        category_label="Power Electronics & Control",
        plain_role="Safety relay box that splits high-voltage power cleanly and isolates the battery in a crash.",
        default_spec="pdu_dual_relay_smart",
        options=(
            PartOptionV2(
                spec_id="pdu_std_pyro",
                label="Standard Pyro-Fuse PDU",
                plain_summary="Essential HV contactor and pyrotechnic crash-disconnect junction box.",
                india_tip="Cuts HV power in milliseconds during impact or severe short circuits.",
                badge="Budget Pick",
                mass_kg=8.0,
                cost_inr_lakhs=0.24,
                efficiency_delta_pct=0.0,
                thermal_rating="48°C Ready",
                compatible_voltage_range=(280.0, 450.0),
                max_temp_c=70.0,
            ),
            PartOptionV2(
                spec_id="pdu_dual_relay_smart",
                label="Dual-Relay Smart PDU",
                plain_summary="Dual-contactor PDU with pre-charge diagnostics and active thermal current limiting.",
                india_tip="Prevents contactor welding during rapid stop-start highway charging sessions.",
                badge="45°C Heat Ready",
                mass_kg=9.0,
                cost_inr_lakhs=0.36,
                efficiency_delta_pct=0.4,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(280.0, 500.0),
                max_temp_c=78.0,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="dcdc_converter",
        name="HV-to-12V DC-DC Converter",
        category_id="power_electronics",
        category_label="Power Electronics & Control",
        plain_role="Steps down high-voltage battery power to 12V to run headlights, infotainment, wipers, and sensors.",
        default_spec="dcdc_1_8kw",
        legacy_part_id="dcdc_converter",
        options=(
            PartOptionV2(
                spec_id="dcdc_1_8kw",
                label="1.8 kW Air-Cooled DC-DC",
                plain_summary="Compact 1.8 kW converter for standard headlights, blowers, and infotainment screens.",
                india_tip="Ideal for standard 6-airbag builds without heavy ADAS radar and multi-screen loads.",
                badge="Budget Pick",
                mass_kg=5.5,
                cost_inr_lakhs=0.18,
                efficiency_delta_pct=0.0,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(260.0, 460.0),
                max_temp_c=75.0,
                power_kw=1.8,
                legacy_part_spec="dcdc_air_2kw",
            ),
            PartOptionV2(
                spec_id="dcdc_2_5kw",
                label="2.5 kW High-Aux Liquid DC-DC",
                plain_summary="High-output liquid-cooled converter keeping 12V steady under AC blowers, wipers, and ADAS.",
                india_tip="Prevents 12V brownouts during monsoon night drives with AC, defogger, wipers, and ADAS all on.",
                badge="45°C Heat Ready",
                mass_kg=7.0,
                cost_inr_lakhs=0.30,
                efficiency_delta_pct=1.1,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(260.0, 500.0),
                max_temp_c=84.0,
                power_kw=2.5,
                legacy_part_spec="dcdc_liquid_3kw",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="aux_12v_battery",
        name="12V Auxiliary Battery",
        category_id="power_electronics",
        category_label="Power Electronics & Control",
        plain_role="Powers door locks, dashboard wake-up, and safety computers before the big HV battery switches on.",
        default_spec="aux_12v_agm",
        options=(
            PartOptionV2(
                spec_id="aux_12v_agm",
                label="Lead-Acid AGM 12V Battery",
                plain_summary="Proven sealed AGM 12V starter battery used across most Indian EVs today.",
                india_tip="Affordable and easy to replace anywhere in India, though summer heat reduces life to ~3 years.",
                badge="Budget Pick",
                mass_kg=14.0,
                cost_inr_lakhs=0.08,
                efficiency_delta_pct=0.0,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(11.0, 15.0),
                max_temp_c=60.0,
            ),
            PartOptionV2(
                spec_id="aux_12v_lfp",
                label="Lightweight LFP 12V Battery",
                plain_summary="Long-life 12V Lithium-Iron-Phosphate auxiliary battery cutting 7.5 kg of front nose weight.",
                india_tip="Lasts 8+ years in Indian heat and stops frustrating 'dead 12V no-start' surprises.",
                badge="45°C Heat Ready",
                mass_kg=6.5,
                cost_inr_lakhs=0.18,
                efficiency_delta_pct=0.3,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 15.0),
                max_temp_c=68.0,
            ),
        ),
    ),
    # =========================================================================
    # 4. THERMAL & CABIN (4)
    # =========================================================================
    PartDefinitionV2(
        part_id="cooling_loop",
        name="Battery & Motor Liquid Cooling Loop",
        category_id="thermal_cabin",
        category_label="Thermal & Cabin",
        plain_role="Circulates chilled coolant around battery modules, inverter, and motor to stop overheating.",
        default_spec="cooling_dual_active",
        legacy_part_id="cooling_loop",
        options=(
            PartOptionV2(
                spec_id="cooling_single_chiller",
                label="Single-Circuit Chiller Loop",
                plain_summary="Compact liquid-cooling circuit sharing one chilled glycol loop across battery and drive unit.",
                india_tip="Well-suited to compact city EVs with 40 kWh packs and up to 65 kW DC fast charging.",
                badge="Best for City",
                mass_kg=18.0,
                cost_inr_lakhs=0.34,
                efficiency_delta_pct=0.2,
                thermal_rating="45°C Ready",
                compatible_voltage_range=(280.0, 460.0),
                max_temp_c=50.0,
                cooling_factor=0.90,
                legacy_part_spec="single_circuit_liquid",
            ),
            PartOptionV2(
                spec_id="cooling_dual_active",
                label="Dual-Loop Active Thermal Chiller",
                plain_summary="Dedicated refrigerant-coupled battery chiller plus separate motor/inverter cooling loop.",
                india_tip="Crucial for 45°C Indian summer fast-charging and sustained hill climbs without power derating.",
                badge="45°C Heat Ready",
                mass_kg=24.0,
                cost_inr_lakhs=0.52,
                efficiency_delta_pct=0.6,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(280.0, 500.0),
                max_temp_c=56.0,
                cooling_factor=1.18,
                legacy_part_spec="dual_loop_liquid",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="hvac_heat_pump",
        name="Cabin Climate System",
        category_id="thermal_cabin",
        category_label="Thermal & Cabin",
        plain_role="Cools or warms the passenger cabin and helps manage battery temperature extremes.",
        default_spec="hvac_ptc_ac",
        legacy_part_id="hvac_heat_pump",
        options=(
            PartOptionV2(
                spec_id="hvac_ptc_ac",
                label="PTC Heater + Vapor AC",
                plain_summary="Standard automotive AC compressor for cooling paired with a resistive PTC cabin heater.",
                india_tip="Cools cabins quickly in hot Indian summers; winter heating uses slightly more battery energy.",
                badge="Budget Pick",
                mass_kg=22.0,
                cost_inr_lakhs=0.34,
                efficiency_delta_pct=0.0,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(280.0, 480.0),
                max_temp_c=72.0,
                legacy_part_spec="ptc_resistive_heater",
            ),
            PartOptionV2(
                spec_id="hvac_heat_pump_pro",
                label="High-Efficiency Heat Pump",
                plain_summary="Smart two-way heat pump that cools efficiently in summer and recycles motor heat in winter.",
                india_tip="Preserves up to 15% more driving range during chilly North Indian mornings or heavy AC traffic.",
                badge="Max Range",
                mass_kg=27.0,
                cost_inr_lakhs=0.68,
                efficiency_delta_pct=1.8,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(280.0, 500.0),
                max_temp_c=76.0,
                cooling_factor=1.08,
                legacy_part_spec="heat_pump_r1234yf",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="radiator_fan_module",
        name="Front Condenser & Cooling Fan Assembly",
        category_id="thermal_cabin",
        category_label="Thermal & Cabin",
        plain_role="Pulls outside air through the front radiator grille when stuck in traffic or DC charging.",
        default_spec="fan_variable_brushless",
        options=(
            PartOptionV2(
                spec_id="fan_single_speed",
                label="Single-Speed Condenser Fan",
                plain_summary="Basic single-speed radiator fan suitable for light urban duty and moderate climates.",
                india_tip="Can struggle to shed AC + battery heat when idling in 45°C Delhi or Nagpur gridlock.",
                badge="Budget Pick",
                mass_kg=11.0,
                cost_inr_lakhs=0.16,
                efficiency_delta_pct=0.0,
                thermal_rating="42°C Standard",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=65.0,
                cooling_factor=0.88,
            ),
            PartOptionV2(
                spec_id="fan_variable_brushless",
                label="Variable Brushless PWM Fan",
                plain_summary="Quiet, high-airflow brushless fan that automatically ramps speed during hot DC fast charges.",
                india_tip="Keeps cabin AC ice-cold even at 0 km/h in 45°C summer traffic jams.",
                badge="45°C Heat Ready",
                mass_kg=13.5,
                cost_inr_lakhs=0.26,
                efficiency_delta_pct=0.5,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=78.0,
                cooling_factor=1.12,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="battery_thermal_plate",
        name="Under-Cell Cold Plate & TIM Interface",
        category_id="thermal_cabin",
        category_label="Thermal & Cabin",
        plain_role="Metal cooling plate and thermal paste tucked directly beneath the battery cells to draw heat away.",
        default_spec="plate_dual_channel",
        options=(
            PartOptionV2(
                spec_id="plate_std_alu",
                label="Standard Aluminum Cold Plate",
                plain_summary="Single-pass stamped aluminum cold plate suited for up to 50-65 kW DC charging.",
                india_tip="Economical for daily home charging, though cells run warmer during 100 kW fast-charge stops.",
                badge="Budget Pick",
                mass_kg=16.0,
                cost_inr_lakhs=0.20,
                efficiency_delta_pct=0.0,
                thermal_rating="43°C Standard",
                compatible_voltage_range=(280.0, 480.0),
                max_temp_c=48.0,
                cooling_factor=0.86,
            ),
            PartOptionV2(
                spec_id="plate_dual_channel",
                label="High-Conductivity Dual-Channel Plate",
                plain_summary="Counter-flow dual-channel cold plate with high-conductivity gap filler for uniform cell cooling.",
                india_tip="Keeps temperature spread across all 16 modules under 3°C even during 45°C highway fast charging.",
                badge="45°C Heat Ready",
                mass_kg=20.0,
                cost_inr_lakhs=0.34,
                efficiency_delta_pct=0.5,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(280.0, 500.0),
                max_temp_c=56.0,
                cooling_factor=1.14,
            ),
        ),
    ),
    # =========================================================================
    # 5. CHASSIS, BRAKES & TYRES (4)
    # =========================================================================
    PartDefinitionV2(
        part_id="brake_system",
        name="Braking Hardware",
        category_id="chassis_brakes",
        category_label="Chassis, Brakes & Tyres",
        plain_role="Hydraulic discs or drums that safely stop the car whenever regenerative braking isn't enough.",
        default_spec="brakes_all_disc",
        legacy_part_id="brake_system",
        options=(
            PartOptionV2(
                spec_id="brakes_front_disc_rear_drum",
                label="Front Disc / Rear Drum",
                plain_summary="Ventilated front disc brakes paired with sealed rear drums for light city EVs.",
                india_tip="Drums resist monsoon mud well at low city speeds, though heavy highway SUVs need more fade margin.",
                badge="Budget Pick",
                mass_kg=44.0,
                cost_inr_lakhs=0.32,
                efficiency_delta_pct=0.1,
                thermal_rating="48°C Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=175.0,
                legacy_part_spec="front_disc_rear_drum",
            ),
            PartOptionV2(
                spec_id="brakes_all_disc",
                label="All-4 Ventilated Discs",
                plain_summary="Four-wheel ventilated disc brakes providing crisp pedal feel and strong fade resistance.",
                india_tip="Essential on heavier 45-61 kWh SUVs when descending steep wet ghats with full family load.",
                badge="Safety Pick",
                mass_kg=52.0,
                cost_inr_lakhs=0.48,
                efficiency_delta_pct=0.0,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=210.0,
                legacy_part_spec="cast_iron",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="abs_esp_module",
        name="ABS, EBD & Electronic Stability Control Unit",
        category_id="chassis_brakes",
        category_label="Chassis, Brakes & Tyres",
        plain_role="Prevents wheel lockup and skidding on slick roads while smoothly blending motor regen with brake pads.",
        default_spec="esp_ibooster_regen",
        options=(
            PartOptionV2(
                spec_id="esp_standard",
                label="Standard ABS + EBD + ESC",
                plain_summary="Electronic stability control preventing skids during sudden lane changes or panic braking.",
                india_tip="Prevents spin-outs on wet monsoon highways or loose gravel shoulders.",
                badge="Best for City",
                mass_kg=5.0,
                cost_inr_lakhs=0.24,
                efficiency_delta_pct=0.0,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=75.0,
                grip_factor=1.0,
            ),
            PartOptionV2(
                spec_id="esp_ibooster_regen",
                label="Regen-Blended iBooster ESC",
                plain_summary="Coordinate-by-wire brake booster that maximizes battery energy recovery before touching brake pads.",
                india_tip="Feels natural in stop-go traffic while boosting city energy recovery and wet-braking stability.",
                badge="Max Range",
                mass_kg=6.5,
                cost_inr_lakhs=0.40,
                efficiency_delta_pct=1.1,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=80.0,
                grip_factor=1.05,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="suspension_struts",
        name="Suspension Setup",
        category_id="chassis_brakes",
        category_label="Chassis, Brakes & Tyres",
        plain_role="Springs and shock absorbers that cushion potholes, rumble strips, and tall speed-breakers.",
        default_spec="susp_macpherson_twist",
        legacy_part_id="suspension_struts",
        options=(
            PartOptionV2(
                spec_id="susp_macpherson_twist",
                label="MacPherson + Twist Beam",
                plain_summary="Proven front MacPherson struts with a tough rear twist-beam axle tuned for high ground clearance.",
                india_tip="Rugged, affordable to maintain, and resists bottoming out over tall unscientific speed bumps.",
                badge="Best for City",
                mass_kg=72.0,
                cost_inr_lakhs=0.46,
                efficiency_delta_pct=0.0,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=70.0,
                clearance_bonus=4.0,
                legacy_part_spec="twin_tube_std",
            ),
            PartOptionV2(
                spec_id="susp_multilink_indian",
                label="Multi-Link Tuned for Indian Roads",
                plain_summary="Independent rear multi-link suspension with frequency-selective damping for broken tarmac.",
                india_tip="Soaks up deep monsoon potholes and highway expansion joints without tossing rear passengers.",
                badge="Comfort Pick",
                mass_kg=84.0,
                cost_inr_lakhs=0.78,
                efficiency_delta_pct=0.3,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=78.0,
                clearance_bonus=11.0,
                grip_factor=1.04,
                legacy_part_spec="adaptive_monotube",
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="tyres_hubs",
        name="Tyres & Wheels",
        category_id="chassis_brakes",
        category_label="Chassis, Brakes & Tyres",
        plain_role="EV-spec tyres and aero wheels that carry the car's weight, reduce rolling drag, and monitor pressure.",
        default_spec="tyres_16_eco_lrr",
        legacy_part_id="tyres_hubs",
        options=(
            PartOptionV2(
                spec_id="tyres_16_eco_lrr",
                label="16-inch Low-Rolling-Resistance Eco",
                plain_summary="Tall-sidewall 16-inch EV tyres on aero alloys designed to squeeze maximum km per charge.",
                india_tip="Extra rubber sidewall protects rims from sharp Indian potholes while extending real-world range.",
                badge="Max Range",
                mass_kg=76.0,
                cost_inr_lakhs=0.44,
                efficiency_delta_pct=1.6,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=72.0,
                crr_factor=0.92,
                grip_factor=0.95,
                clearance_bonus=3.0,
                legacy_part_spec="eco_low_crr",
            ),
            PartOptionV2(
                spec_id="tyres_17_all_season_itpms",
                label="17-inch All-Season Grip + iTPMS",
                plain_summary="Wider 17-inch high-grip tyres with real-time tyre pressure monitoring (iTPMS).",
                india_tip="Gives confident wet braking in heavy monsoons and alerts instantly to slow nail punctures.",
                badge="Monsoon Grip",
                mass_kg=88.0,
                cost_inr_lakhs=0.68,
                efficiency_delta_pct=-0.8,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=78.0,
                crr_factor=1.14,
                grip_factor=1.15,
                drag_delta=0.005,
                clearance_bonus=5.0,
                legacy_part_spec="all_terrain_grip",
            ),
        ),
    ),
    # =========================================================================
    # 6. BODY, SAFETY & SMART TECH (4)
    # =========================================================================
    PartDefinitionV2(
        part_id="body_safety_cage",
        name="Chassis Structure",
        category_id="body_safety",
        category_label="Body, Safety & Smart Tech",
        plain_role="The steel safety skeleton, body shell, and passenger cabin protecting everyone inside.",
        default_spec="cage_uhts_5star_bncap",
        options=(
            PartOptionV2(
                spec_id="cage_high_tensile",
                label="High-Tensile Steel Cage",
                plain_summary="Lightweight high-tensile steel unibody structure engineered around a flat EV skateboard floor.",
                india_tip="Balances nimble urban weight with strong side-sill protection around the battery pack.",
                badge="Balanced Pick",
                mass_kg=655.0,
                cost_inr_lakhs=2.55,
                efficiency_delta_pct=0.2,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=80.0,
            ),
            PartOptionV2(
                spec_id="cage_uhts_5star_bncap",
                label="60%+ Ultra-High-Tensile 5-Star BNCAP Cage",
                plain_summary="Reinforced 60%+ advanced high-tensile steel safety cell built to 5-star Bharat NCAP standards.",
                india_tip="Provides top-tier crash protection on high-speed Indian expressways and rigid battery framing.",
                badge="5-Star BNCAP",
                mass_kg=678.0,
                cost_inr_lakhs=3.10,
                efficiency_delta_pct=0.0,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=85.0,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="underbody_skid_plate",
        name="IP67 Battery Armor Plate",
        category_id="body_safety",
        category_label="Body, Safety & Smart Tech",
        plain_role="Bottom shield bolted below the battery pack to guard against rocks, deep puddles, and speed-breakers.",
        default_spec="skid_steel_splash",
        options=(
            PartOptionV2(
                spec_id="skid_steel_splash",
                label="Steel Splash Guard",
                plain_summary="Galvanized steel underbody shield protecting the IP67 battery pack from road debris and water.",
                india_tip="Deflects gravel and flooded-street splashes cleanly during Indian monsoon commutes.",
                badge="Budget Pick",
                mass_kg=28.0,
                cost_inr_lakhs=0.20,
                efficiency_delta_pct=0.0,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=85.0,
                clearance_bonus=4.0,
            ),
            PartOptionV2(
                spec_id="skid_composite_impact",
                label="Reinforced Composite Impact Shield",
                plain_summary="Light honeycomb-composite armor plate that absorbs hard speed-breaker scrapes and reduces drag.",
                india_tip="Saves 6 kg while withstanding violent rural speed-breaker hits without denting battery trays.",
                badge="Rough Road Ready",
                mass_kg=22.0,
                cost_inr_lakhs=0.38,
                efficiency_delta_pct=0.4,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=90.0,
                drag_delta=-0.005,
                clearance_bonus=10.0,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="eps_steering_rack",
        name="Electric Power Steering Rack",
        category_id="body_safety",
        category_label="Body, Safety & Smart Tech",
        plain_role="Electric motor-assisted steering gear making parking effortless while staying firm on highways.",
        default_spec="eps_city_light",
        options=(
            PartOptionV2(
                spec_id="eps_city_light",
                label="Standard City-Light EPS",
                plain_summary="Feather-light electric steering tuned for effortless U-turns and tight basement parking.",
                india_tip="Makes navigating crowded Indian bazaars and narrow lane parking easy with one hand.",
                badge="Best for City",
                mass_kg=18.0,
                cost_inr_lakhs=0.26,
                efficiency_delta_pct=0.1,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=75.0,
            ),
            PartOptionV2(
                spec_id="eps_dual_pinion",
                label="Speed-Sensitive Dual-Pinion EPS",
                plain_summary="Precision dual-pinion rack that stays light in city traffic and weights up firmly at 100+ km/h.",
                india_tip="Gives confident straight-line stability in crosswinds and supports Level 2 lane-keep steering.",
                badge="Highway Spec",
                mass_kg=20.0,
                cost_inr_lakhs=0.42,
                efficiency_delta_pct=0.2,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=82.0,
            ),
        ),
    ),
    PartDefinitionV2(
        part_id="adas_tcu_suite",
        name="Safety & Connected Tech",
        category_id="body_safety",
        category_label="Body, Safety & Smart Tech",
        plain_role="Airbags, connected car telematics, and optional camera/radar driver assistance features.",
        default_spec="safety_6airbags_tcu",
        options=(
            PartOptionV2(
                spec_id="safety_6airbags_tcu",
                label="6 Airbags + Connected TCU",
                plain_summary="6 airbags, SOS e-call, live battery health app telematics, and rear parking camera.",
                india_tip="Covers essential Indian safety and remote cabin pre-cooling via smartphone before stepping out.",
                badge="Best for City",
                mass_kg=24.0,
                cost_inr_lakhs=0.44,
                efficiency_delta_pct=0.0,
                thermal_rating="50°C Heat Ready",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=72.0,
            ),
            PartOptionV2(
                spec_id="safety_l2_adas_tcu",
                label="Level 2 ADAS Radar + Camera + TCU",
                plain_summary="Adds 6 airbags + front radar/camera for Adaptive Cruise Control, Auto Emergency Braking & Lane Keep.",
                india_tip="Reduces fatigue on expressways like Samruddhi Mahamarg while keeping 12V load slightly higher.",
                badge="Level 2 ADAS",
                mass_kg=31.0,
                cost_inr_lakhs=1.05,
                efficiency_delta_pct=-0.2,
                thermal_rating="55°C Heavy Duty",
                compatible_voltage_range=(11.0, 16.0),
                max_temp_c=78.0,
                aux_load_delta_w=55.0,
            ),
        ),
    ),
)

DESIGN_PART_MAP: dict[DesignPartId, PartDefinitionV2] = {
    part.part_id: part for part in DESIGN_PARTS_CATALOG
}


def resolve_part_option(part_id: DesignPartId, spec_id: str | None) -> PartOptionV2:
    """Return the requested PartOptionV2 or the part's safe default if missing/unknown."""
    part = DESIGN_PART_MAP[part_id]
    if spec_id is not None:
        for opt in part.options:
            if opt.spec_id == spec_id:
                return opt
    for opt in part.options:
        if opt.spec_id == part.default_spec:
            return opt
    return part.options[0]


def get_catalog_payload() -> dict[str, object]:
    """Serialize all 6 categories and 24 Indian EV parts with beginner-friendly metadata."""
    categories = [
        {
            "category_id": cat.category_id,
            "label": cat.label,
            "description": cat.description,
            "part_ids": list(cat.part_ids),
            "parts_count": len(cat.part_ids),
        }
        for cat in DESIGN_CATEGORIES
    ]
    parts = [
        {
            "part_id": part.part_id,
            "name": part.name,
            "category_id": part.category_id,
            "category_label": part.category_label,
            "subsystem": part.subsystem,
            "plain_role": part.plain_role,
            "default_spec": part.default_spec,
            "legacy_part_id": part.legacy_part_id,
            "dimensions_mm": part.dimensions_mm.model_dump(),
            "material_spec": part.material_spec,
            "operating_temp_c": part.operating_temp_c.model_dump(),
            "mount_zone": part.mount_zone,
            "sub_components": [sub.model_dump() for sub in part.sub_components],
            "inspection_notes": part.inspection_notes,
            "options": [
                {
                    "spec_id": opt.spec_id,
                    "label": opt.label,
                    "plain_summary": opt.plain_summary,
                    "india_tip": opt.india_tip,
                    "badge": opt.badge,
                    "mass_kg": opt.mass_kg,
                    "cost_inr_lakhs": opt.cost_inr_lakhs,
                    "efficiency_delta_pct": opt.efficiency_delta_pct,
                    "thermal_rating": opt.thermal_rating,
                    "compatible_voltage_range": list(opt.compatible_voltage_range),
                }
                for opt in part.options
            ],
        }
        for part in DESIGN_PARTS_CATALOG
    ]
    return {
        "total_categories": len(categories),
        "total_parts": len(parts),
        "categories": categories,
        "parts": parts,
    }
