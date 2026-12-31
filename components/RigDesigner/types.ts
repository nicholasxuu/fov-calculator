import {
  DEFAULT_STEERING_WHEEL_CONFIG,
  SteeringWheelConfig,
  WheelbaseId,
} from '../Fov3D/wheelbases';

export type ProfileSeriesId = '3090' | '4080';
export type ProfileFinish = 'silver' | 'black';
export type RigPostureStyle = 'rally' | 'gt3' | 'formula';
export type RigCameraPreset = 'orbit' | 'side' | 'top' | 'front';

export interface ProfileCrossSection {
  code: string;        // e.g. "3090", "3060", "4080", "4040"
  widthMm: number;     // Narrow face (mm)
  heightMm: number;    // Wide face (mm)
  kgPerMeter: number;  // Approximate aluminum extrusion linear mass
}

export interface ProfileSeriesSpec {
  id: ProfileSeriesId;
  label: string;
  description: string;
  mainRail: ProfileCrossSection;       // Longitudinal side rails & base crossbeams
  upright: ProfileCrossSection;        // Twin vertical wheel uprights
  wheelFlatBar: ProfileCrossSection;   // Horizontal flat wheel-deck bar (laid wide-side horizontal!)
  subProfile: ProfileCrossSection;     // Seat sub-rails & pedal support crossbars
  footHeightMm: number;                // Leveling rubber foot height
}

export const PROFILE_SERIES_SPECS: Record<ProfileSeriesId, ProfileSeriesSpec> = {
  '3090': {
    id: '3090',
    label: '3090 系列 (国标 30)',
    description: '主框与立柱 30×90 mm，辅梁 30×60 mm，轻量化高刚性',
    mainRail: { code: '3090', widthMm: 30, heightMm: 90, kgPerMeter: 2.05 },
    upright: { code: '3090', widthMm: 30, heightMm: 90, kgPerMeter: 2.05 },
    // Laid FLAT on the uprights: 90 mm deep front-to-back, 30 mm tall!
    wheelFlatBar: { code: '3090', widthMm: 90, heightMm: 30, kgPerMeter: 2.05 },
    subProfile: { code: '3060', widthMm: 30, heightMm: 60, kgPerMeter: 1.45 },
    footHeightMm: 22,
  },
  '4080': {
    id: '4080',
    label: '4080 系列 (欧标 40)',
    description: '主框与立柱 40×80 mm，辅梁 40×40 mm，主流高配方案',
    mainRail: { code: '4080', widthMm: 40, heightMm: 80, kgPerMeter: 2.65 },
    upright: { code: '4080', widthMm: 40, heightMm: 80, kgPerMeter: 2.65 },
    // Laid FLAT on the uprights: 80 mm deep front-to-back, 40 mm tall!
    wheelFlatBar: { code: '4080', widthMm: 80, heightMm: 40, kgPerMeter: 2.65 },
    subProfile: { code: '4040', widthMm: 40, heightMm: 40, kgPerMeter: 1.55 },
    footHeightMm: 24,
  },
};

export type SeatMountType = 'direct' | 'longitudinal-riser' | 'transverse-riser';
export type SeatRiserHeightMm = 30 | 40 | 60 | 80 | 90;

export interface SeatModuleConfig {
  mountType: SeatMountType;
  /** Aluminum extrusion riser height (mm) used for longitudinal-riser or transverse-riser */
  riserHeightMm: SeatRiserHeightMm;
  /** Seat's own cushion / electric-lift base height above its mounting rails (mm) */
  seatOwnHeightMm: number | null; // null = posture default (Rally 155 / GT3 60 / Formula 25)
  /** Backrest recline angle from vertical (deg). On GT3/Formula rigid buckets, tilts the WHOLE seat as one unit! */
  seatBackReclineDeg: number | null;
  /** Independent seat pan tilt delta (deg, Rally/street seat only; on GT3/Formula locked to whole-seat tilt) */
  seatPanTiltDeg: number | null;
}

export type UprightMountPosition = 'top-flush' | 'side-outside';
export type UprightTopFastener = 'sandwich-plate' | 'heavy-gusset';
export type UprightSideFastener = 'dual-gussets' | 'custom-plate';

export interface UprightModuleConfig {
  mountPosition: UprightMountPosition;
  topFastener: UprightTopFastener;
  sideFastener: UprightSideFastener;
  /** Thickness of custom steel/aluminum spacer plate per side when sideFastener === 'custom-plate' (mm) */
  sidePlateThicknessMm: number;
}

export type PedalSupportType = 'four-posts' | 'l-brackets';
export type PedalDeckType = 'profile-box' | 'premade-plate';

export interface PedalModuleConfig {
  supportType: PedalSupportType;
  deckType: PedalDeckType;
  /** Optional user-adjusted pedal face angle within the selected pedal's own mechanical range (deg; null = factory default) */
  faceAngleDeg?: number | null;
}

export interface RigStructureConfig {
  seat: SeatModuleConfig;
  upright: UprightModuleConfig;
  pedal: PedalModuleConfig;
  wheel?: SteeringWheelConfig;
}

export const DEFAULT_RIG_STRUCTURE_CONFIG: RigStructureConfig = {
  seat: {
    mountType: 'direct',
    riserHeightMm: 40,
    seatOwnHeightMm: null,
    seatBackReclineDeg: null,
    seatPanTiltDeg: null,
  },
  upright: {
    mountPosition: 'top-flush',
    topFastener: 'sandwich-plate',
    sideFastener: 'dual-gussets',
    sidePlateThicknessMm: 10,
  },
  pedal: {
    supportType: 'four-posts',
    deckType: 'profile-box',
    faceAngleDeg: null,
  },
  wheel: { ...DEFAULT_STEERING_WHEEL_CONFIG },
};

