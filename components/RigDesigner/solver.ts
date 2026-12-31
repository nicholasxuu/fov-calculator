import {
  WheelbaseId,
  getWheelbaseSpec,
  sanitizeSteeringWheelConfig,
} from '../Fov3D/wheelbases';
import {
  BomModuleId,
  ComfortStatus,
  DEFAULT_RIG_MOTION_SIM,
  DEFAULT_RIG_STRUCTURE_CONFIG,
  DriverAnthropometrics,
  HardwareBomItem,
  PEDAL_MODEL_SPECS,
  PROFILE_SERIES_SPECS,
  PedalModelId,
  ProfileCrossSection,
  ProfileCutItem,
  ProfileSeriesId,
  RigMotionSim,
  RigPartOverrides,
  RigPostureStyle,
  RigStructureConfig,
  SeatRiserHeightMm,
  SolvedRigGeometry,
  Vec3Mm,
} from './types';

function getSeatRiserSection(heightMm: SeatRiserHeightMm, series: ProfileSeriesId): ProfileCrossSection {
  switch (heightMm) {
    case 30:
      return { code: '3030', widthMm: 30, heightMm: 30, kgPerMeter: 0.95 };
    case 40:
      return { code: '4040', widthMm: 40, heightMm: 40, kgPerMeter: 1.55 };
    case 60:
      return { code: '3060', widthMm: 30, heightMm: 60, kgPerMeter: 1.45 };
    case 80:
      return { code: '4080', widthMm: 40, heightMm: 80, kgPerMeter: 2.65 };
    case 90:
      return { code: '3090', widthMm: 30, heightMm: 90, kgPerMeter: 2.05 };
    default:
      return PROFILE_SERIES_SPECS[series].subProfile;
  }
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

function roundToStep(v: number, step = 5): number {
  return Math.round(v / step) * step;
}

/**
 * Default proportional leg & arm lengths derived from adult anthropometrics.
 */
export function estimateLegLengthCm(heightCm: number): number {
  return Math.round(heightCm * 0.47);
}

export function estimateArmLengthCm(heightCm: number): number {
  return Math.round(heightCm * 0.44);
}

/**
 * Exact 2D planar 2-bone inverse kinematics in the YZ plane (X = 0):
 * Given root (hip or shoulder), target (ankle or steering grip), and segment lengths (L1, L2),
 * returns the mid-joint (knee or elbow) and the interior joint angle in degrees.
 *
 * `bendSign`: +1 bends mid-joint toward +Y (upward, for knees); -1 bends toward -Y (downward, for elbows).
 */
function solveTwoBoneIKYZ(
  root: Vec3Mm,
  target: Vec3Mm,
  L1: number,
  L2: number,
  bendSign: 1 | -1,
): { mid: Vec3Mm; interiorAngleDeg: number; reachable: boolean } {
  const dy = target.y - root.y;
  const dz = target.z - root.z;
  const rawDist = Math.hypot(dy, dz);
  const maxReach = L1 + L2 - 2;
  const minReach = Math.abs(L1 - L2) + 20;
  const reachable = rawDist <= maxReach && rawDist >= minReach;
  const d = clamp(rawDist, minReach, maxReach);

  // Law of cosines for angle at root & interior angle at mid-joint
  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const alpha = Math.acos(cosAlpha);

  const cosGamma = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const interiorAngleDeg = Math.acos(cosGamma) * RAD2DEG;

  // Base direction from root -> target in (z, y) plane
  const baseAngle = Math.atan2(dy, dz);
  // bendSign = +1 puts knee ABOVE the hip->ankle line; -1 puts elbow BELOW shoulder->wrist line
  const theta1 = baseAngle + bendSign * alpha;

  const mid: Vec3Mm = {
    x: 0,
    y: root.y + L1 * Math.sin(theta1),
    z: root.z + L1 * Math.cos(theta1),
  };

  return { mid, interiorAngleDeg, reachable };
}

/**
 * Exact 3D 2-bone inverse kinematics for independent left/right arms when steering
 * the wheel to arbitrary angles (e.g. ±90°). Uses a natural anatomical elbow pole vector.
 */
function solveTwoBoneIK3D(
  root: Vec3Mm,
  target: Vec3Mm,
  L1: number,
  L2: number,
  poleDir: Vec3Mm,
): { mid: Vec3Mm; interiorAngleDeg: number; rawDist: number; reachable: boolean } {
  const vx = target.x - root.x;
  const vy = target.y - root.y;
  const vz = target.z - root.z;
  const rawDist = Math.hypot(vx, vy, vz);
  const maxReach = L1 + L2 - 2;
  const minReach = Math.abs(L1 - L2) + 25;
  const reachable = rawDist <= maxReach && rawDist >= minReach;
  const d = clamp(rawDist, minReach, maxReach);

  const invRaw = rawDist > 1e-4 ? 1 / rawDist : 0;
  const dx = vx * invRaw;
  const dy = vy * invRaw;
  const dz = vz * invRaw;

  const pDotD = poleDir.x * dx + poleDir.y * dy + poleDir.z * dz;
  let bx = poleDir.x - dx * pDotD;
  let by = poleDir.y - dy * pDotD;
  let bz = poleDir.z - dz * pDotD;
  const bLen = Math.hypot(bx, by, bz);
  if (bLen > 1e-4) {
    bx /= bLen;
    by /= bLen;
    bz /= bLen;
  } else {
    bx = 0;
    by = -1;
    bz = 0;
  }

  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(1 - cosAlpha * cosAlpha, 0));

  const cosGamma = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const interiorAngleDeg = Math.acos(cosGamma) * RAD2DEG;

  const along = L1 * cosAlpha;
  const perp = L1 * sinAlpha;

  return {
    mid: {
      x: root.x + dx * along + bx * perp,
      y: root.y + dy * along + by * perp,
      z: root.z + dz * along + bz * perp,
    },
    interiorAngleDeg,
    rawDist,
    reachable,
  };
}

/**
 * Signed clearance (mm) between an arm (forearm elbow->wrist + lower/mid upper-arm)
 * and the driver's full body collision envelope:
 *   1. Rotated belly/abdomen ellipsoid (matches bellyMesh.rotation.x = backReclineRad)
 *   2. Upper torso / chest elliptical cylinder along hip->shoulder (t in 0.15..0.85)
 *   3. Left & right thighs (hip->knee) against the forearm/hand when wheel is too low
 * Negative value = arm visibly penetrates body/belly/chest/thigh.
 */
function computeArmToBodyClearanceMm(
  shoulder: Vec3Mm,
  elbow: Vec3Mm,
  wrist: Vec3Mm,
  hipCenter: Vec3Mm,
  shoulderCenter: Vec3Mm,
  backReclineRad: number,
  bellyCenter: Vec3Mm,
  bellyRadii: Vec3Mm,
  leftHip: Vec3Mm,
  leftKnee: Vec3Mm,
  rightHip: Vec3Mm,
  rightKnee: Vec3Mm,
): number {
  let minClearance = Infinity;
  const cosR = Math.cos(backReclineRad);
  const sinR = Math.sin(backReclineRad);

  // Torso axis from hipCenter -> shoulderCenter
  const torsoDx = shoulderCenter.x - hipCenter.x;
  const torsoDy = shoulderCenter.y - hipCenter.y;
  const torsoDz = shoulderCenter.z - hipCenter.z;
  const torsoLenSq = Math.max(torsoDx * torsoDx + torsoDy * torsoDy + torsoDz * torsoDz, 1);

  const evalTorsoAndBelly = (px: number, py: number, pz: number, armR: number) => {
    // 1. Rotated belly ellipsoid (rotate relative vector into belly-local frame)
    const bx = px - bellyCenter.x;
    const by = py - bellyCenter.y;
    const bz = pz - bellyCenter.z;
    const localBy = by * cosR - bz * sinR;
    const localBz = by * sinR + bz * cosR;

    const rx = bellyRadii.x + armR;
    const ry = bellyRadii.y + armR;
    const rz = bellyRadii.z + armR;
    const normBelly = Math.hypot(bx / Math.max(rx, 1), localBy / Math.max(ry, 1), localBz / Math.max(rz, 1));
    const bellyClear = (normBelly - 1) * ((rx + ry + rz) / 3);
    if (bellyClear < minClearance) {
      minClearance = bellyClear;
    }

    // 2. Upper torso / chest elliptical cross-section along hipCenter -> shoulderCenter
    const tTorso =
      ((px - hipCenter.x) * torsoDx +
        (py - hipCenter.y) * torsoDy +
        (pz - hipCenter.z) * torsoDz) /
      torsoLenSq;
    if (tTorso >= 0.12 && tTorso <= 0.84) {
      const cx = hipCenter.x + torsoDx * tTorso;
      const cy = hipCenter.y + torsoDy * tTorso;
      const cz = hipCenter.z + torsoDz * tTorso;
      const dtx = px - cx;
      const dty = py - cy;
      const dtz = pz - cz;
      // Forward normal to reclined torso axis in YZ plane is (0, sinR, cosR)
      const forwardDist = dty * sinR + dtz * cosR;
      const baseR = 112 + 16 * tTorso;
      const chestRx = baseR * 1.12 + armR;
      const chestRz = baseR * 0.72 + armR;
      const normChest = Math.hypot(dtx / chestRx, forwardDist / chestRz);
      const chestClear = (normChest - 1) * ((chestRx + chestRz) * 0.5);
      if (chestClear < minClearance) {
        minClearance = chestClear;
      }
    }
  };

  const evalThigh = (
    px: number,
    py: number,
    pz: number,
    armR: number,
    hPt: Vec3Mm,
    kPt: Vec3Mm,
  ) => {
    const vx = kPt.x - hPt.x;
    const vy = kPt.y - hPt.y;
    const vz = kPt.z - hPt.z;
    const lenSq = Math.max(vx * vx + vy * vy + vz * vz, 1);
    const t = clamp(((px - hPt.x) * vx + (py - hPt.y) * vy + (pz - hPt.z) * vz) / lenSq, 0.22, 0.98);
    const cx = hPt.x + vx * t;
    const cy = hPt.y + vy * t;
    const cz = hPt.z + vz * t;
    const dist = Math.hypot(px - cx, py - cy, pz - cz);
    const thighR = 64 - 12 * t;
    const clear = dist - (thighR + armR);
    if (clear < minClearance) {
      minClearance = clear;
    }
  };

  // Sample forearm (elbow -> wrist): checks belly, chest, AND thighs!
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const px = elbow.x + (wrist.x - elbow.x) * t;
    const py = elbow.y + (wrist.y - elbow.y) * t;
    const pz = elbow.z + (wrist.z - elbow.z) * t;
    const foreR = 32 - 4 * t;
    evalTorsoAndBelly(px, py, pz, foreR);
    evalThigh(px, py, pz, foreR, leftHip, leftKnee);
    evalThigh(px, py, pz, foreR, rightHip, rightKnee);
  }

  // Sample lower & mid upper-arm (shoulder -> elbow, t >= 0.45): checks belly & chest
  for (let i = 5; i <= 10; i++) {
    const t = i / 10;
    const px = shoulder.x + (elbow.x - shoulder.x) * t;
    const py = shoulder.y + (elbow.y - shoulder.y) * t;
    const pz = shoulder.z + (elbow.z - shoulder.z) * t;
    evalTorsoAndBelly(px, py, pz, 35);
  }

  return Math.round(minClearance);
}

