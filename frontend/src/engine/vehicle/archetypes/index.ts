import type {
  AeroPackage,
  FrontFasciaStyle,
  PaintFinishPreset,
} from '../../../types/telemetry'
import { createShellMaterialPalette } from '../materials'
import {
  ARCHETYPE_DEFAULT_ARCHITECTURES,
  type ShellBuildResult,
  type VehicleArchetypeId,
} from '../types'
import { buildCompactSuvShell } from './compactSuv'
import { buildCoupeSuvShell } from './coupeSuv'
import { buildFastbackSedanShell } from './fastbackSedan'
import { buildHatchbackShell } from './hatchback'
import { buildMicroEvShell } from './microEv'
import { buildPickupUtilityShell } from './pickupUtility'

export interface ShellVisualOverrides {
  paintFinishPreset?: PaintFinishPreset
  frontFasciaStyle?: FrontFasciaStyle
  aeroPackage?: AeroPackage
}

export function buildArchetypeShell(
  archetype: VehicleArchetypeId,
  overrides?: ShellVisualOverrides,
): ShellBuildResult {
  const defaults = ARCHETYPE_DEFAULT_ARCHITECTURES[archetype]
  const paintPreset = overrides?.paintFinishPreset ?? defaults.paint_finish_preset
  const fascia = overrides?.frontFasciaStyle ?? defaults.front_fascia_style
  const aero = overrides?.aeroPackage ?? defaults.aero_package
  const palette = createShellMaterialPalette(paintPreset)

  let result: ShellBuildResult
  switch (archetype) {
    case 'compact_suv':
      result = buildCompactSuvShell(palette)
      break
    case 'coupe_suv':
      result = buildCoupeSuvShell(palette)
      break
    case 'hatchback':
      result = buildHatchbackShell(palette)
      break
    case 'fastback_sedan':
      result = buildFastbackSedanShell(palette)
      break
    case 'micro_ev':
      result = buildMicroEvShell(palette)
      break
    case 'pickup_utility':
      result = buildPickupUtilityShell(palette)
      break
  }

  result.paintFinishPreset = paintPreset
  result.frontFasciaStyle = fascia
  result.aeroPackage = aero
  return result
}
