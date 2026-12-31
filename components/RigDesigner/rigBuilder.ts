import * as THREE from 'three';
import {
  buildWheelbaseAndDeckGroup,
  getWheelbaseSpec,
} from '../Fov3D/wheelbases';
import { SelectablePartId } from './gizmo';
import { buildSculptedRacingSeat } from './seatBuilder';
import {
  ComfortStatus,
  ProfileFinish,
  SolvedRigGeometry,
  Vec3Mm,
} from './types';

const MM = 0.001;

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

function statusColors(status: ComfortStatus): { text: string; border: string } {
  if (status === 'optimal') {
    return { text: '#15803d', border: 'rgba(22, 163, 74, 0.65)' };
  }
  if (status === 'warning') {
    return { text: '#b45309', border: 'rgba(217, 119, 6, 0.7)' };
  }
  return { text: '#b91c1c', border: 'rgba(220, 38, 38, 0.75)' };
}

function createBadgeSprite(
  text: string,
  textColor: string,
  borderColor: string,
  scaleHeight = 0.036,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '700 38px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.font = font;

  const textWidth = Math.ceil(ctx.measureText(text).width);
  const padX = 22;
  const height = 72;
  const width = Math.max(textWidth + padX * 2, 86);
  canvas.width = width;
  canvas.height = height;

  const r = 16;
  ctx.clearRect(0, 0, width, height);
  ctx.beginPath();
  ctx.moveTo(r + 2, 2);
  ctx.lineTo(width - r - 2, 2);
  ctx.quadraticCurveTo(width - 2, 2, width - 2, r + 2);
  ctx.lineTo(width - 2, height - r - 2);
  ctx.quadraticCurveTo(width - 2, height - 2, width - r - 2, height - 2);
  ctx.lineTo(r + 2, height - 2);
  ctx.quadraticCurveTo(2, height - 2, 2, height - r - 2);
  ctx.lineTo(2, r + 2);
  ctx.quadraticCurveTo(2, 2, r + 2, 2);
  ctx.closePath();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  ctx.font = font;
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    sizeAttenuation: false,
  });

  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleHeight * (width / height), scaleHeight, 1);
  sprite.renderOrder = 1000;
  return sprite;
}

function addDimLine(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  color: number,
  dashed = true,
) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  if (dashed) {
    const mat = new THREE.LineDashedMaterial({
      color,
      dashSize: 0.032,
      gapSize: 0.022,
      transparent: true,
      opacity: 0.88,
      depthTest: false,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    line.renderOrder = 998;
    group.add(line);
  } else {
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.renderOrder = 998;
    group.add(line);
  }
}

/**
 * Adds an extruded aluminum profile bar (clean rectangular cross-section with
 * optional dark plastic end-caps, no T-slot grooves per design spec).
 */
function addProfileBar(
  parent: THREE.Group,
  sizeX: number,
  sizeY: number,
  sizeZ: number,
  posX: number,
  posY: number,
  posZ: number,
  aluMat: THREE.Material,
  endCapMat: THREE.Material,
  capAxis?: 'x' | 'y' | 'z',
) {
  const bar = new THREE.Mesh(new THREE.BoxGeometry(sizeX, sizeY, sizeZ), aluMat);
  bar.position.set(posX, posY, posZ);
  bar.castShadow = true;
  bar.receiveShadow = true;
  parent.add(bar);

  const capThick = 0.003;
  if (capAxis === 'z') {
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(sizeX + 0.001, sizeY + 0.001, capThick),
        endCapMat,
      );
      cap.position.set(posX, posY, posZ + s * (sizeZ / 2 + capThick / 2));
      parent.add(cap);
    }
  } else if (capAxis === 'y') {
    const topCap = new THREE.Mesh(
      new THREE.BoxGeometry(sizeX + 0.001, capThick, sizeZ + 0.001),
      endCapMat,
    );
    topCap.position.set(posX, posY + sizeY / 2 + capThick / 2, posZ);
    parent.add(topCap);
  }
}

/**
 * Builds the entire 3D parametric aluminum profile rig, smooth sculpted seat,
 * flat wheel crossbeam + tilt-adjustable wheelbase adapter bracket, pedals,
 * IK driver mannequin, and Side/Top blueprint dimension overlays.
 */
