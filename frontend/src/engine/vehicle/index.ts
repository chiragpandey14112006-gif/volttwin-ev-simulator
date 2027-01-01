import * as THREE from 'three'
import type { DesignPartId, VehicleVisualArchitecture } from '../../types/telemetry'
import { buildArchetypeShell } from './archetypes'
import { buildInternalVehicleAssemblies } from './internalAssemblies'
import {
  ARCHETYPE_DEFAULT_ARCHITECTURES,
  ARCHETYPE_DEFAULT_PROPORTIONS,
  ARCHETYPE_OPTIONS,
  type ArchetypeMeta,
  BASE_AXLE_HALF_X,
  BASE_CLEARANCE_MM,
  BASE_SHELL_HEIGHT_M,
  BASE_SHELL_LENGTH_M,
  BASE_SHELL_WIDTH_M,
  BASE_TRACK_HALF_Z,
  BASE_TRACK_WIDTH_MM,
  type DrivetrainLayout,
  type EduSpinBinding,
  NUM_BATTERY_MODULES,
  type PartMovableEntry,
  type PartVisualBinding,
  type ProportionAnchorMode,
  type ProportionTransform,
  resolveArchetypeForBodyStyle,
  resolveVisualArchitectureFromProportions,
  type ShellBuildResult,
  type SpecVisualHooks,
  type VehicleArchetypeId,
  type VehicleRig,
  WHEEL_RADIUS_M,
} from './types'
import { swapRigWheelStyle } from './wheels'

export {
  ARCHETYPE_DEFAULT_ARCHITECTURES,
  ARCHETYPE_DEFAULT_PROPORTIONS,
  ARCHETYPE_OPTIONS,
  type ArchetypeMeta,
  BASE_AXLE_HALF_X,
  BASE_CLEARANCE_MM,
  BASE_SHELL_HEIGHT_M,
  BASE_SHELL_LENGTH_M,
  BASE_SHELL_WIDTH_M,
  BASE_TRACK_HALF_Z,
  BASE_TRACK_WIDTH_MM,
  type DrivetrainLayout,
  type EduSpinBinding,
  NUM_BATTERY_MODULES,
  type PartMovableEntry,
  type PartVisualBinding,
  type ProportionAnchorMode,
  type ProportionTransform,
  resolveArchetypeForBodyStyle,
  resolveVisualArchitectureFromProportions,
  type ShellBuildResult,
  type SpecVisualHooks,
  swapRigWheelStyle,
  type VehicleArchetypeId,
  type VehicleRig,
  WHEEL_RADIUS_M,
}

