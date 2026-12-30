import * as THREE from 'three';
import { RigPartOverrides, SolvedRigGeometry } from './types';

export type SelectablePartId =
  | 'main-frame'
  | 'wheel-uprights'
  | 'wheel-deck'
  | 'wheelbase-adapter'
  | 'pedal-deck'
  | 'seat'
  | 'monitor';

export type GizmoTargetKey =
  | keyof RigPartOverrides
  | 'monitorDistanceCm'
  | 'monitorHeightOffsetCm';

export interface GizmoDragDescriptor {
  partId: SelectablePartId;
  overrideKey: GizmoTargetKey;
  label: string;
  unit: 'mm' | '°' | 'cm';
  step: number;
  kind: 'translate' | 'tilt';
  /** Unit axis in Three.js world space along which positive drag increases the parameter */
  worldAxis: THREE.Vector3;
  /** Parameter units per 1.0 world meter of drag along worldAxis */
  scalePerMeter: number;
  originWorld: THREE.Vector3;
}

export const PART_DISPLAY_INFO: Record<
  SelectablePartId,
  { name: string; hint: string }
> = {
  'main-frame': {
    name: '主底框纵梁（双侧镜像）',
    hint: '拖动红箭头调内宽 · 拖动蓝箭头调总长',
  },
  'wheel-uprights': {
    name: '方向盘双立柱（双侧镜像）',
    hint: '拖动绿箭头调立柱高度 · 拖动蓝箭头调前后位置',
  },
  'wheel-deck': {
    name: '方向盘平装横梁',
    hint: '拖动绿箭头调横梁高度 · 拖动蓝箭头调立柱前后',
  },
  'wheelbase-adapter': {
    name: '基座可调倾角转接支架',
    hint: '上下拖动橙色弧形箭头调基座倾角（平横梁保持水平）',
  },
  'pedal-deck': {
    name: '踏板架与立柱（双侧镜像）',
    hint: '拖动绿/蓝/橙箭头调踏板高度、前后位置与倾角',
  },
  seat: {
    name: '赛车座椅与滑轨',
    hint: '拖动蓝箭头前后滑动 · 拖动绿箭头调座面高度',
  },
  monitor: {
    name: '参考显示器（干涉检测）',
    hint: '拖动绿箭头调屏幕高度偏移 · 拖动蓝箭头调眼屏距',
  },
};

export const GIZMO_DEFAULT_OPACITY = 0.64;
export const GIZMO_ACTIVE_OPACITY = 0.96;

/**
 * Builds a sleek translucent bi-directional CAD arrow along `worldAxis`
 * centered at `originWorld`, with a wider invisible hit-volume for easy grabbing.
 */
function createBidirectionalArrowHandle(
  desc: GizmoDragDescriptor,
  colorHex: number,
  halfLength = 0.14,
): THREE.Group {
  const handle = new THREE.Group();
  handle.position.copy(desc.originWorld);
  handle.userData.gizmo = desc;

  // Align local +Y with worldAxis
  const dir = desc.worldAxis.clone().normalize();
  handle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

  const visualMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: GIZMO_DEFAULT_OPACITY,
    depthTest: false,
    depthWrite: false,
  });

  const shaftLen = Math.max(halfLength * 2 - 0.085, 0.06);
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, shaftLen, 16),
    visualMat,
  );
  shaft.renderOrder = 960;
  shaft.userData.gizmo = desc;
  shaft.userData.gizmoVisual = true;
  handle.add(shaft);

  // Positive-direction cone tip
  const conePos = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.062, 18), visualMat);
  conePos.position.y = shaftLen / 2 + 0.031;
  conePos.renderOrder = 960;
  conePos.userData.gizmo = desc;
  conePos.userData.gizmoVisual = true;
  handle.add(conePos);

  // Negative-direction cone tip
  const coneNeg = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.062, 18), visualMat);
  coneNeg.rotation.z = Math.PI;
  coneNeg.position.y = -(shaftLen / 2 + 0.031);
  coneNeg.renderOrder = 960;
  coneNeg.userData.gizmo = desc;
  coneNeg.userData.gizmoVisual = true;
  handle.add(coneNeg);

  // Center pivot ring
  const ring = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), visualMat);
  ring.renderOrder = 960;
  ring.userData.gizmo = desc;
  ring.userData.gizmoVisual = true;
  handle.add(ring);

  // Generous invisible hit cylinder for effortless mouse & touch picking
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, halfLength * 2 + 0.06, 12),
    hitMat,
  );
  hitMesh.renderOrder = 961;
  hitMesh.userData.gizmo = desc;
  handle.add(hitMesh);

  return handle;
}

/**
 * Builds a translucent curved amber pitch-tilt gizmo arc in the YZ plane
 * (mounted cleanly on the +X side of the wheelbase adapter or pedal tray).
 */
