import * as THREE from 'three';

export type RigPosture = 'rally' | 'gt3' | 'formula';

export interface RigPostureSpec {
  id: RigPosture;
  eyeHeight: number;      // Seated eye height above studio floor (m)
  seatHeightCm: number;   // Butt cushion height above studio floor (cm)
  reclineRad: number;     // Backrest recline behind vertical (+Z) in radians
  wheelOffsetY: number;   // Steering wheel center offset relative to eyeHeight (m)
  wheelTiltRad: number;   // Steering column upward tilt toward driver (negative rad)
  railFrontZ: number;     // Front end of 8020 side rails (m)
  railRearZ: number;      // Rear end of 8020 side rails (m)
  pedalDeckY: number;     // Pedal heel-plate height above floor (m)
  pedalZ: number;         // Pedal face Z coordinate (m)
}

export const DEFAULT_RIG_POSTURE: RigPosture = 'gt3';

export const RIG_POSTURE_SPECS: RigPostureSpec[] = [
  {
    id: 'rally',
    eyeHeight: 1.01,
    seatHeightCm: 25,       // Standard road/rally seat cushion ~25 cm above floor
    reclineRad: 0.17,       // ~9.7° upright
    wheelOffsetY: -0.187,
    wheelTiltRad: -0.18,
    railFrontZ: -1.04,
    railRearZ: 0.16,        // Compact rear ending cleanly under the seat bottom
    pedalDeckY: 0.095,      // Low floor-rail level pedals
    pedalZ: -0.90,
  },
  {
    id: 'gt3',
    eyeHeight: 0.82,
    seatHeightCm: 5,        // Racing bucket seat dropped nearly to the floor (~5 cm)
    reclineRad: 0.25,       // ~14.3° GT3 bucket recline
    wheelOffsetY: -0.187,
    wheelTiltRad: -0.18,
    railFrontZ: -1.12,
    railRearZ: 0.13,        // Compact rear ending right behind the bucket seat base
    pedalDeckY: 0.12,
    pedalZ: -0.96,
  },
  {
    id: 'formula',
    eyeHeight: 0.66,
    seatHeightCm: 2,        // Seated directly on the cockpit floor pan (~2–3 cm)
    reclineRad: 0.68,       // ~39° deeply reclined Formula tub
    wheelOffsetY: -0.140,   // Elevated Formula steering wheel position (+4.7 cm higher)
    wheelTiltRad: -0.10,    // Flatter elevated Formula column
    railFrontZ: -1.24,
    railRearZ: -0.02,       // Compact rear ending right at the Formula seat bottom (no rear overhang!)
    pedalDeckY: 0.37,       // High elevated Formula pedal tower (well above hips!)
    pedalZ: -1.14,
  },
];

export function getRigPostureSpec(posture: RigPosture): RigPostureSpec {
  return RIG_POSTURE_SPECS.find((r) => r.id === posture) ?? RIG_POSTURE_SPECS[1];
}

interface PostureKinematics {
  eyeY: number;
  headCenterZ: number;
  shoulderPos: THREE.Vector3;
  hipPos: THREE.Vector3;
  kneePos: THREE.Vector3;
  anklePos: THREE.Vector3;
  footTipPos: THREE.Vector3;
  reclineRad: number;
}

/**
 * Computes consistent 3D anatomical joint coordinates so the seat, pedals,
 * and driver mannequin align seamlessly in every seating posture.
 */
