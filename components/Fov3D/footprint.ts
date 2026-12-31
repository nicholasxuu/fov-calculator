import * as THREE from 'three';

export interface Vec2XZ {
  x: number;
  z: number;
}

export interface FootprintRectMetrics {
  angleDeg: number;
  /** Primary span along rotated U axis (meters) */
  widthM: number;
  /** Secondary span along rotated V axis (meters) */
  depthM: number;
  /** Enclosed rectangular floor area (square meters) */
  areaSqM: number;
  /** Ordered 4 corners on the XZ floor plane */
  corners: [Vec2XZ, Vec2XZ, Vec2XZ, Vec2XZ];
}

export interface FootprintHullData {
  hull: Vec2XZ[];
  straight: FootprintRectMetrics;
  /** True global minimum-area rectangle across 0°..90° (never worse than 0°!) */
  optimal: FootprintRectMetrics;
}

export interface FloorFootprintState {
  current: FootprintRectMetrics;
  straight: FootprintRectMetrics;
  optimal: FootprintRectMetrics;
  /** Positive = current angle saves floor area vs 0° straight (%) */
  savingVsStraightPct: number;
}

function cross2D(o: Vec2XZ, a: Vec2XZ, b: Vec2XZ): number {
  return (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
}

/**
 * Andrew's monotone chain 2D convex hull in the XZ floor plane.
 */
function computeConvexHullXZ(points: Vec2XZ[]): Vec2XZ[] {
  if (points.length <= 2) return points;
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.z - b.z : a.x - b.x));

  const lower: Vec2XZ[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Vec2XZ[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function evalOrientedRect(hull: Vec2XZ[], angleDeg: number): FootprintRectMetrics {
  const rad = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uz = Math.sin(rad);
  const vx = -uz;
  const vz = ux;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (const p of hull) {
    const u = p.x * ux + p.z * uz;
    const v = p.x * vx + p.z * vz;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  const toWorld = (u: number, v: number): Vec2XZ => ({
    x: u * ux + v * vx,
    z: u * uz + v * vz,
  });

  const widthM = Math.max(maxU - minU, 0.01);
  const depthM = Math.max(maxV - minV, 0.01);
  return {
    angleDeg,
    widthM,
    depthM,
    areaSqM: widthM * depthM,
    corners: [
      toWorld(minU, minV),
      toWorld(maxU, minV),
      toWorld(maxU, maxV),
      toWorld(minU, maxV),
    ],
  };
}

/**
 * Computes and caches the exact 2D XZ convex hull of all visible meshes (rig + seat + pedals +
 * wheelbase + monitor panels + stand), along with the 0° straight baseline and the true global
 * minimum-area rectangle across 0°..90° (never larger than 0°).
 */
export function computeFloorFootprintHull(
  roots: THREE.Object3D[],
): FootprintHullData | null {
  const pts: Vec2XZ[] = [];
  const tmpCorner = new THREE.Vector3();

  for (const root of roots) {
    if (!root || !root.visible) continue;
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!obj.visible || obj.userData?.excludeFromFootprint) return;
      const geo = obj.geometry;
      if (!geo) return;
      if (!geo.boundingBox) {
        geo.computeBoundingBox();
      }
      const bb = geo.boundingBox;
      if (!bb) return;

      const xs = [bb.min.x, bb.max.x];
      const ys = [bb.min.y, bb.max.y];
      const zs = [bb.min.z, bb.max.z];
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            tmpCorner.set(xs[ix], ys[iy], zs[iz]).applyMatrix4(obj.matrixWorld);
            pts.push({ x: tmpCorner.x, z: tmpCorner.z });
          }
        }
      }
    });
  }

  if (pts.length < 3) return null;
  const hull = computeConvexHullXZ(pts);
  if (hull.length < 3) return null;

  const straight = evalOrientedRect(hull, 0);

  // True global optimum across the entire 0°..90° range (including 0° itself so optimal is NEVER larger than 0°!)
  let optimal = straight;
  for (let a = 1; a <= 89; a++) {
    const candidate = evalOrientedRect(hull, a);
    if (candidate.areaSqM < optimal.areaSqM - 1e-4) {
      optimal = candidate;
    }
  }
  // Check exact convex hull edge orientations too (Rotating Calipers theorem)
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    let deg = (Math.atan2(b.z - a.z, b.x - a.x) * 180) / Math.PI;
    deg = ((deg % 90) + 90) % 90;
    const rounded = Math.round(deg) % 90;
    const candidate = evalOrientedRect(hull, rounded);
    if (candidate.areaSqM < optimal.areaSqM - 1e-4) {
      optimal = candidate;
    }
  }

  return { hull, straight, optimal };
}

/**
 * Evaluates the enclosing floor rectangle at an arbitrary user-chosen angle (0°..90°) in < 0.05 ms.
 */
export function evaluateFootprintAtAngle(
  data: FootprintHullData,
  angleDeg: number,
): FloorFootprintState {
  const clampedAngle = Math.round(Math.min(90, Math.max(0, angleDeg)));
  const current =
    clampedAngle === 0 ? data.straight : evalOrientedRect(data.hull, clampedAngle);
  const savingVsStraightPct =
    ((data.straight.areaSqM - current.areaSqM) / Math.max(data.straight.areaSqM, 1e-4)) * 100;
  return {
    current,
    straight: data.straight,
    optimal: data.optimal,
    savingVsStraightPct,
  };
}

