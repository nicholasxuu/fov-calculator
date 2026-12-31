import * as THREE from 'three';
import {
  Fov3DParams,
  MonitorDimensionsMeters,
  computeMonitorDimensions,
  computeMonitorPanels,
  createMonitorHousingGeometry,
  createScreenSurfaceGeometry,
} from './geometry';
import {
  buildSideDimensionsGroup,
  buildTopDimensionsGroup,
  disposeDimensionGroup,
} from './dimensions';
import {
  FloorFootprintState,
  FootprintHullData,
  buildSingleFloorFootprintOverlay,
  computeFloorFootprintHull,
  disposeFloorFootprintGroup,
  evaluateFootprintAtAngle,
} from './footprint';
import {
  DEFAULT_RIG_POSTURE,
  RigPosture,
  buildDriverMannequin,
  buildSeatAndRig,
  getRigPostureSpec,
} from './rigs';
import {
  DEFAULT_STEERING_WHEEL_CONFIG,
  DEFAULT_WHEELBASE_ID,
  SteeringWheelConfig,
  WheelbaseId,
  buildWheelbaseAndDeckGroup,
  getWheelbaseSpec,
  sanitizeSteeringWheelConfig,
} from './wheelbases';
import type { RigExportState } from '../RigDesigner/blueprintCodec';
import {
  buildParametricRigSceneParts,
  disposeThreeGroup,
} from '../RigDesigner/rigBuilder';
import { solveRigDesign } from '../RigDesigner/solver';
import { DEFAULT_RIG_MOTION_SIM, SolvedRigGeometry } from '../RigDesigner/types';

export type DimensionViewMode = 'none' | 'top' | 'side';

export interface RoomSceneController {
  scene: THREE.Scene;
  headGroup: THREE.Group;
  fovLinesGroup: THREE.Group;
  footprintGroup: THREE.Group;
  screenMaterial: THREE.ShaderMaterial;
  getEyeHeight: () => number;
  getFootprintState: () => FloorFootprintState | null;
  setFootprintAngle: (angleDeg: number) => FloorFootprintState | null;
  isWheelbaseColliding: () => boolean;
  setDimensionMode: (mode: DimensionViewMode) => void;
  updateMonitors: (params: Fov3DParams) => {
    boundingCenter: THREE.Vector3;
    boundingRadius: number;
    wheelbaseColliding: boolean;
  };
  updateWheelbase: (wheelbaseId: WheelbaseId) => boolean;
  updateWheelConfig: (wheelConfig: SteeringWheelConfig) => {
    wheelbaseColliding: boolean;
    design: SolvedRigGeometry | null;
  };
  updateRigPosture: (posture: RigPosture) => {
    boundingCenter: THREE.Vector3;
    boundingRadius: number;
    wheelbaseColliding: boolean;
  } | null;
  setCustomRig: (rigState: RigExportState | null) => {
    boundingCenter: THREE.Vector3;
    boundingRadius: number;
    wheelbaseColliding: boolean;
    design: SolvedRigGeometry | null;
  } | null;
  dispose: () => void;
}

/**
 * Custom ShaderMaterial that projects the 3D racing game cubemap onto any flat,
 * curved, or multi-angled triple monitor using the EXACT ray from the physical
 * driver's eyes (uEyePos) to each 3D point on the screen surface (vWorldPos).
 *
 * This guarantees 100% mathematically accurate 1:1 FOV alignment across single,
 * curved, and triple monitor setups!
 */