export function applyProportionTransformToRig(rig: VehicleRig, t: ProportionTransform): void {
  const ref = rig.shellRefProportions
  const shellScaleX = t.rawLengthMm / Math.max(ref.length_mm, 1)
  const shellScaleZ = t.rawWidthMm / Math.max(ref.width_mm, 1)
  const shellHeightScale = t.rawHeightMm / Math.max(ref.height_mm, 1)
  const shellRideDelta = Math.max(
    -0.06,
    ((t.rawClearanceMm - ref.ground_clearance_mm) / 1000.0) * 1.25,
  )
  const isPickup = rig.archetype === 'pickup_utility'
  const halfBodyWidthM = (t.rawWidthMm / 1000.0) * 0.5
  const rawHalfTrackM = (t.rawTrackWidthMm / 1000.0) * 0.5
  const clampedHalfTrackM = Math.max(0.68, Math.min(rawHalfTrackM, halfBodyWidthM - 0.085))
  const effectiveTrackDeltaZ = clampedHalfTrackM - BASE_TRACK_HALF_Z

  const applyEntry = (entry: PartMovableEntry): void => {
    const ba = entry.baseAssembledPosition
    const be = entry.baseExplodedPosition
    let dx = 0
    let dy = 0
    let dz = 0

    switch (entry.anchorMode) {
      case 'shell_lower': {
        dy = shellRideDelta
        entry.obj.scale.set(shellScaleX, 1.0, shellScaleZ)
        break
      }
      case 'shell_upper': {
        dx = t.cabinOffsetX
        dy = shellRideDelta - (shellHeightScale - 1.0) * 0.98
        entry.obj.scale.set(shellScaleX, shellHeightScale, shellScaleZ)
        break
      }
      case 'cage': {
        if (isPickup) {
          dx = 0.56
          dy = t.rideHeightDelta + 0.14
          entry.obj.scale.set(t.lengthScale * 0.58, 1.1, t.widthScale)
        } else {
          dx = t.cabinOffsetX * 0.65
          dy = t.rideHeightDelta - (t.cabinHeightScale - 1.0) * 0.27
          entry.obj.scale.set(t.lengthScale, 1.0 + (t.cabinHeightScale - 1.0) * 0.6, t.widthScale)
        }
        break
      }
      case 'corner_wheel': {
        dx = (entry.signX ?? 0) * t.axleDeltaX
        dz = (entry.signZ ?? 0) * effectiveTrackDeltaZ
        break
      }
      case 'corner_strut': {
        dx = (entry.signX ?? 0) * t.axleDeltaX
        break
      }
      case 'front_axle': {
        dx = t.axleDeltaX
        dy = t.rideHeightDelta * 0.4
        break
      }
      case 'front_overhang': {
        dx = t.overhangDeltaX
        dy = t.rideHeightDelta
        break
      }
      case 'rear_axle': {
        dx = -t.axleDeltaX
        dy = t.rideHeightDelta * 0.75
        break
      }
      case 'floor_pack': {
        dy = t.rideHeightDelta
        entry.obj.scale.set(t.packScaleX, 1.0, 1.0 + (t.widthScale - 1.0) * 0.45)
        break
      }
      case 'bulkhead': {
        dx = t.axleDeltaX * 0.55
        dy = t.rideHeightDelta * 0.85
        break
      }
      case 'roof_mount': {
        if (isPickup && ba.x < 0) {
          dx = 0.86
          dy = t.rideHeightDelta + 0.19
        } else {
          dx = t.cabinOffsetX + ba.x * (t.lengthScale - 1.0)
          dy = t.rideHeightDelta + (ba.y - 0.98) * (t.cabinHeightScale - 1.0)
        }
        break
      }
      case 'sub_local': {
        // Parent group already carries chassis proportion transforms; child animates strictly in local frame.
        break
      }
    }

    entry.assembledPosition.set(ba.x + dx, ba.y + dy, ba.z + dz)
    entry.explodedPosition.set(be.x + dx, be.y + dy, be.z + dz)
  }

  for (const entry of rig.shellMovableEntries) {
    applyEntry(entry)
  }
  for (const partId of Object.keys(rig.parts) as DesignPartId[]) {
    for (const entry of rig.parts[partId].movableEntries) {
      applyEntry(entry)
    }
  }

  // Dynamically align subframes, control arms, coilovers, sway bars, steering tie-rods, and CV half-shafts
  // to the active vehicle's wheelbase_mm, track_width_mm, and ground_clearance_mm.
  const kin = rig.specHooks.chassisKinematics
  const halfTrackM = clampedHalfTrackM
  const trackRatio = Math.max(0.75, halfTrackM / BASE_TRACK_HALF_Z)

  kin.frontSubframe?.scale.set(1.0, 1.0, trackRatio)
  kin.rearSubframe?.scale.set(1.0, 1.0, trackRatio)
  kin.swayBarFront?.scale.set(1.0, 1.0, trackRatio)
  kin.swayBarRear?.scale.set(1.0, 1.0, trackRatio)
  kin.steeringRackBody?.scale.set(1.0, 1.0, trackRatio)

  const syncStrutEntryPositions = (targetObj: THREE.Object3D, newX: number, newY: number, newZ: number) => {
    for (const entry of rig.parts.suspension_struts.movableEntries) {
      if (entry.obj === targetObj) {
        const expDeltaX = entry.baseExplodedPosition.x - entry.baseAssembledPosition.x
        const expDeltaY = entry.baseExplodedPosition.y - entry.baseAssembledPosition.y
        const expDeltaZ = entry.baseExplodedPosition.z - entry.baseAssembledPosition.z
        entry.assembledPosition.set(newX, newY, newZ)
        entry.explodedPosition.set(newX + expDeltaX, newY + expDeltaY, newZ + expDeltaZ)
      }
    }
  }

  for (const c of kin.corners) {
    const s = c.side
    const subDy = c.signX > 0 ? t.rideHeightDelta * 0.4 : t.rideHeightDelta * 0.75

    // Lower wishbone / multi-link arm spanning from subframe pivot to wheel hub knuckle ball-joint
    const armInZ = s * 0.295 * trackRatio
    const armInY = 0.29 + subDy
    const armOutZ = s * (halfTrackM - 0.095)
    const armOutY = WHEEL_RADIUS_M - 0.068
    const dzArm = Math.abs(armOutZ - armInZ)
    const dyArm = armOutY - armInY
    c.armPivotGroup.position.set(0, armInY, armInZ)
    c.armPivotGroup.rotation.x = s * Math.atan2(-dyArm, dzArm)
    c.armPivotGroup.scale.z = Math.hypot(dzArm, dyArm) / c.baseArmSpan
    syncStrutEntryPositions(c.armPivotGroup, 0, armInY, armInZ)

    // Upper wishbone / camber arm
    if (c.upperArmPivotGroup) {
      const upInZ = s * 0.34 * trackRatio
      const upInY = 0.42 + subDy
      const upOutY = WHEEL_RADIUS_M + 0.075
      const dzUp = Math.abs(armOutZ - upInZ)
      const dyUp = upOutY - upInY
      c.upperArmPivotGroup.position.set(c.signX > 0 ? -0.01 : 0.02, upInY, upInZ)
      c.upperArmPivotGroup.rotation.x = s * Math.atan2(-dyUp, dzUp)
      c.upperArmPivotGroup.scale.z = Math.hypot(dzUp, dyUp) / c.baseUpperSpan
    }

    // Helical coilover spring & damper strut spanning knuckle clevis to shock tower dome
    const cBotZ = s * (halfTrackM - 0.135)
    const cBotY = WHEEL_RADIUS_M + 0.04
    const cTopZ = s * 0.52 * trackRatio
    const cTopY = 0.7 + t.rideHeightDelta * 0.9
    const dzCoil = cTopZ - cBotZ
    const dyCoil = cTopY - cBotY
    c.coiloverGroup.position.set(0, cBotY, cBotZ)
    c.coiloverGroup.rotation.x = Math.atan2(dzCoil, dyCoil)
    c.coiloverGroup.scale.y = Math.hypot(dzCoil, dyCoil) / c.baseCoiloverLen
    syncStrutEntryPositions(c.coiloverGroup, 0, cBotY, cBotZ)

    // Front steering tie rod spanning from rack bellows to steering knuckle arm
    if (c.tieRodPivotGroup) {
      const tieInZ = s * 0.46 * trackRatio
      const tieOutZ = s * (halfTrackM - 0.09)
      const dzTie = Math.abs(tieOutZ - tieInZ)
      const dyTie = WHEEL_RADIUS_M - 0.02 - (0.34 + t.rideHeightDelta * 0.4)
      c.tieRodPivotGroup.position.set(0.02, 0, tieInZ)
      c.tieRodPivotGroup.rotation.x = s * Math.atan2(-dyTie, dzTie)
      c.tieRodPivotGroup.scale.z = Math.hypot(dzTie, dyTie) / c.baseTieRodSpan
    }
  }

  for (const hs of kin.halfShafts) {
    const subDy = hs.isFront ? t.rideHeightDelta * 0.4 : t.rideHeightDelta * 0.75
    const outerZ = Math.abs(halfTrackM - 0.06)
    const dzShaft = Math.max(0.25, outerZ - 0.11)
    const dyShaft = -subDy
    hs.pivotGroup.rotation.x = hs.side * Math.atan2(-dyShaft, dzShaft)
    hs.pivotGroup.scale.z = Math.hypot(dzShaft, dyShaft) / hs.baseSpanZ
  }

  rig.specHooks.chargeGunGroup.position.set(t.overhangDeltaX, t.rideHeightDelta, 0)
}

