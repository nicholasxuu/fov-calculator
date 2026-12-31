import { WheelbaseId } from '../Fov3D/wheelbases';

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
}

export interface RigStructureConfig {
  seat: SeatModuleConfig;
  upright: UprightModuleConfig;
  pedal: PedalModuleConfig;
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
  },
};

export type BomModuleId = 'chassis' | 'seat' | 'wheelbase' | 'pedal';

export const BOM_MODULE_LABELS: Record<BomModuleId, string> = {
  chassis: '日字底盘',
  seat: '座椅模块',
  wheelbase: '基座立柱',
  pedal: '踏板模块',
};

export type PedalModelId = 'simagic-p2000' | 'moza-srp' | 'heusinkveld-sprint';

export interface PedalModelSpec {
  id: PedalModelId;
  name: string;
  shortName: string;
  /** Angle of pedal arm/face relative to the pedal baseplate (deg): 90 = perpendicular, 70 = angled 20° forward */
  faceAngleFromDeckDeg: number;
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
  'simagic-p2000': {
    id: 'simagic-p2000',
    name: 'Simagic P2000（垂直立式 · 90°）',
    shortName: 'P2000 · 90°立式',
    faceAngleFromDeckDeg: 90,
    armHeightMm: 215,
    padCenterHeightMm: 158,
    heelRestHeightMm: 26,
    pivotZOffsetMm: 90,
    maxSwingDeg: 18,
    brakeMaxSwingDeg: 10,
    recommendedDeckTiltDeg: { rally: 4, gt3: 4, formula: 10 },
    description: '踏板面与底板 90° 垂直，自动按坐姿计算托盘倾角（支持负角前倾）使脚底与小腿呈 90°',
  },
  'moza-srp': {
    id: 'moza-srp',
    name: 'Moza SR-P（斜置踏板 · 70°）',
    shortName: 'Moza SR-P · 70°斜置',
    faceAngleFromDeckDeg: 70,
    armHeightMm: 192,
    padCenterHeightMm: 142,
    heelRestHeightMm: 18,
    pivotZOffsetMm: 78,
    maxSwingDeg: 21,
    brakeMaxSwingDeg: 15,
    recommendedDeckTiltDeg: { rally: 15, gt3: 18, formula: 25 },
    description: '踏板面与底板约 70° 夹角（自带 20° 前倾），自动按坐姿计算托盘倾角使脚底与小腿呈 90°',
  },
  'heusinkveld-sprint': {
    id: 'heusinkveld-sprint',
    name: 'Heusinkveld Sprint / P1000（82° 微倾）',
    shortName: 'Sprint / P1000 · 82°',
    faceAngleFromDeckDeg: 82,
    armHeightMm: 205,
    padCenterHeightMm: 150,
    heelRestHeightMm: 22,
    pivotZOffsetMm: 86,
    maxSwingDeg: 19,
    brakeMaxSwingDeg: 11,
    recommendedDeckTiltDeg: { rally: 8, gt3: 10, formula: 16 },
    description: '踏板面与底板约 82°（自带 8° 前倾），自动按坐姿计算托盘倾角使脚底与小腿呈 90°',
  },
};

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
  wheelRimCenterYMm: number;       // 320 mm steering wheel rim center Y
  wheelRimCenterZMm: number;       // 320 mm steering wheel rim center Z
  adapterHeightMm: number;         // Tilt adapter vertical rise from flat crossbeam top to wheelbase baseplate

  // Pedal uprights / 4x L-plates & tilted pedal "口"-box / premade plate (mm)
  pedalUprightHeightMm: number;    // Support height above main rail top (0 - 340 mm)
  pedalOffsetZMm: number;          // Pedal deck center Z from rear
  pedalPostZMm: [number, number];  // Solved [rearPostZMm, frontPostZMm] along main rail (auto-avoids wheel uprights!)
  pedalRearPostAutoShiftedMm: number; // > 0 when rear pedal supports shifted forward to clear top-mounted wheel uprights
  pedalDeckYMm: number;            // Pedal heel deck center Y above floor
  pedalBoxDepthMm: number;         // Front-to-back depth of pedal "口" frame / plate (320 mm)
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