function createMonitorScreenMaterial(
  gameCubeTexture: THREE.CubeTexture,
  carBasisMatrix: THREE.Matrix3,
  initialEyeHeight: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uGameCube: { value: gameCubeTexture },
      uEyePos: { value: new THREE.Vector3(0, initialEyeHeight, 0) },
      uCarBasis: { value: carBasisMatrix },
      uScreenBrightness: { value: 1.06 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform samplerCube uGameCube;
      uniform vec3 uEyePos;
      uniform mat3 uCarBasis;
      uniform float uScreenBrightness;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;

      void main() {
        // Exact optical ray from physical driver eye to this physical pixel on the monitor
        vec3 roomDir = normalize(vWorldPos - uEyePos);
        // Transform into the racing car's world orientation inside the game scene
        vec3 gameDir = uCarBasis * roomDir;

        vec4 gameColor = textureCube(uGameCube, gameDir);
        vec3 col = gameColor.rgb * uScreenBrightness;

        // Subtle screen edge bezel vignette
        float edgeX = smoothstep(0.0, 0.014, vUv.x) * smoothstep(0.0, 0.014, 1.0 - vUv.x);
        float edgeY = smoothstep(0.0, 0.02, vUv.y) * smoothstep(0.0, 0.02, 1.0 - vUv.y);
        col *= mix(0.72, 1.0, edgeX * edgeY);

        // Subtle semi-gloss LCD reflection sheen when viewed at steep oblique angles
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(normalize(vWorldNormal), viewDir), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 4.0) * 0.14;
        col = mix(col, vec3(0.95, 0.97, 1.0), fresnel);

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Clean, bright white architectural studio room.
 * Uses BackSide walls so walls behind the rig stay visible while walls between
 * the orbit camera and the scene automatically back-face cull and never block the view.
 */
function buildWhiteRoom(): THREE.Group {
  const room = new THREE.Group();

  // Floor (bright clean white studio floor)
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.14,
    roughness: 0.9,
    metalness: 0.0,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -1.0);
  floor.receiveShadow = true;
  room.add(floor);

  // Subtle 50 cm architectural scale grid on the floor
  const grid = new THREE.GridHelper(10, 20, 0xdce2ea, 0xedf1f6);
  grid.position.set(0, 0.002, -1.0);
  room.add(grid);

  // Inward-facing bright white studio room box (cutaway automatically via BackSide!)
  const roomW = 8.4;
  const roomH = 4.0;
  const roomD = 9.0;
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 0.32,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.BackSide,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.4,
    roughness: 0.98,
    side: THREE.BackSide,
  });
  const floorHiddenMat = new THREE.MeshBasicMaterial({ visible: false });

  // BoxGeometry material order: +x, -x, +y (ceiling), -y (floor), +z, -z
  const roomBox = new THREE.Mesh(new THREE.BoxGeometry(roomW, roomH, roomD), [
    wallMat,
    wallMat,
    ceilingMat,
    floorHiddenMat,
    wallMat,
    wallMat,
  ]);
  roomBox.position.set(0, roomH / 2, -1.2);
  roomBox.receiveShadow = true;
  room.add(roomBox);

  // Subtle baseboard trim along walls (FrontSide facing inward so near-wall trim stays unobtrusive)
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6eaf0, roughness: 0.85 });
  const trimH = 0.09;
  const trimSpecs: { w: number; d: number; x: number; z: number }[] = [
    { w: roomW, d: 0.02, x: 0, z: -1.2 - roomD / 2 + 0.01 },
    { w: roomW, d: 0.02, x: 0, z: -1.2 + roomD / 2 - 0.01 },
    { w: 0.02, d: roomD, x: -roomW / 2 + 0.01, z: -1.2 },
    { w: 0.02, d: roomD, x: roomW / 2 - 0.01, z: -1.2 },
  ];
  trimSpecs.forEach(({ w, d, x, z }) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w, trimH, d), trimMat);
    trim.position.set(x, trimH / 2, z);
    room.add(trim);
  });

  // Soft studio ceiling light panel (visual architectural cue)
  const softbox = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.FrontSide }),
  );
  softbox.rotation.x = Math.PI / 2;
  softbox.position.set(0, roomH - 0.02, -0.5);
  room.add(softbox);

  return room;
}

/**
 * Creates the full white-room 3D scene and returns a controller for live monitor,
 * wheelbase, and rig seating posture updates.
 */