function createTiltArcHandle(
  desc: GizmoDragDescriptor,
  colorHex = 0xf59e0b,
  radius = 0.135,
): THREE.Group {
  const handle = new THREE.Group();
  handle.position.copy(desc.originWorld);
  handle.userData.gizmo = desc;

  const visualMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: GIZMO_DEFAULT_OPACITY,
    depthTest: false,
    depthWrite: false,
  });

  // Rotate torus from XY into YZ plane (around Y by +90°)
  const arcHolder = new THREE.Group();
  arcHolder.rotation.y = Math.PI / 2;
  handle.add(arcHolder);

  const arcSpan = Math.PI * 0.44;
  const arcStart = -arcSpan / 2;
  const arcMesh = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.011, 12, 28, arcSpan),
    visualMat,
  );
  arcMesh.rotation.z = arcStart;
  arcMesh.renderOrder = 960;
  arcMesh.userData.gizmo = desc;
  arcMesh.userData.gizmoVisual = true;
  arcHolder.add(arcMesh);

  // Top & bottom tangent cone arrowheads on the curved arc
  for (const endSign of [-1, 1]) {
    const theta = endSign * (arcSpan / 2);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.052, 16), visualMat);
    cone.position.set(radius * Math.cos(theta), radius * Math.sin(theta), 0);
    // Tangent along increasing theta is (-sin(theta), cos(theta)); cone points along +Y
    const tangent = new THREE.Vector3(
      -Math.sin(theta) * endSign,
      Math.cos(theta) * endSign,
      0,
    ).normalize();
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    cone.renderOrder = 960;
    cone.userData.gizmo = desc;
    cone.userData.gizmoVisual = true;
    arcHolder.add(cone);
  }

  // Generous invisible hit torus for effortless drag grabbing
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const hitArc = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.044, 10, 20, arcSpan + 0.12),
    hitMat,
  );
  hitArc.rotation.z = arcStart - 0.06;
  hitArc.renderOrder = 961;
  hitArc.userData.gizmo = desc;
  arcHolder.add(hitArc);

  return handle;
}

export interface MonitorGizmoContext {
  centerWorld: THREE.Vector3;
  chordWidthM: number;
  heightM: number;
}

/**
 * Builds the contextual translucent 3D gizmo handles for the currently selected rig part.
 */
