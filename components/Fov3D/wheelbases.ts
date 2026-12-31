import * as THREE from 'three';

export type WheelbaseId =
  | 'simagic-alpha-mini'
  | 'simagic-alpha'
  | 'simagic-alpha-evo-sport'
  | 'simagic-alpha-evo'
  | 'simagic-alpha-evo-pro'
  | 'simagic-alpha-evo-ultra'
  | 'moza-r5s-pro'
  | 'moza-r16-ultra'
  | 'conspit-ares-apex'
  | 'conspit-ares-12'
  | 'conspit-ares-20-platinum'
  | 'fanatec-dd-pro'
  | 'fanatec-dd-plus'
  | 'fanatec-dd-extreme'
  | 'thrustmaster-t598'
  | 'logitech-rs50'
  | 'simucube-3-pro'
  | 'simucube-3-ultimate';

export type WheelbaseStyle =
  | 'simagic-alpha'
  | 'simagic-evo'
  | 'moza-compact'
  | 'moza-ultra'
  | 'conspit-ares'
  | 'fanatec-dd'
  | 'thrustmaster-t598'
  | 'logitech-rs50'
  | 'simucube-3';

export interface WheelbaseSpec {
  id: WheelbaseId;
  brand: string;
  name: string;
  torqueNm: string;
  totalLengthMm: number; // Total depth from QR front tip to rear housing tail (mm)
  bodyLengthMm: number;  // Main motor housing depth (mm)
  shaftLengthMm: number; // Front shaft + QR protrusion forward of motor housing (mm)
  widthMm: number;
  heightMm: number;
  /** Vertical offset (mm) of housing center relative to steering shaft center (usually 0; negative for tall bottom-heavy bases like T598) */
  bodyCenterOffsetYMm?: number;
  style: WheelbaseStyle;
  accentColor: number;
}

// Steering wheel ergonomic anchor constants (kept identical across all wheelbases so
// the 320 mm rim stays at the driver's natural reach while each wheelbase extends forward).
export const WHEEL_TILT_RAD = -0.18; // ~10.3° upward tilt toward driver's eyes
export const WHEEL_RIM_OFFSET_Y = -0.187; // relative to EYE_HEIGHT (top of 320 mm rim ~3 cm below eye level)
export const WHEEL_RIM_Z = -0.376; // 37.6 cm from eyes (calibrates Simagic Alpha rear tail to exact 69.0 cm)
export const WHEEL_DISH_M = 0.030; // legacy baseline total offset (0 mm flat dish + 30 mm standard hub)

export interface SteeringWheelConfig {
  /** Outer rim diameter in mm (260 - 360 mm; e.g. G25 280, GT DD Pro 280, GT 320, Rally 330, 14" 350) */
  diameterMm: number;
  /** Rim cone dish depth from 6-bolt center mount forward to grip plane (0 = flat, 35 = semi, 65 = mid, 90 = deep) */
  dishMm: number;
  /** Wheel-side hub / button-box / QR / extension spacer axial depth behind 6-bolt plane (0 - 120 mm, default 30) */
  hubOffsetMm: number;
}

export const DEFAULT_STEERING_WHEEL_CONFIG: SteeringWheelConfig = {
  diameterMm: 320,
  dishMm: 0,
  hubOffsetMm: 30,
};

export interface SteeringWheelPreset {
  id: string;
  label: string;
  shortLabel: string;
  diameterMm: number;
  dishMm: number;
  hubOffsetMm: number;
  note: string;
}

export const STEERING_WHEEL_PRESETS: SteeringWheelPreset[] = [
  {
    id: 'logitech-g25',
    label: 'Logitech G25 / G27 (280mm 小盘)',
    shortLabel: 'G25 280mm',
    diameterMm: 280,
    dishMm: 0,
    hubOffsetMm: 20,
    note: '11寸经典小圆盘 · 三辐平盘',
  },
  {
    id: 'fanatec-gt-dd-pro',
    label: 'Fanatec GT DD Pro 盘 (280mm)',
    shortLabel: 'GT DD Pro 280mm',
    diameterMm: 280,
    dishMm: 0,
    hubOffsetMm: 35,
    note: 'Gran Turismo 专用盘 · 紧凑 CSL 盘芯',
  },
  {
    id: 'formula-290',
    label: 'Formula / GT3 290mm (GT Neo / KS)',
    shortLabel: 'Formula 290mm',
    diameterMm: 290,
    dishMm: 0,
    hubOffsetMm: 40,
    note: '方程式 / 紧凑 GT3 蝴蝶盘尺寸',
  },
  {
    id: 'gt-300',
    label: 'GT3 300mm 竞技盘 (300GT / RS)',
    shortLabel: 'GT3 300mm',
    diameterMm: 300,
    dishMm: 0,
    hubOffsetMm: 45,
    note: '主流 GT3 竞技尺寸',
  },
  {
    id: 'gt-320',
    label: '320mm 标准 GT 圆盘（默认）',
    shortLabel: '标准 320mm',
    diameterMm: 320,
    dishMm: 0,
    hubOffsetMm: 30,
    note: '标准 GT / 街车通用盘径 · 平盘',
  },
  {
    id: 'rally-330',
    label: '330mm 拉力 / 街车盘 (OMP / MOZA CS)',
    shortLabel: '330mm 拉力',
    diameterMm: 330,
    dishMm: 65,
    hubOffsetMm: 45,
    note: '330 mm 经典拉力盘 · 65 mm 中凹',
  },
  {
    id: 'deep-14inch-350',
    label: '14寸 / 350mm 深凹大盘 (Drift / 拟真)',
    shortLabel: '14寸 350mm',
    diameterMm: 350,
    dishMm: 90,
    hubOffsetMm: 40,
    note: '14 英寸房车/漂移大盘 · 90 mm 深凹',
  },
];