function computePostureKinematics(posture: RigPosture): PostureKinematics {
  const spec = getRigPostureSpec(posture);
  const eyeY = spec.eyeHeight;
  const headCenterZ = 0.095;

  if (posture === 'rally') {
    const shoulderPos = new THREE.Vector3(0, eyeY - 0.225, headCenterZ - 0.005);
    const torsoLen = 0.45;
    const hipPos = new THREE.Vector3(
      0,
      shoulderPos.y - torsoLen * Math.cos(spec.reclineRad),
      shoulderPos.z - torsoLen * Math.sin(spec.reclineRad),
    );
    // Road/rally seating: butt at ~25 cm, thighs gently horizontal, shins angled down to floor pedals
    const kneePos = new THREE.Vector3(0, hipPos.y - 0.02, hipPos.z - 0.43);
    const anklePos = new THREE.Vector3(0, spec.pedalDeckY + 0.05, spec.pedalZ + 0.10);
    const footTipPos = new THREE.Vector3(0, spec.pedalDeckY + 0.16, spec.pedalZ + 0.015);
    return { eyeY, headCenterZ, shoulderPos, hipPos, kneePos, anklePos, footTipPos, reclineRad: spec.reclineRad };
  }

  if (posture === 'formula') {
    // Head stays level looking straight ahead; shoulders drop low into deeply reclined Formula tub
    const shoulderPos = new THREE.Vector3(0, eyeY - 0.185, headCenterZ - 0.035);
    const torsoLen = 0.465;
    const hipPos = new THREE.Vector3(
      0,
      shoulderPos.y - torsoLen * Math.cos(spec.reclineRad),
      shoulderPos.z - torsoLen * Math.sin(spec.reclineRad),
    );
    // Butt sits right on floor pan (~2.5 cm); thighs sweep UPWARD (+25°) to raised knees,
    // and shins continue UPWARD to elevated Formula pedals!
    const thighLen = 0.435;
    const thighAngle = 0.44;
    const kneePos = new THREE.Vector3(
      0,
      hipPos.y + thighLen * Math.sin(thighAngle),
      hipPos.z - thighLen * Math.cos(thighAngle),
    );
    const anklePos = new THREE.Vector3(0, spec.pedalDeckY + 0.045, spec.pedalZ + 0.11);
    const footTipPos = new THREE.Vector3(0, spec.pedalDeckY + 0.19, spec.pedalZ + 0.025);
    return { eyeY, headCenterZ, shoulderPos, hipPos, kneePos, anklePos, footTipPos, reclineRad: spec.reclineRad };
  }

  // Default: GT3 racing posture (butt dropped to ~5 cm above floor between rails)
  const shoulderPos = new THREE.Vector3(0, eyeY - 0.22, headCenterZ - 0.01);
  const torsoLen = 0.455;
  const hipPos = new THREE.Vector3(
    0,
    shoulderPos.y - torsoLen * Math.cos(spec.reclineRad),
    shoulderPos.z - torsoLen * Math.sin(spec.reclineRad),
  );
  // Very low hips (~15.9 cm joint / ~5.5 cm butt pad), thighs angled up slightly over bucket bolster
  const kneePos = new THREE.Vector3(0, hipPos.y + 0.075, hipPos.z - 0.435);
  const anklePos = new THREE.Vector3(0, spec.pedalDeckY + 0.055, spec.pedalZ + 0.10);
  const footTipPos = new THREE.Vector3(0, spec.pedalDeckY + 0.17, spec.pedalZ + 0.02);
  return { eyeY, headCenterZ, shoulderPos, hipPos, kneePos, anklePos, footTipPos, reclineRad: spec.reclineRad };
}

/**
 * Helper to connect two 3D points with a tapered cylinder mesh.
 */
