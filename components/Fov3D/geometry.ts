import * as THREE from 'three';

export interface Fov3DParams {
  distanceToScreen: number; // cm
  screenSize: number;       // inches (diagonal)
  aspectRatioA: number;
  aspectRatioB: number;
  curvature: number;        // cm (0 = flat, 100 = 1000R, 150 = 1500R, etc.)
  isTripleMonitor: boolean;
  tripleMonitorAngle: number; // degrees
  monitorHeightOffset: number; // cm (+ = raised above eye level, - = lowered)
  applyMonitorTilt: boolean;   // physically tilt monitor(s) toward driver eyes
  recommendedTiltDeg: number;  // atan2(heightOffset, distance) in degrees
  resolutionW: number;
  resolutionH: number;
  vFovDeg: number;
  hFovDeg: number;
  singleHFovDeg: number;
  ppd: number;
}

export interface MonitorDimensionsMeters {
  arcWidth: number;     // physical surface width along the curve (m)
  chordWidth: number;   // straight-line distance between left & right edges (m)
  height: number;       // physical screen height (m)
  sagitta: number;      // depth bow of curved screen (m), 0 if flat
  curveRadius: number;  // radius in meters (0 if flat)
  curveAngle: number;   // total subtended arc angle in radians (0 if flat)
  distance: number;     // eye to center of screen surface (m)
}

export interface MonitorPanelSpec {
  id: 'center' | 'left' | 'right';
  // Transform from panel-local space (center of panel chord at origin, facing +Z toward eye)
  // into room world space.
  position: THREE.Vector3;
  rotationY: number;
  // Local corners/edges in room world space for FOV sightlines
  leftEdgeWorld: THREE.Vector3;
  rightEdgeWorld: THREE.Vector3;
  centerWorld: THREE.Vector3;
}

// Room physical reference constants (meters, 1 unit = 1 meter)
// Driver sits near origin, facing -Z, +Y up, +X right.
export const EYE_HEIGHT = 1.12; // seated eye height on sim rig (m)
export const EYE_POS = new THREE.Vector3(0, EYE_HEIGHT, 0);

const INCH_TO_M = 0.0254;
const CM_TO_M = 0.01;
const DEG_TO_RAD = Math.PI / 180;

export function computeMonitorDimensions(params: Fov3DParams): MonitorDimensionsMeters {
  const safeA = Math.max(params.aspectRatioA || 16, 0.1);
  const safeB = Math.max(params.aspectRatioB || 9, 0.1);
  const aspect = safeA / safeB;
  const diagM = Math.max(params.screenSize, 5) * INCH_TO_M;
  const arcWidth = diagM * (aspect / Math.sqrt(1 + aspect * aspect));
  const height = arcWidth / aspect;
  const distance = Math.max(params.distanceToScreen, 10) * CM_TO_M;

  // Guard against curvature radius smaller than half arc / pi
  const rawRadius = params.curvature > 0 ? params.curvature * CM_TO_M : 0;
  const minSafeRadius = arcWidth / (Math.PI * 1.6);
  const curveRadius = rawRadius > 0 ? Math.max(rawRadius, minSafeRadius) : 0;

  if (curveRadius <= 0) {
    return {
      arcWidth,
      chordWidth: arcWidth,
      height,
      sagitta: 0,
      curveRadius: 0,
      curveAngle: 0,
      distance,
    };
  }

  const curveAngle = arcWidth / curveRadius;
  const sagitta = curveRadius * (1 - Math.cos(curveAngle / 2));
  const chordWidth = 2 * curveRadius * Math.sin(curveAngle / 2);

  return {
    arcWidth,
    chordWidth,
    height,
    sagitta,
    curveRadius,
    curveAngle,
    distance,
  };
}

/**
 * Computes exact 3D placement of center (and optional left/right) monitors
 * matching the 2D calculator's exact geometry:
 * - Center monitor surface center is at (0, EYE_HEIGHT, -distance).
 * - For curved screens, the left/right edges bow forward (+Z) by `sagitta`.
 * - Side monitors hinge at the center monitor's left/right edges and rotate inward
 *   toward the driver by `tripleMonitorAngle` degrees.
 */