export interface WheelOffsetPreset {
  id: string;
  label: string;
  mm: number;
  note: string;
}

export const WHEEL_DISH_PRESETS: WheelOffsetPreset[] = [
  { id: 'flat', label: '平盘', mm: 0, note: 'GT / 方程式 / G25' },
  { id: 'semi', label: '微凹', mm: 35, note: '轻度运动盘' },
  { id: 'mid', label: '中凹', mm: 65, note: '拉力 / OMP 65mm' },
  { id: 'deep', label: '深凹', mm: 90, note: '漂移 / Corsica 90mm' },
];

export const WHEEL_HUB_OFFSET_PRESETS: WheelOffsetPreset[] = [
  { id: 'bare', label: '裸盘直锁无盒 (15mm)', mm: 15, note: '极薄快拆/直锁' },
  { id: 'g25-hub', label: 'Logitech G25/G27 集成轴 (20mm)', mm: 20, note: '紧凑一体式' },
  { id: 'standard', label: '标准薄快拆 / 默认 (30mm)', mm: 30, note: '基准偏置' },
  { id: 'fanatec-csl', label: 'Fanatec GT DD Pro / CSL (35mm)', mm: 35, note: 'CSL 轻量化盘芯' },
  { id: 'simagic-hub', label: 'Simagic GT Pro Hub / GT Neo (40mm)', mm: 40, note: 'QR70 + 按键盒' },
  { id: 'moza-hub', label: 'MOZA CS / RS / KS 盘芯 (45mm)', mm: 45, note: 'D1 快拆 + 盘芯' },
  { id: 'conspit-hub', label: 'Conspit H.AO / 300GT Hub (60mm)', mm: 60, note: '68mm 盒体含快拆' },
  { id: 'fanatec-uhub', label: 'Fanatec Universal Hub V2 / Podium (65mm)', mm: 65, note: '厚按键盒 + QR2' },
  { id: 'simucube-sqr', label: 'Simucube SQR + 30mm 垫块 (75mm)', mm: 75, note: 'SQR 套件标准偏置' },
  { id: 'ext-100', label: '加长轴 / 100mm 延长杆 (100mm)', mm: 100, note: '基座藏于屏幕后方' },
];

export function sanitizeSteeringWheelConfig(
  raw?: Partial<SteeringWheelConfig> | null,
): SteeringWheelConfig {
  const clamp = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fb;
  };
  return {
    diameterMm: clamp(raw?.diameterMm, 260, 360, DEFAULT_STEERING_WHEEL_CONFIG.diameterMm),
    dishMm: clamp(raw?.dishMm, 0, 95, DEFAULT_STEERING_WHEEL_CONFIG.dishMm),
    hubOffsetMm: clamp(raw?.hubOffsetMm, 0, 120, DEFAULT_STEERING_WHEEL_CONFIG.hubOffsetMm),
  };
}

export function getTotalWheelOffsetMm(wheel?: Partial<SteeringWheelConfig> | null): number {
  const safe = sanitizeSteeringWheelConfig(wheel);
  return safe.dishMm + safe.hubOffsetMm;
}

