import * as THREE from 'three';
import { RigPostureStyle } from './types';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createCarbonShellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, 64, 64);

  const cell = 8;
  for (let y = 0; y < 64; y += cell) {
    for (let x = 0; x < 64; x += cell) {
      const shift = Math.floor(y / cell) % 4;
      const col = (Math.floor(x / cell) + shift) % 4;
      const bright = col < 2;
      const grad = ctx.createLinearGradient(x, y, x + cell, y + cell);
      if (bright) {
        grad.addColorStop(0, '#2a303c');
        grad.addColorStop(0.5, '#1c2029');
        grad.addColorStop(1, '#12151b');
      } else {
        grad.addColorStop(0, '#12151c');
        grad.addColorStop(0.5, '#1e232d');
        grad.addColorStop(1, '#161a22');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cell, cell);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAlcantaraTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#252a33';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle woven suede micro-grain
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const n = ((x * 37 + y * 91) ^ (x * 13)) & 31;
      const lum = 32 + (n % 14);
      ctx.fillStyle = `rgb(${lum}, ${lum + 3}, ${lum + 9})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface SeatStationFrame {
  pos: THREE.Vector3;     // Centerline point (x = 0, y, z)
  tangent: THREE.Vector3; // Direction along spine from front thigh -> top headrest
  normal: THREE.Vector3;  // Inward normal pointing toward the driver's body
  halfWidth: number;      // Half width of seat shell at this station (m)
  bolsterDepth: number;   // How far side bolsters wrap forward along normal (m)
  cupDepth: number;       // Gentle center concavity (m)
  shellThickness: number; // Thickness of shell behind inner surface (m)
}

/**
 * Generates a watertight, high-poly, smooth-normal lofted mesh from spine station frames.
 * Produces an organic continuous racing bucket shell (inner surface, rolled rim lip, and outer shell).
 */
function buildLoftedBucketShell(
  stations: SeatStationFrame[],
  transverseSamples = 40,
): {
  innerGeo: THREE.BufferGeometry;
  outerGeo: THREE.BufferGeometry;
  leftRimCurve: THREE.Vector3[];
  rightRimCurve: THREE.Vector3[];
} {
  const numT = stations.length;
  const numU = transverseSamples + 1;

  const innerPositions: number[] = [];
  const innerUvs: number[] = [];
  const innerIndices: number[] = [];

  const outerPositions: number[] = [];
  const outerUvs: number[] = [];
  const outerIndices: number[] = [];

  const leftRimCurve: THREE.Vector3[] = [];
  const rightRimCurve: THREE.Vector3[] = [];

  const tmp = new THREE.Vector3();

  for (let i = 0; i < numT; i++) {
    const st = stations[i];
    const tNorm = i / (numT - 1);

    // Smoothly round the front thigh edge (t -> 0) and the top headrest dome (t -> 1)
    const frontRound = smoothstep(0.0, 0.08, tNorm);
    const topRound = 1 - smoothstep(0.87, 1.0, tNorm);
    // Elliptical dome taper at the very top crown so headrest finishes as a sleek arch, not a flat bar
    const topDome =
      tNorm > 0.88
        ? Math.sqrt(Math.max(1 - Math.pow((tNorm - 0.88) / 0.125, 2), 0.04))
        : 1;
    const frontLip =
      tNorm < 0.06
        ? Math.sqrt(Math.max(1 - Math.pow((0.06 - tNorm) / 0.065, 2), 0.16))
        : 1;

    const bolsterEff = st.bolsterDepth * frontRound * topRound;
    const widthEff = st.halfWidth * topDome * frontLip;

    for (let j = 0; j < numU; j++) {
      const u = (j / transverseSamples) * 2 - 1; // -1 (left) .. +1 (right)
      const au = Math.abs(u);
      const sign = u < 0 ? -1 : 1;

      // Smooth automotive bucket cross-section:
      // 1) Gentle concave center cradle for |u| <= 0.50
      // 2) Smooth wraparound side bolster rising along +normal for |u| in (0.50, 0.92]
      // 3) Soft rolled outer lip for |u| in (0.92, 1.0]
      const flatRatio = 0.50;
      let x: number;
      let nOffsetInner: number;
      let nOffsetOuter: number;

      if (au <= flatRatio) {
        const s = au / flatRatio;
        x = sign * (au * widthEff);
        nOffsetInner = -st.cupDepth * (1 - s * s);
        // Sculpted convex outer spine curvature on the carbon back
        const spineCrown = st.shellThickness * (1.08 - 0.16 * s * s);
        nOffsetOuter = nOffsetInner - spineCrown;
      } else {
        const b = (au - flatRatio) / (1 - flatRatio); // 0 .. 1 along bolster wall
        const flare = Math.sin(b * Math.PI * 0.5);
        const rimCurl = smoothstep(0.82, 1.0, b);
        x = sign * ((flatRatio + (1 - flatRatio) * Math.pow(flare, 0.88)) * widthEff);

        // Smooth S-curve bolster rise with soft rolled outer lip
        const rise = (3 * b * b - 2 * b * b * b) * bolsterEff;
        nOffsetInner = rise - rimCurl * (st.shellThickness * 0.32);

        // Outer shell hugs bolster cleanly and tapers seamlessly to meet inner surface at the rim
        const wallThick = st.shellThickness * (1 - 0.92 * Math.pow(b, 1.4));
        nOffsetOuter = rise - wallThick - rimCurl * (st.shellThickness * 0.32);
      }

      // Close front (i=0) and top crown (i=numT-1) edges smoothly into a sealed rim
      if (i === 0 || i === numT - 1) {
        const midN = (nOffsetInner + nOffsetOuter) * 0.5;
        nOffsetInner = midN;
        nOffsetOuter = midN;
      }

      // Inner vertex
      tmp.copy(st.pos).addScaledVector(st.normal, nOffsetInner);
      tmp.x = x;
      innerPositions.push(tmp.x, tmp.y, tmp.z);
      innerUvs.push(j / transverseSamples, tNorm);

      // Save rim curves for continuous stitched piping (from front thigh up over top arch)
      if (j === 0 && i >= 1 && i <= numT - 2) {
        leftRimCurve.push(tmp.clone());
      } else if (j === numU - 1 && i >= 1 && i <= numT - 2) {
        rightRimCurve.push(tmp.clone());
      }

      // Outer shell vertex (gentle wall thickness along X that merges seamlessly at rim)
      const outerExpandX =
        sign *
        smoothstep(0.45, 0.88, au) *
        (1 - smoothstep(0.88, 1.0, au)) *
        (st.shellThickness * 0.42);
      tmp.copy(st.pos).addScaledVector(st.normal, nOffsetOuter);
      tmp.x = x + outerExpandX;
      outerPositions.push(tmp.x, tmp.y, tmp.z);
      outerUvs.push(j / transverseSamples, tNorm);
    }
  }

  for (let i = 0; i < numT - 1; i++) {
    for (let j = 0; j < numU - 1; j++) {
      const a = i * numU + j;
      const b = (i + 1) * numU + j;
      const c = (i + 1) * numU + (j + 1);
      const d = i * numU + (j + 1);

      // (b - a) x (d - a) = tangent x (+X) = +normal (inward toward driver)
      innerIndices.push(a, b, d, b, c, d);
      // (d - a) x (b - a) = (+X) x tangent = -normal (outward carbon back)
      outerIndices.push(a, d, b, b, d, c);
    }
  }

  const innerGeo = new THREE.BufferGeometry();
  innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPositions, 3));
  innerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(innerUvs, 2));
  innerGeo.setIndex(innerIndices);
  innerGeo.computeVertexNormals();

  const outerGeo = new THREE.BufferGeometry();
  outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerPositions, 3));
  outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outerUvs, 2));
  outerGeo.setIndex(outerIndices);
  outerGeo.computeVertexNormals();

  return { innerGeo, outerGeo, leftRimCurve, rightRimCurve };
}

/**
 * Builds a pillowed, smoothly beveled cushion insert conforming directly to a sub-range
 * of spine stations `[iStart, iEnd]` with rounded edges and optional split leg channel.
 */
function buildContouredCushion(
  stations: SeatStationFrame[],
  iStart: number,
  iEnd: number,
  widthFraction: number,
  thickness: number,
  splitCenter = false,
): THREE.BufferGeometry {
  const segT = Math.max(iEnd - iStart, 2);
  const segU = 22;
  const numU = segU + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  for (let ii = 0; ii <= segT; ii++) {
    const st = stations[Math.min(iStart + ii, stations.length - 1)];
    const v = ii / segT; // 0..1 along pad length
    // Smooth pillowed taper at top & bottom of cushion
    const pillowV = Math.sin(Math.pow(v, 0.85) * Math.PI);
    const padHalfW = st.halfWidth * widthFraction;

    for (let j = 0; j < numU; j++) {
      const u = (j / segU) * 2 - 1; // -1..1
      const au = Math.abs(u);
      const pillowU = Math.sqrt(Math.max(1 - Math.pow(au, 2.8), 0));
      // Optional twin-thigh ergonomic center channel crease
      const splitDip = splitCenter ? 1 - 0.55 * Math.exp(-Math.pow(au / 0.16, 2)) : 1;
      const crown = thickness * Math.pow(pillowV, 0.45) * pillowU * splitDip;

      // Follow inner cup curve + cushion loft
      const baseCup = -st.cupDepth * (1 - Math.min(au / 0.85, 1) ** 2);
      tmp.copy(st.pos).addScaledVector(st.normal, baseCup + crown + 0.004);
      tmp.x = u * padHalfW;
      positions.push(tmp.x, tmp.y, tmp.z);
      uvs.push(j / segU, v);
    }
  }

  for (let i = 0; i < segT; i++) {
    for (let j = 0; j < numU - 1; j++) {
      const a = i * numU + j;
      const b = (i + 1) * numU + j;
      const c = (i + 1) * numU + (j + 1);
      const d = i * numU + (j + 1);
      // Faces +normal (toward driver)
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a smooth rounded pill-shaped harness pass-through bezel grommet.
 */
function createHarnessGrommetGeometry(w = 0.078, h = 0.036, depth = 0.044): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const r = hh * 0.92;

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.absarc(hw - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-hw + r, hh);
  shape.absarc(-hw + r, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);

  // Inner slot cutout
  const hole = new THREE.Path();
  const ihw = hw - 0.011;
  const ihh = hh - 0.009;
  const ir = ihh * 0.9;
  hole.moveTo(-ihw + ir, -ihh);
  hole.lineTo(ihw - ir, -ihh);
  hole.absarc(ihw - ir, 0, ir, -Math.PI / 2, Math.PI / 2, false);
  hole.lineTo(-ihw + ir, ihh);
  hole.absarc(-ihw + ir, 0, ir, Math.PI / 2, (3 * Math.PI) / 2, false);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0035,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.center();
  return geo;
}

/**
 * Builds a smooth rounded pillowed headrest for the Rally/Street reclining sport seat.
 */
function createPillowedHeadrestGeometry(w = 0.23, h = 0.17, d = 0.085): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.5, 28, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Super-ellipsoid squircle shaping for realistic automotive headrest contour
    const sx = Math.sign(x) * Math.pow(Math.abs(x * 2), 0.72) * (w / 2);
    const sy = Math.sign(y) * Math.pow(Math.abs(y * 2), 0.74) * (h / 2);
    const sz = Math.sign(z) * Math.pow(Math.abs(z * 2), 0.78) * (d / 2);
    // Slight forward ergonomic contour at top
    const tiltZ = -sy * 0.12;
    pos.setXYZ(i, sx, sy, sz + tiltZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

let sharedCarbonTex: THREE.CanvasTexture | null = null;
let sharedAlcantaraTex: THREE.CanvasTexture | null = null;
const cachedSeatTemplates = new Map<string, THREE.Group>();

function getCarbonShellTexture(): THREE.CanvasTexture {
  if (!sharedCarbonTex) {
    sharedCarbonTex = createCarbonShellTexture();
    sharedCarbonTex.userData = { sharedAsset: true };
  }
  return sharedCarbonTex;
}

function getAlcantaraTexture(): THREE.CanvasTexture {
  if (!sharedAlcantaraTex) {
    sharedAlcantaraTex = createAlcantaraTexture();
    sharedAlcantaraTex.userData = { sharedAsset: true };
  }
  return sharedAlcantaraTex;
}

/**
 * Builds (or returns a cached clone of) a smooth, automotive-grade racing seat tailored to
 * the selected seating posture (`gt3`, `formula`, or `rally`):
 * - `rally`: backrest recline (`backReclineRad`) and seat pan tilt (`panTiltRad`) adjust independently!
 * - `gt3` & `formula`: rigid one-piece racing bucket tilts as ONE solid unit around its hip mounting pivot
 *   by `backReclineRad - defaultReclineRad` (zero vertex rebuild while dragging tilt!).
 */
export function buildSculptedRacingSeat(
  posture: RigPostureStyle,
  backReclineRad: number,
  panTiltRad = 0,
  defaultReclineRad = backReclineRad,
): THREE.Group {
  const isRigidBucket = posture === 'gt3' || posture === 'formula';
  const buildReclineRad = isRigidBucket ? defaultReclineRad : backReclineRad;
  const cacheKey = isRigidBucket
    ? `${posture}:canonical:${Math.round(defaultReclineRad * 1000)}`
    : `rally:${Math.round(backReclineRad * 200)}:${Math.round(panTiltRad * 200)}`;

  const wrapRigidBucket = (shell: THREE.Group): THREE.Group => {
    const deltaRad = backReclineRad - defaultReclineRad;
    if (!isRigidBucket || Math.abs(deltaRad) < 1e-4) {
      return shell;
    }
    const outer = new THREE.Group();
    const pivot = new THREE.Group();
    const pivotY = 0.045;
    const pivotZ = 0.05;
    pivot.position.set(0, pivotY, pivotZ);
    pivot.rotation.x = deltaRad;
    shell.position.set(0, -pivotY, -pivotZ);
    pivot.add(shell);
    outer.add(pivot);
    return outer;
  };

  const cached = cachedSeatTemplates.get(cacheKey);
  if (cached) {
    return wrapRigidBucket(cached.clone(true));
  }

  const seatGroup = new THREE.Group();

  const carbonTex = getCarbonShellTexture();
  const alcantaraTex = getAlcantaraTexture();

  // Gloss carbon-fiber shell (MeshStandardMaterial avoids heavy multi-pass clearcoat shader overhead)
  const shellMat =
    posture === 'rally'
      ? new THREE.MeshStandardMaterial({
          color: 0x20252f,
          roughness: 0.62,
          metalness: 0.08,
        })
      : new THREE.MeshStandardMaterial({
          map: carbonTex,
          color: 0xffffff,
          roughness: 0.24,
          metalness: 0.28,
        });

  const alcantaraMat = new THREE.MeshStandardMaterial({
    map: alcantaraTex,
    color: posture === 'rally' ? 0xd8dee9 : 0xcbd5e1,
    roughness: 0.92,
    metalness: 0.02,
  });

  const cushionMat = new THREE.MeshStandardMaterial({
    map: alcantaraTex,
    color: posture === 'rally' ? 0xf1f5f9 : 0xe2e8f0,
    roughness: 0.94,
    metalness: 0.02,
  });

  const pipingMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.45,
    metalness: 0.12,
  });

  const grommetMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.36,
    metalness: 0.28,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.18,
    metalness: 0.9,
  });

  const sinR = Math.sin(buildReclineRad);
  const cosR = Math.cos(buildReclineRad);

  // Build smooth spine CatmullRomCurve3 in YZ plane (front thigh -> hip bowl -> lumbar -> shoulders -> headrest)
  let spineCtrl: THREE.Vector3[];
  if (posture === 'formula') {
    spineCtrl = [
      new THREE.Vector3(0, 0.21, -0.43), // High under-knee Formula thigh cradle
      new THREE.Vector3(0, 0.105, -0.24),
      new THREE.Vector3(0, 0.028, -0.04), // Low hip bowl
      new THREE.Vector3(0, 0.068, 0.12),  // Tailbone curve
      new THREE.Vector3(0, 0.068 + 0.22 * cosR, 0.12 + 0.22 * sinR),
      new THREE.Vector3(0, 0.068 + 0.45 * cosR, 0.12 + 0.45 * sinR),
      new THREE.Vector3(0, 0.068 + 0.62 * cosR, 0.12 + 0.62 * sinR), // Upper shoulders
      new THREE.Vector3(0, 0.068 + 0.62 * cosR + 0.14, 0.12 + 0.62 * sinR + 0.025), // Upright F1 headrest scoop
      new THREE.Vector3(0, 0.068 + 0.62 * cosR + 0.24, 0.12 + 0.62 * sinR + 0.04),
    ];
  } else if (posture === 'rally') {
    // Independent seat pan tilt around hip hinge (0, 0.036, 0.065); backrest uses buildReclineRad independently
    const hingeY = 0.036;
    const hingeZ = 0.065;
    const cosP = Math.cos(panTiltRad);
    const sinP = Math.sin(panTiltRad);
    const tiltPanPt = (y: number, z: number) => {
      const dy = y - hingeY;
      const dz = z - hingeZ;
      return new THREE.Vector3(
        0,
        hingeY + dy * cosP - dz * sinP,
        hingeZ + dy * sinP + dz * cosP,
      );
    };
    spineCtrl = [
      tiltPanPt(0.058, -0.26), // Soft rolled front thigh lip (independently tilted!)
      tiltPanPt(0.048, -0.10),
      new THREE.Vector3(0, hingeY, hingeZ), // Hip hinge pan
      new THREE.Vector3(0, 0.092, 0.155), // Lumbar curve
      new THREE.Vector3(0, 0.092 + 0.21 * cosR, 0.155 + 0.21 * sinR),
      new THREE.Vector3(0, 0.092 + 0.42 * cosR, 0.155 + 0.42 * sinR),
      new THREE.Vector3(0, 0.092 + 0.59 * cosR, 0.155 + 0.59 * sinR), // Top of reclining backrest
    ];
  } else {
    // Classic FIA GT3 composite racing bucket (Recaro Pole Position / Sparco Grid-Q silhouette)
    spineCtrl = [
      new THREE.Vector3(0, 0.102, -0.27), // Elevated front thigh roll
      new THREE.Vector3(0, 0.058, -0.11),
      new THREE.Vector3(0, 0.028, 0.045), // Deep pelvis bucket
      new THREE.Vector3(0, 0.085, 0.148), // Smooth lumbar transition hugging driver back
      new THREE.Vector3(0, 0.085 + 0.22 * cosR, 0.148 + 0.22 * sinR),
      new THREE.Vector3(0, 0.085 + 0.44 * cosR, 0.148 + 0.44 * sinR),
      new THREE.Vector3(0, 0.085 + 0.62 * cosR, 0.148 + 0.62 * sinR), // Shoulders
      new THREE.Vector3(0, 0.085 + 0.74 * cosR, 0.148 + 0.74 * sinR - 0.025), // Integrated headrest
      new THREE.Vector3(0, 0.085 + 0.84 * cosR, 0.148 + 0.84 * sinR - 0.035), // Rounded top crown
    ];
  }

  const spineCurve = new THREE.CatmullRomCurve3(spineCtrl, false, 'centripetal', 0.5);
  const numStations = 56;
  const stations: SeatStationFrame[] = [];

  for (let i = 0; i < numStations; i++) {
    const t = i / (numStations - 1);
    const pos = spineCurve.getPoint(t);
    const tangent = spineCurve.getTangent(t).normalize();
    // Right-hand rule in YZ plane: tangent x (+X) ALWAYS points inward toward the driver!
    // - Seat pan (tangent ≈ +Z): (+Z) x (+X) = +Y (upward under thighs/pelvis)
    // - Backrest (tangent ≈ +Y): (+Y) x (+X) = -Z (forward wrapping around ribs/shoulders)
    const normal = tangent.clone().cross(new THREE.Vector3(1, 0, 0)).normalize();

    // Organic C2-smooth width & wraparound bolster curves (no sharp Math.max creases)
    let halfWidth: number;
    let bolsterDepth: number;
    let cupDepth: number;
    let shellThickness: number;

    if (posture === 'rally') {
      // Plush wide road/rally sport seat: smooth moderate bolsters, tapered upper shoulders
      const hipW = 0.245;
      const shoulderTaper = smoothstep(0.65, 1.0, t);
      halfWidth = hipW * (1 - 0.22 * shoulderTaper);
      const waistDip = 1 - 0.16 * Math.exp(-Math.pow((t - 0.34) / 0.13, 2));
      const ribBump = 1 + 0.18 * Math.exp(-Math.pow((t - 0.60) / 0.18, 2));
      bolsterDepth = 0.072 * waistDip * ribBump * (1 - 0.55 * smoothstep(0.76, 1.0, t));
      cupDepth = 0.016;
      shellThickness = 0.040;
    } else if (posture === 'formula') {
      // Sleek narrow Formula carbon monocoque with smooth continuous leg/rib containment & head cradle
      const shoulderFlare = 0.028 * Math.exp(-Math.pow((t - 0.66) / 0.14, 2));
      const headNarrow = 0.078 * smoothstep(0.74, 0.94, t);
      halfWidth = 0.212 + shoulderFlare - headNarrow;

      const baseWall = 0.068;
      const thighRise = 0.052 * Math.exp(-Math.pow((t - 0.16) / 0.18, 2));
      const ribRise = 0.065 * Math.exp(-Math.pow((t - 0.56) / 0.18, 2));
      const headTaper = 1 - 0.45 * smoothstep(0.78, 0.98, t);
      bolsterDepth = (baseWall + thighRise + ribRise) * headTaper;
      cupDepth = 0.024;
      shellThickness = 0.024;
    } else {
      // Authentic FIA GT3 composite racing bucket (Recaro Pole Position / Sparco Grid-Q)
      // Continuous organic silhouette: thigh cradle -> subtle waist -> wide shoulder wings -> sleek rounded headrest
      const baseWidth = 0.228;
      const shoulderWing = 0.042 * Math.exp(-Math.pow((t - 0.65) / 0.13, 2));
      const headrestNarrow = 0.092 * smoothstep(0.72, 0.92, t);
      halfWidth = baseWidth + shoulderWing - headrestNarrow;

      const baseWall = 0.062;
      const thighBolster = 0.042 * Math.exp(-Math.pow((t - 0.16) / 0.16, 2));
      const ribBolster = 0.064 * Math.exp(-Math.pow((t - 0.54) / 0.17, 2));
      const headTaper = 1 - 0.62 * smoothstep(0.72, 0.94, t);
      bolsterDepth = (baseWall + thighBolster + ribBolster) * headTaper;
      cupDepth = 0.022;
      shellThickness = 0.025;
    }

    stations.push({
      pos,
      tangent,
      normal,
      halfWidth,
      bolsterDepth,
      cupDepth,
      shellThickness,
    });
  }

  // 1. Continuous Lofted Seat Shell (Alcantara inner surface + glossy carbon outer shell)
  const { innerGeo, outerGeo, leftRimCurve, rightRimCurve } = buildLoftedBucketShell(stations, 26);

  const innerMesh = new THREE.Mesh(innerGeo, alcantaraMat);
  innerMesh.castShadow = false;
  innerMesh.receiveShadow = true;
  seatGroup.add(innerMesh);

  const outerMesh = new THREE.Mesh(outerGeo, shellMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  seatGroup.add(outerMesh);

  // 2. Smooth Pillowed Ergonomic Cushion Inserts
  // Front split-leg thigh cushion
  const thighCushion = new THREE.Mesh(
    buildContouredCushion(stations, 2, 14, 0.60, 0.022, true),
    cushionMat,
  );
  thighCushion.receiveShadow = true;
  seatGroup.add(thighCushion);

  // Pelvis & lumbar support cushion
  const lumbarCushion = new THREE.Mesh(
    buildContouredCushion(stations, 15, 29, 0.55, 0.020, false),
    cushionMat,
  );
  lumbarCushion.receiveShadow = true;
  seatGroup.add(lumbarCushion);

  // Mid & upper back cushion
  const upperBackEnd = posture === 'rally' ? 49 : 41;
  const upperCushion = new THREE.Mesh(
    buildContouredCushion(stations, 30, upperBackEnd, 0.52, 0.018, false),
    cushionMat,
  );
  upperCushion.receiveShadow = true;
  seatGroup.add(upperCushion);

  // Bucket headrest pillow insert (GT3 & Formula)
  if (posture !== 'rally') {
    const headCushion = new THREE.Mesh(
      buildContouredCushion(stations, 45, 52, 0.64, 0.022, false),
      cushionMat,
    );
    headCushion.receiveShadow = true;
    seatGroup.add(headCushion);
  }

  // 3. Single Unbroken Contrast Rim Piping flowing up left bolster, over top crown, down right bolster
  if (leftRimCurve.length >= 4 && rightRimCurve.length >= 4) {
    const topCrownPt = stations[stations.length - 1].pos.clone();
    const continuousRimPts = [
      ...leftRimCurve,
      topCrownPt,
      ...[...rightRimCurve].reverse(),
    ];
    const rimCurve = new THREE.CatmullRomCurve3(continuousRimPts, false, 'centripetal', 0.5);
    const pipeGeo = new THREE.TubeGeometry(rimCurve, 64, 0.004, 6, false);
    const pipeMesh = new THREE.Mesh(pipeGeo, pipingMat);
    seatGroup.add(pipeMesh);
  }

  // 4. Posture-Specific Realistic Hardware Details
  if (posture === 'rally') {
    // Classic twin brushed-chrome posts + smooth sculpted automotive headrest
    const topSt = stations[stations.length - 1];
    const headBase = topSt.pos.clone();
    const headDir = topSt.tangent.clone().normalize();
    const headPivot = new THREE.Group();
    headPivot.position.copy(headBase);
    headPivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), headDir);
    seatGroup.add(headPivot);

    for (const side of [-1, 1]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.13, 14), chromeMat);
      rod.position.set(side * 0.068, 0.055, 0);
      rod.castShadow = true;
      headPivot.add(rod);

      // Molded plastic rod collar at top of backrest
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.016, 14), grommetMat);
      collar.position.set(side * 0.068, 0.004, 0);
      headPivot.add(collar);
    }

    const headrest = new THREE.Mesh(createPillowedHeadrestGeometry(0.24, 0.18, 0.09), cushionMat);
    headrest.position.set(0, 0.17, -0.014);
    headrest.castShadow = true;
    headPivot.add(headrest);

    // Smooth side recliner handwheels
    const hingeSt = stations[18];
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.022, 20), grommetMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * (hingeSt.halfWidth + 0.012), hingeSt.pos.y, hingeSt.pos.z);
      seatGroup.add(wheel);
    }
  } else {
    // Smooth beveled 6-point FIA harness pass-through grommets through upper back shell
    const slotStationIdx = posture === 'formula' ? 40 : 41;
    const slotSt = stations[slotStationIdx];
    const grommetGeo = createHarnessGrommetGeometry(0.072, 0.030, slotSt.shellThickness + 0.012);

    for (const side of [-1, 1]) {
      const grommet = new THREE.Mesh(grommetGeo, grommetMat);
      grommet.position
        .copy(slotSt.pos)
        .addScaledVector(slotSt.normal, -slotSt.shellThickness * 0.5);
      grommet.position.x = side * 0.084;
      // Align grommet's +Z extrusion axis with seat surface normal
      grommet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), slotSt.normal.clone());
      seatGroup.add(grommet);

      // Subtle red FIA rim trim around harness slot (front inner & rear carbon face)
      const trimGeo = createHarnessGrommetGeometry(0.078, 0.036, 0.005);
      const frontTrim = new THREE.Mesh(trimGeo, pipingMat);
      frontTrim.position
        .copy(slotSt.pos)
        .addScaledVector(slotSt.normal, 0.004);
      frontTrim.position.x = side * 0.084;
      frontTrim.quaternion.copy(grommet.quaternion);
      seatGroup.add(frontTrim);

      const rearTrim = new THREE.Mesh(trimGeo, pipingMat);
      rearTrim.position
        .copy(slotSt.pos)
        .addScaledVector(slotSt.normal, -slotSt.shellThickness - 0.003);
      rearTrim.position.x = side * 0.084;
      rearTrim.quaternion.copy(grommet.quaternion);
      seatGroup.add(rearTrim);
    }
  }

  // Mark all cached geometries & materials as shared so scene disposal never destroys cached GPU assets
  seatGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.userData = { ...(obj.geometry.userData ?? {}), sharedAsset: true };
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m) m.userData = { ...(m.userData ?? {}), sharedAsset: true };
      });
    }
  });

  // Keep cache bounded (evict oldest Rally variants while keeping canonical GT3/Formula cached)
  if (cachedSeatTemplates.size >= 24) {
    const firstKey = cachedSeatTemplates.keys().next().value;
    if (firstKey && !firstKey.includes(':canonical:')) {
      cachedSeatTemplates.delete(firstKey);
    }
  }
  cachedSeatTemplates.set(cacheKey, seatGroup);
  return wrapRigidBucket(seatGroup.clone(true));
}