export function computeMonitorPanels(
  params: Fov3DParams,
  dims: MonitorDimensionsMeters,
  monitorCenterY = EYE_HEIGHT,
): MonitorPanelSpec[] {
  const halfChord = dims.chordWidth / 2;
  // In panel-local space, we place the panel origin at the center of the chord line
  // (x = 0, y = 0, z = 0), so the screen surface bows backward to z = -sagitta at x = 0,
  // and touches z = 0 at x = +/- halfChord.
  // Therefore in room space, placing the center panel's origin at z = -distance + sagitta
  // puts its center surface at z = -distance and its edges at z = -distance + sagitta!
  const centerEdgeZ = -dims.distance + dims.sagitta;
  const centerOrigin = new THREE.Vector3(0, monitorCenterY, centerEdgeZ);

  const centerLeftEdge = new THREE.Vector3(-halfChord, monitorCenterY, centerEdgeZ);
  const centerRightEdge = new THREE.Vector3(halfChord, monitorCenterY, centerEdgeZ);
  const centerSurface = new THREE.Vector3(0, monitorCenterY, -dims.distance);

  const panels: MonitorPanelSpec[] = [
    {
      id: 'center',
      position: centerOrigin,
      rotationY: 0,
      leftEdgeWorld: centerLeftEdge,
      rightEdgeWorld: centerRightEdge,
      centerWorld: centerSurface,
    },
  ];

  if (params.isTripleMonitor) {
    const angleRad = params.tripleMonitorAngle * DEG_TO_RAD;
    // Small bezel seam allowance (4mm) so side monitors kiss cleanly at the bezel edge
    const bezelGap = 0.004;
    const pivotSpan = halfChord + bezelGap;

    // Left monitor: right edge pivots at (-halfChord, monitorCenterY, centerEdgeZ),
    // swings inward toward +Z around Y by +angleRad.
    const leftRotY = angleRad;
    const leftCenter = new THREE.Vector3(
      -halfChord - pivotSpan * Math.cos(leftRotY),
      monitorCenterY,
      centerEdgeZ + pivotSpan * Math.sin(leftRotY),
    );
    const leftOuterEdge = new THREE.Vector3(
      -halfChord - (dims.chordWidth + bezelGap) * Math.cos(leftRotY),
      monitorCenterY,
      centerEdgeZ + (dims.chordWidth + bezelGap) * Math.sin(leftRotY),
    );
    const leftSurfaceCenter = leftCenter
      .clone()
      .add(new THREE.Vector3(-Math.sin(leftRotY) * dims.sagitta, 0, -Math.cos(leftRotY) * dims.sagitta));

    panels.push({
      id: 'left',
      position: leftCenter,
      rotationY: leftRotY,
      leftEdgeWorld: leftOuterEdge,
      rightEdgeWorld: centerLeftEdge.clone(),
      centerWorld: leftSurfaceCenter,
    });

    // Right monitor: left edge pivots at (+halfChord, monitorCenterY, centerEdgeZ),
    // swings inward toward +Z around Y by -angleRad.
    const rightRotY = -angleRad;
    const rightCenter = new THREE.Vector3(
      halfChord + pivotSpan * Math.cos(angleRad),
      monitorCenterY,
      centerEdgeZ + pivotSpan * Math.sin(angleRad),
    );
    const rightOuterEdge = new THREE.Vector3(
      halfChord + (dims.chordWidth + bezelGap) * Math.cos(angleRad),
      monitorCenterY,
      centerEdgeZ + (dims.chordWidth + bezelGap) * Math.sin(angleRad),
    );
    const rightSurfaceCenter = rightCenter
      .clone()
      .add(new THREE.Vector3(Math.sin(angleRad) * dims.sagitta, 0, -Math.cos(angleRad) * dims.sagitta));

    panels.push({
      id: 'right',
      position: rightCenter,
      rotationY: rightRotY,
      leftEdgeWorld: centerRightEdge.clone(),
      rightEdgeWorld: rightOuterEdge,
      centerWorld: rightSurfaceCenter,
    });
  }

  return panels;
}

/**
 * Builds a flat or smoothly curved rectangular screen surface geometry
 * in panel-local coordinates:
 * - X spans [-chordWidth/2, +chordWidth/2]
 * - Y spans [-height/2, +height/2]
 * - Z is 0 at edges (+/- chordWidth/2) and -sagitta at center (x = 0)
 * - Front face normal points toward +Z (toward the driver)
 */
export function createScreenSurfaceGeometry(
  dims: MonitorDimensionsMeters,
  segmentsX = 48,
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(dims.arcWidth, dims.height, segmentsX, 1);

  if (dims.curveRadius > 0) {
    const pos = geom.attributes.position;
    const R = dims.curveRadius;
    const cosHalf = Math.cos(dims.curveAngle / 2);

    for (let i = 0; i < pos.count; i++) {
      const arcX = pos.getX(i); // in [-arcWidth/2, +arcWidth/2]
      const theta = arcX / R;
      const x = R * Math.sin(theta);
      // At theta = +/- curveAngle/2, z = 0; at theta = 0, z = -(R - R*cosHalf) = -sagitta
      const z = R * (cosHalf - Math.cos(theta));
      pos.setXYZ(i, x, pos.getY(i), z);
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();
  }

  return geom;
}

/**
 * Builds a curved or flat monitor housing (bezel + back casing) wrapping the screen surface.
 */
export function createMonitorHousingGeometry(
  dims: MonitorDimensionsMeters,
  bezelWidth = 0.012,
  bezelBottom = 0.022,
  depth = 0.028,
  segmentsX = 48,
): THREE.BufferGeometry {
  const totalArcW = dims.arcWidth + bezelWidth * 2;
  const totalH = dims.height + bezelWidth + bezelBottom;
  const yOffset = (bezelWidth - bezelBottom) / 2;

  const geom = new THREE.BoxGeometry(totalArcW, totalH, depth, segmentsX, 1, 1);

  const pos = geom.attributes.position;
  if (dims.curveRadius > 0) {
    const R = dims.curveRadius;
    const cosHalf = Math.cos(dims.curveAngle / 2);

    for (let i = 0; i < pos.count; i++) {
      const rawX = pos.getX(i);
      const rawY = pos.getY(i) + yOffset;
      const rawZ = pos.getZ(i); // in [-depth/2, +depth/2]
      // Push entire box slightly behind the active screen surface (-0.002 to -depth-0.002)
      const radialOffset = rawZ - depth / 2 - 0.002;
      const theta = rawX / R;
      // Normal points inward toward center of curvature (+Z direction)
      const r = R - radialOffset;
      const x = r * Math.sin(theta);
      const z = R * cosHalf - r * Math.cos(theta);
      pos.setXYZ(i, x, rawY, z);
    }
  } else {
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, pos.getY(i) + yOffset);
      pos.setZ(i, pos.getZ(i) - depth / 2 - 0.002);
    }
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}
