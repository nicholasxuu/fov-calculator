import {
  DEFAULT_WHEELBASE_ID,
  SteeringWheelConfig,
  WHEELBASE_SPECS,
  WheelbaseId,
  sanitizeSteeringWheelConfig,
} from '../Fov3D/wheelbases';
import type { RigExportState } from './blueprintCodec';
import { estimateArmLengthCm, estimateLegLengthCm } from './solver';
import {
  DEFAULT_RIG_MONITOR_CONFIG,
  DEFAULT_RIG_STRUCTURE_CONFIG,
  EMPTY_PART_OVERRIDES,
  PEDAL_MODEL_SPECS,
  PedalModelId,
  ProfileFinish,
  ProfileSeriesId,
  RigMonitorConfig,
  RigPostureStyle,
} from './types';

export const RIG_DESIGNER_STORAGE_KEY = 'rigDesigner_state_v1';
export const FOV3D_USE_CUSTOM_RIG_KEY = 'fov3d_useCustomRig';
export const FOV3D_WHEEL_CONFIG_KEY = 'fov3d_wheelConfig';

const DEFAULT_HEIGHT_CM = 175;
const DEFAULT_BELLY_CM = 4;

export function readFovCalculatorMonitorDefaults(): RigMonitorConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_RIG_MONITOR_CONFIG };
  const readNum = (key: string, fallback: number): number => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      const val = Number(JSON.parse(raw));
      return Number.isFinite(val) ? val : fallback;
    } catch {
      return fallback;
    }
  };
  const readBool = (key: string, fallback: boolean): boolean => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      const val = JSON.parse(raw);
      return typeof val === 'boolean' ? val : fallback;
    } catch {
      return fallback;
    }
  };

  return {
    visible: true,
    isTripleMonitor: readBool('isTripleMonitor', DEFAULT_RIG_MONITOR_CONFIG.isTripleMonitor),
    screenSize: Math.min(
      65,
      Math.max(24, Math.round(readNum('screenSize', DEFAULT_RIG_MONITOR_CONFIG.screenSize))),
    ),
    aspectRatioA: readNum('aspectRatioA', DEFAULT_RIG_MONITOR_CONFIG.aspectRatioA),
    aspectRatioB: readNum('aspectRatioB', DEFAULT_RIG_MONITOR_CONFIG.aspectRatioB),
    curvature: Math.max(0, readNum('curvature', DEFAULT_RIG_MONITOR_CONFIG.curvature)),
    tripleMonitorAngle: Math.min(
      80,
      Math.max(
        15,
        Math.round(readNum('tripleMonitorAngle', DEFAULT_RIG_MONITOR_CONFIG.tripleMonitorAngle)),
      ),
    ),
    distanceToScreenCm: Math.min(
      120,
      Math.max(
        40,
        Math.round(readNum('distanceToScreen', DEFAULT_RIG_MONITOR_CONFIG.distanceToScreenCm)),
      ),
    ),
    heightOffsetCm: Math.min(
      30,
      Math.max(
        -20,
        Math.round(readNum('monitorHeightOffset', DEFAULT_RIG_MONITOR_CONFIG.heightOffsetCm)),
      ),
    ),
    applyTilt: readBool('applyMonitorTilt', DEFAULT_RIG_MONITOR_CONFIG.applyTilt),
  };
}

/**
 * Loads the persisted custom rig configuration from localStorage if the user has
 * designed or imported one in /rig-designer. Returns null if no rig is saved yet.
 */
export function loadSavedRigFromStorage(): RigExportState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RIG_DESIGNER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RigExportState>;
    const validSeries: ProfileSeriesId =
      parsed.profileSeries === '3090' || parsed.profileSeries === '4080'
        ? parsed.profileSeries
        : '4080';
    const validFinish: ProfileFinish =
      parsed.profileFinish === 'black' || parsed.profileFinish === 'silver'
        ? parsed.profileFinish
        : 'silver';
    const validWb: WheelbaseId = WHEELBASE_SPECS.some((w) => w.id === parsed.wheelbaseId)
      ? (parsed.wheelbaseId as WheelbaseId)
      : DEFAULT_WHEELBASE_ID;
    const validPedal: PedalModelId =
      parsed.pedalModelId && parsed.pedalModelId in PEDAL_MODEL_SPECS
        ? (parsed.pedalModelId as PedalModelId)
        : 'simagic-p2000';
    const parsedDriver = parsed.driver;
    const heightCm = Number(parsedDriver?.heightCm) || DEFAULT_HEIGHT_CM;
    const validPosture: RigPostureStyle =
      parsedDriver?.posture === 'rally' ||
      parsedDriver?.posture === 'gt3' ||
      parsedDriver?.posture === 'formula'
        ? parsedDriver.posture
        : 'gt3';
    const fovMonitorDefaults = readFovCalculatorMonitorDefaults();

    return {
      profileSeries: validSeries,
      profileFinish: validFinish,
      driver: {
        heightCm,
        legLengthCm: Number(parsedDriver?.legLengthCm) || estimateLegLengthCm(heightCm),
        armLengthCm: Number(parsedDriver?.armLengthCm) || estimateArmLengthCm(heightCm),
        bellyDepthCm:
          typeof parsedDriver?.bellyDepthCm === 'number' &&
          Number.isFinite(parsedDriver.bellyDepthCm)
            ? parsedDriver.bellyDepthCm
            : DEFAULT_BELLY_CM,
        posture: validPosture,
      },
      legManual: Boolean(parsed.legManual),
      armManual: Boolean(parsed.armManual),
      wheelbaseId: validWb,
      pedalModelId: validPedal,
      structure: {
        seat: {
          ...DEFAULT_RIG_STRUCTURE_CONFIG.seat,
          ...(parsed.structure?.seat ?? {}),
        },
        upright: {
          ...DEFAULT_RIG_STRUCTURE_CONFIG.upright,
          ...(parsed.structure?.upright ?? {}),
        },
        pedal: {
          ...DEFAULT_RIG_STRUCTURE_CONFIG.pedal,
          ...(parsed.structure?.pedal ?? {}),
        },
        wheel: sanitizeSteeringWheelConfig(parsed.structure?.wheel),
      },
      overrides: {
        ...EMPTY_PART_OVERRIDES,
        ...(parsed.overrides ?? {}),
      },
      monitor: {
        ...fovMonitorDefaults,
        ...(parsed.monitor ?? {}),
      },
    };
  } catch {
    return null;
  }
}