export type BomModuleId = 'chassis' | 'seat' | 'wheelbase' | 'pedal';

export const BOM_MODULE_LABELS: Record<BomModuleId, string> = {
  chassis: '日字底盘',
  seat: '座椅模块',
  wheelbase: '基座立柱',
  pedal: '踏板模块',
};

export type PedalModelId =
  | 'simagic-p500'
  | 'simagic-p700'
  | 'simagic-p1000'
  | 'simagic-p2000'
  | 'simagic-p-active'
  | 'moza-srp'
  | 'moza-srp2'
  | 'moza-crp'
  | 'moza-mbooster'
  | 'conspit-cpp-apex'
  | 'conspit-cpp-lite'
  | 'conspit-cpp-evo'
  | 'logitech-g29'
  | 'logitech-rs'
  | 'thrustmaster-t3pa'
  | 'thrustmaster-raceline'
  | 'fanatec-v3'
  | 'fanatec-csl'
  | 'fanatec-csl-elite'
  | 'fanatec-podium'
  | 'heusinkveld-sprint'
  | 'heusinkveld-ultimate'
  | 'simucube-active-pro'
  | 'simucube-active-ultimate'
  | 'simucube-throttle';

export type PedalAngleRangeSource = 'official' | 'fixed-official' | 'estimated';

export interface PedalModelSpec {
  id: PedalModelId;
  brand: string;
  name: string;
  shortName: string;
  /** Default angle of pedal face relative to the pedal baseplate (deg): 90 = perpendicular, 70 = angled 20° forward */
  faceAngleFromDeckDeg: number;
  /** Mechanical pedal face/arm angle adjustment range relative to baseplate [minDeg, maxDeg] (min===max means fixed) */
  faceAngleRangeDeg: [number, number];
  /** Provenance of the mechanical angle range: 'official' = published degrees, 'fixed-official' = confirmed fixed, 'estimated' = unpublished exact degrees */
  angleRangeSource: PedalAngleRangeSource;
  /** Pedal arm length from hinge to top of pad (mm) */
  armHeightMm: number;
  /** Distance from hinge along pedal arm to foot ball contact center (mm) */
  padCenterHeightMm: number;
  /** Heel rest plate height above baseplate (mm) */
  heelRestHeightMm: number;
  /** Hinge forward offset from pedal deck center along +Z (mm) */
  pivotZOffsetMm: number;
  /** Angular travel when pressed 0% -> 100% on throttle/clutch (deg) */
  maxSwingDeg: number;
  /** Shorter stiffer angular travel on load-cell/hydraulic brake (deg) */
  brakeMaxSwingDeg: number;
  /** Recommended pedal deck tilt angle per posture so pedal face sits comfortable */
  recommendedDeckTiltDeg: Record<RigPostureStyle, number>;
  description: string;
}

