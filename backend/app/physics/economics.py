import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.physics.profiles import BatteryChemistry

ClimateZoneId = Literal["mild", "hot_indian_summer", "himalayan_winter"]

CLIMATE_AVG_AMBIENT_C: dict[ClimateZoneId, float] = {
    "mild": 23.0,
    "hot_indian_summer": 34.0,
    "himalayan_winter": 12.0,
}

# Indian well-to-wheel constants (MoRTH / CEA weighted average grid factor)
PETROL_CO2_KG_PER_L = 2.31
INDIA_GRID_CO2_KG_PER_KWH = 0.71
SOLAR_GRID_CO2_MULTIPLIER = 0.35
EV_MAINTENANCE_INR_PER_KM = 0.35
ICE_MAINTENANCE_INR_PER_KM = 1.15
AC_CHARGE_EFFICIENCY = 0.90
DC_CHARGE_EFFICIENCY = 0.94


class TcoCalculationRequest(BaseModel):
    """Input configuration for Indian EV TCO & 5-year battery aging projection."""

    model_config = ConfigDict(extra="forbid")

    pack_capacity_kwh: float = Field(default=45.0, ge=10.0, le=200.0)
    battery_chemistry: BatteryChemistry = "lfp"
    vehicle_efficiency_wh_per_km: float = Field(default=142.0, ge=75.0, le=350.0)
    ev_price_inr_lakhs: float = Field(default=15.99, ge=5.0, le=120.0)
    ice_comparable_price_inr_lakhs: float = Field(default=14.49, ge=4.0, le=120.0)
    monthly_km: float = Field(default=1500.0, ge=100.0, le=15000.0)
    home_charge_share_pct: float = Field(default=80.0, ge=0.0, le=100.0)
    home_tariff_inr_kwh: float = Field(default=7.0, ge=1.0, le=30.0)
    public_dc_tariff_inr_kwh: float = Field(default=19.0, ge=5.0, le=50.0)
    public_dc_gst_pct: float = Field(default=18.0, ge=0.0, le=28.0)
    solar_hours_discount: bool = False
    petrol_price_inr_per_l: float = Field(default=105.0, ge=50.0, le=200.0)
    ice_mileage_km_per_l: float = Field(default=14.5, ge=5.0, le=35.0)
    climate_zone: ClimateZoneId = "hot_indian_summer"
    include_maintenance_savings: bool = True


class TcoYearSohPoint(BaseModel):
    """Single yearly checkpoint on the 5-year battery degradation curve."""

    model_config = ConfigDict(extra="forbid")

    year: int
    cumulative_km: int
    soh_pct: float
    calendar_loss_pct: float
    cycle_loss_pct: float
    effective_range_km: float


class TcoCalculationResponse(BaseModel):
    """Deterministic Indian EV vs Petrol TCO, CO2 avoidance, and SoH aging forecast."""

    model_config = ConfigDict(extra="forbid")

    ev_running_cost_inr_per_km: float
    petrol_running_cost_inr_per_km: float
    savings_per_km_inr: float
    cost_per_full_charge_home_inr: float
    cost_per_full_charge_dc_inr: float
    blended_full_charge_cost_inr: float
    effective_home_tariff_inr_kwh: float
    effective_dc_tariff_inr_kwh: float
    blended_tariff_inr_kwh: float
    annual_km: int
    five_year_km: int
    five_year_ev_energy_inr: float
    five_year_petrol_fuel_inr: float
    five_year_fuel_savings_inr: float
    five_year_maint_savings_inr: float
    five_year_total_savings_inr: float
    purchase_premium_inr: float
    net_5yr_advantage_inr: float
    breakeven_km: int | None
    breakeven_months: float | None
    tailpipe_co2_avoided_kg_5yr: float
    net_co2_avoided_kg_5yr: float
    year_5_soh_pct: float
    warranty_headroom_pct: float
    soh_curve: list[TcoYearSohPoint]