export const WHEELBASE_SPECS: WheelbaseSpec[] = [
  // === Simagic ===
  {
    id: 'simagic-alpha-mini',
    brand: 'Simagic',
    name: 'Simagic Alpha Mini',
    torqueNm: '10 Nm',
    totalLengthMm: 256.5,
    bodyLengthMm: 200,
    shaftLengthMm: 56.5,
    widthMm: 110,
    heightMm: 110,
    style: 'simagic-alpha',
    accentColor: 0xe63946,
  },
  {
    id: 'simagic-alpha',
    brand: 'Simagic',
    name: 'Simagic Alpha',
    torqueNm: '15 Nm',
    totalLengthMm: 276.5,
    bodyLengthMm: 220,
    shaftLengthMm: 56.5,
    widthMm: 110,
    heightMm: 110,
    style: 'simagic-alpha',
    accentColor: 0xe63946,
  },
  {
    id: 'simagic-alpha-evo-sport',
    brand: 'Simagic',
    name: 'Simagic Alpha EVO Sport',
    torqueNm: '9 Nm',
    totalLengthMm: 281,
    bodyLengthMm: 224,
    shaftLengthMm: 57,
    widthMm: 130,
    heightMm: 110,
    style: 'simagic-evo',
    accentColor: 0x22d3ee,
  },
  {
    id: 'simagic-alpha-evo',
    brand: 'Simagic',
    name: 'Simagic Alpha EVO',
    torqueNm: '12 Nm',
    totalLengthMm: 281,
    bodyLengthMm: 224,
    shaftLengthMm: 57,
    widthMm: 130,
    heightMm: 110,
    style: 'simagic-evo',
    accentColor: 0x38bdf8,
  },
  {
    id: 'simagic-alpha-evo-pro',
    brand: 'Simagic',
    name: 'Simagic Alpha EVO Pro',
    torqueNm: '18 Nm',
    totalLengthMm: 317,
    bodyLengthMm: 260,
    shaftLengthMm: 57,
    widthMm: 130,
    heightMm: 110,
    style: 'simagic-evo',
    accentColor: 0x3b82f6,
  },
  {
    id: 'simagic-alpha-evo-ultra',
    brand: 'Simagic',
    name: 'Simagic Alpha EVO Ultra',
    torqueNm: '28 Nm',
    totalLengthMm: 359,
    bodyLengthMm: 302,
    shaftLengthMm: 57,
    widthMm: 130,
    heightMm: 110,
    style: 'simagic-evo',
    accentColor: 0xe63946,
  },

  // === MOZA ===
  {
    id: 'moza-r5s-pro',
    brand: 'MOZA',
    name: 'MOZA R5s Pro',
    torqueNm: '5.5 Nm',
    totalLengthMm: 174,
    bodyLengthMm: 130,
    shaftLengthMm: 44,
    widthMm: 157,
    heightMm: 124,
    style: 'moza-compact',
    accentColor: 0x64748b,
  },
  {
    id: 'moza-r16-ultra',
    brand: 'MOZA',
    name: 'MOZA R16 Ultra',
    torqueNm: '16 Nm',
    totalLengthMm: 206,
    bodyLengthMm: 156,
    shaftLengthMm: 50,
    widthMm: 140,
    heightMm: 135,
    style: 'moza-ultra',
    accentColor: 0xef4444,
  },

  // === Conspit ===
  {
    id: 'conspit-ares-apex',
    brand: 'Conspit',
    name: 'Conspit Ares Apex',
    torqueNm: '8 Nm',
    totalLengthMm: 196,
    bodyLengthMm: 146,
    shaftLengthMm: 50,
    widthMm: 150,
    heightMm: 134,
    style: 'conspit-ares',
    accentColor: 0xfb923c,
  },
  {
    id: 'conspit-ares-12',
    brand: 'Conspit',
    name: 'Conspit Ares 12',
    torqueNm: '12 Nm',
    totalLengthMm: 260,
    bodyLengthMm: 198,
    shaftLengthMm: 62,
    widthMm: 150,
    heightMm: 134,
    style: 'conspit-ares',
    accentColor: 0xf97316,
  },
  {
    id: 'conspit-ares-20-platinum',
    brand: 'Conspit',
    name: 'Conspit Ares 20 Platinum',
    torqueNm: '20 Nm',
    totalLengthMm: 287,
    bodyLengthMm: 225,
    shaftLengthMm: 62,
    widthMm: 150,
    heightMm: 134,
    style: 'conspit-ares',
    accentColor: 0xe2e8f0,
  },

  // === Fanatec ===
  {
    id: 'fanatec-dd-pro',
    brand: 'Fanatec',
    name: 'Fanatec GT DD Pro',
    torqueNm: '8 Nm',
    totalLengthMm: 255,
    bodyLengthMm: 160,
    shaftLengthMm: 95,
    widthMm: 160,
    heightMm: 160,
    style: 'fanatec-dd',
    accentColor: 0x2563eb,
  },
  {
    id: 'fanatec-dd-plus',
    brand: 'Fanatec',
    name: 'Fanatec ClubSport DD+',
    torqueNm: '15 Nm',
    totalLengthMm: 342,
    bodyLengthMm: 248,
    shaftLengthMm: 94,
    widthMm: 160,
    heightMm: 163.5,
    style: 'fanatec-dd',
    accentColor: 0xdc2626,
  },
  {
    id: 'fanatec-dd-extreme',
    brand: 'Fanatec',
    name: 'Fanatec GT DD Extreme',
    torqueNm: '15 Nm',
    totalLengthMm: 342,
    bodyLengthMm: 248,
    shaftLengthMm: 94,
    widthMm: 160,
    heightMm: 163.5,
    style: 'fanatec-dd',
    accentColor: 0x1d4ed8,
  },

  // === Thrustmaster ===
  {
    id: 'thrustmaster-t598',
    brand: 'Thrustmaster',
    name: 'Thrustmaster T598',
    torqueNm: '5 Nm DAD',
    totalLengthMm: 280,
    bodyLengthMm: 215,
    shaftLengthMm: 65,
    widthMm: 220,
    heightMm: 265,
    bodyCenterOffsetYMm: -32, // Tall axial-flux tower: ~165 mm below shaft to mount plate + ~100 mm above shaft to Race Dash
    style: 'thrustmaster-t598',
    accentColor: 0xef4444,
  },

  // === Logitech ===
  {
    id: 'logitech-rs50',
    brand: 'Logitech',
    name: 'Logitech G RS50',
    torqueNm: '8 Nm',
    totalLengthMm: 180,
    bodyLengthMm: 132,
    shaftLengthMm: 48,
    widthMm: 185,
    heightMm: 161,
    bodyCenterOffsetYMm: -12,
    style: 'logitech-rs50',
    accentColor: 0x0ea5e9,
  },

  // === Simucube ===
  {
    id: 'simucube-3-pro',
    brand: 'Simucube',
    name: 'Simucube 3 Pro',
    torqueNm: '25 Nm',
    totalLengthMm: 303,
    bodyLengthMm: 238,
    shaftLengthMm: 65,
    widthMm: 135,
    heightMm: 135,
    style: 'simucube-3',
    accentColor: 0xf97316,
  },
  {
    id: 'simucube-3-ultimate',
    brand: 'Simucube',
    name: 'Simucube 3 Ultimate',
    torqueNm: '35 Nm',
    totalLengthMm: 323,
    bodyLengthMm: 258,
    shaftLengthMm: 65,
    widthMm: 135,
    heightMm: 135,
    style: 'simucube-3',
    accentColor: 0xf59e0b,
  },
];