export const PEDAL_MODEL_SPECS: Record<PedalModelId, PedalModelSpec> = {
  // === Simagic ===
  'simagic-p500': {
    id: 'simagic-p500',
    brand: 'Simagic',
    name: 'Simagic P500（约 72°–90° · 估算）',
    shortName: 'Simagic P500 · ~72–90°',
    faceAngleFromDeckDeg: 80,
    faceAngleRangeDeg: [72, 90],
    angleRangeSource: 'estimated',
    armHeightMm: 200,
    padCenterHeightMm: 146,
    heelRestHeightMm: 20,
    pivotZOffsetMm: 82,
    maxSwingDeg: 19,
    brakeMaxSwingDeg: 12,
    recommendedDeckTiltDeg: { rally: 10, gt3: 12, formula: 16 },
    description: '【估算区间】厂商未公布精确度数，CNC 多孔位面板可调；按结构估算约 72°–90°（前倾 0°–18°）',
  },
  'simagic-p700': {
    id: 'simagic-p700',
    brand: 'Simagic',
    name: 'Simagic P700（约 75°–90° · 估算）',
    shortName: 'Simagic P700 · ~75–90°',
    faceAngleFromDeckDeg: 84,
    faceAngleRangeDeg: [75, 90],
    angleRangeSource: 'estimated',
    armHeightMm: 206,
    padCenterHeightMm: 152,
    heelRestHeightMm: 22,
    pivotZOffsetMm: 86,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 11,
    recommendedDeckTiltDeg: { rally: 6, gt3: 8, formula: 14 },
    description: '【估算区间】厂商未公布精确度数，默认偏直立，按面板结构估算约 75°–90°（约 15°）',
  },
  'simagic-p1000': {
    id: 'simagic-p1000',
    brand: 'Simagic',
    name: 'Simagic P1000（约 80°–90° · 估算）',
    shortName: 'Simagic P1000 · ~80–90°',
    faceAngleFromDeckDeg: 86,
    faceAngleRangeDeg: [80, 90],
    angleRangeSource: 'estimated',
    armHeightMm: 212,
    padCenterHeightMm: 155,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 88,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 10,
    recommendedDeckTiltDeg: { rally: 4, gt3: 6, formula: 12 },
    description: '【估算区间】厂商未公布精确度数，原厂极偏直立接近 90°，按评测与面板滑槽估算约 80°–90°（约 10°）',
  },
  'simagic-p2000': {
    id: 'simagic-p2000',
    brand: 'Simagic',
    name: 'Simagic P2000（约 84°–90° · 估算）',
    shortName: 'Simagic P2000 · ~84–90°',
    faceAngleFromDeckDeg: 90,
    faceAngleRangeDeg: [84, 90],
    angleRangeSource: 'estimated',
    armHeightMm: 215,
    padCenterHeightMm: 158,
    heelRestHeightMm: 26,
    pivotZOffsetMm: 90,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 10,
    recommendedDeckTiltDeg: { rally: 4, gt3: 4, formula: 10 },
    description: '【估算区间】厂商未公布精确度数，液压立式默认近 90° 垂直底板，面板仅支持小幅微调（估算约 84°–90°）',
  },
  'simagic-p-active': {
    id: 'simagic-p-active',
    brand: 'Simagic',
    name: 'Simagic 主动踏板 P-Active（60°–90° · 官方 30°）',
    shortName: 'Simagic P-Active · 60–90°',
    faceAngleFromDeckDeg: 80,
    faceAngleRangeDeg: [60, 90],
    angleRangeSource: 'official',
    armHeightMm: 216,
    padCenterHeightMm: 158,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 88,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 12,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 15 },
    description: '【官方标称】0°–30° 宽幅软硬件角度调节（60°–90°）+ 高支点连杆几何，行程与起始角均支持自定义',
  },

  // === MOZA ===
  'moza-srp': {
    id: 'moza-srp',
    brand: 'MOZA',
    name: 'MOZA SR-P（约 70°–80° · 估算）',
    shortName: 'MOZA SR-P · ~70–80°',
    faceAngleFromDeckDeg: 75,
    faceAngleRangeDeg: [70, 80],
    angleRangeSource: 'estimated',
    armHeightMm: 192,
    padCenterHeightMm: 142,
    heelRestHeightMm: 18,
    pivotZOffsetMm: 78,
    maxSwingDeg: 21,
    brakeMaxSwingDeg: 15,
    recommendedDeckTiltDeg: { rally: 14, gt3: 16, formula: 22 },
    description: '【估算区间】厂商未公布精确度数；社区实测平放前倾约 15°（75° 夹角），按面板孔位估算微调约 70°–80°',
  },
  'moza-srp2': {
    id: 'moza-srp2',
    brand: 'MOZA',
    name: 'MOZA SR-P2（65°–80° · 官方 10°/25°）',
    shortName: 'MOZA SR-P2 · 65–80°',
    faceAngleFromDeckDeg: 75,
    faceAngleRangeDeg: [65, 80],
    angleRangeSource: 'official',
    armHeightMm: 196,
    padCenterHeightMm: 145,
    heelRestHeightMm: 20,
    pivotZOffsetMm: 80,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 14,
    recommendedDeckTiltDeg: { rally: 12, gt3: 15, formula: 20 },
    description: '【官方标称】10° / 25° 角度设定（对应与底板夹角 80° / 65°，跨度 15°），兼顾地面与支架安装',
  },
  'moza-crp': {
    id: 'moza-crp',
    brand: 'MOZA',
    name: 'MOZA CRP / CRP2（约 75°–90° · 估算）',
    shortName: 'MOZA CRP/CRP2 · ~75–90°',
    faceAngleFromDeckDeg: 85,
    faceAngleRangeDeg: [75, 90],
    angleRangeSource: 'estimated',
    armHeightMm: 210,
    padCenterHeightMm: 154,
    heelRestHeightMm: 22,
    pivotZOffsetMm: 86,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 12,
    recommendedDeckTiltDeg: { rally: 6, gt3: 8, formula: 14 },
    description: '【估算区间】厂商仅公布行程角（15°–25°），未公布面板倾角精确范围；侧面螺丝无级可调，估算约 75°–90°',
  },
  'moza-mbooster': {
    id: 'moza-mbooster',
    brand: 'MOZA',
    name: 'MOZA mBooster 主动踏板（约 72°–92° · 估算）',
    shortName: 'MOZA mBooster · ~72–92°',
    faceAngleFromDeckDeg: 85,
    faceAngleRangeDeg: [72, 92],
    angleRangeSource: 'estimated',
    armHeightMm: 215,
    padCenterHeightMm: 156,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 88,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 12,
    recommendedDeckTiltDeg: { rally: 6, gt3: 8, formula: 14 },
    description: '【估算区间】厂商未公布面板倾角精确度数；侧面螺丝可无级调节面板倾角（估算约 72°–92°），行程由软件定义',
  },

  // === Conspit ===
  'conspit-cpp-apex': {
    id: 'conspit-cpp-apex',
    brand: 'Conspit',
    name: 'Conspit CPP Apex（75°–90° · 官方 15°）',
    shortName: 'CPP Apex · 75–90°',
    faceAngleFromDeckDeg: 82,
    faceAngleRangeDeg: [75, 90],
    angleRangeSource: 'official',
    armHeightMm: 212,
    padCenterHeightMm: 154,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 86,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 11,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 15 },
    description: '【官方标称】0°–15° 面板倾角调节（75°–90°）：方程式推荐 85°–90°（0°–5°），GT 推荐 75°–85°（5°–15°）',
  },
  'conspit-cpp-lite': {
    id: 'conspit-cpp-lite',
    brand: 'Conspit',
    name: 'Conspit CPP Lite（75°–90° · 官方 15°）',
    shortName: 'CPP Lite · 75–90°',
    faceAngleFromDeckDeg: 82,
    faceAngleRangeDeg: [75, 90],
    angleRangeSource: 'official',
    armHeightMm: 208,
    padCenterHeightMm: 152,
    heelRestHeightMm: 22,
    pivotZOffsetMm: 85,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 11,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 15 },
    description: '【官方标称】0°–15° 面板倾角调节（75°–90°）：方程式推荐 85°–90°（0°–5°），GT 推荐 75°–85°（5°–15°）',
  },
  'conspit-cpp-evo': {
    id: 'conspit-cpp-evo',
    brand: 'Conspit',
    name: 'Conspit CPP Evo（75°–90° · 官方 15°）',
    shortName: 'CPP Evo · 75–90°',
    faceAngleFromDeckDeg: 82,
    faceAngleRangeDeg: [75, 90],
    angleRangeSource: 'official',
    armHeightMm: 214,
    padCenterHeightMm: 156,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 88,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 10,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 15 },
    description: '【官方标称】旗舰液压系列，0°–15° 面板倾角调节（75°–90°）：方程式 0°–5°、GT 5°–15°',
  },

  // === Logitech ===
  'logitech-g29': {
    id: 'logitech-g29',
    brand: 'Logitech',
    name: 'Logitech G29 / G923（固定 ~65° · 不可调）',
    shortName: 'Logitech G29 · 固定~65°',
    faceAngleFromDeckDeg: 65,
    faceAngleRangeDeg: [65, 65],
    angleRangeSource: 'fixed-official',
    armHeightMm: 175,
    padCenterHeightMm: 128,
    heelRestHeightMm: 16,
    pivotZOffsetMm: 72,
    maxSwingDeg: 22,
    brakeMaxSwingDeg: 16,
    recommendedDeckTiltDeg: { rally: 18, gt3: 22, formula: 28 },
    description: '【固定不可调 · 基准角估算】一体斜置塑胶底座不可调角（出厂夹角估算约 65°），必须靠支架托盘整体倾角适配',
  },
  'logitech-rs': {
    id: 'logitech-rs',
    brand: 'Logitech',
    name: 'Logitech RS Pedals / RS50（固定 ~72° · 不可调）',
    shortName: 'Logitech RS · 固定~72°',
    faceAngleFromDeckDeg: 72,
    faceAngleRangeDeg: [72, 72],
    angleRangeSource: 'fixed-official',
    armHeightMm: 195,
    padCenterHeightMm: 142,
    heelRestHeightMm: 20,
    pivotZOffsetMm: 78,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 13,
    recommendedDeckTiltDeg: { rally: 14, gt3: 16, formula: 22 },
    description: '【固定不可调 · 基准角估算】RS50 配套 75kg 压力传感踏板，仅支持横向调间距，面板倾角固定（估算约 72°）',
  },

  // === Thrustmaster ===
  'thrustmaster-t3pa': {
    id: 'thrustmaster-t3pa',
    brand: 'Thrustmaster',
    name: 'Thrustmaster T3PA（2档 · 约 65°–72° 估算）',
    shortName: 'T3PA · ~65–72°',
    faceAngleFromDeckDeg: 68,
    faceAngleRangeDeg: [65, 72],
    angleRangeSource: 'estimated',
    armHeightMm: 185,
    padCenterHeightMm: 136,
    heelRestHeightMm: 18,
    pivotZOffsetMm: 75,
    maxSwingDeg: 22,
    brakeMaxSwingDeg: 16,
    recommendedDeckTiltDeg: { rally: 16, gt3: 20, formula: 26 },
    description: '【估算区间】官方仅标明背面支块 2 档倾角、未公布精确度数，按结构估算约 65° / 72°（跨度约 7°）',
  },
  'thrustmaster-raceline': {
    id: 'thrustmaster-raceline',
    brand: 'Thrustmaster',
    name: 'Thrustmaster Raceline（3档 · 约 66°–78° 估算）',
    shortName: 'Raceline · ~66–78°',
    faceAngleFromDeckDeg: 72,
    faceAngleRangeDeg: [66, 78],
    angleRangeSource: 'estimated',
    armHeightMm: 182,
    padCenterHeightMm: 136,
    heelRestHeightMm: 18,
    pivotZOffsetMm: 76,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 14,
    recommendedDeckTiltDeg: { rally: 14, gt3: 16, formula: 22 },
    description: '【估算区间】官方仅标明背面 3 档卡槽调节、未公布精确度数，按结构估算约 66° / 72° / 78°（跨度约 12°）',
  },

  // === Fanatec ===
  'fanatec-v3': {
    id: 'fanatec-v3',
    brand: 'Fanatec',
    name: 'Fanatec ClubSport V3（约 70°–86° · 估算）',
    shortName: 'Fanatec V3 · ~70–86°',
    faceAngleFromDeckDeg: 78,
    faceAngleRangeDeg: [70, 86],
    angleRangeSource: 'estimated',
    armHeightMm: 202,
    padCenterHeightMm: 148,
    heelRestHeightMm: 22,
    pivotZOffsetMm: 84,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 12,
    recommendedDeckTiltDeg: { rally: 10, gt3: 12, formula: 18 },
    description: '【估算区间】厂商未公布精确度数；踏板臂固定，通过 D 型面板垫块与加长杆调节面板倾角，估算约 70°–86°',
  },
  'fanatec-csl': {
    id: 'fanatec-csl',
    brand: 'Fanatec',
    name: 'Fanatec CSL Pedals（约 72°–76° · 估算）',
    shortName: 'Fanatec CSL · ~72–76°',
    faceAngleFromDeckDeg: 72,
    faceAngleRangeDeg: [72, 76],
    angleRangeSource: 'estimated',
    armHeightMm: 190,
    padCenterHeightMm: 140,
    heelRestHeightMm: 18,
    pivotZOffsetMm: 78,
    maxSwingDeg: 21,
    brakeMaxSwingDeg: 13,
    recommendedDeckTiltDeg: { rally: 14, gt3: 16, formula: 22 },
    description: '【估算区间】厂商未公布精确度数；默认固定约 72°，仅搭配金属 Tuning Kit 时可微调约 4°（估算 72°–76°）',
  },
  'fanatec-csl-elite': {
    id: 'fanatec-csl-elite',
    brand: 'Fanatec',
    name: 'Fanatec CSL Elite V2（固定 ~78° · 不可调）',
    shortName: 'CSL Elite V2 · 固定~78°',
    faceAngleFromDeckDeg: 78,
    faceAngleRangeDeg: [78, 78],
    angleRangeSource: 'fixed-official',
    armHeightMm: 198,
    padCenterHeightMm: 146,
    heelRestHeightMm: 20,
    pivotZOffsetMm: 82,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 12,
    recommendedDeckTiltDeg: { rally: 10, gt3: 12, formula: 18 },
    description: '【固定不可调 · 基准角估算】原厂不支持踏板臂或面板倾角调节（铸铝框架夹角估算约 78°），需靠托盘倾角匹配',
  },
  'fanatec-podium': {
    id: 'fanatec-podium',
    brand: 'Fanatec',
    name: 'Fanatec Podium Pedals（约 70°–92° · 估算）',
    shortName: 'Fanatec Podium · ~70–92°',
    faceAngleFromDeckDeg: 84,
    faceAngleRangeDeg: [70, 92],
    angleRangeSource: 'estimated',
    armHeightMm: 214,
    padCenterHeightMm: 156,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 88,
    maxSwingDeg: 19,
    brakeMaxSwingDeg: 10,
    recommendedDeckTiltDeg: { rally: 6, gt3: 8, formula: 14 },
    description: '【估算区间】厂商说明锻造铝臂带多孔位调角但未公布精确度数，按结构估算约 70°–92°（调幅约 22°）',
  },

  // === Heusinkveld (HE) ===
  'heusinkveld-sprint': {
    id: 'heusinkveld-sprint',
    brand: 'Heusinkveld (HE)',
    name: 'Heusinkveld Sprint（65°–95° · 官方 30°）',
    shortName: 'HE Sprint · 65–95°',
    faceAngleFromDeckDeg: 82,
    faceAngleRangeDeg: [65, 95],
    angleRangeSource: 'official',
    armHeightMm: 205,
    padCenterHeightMm: 150,
    heelRestHeightMm: 22,
    pivotZOffsetMm: 86,
    maxSwingDeg: 19,
    brakeMaxSwingDeg: 11,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 16 },
    description: '【官方标称】30° 超宽调节区间（-25° 前倾至 +5° 后仰，即 65°–95°），几乎无需大倾角托盘即可覆盖全坐姿',
  },
  'heusinkveld-ultimate': {
    id: 'heusinkveld-ultimate',
    brand: 'Heusinkveld (HE)',
    name: 'Heusinkveld Ultimate+（约 65°–90° · 估算）',
    shortName: 'HE Ultimate+ · ~65–90°',
    faceAngleFromDeckDeg: 84,
    faceAngleRangeDeg: [65, 90],
    angleRangeSource: 'estimated',
    armHeightMm: 216,
    padCenterHeightMm: 158,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 88,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 10,
    recommendedDeckTiltDeg: { rally: 6, gt3: 8, formula: 14 },
    description: '【估算区间】官网未单列精确度数，参考 Sprint 结构与评测常用区间估算约 65°–90°（约 25°）',
  },

  // === Simucube ===
  'simucube-active-pro': {
    id: 'simucube-active-pro',
    brand: 'Simucube',
    name: 'Simucube ActivePedal Pro（72°–90° · 官方 18°）',
    shortName: 'SC Active Pro · 72–90°',
    faceAngleFromDeckDeg: 82,
    faceAngleRangeDeg: [72, 90],
    angleRangeSource: 'official',
    armHeightMm: 215,
    padCenterHeightMm: 156,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 90,
    maxSwingDeg: 19,
    brakeMaxSwingDeg: 11,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 15 },
    description: '【官方标称】18° 机械面板倾角调节（72°–90°），行程、刹车力与 ABS/TC 触觉反馈全软件可调',
  },
  'simucube-active-ultimate': {
    id: 'simucube-active-ultimate',
    brand: 'Simucube',
    name: 'Simucube ActivePedal Ultimate（72°–90° · 官方 18°）',
    shortName: 'SC Active Ult · 72–90°',
    faceAngleFromDeckDeg: 82,
    faceAngleRangeDeg: [72, 90],
    angleRangeSource: 'official',
    armHeightMm: 218,
    padCenterHeightMm: 158,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 92,
    maxSwingDeg: 19,
    brakeMaxSwingDeg: 10,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 15 },
    description: '【官方标称】旗舰主动踏板，18° 机械面板倾角调节（72°–90°），最高 170 kg 伺服力反馈',
  },
  'simucube-throttle': {
    id: 'simucube-throttle',
    brand: 'Simucube',
    name: 'Simucube Throttle / Co-Pedal（约 72°–90° · 估算）',
    shortName: 'SC Throttle · ~72–90°',
    faceAngleFromDeckDeg: 80,
    faceAngleRangeDeg: [72, 90],
    angleRangeSource: 'estimated',
    armHeightMm: 212,
    padCenterHeightMm: 154,
    heelRestHeightMm: 24,
    pivotZOffsetMm: 88,
    maxSwingDeg: 20,
    brakeMaxSwingDeg: 12,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 15 },
    description: '【估算区间】官方标称休止角 4°–14°，总面板夹角按匹配 ActivePedal 区间估算约 72°–90°',
  },
};