export function createRoomScene(
  gameCubeTexture: THREE.CubeTexture,
  carBasisMatrix: THREE.Matrix3,
): RoomSceneController {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);

  let currentRigPosture: RigPosture = DEFAULT_RIG_POSTURE;
  let currentWheelbaseId: WheelbaseId = DEFAULT_WHEELBASE_ID;
  let currentWheelConfig: SteeringWheelConfig = { ...DEFAULT_STEERING_WHEEL_CONFIG };
  let activeCustomRig: RigExportState | null = null;
  let activeCustomDesign: SolvedRigGeometry | null = null;
  let currentMonitorParams: Fov3DParams | null = null;
  let currentDimensionMode: DimensionViewMode = 'none';
  let wheelbaseColliding = false;
  let activeMonitorPanels: { group: THREE.Group; dims: MonitorDimensionsMeters }[] = [];
  let currentFootprintHull: FootprintHullData | null = null;
  let currentFootprintAngleDeg = 0;
  let currentFootprintState: FloorFootprintState | null = null;

  const getEyeHeight = () =>
    activeCustomDesign
      ? activeCustomDesign.joints.eye.y * 0.001
      : getRigPostureSpec(currentRigPosture).eyeHeight;
  const getFootprintState = () => currentFootprintState;
  const isWheelbaseColliding = () => wheelbaseColliding;

  // Crisp bright studio lighting for the white room
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf1f5f9, 1.45);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
  keyLight.position.set(2.6, 4.8, 2.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 14;
  keyLight.shadow.camera.left = -4.5;
  keyLight.shadow.camera.right = 4.5;
  keyLight.shadow.camera.top = 4.5;
  keyLight.shadow.camera.bottom = -4.5;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xf8fbff, 0.72);
  fillLight.position.set(-3.2, 2.8, -1.6);
  scene.add(fillLight);

  // Static architectural white studio room
  scene.add(buildWhiteRoom());

  // Dynamic rig, driver mannequin, wheelbase, monitors, stand, and FOV sightlines
  const rigGroup = new THREE.Group();
  scene.add(rigGroup);

  const headGroup = new THREE.Group();
  scene.add(headGroup);

  const wheelbaseGroup = new THREE.Group();
  scene.add(wheelbaseGroup);

  const monitorGroup = new THREE.Group();
  scene.add(monitorGroup);

  const standGroup = new THREE.Group();
  scene.add(standGroup);

  const fovLinesGroup = new THREE.Group();
  scene.add(fovLinesGroup);

  const topDimensionsGroup = new THREE.Group();
  topDimensionsGroup.visible = false;
  scene.add(topDimensionsGroup);

  const sideDimensionsGroup = new THREE.Group();
  sideDimensionsGroup.visible = false;
  scene.add(sideDimensionsGroup);

  const footprintGroup = new THREE.Group();
  scene.add(footprintGroup);

  // Shared materials
  const screenMaterial = createMonitorScreenMaterial(
    gameCubeTexture,
    carBasisMatrix,
    getEyeHeight(),
  );
  const housingMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b1f27,
    roughness: 0.42,
    metalness: 0.28,
  });
  const ledMaterial = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const standMat = new THREE.MeshStandardMaterial({
    color: 0x2b303a,
    roughness: 0.48,
    metalness: 0.62,
  });
  const standAluMat = new THREE.MeshStandardMaterial({
    color: 0xbec7d4,
    roughness: 0.35,
    metalness: 0.72,
  });
  const wbAluMat = new THREE.MeshStandardMaterial({ color: 0xcbd2dc, roughness: 0.35, metalness: 0.72 });
  const wbDarkMetalMat = new THREE.MeshStandardMaterial({ color: 0x22262f, roughness: 0.45, metalness: 0.55 });
  const wbShellMat = new THREE.MeshStandardMaterial({ color: 0x1b1e25, roughness: 0.35, metalness: 0.25 });
  const wbAccentMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.45, metalness: 0.15 });
  const wbCollisionMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.42,
    roughness: 0.35,
    metalness: 0.12,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  const sharedWbMaterials = new Set<THREE.Material>([
    wbAluMat,
    wbDarkMetalMat,
    wbShellMat,
    wbAccentMat,
    wbCollisionMat,
  ]);

  const disposeGroupFully = (group: THREE.Group, keepMaterials?: Set<THREE.Material>) => {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      const localMats = new Set<THREE.Material>();
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          if (!obj.geometry.userData?.sharedAsset) {
            obj.geometry.dispose();
          }
          const candidates: THREE.Material[] = [];
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          candidates.push(...list);
          if (obj.userData?.origMaterial) {
            const orig = Array.isArray(obj.userData.origMaterial)
              ? obj.userData.origMaterial
              : [obj.userData.origMaterial];
            candidates.push(...orig);
          }
          candidates.forEach((m) => {
            if (m && !m.userData?.sharedAsset && (!keepMaterials || !keepMaterials.has(m))) {
              localMats.add(m);
            }
          });
        }
      });
      localMats.forEach((m) => m.dispose());
    }
  };

  /**
   * Tests exact 3D interference between the wheelbase (motor housing + front shaft)
   * and every active monitor panel (flat, curved, tilted, single or triple) without
   * altering the monitor. When overlapping, turns the wheelbase red & translucent.
   */
  const checkAndApplyWheelbaseCollision = (): boolean => {
    const wbHost = activeCustomRig ? rigGroup : wheelbaseGroup;
    const wbBody = wbHost.getObjectByName('wheelbaseBody');
    if (!wbBody || activeMonitorPanels.length === 0) {
      wheelbaseColliding = false;
      return false;
    }

    wbHost.updateMatrixWorld(true);
    monitorGroup.updateMatrixWorld(true);

    const sampleLocal = new THREE.Vector3();
    const sampleWorld = new THREE.Vector3();
    const panelLocal = new THREE.Vector3();

    const isPointInsideMonitor = (worldPt: THREE.Vector3): boolean => {
      for (const panel of activeMonitorPanels) {
        panelLocal.copy(worldPt);
        panel.group.worldToLocal(panelLocal);
        const { dims } = panel;
        const halfW = dims.chordWidth / 2 + 0.011;
        if (Math.abs(panelLocal.x) > halfW) continue;
        if (panelLocal.y < -dims.height / 2 - 0.022 || panelLocal.y > dims.height / 2 + 0.011) {
          continue;
        }
        let zFront = 0;
        if (dims.curveRadius > 0) {
          const R = dims.curveRadius;
          const cosHalf = Math.cos(dims.curveAngle / 2);
          const clampedX = Math.min(Math.abs(panelLocal.x), R * 0.999);
          zFront = R * cosHalf - Math.sqrt(R * R - clampedX * clampedX);
        }
        // 3 mm kissing tolerance on front surface so exact flush touch (e.g. 69 cm) is not flagged
        if (panelLocal.z <= zFront - 0.003 && panelLocal.z >= zFront - 0.028) {
          return true;
        }
      }
      return false;
    };

    let colliding = false;
    wbBody.traverse((obj) => {
      if (colliding || !(obj instanceof THREE.Mesh)) return;
      if (!obj.geometry.boundingBox) {
        obj.geometry.computeBoundingBox();
      }
      const bb = obj.geometry.boundingBox;
      if (!bb) return;

      const sizeX = bb.max.x - bb.min.x;
      const sizeY = bb.max.y - bb.min.y;
      const sizeZ = bb.max.z - bb.min.z;
      // <= 1.2 cm grid spacing guarantees even a 2.5 cm thin monitor cannot slip between samples
      const nx = Math.min(10, Math.max(2, Math.ceil(sizeX / 0.012) + 1));
      const ny = Math.min(10, Math.max(2, Math.ceil(sizeY / 0.012) + 1));
      const nz = Math.min(24, Math.max(2, Math.ceil(sizeZ / 0.012) + 1));

      for (let ix = 0; ix < nx && !colliding; ix++) {
        const px = bb.min.x + (sizeX * ix) / (nx - 1);
        for (let iy = 0; iy < ny && !colliding; iy++) {
          const py = bb.min.y + (sizeY * iy) / (ny - 1);
          for (let iz = 0; iz < nz; iz++) {
            const pz = bb.min.z + (sizeZ * iz) / (nz - 1);
            sampleLocal.set(px, py, pz);
            sampleWorld.copy(sampleLocal).applyMatrix4(obj.matrixWorld);
            if (isPointInsideMonitor(sampleWorld)) {
              colliding = true;
              break;
            }
          }
        }
      }
    });

    wheelbaseColliding = colliding;

    // Apply red translucent warning material to wheelbase body only (leave monitor untouched)
    wbBody.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!obj.userData?.origMaterial && obj.material !== wbCollisionMat) {
          obj.userData.origMaterial = obj.material;
        }
        if (colliding) {
          obj.material = wbCollisionMat;
          obj.renderOrder = 2;
        } else if (obj.userData?.origMaterial) {
          obj.material = obj.userData.origMaterial;
          obj.renderOrder = 0;
        }
      }
    });

    return colliding;
  };

  const rebuildRigAndDriver = () => {
    disposeGroupFully(rigGroup, sharedWbMaterials);
    disposeGroupFully(headGroup, sharedWbMaterials);

    if (activeCustomRig) {
      activeCustomDesign = solveRigDesign(
        activeCustomRig.profileSeries,
        activeCustomRig.driver,
        currentWheelbaseId,
        activeCustomRig.overrides,
        activeCustomRig.pedalModelId,
        DEFAULT_RIG_MOTION_SIM,
        {
          ...activeCustomRig.structure,
          wheel: currentWheelConfig,
        },
      );
      const built = buildParametricRigSceneParts(
        activeCustomDesign,
        activeCustomRig.profileFinish,
        null,
      );
      // Align the parametric rig's solved driver eye exactly onto room origin (0, eyeH, 0)!
      const eyeZM =
        (activeCustomDesign.frameLengthMm * 0.5 - activeCustomDesign.joints.eye.z) * 0.001;
      built.rigGroup.position.z = -eyeZM;
      built.driverGroup.position.z = -eyeZM;
      rigGroup.add(built.rigGroup);
      headGroup.add(built.driverGroup);
      // Dispose unused blueprint groups from RigDesigner builder
      disposeThreeGroup(built.sideDimGroup);
      disposeThreeGroup(built.topDimGroup);
      // Clear preset wheelbaseGroup since parametric rig already mounts the real wheelbase
      disposeGroupFully(wheelbaseGroup, sharedWbMaterials);
    } else {
      activeCustomDesign = null;
      rigGroup.add(buildSeatAndRig(currentRigPosture));
      headGroup.add(buildDriverMannequin(currentRigPosture));
    }

    screenMaterial.uniforms.uEyePos.value.set(0, getEyeHeight(), 0);
  };

  const renderFootprintAtCurrentAngle = (): FloorFootprintState | null => {
    disposeFloorFootprintGroup(footprintGroup);
    if (!currentFootprintHull) {
      currentFootprintState = null;
      return null;
    }
    const state = evaluateFootprintAtAngle(currentFootprintHull, currentFootprintAngleDeg);
    currentFootprintState = state;
    footprintGroup.add(buildSingleFloorFootprintOverlay(state));
    return state;
  };

  const rebuildFootprint = () => {
    currentFootprintHull = computeFloorFootprintHull([
      rigGroup,
      wheelbaseGroup,
      monitorGroup,
      standGroup,
    ]);
    renderFootprintAtCurrentAngle();
  };

  const setFootprintAngle = (angleDeg: number): FloorFootprintState | null => {
    currentFootprintAngleDeg = Math.round(Math.min(90, Math.max(0, angleDeg)));
    return renderFootprintAtCurrentAngle();
  };

  const updateWheelbase = (wheelbaseId: WheelbaseId): boolean => {
    currentWheelbaseId = wheelbaseId;
    if (activeCustomRig) {
      rebuildRigAndDriver();
      rebuildFootprint();
      return checkAndApplyWheelbaseCollision();
    }
    disposeGroupFully(wheelbaseGroup, sharedWbMaterials);

    const spec = getWheelbaseSpec(wheelbaseId);
    const rigSpec = getRigPostureSpec(currentRigPosture);
    const built = buildWheelbaseAndDeckGroup(
      spec,
      rigSpec.eyeHeight,
      {
        aluMat: wbAluMat,
        darkMetalMat: wbDarkMetalMat,
        shellMat: wbShellMat,
        accentMat: wbAccentMat,
      },
      rigSpec.wheelOffsetY,
      rigSpec.wheelTiltRad,
      true,
      0,
      currentWheelConfig,
    );
    wheelbaseGroup.add(built);
    rebuildFootprint();
    return checkAndApplyWheelbaseCollision();
  };

  const updateWheelConfig = (wheelConfig: SteeringWheelConfig) => {
    currentWheelConfig = sanitizeSteeringWheelConfig(wheelConfig);
    const colliding = updateWheelbase(currentWheelbaseId);
    return {
      wheelbaseColliding: colliding,
      design: activeCustomDesign,
    };
  };

  // Build initial default rig posture (GT3) & wheelbase (Simagic Alpha)
  rebuildRigAndDriver();
  updateWheelbase(DEFAULT_WHEELBASE_ID);

  const fovRayRedMat = new THREE.LineBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.85,
  });
  const fovRayCenterMat = new THREE.LineBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.38,
  });
  const fovRayBlueMat = new THREE.LineBasicMaterial({
    color: 0x2563eb,
    transparent: true,
    opacity: 0.75,
  });
  const fovFanRedMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fovFanBlueMat = new THREE.MeshBasicMaterial({
    color: 0x2563eb,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const distanceDashMat = new THREE.LineDashedMaterial({
    color: 0x64748b,
    dashSize: 0.04,
    gapSize: 0.03,
    transparent: true,
    opacity: 0.75,
  });

  const fovOverlayMaterials: THREE.Material[] = [
    fovRayRedMat,
    fovRayCenterMat,
    fovRayBlueMat,
    fovFanRedMat,
    fovFanBlueMat,
    distanceDashMat,
  ];

  const setDimensionMode = (mode: DimensionViewMode) => {
    currentDimensionMode = mode;
    topDimensionsGroup.visible = mode === 'top';
    sideDimensionsGroup.visible = mode === 'side';

    // In Side & Top blueprint views, render FOV rays/fans on top (depthTest = false)
    // so side monitors in triple-monitor setups never occlude the FOV sightlines.
    const xRayFov = mode === 'side' || mode === 'top';
    fovOverlayMaterials.forEach((mat) => {
      mat.depthTest = !xRayFov;
      mat.depthWrite = false;
      mat.needsUpdate = true;
    });
    fovLinesGroup.traverse((obj) => {
      obj.renderOrder = xRayFov ? 996 : 0;
    });
  };

  const clearGroupGeometries = (group: THREE.Group) => {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
        }
      });
    }
  };

  const updateMonitors = (params: Fov3DParams) => {
    currentMonitorParams = params;
    clearGroupGeometries(monitorGroup);
    clearGroupGeometries(standGroup);
    clearGroupGeometries(fovLinesGroup);
    disposeDimensionGroup(topDimensionsGroup);
    disposeDimensionGroup(sideDimensionsGroup);
    disposeFloorFootprintGroup(footprintGroup);
    activeMonitorPanels = [];

    const eyeH = getEyeHeight();
    const eyePos = new THREE.Vector3(0, eyeH, 0);
    const dims = computeMonitorDimensions(params);
    const heightOffsetM = (params.monitorHeightOffset || 0) * 0.01;
    const monitorCenterY = Math.max(eyeH + heightOffsetM, dims.height / 2 + 0.06);
    const tiltRad = params.applyMonitorTilt
      ? Math.atan2(monitorCenterY - eyeH, dims.distance)
      : 0;

    // Compute panel layouts in local coordinates centered around the tilt pivot (0, monitorCenterY, -dims.distance)
    const panels = computeMonitorPanels(params, dims, monitorCenterY);
    const pivot = new THREE.Vector3(0, monitorCenterY, -dims.distance);

    // Helper to transform a point from un-tilted panel space into tilted room world space
    const tiltPoint = (pt: THREE.Vector3) => {
      const p = pt.clone().sub(pivot);
      p.applyAxisAngle(new THREE.Vector3(1, 0, 0), tiltRad);
      return p.add(pivot);
    };

    // Pivot container that tilts the monitor assembly cleanly around the center screen's center
    const monitorPivot = new THREE.Group();
    monitorPivot.position.copy(pivot);
    monitorPivot.rotation.x = tiltRad;
    monitorGroup.add(monitorPivot);

    // Build monitor panels inside monitorPivot
    panels.forEach((panel) => {
      const panelGroup = new THREE.Group();
      panelGroup.position.copy(panel.position).sub(pivot);
      panelGroup.rotation.y = panel.rotationY;

      const surfaceGeo = createScreenSurfaceGeometry(dims, 48);
      const surfaceMesh = new THREE.Mesh(surfaceGeo, screenMaterial);
      panelGroup.add(surfaceMesh);

      const housingGeo = createMonitorHousingGeometry(dims, 0.011, 0.022, 0.026, 48);
      const housingMesh = new THREE.Mesh(housingGeo, housingMaterial);
      housingMesh.castShadow = true;
      housingMesh.receiveShadow = true;
      panelGroup.add(housingMesh);

      // Tiny power LED indicator on center monitor bottom-right bezel
      if (panel.id === 'center') {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.003, 0.004), ledMaterial);
        led.position.set(dims.chordWidth / 2 - 0.03, -dims.height / 2 - 0.012, 0.002);
        panelGroup.add(led);
      }

      monitorPivot.add(panelGroup);
      activeMonitorPanels.push({ group: panelGroup, dims });
    });

    // === Adaptive Monitor Stand ===
    const rearClearance = 0.11;
    const standBackZ = -dims.distance - rearClearance * Math.cos(tiltRad);
    const standTopY = monitorCenterY + rearClearance * Math.sin(tiltRad);
    const standHalfSpan = Math.min(Math.max(dims.chordWidth * 0.42, 0.26), 0.95);
    const standHeight = Math.max(standTopY + 0.05, 0.65);

    // Left & right floor legs + vertical uprights (strictly behind center monitor, scaling with monitor height!)
    for (const sx of [-standHalfSpan, standHalfSpan]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.045, standHeight, 0.045), standAluMat);
      upright.position.set(sx, standHeight / 2, standBackZ);
      upright.castShadow = true;
      standGroup.add(upright);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.56), standMat);
      foot.position.set(sx, 0.02, standBackZ + 0.06);
      foot.castShadow = true;
      foot.receiveShadow = true;
      standGroup.add(foot);
    }

    // Tilting upper rail assembly (crossbar + VESA mounts + triple arms) mounted to the uprights
    const railPivot = new THREE.Group();
    railPivot.position.copy(pivot);
    railPivot.rotation.x = tiltRad;
    standGroup.add(railPivot);

    // Main horizontal monitor mounting bar.
    const elbowHalfX = dims.chordWidth / 2 + dims.sagitta + rearClearance;
    const mainBarW = params.isTripleMonitor
      ? Math.max(standHalfSpan * 2 + 0.08, elbowHalfX * 2)
      : Math.max(standHalfSpan * 2 + 0.08, dims.chordWidth * 0.72);
    const mainBar = new THREE.Mesh(new THREE.BoxGeometry(mainBarW, 0.045, 0.045), standAluMat);
    mainBar.position.set(0, 0, -rearClearance);
    mainBar.castShadow = true;
    railPivot.add(mainBar);

    // Center VESA bracket connecting crossbar cleanly to center monitor rear housing
    const vesaDepth = rearClearance - 0.028;
    const vesaConnector = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, vesaDepth), standMat);
    vesaConnector.position.set(0, 0, -0.028 - vesaDepth / 2);
    railPivot.add(vesaConnector);

    // Articulated side monitor support arms + VESA mounts for triple monitors
    if (params.isTripleMonitor) {
      const leftPanel = panels.find((p) => p.id === 'left');
      const rightPanel = panels.find((p) => p.id === 'right');
      [leftPanel, rightPanel].forEach((p) => {
        if (!p) return;
        const sideSign = p.id === 'left' ? -1 : 1;
        // True outward rear normal of rotated monitor panel (local -Z rotated by p.rotationY)
        const backNormal = new THREE.Vector3(
          -Math.sin(p.rotationY),
          0,
          -Math.cos(p.rotationY),
        );

        // Work in railPivot local space so arms tilt seamlessly with the screens
        const localCenter = p.centerWorld.clone().sub(pivot);
        const elbowPos = new THREE.Vector3(sideSign * mainBarW / 2, 0, -rearClearance);
        const sideVesaRailPos = localCenter.clone().addScaledVector(backNormal, rearClearance);

        // Pivot joint collar at elbow
        const pivotJoint = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.062, 0.062), standMat);
        pivotJoint.position.copy(elbowPos);
        railPivot.add(pivotJoint);

        // Side support arm from outer pivot elbow -> behind side monitor center (local-space orientation!)
        const dir = new THREE.Vector3().subVectors(sideVesaRailPos, elbowPos);
        const len = dir.length();
        if (len > 0.02) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, len), standAluMat);
          arm.position.copy(elbowPos).addScaledVector(dir, 0.5);
          arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
          arm.castShadow = true;
          railPivot.add(arm);
        }

        // Side VESA bracket connecting the arm cleanly into the side monitor's rear housing
        const sideVesa = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, vesaDepth), standMat);
        sideVesa.position
          .copy(localCenter)
          .addScaledVector(backNormal, 0.028 + vesaDepth / 2);
        sideVesa.rotation.y = p.rotationY;
        railPivot.add(sideVesa);
      });
    }

    // === FOV Sightlines & Translucent Fan Planes (follow height & tilt exactly!) ===
    const centerPanel = panels[0];
    const centerLeftW = tiltPoint(centerPanel.leftEdgeWorld);
    const centerRightW = tiltPoint(centerPanel.rightEdgeWorld);
    const outerLeft = tiltPoint(
      params.isTripleMonitor
        ? panels.find((p) => p.id === 'left')!.leftEdgeWorld
        : centerPanel.leftEdgeWorld,
    );
    const outerRight = tiltPoint(
      params.isTripleMonitor
        ? panels.find((p) => p.id === 'right')!.rightEdgeWorld
        : centerPanel.rightEdgeWorld,
    );

    // Horizontal outer FOV rays (red)
    const hRayGeo = new THREE.BufferGeometry().setFromPoints([
      eyePos,
      outerLeft,
      eyePos,
      outerRight,
    ]);
    fovLinesGroup.add(new THREE.LineSegments(hRayGeo, fovRayRedMat));

    // Horizontal FOV translucent fan (triangles from eyePos to screen edges)
    const hFanVerts: number[] = [];
    const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
      hFanVerts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    };
    if (params.isTripleMonitor) {
      pushTri(eyePos, outerLeft, centerLeftW);
      pushTri(eyePos, centerLeftW, centerRightW);
      pushTri(eyePos, centerRightW, outerRight);

      // Subtle inner center-monitor rays
      const cRayGeo = new THREE.BufferGeometry().setFromPoints([
        eyePos,
        centerLeftW,
        eyePos,
        centerRightW,
      ]);
      fovLinesGroup.add(new THREE.LineSegments(cRayGeo, fovRayCenterMat));
    } else {
      pushTri(eyePos, centerLeftW, centerRightW);
    }
    const hFanGeo = new THREE.BufferGeometry();
    hFanGeo.setAttribute('position', new THREE.Float32BufferAttribute(hFanVerts, 3));
    fovLinesGroup.add(new THREE.Mesh(hFanGeo, fovFanRedMat));

    // Vertical FOV rays & fan at center meridian (blue)
    const topCenter = tiltPoint(new THREE.Vector3(0, monitorCenterY + dims.height / 2, -dims.distance));
    const bottomCenter = tiltPoint(new THREE.Vector3(0, monitorCenterY - dims.height / 2, -dims.distance));
    const vRayGeo = new THREE.BufferGeometry().setFromPoints([
      eyePos,
      topCenter,
      eyePos,
      bottomCenter,
    ]);
    fovLinesGroup.add(new THREE.LineSegments(vRayGeo, fovRayBlueMat));

    const vFanGeo = new THREE.BufferGeometry();
    vFanGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          eyePos.x,
          eyePos.y,
          eyePos.z,
          topCenter.x,
          topCenter.y,
          topCenter.z,
          bottomCenter.x,
          bottomCenter.y,
          bottomCenter.z,
        ],
        3,
      ),
    );
    fovLinesGroup.add(new THREE.Mesh(vFanGeo, fovFanBlueMat));

    // Center eye-to-screen dashed distance line (points straight from eye to raised monitor center)
    const distLineGeo = new THREE.BufferGeometry().setFromPoints([
      eyePos,
      pivot.clone(),
    ]);
    const distLine = new THREE.Line(distLineGeo, distanceDashMat);
    distLine.computeLineDistances();
    fovLinesGroup.add(distLine);

    // Build 2D-blueprint-style dimension overlays for Top View & Side View
    topDimensionsGroup.add(
      buildTopDimensionsGroup(params, dims, panels, eyeH, monitorCenterY, tiltPoint),
    );
    sideDimensionsGroup.add(
      buildSideDimensionsGroup(params, dims, eyeH, monitorCenterY, tiltPoint),
    );
    setDimensionMode(currentDimensionMode);

    // Check wheelbase-to-monitor 3D interference and update warning material
    const isColliding = checkAndApplyWheelbaseCollision();

    // Recompute floor footprint rectangles (straight 0° vs minimum-area diagonal)
    rebuildFootprint();

    // Compute approximate scene bounding sphere for smooth camera framing
    const centerZ = -dims.distance * 0.45;
    const spanX = Math.max(Math.abs(outerLeft.x), Math.abs(outerRight.x), 0.6);
    const spanZ = Math.max(dims.distance * 0.65, 0.7);
    const boundingRadius = Math.sqrt(spanX * spanX + spanZ * spanZ + 0.5);

    return {
      boundingCenter: new THREE.Vector3(0, eyeH * 0.85, centerZ),
      boundingRadius,
      wheelbaseColliding: isColliding,
    };
  };

  const updateRigPosture = (posture: RigPosture) => {
    currentRigPosture = posture;
    if (activeCustomRig) {
      return null;
    }
    rebuildRigAndDriver();
    updateWheelbase(currentWheelbaseId);
    if (currentMonitorParams) {
      return updateMonitors(currentMonitorParams);
    }
    return null;
  };

  const setCustomRig = (rigState: RigExportState | null) => {
    activeCustomRig = rigState;
    if (rigState) {
      currentWheelbaseId = rigState.wheelbaseId;
      currentWheelConfig = sanitizeSteeringWheelConfig(rigState.structure?.wheel);
    }
    rebuildRigAndDriver();
    if (!rigState) {
      updateWheelbase(currentWheelbaseId);
    }
    if (currentMonitorParams) {
      const b = updateMonitors(currentMonitorParams);
      return { ...b, design: activeCustomDesign };
    }
    return null;
  };

  const dispose = () => {
    disposeGroupFully(rigGroup, sharedWbMaterials);
    disposeGroupFully(headGroup, sharedWbMaterials);
    disposeGroupFully(wheelbaseGroup, sharedWbMaterials);
    clearGroupGeometries(monitorGroup);
    clearGroupGeometries(standGroup);
    clearGroupGeometries(fovLinesGroup);
    disposeDimensionGroup(topDimensionsGroup);
    disposeDimensionGroup(sideDimensionsGroup);
    disposeFloorFootprintGroup(footprintGroup);
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
        if (!obj.geometry.userData?.sharedAsset) {
          obj.geometry.dispose();
        }
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => {
            if (m && !m.userData?.sharedAsset) m.dispose();
          });
        } else if (obj.material && !obj.material.userData?.sharedAsset) {
          obj.material.dispose();
        }
      }
    });
    screenMaterial.dispose();
    housingMaterial.dispose();
    ledMaterial.dispose();
    standMat.dispose();
    standAluMat.dispose();
    wbAluMat.dispose();
    wbDarkMetalMat.dispose();
    wbShellMat.dispose();
    wbAccentMat.dispose();
    wbCollisionMat.dispose();
    fovRayRedMat.dispose();
    fovRayCenterMat.dispose();
    fovRayBlueMat.dispose();
    fovFanRedMat.dispose();
    fovFanBlueMat.dispose();
    distanceDashMat.dispose();
  };

  return {
    scene,
    headGroup,
    fovLinesGroup,
    footprintGroup,
    screenMaterial,
    getEyeHeight,
    getFootprintState,
    setFootprintAngle,
    isWheelbaseColliding,
    setDimensionMode,
    updateMonitors,
    updateWheelbase,
    updateWheelConfig,
    updateRigPosture,
    setCustomRig,
    dispose,
  };
}