export function buildParametricRigSceneParts(
  design: SolvedRigGeometry,
  finish: ProfileFinish,
  selectedPartId: SelectablePartId | null = null,
): {
  rigGroup: THREE.Group;
  driverGroup: THREE.Group;
  sideDimGroup: THREE.Group;
  topDimGroup: THREE.Group;
} {
  const rigGroup = new THREE.Group();
  const driverGroup = new THREE.Group();
  const sideDimGroup = new THREE.Group();
  const topDimGroup = new THREE.Group();

  const createPartGroup = (partId: SelectablePartId) => {
    const g = new THREE.Group();
    g.name = `part:${partId}`;
    g.userData.partId = partId;
    rigGroup.add(g);
    return g;
  };

  const mainFrameGroup = createPartGroup('main-frame');
  const wheelUprightsGroup = createPartGroup('wheel-uprights');
  const wheelDeckGroup = createPartGroup('wheel-deck');
  const adapterPartGroup = createPartGroup('wheelbase-adapter');
  const seatPartGroup = createPartGroup('seat');
  const pedalPartGroup = createPartGroup('pedal-deck');

  // Coordinate mapping: Z=0 at rear -> +frameLength/2 in world; Z=frameLength at front -> -frameLength/2 in world
  // Driver sits facing -Z (matching wheelbases.ts and Side View convention!).
  const halfLenM = (design.frameLengthMm * 0.5) * MM;
  const toWorldZ = (zMm: number) => halfLenM - zMm * MM;
  const toWorldPt = (p: Vec3Mm, xOverrideMm?: number) =>
    new THREE.Vector3((xOverrideMm ?? p.x) * MM, p.y * MM, toWorldZ(p.z));

  // === Shared Materials ===
  const aluMat = new THREE.MeshStandardMaterial(
    finish === 'black'
      ? { color: 0x262b34, roughness: 0.42, metalness: 0.62 }
      : { color: 0xcbd3de, roughness: 0.32, metalness: 0.74 },
  );
  const endCapMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.65,
    metalness: 0.12,
  });
  const bracketSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1d222b,
    roughness: 0.42,
    metalness: 0.62,
  });
  const gussetMat = new THREE.MeshStandardMaterial({
    color: finish === 'black' ? 0x161a21 : 0x5c6676,
    roughness: 0.48,
    metalness: 0.55,
  });
  const boltChromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.88,
  });
  const seatShellMat = new THREE.MeshStandardMaterial({
    color: 0x171a21,
    roughness: 0.28,
    metalness: 0.32,
  });
  const accentRedMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    roughness: 0.42,
    metalness: 0.18,
  });
  const pedalAluMat = new THREE.MeshStandardMaterial({
    color: 0xd4dbe4,
    roughness: 0.26,
    metalness: 0.78,
  });

  const railW = design.profile.mainRail.widthMm * MM;
  const railH = design.profile.mainRail.heightMm * MM;
  const uprightW = design.profile.upright.widthMm * MM;
  const uprightD = design.profile.upright.heightMm * MM;
  const flatBarD = design.profile.wheelFlatBar.widthMm * MM;
  const flatBarH = design.profile.wheelFlatBar.heightMm * MM;
  const subW = design.profile.subProfile.widthMm * MM;
  const subH = design.profile.subProfile.heightMm * MM;

  const frameLenM = design.frameLengthMm * MM;
  const innerWM = design.frameInnerWidthMm * MM;
  const railCenterXM = design.railCenterXMm * MM;
  const railCenterYM = design.railCenterYMm * MM;
  const railTopYM = design.railTopYMm * MM;
  const footHM = design.profile.footHeightMm * MM;

  // === 1. Standard Flat Rectangular Aluminum Base Frame ===
  for (const side of [-1, 1]) {
    addProfileBar(
      mainFrameGroup,
      railW,
      railH,
      frameLenM,
      side * railCenterXM,
      railCenterYM,
      0,
      aluMat,
      endCapMat,
      'z',
    );

    // 3 rubber leveling feet per main side rail (6 total)
    for (const fzMm of [70, design.frameLengthMm * 0.5, design.frameLengthMm - 70]) {
      const foot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.025, footHM, 14),
        endCapMat,
      );
      foot.position.set(side * railCenterXM, footHM / 2, toWorldZ(fzMm));
      foot.castShadow = true;
      mainFrameGroup.add(foot);
    }
  }

  // 3 Base Crossbeams forming the standard "日" chassis (rear flush, mid auto-aligned to seat, front flush)
  for (const czMm of design.baseCrossbeamZMm) {
    addProfileBar(
      mainFrameGroup,
      innerWM,
      railH,
      railW,
      0,
      railCenterYM,
      toWorldZ(czMm),
      aluMat,
      endCapMat,
    );
    // Corner gussets at both ends of each crossbeam
    for (const side of [-1, 1]) {
      const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 0.032), gussetMat);
      gusset.position.set(
        side * (innerWM / 2 - 0.016),
        railCenterYM,
        toWorldZ(czMm) + (czMm < design.frameLengthMm / 2 ? -railW * 0.7 : railW * 0.7),
      );
      mainFrameGroup.add(gusset);
    }
  }

  // === 2. Twin Vertical Wheel Uprights (Top-Flush vs Side-Outside) + Flat Horizontal Wheel Crossbeam ===
  const uprightCutLenM = design.wheelUprightCutLengthMm * MM;
  const uprightBottomYM = design.wheelUprightBottomYMm * MM;
  const uprightCenterXM = design.wheelUprightCenterXMm * MM;
  const wheelCrossbeamLenM = design.wheelCrossbeamLengthMm * MM;
  const uprightZM = toWorldZ(design.wheelUprightZMm);
  const deckCenterYM = design.wheelDeckHeightMm * MM;
  const deckTopYM = design.wheelDeckTopYMm * MM;
  const isSideMountUpright = design.structure.upright.mountPosition === 'side-outside';

  for (const side of [-1, 1]) {
    // Vertical aluminum upright (starts at railTopYM if top-flush; flush with railBottomYM if side-outside!)
    addProfileBar(
      wheelUprightsGroup,
      uprightW,
      uprightCutLenM,
      uprightD,
      side * uprightCenterXM,
      uprightBottomYM + uprightCutLenM / 2,
      uprightZM,
      aluMat,
      endCapMat,
      'y',
    );

    if (isSideMountUpright) {
      if (design.structure.upright.sideFastener === 'custom-plate') {
        // Custom metal spacer/mounting plate sandwiched between main rail outer face & upright inner face
        const plateThickM = Math.max(design.structure.upright.sidePlateThicknessMm * MM, 0.006);
        const plateX = side * ((design.frameOuterWidthMm * 0.5) * MM + plateThickM * 0.5);
        const sidePlateMesh = new THREE.Mesh(
          new THREE.BoxGeometry(plateThickM, railH + 0.09, uprightD + 0.11),
          bracketSteelMat,
        );
        sidePlateMesh.position.set(plateX, railCenterYM + 0.04, uprightZM);
        sidePlateMesh.castShadow = true;
        wheelUprightsGroup.add(sidePlateMesh);

        // Bolt row visible on outer side of upright
        for (const bz of [-0.032, 0.032]) {
          for (const by of [-0.024, 0.024]) {
            const bolt = new THREE.Mesh(
              new THREE.CylinderGeometry(0.005, 0.005, 0.008, 8),
              boltChromeMat,
            );
            bolt.rotation.z = Math.PI / 2;
            bolt.position.set(
              side * (uprightCenterXM + uprightW / 2 + 0.004),
              railCenterYM + by,
              uprightZM + bz,
            );
            wheelUprightsGroup.add(bolt);
          }
        }
      } else {
        // Dual rows of 90° heavy gussets clamping side-mounted upright to main rail outer face
        for (const zSign of [-1, 1]) {
          for (const by of [-railH * 0.24, railH * 0.24]) {
            const g = new THREE.Mesh(
              new THREE.BoxGeometry(0.034, 0.032, 0.038),
              gussetMat,
            );
            g.position.set(
              side * (uprightCenterXM - uprightW * 0.12),
              railCenterYM + by,
              uprightZM + zSign * (uprightD * 0.5 + 0.019),
            );
            wheelUprightsGroup.add(g);
          }
        }
      }
    } else if (design.structure.upright.topFastener === 'sandwich-plate') {
      // Sandwich metal plates on BOTH outer & inner faces clamping top-mounted upright to main rail
      for (const faceSign of [-1, 1]) {
        const plateX = side * (railCenterXM + faceSign * (uprightW / 2 + 0.004));
        const plate = new THREE.Mesh(
          new THREE.BoxGeometry(0.007, 0.135, uprightD + 0.09),
          bracketSteelMat,
        );
        plate.position.set(plateX, railTopYM + 0.018, uprightZM);
        plate.castShadow = true;
        wheelUprightsGroup.add(plate);
      }
      for (const bz of [-0.045, 0, 0.045]) {
        for (const by of [-0.035, 0.035]) {
          const bolt = new THREE.Mesh(
            new THREE.CylinderGeometry(0.005, 0.005, 0.006, 8),
            boltChromeMat,
          );
          bolt.rotation.z = Math.PI / 2;
          bolt.position.set(
            side * (railCenterXM + uprightW / 2 + 0.009),
            railTopYM + 0.018 + by,
            uprightZM + bz,
          );
          wheelUprightsGroup.add(bolt);
        }
      }
    } else {
      // Heavy 90° corner gussets front & rear of top-mounted upright
      for (const zSign of [-1, 1]) {
        const g = new THREE.Mesh(new THREE.BoxGeometry(uprightW * 0.88, 0.068, 0.058), gussetMat);
        g.position.set(
          side * railCenterXM,
          railTopYM + 0.034,
          uprightZM + zSign * (uprightD * 0.5 + 0.029),
        );
        wheelUprightsGroup.add(g);
      }
    }

    // Inner corner bracket under the flat horizontal wheel crossbeam
    const deckGusset = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.042, flatBarD * 0.72),
      gussetMat,
    );
    deckGusset.position.set(
      side * (wheelCrossbeamLenM / 2 - 0.018),
      deckCenterYM - flatBarH / 2 - 0.021,
      uprightZM,
    );
    wheelDeckGroup.add(deckGusset);
  }

  // FLAT HORIZONTAL WHEEL-DECK CROSSBEAM (rotation.x === 0 — length adapts to top-flush vs side-outside!)
  addProfileBar(
    wheelDeckGroup,
    wheelCrossbeamLenM,
    flatBarH,
    flatBarD,
    0,
    deckCenterYM,
    uprightZM,
    aluMat,
    endCapMat,
  );

  // === 3. Dedicated Tilt-Adjustable Wheelbase Adapter Bracket (mounted on FLAT crossbeam!) ===
  const wbSpec = getWheelbaseSpec(design.wheelbaseId);
  const adapterW = Math.min(Math.max(wbSpec.widthMm * MM + 0.046, 0.16), wheelCrossbeamLenM - 0.05);
  const adapterD = Math.min(Math.max(wbSpec.bodyLengthMm * MM * 0.78, 0.13), 0.22);
  const adapterH = design.adapterHeightMm * MM;

  const adapterGroup = new THREE.Group();
  adapterGroup.position.set(0, deckTopYM, uprightZM);
  adapterPartGroup.add(adapterGroup);

  // Flat lower mounting flange bolted cleanly onto the flat aluminum crossbeam
  const lowerPlate = new THREE.Mesh(
    new THREE.BoxGeometry(adapterW + 0.032, 0.007, Math.max(flatBarD + 0.02, adapterD * 0.72)),
    bracketSteelMat,
  );
  lowerPlate.position.set(0, 0.0035, 0);
  lowerPlate.castShadow = true;
  adapterGroup.add(lowerPlate);

  // 4 mounting bolts securing lower flange to flat aluminum crossbeam
  for (const bx of [-adapterW * 0.48, adapterW * 0.48]) {
    for (const bz of [-flatBarD * 0.34, flatBarD * 0.34]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.006, 8), boltChromeMat);
      bolt.position.set(bx, 0.009, bz);
      adapterGroup.add(bolt);
    }
  }

  // Twin side cheek plates with curved slotted tilt-adjustment arcs
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, adapterH + 0.032, adapterD * 0.86),
      bracketSteelMat,
    );
    cheek.position.set(side * (adapterW / 2), (adapterH + 0.032) / 2 + 0.004, 0);
    cheek.castShadow = true;
    adapterGroup.add(cheek);

    // Front pivot bolt + rear curved-slot locking bolt (visualizing how tilt angle adjusts!)
    for (const bz of [adapterD * 0.28, -adapterD * 0.28]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 10), boltChromeMat);
      knob.rotation.z = Math.PI / 2;
      knob.position.set(side * (adapterW / 2 + 0.005), adapterH + 0.005, bz);
      adapterGroup.add(knob);
    }
  }

  // Tilted upper wheelbase cradle plate matching exact wheelbaseTiltRad
  const upperCradle = new THREE.Mesh(
    new THREE.BoxGeometry(adapterW - 0.008, 0.008, adapterD),
    bracketSteelMat,
  );
  upperCradle.position.set(0, adapterH, 0);
  upperCradle.rotation.x = -design.wheelbaseTiltRad;
  upperCradle.castShadow = true;
  adapterGroup.add(upperCradle);

  // Reuse our exact 18-model dimension-accurate wheelbase + dimension/dish/hub-accurate steering wheel!
  const wbAssembly = buildWheelbaseAndDeckGroup(
    wbSpec,
    0,
    {
      aluMat: pedalAluMat,
      darkMetalMat: bracketSteelMat,
      shellMat: seatShellMat,
      accentMat: accentRedMat,
    },
    0,
    0,
    false,
    (design.motionSim.steerAngleDeg * Math.PI) / 180,
    {
      diameterMm: design.wheelDiameterMm,
      dishMm: design.wheelDishMm,
      hubOffsetMm: design.wheelHubOffsetMm,
    },
  );
  wbAssembly.name = 'wheelbaseAssembly';
  wbAssembly.position.set(
    0,
    design.wheelRimCenterYMm * MM,
    toWorldZ(design.wheelRimCenterZMm),
  );
  wbAssembly.rotation.x = -design.wheelbaseTiltRad;
  adapterPartGroup.add(wbAssembly);

  // === 4. Independent Seat Module (Direct Mount / Longitudinal Risers / Transverse Risers + Seat) ===
  const seatSubLenM = design.seatSubRailLengthMm * MM;
  const seatSubHalfX = (design.seatSubRailSpanXMm * 0.5) * MM;
  const seatCenterZM = toWorldZ(design.seatCenterZMm);
  const seatBaseYM = design.seatBaseYMm * MM;
  const seatMountType = design.structure.seat.mountType;
  const riserHM = design.seatRiserActualHeightMm * MM;
  const riserWidthM =
    design.structure.seat.riserHeightMm === 30 ||
    design.structure.seat.riserHeightMm === 60 ||
    design.structure.seat.riserHeightMm === 90
      ? 0.03
      : 0.04;

  // Height where seat sliders sit (top of chassis crossbeams for direct; top of riser extrusions otherwise)
  const sliderBaseYM = seatMountType === 'direct' ? railTopYM : railTopYM + riserHM;

  if (seatMountType === 'longitudinal-riser' && riserHM > 0) {
    // 2 longitudinal riser extrusions resting on top of the "日" middle & rear crossbeams
    for (const side of [-1, 1]) {
      addProfileBar(
        seatPartGroup,
        riserWidthM,
        riserHM,
        seatSubLenM,
        side * seatSubHalfX,
        railTopYM + riserHM / 2,
        seatCenterZM,
        aluMat,
        endCapMat,
        'z',
      );
    }
  } else if (seatMountType === 'transverse-riser' && riserHM > 0) {
    // 2 transverse riser extrusions (e.g. kart / flat-bottom seat) spanning across left & right main rails
    const outerWM = design.frameOuterWidthMm * MM;
    for (const zOff of [-0.16, 0.16]) {
      addProfileBar(
        seatPartGroup,
        outerWM,
        riserHM,
        riserWidthM,
        0,
        railTopYM + riserHM / 2,
        seatCenterZM + zOff,
        aluMat,
        endCapMat,
      );
    }
  }

  // Dual-lock steel seat sliders mounted cleanly on chassis crossbeams or riser extrusions
  for (const side of [-1, 1]) {
    const sliderTrack = new THREE.Mesh(
      new THREE.BoxGeometry(0.034, 0.02, 0.38),
      bracketSteelMat,
    );
    sliderTrack.position.set(side * seatSubHalfX, sliderBaseYM + 0.01, seatCenterZM);
    sliderTrack.castShadow = true;
    seatPartGroup.add(sliderTrack);
  }

  // Slider release bar handle at front of seat
  const sliderHandle = new THREE.Mesh(
    new THREE.BoxGeometry(seatSubHalfX * 2 + 0.02, 0.008, 0.012),
    boltChromeMat,
  );
  sliderHandle.position.set(0, sliderBaseYM + 0.012, seatCenterZM - 0.21);
  seatPartGroup.add(sliderHandle);

  // Heavy steel multi-hole side-mount L-brackets (or seat base riser frame for high Rally/electric seats)
  const seatBracketTopY = Math.max(seatBaseYM + 0.105, sliderBaseYM + 0.075);
  const seatBracketBottomY = Math.min(seatBaseYM + 0.01, sliderBaseYM + 0.02);
  const seatBracketH = Math.max(seatBracketTopY - seatBracketBottomY, 0.055);
  for (const side of [-1, 1]) {
    const lBracket = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, seatBracketH, 0.36),
      bracketSteelMat,
    );
    lBracket.position.set(
      side * (seatSubHalfX + 0.006),
      seatBracketBottomY + seatBracketH / 2,
      seatCenterZM,
    );
    lBracket.castShadow = true;
    seatPartGroup.add(lBracket);

    // Visible adjustment bolt row along the L-bracket
    for (const bz of [-0.12, -0.04, 0.04, 0.12]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.006, 8), boltChromeMat);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(
        side * (seatSubHalfX + 0.012),
        seatBracketBottomY + seatBracketH * 0.72,
        seatCenterZM + bz,
      );
      seatPartGroup.add(bolt);
    }
  }

  // === Smooth Sculpted Racing Seat (Independent Rally pan/back vs Rigid Whole-Bucket GT3/Formula) ===
  const sculptedSeat = buildSculptedRacingSeat(
    design.posture,
    design.backReclineRad,
    design.seatPanTiltRad,
    (design.defaultBackReclineDeg * Math.PI) / 180,
  );
  sculptedSeat.position.set(0, seatBaseYM, seatCenterZM);
  seatPartGroup.add(sculptedSeat);

  // === 5. Modular Pedal Assembly (4 Aluminum Posts vs 4 Multi-Hole L-Plates × "口" Profile Box vs Premade Plate) ===
  const pedalCenterZM = toWorldZ(design.pedalOffsetZMm);
  const pedalDeckYM = design.pedalDeckYMm * MM;
  const pedalRiserHM = design.pedalUprightHeightMm * MM;
  const pedalBoxDepthM = design.pedalBoxDepthMm * MM;
  const pedalPostWorldZs = design.pedalPostZMm.map((zMm) => toWorldZ(zMm));
  const tanPedalTilt = Math.tan(design.pedalTiltRad);

  if (design.structure.pedal.supportType === 'four-posts') {
    if (pedalRiserHM > 0.005) {
      // 4 vertical aluminum posts flush on top of left & right main rails (auto-shifted forward to clear wheel uprights!)
      for (const side of [-1, 1]) {
        for (const postZM of pedalPostWorldZs) {
          const localZRelPedal = postZM - pedalCenterZM;
          const trayYAtPost = pedalDeckYM - localZRelPedal * tanPedalTilt;
          const postH = Math.max(trayYAtPost - railTopYM + 0.025, 0.04);
          addProfileBar(
            pedalPartGroup,
            subW,
            postH,
            subW,
            side * railCenterXM,
            railTopYM + postH / 2,
            postZM,
            aluMat,
            endCapMat,
            'y',
          );
        }
      }
    }
  } else {
    // 4 individual multi-hole L-shaped steel brackets at the EXACT same 4 support positions as the 4 aluminum posts!
    // (No aluminum profile counted in BOM; rear pair also auto-shifts forward to clear wheel gantry uprights!)
    const lBracketDepthM = 0.046;
    const plateThickM = 0.007;
    for (const side of [-1, 1]) {
      for (const postZM of pedalPostWorldZs) {
        const localZRelPedal = postZM - pedalCenterZM;
        const trayYAtPost = pedalDeckYM - localZRelPedal * tanPedalTilt;
        const plateH = Math.max(trayYAtPost - railTopYM + 0.04, 0.068);

        // Vertical multi-hole steel upright leg flush against inner side of main rail / pedal tray
        const vPlate = new THREE.Mesh(
          new THREE.BoxGeometry(plateThickM, plateH, lBracketDepthM),
          bracketSteelMat,
        );
        vPlate.position.set(
          side * (innerWM / 2 + plateThickM / 2),
          railTopYM + plateH / 2,
          postZM,
        );
        vPlate.castShadow = true;
        pedalPartGroup.add(vPlate);

        // Horizontal bottom L-flange bolted directly onto main rail top
        const hFlange = new THREE.Mesh(
          new THREE.BoxGeometry(railW * 0.92, plateThickM, lBracketDepthM),
          bracketSteelMat,
        );
        hFlange.position.set(side * railCenterXM, railTopYM + plateThickM / 2, postZM);
        hFlange.castShadow = true;
        pedalPartGroup.add(hFlange);

        // Two T-nut bolts securing bottom L-flange into the main rail top slot
        for (const bz of [-0.013, 0.013]) {
          const baseBolt = new THREE.Mesh(
            new THREE.CylinderGeometry(0.004, 0.004, 0.005, 8),
            boltChromeMat,
          );
          baseBolt.position.set(side * railCenterXM, railTopYM + plateThickM + 0.002, postZM + bz);
          pedalPartGroup.add(baseBolt);
        }

        // Multi-row vertical height-adjustment holes/bolts on each individual L-bracket
        const rows = Math.min(7, Math.max(2, Math.floor((plateH - 0.028) / 0.028)));
        for (let r = 0; r < rows; r++) {
          const hy = railTopYM + 0.026 + r * 0.028;
          if (hy > railTopYM + plateH - 0.014) break;
          for (const bz of [-0.011, 0.011]) {
            const holeBolt = new THREE.Mesh(
              new THREE.CylinderGeometry(0.0038, 0.0038, plateThickM + 0.004, 8),
              boltChromeMat,
            );
            holeBolt.rotation.z = Math.PI / 2;
            holeBolt.position.set(side * (innerWM / 2 + plateThickM / 2), hy, postZM + bz);
            pedalPartGroup.add(holeBolt);
          }
        }
      }
    }
  }

  // Tilted Pedal Tray ("口" Profile Box OR Premade Solid Plate + Geometry-Accurate Pedals!)
  const pedalTrayGroup = new THREE.Group();
  pedalTrayGroup.position.set(0, pedalDeckYM, pedalCenterZM);
  pedalTrayGroup.rotation.x = design.pedalTiltRad;
  pedalPartGroup.add(pedalTrayGroup);

  if (design.structure.pedal.deckType === 'profile-box') {
    // Authentic "口" aluminum extrusion box: 2 transverse bars + 2 longitudinal side bars
    const barThick = subW;
    const barH = subH * 0.72;
    const zHalf = pedalBoxDepthM * 0.5 - barThick * 0.5;
    const sideBarLen = Math.max(pedalBoxDepthM - barThick * 2, 0.16);

    for (const zPos of [-zHalf, zHalf]) {
      addProfileBar(
        pedalTrayGroup,
        innerWM,
        barH,
        barThick,
        0,
        -barH * 0.5,
        zPos,
        aluMat,
        endCapMat,
      );
    }
    for (const side of [-1, 1]) {
      addProfileBar(
        pedalTrayGroup,
        barThick,
        barH,
        sideBarLen,
        side * (innerWM * 0.5 - barThick * 0.5),
        -barH * 0.5,
        0,
        aluMat,
        endCapMat,
        'z',
      );
    }
    // Thin top mounting heel/pedal plate seated atop the "口" extrusion frame
    const topSheet = new THREE.Mesh(
      new THREE.BoxGeometry(innerWM - 0.016, 0.008, pedalBoxDepthM - 0.01),
      bracketSteelMat,
    );
    topSheet.position.set(0, 0.004, 0);
    topSheet.castShadow = true;
    topSheet.receiveShadow = true;
    pedalTrayGroup.add(topSheet);
  } else {
    // Standalone premade steel/carbon pedal deck plate (zero extrusions underneath!)
    const pedalPlate = new THREE.Mesh(
      new THREE.BoxGeometry(innerWM - 0.012, 0.012, pedalBoxDepthM),
      bracketSteelMat,
    );
    pedalPlate.castShadow = true;
    pedalPlate.receiveShadow = true;
    pedalTrayGroup.add(pedalPlate);
  }

  // Heel rest strip on rear (driver side, +Z in world) of pedal plate
  const heelH = Math.max(design.pedalSpec.heelRestHeightMm * MM, 0.014);
  const heelStrip = new THREE.Mesh(
    new THREE.BoxGeometry(innerWM - 0.06, heelH, 0.06),
    pedalAluMat,
  );
  heelStrip.position.set(0, 0.006 + heelH * 0.5, 0.105);
  pedalTrayGroup.add(heelStrip);

  // Standard 3-pedal layout across all pedal models (clutch / brake / throttle)
  const pedalCols: { x: number; w: number; role: 'clutch' | 'brake' | 'throttle' }[] = [
    { x: -0.112, w: 0.056, role: 'clutch' },
    { x: 0, w: 0.068, role: 'brake' },
    { x: 0.112, w: 0.056, role: 'throttle' },
  ];

  const baseLeanRad = ((90 - design.pedalFaceAngleDeg) * Math.PI) / 180;
  const maxSwingRad = Math.max((design.pedalSpec.maxSwingDeg * Math.PI) / 180, 0.01);
  const armH = design.pedalSpec.armHeightMm * MM;
  const padCenterH = design.pedalSpec.padCenterHeightMm * MM;
  const hingeLocalZ = -design.pedalSpec.pivotZOffsetMm * MM;

  for (const p of pedalCols) {
    const swing = design.pedalSwingRad[p.role];
    const pressFrac = swing / maxSwingRad;
    const totalLeanRad = baseLeanRad + swing;

    const hingeBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.022, 0.044),
      bracketSteelMat,
    );
    hingeBase.position.set(p.x, 0.016, hingeLocalZ);
    pedalTrayGroup.add(hingeBase);

    const armPivot = new THREE.Group();
    armPivot.position.set(p.x, 0.014, hingeLocalZ);
    // Negative X rotation leans local +Y forward toward -Z (away from driver)
    armPivot.rotation.x = -totalLeanRad;
    pedalTrayGroup.add(armPivot);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, armH, 0.018), bracketSteelMat);
    arm.position.set(0, armH * 0.5, 0);
    arm.castShadow = true;
    armPivot.add(arm);

    const face = new THREE.Mesh(
      new THREE.BoxGeometry(p.w, armH * 0.52, 0.011),
      pressFrac > 0.02 ? aluMat : pedalAluMat,
    );
    face.position.set(0, padCenterH, 0.012);
    face.castShadow = true;
    armPivot.add(face);

    // Hydraulic / load-cell damper cylinder behind the pedal arm (compresses visibly when pressed!)
    const cylLen = Math.max(0.072 - pressFrac * 0.026, 0.036);
    const cylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.013, 0.013, cylLen, 10),
      design.pedalModelId === 'simagic-p2000' ? accentRedMat : gussetMat,
    );
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(p.x, 0.058, hingeLocalZ - 0.038);
    pedalTrayGroup.add(cylinder);
  }

  // === 6. Articulated 2-Bone IK Driver Mannequin (Hands gripping wheel, Feet on pedals!) ===
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xebe6df, roughness: 0.58, metalness: 0.02 });
  const torsoMat = new THREE.MeshStandardMaterial({ color: 0xd5dbe4, roughness: 0.78, metalness: 0.02 });
  const limbMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd7, roughness: 0.8, metalness: 0.02 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.68, metalness: 0.08 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.2 });

  const { joints } = design;
  const headPos = toWorldPt(joints.headCenter);
  const eyePos = toWorldPt(joints.eye);
  const shoulderCenter = toWorldPt(joints.shoulder);
  const hipCenter = toWorldPt(joints.hip);

  // Head
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.092, 28, 22), skinMat);
  cranium.scale.set(0.86, 1.08, 1.05);
  cranium.position.copy(headPos).add(new THREE.Vector3(0, 0.008, 0));
  cranium.castShadow = true;
  driverGroup.add(cranium);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.066, 20, 16), skinMat);
  jaw.scale.set(0.88, 1.05, 0.92);
  jaw.position.copy(headPos).add(new THREE.Vector3(0, -0.064, -0.018));
  driverGroup.add(jaw);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.04, 10), skinMat);
  nose.rotation.x = -Math.PI / 2 + 0.35;
  nose.position.copy(headPos).add(new THREE.Vector3(0, -0.024, -0.096));
  driverGroup.add(nose);

  for (const side of [-1, 1]) {
    const eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 10), eyeMat);
    eyeMesh.position.set(side * 0.03, eyePos.y, eyePos.z + 0.006);
    driverGroup.add(eyeMesh);
  }

  // Neck, Shoulders, Torso, Pelvis
  const skullBase = headPos.clone().add(new THREE.Vector3(0, -0.075, -0.005));
  driverGroup.add(createSegmentMesh(shoulderCenter, skullBase, 0.05, 0.044, skinMat, 16));

  const shoulderBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.078, joints.shoulderHalfWidthMm * 2 * MM - 0.14, 10, 18),
    torsoMat,
  );
  shoulderBar.rotation.z = Math.PI / 2;
  shoulderBar.scale.set(1, 1, 0.76);
  shoulderBar.position.copy(shoulderCenter);
  shoulderBar.castShadow = true;
  driverGroup.add(shoulderBar);

  const torsoMesh = createSegmentMesh(hipCenter, shoulderCenter, 0.112, 0.128, torsoMat, 18);
  torsoMesh.scale.set(1.2, 1, 0.72);
  driverGroup.add(torsoMesh);

  // Realistic Belly / Abdomen Contour ("肚腩") used for steering arm-to-body interference check!
  // Translucent red warning material matching wheelbase-monitor collision style
  const warningLimbMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.42,
    roughness: 0.35,
    metalness: 0.1,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  // Keep belly solid so translucent red penetrating arms clearly show the intersection depth
  const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), torsoMat);
  bellyMesh.scale.set(
    joints.bellyRadiiMm.x * MM,
    joints.bellyRadiiMm.y * MM,
    joints.bellyRadiiMm.z * MM,
  );
  bellyMesh.position.copy(toWorldPt(joints.bellyCenter));
  bellyMesh.rotation.x = design.backReclineRad;
  bellyMesh.castShadow = true;
  driverGroup.add(bellyMesh);

  const pelvisMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.16, 10, 16), limbMat);
  pelvisMesh.rotation.z = Math.PI / 2;
  pelvisMesh.scale.set(1, 1, 0.8);
  pelvisMesh.position.copy(hipCenter);
  pelvisMesh.castShadow = true;
  driverGroup.add(pelvisMesh);

  // Independent Full-3D Articulated Left & Right Arms (translucent red on belly collision OR unreachable!)
  const armSpecs = [
    {
      side: -1 as const,
      shJ: toWorldPt(joints.shoulder, -joints.shoulderHalfWidthMm),
      elJ: toWorldPt(joints.leftElbow),
      wrJ: toWorldPt(joints.leftWrist),
      warn: design.ergonomics.leftArmColliding || design.ergonomics.leftArmTooFar,
    },
    {
      side: 1 as const,
      shJ: toWorldPt(joints.shoulder, joints.shoulderHalfWidthMm),
      elJ: toWorldPt(joints.rightElbow),
      wrJ: toWorldPt(joints.rightWrist),
      warn: design.ergonomics.rightArmColliding || design.ergonomics.rightArmTooFar,
    },
  ];

  for (const arm of armSpecs) {
    const upperM = arm.warn ? warningLimbMat : torsoMat;
    const foreM = arm.warn ? warningLimbMat : limbMat;
    const handM = arm.warn ? warningLimbMat : gloveMat;
    const ro = arm.warn ? 18 : 0;

    const upperSeg = createSegmentMesh(arm.shJ, arm.elJ, 0.044, 0.036, upperM, 12);
    upperSeg.renderOrder = ro;
    driverGroup.add(upperSeg);

    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), upperM);
    elbowBall.position.copy(arm.elJ);
    elbowBall.renderOrder = ro;
    driverGroup.add(elbowBall);

    const foreSeg = createSegmentMesh(arm.elJ, arm.wrJ, 0.034, 0.026, foreM, 12);
    foreSeg.renderOrder = ro;
    driverGroup.add(foreSeg);

    const handMesh = new THREE.Mesh(new THREE.SphereGeometry(0.031, 12, 10), handM);
    handMesh.scale.set(0.85, 1.15, 1.05);
    handMesh.position.copy(arm.wrJ);
    handMesh.castShadow = !arm.warn;
    handMesh.renderOrder = ro;
    driverGroup.add(handMesh);
  }

  // Independent Left & Right Articulated Legs:
  // - Leg too short / unreachable -> ENTIRE leg (thigh + knee + shin + foot) translucent red
  // - Thigh squeezing into seat front cushion (> 24 mm) -> THIGH translucent red
  // - Foot-to-shin acute angle (< 90°) or fixed-heel over-extension -> SHIN + FOOT translucent red
  const legSpecs = [
    {
      hipJ: toWorldPt(joints.hip, -joints.hipHalfWidthMm),
      kneeJ: toWorldPt(joints.leftKnee),
      ankleJ: toWorldPt(joints.leftAnkle),
      toeJ: toWorldPt(joints.leftFootTip),
      tooShort: design.ergonomics.leftLegTooShort,
      thighSeat: design.ergonomics.leftThighSeatInterference,
      ankleWarn:
        design.ergonomics.leftAnkleAcute || design.ergonomics.leftAnkleOverExtended,
    },
    {
      hipJ: toWorldPt(joints.hip, joints.hipHalfWidthMm),
      kneeJ: toWorldPt(joints.rightKnee),
      ankleJ: toWorldPt(joints.rightAnkle),
      toeJ: toWorldPt(joints.rightFootTip),
      tooShort: design.ergonomics.rightLegTooShort,
      thighSeat: design.ergonomics.rightThighSeatInterference,
      ankleWarn:
        design.ergonomics.rightAnkleAcute || design.ergonomics.rightAnkleOverExtended,
    },
  ];

  for (const leg of legSpecs) {
    const thighWarn = leg.tooShort || leg.thighSeat;
    const shinFootWarn = leg.tooShort || leg.ankleWarn;

    const thighM = thighWarn ? warningLimbMat : limbMat;
    const shinM = shinFootWarn ? warningLimbMat : limbMat;
    const footM = shinFootWarn ? warningLimbMat : gloveMat;

    const thighSeg = createSegmentMesh(leg.hipJ, leg.kneeJ, 0.066, 0.052, thighM, 14);
    thighSeg.renderOrder = thighWarn ? 18 : 0;
    driverGroup.add(thighSeg);

    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), thighM);
    kneeBall.position.copy(leg.kneeJ);
    kneeBall.castShadow = !thighWarn;
    kneeBall.renderOrder = thighWarn ? 18 : 0;
    driverGroup.add(kneeBall);

    const shinSeg = createSegmentMesh(leg.kneeJ, leg.ankleJ, 0.046, 0.035, shinM, 14);
    shinSeg.renderOrder = shinFootWarn ? 18 : 0;
    driverGroup.add(shinSeg);

    const heelBall = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), footM);
    heelBall.position.copy(leg.ankleJ);
    heelBall.renderOrder = shinFootWarn ? 18 : 0;
    driverGroup.add(heelBall);

    const shoe = createSegmentMesh(leg.ankleJ, leg.toeJ, 0.035, 0.03, footM, 12);
    shoe.scale.set(1.15, 1, 0.72);
    shoe.renderOrder = shinFootWarn ? 18 : 0;
    driverGroup.add(shoe);
  }

  // === 7. Side View Blueprint Dimensions & Live Joint Angle Callouts ===
  const dimBlue = 0x2563eb;
  const dimSlate = 0x334155;
  const dimAmber = 0xd97706;

  // Frame total length bar along bottom (just below floor line)
  const zRearW = toWorldZ(0);
  const zFrontW = toWorldZ(design.frameLengthMm);
  const lenBarY = -0.095;
  addDimLine(sideDimGroup, new THREE.Vector3(0, lenBarY, zRearW), new THREE.Vector3(0, lenBarY, zFrontW), dimSlate);
  addDimLine(sideDimGroup, new THREE.Vector3(0, 0.02, zRearW), new THREE.Vector3(0, lenBarY - 0.025, zRearW), dimSlate, false);
  addDimLine(sideDimGroup, new THREE.Vector3(0, 0.02, zFrontW), new THREE.Vector3(0, lenBarY - 0.025, zFrontW), dimSlate, false);

  const sideLenBadge = createBadgeSprite(
    `总长 ${design.frameLengthMm} mm`,
    '#1e293b',
    'rgba(51, 65, 85, 0.55)',
    0.035,
  );
  sideLenBadge.position.set(0, lenBarY - 0.055, (zRearW + zFrontW) / 2);
  sideDimGroup.add(sideLenBadge);

  // Wheel upright height dimension bar (starts from uprightBottomYM: railTopYM or railBottomYM!)
  const upTopY = uprightBottomYM + uprightCutLenM;
  const upBarZ = uprightZM - 0.14;
  addDimLine(sideDimGroup, new THREE.Vector3(0, uprightBottomYM, upBarZ), new THREE.Vector3(0, upTopY, upBarZ), dimBlue);
  addDimLine(sideDimGroup, new THREE.Vector3(0, uprightBottomYM, uprightZM), new THREE.Vector3(0, uprightBottomYM, upBarZ - 0.02), dimBlue, false);
  addDimLine(sideDimGroup, new THREE.Vector3(0, upTopY, uprightZM), new THREE.Vector3(0, upTopY, upBarZ - 0.02), dimBlue, false);

  const upBadge = createBadgeSprite(
    `立柱 ${design.wheelUprightCutLengthMm} mm · 倾角 ${design.wheelbaseTiltDeg}°`,
    '#1d4ed8',
    'rgba(37, 99, 235, 0.6)',
    0.033,
  );
  // Float cleanly above the steering wheel & wheelbase silhouette in white space
  const upBadgeY = Math.max(upTopY + 0.19, design.wheelRimCenterYMm * MM + 0.21);
  upBadge.position.set(0, upBadgeY, uprightZM - 0.04);
  sideDimGroup.add(upBadge);

  // Pedal deck height dimension bar (front of frame)
  const pedBarZ = zFrontW - 0.14;
  addDimLine(sideDimGroup, new THREE.Vector3(0, 0, pedBarZ), new THREE.Vector3(0, pedalDeckYM, pedBarZ), dimAmber);
  addDimLine(sideDimGroup, new THREE.Vector3(0, pedalDeckYM, pedalCenterZM), new THREE.Vector3(0, pedalDeckYM, pedBarZ - 0.025), dimAmber, false);
  addDimLine(sideDimGroup, new THREE.Vector3(0, 0, zFrontW), new THREE.Vector3(0, 0, pedBarZ - 0.025), dimAmber, false);

  const pedBadge = createBadgeSprite(
    `踏板高 ${Math.round(design.pedalDeckYMm)} mm`,
    '#b45309',
    'rgba(217, 119, 6, 0.65)',
    0.033,
  );
  pedBadge.position.set(0, Math.max(pedalDeckYM + 0.05, 0.16), pedBarZ - 0.11);
  sideDimGroup.add(pedBadge);

  // Live ergonomic joint angle badges right at Knee, Elbow, and Ankle!
  const kneePt = toWorldPt(joints.knee);
  const elbowPt = toWorldPt(joints.elbow);
  const anklePt = toWorldPt(joints.ankle);

  const kneeCol = statusColors(design.ergonomics.kneeStatus);
  const kneeBadge = createBadgeSprite(`膝 ${design.ergonomics.kneeAngleDeg}°`, kneeCol.text, kneeCol.border, 0.032);
  kneeBadge.position.set(0, kneePt.y + 0.10, kneePt.z + 0.03);
  sideDimGroup.add(kneeBadge);

  const elbowCol = statusColors(design.ergonomics.elbowStatus);
  const elbowBadge = createBadgeSprite(`肘 ${design.ergonomics.elbowAngleDeg}°`, elbowCol.text, elbowCol.border, 0.032);
  elbowBadge.position.set(0, elbowPt.y - 0.085, elbowPt.z + 0.02);
  sideDimGroup.add(elbowBadge);

  const ankleCol = statusColors(design.ergonomics.ankleStatus);
  const ankleBadge = createBadgeSprite(`踝 ${design.ergonomics.ankleAngleDeg}°`, ankleCol.text, ankleCol.border, 0.031);
  ankleBadge.position.set(0, Math.max(toWorldPt(joints.footTip).y + 0.085, anklePt.y + 0.18), anklePt.z - 0.02);
  sideDimGroup.add(ankleBadge);

  // === 8. Top View Blueprint Dimensions ===
  const topY = upTopY + 0.1;
  const outerHalfXM = (design.frameOuterWidthMm * 0.5) * MM;

  // Outer width dimension bar (above front of rig in Top View)
  const wBarZ = zFrontW - 0.16;
  addDimLine(topDimGroup, new THREE.Vector3(-outerHalfXM, topY, wBarZ), new THREE.Vector3(outerHalfXM, topY, wBarZ), dimBlue);
  addDimLine(topDimGroup, new THREE.Vector3(-outerHalfXM, topY, zFrontW), new THREE.Vector3(-outerHalfXM, topY, wBarZ - 0.03), dimBlue, false);
  addDimLine(topDimGroup, new THREE.Vector3(outerHalfXM, topY, zFrontW), new THREE.Vector3(outerHalfXM, topY, wBarZ - 0.03), dimBlue, false);

  const topWidthBadge = createBadgeSprite(
    `外宽 ${design.frameOuterWidthMm} mm (内宽 ${design.frameInnerWidthMm})`,
    '#1d4ed8',
    'rgba(37, 99, 235, 0.6)',
    0.035,
  );
  topWidthBadge.position.set(0, topY, wBarZ - 0.085);
  topDimGroup.add(topWidthBadge);

  // Frame total length bar along right side in Top View
  const lBarX = outerHalfXM + 0.18;
  addDimLine(topDimGroup, new THREE.Vector3(lBarX, topY, zRearW), new THREE.Vector3(lBarX, topY, zFrontW), dimSlate);
  addDimLine(topDimGroup, new THREE.Vector3(outerHalfXM, topY, zRearW), new THREE.Vector3(lBarX + 0.03, topY, zRearW), dimSlate, false);
  addDimLine(topDimGroup, new THREE.Vector3(outerHalfXM, topY, zFrontW), new THREE.Vector3(lBarX + 0.03, topY, zFrontW), dimSlate, false);

  const topLenBadge = createBadgeSprite(
    `总长 ${design.frameLengthMm} mm`,
    '#1e293b',
    'rgba(51, 65, 85, 0.55)',
    0.034,
  );
  topLenBadge.position.set(lBarX + 0.14, topY, 0);
  topDimGroup.add(topLenBadge);

  // Upright Z distance from rear along left side in Top View
  const uBarX = -outerHalfXM - 0.16;
  addDimLine(topDimGroup, new THREE.Vector3(uBarX, topY, zRearW), new THREE.Vector3(uBarX, topY, uprightZM), dimAmber);
  addDimLine(topDimGroup, new THREE.Vector3(-outerHalfXM, topY, zRearW), new THREE.Vector3(uBarX - 0.03, topY, zRearW), dimAmber, false);
  addDimLine(topDimGroup, new THREE.Vector3(-outerHalfXM, topY, uprightZM), new THREE.Vector3(uBarX - 0.03, topY, uprightZM), dimAmber, false);

  const topUprightBadge = createBadgeSprite(
    `立柱距尾 ${design.wheelUprightZMm} mm`,
    '#b45309',
    'rgba(217, 119, 6, 0.65)',
    0.032,
  );
  topUprightBadge.position.set(uBarX - 0.15, topY, (zRearW + uprightZM) / 2);
  topDimGroup.add(topUprightBadge);

  // Subtle CAD selection highlight on the currently selected symmetric part group
  if (selectedPartId) {
    const selectedGroup = rigGroup.getObjectByName(`part:${selectedPartId}`);
    if (selectedGroup) {
      const clonedHighlightCache = new Map<THREE.Material, THREE.Material>();
      selectedGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material) {
          const highlightMat = (m: THREE.Material) => {
            const cached = clonedHighlightCache.get(m);
            if (cached) return cached;
            const cloned = m.clone();
            if ('emissive' in cloned && cloned instanceof THREE.MeshStandardMaterial) {
              cloned.emissive = new THREE.Color(0x2563eb);
              cloned.emissiveIntensity = 0.28;
            }
            clonedHighlightCache.set(m, cloned);
            return cloned;
          };
          obj.material = Array.isArray(obj.material)
            ? obj.material.map(highlightMat)
            : highlightMat(obj.material);
        }
      });
    }
  }

  return { rigGroup, driverGroup, sideDimGroup, topDimGroup };
}