function classifyRange(
  val: number,
  optMin: number,
  optMax: number,
  warnMin: number,
  warnMax: number,
): ComfortStatus {
  if (val >= optMin && val <= optMax) return 'optimal';
  if (val >= warnMin && val <= warnMax) return 'warning';
  return 'out';
}

/**
 * Pure parametric solver: maps aluminum profile system (3090 / 4080),
 * driver anthropometrics, wheelbase model, and optional mirrored part overrides
 * into exact 3D rig geometry, IK driver pose, ergonomic angles, and cut-list BOM.
 *
 * Coordinate convention (mm):
 * - X: lateral (+right, -left, symmetric around 0)
 * - Y: vertical (+up from studio floor = 0)
 * - Z: longitudinal (+forward from rear end of main aluminum rails = 0)
 */
export function solveRigDesign(
  profileSeries: ProfileSeriesId,
  driver: DriverAnthropometrics,
  wheelbaseId: WheelbaseId,
  overrides: RigPartOverrides,
  pedalModelId: PedalModelId = 'simagic-p2000',
  motionSim: RigMotionSim = DEFAULT_RIG_MOTION_SIM,
  structure: RigStructureConfig = DEFAULT_RIG_STRUCTURE_CONFIG,
): SolvedRigGeometry {
  const profile = PROFILE_SERIES_SPECS[profileSeries];
  const wbSpec = getWheelbaseSpec(wheelbaseId);
  const pedalSpec = PEDAL_MODEL_SPECS[pedalModelId];
  const posture: RigPostureStyle = driver.posture;
  const steerAngleDeg = clamp(motionSim.steerAngleDeg || 0, -360, 360);
  const rawLeftTarget = motionSim.leftFootTarget ?? 'brake';
  const leftFootTarget =
    posture === 'formula' && rawLeftTarget === 'clutch' ? 'brake' : rawLeftTarget;
  const rightFootTarget = motionSim.rightFootTarget ?? 'throttle';
  const leftPedalPressPct =
    leftFootTarget === 'rest' ? 0 : clamp(motionSim.leftPedalPressPct || 0, 0, 100);
  const rightPedalPressPct =
    rightFootTarget === 'rest' ? 0 : clamp(motionSim.rightPedalPressPct || 0, 0, 100);
  const brakePressMode = motionSim.brakePressMode ?? 'leg-push';
  const bellyDepthMm = clamp(driver.bellyDepthCm ?? 4, 0, 14) * 10;

  const railW = profile.mainRail.widthMm;
  const railH = profile.mainRail.heightMm;
  const flatBarD = profile.wheelFlatBar.widthMm; // 90 mm (3090) or 80 mm (4080)
  const flatBarH = profile.wheelFlatBar.heightMm; // 30 mm (3090) or 40 mm (4080)
  const subH = profile.subProfile.heightMm;

  const railBottomYMm = profile.footHeightMm;
  const railCenterYMm = railBottomYMm + railH / 2;
  const railTopYMm = railBottomYMm + railH;

  // === 1. Driver Anthropometric Segment Lengths (mm) ===
  const heightMm = clamp(driver.heightCm, 145, 210) * 10;
  const legMm = clamp(driver.legLengthCm, 62, 115) * 10;
  const armMm = clamp(driver.armLengthCm, 56, 102) * 10;

  // Realistic anatomical proportions
  const thighLen = legMm * 0.525;
  const shinLen = legMm * 0.475;
  const torsoLen = heightMm * 0.275; // Hip center to shoulder center
  const neckToEye = heightMm * 0.125;
  const upperArmLen = armMm * 0.46;
  const forearmLen = armMm * 0.54; // Includes hand-to-grip center
  const shoulderHalfWidthMm = clamp(heightMm * 0.105, 165, 225);
  const hipHalfWidthMm = clamp(heightMm * 0.062, 95, 130);

  // === 2. Posture Ergonomic Baselines ===
  const postureDefaults: Record<
    RigPostureStyle,
    {
      seatOwnHeightMm: number;
      reclineDeg: number;
      pedalRiserMm: number;
      pedalTiltDeg: number;
      wheelTiltDeg: number;
      wheelTargetRelShoulderY: number;
      targetKneeDeg: number;
      targetElbowDeg: number;
    }
  > = {
    rally: {
      seatOwnHeightMm: 155, // Upright road/rally cushion (with electric lift range)
      reclineDeg: 11,
      pedalRiserMm: 35,
      pedalTiltDeg: 12,
      wheelTiltDeg: 10,
      wheelTargetRelShoulderY: -40,
      targetKneeDeg: 126,
      targetElbowDeg: 108,
    },
    gt3: {
      seatOwnHeightMm: 60, // Low GT3 racing bucket nestled cleanly via side L-brackets
      reclineDeg: 16,
      pedalRiserMm: 50,
      pedalTiltDeg: 16,
      wheelTiltDeg: 12,
      wheelTargetRelShoulderY: -15,
      targetKneeDeg: 136,
      targetElbowDeg: 110,
    },
    formula: {
      seatOwnHeightMm: 25, // Ultra-low reclined Formula tub
      reclineDeg: 35,
      pedalRiserMm: 215, // Elevated Formula pedal tower (~335 mm deck vs 65 mm seat)
      pedalTiltDeg: 14,
      wheelTiltDeg: 6,
      wheelTargetRelShoulderY: 60, // Elevated Formula steering wheel
      targetKneeDeg: 142,
      targetElbowDeg: 114,
    },
  };
  const pDef = postureDefaults[posture];

  // === 3. Frame Width (Default Total Outer Width = 500 mm, Symmetric Mirroring!) ===
  const defaultOuterWidthMm = 500;
  const defaultInnerWidth = defaultOuterWidthMm - railW * 2; // 420 mm on 4080, 440 mm on 3090
  const frameInnerWidthBounds: [number, number] = [
    440 - railW * 2,
    680 - railW * 2,
  ];
  const frameInnerWidthMm = roundToStep(
    clamp(
      overrides.frameInnerWidthMm ?? defaultInnerWidth,
      frameInnerWidthBounds[0],
      frameInnerWidthBounds[1],
    ),
    10,
  );
  const frameOuterWidthMm = frameInnerWidthMm + railW * 2;
  const railCenterXMm = frameInnerWidthMm / 2 + railW / 2;

  // === 4. Seat Module Height (Direct / Longitudinal Riser / Transverse Riser + Seat Own Height) ===
  const seatRiserSection =
    structure.seat.mountType === 'direct'
      ? null
      : getSeatRiserSection(structure.seat.riserHeightMm, profileSeries);
  const seatRiserActualHeightMm = seatRiserSection ? seatRiserSection.heightMm : 0;
  const seatOwnHeightMm = roundToStep(
    clamp(structure.seat.seatOwnHeightMm ?? pDef.seatOwnHeightMm, 15, 240),
    5,
  );

  // Direct-mounted GT3/Formula bucket drops neatly inside side L-brackets onto the "日" crossbeams;
  // riser mounts & Rally seats stack cleanly on top of the chassis + riser extrusions!
  const seatMountBaseYMm =
    structure.seat.mountType === 'direct' && posture === 'formula'
      ? railBottomYMm + 16
      : structure.seat.mountType === 'direct' && posture === 'gt3'
        ? railBottomYMm + 36
        : railTopYMm + seatRiserActualHeightMm;

  const seatHeightBounds: [number, number] = [55, 420];
  const autoSeatCushionYMm = roundToStep(
    clamp(seatMountBaseYMm + seatOwnHeightMm, seatHeightBounds[0], seatHeightBounds[1]),
    5,
  );
  const seatCushionSurfaceYMm = roundToStep(
    clamp(
      overrides.seatRailHeightMm ?? autoSeatCushionYMm,
      seatHeightBounds[0],
      seatHeightBounds[1],
    ),
    5,
  );
  const seatBaseYMm = Math.max(seatCushionSurfaceYMm - 42, 20);

  const seatOffsetBounds: [number, number] = [-100, 100];
  const seatOffsetZMm = roundToStep(
    clamp(overrides.seatOffsetZMm ?? 0, seatOffsetBounds[0], seatOffsetBounds[1]),
    5,
  );

  const seatBackReclineBounds: [number, number] =
    posture === 'formula' ? [22, 50] : posture === 'rally' ? [5, 38] : [6, 34];
  const seatPanTiltBounds: [number, number] = [-6, 18];

  const defaultBackReclineDeg = pDef.reclineDeg;
  const seatBackReclineDeg = Math.round(
    clamp(
      structure.seat.seatBackReclineDeg ?? defaultBackReclineDeg,
      seatBackReclineBounds[0],
      seatBackReclineBounds[1],
    ),
  );
  // Rally/street seats allow independent pan tilt; GT3 & Formula rigid buckets tilt as ONE piece!
  const seatPanTiltDeg =
    posture === 'rally'
      ? Math.round(
          clamp(
            structure.seat.seatPanTiltDeg ?? 0,
            seatPanTiltBounds[0],
            seatPanTiltBounds[1],
          ),
        )
      : seatBackReclineDeg - defaultBackReclineDeg;

  const backReclineRad = seatBackReclineDeg * DEG2RAD;
  const seatPanTiltRad = seatPanTiltDeg * DEG2RAD;
  // Positioned so seat rear aligns cleanly over the flush rear crossbeam of the "日" frame
  const baseSeatCenterZ = posture === 'formula' ? 320 : 250;
  const seatCenterZMm = baseSeatCenterZ + seatOffsetZMm;

  // Hip joint sits ~92 mm above butt cushion surface, near rear-middle of seat base
  const hip: Vec3Mm = {
    x: 0,
    y: seatCushionSurfaceYMm + 92,
    z: seatCenterZMm - 40,
  };

  // Shoulders rise up-and-back (-Z) from hip along backrest recline angle
  const shoulder: Vec3Mm = {
    x: 0,
    y: hip.y + torsoLen * Math.cos(backReclineRad),
    z: hip.z - torsoLen * Math.sin(backReclineRad),
  };

  // Head ALWAYS remains strictly upright / level looking forward (+Z), never lying back with the seat!
  // As backrest reclines further, natural cervical flexion keeps the upright head balanced above the chest.
  const neckForwardMm = clamp(10 + Math.sin(backReclineRad) * 68, 10, 62);
  const headCenter: Vec3Mm = {
    x: 0,
    y: shoulder.y + neckToEye * (1 - 0.08 * Math.sin(backReclineRad)),
    z: shoulder.z + neckForwardMm,
  };
  const eye: Vec3Mm = {
    x: 0,
    y: headCenter.y,
    z: headCenter.z + 95,
  };

  // === 5. Recommended Pedal Tilt (Auto 90° Perpendicular Ankle!), Position & Frame Length ===
  const pedalUprightBounds: [number, number] = [0, 340];
  const pedalUprightHeightMm = roundToStep(
    clamp(
      overrides.pedalUprightHeightMm ?? pDef.pedalRiserMm,
      pedalUprightBounds[0],
      pedalUprightBounds[1],
    ),
    5,
  );
  // Supports negative tilt (-35°..+35°): negative tilts front downward so vertical pedals can stay 90° to the shin!
  const pedalTiltBounds: [number, number] = [-35, 35];

  const pedalFaceAngleRangeDeg: [number, number] = pedalSpec.faceAngleRangeDeg;
  const pedalFaceAngleDeg = Math.round(
    clamp(
      structure.pedal.faceAngleDeg ?? pedalSpec.faceAngleFromDeckDeg,
      pedalFaceAngleRangeDeg[0],
      pedalFaceAngleRangeDeg[1],
    ),
  );

  // Pedal deck center Y sits on top of main rail + pedal upright height + sub-profile thickness
  const pedalDeckYMm = railTopYMm + pedalUprightHeightMm + (pedalUprightHeightMm > 0 ? subH * 0.5 : 18);

  const evalRestGeometry = (tiltDegCandidate: number) => {
    const tRad = tiltDegCandidate * DEG2RAD;
    const restLean = (90 - pedalFaceAngleDeg) * DEG2RAD;
    const padLZ = pedalSpec.pivotZOffsetMm + pedalSpec.padCenterHeightMm * Math.sin(restLean);
    const padLY = 14 + pedalSpec.padCenterHeightMm * Math.cos(restLean);
    const padWorldY = pedalDeckYMm + padLY * Math.cos(tRad) + padLZ * Math.sin(tRad);
    const padRelZ = padLZ * Math.cos(tRad) - padLY * Math.sin(tRad);
    const worldLean = restLean - tRad;
    const faceDirY = Math.cos(worldLean);
    const faceDirZ = Math.sin(worldLean);
    const ankleY = Math.max(padWorldY + faceDirZ * 20 - faceDirY * 108, 25);
    const ankleRelZ = padRelZ - faceDirY * 20 - faceDirZ * 108;
    return { ankleY, ankleRelZ };
  };

  // Compute ideal hip-to-ankle distance for target knee angle via Law of Cosines
  const idealHipToAnkle = Math.sqrt(
    thighLen * thighLen +
      shinLen * shinLen -
      2 * thighLen * shinLen * Math.cos(pDef.targetKneeDeg * DEG2RAD),
  );

  // Always solve the auto-recommended 90°-ankle pedal tilt so sliders can display the exact recommended marker
  let tiltIter = 0;
  for (let iter = 0; iter < 5; iter++) {
    const { ankleY, ankleRelZ } = evalRestGeometry(tiltIter);
    const dyLeg = ankleY - hip.y;
    const horizReach = Math.sqrt(
      Math.max(idealHipToAnkle * idealHipToAnkle - dyLeg * dyLeg, 460 * 460),
    );
    const estPedalZ =
      overrides.pedalOffsetZMm ?? roundToStep(hip.z + horizReach - ankleRelZ, 10);
    const estAnkle: Vec3Mm = { x: 0, y: ankleY, z: estPedalZ + ankleRelZ };
    const estIK = solveTwoBoneIKYZ(hip, estAnkle, thighLen, shinLen, 1);
    const shinAngleDeg = Math.atan2(estIK.mid.y - estAnkle.y, estAnkle.z - estIK.mid.z) * RAD2DEG;
    tiltIter = clamp(
      90 - pedalFaceAngleDeg - shinAngleDeg,
      pedalTiltBounds[0],
      pedalTiltBounds[1],
    );
  }
  const autoPedalTiltDeg = Math.round(tiltIter);
  const pedalTiltDeg =
    overrides.pedalTiltDeg !== null
      ? Math.round(clamp(overrides.pedalTiltDeg, pedalTiltBounds[0], pedalTiltBounds[1]))
      : autoPedalTiltDeg;
  const pedalTiltRad = pedalTiltDeg * DEG2RAD;

  const { ankleY: restAnkleTargetY, ankleRelZ: restAnkleRelZ } = evalRestGeometry(pedalTiltDeg);
  const dyLeg = restAnkleTargetY - hip.y;
  const idealHorizontalLegReach = Math.sqrt(
    Math.max(idealHipToAnkle * idealHipToAnkle - dyLeg * dyLeg, 460 * 460),
  );
  const autoPedalOffsetZ = roundToStep(hip.z + idealHorizontalLegReach - restAnkleRelZ, 10);

  // Frame length adapts automatically to driver leg length & posture, with manual override
  const minFrameLen = Math.max(1060, roundToStep(seatCenterZMm + 680, 10));
  const frameLengthBounds: [number, number] = [minFrameLen, 1750];
  const autoFrameLength = roundToStep(
    clamp(autoPedalOffsetZ + 190, frameLengthBounds[0], frameLengthBounds[1]),
    10,
  );
  const frameLengthMm = roundToStep(
    clamp(
      overrides.frameLengthMm ?? autoFrameLength,
      frameLengthBounds[0],
      frameLengthBounds[1],
    ),
    10,
  );

  // Clamp pedal fore-aft cleanly inside frame & ahead of seat front
  const pedalOffsetZBounds: [number, number] = [
    roundToStep(seatCenterZMm + 560, 10),
    roundToStep(frameLengthMm - 140, 10),
  ];
  const pedalOffsetZMm = roundToStep(
    clamp(
      overrides.pedalOffsetZMm ?? autoPedalOffsetZ,
      pedalOffsetZBounds[0],
      pedalOffsetZBounds[1],
    ),
    10,
  );

  const pedalFaceCenterZMm = pedalOffsetZMm + 85;
  const pedalFaceCenterYMm = pedalDeckYMm + 115;

  // === 6. Wheelbase Tilt Adapter, Flat Crossbeam & Twin Uprights ===
  const wheelbaseTiltBounds: [number, number] = [0, 25];
  const wheelbaseTiltDeg = Math.round(
    clamp(
      overrides.wheelbaseTiltDeg ?? pDef.wheelTiltDeg,
      wheelbaseTiltBounds[0],
      wheelbaseTiltBounds[1],
    ),
  );
  const wheelbaseTiltRad = wheelbaseTiltDeg * DEG2RAD;

  // Ideal steering grip distance from shoulders using Law of Cosines for target elbow angle
  const idealShoulderToGrip = Math.sqrt(
    upperArmLen * upperArmLen +
      forearmLen * forearmLen -
      2 * upperArmLen * forearmLen * Math.cos(pDef.targetElbowDeg * DEG2RAD),
  );
  const autoRimY = clamp(
    shoulder.y + pDef.wheelTargetRelShoulderY,
    railTopYMm + 310,
    eye.y - 125,
  );
  const dyArm = autoRimY - shoulder.y;
  const autoRimZ =
    shoulder.z +
    Math.sqrt(Math.max(idealShoulderToGrip * idealShoulderToGrip - dyArm * dyArm, 280 * 280));

  // Given desired rim position, steering wheel diameter/dish/hub offset, & selected wheelbase geometry,
  // compute where the flat horizontal wheel crossbeam & uprights naturally belong!
  const wheelConfig = sanitizeSteeringWheelConfig(structure.wheel);
  const wheelDiameterMm = wheelConfig.diameterMm;
  const wheelDishMm = wheelConfig.dishMm;
  const wheelHubOffsetMm = wheelConfig.hubOffsetMm;
  const totalWheelOffsetMm = wheelDishMm + wheelHubOffsetMm;
  const bodyCenterDistFromRimMm =
    totalWheelOffsetMm + wbSpec.shaftLengthMm + wbSpec.bodyLengthMm * 0.5;
  const wbBottomRelShaftMm = (wbSpec.bodyCenterOffsetYMm ?? 0) - wbSpec.heightMm * 0.5;
  // Steel tilt-adjustable adapter bracket adds compact vertical clearance between flat bar top & wheelbase bottom
  const adapterHeightMm = 26;

  // Forward along +Z in rig coords: wheelbase tilts UP toward driver (-Z), so tilting by +tiltRad
  // pitches the front (+rim toward -Z) UP and the rear (+Z) DOWN:
  // In rig coords (+Z forward away from driver, +Y up):
  // A point at local (dAlongForward, yLocal) from rim center maps to:
  //   z = rimZ + dAlongForward * cos(tilt) + yLocal * sin(tilt)
  //   y = rimY - dAlongForward * sin(tilt) + yLocal * cos(tilt)
  const cosT = Math.cos(wheelbaseTiltRad);
  const sinT = Math.sin(wheelbaseTiltRad);

  const autoUprightZ = roundToStep(
    autoRimZ + bodyCenterDistFromRimMm * cosT + wbBottomRelShaftMm * sinT,
    10,
  );
  const autoWbBottomY =
    autoRimY - bodyCenterDistFromRimMm * sinT + wbBottomRelShaftMm * cosT;
  const autoDeckCenterY = roundToStep(autoWbBottomY - adapterHeightMm - flatBarH / 2, 5);

  // Coupled bounds for wheel uprights Z (must stay between seat front and pedal area)
  const wheelUprightZBounds: [number, number] = [
    roundToStep(seatCenterZMm + 250, 10),
    roundToStep(Math.min(pedalOffsetZMm - 110, frameLengthMm - 260), 10),
  ];
  const wheelUprightZMm = roundToStep(
    clamp(
      overrides.wheelUprightZMm ?? autoUprightZ,
      wheelUprightZBounds[0],
      wheelUprightZBounds[1],
    ),
    10,
  );

  // Coupled bounds for wheel upright height & flat wheel deck height
  const wheelUprightHeightBounds: [number, number] = [420, 820];
  const defaultUprightH = roundToStep(
    clamp(autoDeckCenterY - railTopYMm + flatBarH / 2 + 55, 480, 760),
    10,
  );

  let wheelUprightHeightMm = roundToStep(
    clamp(
      overrides.wheelUprightHeightMm ?? defaultUprightH,
      wheelUprightHeightBounds[0],
      wheelUprightHeightBounds[1],
    ),
    10,
  );

  const minDeckY = railTopYMm + 240;
  const maxDeckYForManual = railTopYMm + wheelUprightHeightBounds[1] - flatBarH / 2 - 10;
  const desiredDeckYBeforeClamp = roundToStep(
    clamp(
      overrides.wheelDeckHeightMm ?? autoDeckCenterY,
      minDeckY,
      maxDeckYForManual,
    ),
    5,
  );
  // Minimum upright height that supports the target wheel crossbeam without forcing it downward
  const minSafeWheelUprightHeightMm = roundToStep(
    clamp(
      desiredDeckYBeforeClamp + flatBarH / 2 + 15 - railTopYMm,
      wheelUprightHeightBounds[0],
      wheelUprightHeightBounds[1],
    ),
    10,
  );
  let wheelDeckHeightMm = desiredDeckYBeforeClamp;

  // Coupled constraint propagation:
  // - If user manually raised wheelDeckHeight above the current upright top, extend uprights to support it.
  // - If user manually lowered wheelUprightHeight below the current wheel deck, clamp deck down inside uprights!
  const requiredMinUprightForDeck = roundToStep(
    wheelDeckHeightMm + flatBarH / 2 + 15 - railTopYMm,
    10,
  );
  if (overrides.wheelUprightHeightMm !== null && overrides.wheelDeckHeightMm === null) {
    // User adjusted upright height explicitly -> clamp auto deck inside upright height
    wheelDeckHeightMm = Math.min(
      wheelDeckHeightMm,
      railTopYMm + wheelUprightHeightMm - flatBarH / 2 - 15,
    );
  } else if (requiredMinUprightForDeck > wheelUprightHeightMm) {
    if (overrides.wheelDeckHeightMm !== null && overrides.wheelUprightHeightMm === null) {
      // Auto-extend uprights when user raises deck
      wheelUprightHeightMm = clamp(
        requiredMinUprightForDeck,
        wheelUprightHeightBounds[0],
        wheelUprightHeightBounds[1],
      );
    } else {
      // Both manually set -> keep deck physically seated inside uprights
      wheelDeckHeightMm = Math.min(
        wheelDeckHeightMm,
        railTopYMm + wheelUprightHeightMm - flatBarH / 2 - 15,
      );
    }
  }

  const wheelDeckHeightBounds: [number, number] = [
    minDeckY,
    Math.max(minDeckY + 40, railTopYMm + wheelUprightHeightMm - flatBarH / 2 - 15),
  ];
  wheelDeckHeightMm = clamp(wheelDeckHeightMm, wheelDeckHeightBounds[0], wheelDeckHeightBounds[1]);

  const wheelDeckTopYMm = wheelDeckHeightMm + flatBarH / 2;
  const wheelDeckBottomYMm = wheelDeckHeightMm - flatBarH / 2;

  // Back-calculate exact steering wheel rim center from the flat crossbeam top + tilt adapter + wheelbase!
  // Baseplate center sits at (wheelUprightZMm, wheelDeckTopYMm + adapterHeightMm)
  const wbBottomCenterY = wheelDeckTopYMm + adapterHeightMm;
  const wbBottomCenterZ = wheelUprightZMm;

  const wheelRimCenterZMm =
    wbBottomCenterZ - bodyCenterDistFromRimMm * cosT - wbBottomRelShaftMm * sinT;
  const wheelRimCenterYMm =
    wbBottomCenterY + bodyCenterDistFromRimMm * sinT - wbBottomRelShaftMm * cosT;

  const wbTopRelShaftMm = (wbSpec.bodyCenterOffsetYMm ?? 0) + wbSpec.heightMm * 0.5;
  const wbRearDistMm = totalWheelOffsetMm + wbSpec.totalLengthMm + 3;
  const wheelbaseTailZMm =
    wheelRimCenterZMm + wbRearDistMm * cosT + wbTopRelShaftMm * sinT;
  const wheelbaseTailRelEyeMm = Math.round(wheelbaseTailZMm - eye.z);

  // === 7. Solve Exact Multi-Pedal Contact (方案 A: Heel-Pivot vs Leg-Push) & True 3D 2-Bone IK ===
  const computeRawPedalSurface = (
    xMm: number,
    pressPct: number,
    role: 'clutch' | 'brake' | 'throttle',
  ) => {
    const maxDeg = role === 'brake' ? pedalSpec.brakeMaxSwingDeg : pedalSpec.maxSwingDeg;
    const swingRad = (clamp(pressPct, 0, 100) / 100) * maxDeg * DEG2RAD;
    const leanFromNormalRad = (90 - pedalFaceAngleDeg) * DEG2RAD + swingRad;
    const padLocalZ =
      pedalSpec.pivotZOffsetMm + pedalSpec.padCenterHeightMm * Math.sin(leanFromNormalRad);
    const padLocalY = 14 + pedalSpec.padCenterHeightMm * Math.cos(leanFromNormalRad);

    const cosP = Math.cos(pedalTiltRad);
    const sinP = Math.sin(pedalTiltRad);
    const padWorldY = pedalDeckYMm + padLocalY * cosP + padLocalZ * sinP;
    const padWorldZ = pedalOffsetZMm + padLocalZ * cosP - padLocalY * sinP;

    const worldLeanFromVert = leanFromNormalRad - pedalTiltRad;
    const faceDirY = Math.cos(worldLeanFromVert);
    const faceDirZ = Math.sin(worldLeanFromVert);

    const normZ = -faceDirY;
    const normY = faceDirZ;

    const ballY = padWorldY + normY * 20;
    const ballZ = padWorldZ + normZ * 20;

    // Flush-on-pedal heel position (used at 0% rest and as full-push endpoint)
    const flushAnkleY = Math.max(ballY - faceDirY * 108, 25);
    const flushAnkleZ = ballZ - faceDirZ * 108;

    const footTipY = ballY + faceDirY * 50;
    const footTipZ = ballZ + faceDirZ * 50;

    return {
      swingRad,
      padWorldY,
      padWorldZ,
      ballY,
      ballZ,
      faceDirY,
      faceDirZ,
      flushAnkle: { x: xMm, y: flushAnkleY, z: flushAnkleZ },
      flushFootTip: { x: xMm, y: footTipY, z: footTipZ },
    };
  };

  /**
   * 方案 A Pedal Biomechanics:
   * - Throttle ALWAYS uses fixed-heel ankle pivot (heel stays planted, thigh & knee do NOT move,
   *   foot rotates around ankle so ball tracks depressed pedal pad).
   * - Brake & Clutch follow `brakePressMode`:
   *   - 'heel-pivot': heel stays planted, pure ankle plantarflexion.
   *   - 'leg-push': heavy braking / deep clutch — quadriceps push knee slightly forward while
   *     ankle stays braced near 90° (heel shifts ~76% of pedal travel).
   */
  const computePedalFootPose = (
    xMm: number,
    pressPct: number,
    role: 'clutch' | 'brake' | 'throttle',
  ) => {
    const restSurf = computeRawPedalSurface(xMm, 0, role);
    const activeSurf =
      pressPct <= 0 ? restSurf : computeRawPedalSurface(xMm, pressPct, role);

    const useHeelPivot = role === 'throttle' || brakePressMode === 'heel-pivot';
    if (pressPct <= 0) {
      return {
        swingRad: 0,
        padWorldY: restSurf.padWorldY,
        padWorldZ: restSurf.padWorldZ,
        ankle: restSurf.flushAnkle,
        footTip: restSurf.flushFootTip,
        soleReachExceeded: false,
      };
    }

    if (useHeelPivot) {
      // Heel remains planted at restSurf.flushAnkle -> thigh & knee stay 100% stationary!
      const plantedAnkle = restSurf.flushAnkle;
      const dy = activeSurf.ballY - plantedAnkle.y;
      const dz = activeSurf.ballZ - plantedAnkle.z;
      const soleDist = Math.max(Math.hypot(dy, dz), 1);
      const uy = dy / soleDist;
      const uz = dz / soleDist;
      // Foot length heel->toe = 158 mm along the rotated sole vector toward depressed pad
      const footTip: Vec3Mm = {
        x: xMm,
        y: plantedAnkle.y + uy * 158,
        z: plantedAnkle.z + uz * 158,
      };
      // Natural heel-to-ball reach ~112-132 mm; > 136 mm means heel must lift / cannot reach while planted
      const soleReachExceeded = soleDist > 136;
      return {
        swingRad: activeSurf.swingRad,
        padWorldY: activeSurf.padWorldY,
        padWorldZ: activeSurf.padWorldZ,
        ankle: plantedAnkle,
        footTip,
        soleReachExceeded,
      };
    }

    // Heavy braking / deep clutch 'leg-push': quadriceps extend knee slightly while ankle stays braced (~24% flex)
    const pushFrac = 0.76;
    const ankle: Vec3Mm = {
      x: xMm,
      y: restSurf.flushAnkle.y + (activeSurf.flushAnkle.y - restSurf.flushAnkle.y) * pushFrac,
      z: restSurf.flushAnkle.z + (activeSurf.flushAnkle.z - restSurf.flushAnkle.z) * pushFrac,
    };
    const dy = activeSurf.ballY - ankle.y;
    const dz = activeSurf.ballZ - ankle.z;
    const soleDist = Math.max(Math.hypot(dy, dz), 1);
    const footTip: Vec3Mm = {
      x: xMm,
      y: ankle.y + (dy / soleDist) * 158,
      z: ankle.z + (dz / soleDist) * 158,
    };
    return {
      swingRad: activeSurf.swingRad,
      padWorldY: activeSurf.padWorldY,
      padWorldZ: activeSurf.padWorldZ,
      ankle,
      footTip,
      soleReachExceeded: soleDist > 136,
    };
  };

  const computeRestingFootPose = (xMm: number) => {
    const restBase = computeRawPedalSurface(xMm, 0, 'throttle');
    const heelY = pedalDeckYMm + pedalSpec.heelRestHeightMm + 20;
    const heelZ = pedalOffsetZMm - 35;
    return {
      swingRad: 0,
      padWorldY: restBase.padWorldY,
      padWorldZ: restBase.padWorldZ,
      ankle: { x: xMm, y: heelY, z: heelZ },
      footTip: { x: xMm, y: heelY + 110, z: heelZ + 95 },
      soleReachExceeded: false,
    };
  };

  // Standard 3-pedal lateral X positions matching rigBuilder.ts (in mm: -X = left, +X = right)
  const pedalX = { clutch: -112, brake: 0, throttle: 112, leftRest: -175, rightRest: 155 };

  // Per-pedal press depth (0..100%) driven by whichever foot is currently on that pedal
  const clutchPressPct = leftFootTarget === 'clutch' ? leftPedalPressPct : 0;
  const brakePressPct = Math.max(
    leftFootTarget === 'brake' ? leftPedalPressPct : 0,
    rightFootTarget === 'brake' ? rightPedalPressPct : 0,
  );
  const throttlePressPct = rightFootTarget === 'throttle' ? rightPedalPressPct : 0;

  const pedalSwingRad = {
    clutch: (clutchPressPct / 100) * pedalSpec.maxSwingDeg * DEG2RAD,
    brake: (brakePressPct / 100) * pedalSpec.brakeMaxSwingDeg * DEG2RAD,
    throttle: (throttlePressPct / 100) * pedalSpec.maxSwingDeg * DEG2RAD,
  };

  const leftFootPose =
    leftFootTarget === 'rest'
      ? computeRestingFootPose(pedalX.leftRest)
      : leftFootTarget === 'clutch'
        ? computePedalFootPose(pedalX.clutch, leftPedalPressPct, 'clutch')
        : computePedalFootPose(pedalX.brake, leftPedalPressPct, 'brake');

  const rightFootPose =
    rightFootTarget === 'rest'
      ? computeRestingFootPose(pedalX.rightRest)
      : rightFootTarget === 'brake'
        ? computePedalFootPose(pedalX.brake, rightPedalPressPct, 'brake')
        : computePedalFootPose(pedalX.throttle, rightPedalPressPct, 'throttle');

  const leftHip: Vec3Mm = { x: -hipHalfWidthMm, y: hip.y, z: hip.z };
  const rightHip: Vec3Mm = { x: hipHalfWidthMm, y: hip.y, z: hip.z };

  // True 3D 2-bone IK for left & right legs (knees bend upward & slightly outward naturally!)
  const leftLegIK = solveTwoBoneIK3D(leftHip, leftFootPose.ankle, thighLen, shinLen, {
    x: -0.14,
    y: 0.98,
    z: 0.06,
  });
  const rightLegIK = solveTwoBoneIK3D(rightHip, rightFootPose.ankle, thighLen, shinLen, {
    x: 0.14,
    y: 0.98,
    z: 0.06,
  });

  // Evaluate 100% full-press reachability for BOTH active foot assignments
  const leftFullTarget =
    leftFootTarget === 'rest'
      ? null
      : computePedalFootPose(
          leftFootTarget === 'clutch' ? pedalX.clutch : pedalX.brake,
          100,
          leftFootTarget === 'clutch' ? 'clutch' : 'brake',
        );
  const rightFullTarget =
    rightFootTarget === 'rest'
      ? null
      : computePedalFootPose(
          rightFootTarget === 'brake' ? pedalX.brake : pedalX.throttle,
          100,
          rightFootTarget === 'brake' ? 'brake' : 'throttle',
        );

  const leftFullIK = leftFullTarget
    ? solveTwoBoneIK3D(leftHip, leftFullTarget.ankle, thighLen, shinLen, {
        x: -0.14,
        y: 0.98,
        z: 0.06,
      })
    : null;
  const rightFullIK = rightFullTarget
    ? solveTwoBoneIK3D(rightHip, rightFullTarget.ankle, thighLen, shinLen, {
        x: 0.14,
        y: 0.98,
        z: 0.06,
      })
    : null;

  const leftKnee = leftLegIK.mid;
  const rightKnee = rightLegIK.mid;
  const leftAnkle = leftFootPose.ankle;
  const leftFootTip = leftFootPose.footTip;
  const rightAnkle = rightFootPose.ankle;
  const rightFootTip = rightFootPose.footTip;

  const calcAnkleAngle3D = (kneePt: Vec3Mm, anklePt: Vec3Mm, tipPt: Vec3Mm): number => {
    const sx = kneePt.x - anklePt.x;
    const sy = kneePt.y - anklePt.y;
    const sz = kneePt.z - anklePt.z;
    const fx = tipPt.x - anklePt.x;
    const fy = tipPt.y - anklePt.y;
    const fz = tipPt.z - anklePt.z;
    const dotA = sx * fx + sy * fy + sz * fz;
    const magA = Math.max(Math.hypot(sx, sy, sz) * Math.hypot(fx, fy, fz), 1);
    return Math.acos(clamp(dotA / magA, -1, 1)) * RAD2DEG;
  };

  const leftLegAnkleDeg = calcAnkleAngle3D(leftKnee, leftAnkle, leftFootTip);
  const rightLegAnkleDeg = calcAnkleAngle3D(rightKnee, rightAnkle, rightFootTip);

  // Thigh-to-Seat-Front-Cushion Interference Check:
  // Matches exact front thigh lip + 22 mm pillowed cushion top surface in seatBuilder.ts,
  // including real vertical shift from seat pan tilt (Rally) or whole-bucket tilt (GT3/Formula)!
  const basePanProfile =
    posture === 'formula'
      ? { midZOff: 240, midTopYOff: 132, frontZOff: 430, frontTopYOff: 238 }
      : posture === 'rally'
        ? { midZOff: 110, midTopYOff: 74, frontZOff: 260, frontTopYOff: 88 }
        : { midZOff: 115, midTopYOff: 84, frontZOff: 270, frontTopYOff: 134 };
  const sinPan = Math.sin(seatPanTiltRad);
  const seatPanProfile = {
    midZOff: basePanProfile.midZOff,
    midTopYOff: basePanProfile.midTopYOff + (basePanProfile.midZOff + 40) * sinPan,
    frontZOff: basePanProfile.frontZOff,
    frontTopYOff: basePanProfile.frontTopYOff + (basePanProfile.frontZOff + 40) * sinPan,
  };

  const MAX_THIGH_SEAT_DEFORMATION_MM = 24; // Max comfortable thigh muscle + seat foam compression
  const computeThighSeatCompressionMm = (hipPt: Vec3Mm, kneePt: Vec3Mm): number => {
    let maxPenetration = 0;
    const zStart = seatCenterZMm + seatPanProfile.midZOff;
    const zEnd = seatCenterZMm + seatPanProfile.frontZOff;
    const yStart = seatBaseYMm + seatPanProfile.midTopYOff;
    const yEnd = seatBaseYMm + seatPanProfile.frontTopYOff;
    const dzSpan = Math.max(kneePt.z - hipPt.z, 1);

    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      const sampleZ = zStart + (zEnd - zStart) * f;
      if (sampleZ > kneePt.z + 10) continue;
      const seatTopY = yStart + (yEnd - yStart) * f;
      const t = clamp((sampleZ - hipPt.z) / dzSpan, 0, 1);
      const thighCenterY = hipPt.y + (kneePt.y - hipPt.y) * t;
      // Match visual thigh segment radius in rigBuilder.ts (66 mm near hip -> 52 mm near knee)
      const thighRadius = 66 - 14 * t;
      const thighBottomY = thighCenterY - thighRadius;
      const penetration = seatTopY - thighBottomY;
      if (penetration > maxPenetration) {
        maxPenetration = penetration;
      }
    }
    return Math.round(Math.max(0, maxPenetration));
  };

  const leftThighSeatCompressionMm = computeThighSeatCompressionMm(leftHip, leftKnee);
  const rightThighSeatCompressionMm = computeThighSeatCompressionMm(rightHip, rightKnee);
  const leftThighSeatInterference = leftThighSeatCompressionMm > MAX_THIGH_SEAT_DEFORMATION_MM;
  const rightThighSeatInterference = rightThighSeatCompressionMm > MAX_THIGH_SEAT_DEFORMATION_MM;

  // Current-pose reachability check ("如果长度不够，则把整条腿标红")
  const leftLegTooShort =
    leftFootTarget !== 'rest' &&
    (leftLegIK.rawDist > thighLen + shinLen - 8 || leftLegIK.interiorAngleDeg > 168);
  const rightLegTooShort =
    rightFootTarget !== 'rest' &&
    (rightLegIK.rawDist > thighLen + shinLen - 8 || rightLegIK.interiorAngleDeg > 168);

  // Acute ankle angle check ("脚底如果和小腿是锐角，则把脚和小腿标红")
  const leftAnkleAcute = leftFootTarget !== 'rest' && Math.round(leftLegAnkleDeg) < 90;
  const rightAnkleAcute = rightFootTarget !== 'rest' && Math.round(rightLegAnkleDeg) < 90;

  // Over-extended ankle check under fixed-heel pivot (> 126° toe-tip strain or sole reach exceeded)
  const leftAnkleOverExtended =
    leftFootTarget !== 'rest' &&
    (leftFootPose.soleReachExceeded || Math.round(leftLegAnkleDeg) > 126);
  const rightAnkleOverExtended =
    rightFootTarget !== 'rest' &&
    (rightFootPose.soleReachExceeded || Math.round(rightLegAnkleDeg) > 126);

  const leftLegOverExtended = Boolean(
    leftLegTooShort ||
      (leftFullIK &&
        (leftFullIK.rawDist > thighLen + shinLen - 8 || leftFullIK.interiorAngleDeg > 168)),
  );
  const rightLegOverExtended = Boolean(
    rightLegTooShort ||
      (rightFullIK &&
        (rightFullIK.rawDist > thighLen + shinLen - 8 || rightFullIK.interiorAngleDeg > 168)),
  );

  const maxFullPressKneeDeg = Math.max(
    leftFullIK ? leftFullIK.interiorAngleDeg : 0,
    rightFullIK ? rightFullIK.interiorAngleDeg : 0,
    rightLegIK.interiorAngleDeg,
  );
  const pedalFullPressReachable = !leftLegOverExtended && !rightLegOverExtended;
  const activeAnkleDeg =
    leftPedalPressPct > rightPedalPressPct ? leftLegAnkleDeg : rightLegAnkleDeg;
  const anyAnkleAcute = leftAnkleAcute || rightAnkleAcute;
  const anyAnkleOver = leftAnkleOverExtended || rightAnkleOverExtended;
  const anyThighSeat = leftThighSeatInterference || rightThighSeatInterference;
  const pedalPressStatus: ComfortStatus =
    !pedalFullPressReachable || anyAnkleAcute || anyAnkleOver || anyThighSeat
      ? 'out'
      : maxFullPressKneeDeg <= 160 && activeAnkleDeg >= 90 && activeAnkleDeg <= 122
        ? 'optimal'
        : 'warning';

  // === Torso Belly Ellipsoid (for realistic belly silhouette + arm-to-belly interference check) ===
  const sinBack = Math.sin(backReclineRad);
  const cosBack = Math.cos(backReclineRad);
  const bellyAnchorY = hip.y + (shoulder.y - hip.y) * 0.36;
  const bellyAnchorZ = hip.z + (shoulder.z - hip.z) * 0.36;
  const bellyCenter: Vec3Mm = {
    x: 0,
    y: bellyAnchorY + sinBack * (44 + bellyDepthMm * 0.35),
    z: bellyAnchorZ + cosBack * (62 + bellyDepthMm * 0.52),
  };
  const bellyRadiiMm: Vec3Mm = {
    x: shoulderHalfWidthMm * 0.66 + bellyDepthMm * 0.28,
    y: torsoLen * 0.33 + bellyDepthMm * 0.16,
    z: 66 + bellyDepthMm * 0.64,
  };

  // === Full 3D Dual-Arm IK for Steering Rotation (-360° .. +360° with realistic hand-over-hand!) ===
  // Grip centerline radius adapts dynamically to the selected wheel outer diameter (260 - 360 mm)
  const rimTubeRadiusMm = wheelDiameterMm <= 290 ? 14.5 : 16;
  const rimGripRadiusMm = Math.max(wheelDiameterMm * 0.5 - rimTubeRadiusMm, 105);
  const smooth01 = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / Math.max(b - a, 1e-4), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /**
   * Computes realistic grip angles & column lift for left & right hands on the 320 mm rim
   * across a full -360° to +360° steering wheel sweep:
   * - |angle| <= 145°: fixed 9-and-3 racing grip
   * - 145°..360°: smooth hand-over-hand release & re-grip so wrists never twist unnaturally
   *   and both hands return seamlessly to 9 & 3 o'clock at ±360°!
   */
  const computeRimHands = (angleDeg: number) => {
    const a = Math.abs(angleDeg);
    const isRightTurn = angleDeg >= 0;

    // Leading hand (left hand on right turn) starts at 9 o'clock (180°) and pulls clockwise
    let leadDeg: number;
    let leadLiftMm = 0;
    if (a <= 245) {
      leadDeg = 180 - a;
      // Subtle forward lift toward driver when crossing over the trailing arm around 120°..210°
      leadLiftMm = 24 * Math.sin(smooth01(105, 225, a) * Math.PI);
    } else if (a <= 320) {
      const s = smooth01(245, 320, a);
      // Release from bottom-right (-65°) and swing smoothly back up to 10:30 (220°)
      leadDeg = -65 + (220 - -65) * s;
      leadLiftMm = 42 * Math.sin(s * Math.PI);
    } else {
      leadDeg = 220 - (a - 320); // Arrives cleanly back at 180° (9 o'clock) at 360°!
    }

    // Trailing hand (right hand on right turn) starts at 3 o'clock (0°) and pulls clockwise
    let trailDeg: number;
    let trailLiftMm = 0;
    if (a <= 145) {
      trailDeg = -a;
    } else if (a <= 215) {
      const s = smooth01(145, 215, a);
      // Release from bottom-left (-145°) and swing up over the top to 10:30 (+145°)
      trailDeg = -145 + (145 - -145) * s;
      trailLiftMm = 44 * Math.sin(s * Math.PI);
    } else {
      trailDeg = 145 - (a - 215); // Arrives cleanly back at 0° (3 o'clock) at 360°!
    }

    const toLocal = (deg: number, liftMm: number, mirrorX: boolean) => {
      const rad = deg * DEG2RAD;
      const x = Math.cos(rad) * rimGripRadiusMm * (mirrorX ? -1 : 1);
      const y = Math.sin(rad) * rimGripRadiusMm;
      return { x, y, liftMm };
    };

    if (isRightTurn) {
      return {
        left: toLocal(leadDeg, leadLiftMm, false),
        right: toLocal(trailDeg, trailLiftMm, false),
      };
    }
    // Mirror symmetrically for left turn (angleDeg < 0): right hand leads counter-clockwise!
    return {
      left: toLocal(trailDeg, trailLiftMm, true),
      right: toLocal(leadDeg, leadLiftMm, true),
    };
  };

  const solveArmsAtSteer = (angleDeg: number) => {
    const hands = computeRimHands(angleDeg);

    // Wheelbase tilt pitches 12-o'clock top forward (+Z) and column lift pulls hand slightly toward driver (-Z)
    const toWristRig = (h: { x: number; y: number; liftMm: number }): Vec3Mm => ({
      x: h.x,
      y: wheelRimCenterYMm + h.y * cosT + h.liftMm * sinT,
      z: wheelRimCenterZMm + h.y * sinT - h.liftMm * cosT,
    });

    const lWrist = toWristRig(hands.left);
    const rWrist = toWristRig(hands.right);

    const lShoulder: Vec3Mm = { x: -shoulderHalfWidthMm, y: shoulder.y, z: shoulder.z };
    const rShoulder: Vec3Mm = { x: shoulderHalfWidthMm, y: shoulder.y, z: shoulder.z };

    const lPole: Vec3Mm = { x: -0.52, y: -0.83, z: -0.18 };
    const rPole: Vec3Mm = { x: 0.52, y: -0.83, z: -0.18 };

    const lIK = solveTwoBoneIK3D(lShoulder, lWrist, upperArmLen, forearmLen, lPole);
    const rIK = solveTwoBoneIK3D(rShoulder, rWrist, upperArmLen, forearmLen, rPole);

    const lClear = computeArmToBodyClearanceMm(
      lShoulder,
      lIK.mid,
      lWrist,
      hip,
      shoulder,
      backReclineRad,
      bellyCenter,
      bellyRadiiMm,
      leftHip,
      leftKnee,
      rightHip,
      rightKnee,
    );
    const rClear = computeArmToBodyClearanceMm(
      rShoulder,
      rIK.mid,
      rWrist,
      hip,
      shoulder,
      backReclineRad,
      bellyCenter,
      bellyRadiiMm,
      leftHip,
      leftKnee,
      rightHip,
      rightKnee,
    );

    return { lWrist, rWrist, lIK, rIK, lClear, rClear };
  };

  const neutralArms = solveArmsAtSteer(0);
  const activeArms = steerAngleDeg === 0 ? neutralArms : solveArmsAtSteer(steerAngleDeg);
  const steer90Arms = Math.abs(steerAngleDeg) === 90 ? activeArms : solveArmsAtSteer(90);

  const steer90TopHandElbowDeg = Math.round(steer90Arms.lIK.interiorAngleDeg);
  const steer90ReachMarginMm = Math.round(upperArmLen + forearmLen - steer90Arms.lIK.rawDist);
  const leftArmTooFar =
    upperArmLen + forearmLen - activeArms.lIK.rawDist < 12 ||
    activeArms.lIK.interiorAngleDeg > 160;
  const rightArmTooFar =
    upperArmLen + forearmLen - activeArms.rIK.rawDist < 12 ||
    activeArms.rIK.interiorAngleDeg > 160;
  const wheelTooFar =
    leftArmTooFar ||
    rightArmTooFar ||
    steer90ReachMarginMm < 14 ||
    steer90Arms.lIK.interiorAngleDeg > 156;

  const leftArmColliding = activeArms.lClear < 0;
  const rightArmColliding = activeArms.rClear < 0;
  const activeBodyClearance = Math.min(activeArms.lClear, activeArms.rClear);
  const armBodyClearanceMm = activeBodyClearance;
  const armBodyInterference = leftArmColliding || rightArmColliding;

  const topHandElbowDeg = Math.round(
    steerAngleDeg >= 0 ? activeArms.lIK.interiorAngleDeg : activeArms.rIK.interiorAngleDeg,
  );
  const wheelReachStatus: ComfortStatus =
    wheelTooFar || armBodyInterference
      ? 'out'
      : steer90TopHandElbowDeg <= 145 && armBodyClearanceMm >= 18
        ? 'optimal'
        : 'warning';

  // Centerline reference joints (for side-view blueprint dimensions)
  const higherKnee = leftKnee.y >= rightKnee.y ? leftKnee : rightKnee;
  const knee: Vec3Mm = { x: 0, y: higherKnee.y, z: higherKnee.z };
  const ankle: Vec3Mm = { x: 0, y: rightAnkle.y, z: rightAnkle.z };
  const footTip: Vec3Mm = { x: 0, y: rightFootTip.y, z: rightFootTip.z };
  const elbow: Vec3Mm = {
    x: 0,
    y: (activeArms.lIK.mid.y + activeArms.rIK.mid.y) * 0.5,
    z: (activeArms.lIK.mid.z + activeArms.rIK.mid.z) * 0.5,
  };
  const wrist: Vec3Mm = {
    x: 0,
    y: wheelRimCenterYMm,
    z: wheelRimCenterZMm,
  };

  // Estimate vertical knee-to-flat-crossbeam clearance right at the wheel upright Z plane
  const tAtDeck = clamp((wheelUprightZMm - hip.z) / Math.max(knee.z - hip.z, 1), 0, 1);
  const legYAtDeck =
    wheelUprightZMm <= knee.z
      ? hip.y + (knee.y - hip.y) * tAtDeck
      : knee.y +
        (ankle.y - knee.y) *
          clamp((wheelUprightZMm - knee.z) / Math.max(ankle.z - knee.z, 1), 0, 1);
  const legTopAtDeck = legYAtDeck + 58;
  const kneeClearanceMm = Math.round(wheelDeckBottomYMm - legTopAtDeck);

  const anyPedalPressed = leftPedalPressPct > 0 || rightPedalPressPct > 0;
  const displayKneeAngle =
    leftPedalPressPct > rightPedalPressPct
      ? leftLegIK.interiorAngleDeg
      : rightLegIK.interiorAngleDeg;
  const displayElbowAngle =
    steerAngleDeg === 0
      ? neutralArms.lIK.interiorAngleDeg
      : Math.max(activeArms.lIK.interiorAngleDeg, activeArms.rIK.interiorAngleDeg);

  const ergonomics = {
    kneeAngleDeg: Math.round(displayKneeAngle),
    kneeStatus: anyPedalPressed
      ? classifyRange(displayKneeAngle, 128, 162, 110, 168)
      : classifyRange(displayKneeAngle, 118, 152, 102, 165),
    elbowAngleDeg: Math.round(displayElbowAngle),
    elbowStatus:
      steerAngleDeg === 0
        ? classifyRange(neutralArms.lIK.interiorAngleDeg, 90, 130, 75, 148)
        : wheelReachStatus,
    ankleAngleDeg: Math.round(activeAnkleDeg),
    ankleStatus: anyAnkleAcute
      ? 'out'
      : classifyRange(activeAnkleDeg, 90, 118, 90, 130),
    backReclineDeg: seatBackReclineDeg,
    kneeClearanceMm,
    kneeClearanceStatus:
      kneeClearanceMm >= 40 ? ('optimal' as const) : kneeClearanceMm >= 5 ? ('warning' as const) : ('out' as const),
    eyeHeightMm: Math.round(eye.y),
    wheelRimToEyeMm: Math.round(wheelRimCenterZMm - eye.z),

    steerAngleDeg,
    leftPedalPressPct,
    rightPedalPressPct,
    topHandElbowDeg,
    steer90TopHandElbowDeg,
    steer90ReachMarginMm,
    wheelReachStatus,
    wheelTooFar,
    armBodyClearanceMm,
    armBodyInterference,
    leftArmColliding,
    rightArmColliding,
    leftArmTooFar,
    rightArmTooFar,
    leftLegKneeDeg: Math.round(leftLegIK.interiorAngleDeg),
    rightLegKneeDeg: Math.round(rightLegIK.interiorAngleDeg),
    leftLegAnkleDeg: Math.round(leftLegAnkleDeg),
    rightLegAnkleDeg: Math.round(rightLegAnkleDeg),
    leftLegTooShort,
    rightLegTooShort,
    leftAnkleAcute,
    rightAnkleAcute,
    leftAnkleOverExtended,
    rightAnkleOverExtended,
    leftThighSeatCompressionMm,
    rightThighSeatCompressionMm,
    leftThighSeatInterference,
    rightThighSeatInterference,
    leftLegOverExtended,
    rightLegOverExtended,
    pressedKneeAngleDeg: Math.round(maxFullPressKneeDeg),
    pressedAnkleAngleDeg: Math.round(activeAnkleDeg),
    pedalFullPressReachable,
    pedalPressStatus,
  };

  // === 8. Modular Structural Dimensions & Aluminum Profile Cut List (BOM) ===
  // 8a. Standard "日" Chassis 3 Crossbeams (rear flush, mid auto-aligned to seat front, front flush)
  const rearCrossZMm = railW * 0.5 + 5;
  const midCrossZMm = roundToStep(
    clamp(seatCenterZMm + 195, rearCrossZMm + 300, Math.max(rearCrossZMm + 320, wheelUprightZMm - 70)),
    5,
  );
  const frontCrossZMm = frameLengthMm - railW * 0.5 - 5;
  const baseCrossbeamZMm: [number, number, number] = [rearCrossZMm, midCrossZMm, frontCrossZMm];

  // 8b. Wheelbase Upright Module (Top-Flush vs Side-Outside flush to chassis bottom!)
  const isSideMountUpright = structure.upright.mountPosition === 'side-outside';
  const sidePlateThickMm =
    isSideMountUpright && structure.upright.sideFastener === 'custom-plate'
      ? clamp(structure.upright.sidePlateThicknessMm || 10, 4, 25)
      : 0;
  const wheelUprightBottomYMm = isSideMountUpright ? railBottomYMm : railTopYMm;
  const wheelUprightCutLengthMm = isSideMountUpright
    ? wheelUprightHeightMm + railH
    : wheelUprightHeightMm;
  const wheelUprightCenterXMm = isSideMountUpright
    ? frameOuterWidthMm * 0.5 + sidePlateThickMm + profile.upright.widthMm * 0.5
    : railCenterXMm;
  // Flat horizontal wheel crossbeam spans cleanly between the inner faces of the twin uprights!
  const wheelCrossbeamLengthMm = isSideMountUpright
    ? frameOuterWidthMm + sidePlateThickMm * 2
    : frameInnerWidthMm;

  // 8c. Seat Module Extrusion Dimensions
  const seatSubRailLengthMm = 480;
  const seatSubRailSpanXMm = Math.min(frameInnerWidthMm - 30, 390);

  // 8d. Pedal Module Dimensions ("口"-box frame vs premade plate; 4 posts vs 4 L-brackets)
  const pedalBoxDepthMm = 320;
  const pedalBoxSideBarLenMm = Math.max(pedalBoxDepthMm - profile.subProfile.widthMm * 2, 160);
  const pedalSupportDepthZMm =
    structure.pedal.supportType === 'l-brackets' ? 46 : profile.subProfile.widthMm;
  const nominalPedalRearPostZMm = pedalOffsetZMm - 115;
  const nominalPedalFrontPostZMm = pedalOffsetZMm + 115;
  const maxPedalFrontPostZMm = Math.min(
    pedalOffsetZMm + pedalBoxDepthMm * 0.5 - pedalSupportDepthZMm * 0.5 - 6,
    frameLengthMm - railW - pedalSupportDepthZMm * 0.5 - 4,
  );
  const minPedalRearPostZMm =
    pedalOffsetZMm - pedalBoxDepthMm * 0.5 + pedalSupportDepthZMm * 0.5 + 6;

  let pedalFrontPostZMm = Math.min(nominalPedalFrontPostZMm, maxPedalFrontPostZMm);
  let pedalRearPostZMm = Math.max(nominalPedalRearPostZMm, minPedalRearPostZMm);

  // Adaptive anti-interference: when wheelbase gantry uprights sit on top of the main rails
  // (top-flush), proactively shift the rear pedal posts / L-brackets forward (toward the
  // middle of the pedal tray) so they never collide with the gantry upright or its fasteners!
  if (!isSideMountUpright) {
    const uprightFastenerOverhangMm =
      structure.upright.topFastener === 'sandwich-plate' ? 45 : 58;
    const wheelUprightFrontClearZMm =
      wheelUprightZMm + profile.upright.heightMm * 0.5 + uprightFastenerOverhangMm;
    const minSafeRearPostZMm = Math.ceil(
      wheelUprightFrontClearZMm + 12 + pedalSupportDepthZMm * 0.5,
    );
    if (minSafeRearPostZMm > pedalRearPostZMm) {
      const desiredMinSpanMm = pedalSupportDepthZMm + 50;
      if (pedalFrontPostZMm - minSafeRearPostZMm < desiredMinSpanMm) {
        pedalFrontPostZMm = Math.min(
          maxPedalFrontPostZMm,
          Math.max(pedalFrontPostZMm, minSafeRearPostZMm + desiredMinSpanMm),
        );
      }
      pedalRearPostZMm = Math.min(
        minSafeRearPostZMm,
        pedalFrontPostZMm - pedalSupportDepthZMm - 20,
      );
    }
  }
  const pedalPostZMm: [number, number] = [
    Math.round(pedalRearPostZMm),
    Math.round(pedalFrontPostZMm),
  ];
  const pedalRearPostAutoShiftedMm = Math.max(
    0,
    Math.round(pedalRearPostZMm - nominalPedalRearPostZMm),
  );

  const rawProfileParts: {
    id: string;
    module: BomModuleId;
    role: string;
    section: ProfileCrossSection;
    lengthMm: number;
    qty: number;
  }[] = [
    // --- 日字底盘 ---
    {
      id: 'main-rails',
      module: 'chassis',
      role: '主纵梁 (左右对称)',
      section: profile.mainRail,
      lengthMm: frameLengthMm,
      qty: 2,
    },
    {
      id: 'base-crossbeams',
      module: 'chassis',
      role: '日字底盘横梁 (前/中/后，中后两根自动对齐座椅)',
      section: profile.mainRail,
      lengthMm: frameInnerWidthMm,
      qty: 3,
    },
    // --- 基座立柱模块 ---
    {
      id: 'wheel-uprights',
      module: 'wheelbase',
      role: isSideMountUpright
        ? '方向盘外侧立柱 (底面齐平底盘下沿)'
        : '方向盘顶装立柱 (同宽立于主梁上方)',
      section: profile.upright,
      lengthMm: wheelUprightCutLengthMm,
      qty: 2,
    },
    {
      id: 'wheel-flat-bar',
      module: 'wheelbase',
      role: isSideMountUpright
        ? `方向盘平装横梁 (外侧装${sidePlateThickMm > 0 ? `含 ${sidePlateThickMm}mm×2 夹板` : '齐外宽'})`
        : '方向盘平装横梁 (水平面安装，同底盘内宽)',
      section: profile.wheelFlatBar,
      lengthMm: wheelCrossbeamLengthMm,
      qty: 1,
    },
  ];

  // --- 座椅模块型材（仅在选用纵向/横向增高型材时计入！）---
  if (structure.seat.mountType === 'longitudinal-riser' && seatRiserSection) {
    rawProfileParts.push({
      id: 'seat-longitudinal-risers',
      module: 'seat',
      role: `座椅纵向增高型材 (高 ${seatRiserSection.heightMm} mm，架于中/后横梁)`,
      section: seatRiserSection,
      lengthMm: seatSubRailLengthMm,
      qty: 2,
    });
  } else if (structure.seat.mountType === 'transverse-riser' && seatRiserSection) {
    rawProfileParts.push({
      id: 'seat-transverse-risers',
      module: 'seat',
      role: `座椅横向垫高型材 (高 ${seatRiserSection.heightMm} mm，卡丁车/底装架于主梁)`,
      section: seatRiserSection,
      lengthMm: frameOuterWidthMm,
      qty: 2,
    });
  }

  // --- 踏板模块型材 ---
  if (structure.pedal.supportType === 'four-posts' && pedalUprightHeightMm > 0) {
    rawProfileParts.push({
      id: 'pedal-uprights',
      module: 'pedal',
      role:
        pedalRearPostAutoShiftedMm > 0
          ? `踏板支撑立柱 (四柱同宽 · 后柱已自动前移 +${pedalRearPostAutoShiftedMm}mm 避让门桥)`
          : '踏板支撑立柱 (底盘上方四柱同宽)',
      section: profile.subProfile,
      lengthMm: roundToStep(pedalUprightHeightMm + 25, 5),
      qty: 4,
    });
  }
  if (structure.pedal.deckType === 'profile-box') {
    rawProfileParts.push(
      {
        id: 'pedal-box-crossbars',
        module: 'pedal',
        role: '踏板「口」字框横梁 (前后 2 根)',
        section: profile.subProfile,
        lengthMm: frameInnerWidthMm,
        qty: 2,
      },
      {
        id: 'pedal-box-sidebars',
        module: 'pedal',
        role: '踏板「口」字框纵梁 (左右 2 根)',
        section: profile.subProfile,
        lengthMm: pedalBoxSideBarLenMm,
        qty: 2,
      },
    );
  }

  const profiles: ProfileCutItem[] = rawProfileParts.map((item) => {
    const totalMeters = (item.lengthMm * item.qty) / 1000;
    return {
      id: item.id,
      module: item.module,
      role: item.role,
      profileCode: item.section.code,
      lengthMm: item.lengthMm,
      qty: item.qty,
      totalMeters: Number(totalMeters.toFixed(2)),
      weightKg: Number((totalMeters * item.section.kgPerMeter).toFixed(2)),
    };
  });

  const totalProfileMeters = Number(
    profiles.reduce((sum, p) => sum + p.totalMeters, 0).toFixed(2),
  );
  const totalProfileWeightKg = Number(
    profiles.reduce((sum, p) => sum + p.weightKg, 0).toFixed(1),
  );
  const totalPieceCount = profiles.reduce((sum, p) => sum + p.qty, 0);

  // Extensible Non-Profile Hardware List
  const cornerGussetCount =
    12 + // "日" chassis 3 crossbeams × 4
    (isSideMountUpright && structure.upright.sideFastener === 'dual-gussets' ? 8 : 4) +
    (structure.seat.mountType !== 'direct' ? 4 : 0) +
    (structure.pedal.supportType === 'four-posts' && pedalUprightHeightMm > 0 ? 8 : 0) +
    (structure.pedal.deckType === 'profile-box' ? 8 : 0);

  const uprightFastenerItem: HardwareBomItem = isSideMountUpright
    ? structure.upright.sideFastener === 'custom-plate'
      ? {
          slot: 'upright-fasteners',
          name: '立柱外侧定制金属转接夹板',
          spec: `单侧厚 ${sidePlateThickMm} mm（夹于主梁与外侧立柱之间）`,
          qty: 1,
          unit: '对',
          extensibleNote: '非型材定制件',
        }
      : {
          slot: 'upright-fasteners',
          name: '立柱外侧双排 90° 重型角件',
          spec: '每侧上下双排锁紧于主纵梁外侧面',
          qty: 2,
          unit: '套',
        }
    : structure.upright.topFastener === 'sandwich-plate'
      ? {
          slot: 'upright-fasteners',
          name: '立柱顶装三明治两侧夹板',
          spec: '内外双侧金属夹板夹紧主梁与顶装立柱',
          qty: 1,
          unit: '对',
          extensibleNote: '非型材定制件',
        }
      : {
          slot: 'upright-fasteners',
          name: '立柱顶装重型角件固定组',
          spec: '重型 90° 加强角码锁紧于主梁顶面',
          qty: 2,
          unit: '套',
        };

  const hardware: HardwareBomItem[] = [
    {
      slot: 'wheelbase-tilt-bracket',
      name: '基座可调倾角转接支架',
      spec: `适配 ${wbSpec.name} · 倾角 ${wheelbaseTiltDeg}° (装于 ${profile.wheelFlatBar.code} 平横梁)`,
      qty: 1,
      unit: '套',
      extensibleNote: '预留非型材定制件位',
    },
    uprightFastenerItem,
    {
      slot: 'seat-side-brackets',
      name: posture === 'rally' ? '座椅底座/电动滑轨连接件' : '桶椅侧装多孔 L 型支架',
      spec:
        structure.seat.mountType === 'direct'
          ? '直装于日字底盘中/后横梁'
          : `装于座椅模块 ${seatRiserSection?.code ?? ''} 增高型材上方`,
      qty: 1,
      unit: '对',
    },
    {
      slot: 'seat-sliders',
      name: '双锁止座椅前后滑轨',
      spec: '行程 ±100 mm',
      qty: 1,
      unit: '对',
    },
    ...(structure.pedal.supportType === 'l-brackets'
      ? [
          {
            slot: 'pedal-l-brackets' as const,
            name: '踏板 L 型多孔金属立板（4 块，同四柱布局）',
            spec: `左右各前后 2 块共 4 块 · 多排高度/倾角调节孔${
              pedalRearPostAutoShiftedMm > 0
                ? `（后板已自动前移 +${pedalRearPostAutoShiftedMm} mm 避让门桥）`
                : ''
            }`,
            qty: 4,
            unit: '块',
            extensibleNote: '非型材定制件 · 免算型材',
          },
        ]
      : []),
    {
      slot: 'pedal-mounting-plate',
      name:
        structure.pedal.deckType === 'premade-plate'
          ? '自有 / 成品踏板底面板（已备）'
          : '踏板安装底板（配合「口」字型材框）',
      spec:
        structure.pedal.deckType === 'premade-plate'
          ? `宽约 ${frameInnerWidthMm}×${pedalBoxDepthMm} mm · 倾角 ${pedalTiltDeg}°（不计底面型材用量）`
          : `固定于 ${frameInnerWidthMm}×${pedalBoxDepthMm} mm 口字框 · 倾角 ${pedalTiltDeg}°`,
      qty: 1,
      unit: '块',
      extensibleNote: structure.pedal.deckType === 'premade-plate' ? '已有配件，免算型材' : undefined,
    },
    {
      slot: 'corner-gussets',
      name: `${profileSeries === '3090' ? '30' : '40'} 系列重型铝型材角码 + T型螺母`,
      spec: '含 M6/M8 内六角螺栓',
      qty: cornerGussetCount,
      unit: '套',
    },
    {
      slot: 'leveling-feet',
      name: '橡胶减震调平地脚',
      spec: `高度 ${profile.footHeightMm} mm`,
      qty: 6,
      unit: '个',
    },
  ];

  void flatBarD;

  return {
    profileSeries,
    profile,
    structure,
    wheelbaseId,
    pedalModelId,
    pedalSpec,
    motionSim: {
      steerAngleDeg,
      leftFootTarget,
      rightFootTarget,
      leftPedalPressPct,
      rightPedalPressPct,
      brakePressMode,
    },
    posture,

    frameLengthMm,
    frameInnerWidthMm,
    frameOuterWidthMm,
    railCenterXMm,
    railBottomYMm,
    railCenterYMm,
    railTopYMm,
    baseCrossbeamZMm,

    seatBaseYMm,
    seatCushionSurfaceYMm,
    seatOwnHeightMm,
    seatRiserActualHeightMm,
    seatRiserProfileCode: seatRiserSection ? seatRiserSection.code : null,
    seatCenterZMm,
    seatOffsetZMm,
    defaultBackReclineDeg,
    seatBackReclineDeg,
    backReclineRad,
    seatPanTiltDeg,
    seatPanTiltRad,
    seatSubRailLengthMm,
    seatSubRailSpanXMm,

    wheelUprightHeightMm,
    wheelUprightBottomYMm,
    wheelUprightCutLengthMm,
    wheelUprightCenterXMm,
    wheelCrossbeamLengthMm,
    wheelUprightZMm,
    wheelDeckHeightMm,
    wheelDeckTopYMm,
    wheelDeckBottomYMm,
    wheelbaseTiltDeg,
    wheelbaseTiltRad,
    wheelRimCenterYMm,
    wheelRimCenterZMm,
    wheelDiameterMm,
    wheelDishMm,
    wheelHubOffsetMm,
    totalWheelOffsetMm,
    wheelbaseTailRelEyeMm,
    adapterHeightMm,

    pedalUprightHeightMm,
    pedalOffsetZMm,
    pedalPostZMm,
    pedalRearPostAutoShiftedMm,
    pedalDeckYMm,
    pedalBoxDepthMm,
    pedalFaceAngleDeg,
    pedalFaceAngleRangeDeg,
    pedalTiltDeg,
    pedalTiltRad,
    pedalFaceCenterYMm: Math.round(rightFootPose.padWorldY),
    pedalFaceCenterZMm: Math.round(rightFootPose.padWorldZ),
    pedalSwingRad,

    bounds: {
      frameLengthMm: frameLengthBounds,
      frameInnerWidthMm: frameInnerWidthBounds,
      wheelUprightHeightMm: wheelUprightHeightBounds,
      wheelUprightZMm: wheelUprightZBounds,
      wheelDeckHeightMm: wheelDeckHeightBounds,
      wheelbaseTiltDeg: wheelbaseTiltBounds,
      pedalUprightHeightMm: pedalUprightBounds,
      pedalOffsetZMm: pedalOffsetZBounds,
      pedalTiltDeg: pedalTiltBounds,
      seatRailHeightMm: seatHeightBounds,
      seatOffsetZMm: seatOffsetBounds,
      seatBackReclineDeg: seatBackReclineBounds,
      seatPanTiltDeg: seatPanTiltBounds,
    },

    recommended: {
      frameLengthMm: autoFrameLength,
      frameInnerWidthMm: defaultInnerWidth,
      wheelUprightHeightMm: defaultUprightH,
      minSafeWheelUprightHeightMm,
      wheelUprightZMm: clamp(autoUprightZ, wheelUprightZBounds[0], wheelUprightZBounds[1]),
      wheelDeckHeightMm: clamp(autoDeckCenterY, wheelDeckHeightBounds[0], wheelDeckHeightBounds[1]),
      wheelbaseTiltDeg: pDef.wheelTiltDeg,
      pedalUprightHeightMm: pDef.pedalRiserMm,
      pedalOffsetZMm: clamp(autoPedalOffsetZ, pedalOffsetZBounds[0], pedalOffsetZBounds[1]),
      pedalTiltDeg: autoPedalTiltDeg,
      seatRailHeightMm: autoSeatCushionYMm,
      seatOffsetZMm: 0,
      seatBackReclineDeg: defaultBackReclineDeg,
      seatPanTiltDeg: 0,
    },

    joints: {
      eye,
      headCenter,
      shoulder,
      hip,
      knee,
      ankle,
      footTip,
      elbow,
      wrist,
      leftElbow: activeArms.lIK.mid,
      leftWrist: activeArms.lWrist,
      rightElbow: activeArms.rIK.mid,
      rightWrist: activeArms.rWrist,
      leftKnee,
      leftAnkle,
      leftFootTip,
      rightKnee,
      rightAnkle,
      rightFootTip,
      bellyCenter,
      bellyRadiiMm,
      bellyDepthMm,
      shoulderHalfWidthMm,
      hipHalfWidthMm,
    },

    ergonomics,
    bom: {
      profileSeries,
      profiles,
      hardware,
      totalProfileMeters,
      totalProfileWeightKg,
      totalPieceCount,
    },
  };
}