export const DEFAULT_WHEELBASE_ID: WheelbaseId = 'simagic-alpha';

export function getWheelbaseSpec(id: WheelbaseId): WheelbaseSpec {
  return WHEELBASE_SPECS.find((w) => w.id === id) ?? WHEELBASE_SPECS[1];
}

/**
 * Computes the exact horizontal distance (cm) from the driver's eyes (z = 0)
 * to the rearmost top-tail point of the tilted wheelbase housing.
 */
export function computeWheelbaseTailDistanceCm(
  spec: WheelbaseSpec,
  wheelTiltRad: number = WHEEL_TILT_RAD,
  wheelConfig: SteeringWheelConfig = DEFAULT_STEERING_WHEEL_CONFIG,
): number {
  const totalOffsetM = getTotalWheelOffsetMm(wheelConfig) * 0.001;
  const rearLocalZ = -(totalOffsetM + spec.totalLengthMm * 0.001 + 0.003);
  const topLocalY = ((spec.bodyCenterOffsetYMm ?? 0) + spec.heightMm / 2) * 0.001;
  // Rotation around +X by wheelTiltRad: z' = y*sin(tilt) + z*cos(tilt)
  const worldZ =
    WHEEL_RIM_Z +
    topLocalY * Math.sin(wheelTiltRad) +
    rearLocalZ * Math.cos(wheelTiltRad);
  return Math.abs(worldZ) * 100;
}

/**
 * Builds the 3D wheelbase + dimension-accurate steering wheel (diameter, conical dish,
 * and wheel-side brand hub/spacer offset) + optional adaptive wheel deck uprights/crossbar.
 */
