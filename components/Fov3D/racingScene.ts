import * as THREE from 'three';
import {
  CarType,
  CockpitInstance,
  createFormulaCockpit,
  createGt3Cockpit,
  createStreetCockpit,
} from './cockpits';

export type { CarType };

export interface RacingGameWorld {
  scene: THREE.Scene;
  cubeCamera: THREE.CubeCamera;
  carBasisMatrix: THREE.Matrix3;
  setCarType: (carType: CarType) => void;
  update: (dt: number, isPlaying: boolean) => void;
  dispose: () => void;
}

/**
 * Creates a procedural asphalt + lane markings texture for the racetrack.
 */
function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base dark tarmac
  ctx.fillStyle = '#33363d';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 42 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle darker rubber racing line grooves
  const gradLeft = ctx.createLinearGradient(150, 0, 210, 0);
  gradLeft.addColorStop(0, 'rgba(18,20,24,0)');
  gradLeft.addColorStop(0.5, 'rgba(18,20,24,0.35)');
  gradLeft.addColorStop(1, 'rgba(18,20,24,0)');
  ctx.fillStyle = gradLeft;
  ctx.fillRect(150, 0, 60, 512);

  const gradRight = ctx.createLinearGradient(300, 0, 360, 0);
  gradRight.addColorStop(0, 'rgba(18,20,24,0)');
  gradRight.addColorStop(0.5, 'rgba(18,20,24,0.35)');
  gradRight.addColorStop(1, 'rgba(18,20,24,0)');
  ctx.fillStyle = gradRight;
  ctx.fillRect(300, 0, 60, 512);

  // White track edge lines
  ctx.fillStyle = '#e8ecf0';
  ctx.fillRect(28, 0, 12, 512);
  ctx.fillRect(472, 0, 12, 512);

  // Red & white FIA kerbs along outer strips
  const stripCount = 8;
  const stripH = 512 / stripCount;
  for (let i = 0; i < stripCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d93025' : '#f4f6f8';
    ctx.fillRect(0, i * stripH, 26, stripH);
    ctx.fillRect(486, i * stripH, 26, stripH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates a bright sunny racetrack sky gradient dome.
 */
function createSkyDome(): THREE.Mesh {
  const skyGeo = new THREE.SphereGeometry(500, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2d74d6) },
      horizonColor: { value: new THREE.Color(0xbce0fd) },
      groundColor: { value: new THREE.Color(0x6c8c58) },
      sunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 groundColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(horizonColor, groundColor, clamp(-h * 4.0, 0.0, 1.0));
        float sunDot = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.95, 0.82) * pow(sunDot, 220.0) * 1.4;
        col += vec3(1.0, 0.92, 0.75) * pow(sunDot, 16.0) * 0.18;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}

/**
 * Builds a closed-circuit ribbon mesh along a CatmullRomCurve3.
 */
function createTrackRibbon(
  curve: THREE.CatmullRomCurve3,
  width: number,
  segments: number,
  yOffset: number,
  uvRepeatY: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t % 1, pt);
    curve.getTangentAt(t % 1, tangent).normalize();
    right.crossVectors(tangent, up).normalize();

    const halfW = width / 2;
    const lx = pt.x - right.x * halfW;
    const ly = pt.y + yOffset;
    const lz = pt.z - right.z * halfW;

    const rx = pt.x + right.x * halfW;
    const ry = pt.y + yOffset;
    const rz = pt.z + right.z * halfW;

    positions.push(lx, ly, lz, rx, ry, rz);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, t * uvRepeatY, 1, t * uvRepeatY);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds barrier walls along both sides of the circuit.
 */