export const PEDAL_BRAND_ORDER: string[] = [
  'Simagic',
  'MOZA',
  'Conspit',
  'Logitech',
  'Thrustmaster',
  'Fanatec',
  'Heusinkveld (HE)',
  'Simucube',
];

export interface DriverAnthropometrics {
  heightCm: number;       // 150 - 205 cm
  legLengthCm: number;    // Inseam / leg length (hip-to-heel functional reach), auto-proportional if not customized
  armLengthCm: number;    // Shoulder-to-grip functional arm length
  bellyDepthCm: number;   // Abdomen / belly protrusion (0 = slim, 4 = average, 10-12 = prominent belly)
  posture: RigPostureStyle;
}

export type LeftFootTarget = 'rest' | 'clutch' | 'brake';
export type RightFootTarget = 'throttle' | 'brake' | 'rest';
/**
 * Brake/clutch pressing technique (throttle ALWAYS uses fixed-heel ankle pivot!):
 * - 'heel-pivot': heel stays planted on heel plate, thigh/knee stay stationary, ankle pivots
 * - 'leg-push': heavy braking / deep clutch — back braces into seat, knee extends slightly, ankle stays ~90°
 */
export type PedalPressMode = 'heel-pivot' | 'leg-push';

export interface RigMotionSim {
  steerAngleDeg: number;       // -360 .. +360 deg (full 1-turn left to 1-turn right!)
  leftFootTarget: LeftFootTarget;
  rightFootTarget: RightFootTarget;
  leftPedalPressPct: number;   // 0 .. 100% (press depth of left foot's target pedal)
  rightPedalPressPct: number;  // 0 .. 100% (press depth of right foot's target pedal)
  brakePressMode: PedalPressMode; // Press biomechanics for brake & clutch (throttle always heel-pivot!)
}

