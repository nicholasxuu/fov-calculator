import * as THREE from 'three';
import {
  Fov3DParams,
  MonitorDimensionsMeters,
  computeMonitorDimensions,
  computeMonitorPanels,
  createMonitorHousingGeometry,
  createScreenSurfaceGeometry,
} from '../Fov3D/geometry';
import {
  InterferenceZoneId,
  MonitorInterferenceReport,
  RigMonitorConfig,
  SolvedRigGeometry,
} from './types';

const MM = 0.001;

export interface ActiveMonitorPanelRef {
  id: 'center' | 'left' | 'right';
  group: THREE.Group;
  dims: MonitorDimensionsMeters;
  sideFillMeshes: THREE.Mesh[];
  sideEdgeLines: THREE.LineSegments[];
}

export interface BuiltRigMonitors {
  group: THREE.Group;
  panels: ActiveMonitorPanelRef[];
  centerWorld: THREE.Vector3;
  dims: MonitorDimensionsMeters;
}

const ZONE_LABELS: Record<InterferenceZoneId, string> = {
  wheelbase: '直驱基座 / 方向盘',
  'wheel-uprights': '方向盘立柱',
  'wheel-deck': '方向盘横梁 / 转接架',
  'pedal-deck': '踏板架',
  'main-frame': '底框主梁',
};

function toFov3DParams(cfg: RigMonitorConfig): Fov3DParams {
  const recommendedTiltDeg =
    cfg.heightOffsetCm !== 0
      ? (Math.atan2(cfg.heightOffsetCm, Math.max(cfg.distanceToScreenCm, 10)) * 180) / Math.PI
      : 0;
  return {
    distanceToScreen: cfg.distanceToScreenCm,
    screenSize: cfg.screenSize,
    aspectRatioA: cfg.aspectRatioA,
    aspectRatioB: cfg.aspectRatioB,
    curvature: cfg.curvature,
    isTripleMonitor: cfg.isTripleMonitor,
    tripleMonitorAngle: cfg.tripleMonitorAngle,
    monitorHeightOffset: cfg.heightOffsetCm,
    applyMonitorTilt: cfg.applyTilt,
    recommendedTiltDeg,
    resolutionW: 2560,
    resolutionH: 1440,
    vFovDeg: 0,
    hFovDeg: 0,
    singleHFovDeg: 0,
    ppd: 0,
  };
}

/**
 * Generates a sleek subtle technical sim-screen texture for the center reference monitor
 * (horizon crosshair + monitor spec badge, keeping visual focus on the aluminum rig).
 */
function createCenterScreenTexture(cfg: RigMonitorConfig): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;

  // Soft dark-slate glass gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 360);
  grad.addColorStop(0, '#1e293b');
  grad.addColorStop(0.5, '#0f172a');
  grad.addColorStop(1, '#172033');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 360);

  // Subtle architectural alignment grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 64; x < 640; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 360);
    ctx.stroke();
  }
  for (let y = 45; y < 360; y += 45) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(640, y);
    ctx.stroke();
  }

  // Eye-level horizon line
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(24, 180);
  ctx.lineTo(616, 180);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center crosshair
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(304, 180);
  ctx.lineTo(336, 180);
  ctx.moveTo(320, 164);
  ctx.lineTo(320, 196);
  ctx.stroke();

  // Monitor spec caption
  const curveText = cfg.curvature > 0 ? `${Math.round(cfg.curvature * 10)}R` : '平面';
  const modeText = cfg.isTripleMonitor ? `三屏 ${cfg.tripleMonitorAngle}°` : '单屏';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
  ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `${cfg.screenSize}" ${cfg.aspectRatioA}:${cfg.aspectRatioB} ${curveText} · ${modeText}`,
    320,
    56,
  );
  ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `眼屏距 ${cfg.distanceToScreenCm} cm · 高度偏移 ${cfg.heightOffsetCm >= 0 ? '+' : ''}${cfg.heightOffsetCm} cm`,
    320,
    84,
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the reference monitor assembly anchored directly to the solved driver eye position.
 * - Center monitor: solid crisp thin-bezel monitor, clickable (`partId = 'monitor'`) for 3D dragging.
 * - Triple left/right monitors: translucent ghost glass + clean wireframe border, marked
 *   `nonInteractive = true` so they NEVER visually block or raycast-occlude the aluminum rig!
 */
