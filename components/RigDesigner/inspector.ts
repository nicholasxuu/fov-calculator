import { WheelbaseId } from '../Fov3D/wheelbases';
import { solveRigDesign } from './solver';
import {
  DriverAnthropometrics,
  LeftFootTarget,
  MonitorInterferenceReport,
  PedalModelId,
  PedalPressMode,
  ProfileSeriesId,
  RigInspectionIssue,
  RigMonitorConfig,
  RigPartOverrides,
  RigStructureConfig,
  RightFootTarget,
} from './types';

interface PedalScenario {
  label: string;
  leftFootTarget: LeftFootTarget;
  rightFootTarget: RightFootTarget;
  leftPedalPressPct: number;
  rightPedalPressPct: number;
  activeSide: 'left' | 'right';
}

/**
 * Automatically sweeps critical steering angles (-160°..+160°), all multi-pedal
 * footwork combinations (clutch, left/right brake, throttle at 0% & 100%),
 * thigh-to-seat cushion compression, knee-to-wheel-deck clearance, and monitor
 * interference to enumerate every ergonomic or physical conflict with a 1-click
 * camera & pose replay target.
 */
export function runRigFullInspection(params: {
  profileSeries: ProfileSeriesId;
  driver: DriverAnthropometrics;
  wheelbaseId: WheelbaseId;
  pedalModelId: PedalModelId;
  overrides: RigPartOverrides;
  structure: RigStructureConfig;
  brakePressMode: PedalPressMode;
  monitorConfig: RigMonitorConfig;
  monitorInterference: MonitorInterferenceReport;
}): RigInspectionIssue[] {
  const {
    profileSeries,
    driver,
    wheelbaseId,
    pedalModelId,
    overrides,
    structure,
    brakePressMode,
    monitorConfig,
    monitorInterference,
  } = params;

  const issues: RigInspectionIssue[] = [];

  // 1. Monitor Interference Check
  if (monitorConfig.visible && monitorInterference.hasCollision) {
    issues.push({
      id: 'monitor-collision',
      severity: 'error',
      category: '屏幕干涉',
      title: `${monitorInterference.collidingLabels.join('、')}与显示器碰撞`,
      detail: '调大眼屏距、适当调高显示器高度或降低立柱/横梁以留出安全净空',
      cameraPreset: 'side',
      focusTarget: 'monitor',
      motionSim: { steerAngleDeg: 0 },
    });
  }

  // 2. Dense Full-Range Steering Sweep (-360°..+360° every 5°) for Arm-to-Body (Belly/Chest/Thigh)
  //    Collision & Unreachable Rim so NO steering angle on the slider can ever slip through!
  const steerAngles: number[] = [];
  for (let deg = -360; deg <= 360; deg += 5) {
    steerAngles.push(deg);
  }
  let worstBellyClearance = Infinity;
  let worstBellyAngle = 90;
  let worstReachMargin = Infinity;
  let worstReachAngle = 90;
  let worstReachElbow = 0;

  for (const deg of steerAngles) {
    const solved = solveRigDesign(
      profileSeries,
      driver,
      wheelbaseId,
      overrides,
      pedalModelId,
      {
        steerAngleDeg: deg,
        leftFootTarget: 'brake',
        rightFootTarget: 'throttle',
        leftPedalPressPct: 0,
        rightPedalPressPct: 0,
        brakePressMode,
      },
      structure,
    );
    const e = solved.ergonomics;

    if (
      (e.leftArmColliding || e.rightArmColliding) &&
      e.armBodyClearanceMm < worstBellyClearance
    ) {
      worstBellyClearance = e.armBodyClearanceMm;
      worstBellyAngle = deg;
    }

    if (e.leftArmTooFar || e.rightArmTooFar || (Math.abs(deg) === 90 && e.wheelTooFar)) {
      const margin = e.steer90ReachMarginMm;
      if (margin < worstReachMargin) {
        worstReachMargin = margin;
        worstReachAngle = deg === 0 ? 90 : deg;
        worstReachElbow = e.topHandElbowDeg;
      }
    }
  }

  if (worstBellyClearance < 0) {
    const dirLabel =
      worstBellyAngle > 0
        ? `右转 ${worstBellyAngle}°`
        : worstBellyAngle < 0
          ? `左转 ${Math.abs(worstBellyAngle)}°`
          : '回正 0°';
    issues.push({
      id: 'steering-belly',
      severity: 'error',
      category: '手臂干涉',
      title: `方向盘${dirLabel}时手臂与身体/肚腩/大腿干涉（净空 ${worstBellyClearance} mm）`,
      detail: '该转角下手臂会擦撞躯干、肚腩或大腿，建议将方向盘立柱往前移或适当抬高平横梁',
      cameraPreset: 'orbit',
      focusTarget: 'steering-belly',
      motionSim: {
        steerAngleDeg: worstBellyAngle,
        leftPedalPressPct: 0,
        rightPedalPressPct: 0,
      },
    });
  }

  if (worstReachMargin < Infinity) {
    const dirLabel =
      worstReachAngle > 0
        ? `右转 ${worstReachAngle}°`
        : `左转 ${Math.abs(worstReachAngle)}°`;
    issues.push({
      id: 'steering-reach',
      severity: 'error',
      category: '手臂够不着',
      title: `方向盘${dirLabel}时上手过直/够不到盘顶（肘角 ${worstReachElbow}°）`,
      detail: `臂展余量仅 ${worstReachMargin} mm，建议拉近方向盘立柱或将座椅滑轨适当往前移`,
      cameraPreset: 'side',
      focusTarget: 'steering-reach',
      motionSim: {
        steerAngleDeg: worstReachAngle,
        leftPedalPressPct: 0,
        rightPedalPressPct: 0,
      },
    });
  }

  // 3. Multi-Pedal Sweep: Clutch, Left Brake, Right Brake, Throttle at 0% & 100%
  const isFormula = driver.posture === 'formula';
  const pedalScenarios: PedalScenario[] = [
    ...(isFormula
      ? []
      : ([
          {
            label: '左脚离合（松开 0%）',
            leftFootTarget: 'clutch',
            rightFootTarget: 'throttle',
            leftPedalPressPct: 0,
            rightPedalPressPct: 0,
            activeSide: 'left',
          },
          {
            label: '左脚离合（踩到底 100%）',
            leftFootTarget: 'clutch',
            rightFootTarget: 'throttle',
            leftPedalPressPct: 100,
            rightPedalPressPct: 0,
            activeSide: 'left',
          },
        ] as PedalScenario[])),
    {
      label: '左脚刹车（松开 0%）',
      leftFootTarget: 'brake',
      rightFootTarget: 'throttle',
      leftPedalPressPct: 0,
      rightPedalPressPct: 0,
      activeSide: 'left',
    },
    {
      label: '左脚刹车（踩到底 100%）',
      leftFootTarget: 'brake',
      rightFootTarget: 'throttle',
      leftPedalPressPct: 100,
      rightPedalPressPct: 0,
      activeSide: 'left',
    },
    {
      label: '右脚刹车（松开 0%）',
      leftFootTarget: 'rest',
      rightFootTarget: 'brake',
      leftPedalPressPct: 0,
      rightPedalPressPct: 0,
      activeSide: 'right',
    },
    {
      label: '右脚刹车（踩到底 100%）',
      leftFootTarget: 'rest',
      rightFootTarget: 'brake',
      leftPedalPressPct: 0,
      rightPedalPressPct: 100,
      activeSide: 'right',
    },
    {
      label: '右脚油门（松开 0%）',
      leftFootTarget: 'brake',
      rightFootTarget: 'throttle',
      leftPedalPressPct: 0,
      rightPedalPressPct: 0,
      activeSide: 'right',
    },
    {
      label: '右脚油门（踩到底 100%）',
      leftFootTarget: 'brake',
      rightFootTarget: 'throttle',
      leftPedalPressPct: 0,
      rightPedalPressPct: 100,
      activeSide: 'right',
    },
  ];

  let worstAcuteAnkle = 999;
  let worstAcuteScenario: PedalScenario | null = null;

  let worstOverAnkle = 0;
  let worstOverScenario: PedalScenario | null = null;

  let worstShortKnee = 0;
  let worstShortScenario: PedalScenario | null = null;

  let worstThighCompress = 0;
  let worstThighScenario: PedalScenario | null = null;

  let worstKneeClearance = Infinity;
  let worstKneeClearScenario: PedalScenario | null = null;

  for (const sc of pedalScenarios) {
    const solved = solveRigDesign(
      profileSeries,
      driver,
      wheelbaseId,
      overrides,
      pedalModelId,
      {
        steerAngleDeg: 0,
        leftFootTarget: sc.leftFootTarget,
        rightFootTarget: sc.rightFootTarget,
        leftPedalPressPct: sc.leftPedalPressPct,
        rightPedalPressPct: sc.rightPedalPressPct,
        brakePressMode,
      },
      structure,
    );
    const e = solved.ergonomics;

    const sideAnkle = sc.activeSide === 'left' ? e.leftLegAnkleDeg : e.rightLegAnkleDeg;
    const sideAcute = sc.activeSide === 'left' ? e.leftAnkleAcute : e.rightAnkleAcute;
    const sideOver = sc.activeSide === 'left' ? e.leftAnkleOverExtended : e.rightAnkleOverExtended;
    const sideShort = sc.activeSide === 'left' ? e.leftLegTooShort : e.rightLegTooShort;
    const sideKnee = sc.activeSide === 'left' ? e.leftLegKneeDeg : e.rightLegKneeDeg;
    const sideThighInt =
      sc.activeSide === 'left' ? e.leftThighSeatInterference : e.rightThighSeatInterference;
    const sideThighComp =
      sc.activeSide === 'left' ? e.leftThighSeatCompressionMm : e.rightThighSeatCompressionMm;

    if (sideAcute && sideAnkle < worstAcuteAnkle) {
      worstAcuteAnkle = sideAnkle;
      worstAcuteScenario = sc;
    }

    if (sideOver && sideAnkle >= worstOverAnkle) {
      worstOverAnkle = sideAnkle;
      worstOverScenario = sc;
    }

    if (sideShort && sideKnee >= worstShortKnee) {
      worstShortKnee = sideKnee;
      worstShortScenario = sc;
    }

    if (sideThighInt && sideThighComp > worstThighCompress) {
      worstThighCompress = sideThighComp;
      worstThighScenario = sc;
    }

    if (e.kneeClearanceMm < 20 && e.kneeClearanceMm < worstKneeClearance) {
      worstKneeClearance = e.kneeClearanceMm;
      worstKneeClearScenario = sc;
    }
  }

  if (worstShortScenario) {
    issues.push({
      id: 'pedal-leg-too-short',
      severity: 'error',
      category: '腿长不够',
      title: `${worstShortScenario.label} 腿部过伸/够不到（膝角 ${worstShortKnee}°）`,
      detail: '整条腿已标红，建议拉近踏板前后位置或前移座椅滑轨',
      cameraPreset: 'side',
      focusTarget: 'pedal-reach',
      motionSim: {
        steerAngleDeg: 0,
        leftFootTarget: worstShortScenario.leftFootTarget,
        rightFootTarget: worstShortScenario.rightFootTarget,
        leftPedalPressPct: worstShortScenario.leftPedalPressPct,
        rightPedalPressPct: worstShortScenario.rightPedalPressPct,
      },
    });
  }

  if (worstThighScenario) {
    issues.push({
      id: 'thigh-seat-squeeze',
      severity: 'error',
      category: '大腿挤压',
      title: `${worstThighScenario.label} 大腿深压座椅前缘（压入 ${worstThighCompress} mm）`,
      detail: '已超过大腿肌肉与坐垫形变余量（24 mm），踏板偏远或偏低易导致踩不满，建议拉近或抬高踏板',
      cameraPreset: 'side',
      focusTarget: 'thigh-seat',
      motionSim: {
        steerAngleDeg: 0,
        leftFootTarget: worstThighScenario.leftFootTarget,
        rightFootTarget: worstThighScenario.rightFootTarget,
        leftPedalPressPct: worstThighScenario.leftPedalPressPct,
        rightPedalPressPct: worstThighScenario.rightPedalPressPct,
      },
    });
  }

  if (worstAcuteScenario) {
    issues.push({
      id: 'pedal-ankle-acute',
      severity: 'error',
      category: '踝角锐角',
      title: `${worstAcuteScenario.label} 脚底与小腿呈锐角（${worstAcuteAnkle}° < 90°）`,
      detail: '小腿与脚已标红，建议减小（或调负）踏板托盘倾角使自然踝角回归 90°',
      cameraPreset: 'side',
      focusTarget: 'pedal-ankle',
      motionSim: {
        steerAngleDeg: 0,
        leftFootTarget: worstAcuteScenario.leftFootTarget,
        rightFootTarget: worstAcuteScenario.rightFootTarget,
        leftPedalPressPct: worstAcuteScenario.leftPedalPressPct,
        rightPedalPressPct: worstAcuteScenario.rightPedalPressPct,
      },
    });
  }

  if (worstOverScenario) {
    issues.push({
      id: 'pedal-ankle-overext',
      severity: 'warning',
      category: '脚踝过伸',
      title: `${worstOverScenario.label} 脚跟固定时踝角过大/踮脚够不到（${worstOverAnkle}°）`,
      detail: '脚底前伸接近极限，建议略微增大踏板托盘倾角或拉近踏板',
      cameraPreset: 'side',
      focusTarget: 'pedal-ankle',
      motionSim: {
        steerAngleDeg: 0,
        leftFootTarget: worstOverScenario.leftFootTarget,
        rightFootTarget: worstOverScenario.rightFootTarget,
        leftPedalPressPct: worstOverScenario.leftPedalPressPct,
        rightPedalPressPct: worstOverScenario.rightPedalPressPct,
      },
    });
  }

  if (worstKneeClearScenario) {
    issues.push({
      id: 'knee-wheel-deck',
      severity: worstKneeClearance < 5 ? 'error' : 'warning',
      category: '膝盖干涉',
      title: `${worstKneeClearScenario.label} 膝盖距方向盘平横梁仅 ${worstKneeClearance} mm`,
      detail: '踩踏时膝盖易顶到横梁底面，建议适当抬高方向盘平横梁或降低踏板高度',
      cameraPreset: 'side',
      focusTarget: 'knee-deck',
      motionSim: {
        steerAngleDeg: 0,
        leftFootTarget: worstKneeClearScenario.leftFootTarget,
        rightFootTarget: worstKneeClearScenario.rightFootTarget,
        leftPedalPressPct: worstKneeClearScenario.leftPedalPressPct,
        rightPedalPressPct: worstKneeClearScenario.rightPedalPressPct,
      },
    });
  }

  return issues;
}
