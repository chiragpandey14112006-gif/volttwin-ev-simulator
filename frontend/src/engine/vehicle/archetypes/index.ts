import { createShellMaterialPalette } from '../materials'
import type { ShellBuildResult, VehicleArchetypeId } from '../types'
import { buildCompactSuvShell } from './compactSuv'
import { buildCoupeSuvShell } from './coupeSuv'
import { buildFastbackSedanShell } from './fastbackSedan'
import { buildHatchbackShell } from './hatchback'
import { buildMicroEvShell } from './microEv'
import { buildPickupUtilityShell } from './pickupUtility'

export function buildArchetypeShell(archetype: VehicleArchetypeId): ShellBuildResult {
  const palette = createShellMaterialPalette()
  switch (archetype) {
    case 'compact_suv':
      return buildCompactSuvShell(palette)
    case 'coupe_suv':
      return buildCoupeSuvShell(palette)
    case 'hatchback':
      return buildHatchbackShell(palette)
    case 'fastback_sedan':
      return buildFastbackSedanShell(palette)
    case 'micro_ev':
      return buildMicroEvShell(palette)
    case 'pickup_utility':
      return buildPickupUtilityShell(palette)
  }
}