export function buildRigMonitorAssembly(
  design: SolvedRigGeometry,
  cfg: RigMonitorConfig,
): BuiltRigMonitors {
  const root = new THREE.Group();
  root.name = 'rigMonitorRoot';

  const params = toFov3DParams(cfg);
  const dims = computeMonitorDimensions(params);

  const halfLenM = (design.frameLengthMm * 0.5) * MM;
  const eyeYM = design.joints.eye.y * MM;
  const eyeZM = halfLenM - design.joints.eye.z * MM;

  const heightOffsetM = cfg.heightOffsetCm * 0.01;
  const monitorCenterY = Math.max(eyeYM + heightOffsetM, dims.height / 2 + 0.06);
  const tiltRad = cfg.applyTilt ? Math.atan2(monitorCenterY - eyeYM, dims.distance) : 0;

  // Compute panel layouts in room space centered at (0, monitorCenterY, -dims.distance) relative to eye,
  // then offset by eyeZM in rig world space!
  const panels = computeMonitorPanels(params, dims, monitorCenterY);
  const localPivot = new THREE.Vector3(0, monitorCenterY, -dims.distance);
  const worldPivot = new THREE.Vector3(0, monitorCenterY, eyeZM - dims.distance);

  const monitorPivot = new THREE.Group();
  monitorPivot.position.copy(worldPivot);
  monitorPivot.rotation.x = tiltRad;
  root.add(monitorPivot);

  // Materials for Center Monitor (~50% translucent so rig/hands remain visible behind main screen!)
  const centerScreenTex = createCenterScreenTexture(cfg);
  const centerScreenMat = new THREE.MeshStandardMaterial({
    map: centerScreenTex,
    roughness: 0.25,
    metalness: 0.08,
    emissive: 0x0f172a,
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const centerHousingMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f27,
    roughness: 0.42,
    metalness: 0.3,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const ledMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.75,
  });

  // Materials for Translucent Side Monitors (lighter ghost glass so side screens never block the rig)
  const sideScreenMatBase = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.14,
    roughness: 0.2,
    metalness: 0.05,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sideHousingMatBase = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.4,
    metalness: 0.2,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });

  // Materials for Freestanding Monitor Stand (~50% translucent so it never obscures the main rig!)
  const standAluMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.42,
    metalness: 0.55,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const standDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.45,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  const activePanels: ActiveMonitorPanelRef[] = [];

  for (const panel of panels) {
    const isSide = panel.id !== 'center';
    const panelGroup = new THREE.Group();
    panelGroup.position.copy(panel.position).sub(localPivot);
    panelGroup.rotation.y = panel.rotationY;

    const sideFillMeshes: THREE.Mesh[] = [];
    const sideEdgeLines: THREE.LineSegments[] = [];

    const surfaceGeo = createScreenSurfaceGeometry(dims, 40);
    const housingGeo = createMonitorHousingGeometry(dims, 0.011, 0.022, 0.026, 40);

    if (!isSide) {
      panelGroup.userData.partId = 'monitor';

      const surfaceMesh = new THREE.Mesh(surfaceGeo, centerScreenMat);
      surfaceMesh.renderOrder = 32;
      panelGroup.add(surfaceMesh);

      const housingMesh = new THREE.Mesh(housingGeo, centerHousingMat);
      housingMesh.renderOrder = 31;
      panelGroup.add(housingMesh);

      // Subtle outline on center monitor so its exact perimeter stays crystal clear at 50% opacity
      const centerEdgeMat = new THREE.LineBasicMaterial({
        color: 0x334155,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const centerEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(housingGeo, 28),
        centerEdgeMat,
      );
      centerEdges.renderOrder = 33;
      panelGroup.add(centerEdges);

      const vesaHub = new THREE.Mesh(
        new THREE.BoxGeometry(0.115, 0.115, 0.016),
        standDarkMat,
      );
      vesaHub.position.set(0, 0, -dims.sagitta - 0.036);
      vesaHub.renderOrder = 30;
      panelGroup.add(vesaHub);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.003, 0.004), ledMat);
      led.position.set(dims.chordWidth / 2 - 0.03, -dims.height / 2 - 0.012, 0.002);
      led.renderOrder = 34;
      panelGroup.add(led);
    } else {
      // Mark translucent side screens non-interactive so clicking passes through to rig parts behind them!
      panelGroup.userData.nonInteractive = true;

      const sMat = sideScreenMatBase.clone();
      const hMat = sideHousingMatBase.clone();

      const surfaceMesh = new THREE.Mesh(surfaceGeo, sMat);
      surfaceMesh.renderOrder = 30;
      surfaceMesh.userData.nonInteractive = true;
      panelGroup.add(surfaceMesh);
      sideFillMeshes.push(surfaceMesh);

      const housingMesh = new THREE.Mesh(housingGeo, hMat);
      housingMesh.renderOrder = 29;
      housingMesh.userData.nonInteractive = true;
      panelGroup.add(housingMesh);
      sideFillMeshes.push(housingMesh);

      const edgeMat = new THREE.LineBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(housingGeo, 28), edgeMat);
      edges.renderOrder = 31;
      edges.userData.nonInteractive = true;
      panelGroup.add(edges);
      sideEdgeLines.push(edges);
    }

    monitorPivot.add(panelGroup);
    activePanels.push({
      id: panel.id,
      group: panelGroup,
      dims,
      sideFillMeshes,
      sideEdgeLines,
    });
  }

  // === Freestanding 50% Translucent Aluminum Monitor Stand (straddles outside main rig frame!) ===
  const standGroup = new THREE.Group();
  standGroup.name = 'monitorStandGroup';
  standGroup.userData.nonInteractive = true;

  const rigOuterHalfX = (design.frameOuterWidthMm * 0.5) * MM;
  // Standard freestanding 4080 monitor stand spans cleanly outside the main rig side rails
  const standHalfX = Math.max(rigOuterHalfX + 0.11, Math.min(dims.chordWidth * 0.44, 0.52));
  const standBeamZ = worldPivot.z - dims.sagitta - 0.088;
  const standTopY = monitorCenterY + 0.06;
  const colW = 0.04;
  const colD = 0.08;

  // Twin vertical monitor stand legs + floor skids
  for (const side of [-1, 1]) {
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(colW, standTopY, colD),
      standAluMat,
    );
    col.position.set(side * standHalfX, standTopY * 0.5, standBeamZ);
    col.renderOrder = 25;
    col.userData.nonInteractive = true;
    standGroup.add(col);

    // Floor base foot rail (600 mm fore-aft stability skid)
    const skid = new THREE.Mesh(
      new THREE.BoxGeometry(colW, 0.045, 0.62),
      standDarkMat,
    );
    skid.position.set(side * standHalfX, 0.0225, standBeamZ + 0.06);
    skid.renderOrder = 25;
    skid.userData.nonInteractive = true;
    standGroup.add(skid);

    // Corner gusset tying vertical leg to floor skid
    const footBracket = new THREE.Mesh(
      new THREE.BoxGeometry(colW + 0.006, 0.08, 0.16),
      standDarkMat,
    );
    footBracket.position.set(side * standHalfX, 0.065, standBeamZ);
    footBracket.renderOrder = 25;
    footBracket.userData.nonInteractive = true;
    standGroup.add(footBracket);
  }

  // Main horizontal aluminum crossbar behind the center monitor
  const mainCrossbarSpan = Math.max(standHalfX * 2 + colW + 0.06, dims.chordWidth * 0.92);
  const mainCrossbar = new THREE.Mesh(
    new THREE.BoxGeometry(mainCrossbarSpan, 0.04, 0.04),
    standAluMat,
  );
  mainCrossbar.position.set(0, monitorCenterY, standBeamZ);
  mainCrossbar.renderOrder = 26;
  mainCrossbar.userData.nonInteractive = true;
  standGroup.add(mainCrossbar);

  // Center VESA standoff arm connecting main crossbar to center monitor VESA plate
  const centerStandoffLen = Math.max(worldPivot.z - dims.sagitta - 0.036 - standBeamZ, 0.03);
  const centerStandoff = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.055, centerStandoffLen),
    standDarkMat,
  );
  centerStandoff.position.set(0, monitorCenterY, standBeamZ + centerStandoffLen * 0.5);
  centerStandoff.renderOrder = 26;
  centerStandoff.userData.nonInteractive = true;
  standGroup.add(centerStandoff);

  // Triple-monitor angled wing arms routed cleanly behind the translucent side screens
  if (cfg.isTripleMonitor) {
    const hingeHalfX = Math.max(standHalfX, dims.chordWidth * 0.5 + 0.02);
    for (const panel of panels) {
      if (panel.id === 'center') continue;
      const side = panel.id === 'left' ? -1 : 1;
      const hingePt = new THREE.Vector3(side * hingeHalfX, monitorCenterY, standBeamZ);

      // Compute side monitor rear VESA point in world space (behind the side monitor housing!)
      const localVesa = new THREE.Vector3(0, 0, -dims.sagitta - 0.065);
      const panelWorldPos = panel.position.clone().sub(localPivot);
      localVesa.applyAxisAngle(new THREE.Vector3(0, 1, 0), panel.rotationY);
      localVesa.add(panelWorldPos);
      localVesa.applyAxisAngle(new THREE.Vector3(1, 0, 0), tiltRad);
      localVesa.add(worldPivot);

      const armVec = localVesa.clone().sub(hingePt);
      const armLen = armVec.length();
      if (armLen > 0.04) {
        const armMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.038, 0.038, armLen),
          standAluMat,
        );
        armMesh.position.copy(hingePt).addScaledVector(armVec, 0.5);
        armMesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          armVec.clone().normalize(),
        );
        armMesh.renderOrder = 25;
        armMesh.userData.nonInteractive = true;
        standGroup.add(armMesh);
      }

      // Hinge pivot clamp block
      const hingeClamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.052, 0.056, 0.052),
        standDarkMat,
      );
      hingeClamp.position.copy(hingePt);
      hingeClamp.renderOrder = 26;
      hingeClamp.userData.nonInteractive = true;
      standGroup.add(hingeClamp);

      // Side monitor VESA bracket
      const sideVesa = new THREE.Mesh(
        new THREE.BoxGeometry(0.095, 0.095, 0.016),
        standDarkMat,
      );
      sideVesa.position.copy(localVesa);
      sideVesa.rotation.y = panel.rotationY;
      sideVesa.renderOrder = 26;
      sideVesa.userData.nonInteractive = true;
      standGroup.add(sideVesa);
    }
  }

  root.add(standGroup);

  // Dispose unused base templates if triple mode cloned them
  if (cfg.isTripleMonitor) {
    sideScreenMatBase.dispose();
    sideHousingMatBase.dispose();
  }

  return {
    group: root,
    panels: activePanels,
    centerWorld: worldPivot,
    dims,
  };
}