function createBarrierWall(
  curve: THREE.CatmullRomCurve3,
  offsetFromCenter: number,
  height: number,
  segments: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const sideSign = Math.sign(offsetFromCenter);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t % 1, pt);
    curve.getTangentAt(t % 1, tangent).normalize();
    right.crossVectors(tangent, up).normalize();

    const bx = pt.x + right.x * offsetFromCenter;
    const by = pt.y;
    const bz = pt.z + right.z * offsetFromCenter;

    positions.push(bx, by, bz, bx, by + height, bz);
    // Inward-facing normal toward the track
    normals.push(-right.x * sideSign, 0, -right.z * sideSign, -right.x * sideSign, 0, -right.z * sideSign);

    if (i < segments) {
      const base = i * 2;
      if (sideSign > 0) {
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      } else {
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a sleek GT rival race car to drive ahead of the player on the circuit.
 */
function createRivalCar(): THREE.Group {
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.25, metalness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.5, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x142030, roughness: 0.1, metalness: 0.85 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });

  // Lower chassis
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.54, 4.35), bodyMat);
  lower.position.set(0, 0.44, 0);
  car.add(lower);

  // Cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 2.05), glassMat);
  cabin.position.set(0, 0.9, 0.15);
  car.add(cabin);

  // Roof cap
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 1.45), bodyMat);
  roof.position.set(0, 1.15, 0.2);
  car.add(roof);

  // Rear GT wing
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 0.34), darkMat);
  wing.position.set(0, 1.06, 2.0);
  car.add(wing);

  for (const sx of [-0.55, 0.55]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.18), darkMat);
    strut.position.set(sx, 0.86, 1.98);
    car.add(strut);
  }

  // Rear diffuser
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.18), darkMat);
  diffuser.position.set(0, 0.25, 2.15);
  car.add(diffuser);

  // Tail light bar
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.09, 0.04), tailMat);
  tail.position.set(0, 0.61, 2.18);
  car.add(tail);

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.28, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-0.92, -1.35],
    [0.92, -1.35],
    [-0.92, 1.32],
    [0.92, 1.32],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.position.set(wx, 0.33, wz);
    car.add(wheel);
  }

  return car;
}

/**
 * Builds the entire 3D Racing Game world rendered into a CubeCamera at the virtual driver's eyes.
 */