/**
 * Persists the /rig-designer state to localStorage AND syncs its monitor, wheelbase,
 * and car-posture settings directly into the FOV Calculator's localStorage keys so
 * switching to `/` immediately displays both the custom rig and matching monitor setup.
 */
export function saveRigStateAndSyncFov(
  state: RigExportState,
  enableCustomRigInFov = true,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RIG_DESIGNER_STORAGE_KEY, JSON.stringify(state));

    // Sync monitor geometry to FOV Calculator's useStickyState keys
    window.localStorage.setItem('isTripleMonitor', JSON.stringify(state.monitor.isTripleMonitor));
    window.localStorage.setItem('screenSize', JSON.stringify(state.monitor.screenSize));
    window.localStorage.setItem('aspectRatioA', JSON.stringify(state.monitor.aspectRatioA));
    window.localStorage.setItem('aspectRatioB', JSON.stringify(state.monitor.aspectRatioB));
    window.localStorage.setItem('curvature', JSON.stringify(state.monitor.curvature));
    window.localStorage.setItem(
      'tripleMonitorAngle',
      JSON.stringify(state.monitor.tripleMonitorAngle),
    );
    window.localStorage.setItem(
      'distanceToScreen',
      JSON.stringify(state.monitor.distanceToScreenCm),
    );
    window.localStorage.setItem(
      'monitorHeightOffset',
      JSON.stringify(state.monitor.heightOffsetCm),
    );
    window.localStorage.setItem('applyMonitorTilt', JSON.stringify(state.monitor.applyTilt));

    // Sync wheelbase, steering wheel config & matching cockpit car type to FOV Calculator 3D Room
    window.localStorage.setItem('fov3d_wheelbaseId', JSON.stringify(state.wheelbaseId));
    window.localStorage.setItem(
      FOV3D_WHEEL_CONFIG_KEY,
      JSON.stringify(sanitizeSteeringWheelConfig(state.structure.wheel)),
    );
    const carType = state.driver.posture === 'rally' ? 'street' : state.driver.posture;
    window.localStorage.setItem('fov3d_carType', JSON.stringify(carType));

    if (enableCustomRigInFov) {
      window.localStorage.setItem(FOV3D_USE_CUSTOM_RIG_KEY, JSON.stringify(true));
    }
  } catch {
    // Ignore storage quota/permission errors
  }
}

/**
 * Reverse-syncs monitor parameter changes made inside the FOV Calculator back into
 * an existing saved rig's `monitor` config so /rig-designer stays seamlessly aligned.
 */
export function syncFovMonitorToSavedRig(patch: Partial<RigMonitorConfig>): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadSavedRigFromStorage();
    if (!existing) return;
    const updated: RigExportState = {
      ...existing,
      monitor: {
        ...existing.monitor,
        ...patch,
      },
    };
    window.localStorage.setItem(RIG_DESIGNER_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function syncFovWheelbaseToSavedRig(wheelbaseId: WheelbaseId): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadSavedRigFromStorage();
    if (!existing) return;
    const updated: RigExportState = {
      ...existing,
      wheelbaseId,
    };
    window.localStorage.setItem(RIG_DESIGNER_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function syncFovWheelConfigToSavedRig(wheel: SteeringWheelConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadSavedRigFromStorage();
    if (!existing) return;
    const updated: RigExportState = {
      ...existing,
      structure: {
        ...existing.structure,
        wheel: sanitizeSteeringWheelConfig(wheel),
      },
    };
    window.localStorage.setItem(RIG_DESIGNER_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function readUseCustomRigPreference(hasSavedRig: boolean): boolean {
  if (!hasSavedRig || typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(FOV3D_USE_CUSTOM_RIG_KEY);
    if (raw === null) return true; // Default to showing the user's saved custom rig!
    return Boolean(JSON.parse(raw));
  } catch {
    return true;
  }
}

export function writeUseCustomRigPreference(useCustom: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FOV3D_USE_CUSTOM_RIG_KEY, JSON.stringify(useCustom));
  } catch {
    // Ignore storage errors
  }
}