export function buildPartGizmoGroup(
  partId: SelectablePartId,
  design: SolvedRigGeometry,
  monitorCtx?: MonitorGizmoContext | null,
): THREE.Group {
  const group = new THREE.Group();
  const MM = 0.001;
  const halfLenM = (design.frameLengthMm * 0.5) * MM;
  const toWorldZ = (zMm: number) => halfLenM - zMm * MM;

  const railCenterXM = design.railCenterXMm * MM;
  const uprightCenterXM = design.wheelUprightCenterXMm * MM;
  const railTopYM = design.railTopYMm * MM;
  const uprightZM = toWorldZ(design.wheelUprightZMm);
  const uprightTopYM = railTopYM + design.wheelUprightHeightMm * MM;
  const deckCenterYM = design.wheelDeckHeightMm * MM;
  const pedalCenterZM = toWorldZ(design.pedalOffsetZMm);
  const pedalDeckYM = design.pedalDeckYMm * MM;
  const seatCenterZM = toWorldZ(design.seatCenterZMm);
  const seatBaseYM = design.seatBaseYMm * MM;

  const GREEN_Y = 0x10b981;
  const BLUE_Z = 0x3b82f6;
  const RED_X = 0xef4444;
  const AMBER_TILT = 0xf59e0b;

  if (partId === 'wheel-uprights') {
    // 1) Vertical height arrow at top of +X upright
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'wheelUprightHeightMm',
          label: '方向盘立柱高度',
          unit: 'mm',
          step: 10,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 1, 0),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(uprightCenterXM + 0.06, uprightTopYM + 0.03, uprightZM),
        },
        GREEN_Y,
        0.13,
      ),
    );
    // 2) Fore-aft arrow along rail (forward rig +Z === world -Z)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'wheelUprightZMm',
          label: '立柱前后位置',
          unit: 'mm',
          step: 10,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 0, -1),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(uprightCenterXM + 0.07, railTopYM + 0.14, uprightZM),
        },
        BLUE_Z,
        0.15,
      ),
    );
  } else if (partId === 'wheel-deck') {
    // 1) Up/Down flat crossbeam height
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'wheelDeckHeightMm',
          label: '方向盘平横梁高度',
          unit: 'mm',
          step: 5,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 1, 0),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(0, deckCenterYM - 0.04, uprightZM + 0.06),
        },
        GREEN_Y,
        0.13,
      ),
    );
    // 2) Fore/Aft shift (moves linked uprights + crossbeam together!)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'wheelUprightZMm',
          label: '立柱与横梁前后',
          unit: 'mm',
          step: 10,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 0, -1),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(railCenterXM + 0.07, deckCenterYM, uprightZM),
        },
        BLUE_Z,
        0.14,
      ),
    );
  } else if (partId === 'wheelbase-adapter') {
    // Curved amber tilt arc on the +X side of the wheelbase adapter
    group.add(
      createTiltArcHandle(
        {
          partId,
          overrideKey: 'wheelbaseTiltDeg',
          label: '基座转接支架倾角',
          unit: '°',
          step: 1,
          kind: 'tilt',
          worldAxis: new THREE.Vector3(0, 1, 0),
          scalePerMeter: 115,
          originWorld: new THREE.Vector3(
            0.16,
            design.wheelDeckTopYMm * MM + 0.055,
            uprightZM + 0.03,
          ),
        },
        AMBER_TILT,
        0.14,
      ),
    );
  } else if (partId === 'pedal-deck') {
    // 1) Pedal riser upright height (Y)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'pedalUprightHeightMm',
          label: '踏板支架立柱高度',
          unit: 'mm',
          step: 5,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 1, 0),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(railCenterXM + 0.07, pedalDeckYM + 0.09, pedalCenterZM),
        },
        GREEN_Y,
        0.13,
      ),
    );
    // 2) Pedal fore-aft position (Z)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'pedalOffsetZMm',
          label: '踏板前后位置',
          unit: 'mm',
          step: 10,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 0, -1),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(railCenterXM + 0.07, railTopYM + 0.04, pedalCenterZM),
        },
        BLUE_Z,
        0.14,
      ),
    );
    // 3) Pedal tilt arc (Amber)
    group.add(
      createTiltArcHandle(
        {
          partId,
          overrideKey: 'pedalTiltDeg',
          label: '踏板托盘倾角',
          unit: '°',
          step: 1,
          kind: 'tilt',
          worldAxis: new THREE.Vector3(0, 1, 0),
          scalePerMeter: 120,
          originWorld: new THREE.Vector3(railCenterXM + 0.05, pedalDeckYM + 0.04, pedalCenterZM - 0.14),
        },
        AMBER_TILT,
        0.125,
      ),
    );
  } else if (partId === 'seat') {
    // 1) Seat slider fore-aft (Z)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'seatOffsetZMm',
          label: '座椅滑轨前后',
          unit: 'mm',
          step: 5,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 0, -1),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(railCenterXM + 0.07, seatBaseYM + 0.06, seatCenterZM),
        },
        BLUE_Z,
        0.14,
      ),
    );
    // 2) Seat height (Y)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'seatRailHeightMm',
          label: '座椅坐垫高度',
          unit: 'mm',
          step: 5,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 1, 0),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(railCenterXM + 0.07, seatBaseYM + 0.24, seatCenterZM + 0.12),
        },
        GREEN_Y,
        0.13,
      ),
    );
  } else if (partId === 'main-frame') {
    // 1) Frame inner width (X — dragging +X widens symmetric frame by 2x!)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'frameInnerWidthMm',
          label: '底框内宽（双侧镜像）',
          unit: 'mm',
          step: 10,
          kind: 'translate',
          worldAxis: new THREE.Vector3(1, 0, 0),
          scalePerMeter: 2000,
          originWorld: new THREE.Vector3(railCenterXM + 0.06, design.railCenterYMm * MM, 0),
        },
        RED_X,
        0.13,
      ),
    );
    // 2) Frame total length (Z at front end)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'frameLengthMm',
          label: '底框总长',
          unit: 'mm',
          step: 10,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 0, -1),
          scalePerMeter: 1000,
          originWorld: new THREE.Vector3(0, design.railCenterYMm * MM, toWorldZ(design.frameLengthMm) - 0.08),
        },
        BLUE_Z,
        0.14,
      ),
    );
  } else if (partId === 'monitor' && monitorCtx) {
    // 1) Monitor vertical height offset (Y, cm)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'monitorHeightOffsetCm',
          label: '显示器高度偏移',
          unit: 'cm',
          step: 1,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 1, 0),
          scalePerMeter: 100,
          originWorld: new THREE.Vector3(
            0,
            monitorCtx.centerWorld.y + monitorCtx.heightM * 0.5 + 0.09,
            monitorCtx.centerWorld.z,
          ),
        },
        GREEN_Y,
        0.14,
      ),
    );
    // 2) Eye-to-screen distance (world -Z moves screen farther forward from driver)
    group.add(
      createBidirectionalArrowHandle(
        {
          partId,
          overrideKey: 'monitorDistanceCm',
          label: '眼屏距',
          unit: 'cm',
          step: 1,
          kind: 'translate',
          worldAxis: new THREE.Vector3(0, 0, -1),
          scalePerMeter: 100,
          originWorld: new THREE.Vector3(
            0,
            monitorCtx.centerWorld.y - monitorCtx.heightM * 0.5 - 0.06,
            monitorCtx.centerWorld.z - 0.06,
          ),
        },
        BLUE_Z,
        0.15,
      ),
    );
  }

  return group;
}

/**
 * Helper to highlight or dim a specific gizmo handle on hover / active drag.
 */
export function setGizmoHoverState(
  gizmoGroup: THREE.Group,
  activeKey: GizmoTargetKey | null,
) {
  gizmoGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData?.gizmoVisual) {
      const desc = obj.userData.gizmo as GizmoDragDescriptor | undefined;
      const mat = obj.material as THREE.MeshBasicMaterial;
      if (!desc) return;
      mat.opacity =
        activeKey && desc.overrideKey === activeKey
          ? GIZMO_ACTIVE_OPACITY
          : GIZMO_DEFAULT_OPACITY;
    }
  });
}