function createSegmentMesh(
  start: THREE.Vector3,
  end: THREE.Vector3,
  rStart: number,
  rEnd: number,
  mat: THREE.Material,
  radialSegments = 16,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = Math.max(dir.length(), 0.005);
  const geo = new THREE.CylinderGeometry(rEnd, rStart, len, radialSegments);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(start).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the low-profile 8020 aluminum sim cockpit frame, posture-specific seat,
 * and posture-specific pedal deck:
 * - Rally: standard reclining car seat at 25 cm butt height + low floor pedals
 * - GT3: dropped fiberglass racing bucket seat at ~5 cm butt height + GT pedals
 * - Formula: floor-pan seated reclined monocoque tub (~2–3 cm) + elevated Formula pedal tower
 */
export function buildSeatAndRig(posture: RigPosture): THREE.Group {
  const rig = new THREE.Group();
  const spec = getRigPostureSpec(posture);
  const kin = computePostureKinematics(posture);

  const fabricMat = new THREE.MeshStandardMaterial({
    color: posture === 'rally' ? 0x333945 : 0x2a2e38,
    roughness: 0.86,
    metalness: 0.04,
  });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: posture === 'rally' ? 0x434a58 : 0x353a46,
    roughness: 0.9,
    metalness: 0.02,
  });
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e25,
    roughness: 0.34,
    metalness: 0.26,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    roughness: 0.45,
    metalness: 0.15,
  });
  const aluMat = new THREE.MeshStandardMaterial({
    color: 0xcbd2dc,
    roughness: 0.35,
    metalness: 0.72,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ec,
    roughness: 0.22,
    metalness: 0.85,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x22262f,
    roughness: 0.45,
    metalness: 0.55,
  });

  // === 1. Low-Profile 8020 Aluminum Cockpit Frame ===
  // Wide side rails (sx = ±0.255, inner clear width 46 cm) allow GT3 & Formula buckets
  // to drop right down between the rails to 5 cm / floor-pan height!
  const railLength = spec.railRearZ - spec.railFrontZ;
  const railCenterZ = (spec.railFrontZ + spec.railRearZ) / 2;
  const railCenterY = 0.0575; // bottom at 0.02 m, top at 0.095 m
  const railTopY = 0.095;

  for (const sx of [-0.255, 0.255]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, railLength), aluMat);
    rail.position.set(sx, railCenterY, railCenterZ);
    rail.castShadow = true;
    rail.receiveShadow = true;
    rig.add(rail);

    // Low-profile rubber isolation feet
    for (const fz of [spec.railRearZ - 0.06, railCenterZ, spec.railFrontZ + 0.06]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.02, 12), darkMetalMat);
      foot.position.set(sx, 0.01, fz);
      rig.add(foot);
    }
  }

  // Crossbeams placed clear of the dropped seat wells (rear cap, ahead of seat, and front)
  const crossZs =
    posture === 'formula'
      ? [spec.railRearZ - 0.03, -0.68, spec.railFrontZ + 0.05]
      : posture === 'gt3'
        ? [spec.railRearZ - 0.03, -0.48, spec.railFrontZ + 0.05]
        : [spec.railRearZ - 0.04, -0.52, spec.railFrontZ + 0.05];

  for (const cz of crossZs) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.05), aluMat);
    beam.position.set(0, railCenterY, cz);
    beam.castShadow = true;
    beam.receiveShadow = true;
    rig.add(beam);
  }

  // === 2. Seat Construction by Posture ===
  if (posture === 'rally') {
    // --- Street / Rally Standard Reclining Car Seat (butt surface at 25 cm off floor) ---
    const seatBaseY = 0.16; // cushion top sits at 0.16 + 0.09 = 0.25 m (25 cm!)
    const seatCenterZ = kin.hipPos.z - 0.11;

    // Compact seat slider rails + short riser brackets on top of the 8020 frame
    const riserH = Math.max(seatBaseY - railTopY, 0.04);
    for (const sx of [-0.19, 0.19]) {
      const riserBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, riserH, 0.42), darkMetalMat);
      riserBar.position.set(sx, railTopY + riserH / 2, seatCenterZ);
      riserBar.castShadow = true;
      rig.add(riserBar);
    }
    // Cross-mounts tying the seat sliders into the outer 8020 side rails
    for (const mz of [seatCenterZ - 0.17, seatCenterZ + 0.17]) {
      const mountBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.022, 0.045), aluMat);
      mountBar.position.set(0, railTopY + 0.011, mz);
      rig.add(mountBar);
    }

    const seatGroup = new THREE.Group();
    seatGroup.position.set(0, seatBaseY, seatCenterZ);
    rig.add(seatGroup);

    // Wide plush flat-ish road-car seat cushion (butt surface = 25 cm)
    const basePan = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.085, 0.48), fabricMat);
    basePan.position.set(0, 0.044, 0);
    basePan.rotation.x = 0.04;
    basePan.castShadow = true;
    basePan.receiveShadow = true;
    seatGroup.add(basePan);

    const centerPad = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.032, 0.44), cushionMat);
    centerPad.position.set(0, 0.084, 0);
    centerPad.rotation.x = 0.04;
    seatGroup.add(centerPad);

    // Mild road-car comfort thigh bolsters
    for (const sx of [-0.225, 0.225]) {
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.46), fabricMat);
      bolster.position.set(sx, 0.072, 0);
      bolster.rotation.x = 0.04;
      bolster.rotation.z = sx < 0 ? 0.08 : -0.08;
      bolster.castShadow = true;
      seatGroup.add(bolster);
    }

    // Side recliner hinge knobs
    for (const sx of [-0.255, 0.255]) {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 14), shellMat);
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(sx, 0.078, 0.20);
      seatGroup.add(hinge);
    }

    // Upright reclining backrest pivoted cleanly behind torso
    const backrest = new THREE.Group();
    backrest.position.set(0, 0.082, 0.235);
    backrest.rotation.x = spec.reclineRad;
    seatGroup.add(backrest);

    const backMain = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.59, 0.10), fabricMat);
    backMain.position.set(0, 0.30, 0);
    backMain.castShadow = true;
    backMain.receiveShadow = true;
    backrest.add(backMain);

    for (const py of [0.16, 0.32, 0.48]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.032), cushionMat);
      pad.position.set(0, py, -0.045);
      backrest.add(pad);
    }

    for (const sx of [-0.215, 0.215]) {
      const sidePad = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.50, 0.12), fabricMat);
      sidePad.position.set(sx, 0.29, -0.015);
      sidePad.rotation.y = sx < 0 ? 0.16 : -0.16;
      sidePad.castShadow = true;
      backrest.add(sidePad);
    }

    // Classic separate adjustable road-car headrest on twin chrome posts
    for (const rx of [-0.068, 0.068]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.15, 12), chromeMat);
      post.position.set(rx, 0.655, 0.002);
      backrest.add(post);
    }
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.095), fabricMat);
    headrest.position.set(0, 0.77, -0.022);
    headrest.castShadow = true;
    backrest.add(headrest);

    const headrestFrontPad = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, 0.025), cushionMat);
    headrestFrontPad.position.set(0, 0.77, -0.065);
    backrest.add(headrestFrontPad);
  } else if (posture === 'gt3') {
    // --- GT3 Racing Bucket Seat (dropped right between rails, butt ~5.5 cm off floor!) ---
    const seatBaseY = 0.022;
    const seatCenterZ = kin.hipPos.z - 0.10;

    // Low side-mount L-brackets bolting the dropped bucket shell directly to the inner side of 8020 rails
    for (const sx of [-0.225, 0.225]) {
      const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.13, 0.42), darkMetalMat);
      sidePlate.position.set(sx, 0.105, seatCenterZ);
      sidePlate.castShadow = true;
      rig.add(sidePlate);

      const railLip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, 0.42), darkMetalMat);
      railLip.position.set(sx < 0 ? -0.248 : 0.248, railTopY + 0.007, seatCenterZ);
      rig.add(railLip);
    }

    const seatGroup = new THREE.Group();
    seatGroup.position.set(0, seatBaseY, seatCenterZ);
    rig.add(seatGroup);

    // Thin fiberglass bucket base pan sitting just 2.2 cm above floor (cushion surface ~5.5 cm!)
    const basePan = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.036, 0.48), shellMat);
    basePan.position.set(0, 0.026, 0);
    basePan.rotation.x = 0.11;
    basePan.castShadow = true;
    basePan.receiveShadow = true;
    seatGroup.add(basePan);

    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.028, 0.42), cushionMat);
    seatCushion.position.set(0, 0.048, 0);
    seatCushion.rotation.x = 0.11;
    seatGroup.add(seatCushion);

    for (const sx of [-0.20, 0.20]) {
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.46), fabricMat);
      bolster.position.set(sx, 0.105, 0);
      bolster.rotation.x = 0.11;
      bolster.rotation.z = sx < 0 ? 0.12 : -0.12;
      bolster.castShadow = true;
      seatGroup.add(bolster);
    }

    // Reclined fixed-back GT3 fiberglass bucket shell
    const backrest = new THREE.Group();
    backrest.position.set(0, 0.065, 0.215);
    backrest.rotation.x = spec.reclineRad;
    seatGroup.add(backrest);

    const backMain = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.78, 0.09), fabricMat);
    backMain.position.set(0, 0.40, 0);
    backMain.castShadow = true;
    backMain.receiveShadow = true;
    backrest.add(backMain);

    const backShell = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.80, 0.03), shellMat);
    backShell.position.set(0, 0.40, 0.052);
    backShell.castShadow = true;
    backrest.add(backShell);

    const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.56, 0.04), cushionMat);
    backPad.position.set(0, 0.34, -0.045);
    backrest.add(backPad);

    for (const sx of [-0.21, 0.21]) {
      const sideWing = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.18), fabricMat);
      sideWing.position.set(sx, 0.36, -0.045);
      sideWing.rotation.y = sx < 0 ? 0.34 : -0.34;
      sideWing.castShadow = true;
      backrest.add(sideWing);
    }

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.23, 0.095), fabricMat);
    headrest.position.set(0, 0.76, -0.030);
    headrest.castShadow = true;
    backrest.add(headrest);

    // Classic GT3 halo headrest side ears
    for (const sx of [-0.17, 0.17]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.20, 0.16), fabricMat);
      ear.position.set(sx, 0.76, -0.072);
      ear.rotation.y = sx < 0 ? 0.32 : -0.32;
      ear.castShadow = true;
      backrest.add(ear);
    }

    // Red harness belt pass-through slots
    for (const sx of [-0.09, 0.09]) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.038, 0.11), accentMat);
      slot.position.set(sx, 0.61, 0);
      backrest.add(slot);
    }
  } else {
    // --- Formula Monocoque Bucket Seat (seated directly on floor pan ~2 cm, ~39° recline!) ---
    const hipZ = kin.hipPos.z;

    // Compact flat cockpit bottom floor pan strictly supporting the Formula seat & thigh cradle
    const floorPan = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.012, 0.56), darkMetalMat);
    floorPan.position.set(0, 0.008, -0.34);
    floorPan.receiveShadow = true;
    rig.add(floorPan);

    // Compact side-mount brackets anchoring the monocoque pelvis tub cleanly to the side rails
    for (const sx of [-0.225, 0.225]) {
      const sideMount = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.11, 0.34), darkMetalMat);
      sideMount.position.set(sx, 0.09, hipZ - 0.04);
      sideMount.castShadow = true;
      rig.add(sideMount);

      const railClamp = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, 0.34), darkMetalMat);
      railClamp.position.set(sx < 0 ? -0.248 : 0.248, railTopY + 0.007, hipZ - 0.04);
      rig.add(railClamp);
    }

    // Ultra-thin Formula carbon pelvis tub sitting directly on the floor pan (pad top ~2.6 cm!)
    const seatTub = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.022, 0.34), shellMat);
    seatTub.position.set(0, 0.022, hipZ - 0.04);
    seatTub.rotation.x = 0.08;
    seatTub.castShadow = true;
    seatTub.receiveShadow = true;
    rig.add(seatTub);

    const tubPad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.016, 0.30), cushionMat);
    tubPad.position.set(0, 0.036, hipZ - 0.04);
    tubPad.rotation.x = 0.08;
    rig.add(tubPad);

    // Steeply upward-swept Formula thigh & under-knee cradle ramp (+25°!)
    const rampStart = new THREE.Vector3(0, 0.032, hipZ - 0.14);
    const rampEnd = new THREE.Vector3(0, kin.kneePos.y - 0.068, kin.kneePos.z + 0.02);
    const rampDir = new THREE.Vector3().subVectors(rampEnd, rampStart);
    const rampLen = rampDir.length();
    const rampPitch = Math.atan2(rampDir.y, -rampDir.z);

    const thighRampGroup = new THREE.Group();
    thighRampGroup.position.copy(rampStart).addScaledVector(rampDir, 0.5);
    thighRampGroup.rotation.x = rampPitch;
    rig.add(thighRampGroup);

    const thighShell = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, rampLen + 0.06), shellMat);
    thighShell.castShadow = true;
    thighShell.receiveShadow = true;
    thighRampGroup.add(thighShell);

    const thighCushion = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.026, rampLen + 0.02), cushionMat);
    thighCushion.position.set(0, 0.028, 0);
    thighRampGroup.add(thighCushion);

    for (const sx of [-0.205, 0.205]) {
      const thighWall = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, rampLen + 0.12), fabricMat);
      thighWall.position.set(sx, 0.06, 0.02);
      thighWall.rotation.z = sx < 0 ? 0.12 : -0.12;
      thighWall.castShadow = true;
      thighRampGroup.add(thighWall);
    }

    // Deeply reclined Formula backrest spine (~39° recline, starting right from the floor tub!)
    const backrest = new THREE.Group();
    backrest.position.set(0, 0.032, hipZ + 0.065);
    backrest.rotation.x = spec.reclineRad;
    rig.add(backrest);

    const backMain = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.62, 0.072), fabricMat);
    backMain.position.set(0, 0.31, 0);
    backMain.castShadow = true;
    backMain.receiveShadow = true;
    backrest.add(backMain);

    const backShell = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.64, 0.026), shellMat);
    backShell.position.set(0, 0.31, 0.042);
    backShell.castShadow = true;
    backrest.add(backShell);

    const backPad = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.49, 0.034), cushionMat);
    backPad.position.set(0, 0.29, -0.036);
    backrest.add(backPad);

    for (const sx of [-0.195, 0.195]) {
      const sideBolster = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.54, 0.16), fabricMat);
      sideBolster.position.set(sx, 0.29, -0.038);
      sideBolster.rotation.y = sx < 0 ? 0.32 : -0.32;
      sideBolster.castShadow = true;
      backrest.add(sideBolster);
    }

    for (const sx of [-0.08, 0.08]) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.034, 0.092), accentMat);
      slot.position.set(sx, 0.52, 0);
      backrest.add(slot);
    }

    // Curved Formula upper headrest scoop bending upright behind the driver's level head
    const neckScoop = new THREE.Group();
    neckScoop.position.set(0, 0.57, 0.0);
    neckScoop.rotation.x = -(spec.reclineRad - 0.12);
    backrest.add(neckScoop);

    const headShell = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.23, 0.038), shellMat);
    headShell.position.set(0, 0.165, 0.054);
    headShell.castShadow = true;
    neckScoop.add(headShell);

    const headPad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 0.072), fabricMat);
    headPad.position.set(0, 0.175, 0.020);
    headPad.castShadow = true;
    neckScoop.add(headPad);

    for (const sx of [-0.135, 0.135]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.18, 0.11), fabricMat);
      cheek.position.set(sx, 0.175, 0.0);
      cheek.rotation.y = sx < 0 ? 0.28 : -0.28;
      neckScoop.add(cheek);
    }
  }

  // === 3. Pedal Deck & Pedals ===
  if (posture === 'formula') {
    // --- High Elevated Formula Pedal Tower ("脚踏板位置抬高") ---
    const deckY = spec.pedalDeckY; // 0.37 m — dramatically higher than floor-seated butt!
    const deckCenterZ = spec.pedalZ + 0.08;
    const riserH = deckY - railTopY;

    for (const sx of [-0.255, 0.255]) {
      const frontRiser = new THREE.Mesh(new THREE.BoxGeometry(0.045, riserH + 0.08, 0.045), aluMat);
      frontRiser.position.set(sx, railTopY + (riserH + 0.08) / 2, spec.pedalZ - 0.03);
      frontRiser.castShadow = true;
      rig.add(frontRiser);

      const rearRiser = new THREE.Mesh(new THREE.BoxGeometry(0.045, riserH, 0.045), aluMat);
      rearRiser.position.set(sx, railTopY + riserH / 2, deckCenterZ + 0.12);
      rearRiser.castShadow = true;
      rig.add(rearRiser);

      const brace = createSegmentMesh(
        new THREE.Vector3(sx, railTopY, deckCenterZ + 0.28),
        new THREE.Vector3(sx, deckY, deckCenterZ + 0.10),
        0.018,
        0.018,
        aluMat,
        10,
      );
      rig.add(brace);

      const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.09, 0.30), darkMetalMat);
      sidePlate.position.set(sx * 0.92, deckY + 0.02, deckCenterZ);
      sidePlate.rotation.x = -0.14;
      rig.add(sidePlate);
    }

    const pedalPlate = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.022, 0.30), darkMetalMat);
    pedalPlate.position.set(0, deckY, deckCenterZ);
    pedalPlate.rotation.x = -0.14;
    pedalPlate.castShadow = true;
    rig.add(pedalPlate);

    const pedalSpecs: { x: number; w: number; h: number }[] = [
      { x: -0.075, w: 0.078, h: 0.19 }, // wide Formula left-foot brake
      { x: 0.085, w: 0.056, h: 0.20 },  // tall Formula throttle
    ];
    for (const p of pedalSpecs) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.024, p.h, 0.022), darkMetalMat);
      arm.position.set(p.x, deckY + 0.11, spec.pedalZ - 0.015);
      arm.rotation.x = -0.08;
      rig.add(arm);

      const face = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h * 0.86, 0.016), aluMat);
      face.position.set(p.x, deckY + 0.12, spec.pedalZ + 0.005);
      face.rotation.x = -0.08;
      face.castShadow = true;
      rig.add(face);
    }
  } else {
    // --- Standard Low Floor-Level Pedal Tray (Rally & GT3) ---
    const deckY = spec.pedalDeckY;
    const pedalPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.02, 0.28), darkMetalMat);
    pedalPlate.position.set(0, deckY, spec.pedalZ + 0.06);
    pedalPlate.rotation.x = posture === 'rally' ? -0.12 : -0.18;
    pedalPlate.castShadow = true;
    rig.add(pedalPlate);

    if (deckY > railTopY + 0.01) {
      for (const sx of [-0.255, 0.255]) {
        const pPost = new THREE.Mesh(
          new THREE.BoxGeometry(0.04, deckY - railTopY + 0.03, 0.04),
          darkMetalMat,
        );
        pPost.position.set(sx, railTopY + (deckY - railTopY) / 2, spec.pedalZ + 0.04);
        rig.add(pPost);
      }
    }

    for (const px of [-0.11, 0, 0.11]) {
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.018), aluMat);
      pedal.position.set(px, deckY + 0.10, spec.pedalZ - 0.02);
      pedal.rotation.x = posture === 'rally' ? -0.18 : -0.14;
      pedal.castShadow = true;
      rig.add(pedal);
    }
  }

  return rig;
}