export const DEFAULT_RIG_MOTION_SIM: RigMotionSim = {
  steerAngleDeg: 0,
  leftFootTarget: 'brake',
  rightFootTarget: 'throttle',
  leftPedalPressPct: 0,
  rightPedalPressPct: 0,
  brakePressMode: 'leg-push',
};

export type InspectionFocusTarget =
  | 'monitor'
  | 'steering-belly'
  | 'steering-reach'
  | 'knee-deck'
  | 'pedal-ankle'
  | 'pedal-reach'
  | 'thigh-seat';

export interface RigInspectionIssue {
  id: string;
  severity: 'error' | 'warning';
  category: string;          // Short badge e.g. "屏幕干涉", "手臂干涉", "大腿挤压", "踝角锐角", "够不着"
  title: string;             // Concise headline describing exact angle/scenario
  detail: string;            // Measured metric + actionable suggestion
  cameraPreset: RigCameraPreset;
  focusTarget: InspectionFocusTarget;
  motionSim: Partial<RigMotionSim>;
}

export interface RigMonitorConfig {
  visible: boolean;
  isTripleMonitor: boolean;
  screenSize: number;           // Diagonal inches (24 - 65)
  aspectRatioA: number;         // e.g. 16, 21, 32
  aspectRatioB: number;         // e.g. 9
  curvature: number;            // cm (0 = flat, 100 = 1000R, 150 = 1500R, 180 = 1800R)
  tripleMonitorAngle: number;   // degrees (15 - 80)
  distanceToScreenCm: number;   // Horizontal distance from driver eye to center screen (cm)
  heightOffsetCm: number;       // Vertical center offset from driver eye (cm, -20..+30)
  applyTilt: boolean;           // Tilt monitor toward driver eyes when vertically offset
}