export function swapRigShellArchetype(
  rig: VehicleRig,
  archOrId: VehicleArchetypeId | VehicleVisualArchitecture,
): boolean {
  const arch: VehicleVisualArchitecture =
    typeof archOrId === 'string' ? ARCHETYPE_DEFAULT_ARCHITECTURES[archOrId] : archOrId

  const changed =
    rig.archetype !== arch.body_archetype ||
    rig.frontFasciaStyle !== arch.front_fascia_style ||
    rig.paintFinishPreset !== arch.paint_finish_preset ||
    rig.aeroPackage !== arch.aero_package

  if (!changed) return false

  const geoms = new Set<THREE.BufferGeometry>()
  const mats = new Set<THREE.Material>()
  for (const grp of rig.shellGroups) {
    grp.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) mats.add(m)
        } else {
          mats.add(obj.material)
        }
        obj.dispose()
      }
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.LineSegments ||
        obj instanceof THREE.Line
      ) {
        geoms.add(obj.geometry)
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) mats.add(m)
        } else {
          mats.add(obj.material)
        }
      }
    })
    rig.root.remove(grp)
  }
  for (const g of geoms) g.dispose()
  for (const m of mats) m.dispose()

  const shellResult = buildArchetypeShell(arch.body_archetype, {
    paintFinishPreset: arch.paint_finish_preset,
    frontFasciaStyle: arch.front_fascia_style,
    aeroPackage: arch.aero_package,
  })
  for (const grp of shellResult.groups) {
    grp.updateMatrixWorld(true)
    rig.root.add(grp)
  }
  rig.archetype = arch.body_archetype
  rig.frontFasciaStyle = shellResult.frontFasciaStyle
  rig.paintFinishPreset = shellResult.paintFinishPreset
  rig.aeroPackage = shellResult.aeroPackage
  rig.shellRefProportions = shellResult.refProportions
  rig.shellGroups = shellResult.groups
  rig.shellMaterials = shellResult.materials
  rig.shellEdges = shellResult.edges
  rig.shellMovableEntries = shellResult.movableEntries
  return true
}