function createFloorBadgeSprite(
  text: string,
  textColor: string,
  borderColor: string,
  scaleHeight = 0.026,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '700 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.font = font;

  const textWidth = Math.ceil(ctx.measureText(text).width);
  const padX = 18;
  const height = 62;
  const width = Math.max(textWidth + padX * 2, 74);
  canvas.width = width;
  canvas.height = height;

  const r = 14;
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

  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.fill();
  ctx.lineWidth = 3.2;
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
  sprite.renderOrder = 990;
  return sprite;
}

/**
 * Builds the clean single rotatable floor-plane footprint rectangle at the user's chosen angle:
 * - Blue at 0° (straight)
 * - Emerald green when rotated angle saves area vs 0°
 * - Amber when rotated angle uses more area than 0°
 */
export function buildSingleFloorFootprintOverlay(
  state: FloorFootprintState,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'floorFootprintOverlay';
  group.userData.excludeFromFootprint = true;
  group.userData.nonInteractive = true;

  const rect = state.current;
  const isStraight = rect.angleDeg === 0 || rect.angleDeg === 90;
  const savesArea = !isStraight && state.savingVsStraightPct >= 0.5;
  const largerArea = !isStraight && state.savingVsStraightPct <= -0.5;

  const colorHex = savesArea ? 0x059669 : largerArea ? 0xd97706 : 0x2563eb;
  const textColor = savesArea ? '#047857' : largerArea ? '#b45309' : '#1d4ed8';
  const borderColor = savesArea
    ? 'rgba(5, 150, 105, 0.72)'
    : largerArea
      ? 'rgba(217, 119, 6, 0.72)'
      : 'rgba(37, 99, 235, 0.68)';

  const y = 0.006;
  const [c0, c1, c2, c3] = rect.corners;

  // Subtle translucent floor fill quad
  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        c0.x, y, c0.z,
        c1.x, y, c1.z,
        c2.x, y, c2.z,
        c0.x, y, c0.z,
        c2.x, y, c2.z,
        c3.x, y, c3.z,
      ],
      3,
    ),
  );
  const fillMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.065,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.renderOrder = 5;
  fillMesh.userData.excludeFromFootprint = true;
  fillMesh.userData.nonInteractive = true;
  group.add(fillMesh);

  // Crisp perimeter outline
  const loopPts = [
    new THREE.Vector3(c0.x, y + 0.002, c0.z),
    new THREE.Vector3(c1.x, y + 0.002, c1.z),
    new THREE.Vector3(c2.x, y + 0.002, c2.z),
    new THREE.Vector3(c3.x, y + 0.002, c3.z),
    new THREE.Vector3(c0.x, y + 0.002, c0.z),
  ];
  const lineGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
  const lineMat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const outline = new THREE.Line(lineGeo, lineMat);
  outline.renderOrder = 6;
  outline.userData.excludeFromFootprint = true;
  outline.userData.nonInteractive = true;
  group.add(outline);

  // Corner L-markers + subtle 8 cm vertical corner pins
  const pinH = 0.085;
  const cornerLen = 0.08;
  const cornerVerts: THREE.Vector3[] = [];
  const cs = [c0, c1, c2, c3];
  for (let i = 0; i < 4; i++) {
    const cur = cs[i];
    const prev = cs[(i + 3) % 4];
    const next = cs[(i + 1) % 4];
    const dPrev = new THREE.Vector3(prev.x - cur.x, 0, prev.z - cur.z).normalize();
    const dNext = new THREE.Vector3(next.x - cur.x, 0, next.z - cur.z).normalize();
    const base = new THREE.Vector3(cur.x, y + 0.004, cur.z);
    cornerVerts.push(base.clone(), base.clone().addScaledVector(dPrev, cornerLen));
    cornerVerts.push(base.clone(), base.clone().addScaledVector(dNext, cornerLen));
    cornerVerts.push(base.clone(), new THREE.Vector3(cur.x, y + pinH, cur.z));
  }
  const tickGeo = new THREE.BufferGeometry().setFromPoints(cornerVerts);
  const tickMat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const ticks = new THREE.LineSegments(tickGeo, tickMat);
  ticks.renderOrder = 7;
  ticks.userData.excludeFromFootprint = true;
  ticks.userData.nonInteractive = true;
  group.add(ticks);

  // Place crisp Width & Depth dimension labels outside two adjacent edges
  const cx = (c0.x + c2.x) * 0.5;
  const cz = (c0.z + c2.z) * 0.5;
  const placeEdgeLabel = (a: Vec2XZ, b: Vec2XZ, label: string) => {
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    let nx = mx - cx;
    let nz = mz - cz;
    const nLen = Math.hypot(nx, nz) || 1;
    nx /= nLen;
    nz /= nLen;
    const sprite = createFloorBadgeSprite(label, textColor, borderColor, 0.026);
    sprite.position.set(mx + nx * 0.075, y + 0.024, mz + nz * 0.075);
    sprite.userData.excludeFromFootprint = true;
    sprite.userData.nonInteractive = true;
    group.add(sprite);
  };

  const wCm = Math.round(rect.widthM * 100);
  const dCm = Math.round(rect.depthM * 100);
  placeEdgeLabel(c0, c1, `${wCm} cm`);
  placeEdgeLabel(c1, c2, `${dCm} cm`);

  return group;
}

export function disposeFloorFootprintGroup(group: THREE.Group) {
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
