import * as THREE from 'three';
import { Fov3DParams, MonitorDimensionsMeters, MonitorPanelSpec } from './geometry';

/**
 * Renders a crisp, Retina-sharp, constant-screen-size dimension pill sprite
 * that always renders cleanly on top of 3D geometry and is preserved in JPEG exports.
 */
function createDimensionLabelSprite(
  text: string,
  textColor: string,
  borderColor: string,
  scaleHeight = 0.036,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '700 40px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.font = font;

  const textWidth = Math.ceil(ctx.measureText(text).width);
  const padX = 24;
  const height = 74;
  const width = Math.max(textWidth + padX * 2, 86);
  canvas.width = width;
  canvas.height = height;

  // Rounded translucent white badge
  const r = 18;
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

  ctx.fillStyle = 'rgba(255, 255, 255, 0.93)';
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

function addDashedSegment(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  color: number,
  dashSize = 0.035,
  gapSize = 0.025,
) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const mat = new THREE.LineDashedMaterial({
    color,
    dashSize,
    gapSize,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.computeLineDistances();
  line.renderOrder = 998;
  group.add(line);
}

function addSolidSegments(
  group: THREE.Group,
  points: THREE.Vector3[],
  color: number,
  opacity = 0.85,
) {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.renderOrder = 998;
  group.add(lines);
}

/**
 * Builds 2D-blueprint-style dimension lines & callouts for Top View (`俯视`):
 * - Total outer width (cm) with extension lines & end ticks
 * - Eye-to-screen distance (cm) along center meridian
 * - Center horizontal FOV (°) and total triple-monitor hFOV (°)
 */
export function buildTopDimensionsGroup(
  params: Fov3DParams,
  dims: MonitorDimensionsMeters,
  panels: MonitorPanelSpec[],
  eyeHeight: number,
  monitorCenterY: number,
  tiltPoint: (pt: THREE.Vector3) => THREE.Vector3,
): THREE.Group {
  const group = new THREE.Group();
  const yPlane = Math.max(eyeHeight, monitorCenterY + dims.height / 2) + 0.06;
  const redHex = 0xdc2626;

  const centerPanel = panels[0];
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

  // Add side bezel allowance (~1.1 cm per outer edge) matching physical monitor housing
  const bezelPad = 0.011;
  const minX = Math.min(outerLeft.x, outerRight.x) - bezelPad;
  const maxX = Math.max(outerLeft.x, outerRight.x) + bezelPad;
  const totalWidthCm = (maxX - minX) * 100;

  // Position total-width dimension bar cleanly behind/above the monitors in Top View (-Z is up)
  const centerBackZ = -dims.distance - 0.04;
  const barZ = Math.min(outerLeft.z, outerRight.z, centerBackZ) - 0.16;

  // Total width dashed line + extension ticks down to outer monitor edges
  addDashedSegment(
    group,
    new THREE.Vector3(minX, yPlane, barZ),
    new THREE.Vector3(maxX, yPlane, barZ),
    redHex,
  );
  addSolidSegments(
    group,
    [
      new THREE.Vector3(minX, yPlane, outerLeft.z),
      new THREE.Vector3(minX, yPlane, barZ - 0.045),
      new THREE.Vector3(maxX, yPlane, outerRight.z),
      new THREE.Vector3(maxX, yPlane, barZ - 0.045),
    ],
    redHex,
    0.72,
  );

  const widthLabel = createDimensionLabelSprite(
    `${totalWidthCm.toFixed(1)} cm`,
    '#b91c1c',
    'rgba(220, 38, 38, 0.55)',
    0.036,
  );
  widthLabel.position.set((minX + maxX) / 2, yPlane, barZ - 0.085);
  group.add(widthLabel);

  // Eye-to-screen center distance dashed line + end ticks
  addDashedSegment(
    group,
    new THREE.Vector3(0, yPlane, 0),
    new THREE.Vector3(0, yPlane, -dims.distance),
    0x475569,
  );
  addSolidSegments(
    group,
    [
      new THREE.Vector3(-0.045, yPlane, 0),
      new THREE.Vector3(0.045, yPlane, 0),
      new THREE.Vector3(-0.045, yPlane, -dims.distance),
      new THREE.Vector3(0.045, yPlane, -dims.distance),
    ],
    0x475569,
    0.75,
  );

  const distLabel = createDimensionLabelSprite(
    `${Math.round(params.distanceToScreen)} cm`,
    '#334155',
    'rgba(71, 85, 105, 0.45)',
    0.033,
  );
  distLabel.position.set(0.14, yPlane, -dims.distance * 0.72);
  group.add(distLabel);

  // Horizontal FOV angle callout(s) inside the red FOV cone
  if (params.isTripleMonitor) {
    // Center monitor single hFOV
    const singleLabel = createDimensionLabelSprite(
      `${Math.round(params.singleHFovDeg)}°`,
      '#dc2626',
      'rgba(220, 38, 38, 0.45)',
      0.032,
    );
    singleLabel.position.set(0, yPlane, -dims.distance * 0.46);
    group.add(singleLabel);

    // Total triple-monitor hFOV near head
    const totalLabel = createDimensionLabelSprite(
      `${Math.round(params.hFovDeg)}°`,
      '#b91c1c',
      'rgba(220, 38, 38, 0.7)',
      0.038,
    );
    totalLabel.position.set(0, yPlane, -dims.distance * 0.16);
    group.add(totalLabel);
  } else {
    const hFovLabel = createDimensionLabelSprite(
      `${Math.round(params.hFovDeg)}°`,
      '#dc2626',
      'rgba(220, 38, 38, 0.6)',
      0.036,
    );
    hFovLabel.position.set(0, yPlane, -dims.distance * 0.36);
    group.add(hFovLabel);
  }

  return group;
}

/**
 * Builds 2D-blueprint-style dimension lines & callouts for Side View (`侧视`):
 * - Eye-to-screen horizontal distance (cm)
 * - Physical monitor height (cm) with extension lines & end ticks
 * - Vertical FOV angle (°) inside the blue vFOV cone
 * - Monitor height offset (cm) & recommended tilt (°) when offset != 0
 */
export function buildSideDimensionsGroup(
  params: Fov3DParams,
  dims: MonitorDimensionsMeters,
  eyeHeight: number,
  monitorCenterY: number,
  tiltPoint: (pt: THREE.Vector3) => THREE.Vector3,
): THREE.Group {
  const group = new THREE.Group();
  const redHex = 0xdc2626;
  const blueHex = 0x2563eb;
  const amberHex = 0xd97706;

  const topCenter = tiltPoint(new THREE.Vector3(0, monitorCenterY + dims.height / 2, -dims.distance));
  const bottomCenter = tiltPoint(new THREE.Vector3(0, monitorCenterY - dims.height / 2, -dims.distance));

  // Highlight center-screen vertical profile & eye origin on top of side monitors in triple-monitor Side View
  addSolidSegments(group, [bottomCenter.clone(), topCenter.clone()], blueHex, 0.9);
  const eyeDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 14, 12),
    new THREE.MeshBasicMaterial({ color: redHex, depthTest: false, depthWrite: false }),
  );
  eyeDot.position.set(0, eyeHeight, 0);
  eyeDot.renderOrder = 999;
  group.add(eyeDot);

  // 1. Horizontal Eye-to-Screen Distance line (from eye straight horizontally to monitor X/Z plane)
  addDashedSegment(
    group,
    new THREE.Vector3(0, eyeHeight, 0),
    new THREE.Vector3(0, eyeHeight, -dims.distance),
    redHex,
  );
  addSolidSegments(
    group,
    [
      new THREE.Vector3(0, eyeHeight - 0.035, 0),
      new THREE.Vector3(0, eyeHeight + 0.035, 0),
      new THREE.Vector3(0, eyeHeight - 0.035, -dims.distance),
      new THREE.Vector3(0, eyeHeight + 0.035, -dims.distance),
    ],
    redHex,
    0.8,
  );

  const distLabel = createDimensionLabelSprite(
    `${Math.round(params.distanceToScreen)} cm`,
    '#b91c1c',
    'rgba(220, 38, 38, 0.55)',
    0.035,
  );
  // Keep distance label on the opposite side of the eye line from the shifted vFOV cone
  const distLabelY =
    params.monitorHeightOffset > 0 ? eyeHeight - 0.068 : eyeHeight + 0.068;
  distLabel.position.set(0, distLabelY, -dims.distance * 0.52);
  group.add(distLabel);

  // 2. Vertical FOV angle callout cleanly inside the blue vFOV cone
  const vFovLabel = createDimensionLabelSprite(
    `${Math.round(params.vFovDeg)}°`,
    '#1d4ed8',
    'rgba(37, 99, 235, 0.6)',
    0.035,
  );
  const vFovY =
    params.monitorHeightOffset === 0
      ? eyeHeight - 0.062
      : eyeHeight + (monitorCenterY - eyeHeight) * 0.36;
  vFovLabel.position.set(0, vFovY, -dims.distance * 0.34);
  group.add(vFovLabel);

  // 3. Monitor Height dimension line behind the monitor (matching 2D Side View height calibration!)
  const calibZ = Math.min(topCenter.z, bottomCenter.z) - 0.20;
  const monHeightOuterCm = (dims.height + 0.033) * 100; // active height + top/bottom bezel

  addDashedSegment(
    group,
    new THREE.Vector3(0, bottomCenter.y, calibZ),
    new THREE.Vector3(0, topCenter.y, calibZ),
    blueHex,
  );
  addSolidSegments(
    group,
    [
      new THREE.Vector3(0, topCenter.y, topCenter.z),
      new THREE.Vector3(0, topCenter.y, calibZ - 0.045),
      new THREE.Vector3(0, bottomCenter.y, bottomCenter.z),
      new THREE.Vector3(0, bottomCenter.y, calibZ - 0.045),
    ],
    blueHex,
    0.75,
  );

  const heightLabel = createDimensionLabelSprite(
    `${monHeightOuterCm.toFixed(1)} cm`,
    '#1d4ed8',
    'rgba(37, 99, 235, 0.55)',
    0.035,
  );
  heightLabel.position.set(0, (topCenter.y + bottomCenter.y) / 2, calibZ - 0.14);
  group.add(heightLabel);

  // 4. Monitor Height Offset & Recommended / Applied Tilt indicator when vertically shifted
  if (params.monitorHeightOffset !== 0) {
    const offZ = -dims.distance + 0.045;
    addDashedSegment(
      group,
      new THREE.Vector3(0, eyeHeight, offZ),
      new THREE.Vector3(0, monitorCenterY, offZ),
      amberHex,
      0.02,
      0.015,
    );
    addSolidSegments(
      group,
      [
        new THREE.Vector3(0, eyeHeight, offZ - 0.025),
        new THREE.Vector3(0, eyeHeight, offZ + 0.025),
        new THREE.Vector3(0, monitorCenterY, offZ - 0.025),
        new THREE.Vector3(0, monitorCenterY, offZ + 0.025),
      ],
      amberHex,
      0.85,
    );

    // Draw eye-to-monitor-center sightline + angle arc, and vertical plumb + tilt arc when physically tilted
    const actualTiltRad = Math.atan2(monitorCenterY - eyeHeight, Math.max(dims.distance, 0.1));
    addDashedSegment(
      group,
      new THREE.Vector3(0, eyeHeight, 0),
      new THREE.Vector3(0, monitorCenterY, -dims.distance),
      amberHex,
      0.025,
      0.018,
    );
    if (Math.abs(actualTiltRad) > 0.008) {
      const eyeArcR = Math.min(0.22, dims.distance * 0.36);
      const segs = 16;
      const eyeArcVerts: THREE.Vector3[] = [];
      for (let i = 0; i < segs; i++) {
        const a0 = (actualTiltRad * i) / segs;
        const a1 = (actualTiltRad * (i + 1)) / segs;
        eyeArcVerts.push(
          new THREE.Vector3(0, eyeHeight + Math.sin(a0) * eyeArcR, -Math.cos(a0) * eyeArcR),
          new THREE.Vector3(0, eyeHeight + Math.sin(a1) * eyeArcR, -Math.cos(a1) * eyeArcR),
        );
      }
      addSolidSegments(group, eyeArcVerts, amberHex, 0.92);
    }

    if (params.applyMonitorTilt && Math.abs(actualTiltRad) > 0.008) {
      const halfH = dims.height / 2;
      // Vertical plumb line through monitor center so physical tilt angle is directly readable
      addDashedSegment(
        group,
        new THREE.Vector3(0, monitorCenterY - halfH - 0.05, -dims.distance),
        new THREE.Vector3(0, monitorCenterY + halfH + 0.05, -dims.distance),
        0x64748b,
        0.02,
        0.016,
      );
      const tiltArcR = Math.min(halfH * 0.7, 0.16);
      const segs = 14;
      const tiltArcVerts: THREE.Vector3[] = [];
      for (let i = 0; i < segs; i++) {
        const a0 = (actualTiltRad * i) / segs;
        const a1 = (actualTiltRad * (i + 1)) / segs;
        tiltArcVerts.push(
          new THREE.Vector3(
            0,
            monitorCenterY + Math.cos(a0) * tiltArcR,
            -dims.distance + Math.sin(a0) * tiltArcR,
          ),
          new THREE.Vector3(
            0,
            monitorCenterY + Math.cos(a1) * tiltArcR,
            -dims.distance + Math.sin(a1) * tiltArcR,
          ),
        );
      }
      addSolidSegments(group, tiltArcVerts, amberHex, 0.95);
    }

    const signH = params.monitorHeightOffset > 0 ? '+' : '';
    const signT = params.recommendedTiltDeg > 0 ? '+' : '';
    const tiltCaption = params.applyMonitorTilt
      ? `${signH}${params.monitorHeightOffset}cm · 倾角 ${signT}${params.recommendedTiltDeg.toFixed(1)}°`
      : `${signH}${params.monitorHeightOffset}cm · 建议 ${signT}${params.recommendedTiltDeg.toFixed(1)}°`;
    const offsetLabel = createDimensionLabelSprite(
      tiltCaption,
      '#b45309',
      'rgba(217, 119, 6, 0.65)',
      0.032,
    );
    // Place offset/tilt badge cleanly above (or below) the monitor so it never overlaps vFOV/distance at small offsets
    const labelY =
      params.monitorHeightOffset > 0
        ? topCenter.y + 0.065
        : bottomCenter.y - 0.065;
    offsetLabel.position.set(0, labelY, -dims.distance);
    group.add(offsetLabel);
  }

  return group;
}

/**
 * Cleanly disposes all geometries, materials, and canvas textures inside a dimension group.
 */
export function disposeDimensionGroup(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Sprite) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      } else if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.LineSegments
      ) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }
}