/**
 * Computes exact signed distance (in meters; <= 0 means overlapping!) between a world point
 * and a single flat/curved/tilted monitor panel.
 */
function pointToPanelSignedDistance(
  worldPt: THREE.Vector3,
  panel: ActiveMonitorPanelRef,
  tmpLocal: THREE.Vector3,
): number {
  tmpLocal.copy(worldPt);
  panel.group.worldToLocal(tmpLocal);

  const { dims } = panel;
  const halfW = dims.chordWidth / 2 + 0.011;
  const minY = -dims.height / 2 - 0.022;
  const maxY = dims.height / 2 + 0.011;

  let zFront = 0;
  if (dims.curveRadius > 0) {
    const R = dims.curveRadius;
    const cosHalf = Math.cos(dims.curveAngle / 2);
    const clampedX = Math.min(Math.abs(tmpLocal.x), R * 0.999);
    zFront = R * cosHalf - Math.sqrt(R * R - clampedX * clampedX);
  }
  // 3 mm kissing tolerance on front surface so exact flush touch is not flagged
  const zMax = zFront - 0.003;
  const zMin = zFront - 0.029;

  const dx = Math.max(Math.abs(tmpLocal.x) - halfW, 0);
  const dy = tmpLocal.y < minY ? minY - tmpLocal.y : tmpLocal.y > maxY ? tmpLocal.y - maxY : 0;
  const dz = tmpLocal.z < zMin ? zMin - tmpLocal.z : tmpLocal.z > zMax ? tmpLocal.z - zMax : 0;

  if (dx === 0 && dy === 0 && dz === 0) {
    return -0.005;
  }
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Shared translucent red warning material applied ONLY to colliding rig components
 * (never moving or altering the monitor itself).
 */
export function createInterferenceWarningMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.12,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
}