/**
 * Builds the architectural mannequin driver (head, torso, thighs, shins, feet)
 * posed accurately for the selected rig posture while keeping the eyeballs locked
 * at the exact optical origin (0, spec.eyeHeight, 0) looking straight along -Z!
 */
export function buildDriverMannequin(posture: RigPosture): THREE.Group {
  const group = new THREE.Group();
  const kin = computePostureKinematics(posture);
  const eyeY = kin.eyeY;
  const headCenterZ = kin.headCenterZ;

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xebe6df,
    roughness: 0.58,
    metalness: 0.02,
  });
  const torsoMat = new THREE.MeshStandardMaterial({
    color: 0xd5dbe4,
    roughness: 0.78,
    metalness: 0.02,
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd7,
    roughness: 0.8,
    metalness: 0.02,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.7,
    metalness: 0.08,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.25,
    metalness: 0.2,
  });
  const eyeDotMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  // === 1. Head (always level facing -Z, eyes locked at (0, eyeY, 0)) ===
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.094, 32, 24), skinMat);
  cranium.scale.set(0.86, 1.08, 1.05);
  cranium.position.set(0, eyeY + 0.008, headCenterZ);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  group.add(cranium);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.068, 24, 18), skinMat);
  jaw.scale.set(0.88, 1.05, 0.92);
  jaw.position.set(0, eyeY - 0.065, headCenterZ - 0.018);
  jaw.castShadow = true;
  group.add(jaw);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.042, 12), skinMat);
  nose.rotation.x = -Math.PI / 2 + 0.35;
  nose.position.set(0, eyeY - 0.024, headCenterZ - 0.098);
  nose.castShadow = true;
  group.add(nose);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.025), skinMat);
  brow.position.set(0, eyeY + 0.022, headCenterZ - 0.082);
  group.add(brow);

  for (const ex of [-0.084, 0.084]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 12), skinMat);
    ear.scale.set(0.45, 1.25, 0.85);
    ear.position.set(ex, eyeY - 0.008, headCenterZ + 0.005);
    ear.castShadow = true;
    group.add(ear);
  }

  for (const ex of [-0.031, 0.031]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), eyeMat);
    eye.position.set(ex, eyeY, 0.005);
    group.add(eye);
  }

  const eyeCenterMarker = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 10), eyeDotMat);
  eyeCenterMarker.position.set(0, eyeY, 0);
  group.add(eyeCenterMarker);

  // === 2. Neck, Shoulders & Reclined Torso ===
  const skullBase = new THREE.Vector3(0, eyeY - 0.075, headCenterZ - 0.005);
  group.add(createSegmentMesh(kin.shoulderPos, skullBase, 0.052, 0.045, skinMat, 18));

  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.22, 12, 20), torsoMat);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.scale.set(1, 1, 0.76);
  shoulders.position.copy(kin.shoulderPos);
  shoulders.castShadow = true;
  shoulders.receiveShadow = true;
  group.add(shoulders);

  const torsoMesh = createSegmentMesh(kin.hipPos, kin.shoulderPos, 0.115, 0.132, torsoMat, 20);
  torsoMesh.scale.set(1.22, 1, 0.72);
  group.add(torsoMesh);

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.16, 10, 18), legMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.scale.set(1, 1, 0.80);
  pelvis.position.copy(kin.hipPos);
  pelvis.castShadow = true;
  group.add(pelvis);

  // === 3. Legs (Thighs, Knees, Shins, Racing Shoes on Pedals) ===
  const legSpreadX = posture === 'formula' ? 0.095 : 0.11;
  const footSpreadX = posture === 'formula' ? 0.08 : 0.105;

  for (const side of [-1, 1]) {
    const hipJ = new THREE.Vector3(side * legSpreadX, kin.hipPos.y, kin.hipPos.z - 0.02);
    const kneeJ = new THREE.Vector3(side * legSpreadX, kin.kneePos.y, kin.kneePos.z);
    const ankleJ = new THREE.Vector3(side * footSpreadX, kin.anklePos.y, kin.anklePos.z);
    const toeJ = new THREE.Vector3(side * footSpreadX, kin.footTipPos.y, kin.footTipPos.z);

    group.add(createSegmentMesh(hipJ, kneeJ, 0.068, 0.054, legMat, 14));

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), legMat);
    kneeCap.position.copy(kneeJ);
    kneeCap.castShadow = true;
    group.add(kneeCap);

    group.add(createSegmentMesh(kneeJ, ankleJ, 0.048, 0.036, legMat, 14));

    const heelSphere = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), shoeMat);
    heelSphere.position.copy(ankleJ);
    group.add(heelSphere);

    const footMesh = createSegmentMesh(ankleJ, toeJ, 0.036, 0.032, shoeMat, 12);
    footMesh.scale.set(1.15, 1, 0.72);
    group.add(footMesh);
  }

  return group;
}
