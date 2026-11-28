import math
from dataclasses import dataclass
from typing import Literal

from app.physics.profiles import VehicleProfile

AIR_DENSITY_KG_M3 = 1.225
GRAVITY_MPS2 = 9.80665
REGEN_LEVEL_FACTORS: dict[int, float] = {
    0: 0.0,
    1: 0.33,
    2: 0.67,
    3: 1.0,
}

RegenLevel = Literal[0, 1, 2, 3]


@dataclass(frozen=True, slots=True)
class DrivetrainStepResult:
    """SI outputs from a single longitudinal powertrain integration step."""

    next_speed_mps: float
    distance_delta_m: float
    motor_torque_nm: float
    motor_rpm: float
    motor_power_w: float
    regen_power_w: float
    pack_power_demand_w: float
    f_drag_n: float
    f_roll_n: float
    f_grade_n: float
    f_friction_brake_n: float


def compute_max_motor_torque(profile: VehicleProfile, omega_motor: float) -> float:
    """Compute peak available motor shaft torque (N*m) across constant-torque and constant-power zones."""
    omega_abs = abs(omega_motor)
    omega_base = profile.peak_power_w / profile.peak_torque_nm
    if omega_abs <= omega_base:
        return profile.peak_torque_nm
    return profile.peak_power_w / omega_abs


def _motor_drive_efficiency(torque_nm: float, omega_motor: float, profile: VehicleProfile) -> float:
    p_mech = abs(torque_nm * omega_motor)
    if p_mech < 1.0:
        return 0.78
    k_cu = 0.085
    k_fe = 0.0012
    p_fixed = 220.0
    p_loss = p_fixed + k_cu * (torque_nm ** 2) + k_fe * (omega_motor ** 2)
    eta = p_mech / (p_mech + p_loss)
    return min(max(eta, 0.72), 0.94) * profile.drivetrain_mechanical_efficiency


def _motor_regen_efficiency(torque_nm: float, omega_motor: float, profile: VehicleProfile) -> float:
    p_mech = abs(torque_nm * omega_motor)
    if p_mech < 1.0:
        return 0.72
    k_cu = 0.095
    k_fe = 0.0013
    p_fixed = 240.0
    p_loss = p_fixed + k_cu * (torque_nm ** 2) + k_fe * (omega_motor ** 2)
    eta = max(p_mech - p_loss, 0.0) / p_mech
    return min(max(eta, 0.65), 0.91) * profile.drivetrain_mechanical_efficiency


def compute_regen_derate_factor(soc: float, min_mod_temp_c: float, max_mod_temp_c: float) -> float:
    """Compute combined [0, 1] regenerative charging cap from SoC ceiling and cell temperatures."""
    if soc <= 0.95:
        soc_factor = 1.0
    elif soc < 0.99:
        soc_factor = (0.99 - soc) / 0.04
    else:
        soc_factor = 0.0

    if max_mod_temp_c <= 45.0:
        hot_factor = 1.0
    elif max_mod_temp_c < 58.0:
        hot_factor = (58.0 - max_mod_temp_c) / 13.0
    else:
        hot_factor = 0.0

    if min_mod_temp_c >= 15.0:
        cold_factor = 1.0
    elif min_mod_temp_c > 0.0:
        cold_factor = 0.2 + 0.8 * (min_mod_temp_c / 15.0)
    else:
        cold_factor = 0.0

    return max(0.0, min(soc_factor, hot_factor, cold_factor))