/**
 * Recursively disposes geometries, materials, and canvas textures inside a group.
 */
export function disposeThreeGroup(
  group: THREE.Group,
  keepMaterials?: Set<THREE.Material>,
) {
  const mats = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const addMat = (m: THREE.Material | undefined | null) => {
    if (!m || m.userData?.sharedAsset || (keepMaterials && keepMaterials.has(m))) return;
    mats.add(m);
    if ('map' in m && (m as THREE.MeshStandardMaterial).map) {
      const tex = (m as THREE.MeshStandardMaterial).map!;
      if (!tex.userData?.sharedAsset) {
        textures.add(tex);
      }
    }
  };
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Sprite) {
        addMat(obj.material);
      } else if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.LineSegments
      ) {
        if (!obj.geometry.userData?.sharedAsset) {
          obj.geometry.dispose();
        }
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach(addMat);
        if (obj.userData?.origMaterial) {
          const orig = Array.isArray(obj.userData.origMaterial)
            ? obj.userData.origMaterial
            : [obj.userData.origMaterial];
          orig.forEach(addMat);
        }
        if (obj.userData?.preCollisionMaterial) {
          const pre = Array.isArray(obj.userData.preCollisionMaterial)
            ? obj.userData.preCollisionMaterial
            : [obj.userData.preCollisionMaterial];
          pre.forEach(addMat);
        }
      }
    });
  }
  textures.forEach((t) => t.dispose());
  mats.forEach((m) => m.dispose());
}