export function swapRigVisualArchitecture(
  rig: VehicleRig,
  arch: VehicleVisualArchitecture,
): boolean {
  const shellChanged = swapRigShellArchetype(rig, arch)
  const wheelChanged = swapRigWheelStyle(rig, arch.wheel_spoke_style)
  return shellChanged || wheelChanged
}

export function buildVehicleDigitalTwin(
  archetype: VehicleArchetypeId = 'compact_suv',
): VehicleRig {
  const root = new THREE.Group()
  const defaultArch = ARCHETYPE_DEFAULT_ARCHITECTURES[archetype]
  const shellResult = buildArchetypeShell(archetype, {
    paintFinishPreset: defaultArch.paint_finish_preset,
    frontFasciaStyle: defaultArch.front_fascia_style,
    aeroPackage: defaultArch.aero_package,
  })
  for (const grp of shellResult.groups) {
    root.add(grp)
  }

  const internals = buildInternalVehicleAssemblies(root)

  const rig: VehicleRig = {
    root,
    archetype,
    frontFasciaStyle: shellResult.frontFasciaStyle,
    wheelSpokeStyle: 'aero_turbine_5',
    paintFinishPreset: shellResult.paintFinishPreset,
    aeroPackage: shellResult.aeroPackage,
    shellRefProportions: shellResult.refProportions,
    moduleMeshes: internals.moduleMeshes,
    moduleMaterials: internals.moduleMaterials,
    moduleHighlightEdges: internals.moduleHighlightEdges,
    wheelSpinGroups: internals.wheelSpinGroups,
    shellGroups: shellResult.groups,
    shellMaterials: shellResult.materials,
    shellEdges: shellResult.edges,
    shellMovableEntries: shellResult.movableEntries,
    energyFlowMaterials: internals.energyFlowMaterials,
    parts: internals.parts,
    pickableMeshes: internals.pickableMeshes,
    specHooks: internals.specHooks,
  }

  if (defaultArch.wheel_spoke_style !== 'aero_turbine_5') {
    swapRigWheelStyle(rig, defaultArch.wheel_spoke_style)
  }
  return rig
}