def step_drivetrain(
    profile: VehicleProfile,
    speed_mps: float,
    grade_pct: float,
    throttle: float,
    brake: float,
    regen_level: RegenLevel,
    soc: float,
    min_mod_temp_c: float,
    max_mod_temp_c: float,
    dt_s: float,
    coasting_regen: bool = True,
    air_density_kg_m3: float = AIR_DENSITY_KG_M3,
    wind_speed_mps: float = 0.0,
    rolling_resistance_mult: float = 1.0,
    road_friction_mu: float = 0.92,
    motor_eff_delta: float = 0.0,
    inverter_eff_delta: float = 0.0,
    extra_aux_load_w: float = 0.0,
    mass_delta_kg: float = 0.0,
    extra_drag_force_n: float = 0.0,
) -> DrivetrainStepResult:
    """Advance longitudinal vehicle dynamics and powertrain energy flow by dt_s."""
    throttle_clamped = min(max(throttle, 0.0), 1.0)
    brake_clamped = min(max(brake, 0.0), 1.0)
    effective_mass_kg = max(600.0, profile.mass_kg + mass_delta_kg)

    theta = math.atan(grade_pct / 100.0)
    rel_air_speed_mps = max(0.0, speed_mps + wind_speed_mps)
    f_drag = 0.5 * air_density_kg_m3 * profile.drag_coefficient * profile.frontal_area_m2 * (rel_air_speed_mps ** 2)
    f_roll_mag = (
        profile.rolling_resistance_coeff
        * rolling_resistance_mult
        * effective_mass_kg
        * GRAVITY_MPS2
        * math.cos(theta)
    )
    f_grade = effective_mass_kg * GRAVITY_MPS2 * math.sin(theta)
    max_tire_grip_n = effective_mass_kg * GRAVITY_MPS2 * math.cos(theta) * max(road_friction_mu, 0.15)

    omega_wheel = speed_mps / profile.wheel_radius_m
    omega_motor = omega_wheel * profile.gear_ratio
    motor_rpm = omega_motor * 60.0 / (2.0 * math.pi)
    t_max = compute_max_motor_torque(profile, omega_motor)

    motor_torque_nm = 0.0
    f_traction = 0.0
    f_friction_brake = 0.0
    motor_power_w = 0.0
    regen_power_w = 0.0
    base_aux_w = profile.auxiliary_load_w + extra_aux_load_w
    pack_power_demand_w = base_aux_w

    max_friction_brake_n = min(effective_mass_kg * GRAVITY_MPS2 * 0.85, max_tire_grip_n)

    if brake_clamped > 0.0 or (coasting_regen and throttle_clamped == 0.0 and speed_mps > 0.5):
        level_scale = REGEN_LEVEL_FACTORS[int(regen_level)]
        regen_derate = compute_regen_derate_factor(soc, min_mod_temp_c, max_mod_temp_c)

        # Low-speed regen fade prevents numerical zero-crossing oscillation near standstill.
        low_speed_fade = min(max((speed_mps - 0.5) / 1.5, 0.0), 1.0)
        coast_fraction = 0.45 * level_scale if coasting_regen else 0.0
        requested_regen_fraction = max(coast_fraction, brake_clamped * level_scale) if brake_clamped > 0.0 else coast_fraction

        t_regen_cap = min(t_max, profile.peak_torque_nm)
        t_regen = t_regen_cap * requested_regen_fraction * regen_derate * low_speed_fade

        # Cap mechanical regen shaft torque so electrical recovery stays within 65% of peak drive power.
        if omega_motor > 1.0:
            max_regen_mech_w = profile.peak_power_w * 0.65 * regen_derate * level_scale
            t_regen = min(t_regen, max_regen_mech_w / omega_motor)
        else:
            t_regen = 0.0

        slip_stability_factor = (
            1.0 if road_friction_mu >= 0.70 else max(0.10, (road_friction_mu / 0.70) ** 2.0)
        )
        regen_grip_cap_n = max_tire_grip_n * 0.45 * slip_stability_factor
        f_regen_wheel = (t_regen * profile.gear_ratio * profile.drivetrain_mechanical_efficiency) / profile.wheel_radius_m
        f_regen_wheel *= slip_stability_factor
        t_regen = (f_regen_wheel * profile.wheel_radius_m) / (profile.gear_ratio * profile.drivetrain_mechanical_efficiency)
        if f_regen_wheel > regen_grip_cap_n:
            f_regen_wheel = regen_grip_cap_n
            t_regen = (f_regen_wheel * profile.wheel_radius_m) / (profile.gear_ratio * profile.drivetrain_mechanical_efficiency)

        desired_brake_force = brake_clamped * max_friction_brake_n
        if brake_clamped > 0.0 and f_regen_wheel > desired_brake_force and not coasting_regen:
            f_regen_wheel = desired_brake_force
            t_regen = (f_regen_wheel * profile.wheel_radius_m) / (profile.gear_ratio * profile.drivetrain_mechanical_efficiency)

        f_friction_brake = max(0.0, desired_brake_force - f_regen_wheel)

        motor_torque_nm = -t_regen
        f_traction = -f_regen_wheel
        eta_gen = min(0.95, _motor_regen_efficiency(t_regen, omega_motor, profile) + motor_eff_delta + inverter_eff_delta)
        regen_power_w = (t_regen * omega_motor) * eta_gen
        motor_power_w = -regen_power_w
        pack_power_demand_w = base_aux_w - regen_power_w

    elif throttle_clamped > 0.0 and soc > 0.005:
        speed_limit_fade = 1.0
        if speed_mps >= profile.max_speed_mps * 0.96:
            speed_limit_fade = max(0.0, (profile.max_speed_mps - speed_mps) / (profile.max_speed_mps * 0.04))

        t_drive = throttle_clamped * t_max * speed_limit_fade
        f_traction = (t_drive * profile.gear_ratio * profile.drivetrain_mechanical_efficiency) / profile.wheel_radius_m
        if f_traction > max_tire_grip_n:
            f_traction = max_tire_grip_n
            t_drive = (f_traction * profile.wheel_radius_m) / (profile.gear_ratio * profile.drivetrain_mechanical_efficiency)

        motor_torque_nm = t_drive
        p_mech = t_drive * omega_motor
        eta_drive = min(0.96, _motor_drive_efficiency(t_drive, omega_motor, profile) + motor_eff_delta + inverter_eff_delta)
        motor_power_w = p_mech / eta_drive if p_mech > 0.0 else 0.0
        pack_power_demand_w = base_aux_w + motor_power_w

    f_roll = f_roll_mag if speed_mps > 0.0 else 0.0
    f_extra_drag = extra_drag_force_n if speed_mps > 0.0 else 0.0

    if speed_mps <= 0.0 and f_traction <= (f_roll_mag + f_grade + f_friction_brake + extra_drag_force_n):
        next_speed_mps = 0.0
        motor_torque_nm = 0.0
        motor_power_w = 0.0
        regen_power_w = 0.0
        f_friction_brake = 0.0
        pack_power_demand_w = base_aux_w
    else:
        f_net = f_traction - f_friction_brake - f_drag - f_roll - f_extra_drag - f_grade
        accel_mps2 = f_net / effective_mass_kg
        next_speed_mps = max(0.0, speed_mps + accel_mps2 * dt_s)

    avg_speed_mps = 0.5 * (speed_mps + next_speed_mps)
    distance_delta_m = avg_speed_mps * dt_s

    return DrivetrainStepResult(
        next_speed_mps=next_speed_mps,
        distance_delta_m=distance_delta_m,
        motor_torque_nm=motor_torque_nm,
        motor_rpm=motor_rpm,
        motor_power_w=motor_power_w,
        regen_power_w=regen_power_w,
        pack_power_demand_w=pack_power_demand_w,
        f_drag_n=f_drag,
        f_roll_n=f_roll,
        f_grade_n=f_grade,
        f_friction_brake_n=f_friction_brake,
    )