export const DEFAULT_RIG_MONITOR_CONFIG: RigMonitorConfig = {
  visible: true,
  isTripleMonitor: true,
  screenSize: 32,
  aspectRatioA: 16,
  aspectRatioB: 9,
  curvature: 0,
  tripleMonitorAngle: 60,
  distanceToScreenCm: 72,
  heightOffsetCm: 0,
  applyTilt: true,
};

export type InterferenceZoneId =
  | 'wheelbase'
  | 'wheel-uprights'
  | 'wheel-deck'
  | 'pedal-deck'
  | 'main-frame';

export interface MonitorInterferenceReport {
  hasCollision: boolean;
  collidingZones: InterferenceZoneId[];
  collidingLabels: string[];
  collidingPanels: ('center' | 'left' | 'right')[];
  minClearanceMm: number | null;
}

/**
 * Symmetrically mirrored manual part overrides (null = follow automatic ergonomic solver).
 * Left/right rails, uprights, and pedal risers always stay mirrored in sync, and dependent
 * parts are clamped within physically valid mounting ranges.
 */
export interface RigPartOverrides {
  frameLengthMm: number | null;
  frameInnerWidthMm: number | null;
  wheelUprightHeightMm: number | null;
  wheelUprightZMm: number | null;     // Distance from rear rail end (mm)
  wheelDeckHeightMm: number | null;   // Flat crossbeam center height above floor (mm)
  wheelbaseTiltDeg: number | null;    // Tilt angle of wheelbase adapter bracket (0 - 25 deg)
  pedalUprightHeightMm: number | null;// Pedal riser height above main rail top (0 - 340 mm)
  pedalOffsetZMm: number | null;      // Pedal deck center distance from rear rail end (mm)
  pedalTiltDeg: number | null;        // Pedal tray angle (-35 - +35 deg, auto solves 90° ankle!)
  seatRailHeightMm: number | null;    // Seat cushion base height above floor (mm)
  seatOffsetZMm: number | null;       // Seat fore/aft adjustment along slider (mm, -100..+100)
}

export const EMPTY_PART_OVERRIDES: RigPartOverrides = {
  frameLengthMm: null,
  frameInnerWidthMm: null,
  wheelUprightHeightMm: null,
  wheelUprightZMm: null,
  wheelDeckHeightMm: null,
  wheelbaseTiltDeg: null,
  pedalUprightHeightMm: null,
  pedalOffsetZMm: null,
  pedalTiltDeg: null,
  seatRailHeightMm: null,
  seatOffsetZMm: null,
};

/**
 * Extensible slot registry for non-profile mounting hardware & future custom brackets/plates.
 * New custom parts (e.g. CNC front-mount brackets, quick-adjust pedal plates) can be appended here.
 */
export type HardwareSlotId =
  | 'wheelbase-tilt-bracket'
  | 'upright-fasteners'
  | 'seat-side-brackets'
  | 'seat-sliders'
  | 'pedal-l-brackets'
  | 'pedal-mounting-plate'
  | 'corner-gussets'
  | 'leveling-feet';