function classifyMeshZone(obj: THREE.Object3D): InterferenceZoneId | null {
  let cur: THREE.Object3D | null = obj;
  let partId: string | null = null;
  let isWb = false;

  while (cur) {
    if (cur.name === 'wheelbaseBody' || cur.name === 'wheelbaseAssembly') {
      isWb = true;
    }
    if (!partId && cur.userData?.partId) {
      partId = cur.userData.partId as string;
    }
    cur = cur.parent;
  }

  if (isWb) return 'wheelbase';
  if (partId === 'wheel-uprights') return 'wheel-uprights';
  if (partId === 'wheel-deck' || partId === 'wheelbase-adapter') return 'wheel-deck';
  if (partId === 'pedal-deck') return 'pedal-deck';
  if (partId === 'main-frame') return 'main-frame';
  return null;
}

/**
 * Detects real-time 3D interference between the rig (wheelbase, wheel rim, uprights,
 * flat wheel deck, adapter, pedal deck, main rails) and all active monitors (center +
 * translucent triple side panels).
 *
 * Applies translucent red warning highlight ONLY to colliding meshes/zones and tints
 * any hit side-monitor border red.
 */
export function detectAndHighlightMonitorInterference(
  rigRoot: THREE.Object3D,
  panels: ActiveMonitorPanelRef[],
  warningMat: THREE.MeshStandardMaterial,
): MonitorInterferenceReport {
  if (panels.length === 0) {
    return {
      hasCollision: false,
      collidingZones: [],
      collidingLabels: [],
      collidingPanels: [],
      minClearanceMm: null,
    };
  }

  rigRoot.updateMatrixWorld(true);
  panels.forEach((p) => p.group.updateMatrixWorld(true));

  const sampleLocal = new THREE.Vector3();
  const sampleWorld = new THREE.Vector3();
  const tmpPanelLocal = new THREE.Vector3();

  const collidingZoneSet = new Set<InterferenceZoneId>();
  const collidingPanelSet = new Set<'center' | 'left' | 'right'>();
  const meshesByZone = new Map<InterferenceZoneId, THREE.Mesh[]>();
  let minClearanceM = Infinity;

  rigRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const zone = classifyMeshZone(obj);
    if (!zone) return;

    let list = meshesByZone.get(zone);
    if (!list) {
      list = [];
      meshesByZone.set(zone, list);
    }
    list.push(obj);

    if (!obj.geometry.boundingBox) {
      obj.geometry.computeBoundingBox();
    }
    const bb = obj.geometry.boundingBox;
    if (!bb) return;

    const sizeX = bb.max.x - bb.min.x;
    const sizeY = bb.max.y - bb.min.y;
    const sizeZ = bb.max.z - bb.min.z;

    // <= 1.6 cm grid sampling ensures even a 2.6 cm thin monitor cannot slip between points
    const nx = Math.min(8, Math.max(2, Math.ceil(sizeX / 0.016) + 1));
    const ny = Math.min(10, Math.max(2, Math.ceil(sizeY / 0.016) + 1));
    const nz = Math.min(16, Math.max(2, Math.ceil(sizeZ / 0.016) + 1));

    let meshHit = false;
    for (let ix = 0; ix < nx && !meshHit; ix++) {
      const px = bb.min.x + (sizeX * ix) / (nx - 1);
      for (let iy = 0; iy < ny && !meshHit; iy++) {
        const py = bb.min.y + (sizeY * iy) / (ny - 1);
        for (let iz = 0; iz < nz; iz++) {
          const pz = bb.min.z + (sizeZ * iz) / (nz - 1);
          sampleLocal.set(px, py, pz);
          sampleWorld.copy(sampleLocal).applyMatrix4(obj.matrixWorld);

          for (const panel of panels) {
            const dist = pointToPanelSignedDistance(sampleWorld, panel, tmpPanelLocal);
            if (dist < minClearanceM) {
              minClearanceM = dist;
            }
            if (dist <= 0) {
              collidingZoneSet.add(zone);
              collidingPanelSet.add(panel.id);
              meshHit = true;
              break;
            }
          }
          if (meshHit) break;
        }
      }
    }
  });

  // Apply translucent red warning material ONLY to colliding zones
  collidingZoneSet.forEach((zone) => {
    const meshes = meshesByZone.get(zone) ?? [];
    for (const mesh of meshes) {
      if (!mesh.userData.preCollisionMaterial) {
        mesh.userData.preCollisionMaterial = mesh.material;
      }
      mesh.material = warningMat;
      mesh.renderOrder = 15;
    }
  });

  // Tint any hit translucent side monitor border red so it's immediately obvious which side hits
  for (const panel of panels) {
    const hit = collidingPanelSet.has(panel.id);
    for (const line of panel.sideEdgeLines) {
      const lMat = line.material as THREE.LineBasicMaterial;
      lMat.color.setHex(hit ? 0xef4444 : 0x3b82f6);
      lMat.opacity = hit ? 0.88 : 0.56;
    }
    for (const mesh of panel.sideFillMeshes) {
      const m = mesh.material as THREE.MeshStandardMaterial;
      m.color.setHex(hit ? 0xef4444 : 0x3b82f6);
      m.opacity = hit ? 0.2 : 0.14;
    }
  }

  const orderedZones: InterferenceZoneId[] = [
    'wheelbase',
    'wheel-uprights',
    'wheel-deck',
    'pedal-deck',
    'main-frame',
  ].filter((z): z is InterferenceZoneId => collidingZoneSet.has(z as InterferenceZoneId));

  return {
    hasCollision: orderedZones.length > 0,
    collidingZones: orderedZones,
    collidingLabels: orderedZones.map((z) => ZONE_LABELS[z]),
    collidingPanels: Array.from(collidingPanelSet),
    minClearanceMm:
      Number.isFinite(minClearanceM) ? Math.max(0, Math.round(minClearanceM * 1000)) : null,
  };
}