def calculate_ev_tco_and_aging(req: TcoCalculationRequest) -> TcoCalculationResponse:
    """Compute Indian EV vs Petrol running economics and Arrhenius + cycle battery SoH aging."""
    home_w = min(max(req.home_charge_share_pct / 100.0, 0.0), 1.0)
    dc_w = 1.0 - home_w
    solar_mult = 0.80 if req.solar_hours_discount else 1.0

    eff_home_rate = req.home_tariff_inr_kwh * solar_mult
    eff_dc_rate = req.public_dc_tariff_inr_kwh * (1.0 + req.public_dc_gst_pct / 100.0) * solar_mult

    # Grid energy required per km after onboard AC (90%) and CCS2 DC (94%) charger conversion.
    home_grid_kwh_km = (req.vehicle_efficiency_wh_per_km / 1000.0) / AC_CHARGE_EFFICIENCY
    dc_grid_kwh_km = (req.vehicle_efficiency_wh_per_km / 1000.0) / DC_CHARGE_EFFICIENCY
    ev_cost_per_km = (home_w * home_grid_kwh_km * eff_home_rate) + (
        dc_w * dc_grid_kwh_km * eff_dc_rate
    )
    blended_grid_kwh_km = (home_w * home_grid_kwh_km) + (dc_w * dc_grid_kwh_km)
    blended_rate = (
        ev_cost_per_km / blended_grid_kwh_km if blended_grid_kwh_km > 1e-6 else eff_home_rate
    )

    full_charge_home = (req.pack_capacity_kwh / AC_CHARGE_EFFICIENCY) * eff_home_rate
    full_charge_dc = (req.pack_capacity_kwh / DC_CHARGE_EFFICIENCY) * eff_dc_rate
    blended_full_charge = (home_w * full_charge_home) + (dc_w * full_charge_dc)

    petrol_cost_per_km = req.petrol_price_inr_per_l / req.ice_mileage_km_per_l
    fuel_savings_per_km = petrol_cost_per_km - ev_cost_per_km
    maint_savings_per_km = (
        ICE_MAINTENANCE_INR_PER_KM - EV_MAINTENANCE_INR_PER_KM
        if req.include_maintenance_savings
        else 0.0
    )
    total_savings_per_km = fuel_savings_per_km + maint_savings_per_km

    annual_km = req.monthly_km * 12.0
    five_year_km = annual_km * 5.0
    five_yr_ev_inr = five_year_km * ev_cost_per_km
    five_yr_petrol_inr = five_year_km * petrol_cost_per_km
    five_yr_fuel_savings = five_yr_petrol_inr - five_yr_ev_inr
    five_yr_maint_savings = five_year_km * maint_savings_per_km
    five_yr_total_savings = five_yr_fuel_savings + five_yr_maint_savings

    premium_inr = (req.ev_price_inr_lakhs - req.ice_comparable_price_inr_lakhs) * 100_000.0
    net_5yr_adv = five_yr_total_savings - premium_inr

    if premium_inr <= 0.0:
        breakeven_km: int | None = 0
        breakeven_months: float | None = 0.0
    elif total_savings_per_km > 0.05:
        be_km = premium_inr / total_savings_per_km
        breakeven_km = int(round(be_km))
        breakeven_months = round(be_km / req.monthly_km, 1)
    else:
        breakeven_km = None
        breakeven_months = None

    # CO2 emissions avoided over 5 years.
    petrol_liters_5yr = five_year_km / req.ice_mileage_km_per_l
    tailpipe_co2_kg = petrol_liters_5yr * PETROL_CO2_KG_PER_L
    ev_grid_kwh_5yr = five_year_km * blended_grid_kwh_km
    grid_intensity = INDIA_GRID_CO2_KG_PER_KWH * (
        SOLAR_GRID_CO2_MULTIPLIER if req.solar_hours_discount else 1.0
    )
    net_co2_avoided_kg = tailpipe_co2_kg - (ev_grid_kwh_5yr * grid_intensity)

    # Physics-informed 5-year battery SoH degradation model (Arrhenius calendar + EFC cycling + DC factor).
    avg_temp_c = CLIMATE_AVG_AMBIENT_C[req.climate_zone]
    arrhenius_temp_mult = math.exp(0.032 * (avg_temp_c - 25.0))
    dc_stress_mult = 1.0 + 0.55 * (dc_w ** 1.25)

    # LFP resists calendar and high-DoD cycling fade roughly 40% better than NMC.
    base_cal_pct_per_yr = 0.85 if req.battery_chemistry == "lfp" else 1.35
    cycle_loss_pct_per_efc = 0.0075 if req.battery_chemistry == "lfp" else 0.0155
    cold_plating_mult = 1.18 if req.climate_zone == "himalayan_winter" else 1.0

    nominal_range_km = (req.pack_capacity_kwh * 1000.0) / req.vehicle_efficiency_wh_per_km
    efc_per_year = annual_km / max(nominal_range_km, 40.0)

    soh_curve: list[TcoYearSohPoint] = []
    for yr in range(6):
        cum_km = int(round(yr * annual_km))
        if yr == 0:
            cal_loss = 0.0
            cyc_loss = 0.0
        else:
            # SEI formation follows mild square-root calendar progression with annual thermal stress.
            cal_loss = base_cal_pct_per_yr * math.sqrt(float(yr)) * 1.48 * arrhenius_temp_mult
            cyc_loss = (
                (yr * efc_per_year) * cycle_loss_pct_per_efc * dc_stress_mult * cold_plating_mult
            )
        soh_pct = max(55.0, 100.0 - cal_loss - cyc_loss)
        eff_range_km = nominal_range_km * (soh_pct / 100.0)
        soh_curve.append(
            TcoYearSohPoint(
                year=yr,
                cumulative_km=cum_km,
                soh_pct=round(soh_pct, 2),
                calendar_loss_pct=round(cal_loss, 2),
                cycle_loss_pct=round(cyc_loss, 2),
                effective_range_km=round(eff_range_km, 1),
            )
        )

    yr5_soh = soh_curve[-1].soh_pct
    return TcoCalculationResponse(
        ev_running_cost_inr_per_km=round(ev_cost_per_km, 2),
        petrol_running_cost_inr_per_km=round(petrol_cost_per_km, 2),
        savings_per_km_inr=round(fuel_savings_per_km, 2),
        cost_per_full_charge_home_inr=round(full_charge_home, 1),
        cost_per_full_charge_dc_inr=round(full_charge_dc, 1),
        blended_full_charge_cost_inr=round(blended_full_charge, 1),
        effective_home_tariff_inr_kwh=round(eff_home_rate, 2),
        effective_dc_tariff_inr_kwh=round(eff_dc_rate, 2),
        blended_tariff_inr_kwh=round(blended_rate, 2),
        annual_km=int(round(annual_km)),
        five_year_km=int(round(five_year_km)),
        five_year_ev_energy_inr=round(five_yr_ev_inr, 0),
        five_year_petrol_fuel_inr=round(five_yr_petrol_inr, 0),
        five_year_fuel_savings_inr=round(five_yr_fuel_savings, 0),
        five_year_maint_savings_inr=round(five_yr_maint_savings, 0),
        five_year_total_savings_inr=round(five_yr_total_savings, 0),
        purchase_premium_inr=round(premium_inr, 0),
        net_5yr_advantage_inr=round(net_5yr_adv, 0),
        breakeven_km=breakeven_km,
        breakeven_months=breakeven_months,
        tailpipe_co2_avoided_kg_5yr=round(tailpipe_co2_kg, 0),
        net_co2_avoided_kg_5yr=round(net_co2_avoided_kg, 0),
        year_5_soh_pct=yr5_soh,
        warranty_headroom_pct=round(yr5_soh - 70.0, 2),
        soh_curve=soh_curve,
    )