export interface HardwareBomItem {
  slot: HardwareSlotId;
  name: string;
  spec: string;
  qty: number;
  unit: string;
  extensibleNote?: string;
}

export interface ProfileCutItem {
  id: string;
  module: BomModuleId;
  role: string;
  profileCode: string;
  lengthMm: number;
  qty: number;
  totalMeters: number;
  weightKg: number;
}

export interface RigBom {
  profileSeries: ProfileSeriesId;
  profiles: ProfileCutItem[];
  hardware: HardwareBomItem[];
  totalProfileMeters: number;
  totalProfileWeightKg: number;
  totalPieceCount: number;
}

export type ComfortStatus = 'optimal' | 'warning' | 'out';

export interface ErgonomicReadout {
  kneeAngleDeg: number;
  kneeStatus: ComfortStatus;
  elbowAngleDeg: number;
  elbowStatus: ComfortStatus;
  ankleAngleDeg: number;
  ankleStatus: ComfortStatus;
  backReclineDeg: number;
  kneeClearanceMm: number; // Vertical gap between knee top & bottom of flat wheel crossbeam
  kneeClearanceStatus: ComfortStatus;
  eyeHeightMm: number;
  wheelRimToEyeMm: number;

  // Dynamic motion ergonomics (±360° steering reach / belly interference + multi-pedal press check)
  steerAngleDeg: number;
  leftPedalPressPct: number;
  rightPedalPressPct: number;
  topHandElbowDeg: number;           // Upper hand elbow angle at current steer
  steer90TopHandElbowDeg: number;    // Worst-case 12-o'clock top hand elbow angle at 90° turn
  steer90ReachMarginMm: number;      // Remaining arm length to 12-o'clock grip (< 0 = unreachable)
  wheelReachStatus: ComfortStatus;
  wheelTooFar: boolean;              // Too far: upper arm straight/cannot hook over top of rim at 90°
  armBodyClearanceMm: number;        // Minimum clearance between arms and torso/belly (mm, < 0 = collision!)
  armBodyInterference: boolean;      // True when either forearm/elbow intersects torso or belly
  leftArmColliding: boolean;
  rightArmColliding: boolean;
  leftArmTooFar: boolean;            // True when left arm cannot comfortably reach current grip
  rightArmTooFar: boolean;           // True when right arm cannot comfortably reach current grip
  leftLegKneeDeg: number;
  rightLegKneeDeg: number;
  leftLegAnkleDeg: number;
  rightLegAnkleDeg: number;
  leftLegTooShort: boolean;          // True when left leg cannot reach current pedal position
  rightLegTooShort: boolean;         // True when right leg cannot reach current pedal position
  leftAnkleAcute: boolean;           // True when left foot-to-shin angle < 90° (acute)
  rightAnkleAcute: boolean;          // True when right foot-to-shin angle < 90° (acute)
  leftAnkleOverExtended: boolean;    // True when fixed-heel ankle plantarflexes > 125° or beyond foot reach
  rightAnkleOverExtended: boolean;   // True when fixed-heel ankle plantarflexes > 125° or beyond foot reach
  leftThighSeatCompressionMm: number;// Thigh penetration into seat front cushion lip (mm; > 24 = excess!)
  rightThighSeatCompressionMm: number;
  leftThighSeatInterference: boolean;// Exceeds thigh muscle + cushion deformation -> mark thigh red!
  rightThighSeatInterference: boolean;
  leftLegOverExtended: boolean;
  rightLegOverExtended: boolean;
  pressedKneeAngleDeg: number;       // Worst-case knee angle at 100% full pedal depression
  pressedAnkleAngleDeg: number;      // Active foot ankle angle at current pedal press
  pedalFullPressReachable: boolean;  // False when either leg locks straight or cannot reach 100% travel
  pedalPressStatus: ComfortStatus;
}

export interface Vec3Mm {
  x: number;
  y: number;
  z: number;
}

export interface SolvedRigGeometry {
  profileSeries: ProfileSeriesId;
  profile: ProfileSeriesSpec;
  structure: RigStructureConfig;
  wheelbaseId: WheelbaseId;
  pedalModelId: PedalModelId;
  pedalSpec: PedalModelSpec;
  motionSim: RigMotionSim;
  posture: RigPostureStyle;

  // Frame coordinates in mm (X = right, Y = up from floor 0, Z = forward from rear end 0 -> +frameLengthMm)
  frameLengthMm: number;
  frameInnerWidthMm: number;
  frameOuterWidthMm: number;
  railCenterXMm: number;
  railBottomYMm: number;
  railCenterYMm: number;
  railTopYMm: number;
  /** Exact Z positions of the 3 "日" chassis crossbeams (rear, mid-seat, front) */
  baseCrossbeamZMm: [number, number, number];

  // Seat module geometry (mm)
  seatBaseYMm: number;          // Bottom of seat cushion/shell above floor
  seatCushionSurfaceYMm: number;// Butt contact height above floor
  seatOwnHeightMm: number;      // Resolved seat's own cushion/lift height
  seatRiserActualHeightMm: number; // 0 for direct mount; 30/40/60/80/90 for riser extrusions
  seatRiserProfileCode: string | null;
  seatCenterZMm: number;        // Seat base center along Z from rear
  seatOffsetZMm: number;
  defaultBackReclineDeg: number;// Baseline posture backrest angle (Rally 11 / GT3 16 / Formula 35)
  seatBackReclineDeg: number;   // Resolved backrest angle from vertical (deg)
  backReclineRad: number;
  seatPanTiltDeg: number;       // Resolved seat pan tilt delta (deg; independent on Rally, coupled on GT3/Formula)
  seatPanTiltRad: number;
  seatSubRailLengthMm: number;
  seatSubRailSpanXMm: number;