export function buildWheelbaseAndDeckGroup(
  spec: WheelbaseSpec,
  eyeHeight: number,
  materials: {
    aluMat: THREE.Material;
    darkMetalMat: THREE.Material;
    shellMat: THREE.Material;
    accentMat: THREE.Material;
  },
  wheelOffsetY: number = WHEEL_RIM_OFFSET_Y,
  wheelTiltRad: number = WHEEL_TILT_RAD,
  includeRigDeck = true,
  steerAngleRad = 0,
  wheelConfig: SteeringWheelConfig = DEFAULT_STEERING_WHEEL_CONFIG,
): THREE.Group {
  const root = new THREE.Group();
  const { aluMat, darkMetalMat, shellMat, accentMat } = materials;
  const safeWheel = sanitizeSteeringWheelConfig(wheelConfig);
  const dishM = safeWheel.dishMm * 0.001;
  const hubM = safeWheel.hubOffsetMm * 0.001;
  const totalOffsetM = dishM + hubM;
  const outerR = safeWheel.diameterMm * 0.0005;
  const tubeR = safeWheel.diameterMm <= 290 ? 0.0145 : 0.016;
  const majorR = Math.max(outerR - tubeR, 0.105);

  const wheelRimY = eyeHeight + wheelOffsetY;
  const bodyW = spec.widthMm * 0.001;
  const bodyH = spec.heightMm * 0.001;
  const bodyL = spec.bodyLengthMm * 0.001;
  const shaftL = spec.shaftLengthMm * 0.001;
  const bodyOffsetY = (spec.bodyCenterOffsetYMm ?? 0) * 0.001;

  // Local Z spans from rim grip plane (0) -> dish (-dishM) -> brand hub/spacer (-totalOffsetM)
  // -> base QR/shaft (-totalOffsetM - shaftL) -> motor body (-totalOffsetM - shaftL - bodyL)
  const bodyFrontZ = -(totalOffsetM + shaftL);
  const bodyCenterZ = bodyFrontZ - bodyL / 2;
  const bodyRearZ = bodyFrontZ - bodyL;

  // Brand-specific accent & casing materials (disposed cleanly when wheelbase swaps)
  const brandAccentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.35,
    metalness: 0.3,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x333944,
    roughness: 0.38,
    metalness: 0.58,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.5,
    metalness: 0.45,
  });
  const silverMachinedMat = new THREE.MeshStandardMaterial({
    color: 0xd1d7e0,
    roughness: 0.28,
    metalness: 0.78,
  });

  // === Adaptive Wheel Deck Uprights & Crossbar seated flush beneath this wheelbase ===
  if (includeRigDeck) {
    const cosT = Math.cos(wheelTiltRad);
    const sinT = Math.sin(wheelTiltRad);
    // Bottom center of motor body in assembly-local space is (0, bodyOffsetY - bodyH/2, bodyCenterZ)
    const localBottomY = bodyOffsetY - bodyH / 2;
    const worldBottomY = wheelRimY + localBottomY * cosT - bodyCenterZ * sinT;
    const worldBottomZ = WHEEL_RIM_Z + localBottomY * sinT + bodyCenterZ * cosT;

    const crossbarThickness = 0.036;
    const wheelDeckY = Math.max(worldBottomY - (crossbarThickness / 2) * cosT, 0.22);
    const wheelDeckZ = worldBottomZ - (crossbarThickness / 2) * sinT;
    const uprightBottom = 0.095; // sits flush on top of the low-profile 8020 side rails
    const uprightH = Math.max(wheelDeckY - uprightBottom, 0.12);

    for (const sx of [-0.255, 0.255]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.045, uprightH, 0.05), aluMat);
      upright.position.set(sx, uprightBottom + uprightH / 2, wheelDeckZ);
      upright.castShadow = true;
      root.add(upright);
    }
    const crossbarDepth = Math.min(Math.max(bodyL * 0.65, 0.11), 0.18);
    const wheelCrossbar = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, crossbarThickness, crossbarDepth),
      darkMetalMat,
    );
    wheelCrossbar.position.set(0, wheelDeckY, wheelDeckZ);
    wheelCrossbar.rotation.x = wheelTiltRad;
    wheelCrossbar.castShadow = true;
    root.add(wheelCrossbar);
  }

  // === Steering Wheel + Wheelbase Sub-Assembly ===
  const assembly = new THREE.Group();
  assembly.position.set(0, includeRigDeck ? wheelRimY : 0, includeRigDeck ? WHEEL_RIM_Z : 0);
  assembly.rotation.x = includeRigDeck ? wheelTiltRad : 0;
  root.add(assembly);

  // Dimension-accurate physical steering wheel (dynamic outer diameter, conical dish, and brand hub/spacer!)
  const wheelRimGroup = new THREE.Group();
  wheelRimGroup.name = 'steeringWheelRim';
  wheelRimGroup.rotation.z = -steerAngleRad;
  assembly.add(wheelRimGroup);

  const physRim = new THREE.Mesh(new THREE.TorusGeometry(majorR, tubeR, 14, 36), shellMat);
  physRim.castShadow = true;
  wheelRimGroup.add(physRim);

  const physTopStripe = new THREE.Mesh(
    new THREE.TorusGeometry(majorR, tubeR + 0.0012, 10, 8, 0.17),
    accentMat,
  );
  physTopStripe.rotation.z = Math.PI / 2 - 0.085;
  wheelRimGroup.add(physTopStripe);

  // Center 6-bolt mounting hub at z = -dishM (shifted deeper into wheel for dished rims!)
  const hubRadius = Math.min(0.044, majorR * 0.34);
  const physHub = new THREE.Mesh(
    new THREE.CylinderGeometry(hubRadius * 0.94, hubRadius, 0.022, 20),
    darkMetalMat,
  );
  physHub.rotation.x = Math.PI / 2;
  physHub.position.set(0, 0, -dishM - 0.005);
  wheelRimGroup.add(physHub);

  // 3 spokes angling smoothly along the exact cone from 6-bolt hub (z = -dishM) to grip rim (z = 0)
  const spokeInnerR = hubRadius * 0.62;
  const radialSpan = Math.max(majorR - spokeInnerR, 0.05);
  const spokeLen = Math.hypot(radialSpan, dishM);
  const coneAngleRad = Math.atan2(dishM, radialSpan);
  const spokeW = Math.min(0.032, majorR * 0.22);

  for (const side of [-1, 1]) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(spokeLen, spokeW, 0.012),
      darkMetalMat,
    );
    spoke.position.set(
      side * (spokeInnerR + radialSpan * 0.5),
      -0.006,
      -dishM * 0.5,
    );
    spoke.rotation.y = -side * coneAngleRad;
    spoke.castShadow = true;
    wheelRimGroup.add(spoke);
  }

  const botSpoke = new THREE.Mesh(
    new THREE.BoxGeometry(spokeW * 1.15, spokeLen, 0.012),
    darkMetalMat,
  );
  botSpoke.position.set(0, -(spokeInnerR + radialSpan * 0.5), -dishM * 0.5);
  botSpoke.rotation.x = -coneAngleRad;
  botSpoke.castShadow = true;
  wheelRimGroup.add(botSpoke);

  // Wheel-side Brand Hub / Button-Box + Optional Extension Spacer spanning z ∈ [-dishM, -(dishM + hubM)]
  if (hubM > 0.006) {
    const buttonBoxD = Math.min(hubM, 0.042);
    const buttonBoxR = Math.min(0.052, majorR * 0.42);
    const buttonBox = new THREE.Mesh(
      new THREE.CylinderGeometry(buttonBoxR, buttonBoxR * 0.94, buttonBoxD, 18),
      gunmetalMat,
    );
    buttonBox.rotation.x = Math.PI / 2;
    buttonBox.position.set(0, 0, -dishM - buttonBoxD * 0.5);
    buttonBox.castShadow = true;
    wheelRimGroup.add(buttonBox);

    // Subtle magnetic paddle shifters behind the button box when hub thickness accommodates shifters
    if (safeWheel.hubOffsetMm >= 28) {
      const paddleX = Math.min(majorR * 0.68, buttonBoxR + 0.042);
      for (const side of [-1, 1]) {
        const paddle = new THREE.Mesh(
          new THREE.BoxGeometry(0.036, 0.068, 0.005),
          darkMetalMat,
        );
        paddle.position.set(side * paddleX, 0.004, -dishM - Math.min(buttonBoxD * 0.72, 0.026));
        wheelRimGroup.add(paddle);
      }
    }

    // Visible machined extension spacer when hub/QR/extension offset exceeds standard button-box depth
    const spacerLen = hubM - buttonBoxD;
    if (spacerLen > 0.004) {
      const spacer = new THREE.Mesh(
        new THREE.CylinderGeometry(0.033, 0.033, spacerLen, 20),
        silverMachinedMat,
      );
      spacer.rotation.x = Math.PI / 2;
      spacer.position.set(0, 0, -dishM - buttonBoxD - spacerLen * 0.5);
      spacer.castShadow = true;
      wheelRimGroup.add(spacer);
    }
  }

  // === Front Shaft, Quick Release & Wheelbase Housing Sub-Group ===
  // Grouped separately from the steering wheel rim & rig deck so monitor collision
  // warning turns ONLY the wheelbase body + shaft translucent red.
  const wbBodyGroup = new THREE.Group();
  wbBodyGroup.name = 'wheelbaseBody';
  wbBodyGroup.userData.isWheelbaseBody = true;
  assembly.add(wbBodyGroup);

  const qrLen = Math.min(shaftL * 0.65, 0.048);
  const qrCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.031, 0.033, qrLen, 20),
    spec.style === 'simucube-3' ? silverMachinedMat : darkMetalMat,
  );
  qrCollar.rotation.x = Math.PI / 2;
  qrCollar.position.set(0, 0, -(totalOffsetM + qrLen / 2));
  qrCollar.castShadow = true;
  wbBodyGroup.add(qrCollar);

  const qrAccentRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0345, 0.0345, 0.009, 20),
    brandAccentMat,
  );
  qrAccentRing.rotation.x = Math.PI / 2;
  qrAccentRing.position.set(0, 0, -(totalOffsetM + qrLen * 0.35));
  wbBodyGroup.add(qrAccentRing);

  const innerShaftLen = Math.max(shaftL - qrLen, 0.014);
  const innerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.024, innerShaftLen, 16),
    spec.style === 'fanatec-dd' ? darkMetalMat : aluMat,
  );
  innerShaft.rotation.x = Math.PI / 2;
  innerShaft.position.set(0, 0, -(totalOffsetM + qrLen + innerShaftLen / 2));
  wbBodyGroup.add(innerShaft);

  // === Distinctive Wheelbase Housing by Brand/Model Style ===
  if (spec.style === 'simagic-alpha') {
    // Compact 110×110 CNC square black servo body with front flange & rear cap
    const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyL), darkMetalMat);
    body.position.set(0, bodyOffsetY, bodyCenterZ);
    body.castShadow = true;
    body.receiveShadow = true;
    wbBodyGroup.add(body);

    const frontFlange = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW + 0.004, bodyH + 0.004, 0.012),
      shellMat,
    );
    frontFlange.position.set(0, bodyOffsetY, bodyFrontZ - 0.006);
    wbBodyGroup.add(frontFlange);

    const rearCap = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW - 0.004, bodyH - 0.004, 0.006),
      shellMat,
    );
    rearCap.position.set(0, bodyOffsetY, bodyRearZ);
    wbBodyGroup.add(rearCap);
  } else if (spec.style === 'simagic-evo') {
    // Wider 130×110 sculpted EVO body with chamfered side cooling ribs & glowing front LED halo
    const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.94, bodyH, bodyL), darkMetalMat);
    body.position.set(0, bodyOffsetY, bodyCenterZ);
    body.castShadow = true;
    body.receiveShadow = true;
    wbBodyGroup.add(body);

    // Sculpted side wings reaching full 130 mm width
    const sideCore = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH * 0.72, bodyL * 0.92), gunmetalMat);
    sideCore.position.set(0, bodyOffsetY, bodyCenterZ);
    sideCore.castShadow = true;
    wbBodyGroup.add(sideCore);

    // Signature EVO front illuminated bezel halo strip
    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.82, 0.007, 0.008),
      new THREE.MeshStandardMaterial({
        color: spec.accentColor,
        emissive: spec.accentColor,
        emissiveIntensity: 0.7,
      }),
    );
    ledStrip.position.set(0, bodyOffsetY + bodyH * 0.42, bodyFrontZ + 0.002);
    wbBodyGroup.add(ledStrip);

    const rearCap = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.9, bodyH * 0.92, 0.006),
      shellMat,
    );
    rearCap.position.set(0, bodyOffsetY, bodyRearZ);
    wbBodyGroup.add(rearCap);
  } else if (spec.style === 'moza-compact' || spec.style === 'moza-ultra') {
    // MOZA angular chamfered aluminum casing with top bevel & signature side accent
    const mainBody = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH * 0.84, bodyL),
      spec.style === 'moza-ultra' ? gunmetalMat : darkMetalMat,
    );
    mainBody.position.set(0, bodyOffsetY - bodyH * 0.04, bodyCenterZ);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    wbBodyGroup.add(mainBody);

    // Upper beveled crown reaching full bodyH
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.78, bodyH * 0.22, bodyL * 0.94),
      darkMetalMat,
    );
    crown.position.set(0, bodyOffsetY + bodyH * 0.39, bodyCenterZ);
    crown.castShadow = true;
    wbBodyGroup.add(crown);

    // Subtle side accent stripes
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.006, 0.012, bodyL * 0.76),
        brandAccentMat,
      );
      strip.position.set(side * (bodyW / 2 + 0.002), bodyOffsetY + bodyH * 0.14, bodyCenterZ);
      wbBodyGroup.add(strip);
    }
  } else if (spec.style === 'conspit-ares') {
    // Conspit Ares faceted CNC body (150×134) with beveled corners & signature front plate
    const core = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.86, bodyH, bodyL), darkMetalMat);
    core.position.set(0, bodyOffsetY, bodyCenterZ);
    core.castShadow = true;
    core.receiveShadow = true;
    wbBodyGroup.add(core);

    const wideBand = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH * 0.76, bodyL * 0.95),
      gunmetalMat,
    );
    wideBand.position.set(0, bodyOffsetY, bodyCenterZ);
    wideBand.castShadow = true;
    wbBodyGroup.add(wideBand);

    // Top orange/accent chamfer bar
    const topAccent = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.56, 0.009, bodyL * 0.82),
      brandAccentMat,
    );
    topAccent.position.set(0, bodyOffsetY + bodyH / 2 + 0.002, bodyCenterZ);
    wbBodyGroup.add(topAccent);
  } else if (spec.style === 'fanatec-dd') {
    // Iconic Fanatec CSL DD / ClubSport DD+ horizontally finned black heatsink chassis!
    const innerCore = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.86, bodyH * 0.94, bodyL),
      darkMetalMat,
    );
    innerCore.position.set(0, bodyOffsetY, bodyCenterZ);
    innerCore.castShadow = true;
    innerCore.receiveShadow = true;
    wbBodyGroup.add(innerCore);

    // Distinctive horizontal cooling fins spanning full 160 mm width
    const finCount = 6;
    for (let i = 0; i < finCount; i++) {
      const fy = bodyOffsetY - bodyH * 0.36 + (i / (finCount - 1)) * bodyH * 0.72;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(bodyW, 0.011, bodyL * 0.92), finMat);
      fin.position.set(0, fy, bodyCenterZ);
      fin.castShadow = true;
      wbBodyGroup.add(fin);
    }

    // Front & rear sculpted endplates
    const frontCap = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.96, bodyH * 0.96, 0.016),
      shellMat,
    );
    frontCap.position.set(0, bodyOffsetY, bodyFrontZ - 0.008);
    wbBodyGroup.add(frontCap);

    // Top front Fanatec accent bar (blue for GT DD Pro/Extreme, red for ClubSport DD+)
    const topBar = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.72, 0.010, 0.018),
      brandAccentMat,
    );
    topBar.position.set(0, bodyOffsetY + bodyH * 0.45, bodyFrontZ - 0.008);
    wbBodyGroup.add(topBar);
  } else if (spec.style === 'thrustmaster-t598') {
    // Iconic Thrustmaster T598 tall Direct Axial Drive tower (280 L × 220 W × 265 H mm):
    // wide cockpit baseplate + tall pedestal neck + massive round axial-flux pancake drum + top Race Dash pod!
    const bottomY = bodyOffsetY - bodyH / 2;
    const topY = bodyOffsetY + bodyH / 2;

    // Wide lower mounting plinth / footplate seated on the rig wheel deck
    const plinthH = 0.028;
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, plinthH, bodyL * 0.88),
      shellMat,
    );
    plinth.position.set(0, bottomY + plinthH / 2, bodyCenterZ);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    wbBodyGroup.add(plinth);

    // Tall tapered structural pedestal rising from the plinth up to the axial-flux motor
    const neckH = bodyH * 0.48;
    const neck = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.64, neckH, bodyL * 0.72),
      darkMetalMat,
    );
    neck.position.set(0, bottomY + plinthH + neckH / 2 - 0.005, bodyCenterZ - 0.01);
    neck.castShadow = true;
    wbBodyGroup.add(neck);

    // Massive axial-flux motor drum centered around the steering shaft
    const drumRadius = 0.092;
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(drumRadius, drumRadius * 1.03, bodyL * 0.84, 28),
      darkMetalMat,
    );
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, 0.0, bodyCenterZ + 0.01);
    drum.castShadow = true;
    wbBodyGroup.add(drum);

    // Sculpted side shroud cheek panels spanning full 220 mm width
    const sideShroud = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH * 0.44, bodyL * 0.76),
      gunmetalMat,
    );
    sideShroud.position.set(0, -0.015, bodyCenterZ - 0.008);
    sideShroud.castShadow = true;
    wbBodyGroup.add(sideShroud);

    // Elevated top Race Dash screen cowl reaching full +100 mm above shaft centerline!
    const dashHoodH = 0.046;
    const dashHoodDepth = bodyL * 0.72;
    const dashHoodFrontZ = bodyFrontZ - 0.006;
    const dashHood = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.56, dashHoodH, dashHoodDepth),
      shellMat,
    );
    dashHood.position.set(0, topY - dashHoodH / 2, dashHoodFrontZ - dashHoodDepth / 2);
    dashHood.castShadow = true;
    wbBodyGroup.add(dashHood);

    // Glowing Race Dash LCD display flush on upper front face of cowl
    const dashScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.082, 0.030, 0.006),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 }),
    );
    dashScreen.position.set(0, topY - dashHoodH / 2, dashHoodFrontZ + 0.002);
    wbBodyGroup.add(dashScreen);

    // Subtle red Thrustmaster side accent stripes
    for (const side of [-1, 1]) {
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(0.006, bodyH * 0.34, 0.018),
        brandAccentMat,
      );
      accent.position.set(side * (bodyW / 2 + 0.002), -0.01, bodyFrontZ - 0.03);
      wbBodyGroup.add(accent);
    }
  } else if (spec.style === 'logitech-rs50') {
    // Compact modern rounded-bevel matte-black Logitech G RS50 housing (185×161×180)
    const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH * 0.86, bodyL), shellMat);
    body.position.set(0, bodyOffsetY - bodyH * 0.04, bodyCenterZ);
    body.castShadow = true;
    body.receiveShadow = true;
    wbBodyGroup.add(body);

    const topBevel = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.82, bodyH * 0.18, bodyL * 0.88),
      darkMetalMat,
    );
    topBevel.position.set(0, bodyOffsetY + bodyH * 0.41, bodyCenterZ);
    topBevel.castShadow = true;
    wbBodyGroup.add(topBevel);

    // Signature Logitech G cyan/blue accent line on front bezel
    const gAccent = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.68, 0.008, 0.008),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0ea5e9, emissiveIntensity: 0.65 }),
    );
    gAccent.position.set(0, bodyOffsetY + bodyH * 0.36, bodyFrontZ + 0.002);
    wbBodyGroup.add(gAccent);
  } else if (spec.style === 'simucube-3') {
    // Heavy-duty industrial precision Simucube 3 CNC square servo motor (135×135×303/323)
    const motor = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyL), darkMetalMat);
    motor.position.set(0, bodyOffsetY, bodyCenterZ);
    motor.castShadow = true;
    motor.receiveShadow = true;
    wbBodyGroup.add(motor);

    // Machined metallic front servo flange + Simucube orange accent collar
    const frontFlange = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW + 0.008, bodyH + 0.008, 0.018),
      gunmetalMat,
    );
    frontFlange.position.set(0, bodyOffsetY, bodyFrontZ - 0.009);
    frontFlange.castShadow = true;
    wbBodyGroup.add(frontFlange);

    const orangeAccent = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW + 0.010, 0.010, 0.012),
      brandAccentMat,
    );
    orangeAccent.position.set(0, bodyOffsetY + bodyH * 0.44, bodyFrontZ - 0.022);
    wbBodyGroup.add(orangeAccent);

    const rearEncoderCap = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW * 0.92, bodyH * 0.92, 0.014),
      shellMat,
    );
    rearEncoderCap.position.set(0, bodyOffsetY, bodyRearZ - 0.004);
    wbBodyGroup.add(rearEncoderCap);
  }

  // Save each wheelbase mesh's original material so collision warning can toggle cleanly
  wbBodyGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.origMaterial = obj.material;
    }
  });

  return root;
}