export function createRacingGameWorld(cubeRenderTarget: THREE.WebGLCubeRenderTarget): RacingGameWorld {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbce0fd, 120, 420);

  // Sky & Lighting
  scene.add(createSkyDome());

  const hemiLight = new THREE.HemisphereLight(0xcbe8ff, 0x4f6b3a, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.0);
  sunLight.position.set(80, 120, -100);
  scene.add(sunLight);

  // Subtle interior cockpit fill light so steering wheel & dash gauges read clearly
  const cockpitFill = new THREE.PointLight(0xdbeafe, 0.8, 3.5);

  // Ground meadow plane
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x5d8446, roughness: 0.95 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);

  // Closed racing circuit spline (sweeping fast corners & chicanes, ~750m loop)
  const trackPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -90),
    new THREE.Vector3(24, 0.6, -165),
    new THREE.Vector3(95, 1.8, -205),
    new THREE.Vector3(175, 1.2, -170),
    new THREE.Vector3(205, 0.2, -95),
    new THREE.Vector3(165, 0.0, -20),
    new THREE.Vector3(195, 0.8, 55),
    new THREE.Vector3(155, 1.0, 125),
    new THREE.Vector3(65, 0.4, 130),
    new THREE.Vector3(5, 0.0, 80),
  ];
  const trackCurve = new THREE.CatmullRomCurve3(trackPoints, true, 'catmullrom', 0.5);
  const trackWidth = 14.5;

  // Gravel runoff strips
  const gravelMat = new THREE.MeshStandardMaterial({ color: 0xb9b19e, roughness: 0.95 });
  const gravelMesh = new THREE.Mesh(createTrackRibbon(trackCurve, trackWidth + 10, 260, 0.02, 40), gravelMat);
  scene.add(gravelMesh);

  // Tarmac track with curbs & white lines
  const asphaltTex = createAsphaltTexture();
  const trackMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.78, metalness: 0.05 });
  const trackMesh = new THREE.Mesh(createTrackRibbon(trackCurve, trackWidth, 320, 0.06, 95), trackMat);
  scene.add(trackMesh);

  // Guardrails / track barriers
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0xd9dee5,
    roughness: 0.55,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const leftBarrier = new THREE.Mesh(createBarrierWall(trackCurve, -(trackWidth / 2 + 4.5), 1.15, 240), barrierMat);
  const rightBarrier = new THREE.Mesh(createBarrierWall(trackCurve, trackWidth / 2 + 4.5, 1.15, 240), barrierMat);
  scene.add(leftBarrier, rightBarrier);

  // Overhead Start/Finish Gantry Bridges & Braking Distance Boards
  const gantryMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
  const gantryBannerMat = new THREE.MeshStandardMaterial({ color: 0x1677ff, roughness: 0.4 });
  const addGantryAt = (t: number) => {
    const pt = trackCurve.getPointAt(t);
    const tan = trackCurve.getTangentAt(t).normalize();
    const g = new THREE.Group();
    g.position.copy(pt);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(tan.x, 0, tan.z).normalize());

    const span = trackWidth + 6;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span, 1.4, 1.2), gantryBannerMat);
    beam.position.set(0, 6.2, 0);
    g.add(beam);

    for (const sx of [-span / 2, span / 2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 6.8, 0.9), gantryMat);
      leg.position.set(sx, 3.4, 0);
      g.add(leg);
    }
    scene.add(g);
  };
  addGantryAt(0.06);
  addGantryAt(0.52);

  // Trackside red/white brake marker boards & trees for rich peripheral speed cues!
  const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const treeCrownMat = new THREE.MeshStandardMaterial({ color: 0x2f6b36, roughness: 0.85 });
  const treeCrownAltMat = new THREE.MeshStandardMaterial({ color: 0x3f7d41, roughness: 0.85 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
  const standMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
  const roofStandMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });

  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 72; i++) {
    const t = i / 72;
    const pt = trackCurve.getPointAt(t);
    const tan = trackCurve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tan, up).normalize();

    // Alternating trees on both sides
    for (const side of [-1, 1]) {
      const dist = trackWidth / 2 + 12 + ((i * 7 + (side > 0 ? 5 : 0)) % 18);
      const tx = pt.x + right.x * side * dist;
      const tz = pt.z + right.z * side * dist;
      const scale = 0.8 + ((i * 13) % 7) * 0.14;

      const tree = new THREE.Group();
      tree.position.set(tx, pt.y, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.45 * scale, 3.2 * scale, 6), treeTrunkMat);
      trunk.position.y = 1.6 * scale;
      tree.add(trunk);

      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(2.4 * scale, 6.2 * scale, 7),
        i % 2 === 0 ? treeCrownMat : treeCrownAltMat,
      );
      crown.position.y = 5.4 * scale;
      tree.add(crown);
      scene.add(tree);
    }

    // Trackside distance / marshal boards every few segments
    if (i % 6 === 0) {
      const side = i % 12 === 0 ? -1 : 1;
      const boardDist = trackWidth / 2 + 3.8;
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.12), i % 18 === 0 ? boardMat : postMat);
      board.position.set(pt.x + right.x * side * boardDist, pt.y + 1.4, pt.z + right.z * side * boardDist);
      board.lookAt(pt.x - tan.x * 10, pt.y + 1.4, pt.z - tan.z * 10);
      scene.add(board);
    }
  }

  // Trackside grandstand near start/finish straight
  const standGroup = new THREE.Group();
  const standPt = trackCurve.getPointAt(0.03);
  standGroup.position.set(standPt.x - 19, 0, standPt.z);
  const tiers = new THREE.Mesh(new THREE.BoxGeometry(9, 6.5, 42), standMat);
  tiers.position.set(0, 3.25, 0);
  standGroup.add(tiers);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(11, 0.5, 44), roofStandMat);
  canopy.position.set(1.2, 8.2, 0);
  standGroup.add(canopy);
  scene.add(standGroup);

  // Distant rolling hills silhouette on horizon
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x4c7450, roughness: 0.95 });
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const dist = 290 + (i % 3) * 45;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(75 + (i % 4) * 20, 32 + (i % 5) * 14, 7), hillMat);
    hill.position.set(Math.cos(angle) * dist + 90, 12, Math.sin(angle) * dist - 30);
    scene.add(hill);
  }

  // Rival GT car ahead on track
  const rivalCar = createRivalCar();
  scene.add(rivalCar);

  // Player car container hosting all 3 switchable cockpits (Street / GT3 / Formula)
  const playerCarRoot = new THREE.Group();
  playerCarRoot.add(cockpitFill);
  cockpitFill.position.set(0.12, 0.14, -0.35);
  scene.add(playerCarRoot);

  const cockpits: Record<CarType, CockpitInstance> = {
    street: createStreetCockpit(),
    gt3: createGt3Cockpit(),
    formula: createFormulaCockpit(),
  };

  let activeCarType: CarType = 'gt3';
  (Object.keys(cockpits) as CarType[]).forEach((key) => {
    cockpits[key].group.visible = key === activeCarType;
    playerCarRoot.add(cockpits[key].group);
  });

  const cubeCamera = new THREE.CubeCamera(0.08, 600, cubeRenderTarget);
  scene.add(cubeCamera);

  // Animation state
  let progress = 0.015; // Start right on the main straight approaching the gantry & corner 1!
  const carBasisMatrix = new THREE.Matrix3();
  const carPos = new THREE.Vector3();
  const carTangent = new THREE.Vector3();
  const carTangentAhead = new THREE.Vector3();
  const carRight = new THREE.Vector3();
  const carQuat = new THREE.Quaternion();
  const carMat4 = new THREE.Matrix4();
  const lookTarget = new THREE.Vector3();

  const rivalPos = new THREE.Vector3();
  const rivalTan = new THREE.Vector3();

  const positionCarAt = (t: number, dt: number, isPlaying: boolean) => {
    const activeCockpit = cockpits[activeCarType];

    trackCurve.getPointAt(t % 1, carPos);
    trackCurve.getTangentAt(t % 1, carTangent).normalize();
    trackCurve.getTangentAt((t + 0.015) % 1, carTangentAhead).normalize();

    carRight.crossVectors(carTangent, up).normalize();

    // Dynamic seated eye height above tarmac: Street (1.12m) > GT3 (0.94m) > Formula (0.72m)
    carPos.y += activeCockpit.eyeHeightAboveTrack;
    carPos.addScaledVector(carRight, -1.2);

    // Orient cockpit so its local -Z points along carTangent
    lookTarget.copy(carPos).add(carTangent);
    carMat4.lookAt(carPos, lookTarget, up);
    carQuat.setFromRotationMatrix(carMat4);

    playerCarRoot.position.copy(carPos);
    playerCarRoot.quaternion.copy(carQuat);

    // Position CubeCamera right at the driver's virtual eyes (exact origin of playerCarRoot)
    cubeCamera.position.copy(carPos);

    // Extract 3x3 rotation matrix mapping driver-local ray -> gameScene world ray
    carBasisMatrix.setFromMatrix4(carMat4);

    // Steering wheel rotation & speed telemetry respond to upcoming corner curvature
    const crossY = carTangent.x * carTangentAhead.z - carTangent.z * carTangentAhead.x;
    const steerRad = THREE.MathUtils.clamp(-crossY * 6.5, -0.75, 0.75);
    const cornerFactor = THREE.MathUtils.clamp(Math.abs(crossY) * 8, 0, 1);
    const speed = 205 - cornerFactor * 68;
    const gear = speed > 185 ? 5 : speed > 150 ? 4 : 3;
    const rpmNorm = 0.55 + ((speed % 42) / 42) * 0.4;

    activeCockpit.update(dt, steerRad, speed, rpmNorm, gear, isPlaying);

    // Position rival GT car ~22m ahead on the circuit
    const rivalT = (t + 0.032) % 1;
    trackCurve.getPointAt(rivalT, rivalPos);
    trackCurve.getTangentAt(rivalT, rivalTan).normalize();
    const rivalRight = new THREE.Vector3().crossVectors(rivalTan, up).normalize();
    rivalPos.addScaledVector(rivalRight, 1.5);
    rivalPos.y += 0.06;
    rivalCar.position.copy(rivalPos);
    const rMat = new THREE.Matrix4().lookAt(rivalPos, rivalPos.clone().add(rivalTan), up);
    rivalCar.quaternion.setFromRotationMatrix(rMat);
  };

  // Initial placement
  positionCarAt(progress, 0, false);

  const setCarType = (carType: CarType) => {
    activeCarType = carType;
    (Object.keys(cockpits) as CarType[]).forEach((key) => {
      cockpits[key].group.visible = key === carType;
    });
    positionCarAt(progress, 0, false);
  };

  const update = (dt: number, isPlaying: boolean) => {
    if (isPlaying) {
      // Formula drives noticeably faster around the circuit!
      const speedMult = activeCarType === 'formula' ? 0.052 : activeCarType === 'gt3' ? 0.044 : 0.036;
      progress = (progress + dt * speedMult) % 1;
    }

    positionCarAt(progress, dt, isPlaying);
  };

  const dispose = () => {
    (Object.keys(cockpits) as CarType[]).forEach((key) => cockpits[key].dispose());
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    asphaltTex.dispose();
  };

  return {
    scene,
    cubeCamera,
    carBasisMatrix,
    setCarType,
    update,
    dispose,
  };
}