  // Wheel uprights, flat crossbeam, and tilted adapter bracket (mm)
  wheelUprightHeightMm: number;    // Height above main rail top (UI reference height)
  wheelUprightBottomYMm: number;   // railTopYMm (top-flush) OR railBottomYMm (side-outside!)
  wheelUprightCutLengthMm: number; // True aluminum cut length (adds railH when side-outside!)
  wheelUprightCenterXMm: number;   // Lateral center X of each upright
  wheelCrossbeamLengthMm: number;  // Exact flat wheel crossbeam cut length (W_inner vs W_outer + 2*plate)
  wheelUprightZMm: number;         // Upright center Z along main rail
  wheelDeckHeightMm: number;       // Flat horizontal crossbeam center Y above floor
  wheelDeckTopYMm: number;         // Top surface of flat horizontal crossbeam (adapter sits here!)
  wheelDeckBottomYMm: number;
  wheelbaseTiltDeg: number;        // Adapter bracket tilt angle (deg)
  wheelbaseTiltRad: number;
  wheelRimCenterYMm: number;       // Steering wheel rim center Y (diameter- & offset-aware)
  wheelRimCenterZMm: number;       // Steering wheel rim center Z (diameter- & offset-aware)
  wheelDiameterMm: number;         // Selected outer steering wheel rim diameter (260 - 360 mm)
  wheelDishMm: number;             // Rim cone dish depth (0 - 95 mm)
  wheelHubOffsetMm: number;        // Wheel-side brand hub / QR / spacer axial offset (0 - 120 mm)
  totalWheelOffsetMm: number;      // dishMm + hubOffsetMm (axial distance from base QR to grip plane)
  wheelbaseTailRelEyeMm: number;   // Exact horizontal distance from eye to wheelbase rear-top tail (mm)
  adapterHeightMm: number;         // Tilt adapter vertical rise from flat crossbeam top to wheelbase baseplate

  // Pedal uprights / 4x L-plates & tilted pedal "口"-box / premade plate (mm)
  pedalUprightHeightMm: number;    // Support height above main rail top (0 - 340 mm)
  pedalOffsetZMm: number;          // Pedal deck center Z from rear
  pedalPostZMm: [number, number];  // Solved [rearPostZMm, frontPostZMm] along main rail (auto-avoids wheel uprights!)
  pedalRearPostAutoShiftedMm: number; // > 0 when rear pedal supports shifted forward to clear top-mounted wheel uprights
  pedalDeckYMm: number;            // Pedal heel deck center Y above floor
  pedalBoxDepthMm: number;         // Front-to-back depth of pedal "口" frame / plate (320 mm)
  pedalFaceAngleDeg: number;       // Effective pedal face angle relative to baseplate within pedal's own range
  pedalFaceAngleRangeDeg: [number, number]; // Mechanical adjustment range [min, max] of selected pedal model
  pedalTiltDeg: number;
  pedalTiltRad: number;
  pedalFaceCenterYMm: number;
  pedalFaceCenterZMm: number;
  pedalSwingRad: {
    clutch: number;
    brake: number;
    throttle: number;
  };

  // Dynamic valid slider bounds (so UI sliders stay cleanly clamped to coupled limits!)
  bounds: {
    frameLengthMm: [number, number];
    frameInnerWidthMm: [number, number];
    wheelUprightHeightMm: [number, number];
    wheelUprightZMm: [number, number];
    wheelDeckHeightMm: [number, number];
    wheelbaseTiltDeg: [number, number];
    pedalUprightHeightMm: [number, number];
    pedalOffsetZMm: [number, number];
    pedalTiltDeg: [number, number];
    seatRailHeightMm: [number, number];
    seatOffsetZMm: [number, number];
    seatBackReclineDeg: [number, number];
    seatPanTiltDeg: [number, number];
  };

  // Auto-recommended ergonomic baseline values for every part slider (shown as visual markers on sliders!)
  recommended: {
    frameLengthMm: number;
    frameInnerWidthMm: number;
    wheelUprightHeightMm: number;
    minSafeWheelUprightHeightMm: number; // Below this height, uprights force wheelDeckHeightMm downward
    wheelUprightZMm: number;
    wheelDeckHeightMm: number;
    wheelbaseTiltDeg: number;
    pedalUprightHeightMm: number;
    pedalOffsetZMm: number;
    pedalTiltDeg: number;
    seatRailHeightMm: number;
    seatOffsetZMm: number;
    seatBackReclineDeg: number;
    seatPanTiltDeg: number;
  };

  // Solved 3D anatomical mannequin joint coordinates (mm)
  joints: {
    eye: Vec3Mm;
    headCenter: Vec3Mm;
    shoulder: Vec3Mm;
    hip: Vec3Mm;
    // Legacy/centerline references
    knee: Vec3Mm;
    ankle: Vec3Mm;
    footTip: Vec3Mm;
    elbow: Vec3Mm;
    wrist: Vec3Mm;
    // Full 3D independent left/right limbs (supporting 90° steering & right-pedal press!)
    leftElbow: Vec3Mm;
    leftWrist: Vec3Mm;
    rightElbow: Vec3Mm;
    rightWrist: Vec3Mm;
    leftKnee: Vec3Mm;
    leftAnkle: Vec3Mm;
    leftFootTip: Vec3Mm;
    rightKnee: Vec3Mm;
    rightAnkle: Vec3Mm;
    rightFootTip: Vec3Mm;
    // Torso belly ellipsoid geometry for rendering & arm-to-belly interference check
    bellyCenter: Vec3Mm;
    bellyRadiiMm: Vec3Mm;
    bellyDepthMm: number;
    shoulderHalfWidthMm: number;
    hipHalfWidthMm: number;
  };

  ergonomics: ErgonomicReadout;
  bom: RigBom;
}
