import React, { useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Button, Slider, Toast } from 'antd-mobile';
import {
  DEFAULT_STEERING_WHEEL_CONFIG,
  DEFAULT_WHEELBASE_ID,
  STEERING_WHEEL_PRESETS,
  SteeringWheelConfig,
  WHEELBASE_SPECS,
  WHEEL_DISH_PRESETS,
  WHEEL_HUB_OFFSET_PRESETS,
  WheelbaseId,
  sanitizeSteeringWheelConfig,
} from '../Fov3D/wheelbases';
import {
  RigDesignerCanvas,
  RigDesignerCanvasHandle,
} from './RigDesignerCanvas';
import { ErgonomicsGuideSection } from './ErgonomicsGuideSection';
import {
  RigExportState,
  decodeBlueprintImage,
  renderBlueprintCardJpg,
} from './blueprintCodec';
import {
  loadSavedRigFromStorage,
  readFovCalculatorMonitorDefaults,
  saveRigStateAndSyncFov,
} from './rigStorageSync';
import { runRigFullInspection } from './inspector';
import {
  estimateArmLengthCm,
  estimateLegLengthCm,
  solveRigDesign,
} from './solver';
import {
  BOM_MODULE_LABELS,
  ComfortStatus,
  DEFAULT_RIG_MONITOR_CONFIG,
  DEFAULT_RIG_MOTION_SIM,
  DEFAULT_RIG_STRUCTURE_CONFIG,
  DriverAnthropometrics,
  EMPTY_PART_OVERRIDES,
  LeftFootTarget,
  MonitorInterferenceReport,
  PEDAL_BRAND_ORDER,
  PEDAL_MODEL_SPECS,
  PROFILE_SERIES_SPECS,
  PedalDeckType,
  PedalModelId,
  PedalPressMode,
  PedalSupportType,
  ProfileFinish,
  ProfileSeriesId,
  RigInspectionIssue,
  RigMonitorConfig,
  RigMotionSim,
  RigPartOverrides,
  RigPostureStyle,
  RigStructureConfig,
  RightFootTarget,
  SeatMountType,
  SeatRiserHeightMm,
  UprightMountPosition,
  UprightSideFastener,
  UprightTopFastener,
} from './types';
import styles from '../../styles/RigDesigner.module.css';

export interface RigDesignerAppProps {
  /** When true (standalone single-page export), hide cross-page navigation to the FOV calculator. */
  standalone?: boolean;
}

type PersistedRigState = RigExportState;

const DEFAULT_HEIGHT_CM = 175;
const DEFAULT_BELLY_CM = 4;

const DEFAULT_STATE: PersistedRigState = {
  profileSeries: '4080',
  profileFinish: 'silver',
  driver: {
    heightCm: DEFAULT_HEIGHT_CM,
    legLengthCm: estimateLegLengthCm(DEFAULT_HEIGHT_CM),
    armLengthCm: estimateArmLengthCm(DEFAULT_HEIGHT_CM),
    bellyDepthCm: DEFAULT_BELLY_CM,
    posture: 'gt3',
  },
  legManual: false,
  armManual: false,
  wheelbaseId: DEFAULT_WHEELBASE_ID,
  pedalModelId: 'simagic-p2000',
  structure: {
    seat: { ...DEFAULT_RIG_STRUCTURE_CONFIG.seat },
    upright: { ...DEFAULT_RIG_STRUCTURE_CONFIG.upright },
    pedal: { ...DEFAULT_RIG_STRUCTURE_CONFIG.pedal },
  },
  overrides: { ...EMPTY_PART_OVERRIDES },
  monitor: { ...DEFAULT_RIG_MONITOR_CONFIG },
};

function loadInitialState(): PersistedRigState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  const saved = loadSavedRigFromStorage();
  if (saved) return saved;
  return {
    ...DEFAULT_STATE,
    monitor: readFovCalculatorMonitorDefaults(),
  };
}

interface PartSliderRowProps {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  isManual: boolean;
  recommendedValue?: number;
  recommendedText?: string;
  cautionBelowValue?: number;
  cautionBelowHint?: string;
  onChange: (val: number) => void;
  onReset: () => void;
}

function PartSliderRow({
  label,
  value,
  unit,
  min,
  max,
  step,
  isManual,
  recommendedValue,
  recommendedText,
  cautionBelowValue,
  cautionBelowHint,
  onChange,
  onReset,
}: PartSliderRowProps) {
  const safeMin = Math.min(min, max - step);
  const safeVal = Math.min(Math.max(value, safeMin), max);
  const span = Math.max(max - safeMin, 1);

  const hasRec =
    typeof recommendedValue === 'number' &&
    Number.isFinite(recommendedValue) &&
    recommendedValue >= safeMin &&
    recommendedValue <= max;
  const recPct = hasRec ? ((recommendedValue! - safeMin) / span) * 100 : 0;
  const recLabelLeftPct = Math.min(Math.max(recPct, 14), 86);
  const atRecommended = hasRec && Math.abs(safeVal - recommendedValue!) < step * 0.6;

  const hasCaution =
    typeof cautionBelowValue === 'number' &&
    Number.isFinite(cautionBelowValue) &&
    cautionBelowValue > safeMin &&
    cautionBelowValue <= max;
  const cautionPct = hasCaution ? ((cautionBelowValue! - safeMin) / span) * 100 : 0;
  const isBelowCaution = hasCaution && safeVal < cautionBelowValue!;

  return (
    <div className={styles.sliderBlock}>
      <div className={styles.sliderHeader}>
        <span className={styles.sliderLabel}>
          {label}
          {isManual && <span className={styles.manualChip}>手动</span>}
        </span>
        <span className={styles.sliderValueGroup}>
          <strong className={styles.sliderValue}>
            {Math.round(safeVal)} {unit}
          </strong>
          {isManual && (
            <button
              type="button"
              className={styles.resetMiniBtn}
              onClick={onReset}
              title="恢复推荐值"
            >
              ↺
            </button>
          )}
        </span>
      </div>
      <div className={styles.sliderRow}>
        <Button
          size="mini"
          onClick={() => onChange(Math.max(safeMin, safeVal - step))}
        >
          -
        </Button>
        <div
          className={`${styles.sliderTrackWrap}${hasRec ? ` ${styles.sliderTrackWrapWithMark}` : ''}`}
        >
          <Slider
            min={safeMin}
            max={max}
            step={step}
            value={safeVal}
            onChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
          />
          {hasCaution && (
            <span
              className={styles.cautionTick}
              style={{
                left: `calc(12px + (100% - 24px) * ${cautionPct / 100})`,
              }}
              title={cautionBelowHint ?? `安全下限 ${Math.round(cautionBelowValue!)} ${unit}`}
            />
          )}
          {hasRec && (
            <>
              <span
                className={styles.recTick}
                style={{
                  left: `calc(12px + (100% - 24px) * ${recPct / 100})`,
                }}
              />
              <button
                type="button"
                className={`${styles.recTag}${atRecommended ? ` ${styles.recTagActive}` : ''}`}
                style={{ left: `${recLabelLeftPct}%` }}
                onClick={onReset}
                title={`点击恢复推荐值 ${Math.round(recommendedValue!)} ${unit}`}
              >
                {recommendedText ?? `推荐 ${Math.round(recommendedValue!)}`}
              </button>
            </>
          )}
        </div>
        <Button
          size="mini"
          onClick={() => onChange(Math.min(max, safeVal + step))}
        >
          +
        </Button>
      </div>
      {hasCaution && cautionBelowHint && (
        <div
          className={`${styles.sliderCautionNote}${
            isBelowCaution ? ` ${styles.sliderCautionNoteWarn}` : ''
          }`}
        >
          {isBelowCaution
            ? `⚠ 低于 ${Math.round(cautionBelowValue!)} ${unit}：${cautionBelowHint}`
            : `下限标记 ${Math.round(cautionBelowValue!)} ${unit}（低于此值会压低方向盘平横梁高度）`}
        </div>
      )}
    </div>
  );
}

export const RigDesignerApp: React.FC<RigDesignerAppProps> = ({
  standalone = false,
}) => {
  const canvasRef = useRef<RigDesignerCanvasHandle>(null);
  const leftColumnRef = useRef<HTMLElement>(null);
  const inspectionCardRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<PersistedRigState>(() => loadInitialState());
  const [exportingBlueprint, setExportingBlueprint] = useState(false);
  const [importingBlueprint, setImportingBlueprint] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [motionSim, setMotionSim] = useState<RigMotionSim>({ ...DEFAULT_RIG_MOTION_SIM });
  const [inspectionIssues, setInspectionIssues] = useState<RigInspectionIssue[] | null>(null);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);
  const [interference, setInterference] = useState<MonitorInterferenceReport>({
    hasCollision: false,
    collidingZones: [],
    collidingLabels: [],
    collidingPanels: [],
    minClearanceMm: null,
  });

  const handleRunInspection = () => {
    const found = runRigFullInspection({
      profileSeries: state.profileSeries,
      driver: state.driver,
      wheelbaseId: state.wheelbaseId,
      pedalModelId: state.pedalModelId,
      overrides: state.overrides,
      structure: state.structure,
      brakePressMode: motionSim.brakePressMode,
      monitorConfig: state.monitor,
      monitorInterference: interference,
    });
    setInspectionIssues(found);
    setActiveIssueId(null);
    if (found.length === 0) {
      Toast.show({ content: '✓ 全面体检通过，未发现干涉或够不着问题', position: 'top' });
    } else {
      Toast.show({
        content: `检查发现 ${found.length} 项问题，点击下方提示可自动切到对应角度查看`,
        position: 'top',
      });
    }
    window.setTimeout(() => {
      inspectionCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
  };

  const updateSeatStructure = (patch: Partial<RigStructureConfig['seat']>) => {
    const affectsHeight =
      'mountType' in patch || 'riserHeightMm' in patch || 'seatOwnHeightMm' in patch;
    setState((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        seat: { ...prev.structure.seat, ...patch },
      },
      // Clear manual seat height override only when seat stacking height changes (keep it on tilt adjustments!)
      overrides: affectsHeight
        ? { ...prev.overrides, seatRailHeightMm: null }
        : prev.overrides,
    }));
  };

  const updateUprightStructure = (patch: Partial<RigStructureConfig['upright']>) => {
    setState((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        upright: { ...prev.structure.upright, ...patch },
      },
    }));
  };

  const updatePedalStructure = (patch: Partial<RigStructureConfig['pedal']>) => {
    setState((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        pedal: { ...prev.structure.pedal, ...patch },
      },
    }));
  };

  const handleFocusIssue = (issue: RigInspectionIssue) => {
    setActiveIssueId(issue.id);
    updateMotionSim(issue.motionSim);
    canvasRef.current?.focusIssue(issue.cameraPreset, issue.focusTarget);
    if (leftColumnRef.current && leftColumnRef.current.scrollTop > 180) {
      leftColumnRef.current.scrollTo({ top: 140, behavior: 'smooth' });
    }
  };

  const updateMonitor = (patch: Partial<RigMonitorConfig>) => {
    setState((prev) => ({
      ...prev,
      monitor: { ...prev.monitor, ...patch },
    }));
  };

  const updateMotionSim = (patch: Partial<RigMotionSim>) => {
    setMotionSim((prev) => {
      const next: RigMotionSim = { ...prev, ...patch };
      // Prevent both feet from stepping onto the same center brake pedal simultaneously
      if (patch.leftFootTarget === 'brake' && next.rightFootTarget === 'brake') {
        next.rightFootTarget = 'throttle';
      } else if (patch.rightFootTarget === 'brake' && next.leftFootTarget === 'brake') {
        next.leftFootTarget = 'rest';
        next.leftPedalPressPct = 0;
      }
      if (next.leftFootTarget === 'rest') {
        next.leftPedalPressPct = 0;
      }
      if (next.rightFootTarget === 'rest') {
        next.rightPedalPressPct = 0;
      }
      return next;
    });
  };

  const updatePedalModel = (pedalModelId: PedalModelId) => {
    setState((prev) => ({
      ...prev,
      pedalModelId,
      structure: {
        ...prev.structure,
        pedal: {
          ...prev.structure.pedal,
          faceAngleDeg: null,
        },
      },
      // Auto-adapt tray tilt to the new pedal geometry
      overrides: {
        ...prev.overrides,
        pedalTiltDeg: null,
      },
    }));
  };

  const syncMonitorFromFovCalc = () => {
    const synced = readFovCalculatorMonitorDefaults();
    setState((prev) => ({ ...prev, monitor: synced }));
    Toast.show({ content: '已同步 FOV 计算器的显示器参数', position: 'top' });
  };

  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  // Debounce localStorage + FOV sync writes (220 ms) during rapid slider drags, with immediate flush on unmount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveRigStateAndSyncFov(latestStateRef.current, true);
    }, 220);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state]);

  useEffect(() => {
    return () => {
      saveRigStateAndSyncFov(latestStateRef.current, true);
    };
  }, []);

  const design = useMemo(
    () =>
      solveRigDesign(
        state.profileSeries,
        state.driver,
        state.wheelbaseId,
        state.overrides,
        state.pedalModelId,
        motionSim,
        state.structure,
      ),
    [
      state.profileSeries,
      state.driver,
      state.wheelbaseId,
      state.overrides,
      state.pedalModelId,
      motionSim,
      state.structure,
    ],
  );

  const manualOverrideCount = useMemo(
    () =>
      Object.values(state.overrides).filter((v) => v !== null).length +
      (state.structure.seat.seatOwnHeightMm !== null ? 1 : 0) +
      (state.structure.seat.seatBackReclineDeg !== null ? 1 : 0) +
      (state.driver.posture === 'rally' && state.structure.seat.seatPanTiltDeg !== null ? 1 : 0),
    [
      state.overrides,
      state.driver.posture,
      state.structure.seat.seatOwnHeightMm,
      state.structure.seat.seatBackReclineDeg,
      state.structure.seat.seatPanTiltDeg,
    ],
  );

  const chassisManualCount =
    (state.overrides.frameLengthMm !== null ? 1 : 0) +
    (state.overrides.frameInnerWidthMm !== null ? 1 : 0);

  const seatManualCount =
    (state.overrides.seatRailHeightMm !== null ? 1 : 0) +
    (state.overrides.seatOffsetZMm !== null ? 1 : 0) +
    (state.structure.seat.seatOwnHeightMm !== null ? 1 : 0) +
    (state.structure.seat.seatBackReclineDeg !== null ? 1 : 0) +
    (state.driver.posture === 'rally' && state.structure.seat.seatPanTiltDeg !== null ? 1 : 0);

  const uprightManualCount =
    (state.overrides.wheelUprightHeightMm !== null ? 1 : 0) +
    (state.overrides.wheelDeckHeightMm !== null ? 1 : 0) +
    (state.overrides.wheelUprightZMm !== null ? 1 : 0) +
    (state.overrides.wheelbaseTiltDeg !== null ? 1 : 0);

  const pedalManualCount =
    (state.overrides.pedalUprightHeightMm !== null ? 1 : 0) +
    (state.overrides.pedalOffsetZMm !== null ? 1 : 0) +
    (state.overrides.pedalTiltDeg !== null ? 1 : 0);

  const wheelbaseBrands = useMemo(
    () => Array.from(new Set(WHEELBASE_SPECS.map((w) => w.brand))),
    [],
  );

  const updateHeight = (newHeightCm: number) => {
    setState((prev) => ({
      ...prev,
      driver: {
        ...prev.driver,
        heightCm: newHeightCm,
        legLengthCm: prev.legManual
          ? prev.driver.legLengthCm
          : estimateLegLengthCm(newHeightCm),
        armLengthCm: prev.armManual
          ? prev.driver.armLengthCm
          : estimateArmLengthCm(newHeightCm),
      },
    }));
  };

  const updatePosture = (posture: RigPostureStyle) => {
    setState((prev) => ({
      ...prev,
      driver: { ...prev.driver, posture },
      structure: {
        ...prev.structure,
        seat: {
          ...prev.structure.seat,
          seatOwnHeightMm: null,
          seatBackReclineDeg: null,
          seatPanTiltDeg: null,
        },
      },
      // Reset posture-dependent manual overrides so switching Rally/GT3/Formula snaps cleanly
      overrides: {
        ...prev.overrides,
        seatRailHeightMm: null,
        wheelDeckHeightMm: null,
        wheelUprightHeightMm: null,
        wheelbaseTiltDeg: null,
        pedalUprightHeightMm: null,
        pedalOffsetZMm: null,
        pedalTiltDeg: null,
      },
    }));
  };

  const setOverride = <K extends keyof RigPartOverrides>(
    key: K,
    val: RigPartOverrides[K],
  ) => {
    setState((prev) => ({
      ...prev,
      overrides: { ...prev.overrides, [key]: val },
    }));
  };

  const resetAllOverrides = () => {
    setState((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        seat: {
          ...prev.structure.seat,
          seatOwnHeightMm: null,
          seatBackReclineDeg: null,
          seatPanTiltDeg: null,
        },
      },
      overrides: { ...EMPTY_PART_OVERRIDES },
    }));
  };

  const updateWheelStructure = (patch: Partial<SteeringWheelConfig>) => {
    setState((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        wheel: sanitizeSteeringWheelConfig({
          ...prev.structure.wheel,
          ...patch,
        }),
      },
    }));
  };

  const resetChassisOverrides = () => {
    setState((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        frameLengthMm: null,
        frameInnerWidthMm: null,
      },
    }));
  };

  const resetSeatOverrides = () => {
    setState((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        seat: {
          ...prev.structure.seat,
          seatOwnHeightMm: null,
          seatBackReclineDeg: null,
          seatPanTiltDeg: null,
        },
      },
      overrides: {
        ...prev.overrides,
        seatRailHeightMm: null,
        seatOffsetZMm: null,
      },
    }));
  };

  const resetUprightOverrides = () => {
    setState((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        wheelUprightHeightMm: null,
        wheelDeckHeightMm: null,
        wheelUprightZMm: null,
        wheelbaseTiltDeg: null,
      },
    }));
  };

  const resetPedalOverrides = () => {
    setState((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        pedalUprightHeightMm: null,
        pedalOffsetZMm: null,
        pedalTiltDeg: null,
      },
    }));
  };

  const handleExportBlueprintJpg = async () => {
    const rigSnapshotDataUrl = canvasRef.current?.exportImage();
    if (!rigSnapshotDataUrl) return;
    setExportingBlueprint(true);
    try {
      const { dataUrl } = await renderBlueprintCardJpg({
        rigSnapshotDataUrl,
        state,
        design,
        jpegQuality: 0.9,
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `sim-rig-blueprint-${design.profileSeries}-${design.posture}-${design.frameLengthMm}x${design.frameOuterWidthMm}.jpg`;
      a.click();
      Toast.show({
        content: '✓ 已导出加密配置蓝图 JPG（含 3D 图、摘要与抗压缩二维码）',
        position: 'top',
      });
    } catch (err) {
      Toast.show({
        content: err instanceof Error ? err.message : '导出配置图失败',
        position: 'top',
      });
    } finally {
      setExportingBlueprint(false);
    }
  };

  const handleImportImageFile = async (file: File | Blob) => {
    setImportingBlueprint(true);
    try {
      const restored = await decodeBlueprintImage(file);
      setState(restored);
      setInspectionIssues(null);
      setActiveIssueId(null);
      Toast.show({
        content: `✓ 已离线还原全部配置（${restored.profileSeries} 型材 · ${restored.driver.posture.toUpperCase()}）`,
        position: 'top',
      });
    } catch (err) {
      Toast.show({
        content: err instanceof Error ? err.message : '导入配置图失败',
        position: 'top',
      });
    } finally {
      setImportingBlueprint(false);
    }
  };

  const handleImportInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handleImportImageFile(file);
    }
  };

  // Allow pasting a blueprint JPG directly from clipboard (e.g. copied from WeChat / Feishu)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleImportImageFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopyBom = async () => {
    const lines: string[] = [
      `# 模拟器铝型材支架下料清单 (${design.profile.label})`,
      `坐姿: ${design.posture.toUpperCase()} | 身高 ${state.driver.heightCm}cm / 腿长 ${state.driver.legLengthCm}cm / 臂长 ${state.driver.armLengthCm}cm`,
      `外廓尺寸: ${design.frameLengthMm} × ${design.frameOuterWidthMm} mm (内宽 ${design.frameInnerWidthMm} mm)`,
      '',
      '## 铝型材下料',
      ...design.bom.profiles.map(
        (p) =>
          `- [${BOM_MODULE_LABELS[p.module]}][${p.profileCode}] ${p.role}: ${p.lengthMm} mm × ${p.qty} 根 (小计 ${p.totalMeters.toFixed(2)} m / ${p.weightKg.toFixed(2)} kg)`,
      ),
      `总计: ${design.bom.totalPieceCount} 根 / ${design.bom.totalProfileMeters.toFixed(2)} m / 约 ${design.bom.totalProfileWeightKg.toFixed(1)} kg`,
      '',
      '## 非型材连接件与转接支架',
      ...design.bom.hardware.map(
        (h) => `- ${h.name} × ${h.qty}${h.unit} (${h.spec})`,
      ),
    ];
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      Toast.show({ content: '已复制型材下料与配件 BOM 清单', position: 'top' });
    } catch {
      window.prompt('请复制以下 BOM 清单:', text);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['模块', '类别', '规格/槽位', '名称/用途', '长度(mm)', '数量', '小计(m)', '估算重量(kg)', '备注'],
      ...design.bom.profiles.map((p) => [
        BOM_MODULE_LABELS[p.module],
        '铝型材',
        p.profileCode,
        p.role,
        String(p.lengthMm),
        String(p.qty),
        p.totalMeters.toFixed(2),
        p.weightKg.toFixed(2),
        '',
      ]),
      ...design.bom.hardware.map((h) => [
        '连接件/配件',
        '非型材件',
        h.slot,
        h.name,
        '-',
        `${h.qty}${h.unit}`,
        '-',
        '-',
        h.spec,
      ]),
    ];
    const csv =
      '\uFEFF' +
      rows
        .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sim-rig-bom-${design.profileSeries}-${design.frameLengthMm}x${design.frameOuterWidthMm}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const badgeTone = (s: ComfortStatus) =>
    s === 'optimal'
      ? styles.metricOptimal
      : s === 'warning'
        ? styles.metricWarning
        : styles.metricOut;

  return (
    <div
      className={styles.page}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          if (!isDragOver) setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer?.files?.[0];
        if (file && file.type.startsWith('image/')) {
          void handleImportImageFile(file);
        }
      }}
    >
      <Head>
        <title>模拟器铝型材支架设计工具 (3090 / 4080) - Sim Rig Designer</title>
        <meta
          name="description"
          content="基于 3090 / 4080 铝型材的赛车模拟器支架参数化设计工具，按身高、腿长、臂长与直驱基座自动计算人机坐姿、3D 实时预览与下料 BOM 清单。"
        />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </Head>

      <input
        ref={importInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleImportInputChange}
      />

      {isDragOver && (
        <div
          className={styles.dropOverlay}
          onDragLeave={() => setIsDragOver(false)}
        >
          <div className={styles.dropOverlayBox}>
            <strong>松开鼠标导入支架配置图</strong>
            <span>纯前端离线解析图片中的加密二维码，自动还原全部参数</span>
          </div>
        </div>
      )}

      {/* Top Navigation Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          {!standalone && (
            <Link
              href="/"
              prefetch={false}
              className={`adm-button adm-button-primary adm-button-fill-outline ${styles.backLink}`}
            >
              ← FOV 计算器
            </Link>
          )}
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>模拟器铝型材支架设计工具</h1>
            <span className={styles.subtitle}>
              标准 3090 / 4080 型材体系 · 平装横梁 + 可调倾角基座转接支架 · 支持加密配置图离线导出/导入
            </span>
          </div>
        </div>
        <div className={styles.headerActions}>
          {manualOverrideCount > 0 && (
            <Button fill="outline" size="small" onClick={resetAllOverrides}>
              恢复全部推荐 ({manualOverrideCount})
            </Button>
          )}
          <Button color="primary" size="small" onClick={handleRunInspection}>
            一键检查
          </Button>
          <Button
            color="primary"
            fill="outline"
            size="small"
            loading={exportingBlueprint}
            onClick={() => void handleExportBlueprintJpg()}
            aria-label="导出包含 3D 视图、配置摘要与加密二维码的 JPG 蓝图（抗压缩、可离线导入还原）"
          >
            导出配置图
          </Button>
          <Button
            fill="outline"
            size="small"
            loading={importingBlueprint}
            onClick={() => importInputRef.current?.click()}
            aria-label="选择导出的配置蓝图 JPG（也支持直接拖拽或 Ctrl+V / Cmd+V 粘贴图片）"
          >
            导入配置图
          </Button>
        </div>
      </header>

      <main className={styles.main}>
        {/* Left column: 3D Studio Viewport + Inspection Report + Motion Sim + Ergonomic Status + BOM */}
        <section ref={leftColumnRef} className={styles.leftColumn}>
          <RigDesignerCanvas
            ref={canvasRef}
            design={design}
            profileFinish={state.profileFinish}
            monitorConfig={state.monitor}
            motionSim={motionSim}
            onChangeProfileFinish={(finish) =>
              setState((prev) => ({ ...prev, profileFinish: finish }))
            }
            onUpdateMonitor={updateMonitor}
            onUpdateMotionSim={updateMotionSim}
            onInterferenceChange={setInterference}
            onUpdateOverride={setOverride}
          />

          {/* Auto-Diagnostic Inspection Results Panel (Click any alert to auto-jump angle & camera!) */}
          {inspectionIssues !== null && (
            <div
              ref={inspectionCardRef}
              className={`${styles.inspectionCard}${
                inspectionIssues.length === 0
                  ? ` ${styles.inspectionCardOk}`
                  : ` ${styles.inspectionCardWarn}`
              }`}
            >
              <div className={styles.inspectionHeader}>
                <div className={styles.inspectionTitleWrap}>
                  <strong className={styles.inspectionTitle}>
                    {inspectionIssues.length === 0
                      ? '✓ 全面体检通过（0 项问题）'
                      : `⚠ 自动体检发现 ${inspectionIssues.length} 项干涉 / 够不着问题`}
                  </strong>
                  <span className={styles.inspectionSub}>
                    {inspectionIssues.length === 0
                      ? '已自动模拟显示器、-360°~+360° 全行程转向（胸腹/肚腩/大腿）、大腿座椅挤压与全部踏板踩到底动作，全部安全。'
                      : '点击任意告警项，3D 视图将自动切到对应转向/踩踏姿势与观察视角'}
                  </span>
                </div>
                <div className={styles.inspectionActions}>
                  <button
                    type="button"
                    className={styles.chipBtn}
                    onClick={handleRunInspection}
                  >
                    重新检查
                  </button>
                  <button
                    type="button"
                    className={styles.chipBtn}
                    onClick={() => {
                      setInspectionIssues(null);
                      setActiveIssueId(null);
                    }}
                  >
                    收起
                  </button>
                </div>
              </div>

              {inspectionIssues.length > 0 && (
                <div className={styles.inspectionList}>
                  {inspectionIssues.map((issue) => {
                    const isActive = activeIssueId === issue.id;
                    return (
                      <button
                        key={issue.id}
                        type="button"
                        className={`${styles.inspectionItem}${
                          isActive ? ` ${styles.inspectionItemActive}` : ''
                        }`}
                        onClick={() => handleFocusIssue(issue)}
                      >
                        <div className={styles.inspectionItemTop}>
                          <span
                            className={`${styles.issueTag}${
                              issue.severity === 'warning' ? ` ${styles.issueTagWarn}` : ''
                            }`}
                          >
                            {issue.category}
                          </span>
                          <span className={styles.issueHeadline}>{issue.title}</span>
                          <span className={styles.issueJump}>查看定位 →</span>
                        </div>
                        <span className={styles.issueDetail}>{issue.detail}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Interactive Motion Simulation Bar: ±360° Steering + Multi-Pedal Left/Right Footwork */}
          <div className={styles.simCard}>
            <div className={styles.simGrid}>
              {/* Left Column: Full -360° to +360° Steering Simulation */}
              <div className={styles.simCol}>
                <div className={styles.simHeader}>
                  <span className={styles.simTitle}>
                    方向盘转向（-360° ~ +360°）：
                    <strong>
                      {motionSim.steerAngleDeg > 0
                        ? `右转 ${motionSim.steerAngleDeg}°`
                        : motionSim.steerAngleDeg < 0
                          ? `左转 ${Math.abs(motionSim.steerAngleDeg)}°`
                          : '回正 0°'}
                    </strong>
                  </span>
                </div>
                <div className={styles.simPresetRow}>
                  {([-360, -180, -90, 0, 90, 180, 360] as number[]).map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      className={`${styles.chipBtn}${motionSim.steerAngleDeg === deg ? ` ${styles.chipBtnActive}` : ''}`}
                      onClick={() => updateMotionSim({ steerAngleDeg: deg })}
                    >
                      {deg === 0 ? '0°' : deg > 0 ? `+${deg}°` : `${deg}°`}
                    </button>
                  ))}
                </div>
                <div className={styles.sliderRow}>
                  <Button
                    size="mini"
                    onClick={() =>
                      updateMotionSim({
                        steerAngleDeg: Math.max(-360, motionSim.steerAngleDeg - 15),
                      })
                    }
                  >
                    -
                  </Button>
                  <Slider
                    min={-360}
                    max={360}
                    step={5}
                    value={motionSim.steerAngleDeg}
                    onChange={(v) =>
                      updateMotionSim({ steerAngleDeg: Array.isArray(v) ? v[0] : v })
                    }
                    style={{ flex: 1 }}
                  />
                  <Button
                    size="mini"
                    onClick={() =>
                      updateMotionSim({
                        steerAngleDeg: Math.min(360, motionSim.steerAngleDeg + 15),
                      })
                    }
                  >
                    +
                  </Button>
                </div>
                <div
                  className={`${styles.simVerdict} ${badgeTone(design.ergonomics.wheelReachStatus)}`}
                >
                  {design.ergonomics.armBodyInterference ? (
                    <>⚠ 手臂与躯干/肚腩干涉（净空 {design.ergonomics.armBodyClearanceMm} mm），方向盘偏近</>
                  ) : design.ergonomics.wheelTooFar ? (
                    <>⚠ 转 90° 上手肘角 {design.ergonomics.steer90TopHandElbowDeg}°（余量 {design.ergonomics.steer90ReachMarginMm} mm），方向盘偏远难搭盘顶</>
                  ) : (
                    <>✓ 转 90° 上手肘角 {design.ergonomics.steer90TopHandElbowDeg}° · 躯干/肚腩净空 {design.ergonomics.armBodyClearanceMm} mm</>
                  )}
                </div>
              </div>

              {/* Right Column: Multi-Pedal Foot Placement & Independent Left/Right Press Sliders */}
              <div className={styles.simCol}>
                <div className={styles.simHeader}>
                  <span className={styles.simTitle}>
                    踏板脚位与踩踏（{design.pedalSpec.shortName}）
                  </span>
                  <div className={styles.simPresetRow}>
                    {(
                      [
                        ['heel-pivot', '脚跟固定（仅踝动）'],
                        ['leg-push', '重刹发力（腿推微伸膝）'],
                      ] as [PedalPressMode, string][]
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        className={`${styles.miniChipBtn}${
                          design.motionSim.brakePressMode === mode
                            ? ` ${styles.chipBtnActive}`
                            : ''
                        }`}
                        onClick={() => updateMotionSim({ brakePressMode: mode })}
                        title="切换刹车与离合的踩踏发力方式（油门始终采用脚跟固定、纯脚踝转动）"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4 One-Click Footwork Presets */}
                <div className={styles.simPresetRow}>
                  {(
                    [
                      ['左离合·右油门', 'clutch', 'throttle'],
                      ['左刹车·右油门', 'brake', 'throttle'],
                      ['左歇脚·右刹车', 'rest', 'brake'],
                      ['左离合·右刹车', 'clutch', 'brake'],
                    ] as [string, LeftFootTarget, RightFootTarget][]
                  )
                    .filter(([, l]) => !(design.posture === 'formula' && l === 'clutch'))
                    .map(([label, lTarget, rTarget]) => {
                      const active =
                        design.motionSim.leftFootTarget === lTarget &&
                        design.motionSim.rightFootTarget === rTarget;
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`${styles.chipBtn}${active ? ` ${styles.chipBtnActive}` : ''}`}
                          onClick={() =>
                            updateMotionSim({
                              leftFootTarget: lTarget,
                              rightFootTarget: rTarget,
                            })
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                </div>

                {/* Independent Left Foot Target + Press Depth Slider */}
                <div className={styles.footControlRow}>
                  <div className={styles.footLabelRow}>
                    <span className={styles.footTag}>左脚</span>
                    <div className={styles.footTargetBtns}>
                      {(
                        [
                          ['rest', '歇脚'],
                          ['clutch', '离合'],
                          ['brake', '刹车'],
                        ] as [LeftFootTarget, string][]
                      )
                        .filter(([id]) => !(design.posture === 'formula' && id === 'clutch'))
                        .map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            className={`${styles.miniChipBtn}${design.motionSim.leftFootTarget === id ? ` ${styles.chipBtnActive}` : ''}`}
                            onClick={() => updateMotionSim({ leftFootTarget: id })}
                          >
                            {label}
                          </button>
                        ))}
                    </div>
                    <strong className={styles.footPctVal}>
                      {design.motionSim.leftFootTarget === 'rest'
                        ? '放置'
                        : `${design.motionSim.leftPedalPressPct}%`}
                    </strong>
                  </div>
                  <Slider
                    min={0}
                    max={100}
                    step={5}
                    disabled={design.motionSim.leftFootTarget === 'rest'}
                    value={design.motionSim.leftPedalPressPct}
                    onChange={(v) =>
                      updateMotionSim({ leftPedalPressPct: Array.isArray(v) ? v[0] : v })
                    }
                  />
                </div>

                {/* Independent Right Foot Target + Press Depth Slider */}
                <div className={styles.footControlRow}>
                  <div className={styles.footLabelRow}>
                    <span className={styles.footTag}>右脚</span>
                    <div className={styles.footTargetBtns}>
                      {(
                        [
                          ['throttle', '油门'],
                          ['brake', '刹车'],
                          ['rest', '歇脚'],
                        ] as [RightFootTarget, string][]
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          className={`${styles.miniChipBtn}${design.motionSim.rightFootTarget === id ? ` ${styles.chipBtnActive}` : ''}`}
                          onClick={() => updateMotionSim({ rightFootTarget: id })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <strong className={styles.footPctVal}>
                      {design.motionSim.rightFootTarget === 'rest'
                        ? '放置'
                        : `${design.motionSim.rightPedalPressPct}%`}
                    </strong>
                  </div>
                  <Slider
                    min={0}
                    max={100}
                    step={5}
                    disabled={design.motionSim.rightFootTarget === 'rest'}
                    value={design.motionSim.rightPedalPressPct}
                    onChange={(v) =>
                      updateMotionSim({ rightPedalPressPct: Array.isArray(v) ? v[0] : v })
                    }
                  />
                </div>

                <div
                  className={`${styles.simVerdict} ${badgeTone(design.ergonomics.pedalPressStatus)}`}
                >
                  {!design.ergonomics.pedalFullPressReachable ? (
                    <>
                      ⚠ 腿长不够 / 踩到底过伸（最大膝角 {design.ergonomics.pressedKneeAngleDeg}°，整条腿已标红）
                    </>
                  ) : design.ergonomics.leftThighSeatInterference ||
                    design.ergonomics.rightThighSeatInterference ? (
                    <>
                      ⚠ 大腿深压座椅前缘（压入{' '}
                      {Math.max(
                        design.ergonomics.leftThighSeatCompressionMm,
                        design.ergonomics.rightThighSeatCompressionMm,
                      )}{' '}
                      mm，大腿已标红，踏板偏远/偏低易踩不满）
                    </>
                  ) : design.ergonomics.leftAnkleAcute || design.ergonomics.rightAnkleAcute ? (
                    <>
                      ⚠ 脚底与小腿呈锐角（左踝 {design.ergonomics.leftLegAnkleDeg}° · 右踝 {design.ergonomics.rightLegAnkleDeg}°，小腿与脚已标红）
                    </>
                  ) : design.ergonomics.leftAnkleOverExtended ||
                    design.ergonomics.rightAnkleOverExtended ? (
                    <>
                      ⚠ 脚跟固定踩到底踝角过大（左踝 {design.ergonomics.leftLegAnkleDeg}° · 右踝 {design.ergonomics.rightLegAnkleDeg}°，小腿与脚已标红）
                    </>
                  ) : (
                    <>
                      ✓ 油门脚跟固定 · 左腿 膝 {design.ergonomics.leftLegKneeDeg}°/踝 {design.ergonomics.leftLegAnkleDeg}° · 右腿 膝 {design.ergonomics.rightLegKneeDeg}°/踝 {design.ergonomics.rightLegAnkleDeg}°
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Ergonomic Joint Readout Cards */}
          <div className={styles.ergoGrid}>
            <div className={`${styles.ergoCard} ${badgeTone(design.ergonomics.kneeStatus)}`}>
              <span className={styles.ergoLabel}>膝关节角 (推荐 118°–152°)</span>
              <strong className={styles.ergoVal}>{design.ergonomics.kneeAngleDeg}°</strong>
            </div>
            <div className={`${styles.ergoCard} ${badgeTone(design.ergonomics.elbowStatus)}`}>
              <span className={styles.ergoLabel}>肘关节角 (推荐 90°–130°)</span>
              <strong className={styles.ergoVal}>{design.ergonomics.elbowAngleDeg}°</strong>
            </div>
            <div className={`${styles.ergoCard} ${badgeTone(design.ergonomics.ankleStatus)}`}>
              <span className={styles.ergoLabel}>脚踝角 (推荐 90°–118°)</span>
              <strong className={styles.ergoVal}>{design.ergonomics.ankleAngleDeg}°</strong>
            </div>
            <div className={`${styles.ergoCard} ${badgeTone(design.ergonomics.kneeClearanceStatus)}`}>
              <span className={styles.ergoLabel}>膝盖至平横梁净空</span>
              <strong className={styles.ergoVal}>{design.ergonomics.kneeClearanceMm} mm</strong>
            </div>
          </div>

          {/* Live Aluminum Profile Cut List & Non-Profile Hardware BOM */}
          <div className={styles.bomCard}>
            <div className={styles.bomHeader}>
              <div>
                <h2 className={styles.bomTitle}>
                  铝型材下料清单 BOM（{design.profile.label}）
                </h2>
                <p className={styles.bomMeta}>
                  外廓 {design.frameLengthMm} × {design.frameOuterWidthMm} mm（内宽{' '}
                  {design.frameInnerWidthMm} mm） · 共 {design.bom.totalPieceCount} 根 · 总长{' '}
                  <strong>{design.bom.totalProfileMeters.toFixed(2)} m</strong> · 铝材约{' '}
                  <strong>{design.bom.totalProfileWeightKg.toFixed(1)} kg</strong>
                </p>
              </div>
              <div className={styles.bomActions}>
                <Button size="small" color="primary" fill="outline" onClick={handleCopyBom}>
                  复制清单
                </Button>
                <Button size="small" color="primary" onClick={handleExportCsv}>
                  导出 CSV
                </Button>
              </div>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.bomTable}>
                <thead>
                  <tr>
                    <th>模块</th>
                    <th>规格</th>
                    <th>部位 / 用途</th>
                    <th className={styles.numCol}>单根长度</th>
                    <th className={styles.numCol}>数量</th>
                    <th className={styles.numCol}>小计</th>
                    <th className={styles.numCol}>估重</th>
                  </tr>
                </thead>
                <tbody>
                  {design.bom.profiles.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <span className={styles.moduleBadge}>
                          {BOM_MODULE_LABELS[item.module]}
                        </span>
                      </td>
                      <td>
                        <span className={styles.codeBadge}>{item.profileCode}</span>
                      </td>
                      <td>{item.role}</td>
                      <td className={styles.numCol}>{item.lengthMm} mm</td>
                      <td className={styles.numCol}>× {item.qty}</td>
                      <td className={styles.numCol}>{item.totalMeters.toFixed(2)} m</td>
                      <td className={styles.numCol}>{item.weightKg.toFixed(2)} kg</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.hardwareSection}>
              <h3 className={styles.hardwareTitle}>
                非型材固定件 / 转接件（已预留后期定制非型材扩展件槽位）
              </h3>
              <ul className={styles.hardwareList}>
                {design.bom.hardware.map((hw) => (
                  <li key={hw.slot} className={styles.hardwareItem}>
                    <div className={styles.hardwareItemMain}>
                      <strong>{hw.name}</strong>
                      <span className={styles.hardwareSpec}>{hw.spec}</span>
                    </div>
                    <div className={styles.hardwareItemRight}>
                      {hw.extensibleNote && (
                        <span className={styles.extTag}>{hw.extensibleNote}</span>
                      )}
                      <span className={styles.hardwareQty}>
                        × {hw.qty} {hw.unit}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Ergonomics Checks & Biomechanical Principles Reference */}
          <ErgonomicsGuideSection />
        </section>

        {/* Right column: Modular Controls (Profile/Gear → Driver → Monitor → Chassis → Seat → Wheelbase → Pedal) */}
        <aside className={styles.rightColumn}>
          {/* 1. Profile & Equipment */}
          <div className={styles.panelCard}>
            <h2 className={styles.panelTitle}>1. 型材与设备</h2>

            <div className={styles.fieldGroup}>
              <div className={styles.fieldLabel}>铝型材规格</div>
              <div className={styles.segmentedRow}>
                {(['3090', '4080'] as ProfileSeriesId[]).map((seriesId) => {
                  const spec = PROFILE_SERIES_SPECS[seriesId];
                  const active = state.profileSeries === seriesId;
                  return (
                    <button
                      key={seriesId}
                      type="button"
                      className={`${styles.choiceBtn}${active ? ` ${styles.choiceBtnActive}` : ''}`}
                      onClick={() =>
                        setState((prev) => ({ ...prev, profileSeries: seriesId }))
                      }
                    >
                      <span className={styles.choiceTitle}>{seriesId} 型材</span>
                      <span className={styles.choiceDesc}>
                        主 {spec.mainRail.code} / 辅 {spec.subProfile.code}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <div className={styles.fieldLabel}>驾驶坐姿风格</div>
              <div className={styles.segmentedRow}>
                {(
                  [
                    ['rally', '拉力 / 街车', '高坐姿 · 11°'],
                    ['gt3', 'GT3 赛车', '低桶椅 · 16°'],
                    ['formula', '方程式', '躺姿 · 脚抬高'],
                  ] as [RigPostureStyle, string, string][]
                ).map(([id, title, sub]) => {
                  const active = state.driver.posture === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.choiceBtn}${active ? ` ${styles.choiceBtnActive}` : ''}`}
                      onClick={() => updatePosture(id)}
                    >
                      <span className={styles.choiceTitle}>{title}</span>
                      <span className={styles.choiceDesc}>{sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="rig-wheelbase-select" className={styles.fieldLabel}>
                直驱基座（自动匹配平横梁上的转接支架）
              </label>
              <select
                id="rig-wheelbase-select"
                className={styles.selectInput}
                value={state.wheelbaseId}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    wheelbaseId: e.target.value as WheelbaseId,
                  }))
                }
              >
                {wheelbaseBrands.map((brand) => (
                  <optgroup key={brand} label={brand}>
                    {WHEELBASE_SPECS.filter((w) => w.brand === brand).map((wb) => (
                      <option key={wb.id} value={wb.id}>
                        {wb.name} ({wb.torqueNm} · {wb.totalLengthMm}×{wb.widthMm}×{wb.heightMm}mm)
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="rig-wheel-preset-select" className={styles.fieldLabel}>
                方向盘尺寸与偏置（盘径 · 凹度 · 品牌 Hub）
              </label>
              {(() => {
                const curWheel = sanitizeSteeringWheelConfig(state.structure.wheel);
                const matchedWheelPreset = STEERING_WHEEL_PRESETS.find(
                  (p) =>
                    p.diameterMm === curWheel.diameterMm &&
                    p.dishMm === curWheel.dishMm &&
                    p.hubOffsetMm === curWheel.hubOffsetMm,
                );
                const matchedHubPreset = WHEEL_HUB_OFFSET_PRESETS.find(
                  (h) => h.mm === curWheel.hubOffsetMm,
                );
                return (
                  <>
                    <select
                      id="rig-wheel-preset-select"
                      className={styles.selectInput}
                      value={matchedWheelPreset ? matchedWheelPreset.id : 'custom'}
                      onChange={(e) => {
                        const preset = STEERING_WHEEL_PRESETS.find(
                          (p) => p.id === e.target.value,
                        );
                        if (preset) {
                          updateWheelStructure({
                            diameterMm: preset.diameterMm,
                            dishMm: preset.dishMm,
                            hubOffsetMm: preset.hubOffsetMm,
                          });
                        }
                      }}
                    >
                      {STEERING_WHEEL_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}（凹 {p.dishMm} + Hub {p.hubOffsetMm}mm）
                        </option>
                      ))}
                      {!matchedWheelPreset && (
                        <option value="custom">
                          自定义：{curWheel.diameterMm}mm · 凹 {curWheel.dishMm} + Hub{' '}
                          {curWheel.hubOffsetMm}mm
                        </option>
                      )}
                    </select>

                    <PartSliderRow
                      label="方向盘外径"
                      value={curWheel.diameterMm}
                      unit="mm"
                      min={260}
                      max={360}
                      step={5}
                      isManual={curWheel.diameterMm !== DEFAULT_STEERING_WHEEL_CONFIG.diameterMm}
                      recommendedValue={320}
                      recommendedText="标准 320"
                      onChange={(v) => updateWheelStructure({ diameterMm: v })}
                      onReset={() =>
                        updateWheelStructure({
                          diameterMm: DEFAULT_STEERING_WHEEL_CONFIG.diameterMm,
                        })
                      }
                    />

                    <div className={styles.fieldGroup} style={{ marginTop: 6, marginBottom: 4 }}>
                      <div className={styles.fieldLabel}>盘体凹度（Dish Offset）</div>
                      <div className={styles.chipRow}>
                        {WHEEL_DISH_PRESETS.map((dp) => {
                          const active = curWheel.dishMm === dp.mm;
                          return (
                            <button
                              key={dp.id}
                              type="button"
                              className={`${styles.chipBtn}${active ? ` ${styles.chipBtnActive}` : ''}`}
                              onClick={() => updateWheelStructure({ dishMm: dp.mm })}
                              title={dp.note}
                            >
                              {dp.label} {dp.mm}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <PartSliderRow
                      label="盘体凹度微调"
                      value={curWheel.dishMm}
                      unit="mm"
                      min={0}
                      max={95}
                      step={5}
                      isManual={curWheel.dishMm !== DEFAULT_STEERING_WHEEL_CONFIG.dishMm}
                      recommendedValue={0}
                      recommendedText="平盘 0"
                      onChange={(v) => updateWheelStructure({ dishMm: v })}
                      onReset={() =>
                        updateWheelStructure({
                          dishMm: DEFAULT_STEERING_WHEEL_CONFIG.dishMm,
                        })
                      }
                    />

                    <div className={styles.fieldGroup} style={{ marginTop: 6, marginBottom: 4 }}>
                      <label htmlFor="rig-hub-offset-select" className={styles.fieldLabel}>
                        品牌 Hub / 快拆 / 延长杆偏置
                      </label>
                      <select
                        id="rig-hub-offset-select"
                        className={styles.selectInput}
                        value={matchedHubPreset ? matchedHubPreset.id : 'custom'}
                        onChange={(e) => {
                          const hp = WHEEL_HUB_OFFSET_PRESETS.find(
                            (h) => h.id === e.target.value,
                          );
                          if (hp) {
                            updateWheelStructure({ hubOffsetMm: hp.mm });
                          }
                        }}
                      >
                        {WHEEL_HUB_OFFSET_PRESETS.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.label} · {h.note}
                          </option>
                        ))}
                        {!matchedHubPreset && (
                          <option value="custom">
                            自定义 Hub 偏置 ({curWheel.hubOffsetMm} mm)
                          </option>
                        )}
                      </select>
                    </div>

                    <PartSliderRow
                      label="Hub / 快拆轴向偏置"
                      value={curWheel.hubOffsetMm}
                      unit="mm"
                      min={0}
                      max={120}
                      step={5}
                      isManual={
                        curWheel.hubOffsetMm !== DEFAULT_STEERING_WHEEL_CONFIG.hubOffsetMm
                      }
                      recommendedValue={30}
                      recommendedText="默认 30"
                      onChange={(v) => updateWheelStructure({ hubOffsetMm: v })}
                      onReset={() =>
                        updateWheelStructure({
                          hubOffsetMm: DEFAULT_STEERING_WHEEL_CONFIG.hubOffsetMm,
                        })
                      }
                    />

                    <p className={styles.fieldNote}>
                      总轴向偏置 {design.totalWheelOffsetMm} mm（凹度 {design.wheelDishMm} + Hub{' '}
                      {design.wheelHubOffsetMm} mm）· 基座尾端距眼{' '}
                      {(design.wheelbaseTailRelEyeMm / 10).toFixed(1)} cm
                    </p>
                  </>
                );
              })()}
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="rig-pedal-select" className={styles.fieldLabel}>
                踏板型号与自身角度区间（3 踏板模型 · 自动联动推荐托盘倾角）
              </label>
              <select
                id="rig-pedal-select"
                className={styles.selectInput}
                value={state.pedalModelId}
                onChange={(e) => updatePedalModel(e.target.value as PedalModelId)}
              >
                {PEDAL_BRAND_ORDER.map((brand) => (
                  <optgroup key={brand} label={brand}>
                    {(Object.keys(PEDAL_MODEL_SPECS) as PedalModelId[])
                      .filter((pid) => PEDAL_MODEL_SPECS[pid].brand === brand)
                      .map((pid) => {
                        const spec = PEDAL_MODEL_SPECS[pid];
                        return (
                          <option key={pid} value={pid}>
                            {spec.name}
                          </option>
                        );
                      })}
                  </optgroup>
                ))}
              </select>
              {design.pedalFaceAngleRangeDeg[1] > design.pedalFaceAngleRangeDeg[0] ? (
                <>
                  <PartSliderRow
                    label={`踏板自身面板倾角（${
                      design.pedalSpec.angleRangeSource === 'estimated' ? '约 ' : ''
                    }${design.pedalFaceAngleRangeDeg[0]}°–${design.pedalFaceAngleRangeDeg[1]}°${
                      design.pedalSpec.angleRangeSource === 'estimated' ? ' · 估算' : ' · 官方标称'
                    }）`}
                    value={design.pedalFaceAngleDeg}
                    unit="°"
                    min={design.pedalFaceAngleRangeDeg[0]}
                    max={design.pedalFaceAngleRangeDeg[1]}
                    step={1}
                    isManual={
                      state.structure.pedal.faceAngleDeg !== null &&
                      state.structure.pedal.faceAngleDeg !== undefined
                    }
                    recommendedValue={design.pedalSpec.faceAngleFromDeckDeg}
                    recommendedText={`出厂 ${design.pedalSpec.faceAngleFromDeckDeg}°`}
                    onChange={(v) => updatePedalStructure({ faceAngleDeg: v })}
                    onReset={() => updatePedalStructure({ faceAngleDeg: null })}
                  />
                  {design.pedalSpec.angleRangeSource === 'estimated' && (
                    <p className={styles.fieldNote} style={{ color: '#b45309' }}>
                      ⚠ 调幅为估算值：厂商未在规格表中公布精确角度区间，实装请以实物调节余量为准。
                    </p>
                  )}
                </>
              ) : (
                <p className={styles.fieldNote} style={{ color: '#b45309' }}>
                  该型号踏板自身倾角固定不可调（基准夹角估算约 {design.pedalFaceAngleDeg}°），请在下方「7. 踏板模块」通过托盘倾角适配踝角。
                </p>
              )}
              <p className={styles.fieldNote}>{design.pedalSpec.description}</p>
            </div>
          </div>

          {/* 2. Driver Anthropometrics */}
          <div className={styles.panelCard}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>2. 人体数据</h2>
              {(state.legManual || state.armManual) && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      legManual: false,
                      armManual: false,
                      driver: {
                        ...prev.driver,
                        legLengthCm: estimateLegLengthCm(prev.driver.heightCm),
                        armLengthCm: estimateArmLengthCm(prev.driver.heightCm),
                      },
                    }))
                  }
                >
                  腿/臂按身高推算
                </button>
              )}
            </div>

            <PartSliderRow
              label="身高"
              value={state.driver.heightCm}
              unit="cm"
              min={150}
              max={205}
              step={1}
              isManual={false}
              onChange={updateHeight}
              onReset={() => updateHeight(DEFAULT_HEIGHT_CM)}
            />
            <PartSliderRow
              label="腿长（胯高 / 踩踏行程）"
              value={state.driver.legLengthCm}
              unit="cm"
              min={65}
              max={110}
              step={1}
              isManual={state.legManual}
              onChange={(val) =>
                setState((prev) => ({
                  ...prev,
                  legManual: true,
                  driver: { ...prev.driver, legLengthCm: val },
                }))
              }
              onReset={() =>
                setState((prev) => ({
                  ...prev,
                  legManual: false,
                  driver: {
                    ...prev.driver,
                    legLengthCm: estimateLegLengthCm(prev.driver.heightCm),
                  },
                }))
              }
            />
            <PartSliderRow
              label="臂长（肩至握盘中心）"
              value={state.driver.armLengthCm}
              unit="cm"
              min={58}
              max={98}
              step={1}
              isManual={state.armManual}
              onChange={(val) =>
                setState((prev) => ({
                  ...prev,
                  armManual: true,
                  driver: { ...prev.driver, armLengthCm: val },
                }))
              }
              onReset={() =>
                setState((prev) => ({
                  ...prev,
                  armManual: false,
                  driver: {
                    ...prev.driver,
                    armLengthCm: estimateArmLengthCm(prev.driver.heightCm),
                  },
                }))
              }
            />
            <PartSliderRow
              label="肚腩厚度（测试转向 90° 手臂干涉）"
              value={state.driver.bellyDepthCm}
              unit="cm"
              min={0}
              max={12}
              step={1}
              isManual={state.driver.bellyDepthCm !== DEFAULT_BELLY_CM}
              onChange={(val) =>
                setState((prev) => ({
                  ...prev,
                  driver: { ...prev.driver, bellyDepthCm: val },
                }))
              }
              onReset={() =>
                setState((prev) => ({
                  ...prev,
                  driver: { ...prev.driver, bellyDepthCm: DEFAULT_BELLY_CM },
                }))
              }
            />
          </div>

          {/* 3. Monitor Module */}
          <div className={styles.panelCard}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>3. 显示器模块</h2>
              {!standalone && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={syncMonitorFromFovCalc}
                >
                  同步 FOV 屏幕
                </button>
              )}
            </div>

            {state.monitor.visible && (
              <div
                className={`${styles.interferenceBox} ${
                  interference.hasCollision
                    ? styles.interferenceBoxBad
                    : styles.interferenceBoxOk
                }`}
              >
                {interference.hasCollision ? (
                  <>
                    <strong>⚠ 检测到干涉：</strong>
                    {interference.collidingLabels.join('、')}与显示器碰撞（已标红提示）
                  </>
                ) : (
                  <>
                    <strong>✓ 无干涉：</strong>
                    支架与基座距屏幕最小净空{' '}
                    <strong>{interference.minClearanceMm ?? '--'} mm</strong>
                  </>
                )}
              </div>
            )}

            <div className={styles.fieldGroup}>
              <div className={styles.segmentedRow}>
                <button
                  type="button"
                  className={`${styles.choiceBtn}${
                    state.monitor.visible && !state.monitor.isTripleMonitor
                      ? ` ${styles.choiceBtnActive}`
                      : ''
                  }`}
                  onClick={() => updateMonitor({ visible: true, isTripleMonitor: false })}
                >
                  <span className={styles.choiceTitle}>单屏</span>
                  <span className={styles.choiceDesc}>实心参考屏</span>
                </button>
                <button
                  type="button"
                  className={`${styles.choiceBtn}${
                    state.monitor.visible && state.monitor.isTripleMonitor
                      ? ` ${styles.choiceBtnActive}`
                      : ''
                  }`}
                  onClick={() => updateMonitor({ visible: true, isTripleMonitor: true })}
                >
                  <span className={styles.choiceTitle}>三屏</span>
                  <span className={styles.choiceDesc}>两侧半透明不挡架</span>
                </button>
                <button
                  type="button"
                  className={`${styles.choiceBtn}${
                    !state.monitor.visible ? ` ${styles.choiceBtnActive}` : ''
                  }`}
                  onClick={() => updateMonitor({ visible: false })}
                >
                  <span className={styles.choiceTitle}>隐藏</span>
                  <span className={styles.choiceDesc}>仅看支架</span>
                </button>
              </div>
            </div>

            {state.monitor.visible && (
              <>
                <div className={styles.fieldGroup}>
                  <div className={styles.fieldLabel}>画面比例与曲率</div>
                  <div className={styles.chipRow}>
                    {(
                      [
                        ['16:9', 16, 9],
                        ['21:9', 21, 9],
                        ['32:9', 32, 9],
                      ] as [string, number, number][]
                    ).map(([label, a, b]) => {
                      const active =
                        state.monitor.aspectRatioA === a &&
                        state.monitor.aspectRatioB === b;
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`${styles.chipBtn}${active ? ` ${styles.chipBtnActive}` : ''}`}
                          onClick={() =>
                            updateMonitor({ aspectRatioA: a, aspectRatioB: b })
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                    {(
                      [
                        ['平面', 0],
                        ['1000R', 100],
                        ['1500R', 150],
                        ['1800R', 180],
                      ] as [string, number][]
                    ).map(([label, r]) => {
                      const active = state.monitor.curvature === r;
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`${styles.chipBtn}${active ? ` ${styles.chipBtnActive}` : ''}`}
                          onClick={() => updateMonitor({ curvature: r })}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <PartSliderRow
                  label="屏幕尺寸"
                  value={state.monitor.screenSize}
                  unit="英寸"
                  min={24}
                  max={65}
                  step={1}
                  isManual={false}
                  onChange={(v) => updateMonitor({ screenSize: v })}
                  onReset={() => updateMonitor({ screenSize: 32 })}
                />
                <PartSliderRow
                  label="眼屏距（人眼至中屏表面）"
                  value={state.monitor.distanceToScreenCm}
                  unit="cm"
                  min={40}
                  max={120}
                  step={1}
                  isManual={false}
                  onChange={(v) => updateMonitor({ distanceToScreenCm: v })}
                  onReset={() => updateMonitor({ distanceToScreenCm: 68 })}
                />
                <PartSliderRow
                  label="显示器高度微调（相对人眼）"
                  value={state.monitor.heightOffsetCm}
                  unit="cm"
                  min={-20}
                  max={30}
                  step={1}
                  isManual={state.monitor.heightOffsetCm !== 0}
                  onChange={(v) => updateMonitor({ heightOffsetCm: v })}
                  onReset={() => updateMonitor({ heightOffsetCm: 0 })}
                />
                {state.monitor.isTripleMonitor && (
                  <PartSliderRow
                    label="三屏夹角（两侧半透明）"
                    value={state.monitor.tripleMonitorAngle}
                    unit="°"
                    min={15}
                    max={80}
                    step={1}
                    isManual={false}
                    onChange={(v) => updateMonitor({ tripleMonitorAngle: v })}
                    onReset={() => updateMonitor({ tripleMonitorAngle: 60 })}
                  />
                )}
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={state.monitor.applyTilt}
                    onChange={(e) => updateMonitor({ applyTilt: e.target.checked })}
                  />
                  <span>
                    高度偏移时自动俯仰对准人眼
                    {state.monitor.heightOffsetCm !== 0 &&
                      (() => {
                        const deg =
                          (Math.atan2(
                            state.monitor.heightOffsetCm,
                            Math.max(state.monitor.distanceToScreenCm, 10),
                          ) *
                            180) /
                          Math.PI;
                        return `（${deg > 0 ? '+' : ''}${deg.toFixed(1)}°）`;
                      })()}
                  </span>
                </label>
                {state.monitor.isTripleMonitor &&
                  state.monitor.applyTilt &&
                  state.monitor.heightOffsetCm !== 0 &&
                  Math.abs(
                    (Math.atan2(
                      state.monitor.heightOffsetCm,
                      Math.max(state.monitor.distanceToScreenCm, 10),
                    ) *
                      180) /
                      Math.PI,
                  ) > 6 && (
                    <p className={styles.fieldNote} style={{ color: '#b45309' }}>
                      ⚠ 三屏倾角超过 6° 时副屏外端下沉明显，建议取消物理倾斜并仅在游戏内调地平线。
                    </p>
                  )}
              </>
            )}
          </div>

          {/* 4. Chassis Module */}
          <div className={styles.panelCard}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>4. 底盘模块</h2>
              {chassisManualCount > 0 && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={resetChassisOverrides}
                >
                  恢复推荐
                </button>
              )}
            </div>
            <p className={styles.panelHint}>
              「日」字型底盘（2 根主梁 + 3 根横梁，中/后横梁自动对齐座椅，默认总外宽 500 mm）。
            </p>

            <PartSliderRow
              label="底框总长"
              value={design.frameLengthMm}
              unit="mm"
              min={design.bounds.frameLengthMm[0]}
              max={design.bounds.frameLengthMm[1]}
              step={10}
              isManual={state.overrides.frameLengthMm !== null}
              recommendedValue={design.recommended.frameLengthMm}
              onChange={(v) => setOverride('frameLengthMm', v)}
              onReset={() => setOverride('frameLengthMm', null)}
            />
            <PartSliderRow
              label={`底框内宽（当前总外宽 ${design.frameOuterWidthMm} mm）`}
              value={design.frameInnerWidthMm}
              unit="mm"
              min={design.bounds.frameInnerWidthMm[0]}
              max={design.bounds.frameInnerWidthMm[1]}
              step={10}
              isManual={state.overrides.frameInnerWidthMm !== null}
              recommendedValue={design.recommended.frameInnerWidthMm}
              recommendedText={`总宽500推荐 ${design.recommended.frameInnerWidthMm}`}
              onChange={(v) => setOverride('frameInnerWidthMm', v)}
              onReset={() => setOverride('frameInnerWidthMm', null)}
            />
          </div>

          {/* 5. Seat Module (Set Driver Position First) */}
          <div className={styles.panelCard}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>5. 座椅模块（先定人位置）</h2>
              {seatManualCount > 0 && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={resetSeatOverrides}
                >
                  恢复推荐
                </button>
              )}
            </div>
            <p className={styles.panelHint}>
              先确定驾驶者基准坐姿，座椅及增高型材直接安装于日字底盘中/后横梁。
            </p>

            <div className={styles.fieldGroup}>
              <div className={styles.fieldLabel}>座椅安装与增高方式</div>
              <div className={styles.segmentedRow}>
                {(
                  [
                    ['direct', '直装底盘', '0 增高型材'],
                    ['longitudinal-riser', '纵向增高', '2 根纵梁'],
                    ['transverse-riser', '横向垫高', '卡丁车/底装'],
                  ] as [SeatMountType, string, string][]
                ).map(([id, title, sub]) => {
                  const active = state.structure.seat.mountType === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.choiceBtn}${active ? ` ${styles.choiceBtnActive}` : ''}`}
                      onClick={() => updateSeatStructure({ mountType: id })}
                    >
                      <span className={styles.choiceTitle}>{title}</span>
                      <span className={styles.choiceDesc}>{sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {state.structure.seat.mountType !== 'direct' && (
              <div className={styles.fieldGroup}>
                <div className={styles.fieldLabel}>
                  座椅增高型材高度（计入座椅模块 BOM）
                </div>
                <div className={styles.chipRow}>
                  {([30, 40, 60, 80, 90] as SeatRiserHeightMm[]).map((h) => {
                    const active = state.structure.seat.riserHeightMm === h;
                    const codeMap: Record<SeatRiserHeightMm, string> = {
                      30: '3030',
                      40: '4040',
                      60: '3060',
                      80: '4080',
                      90: '3090',
                    };
                    return (
                      <button
                        key={h}
                        type="button"
                        className={`${styles.chipBtn}${active ? ` ${styles.chipBtnActive}` : ''}`}
                        onClick={() => updateSeatStructure({ riserHeightMm: h })}
                      >
                        {h}mm ({codeMap[h]})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <PartSliderRow
              label="座椅自身坐垫高度（含电动升降调节）"
              value={design.seatOwnHeightMm}
              unit="mm"
              min={15}
              max={240}
              step={5}
              isManual={state.structure.seat.seatOwnHeightMm !== null}
              onChange={(v) => updateSeatStructure({ seatOwnHeightMm: v })}
              onReset={() => updateSeatStructure({ seatOwnHeightMm: null })}
            />
            <PartSliderRow
              label="座椅坐垫离地总高"
              value={design.seatCushionSurfaceYMm}
              unit="mm"
              min={design.bounds.seatRailHeightMm[0]}
              max={design.bounds.seatRailHeightMm[1]}
              step={5}
              isManual={state.overrides.seatRailHeightMm !== null}
              recommendedValue={design.recommended.seatRailHeightMm}
              onChange={(v) => setOverride('seatRailHeightMm', v)}
              onReset={() => setOverride('seatRailHeightMm', null)}
            />
            <PartSliderRow
              label="座椅滑轨前后偏移"
              value={design.seatOffsetZMm}
              unit="mm"
              min={design.bounds.seatOffsetZMm[0]}
              max={design.bounds.seatOffsetZMm[1]}
              step={5}
              isManual={state.overrides.seatOffsetZMm !== null}
              recommendedValue={design.recommended.seatOffsetZMm}
              onChange={(v) => setOverride('seatOffsetZMm', v)}
              onReset={() => setOverride('seatOffsetZMm', null)}
            />

            {design.posture === 'rally' ? (
              <>
                <PartSliderRow
                  label="椅背倾斜角（街车独立调节）"
                  value={design.seatBackReclineDeg}
                  unit="°"
                  min={design.bounds.seatBackReclineDeg[0]}
                  max={design.bounds.seatBackReclineDeg[1]}
                  step={1}
                  isManual={state.structure.seat.seatBackReclineDeg !== null}
                  recommendedValue={design.recommended.seatBackReclineDeg}
                  onChange={(v) => updateSeatStructure({ seatBackReclineDeg: v })}
                  onReset={() => updateSeatStructure({ seatBackReclineDeg: null })}
                />
                <PartSliderRow
                  label="椅垫倾角（街车独立调节）"
                  value={design.seatPanTiltDeg}
                  unit="°"
                  min={design.bounds.seatPanTiltDeg[0]}
                  max={design.bounds.seatPanTiltDeg[1]}
                  step={1}
                  isManual={state.structure.seat.seatPanTiltDeg !== null}
                  recommendedValue={design.recommended.seatPanTiltDeg}
                  onChange={(v) => updateSeatStructure({ seatPanTiltDeg: v })}
                  onReset={() => updateSeatStructure({ seatPanTiltDeg: null })}
                />
              </>
            ) : (
              <>
                <PartSliderRow
                  label="桶椅整体倾角（椅背与椅垫联动）"
                  value={design.seatBackReclineDeg}
                  unit="°"
                  min={design.bounds.seatBackReclineDeg[0]}
                  max={design.bounds.seatBackReclineDeg[1]}
                  step={1}
                  isManual={state.structure.seat.seatBackReclineDeg !== null}
                  recommendedValue={design.recommended.seatBackReclineDeg}
                  onChange={(v) => updateSeatStructure({ seatBackReclineDeg: v })}
                  onReset={() => updateSeatStructure({ seatBackReclineDeg: null })}
                />
                {design.seatPanTiltDeg !== 0 && (
                  <p className={styles.fieldNote}>
                    一体式桶椅整体倾斜，当前椅垫联动倾角：
                    {design.seatPanTiltDeg > 0 ? '+' : ''}
                    {design.seatPanTiltDeg}°（人头保持竖直平视前方）
                  </p>
                )}
              </>
            )}
          </div>

          {/* 6. Wheelbase Upright Module */}
          <div className={styles.panelCard}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>6. 方向盘立柱模块</h2>
              {uprightManualCount > 0 && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={resetUprightOverrides}
                >
                  恢复推荐
                </button>
              )}
            </div>
            <p className={styles.panelHint}>
              双侧立柱镜像联动，平横梁自动下料长度：<strong>{design.wheelCrossbeamLengthMm} mm</strong>。
            </p>

            <div className={styles.fieldGroup}>
              <div className={styles.fieldLabel}>立柱安装方式</div>
              <div className={styles.segmentedRow}>
                {(
                  [
                    ['top-flush', '同宽顶装', `平横梁 ${design.frameInnerWidthMm} mm`],
                    ['side-outside', '外侧侧装（齐底面）', `立柱 +${design.profile.mainRail.heightMm}mm`],
                  ] as [UprightMountPosition, string, string][]
                ).map(([id, title, sub]) => {
                  const active = state.structure.upright.mountPosition === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.choiceBtn}${active ? ` ${styles.choiceBtnActive}` : ''}`}
                      onClick={() => updateUprightStructure({ mountPosition: id })}
                    >
                      <span className={styles.choiceTitle}>{title}</span>
                      <span className={styles.choiceDesc}>{sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {state.structure.upright.mountPosition === 'top-flush' ? (
              <div className={styles.fieldGroup}>
                <div className={styles.fieldLabel}>顶装固定方式（非型材连接件）</div>
                <div className={styles.chipRow}>
                  {(
                    [
                      ['sandwich-plate', '两侧三明治金属夹板'],
                      ['heavy-gusset', '重型加强角件固定'],
                    ] as [UprightTopFastener, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.chipBtn}${
                        state.structure.upright.topFastener === id
                          ? ` ${styles.chipBtnActive}`
                          : ''
                      }`}
                      onClick={() => updateUprightStructure({ topFastener: id })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className={styles.fieldGroup}>
                <div className={styles.fieldLabel}>外侧固定方式（决定平横梁长度）</div>
                <div className={styles.chipRow}>
                  {(
                    [
                      ['dual-gussets', '每侧双排 90° 角件'],
                      ['custom-plate', '夹定制金属转接板'],
                    ] as [UprightSideFastener, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.chipBtn}${
                        state.structure.upright.sideFastener === id
                          ? ` ${styles.chipBtnActive}`
                          : ''
                      }`}
                      onClick={() => updateUprightStructure({ sideFastener: id })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {state.structure.upright.sideFastener === 'custom-plate' && (
                  <div className={styles.chipRow} style={{ marginTop: 6 }}>
                    <span className={styles.inlineChipCaption}>单侧板厚：</span>
                    {[6, 8, 10, 12, 15].map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`${styles.miniChipBtn}${
                          state.structure.upright.sidePlateThicknessMm === t
                            ? ` ${styles.chipBtnActive}`
                            : ''
                        }`}
                        onClick={() =>
                          updateUprightStructure({ sidePlateThicknessMm: t })
                        }
                      >
                        {t}mm
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <PartSliderRow
              label="立柱前后位置（距底框尾部）"
              value={design.wheelUprightZMm}
              unit="mm"
              min={design.bounds.wheelUprightZMm[0]}
              max={design.bounds.wheelUprightZMm[1]}
              step={10}
              isManual={state.overrides.wheelUprightZMm !== null}
              recommendedValue={design.recommended.wheelUprightZMm}
              onChange={(v) => setOverride('wheelUprightZMm', v)}
              onReset={() => setOverride('wheelUprightZMm', null)}
            />
            <PartSliderRow
              label="方向盘立柱高度"
              value={design.wheelUprightHeightMm}
              unit="mm"
              min={design.bounds.wheelUprightHeightMm[0]}
              max={design.bounds.wheelUprightHeightMm[1]}
              step={10}
              isManual={state.overrides.wheelUprightHeightMm !== null}
              recommendedValue={design.recommended.wheelUprightHeightMm}
              cautionBelowValue={design.recommended.minSafeWheelUprightHeightMm}
              cautionBelowHint="已联动压低方向盘平横梁高度"
              onChange={(v) => setOverride('wheelUprightHeightMm', v)}
              onReset={() => setOverride('wheelUprightHeightMm', null)}
            />
            <PartSliderRow
              label="方向盘平横梁高度（离地）"
              value={design.wheelDeckHeightMm}
              unit="mm"
              min={design.bounds.wheelDeckHeightMm[0]}
              max={design.bounds.wheelDeckHeightMm[1]}
              step={5}
              isManual={state.overrides.wheelDeckHeightMm !== null}
              recommendedValue={design.recommended.wheelDeckHeightMm}
              onChange={(v) => setOverride('wheelDeckHeightMm', v)}
              onReset={() => setOverride('wheelDeckHeightMm', null)}
            />
            <PartSliderRow
              label="基座转接支架倾角（横梁保持水平）"
              value={design.wheelbaseTiltDeg}
              unit="°"
              min={design.bounds.wheelbaseTiltDeg[0]}
              max={design.bounds.wheelbaseTiltDeg[1]}
              step={1}
              isManual={state.overrides.wheelbaseTiltDeg !== null}
              recommendedValue={design.recommended.wheelbaseTiltDeg}
              onChange={(v) => setOverride('wheelbaseTiltDeg', v)}
              onReset={() => setOverride('wheelbaseTiltDeg', null)}
            />
          </div>

          {/* 7. Pedal Module */}
          <div className={styles.panelCard}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>7. 踏板模块</h2>
              {pedalManualCount > 0 && (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={resetPedalOverrides}
                >
                  恢复推荐
                </button>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <div className={styles.fieldLabel}>踏板高度支撑结构</div>
              <div className={styles.segmentedRow}>
                {(
                  [
                    ['four-posts', '4 根型材立柱', '底盘上方同宽'],
                    ['l-brackets', '4 块 L 型多孔板', '同四柱布局 · 免算型材'],
                  ] as [PedalSupportType, string, string][]
                ).map(([id, title, sub]) => {
                  const active = state.structure.pedal.supportType === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.choiceBtn}${active ? ` ${styles.choiceBtnActive}` : ''}`}
                      onClick={() => updatePedalStructure({ supportType: id })}
                    >
                      <span className={styles.choiceTitle}>{title}</span>
                      <span className={styles.choiceDesc}>{sub}</span>
                    </button>
                  );
                })}
              </div>
              {design.pedalRearPostAutoShiftedMm > 0 && (
                <p className={styles.fieldNote} style={{ color: '#0369a1' }}>
                  已自适应避让门桥立柱：后侧 2{' '}
                  {state.structure.pedal.supportType === 'l-brackets' ? '块 L 板' : '根踏板立柱'}
                  已前移 +{design.pedalRearPostAutoShiftedMm} mm（锁于踏板托盘中段，零干涉）。
                </p>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <div className={styles.fieldLabel}>踏板底部承载面</div>
              <div className={styles.segmentedRow}>
                {(
                  [
                    ['profile-box', '「口」字型材框', '2 横 + 2 纵计入 BOM'],
                    ['premade-plate', '自有/成品底面板', '已备 · 不计底面型材'],
                  ] as [PedalDeckType, string, string][]
                ).map(([id, title, sub]) => {
                  const active = state.structure.pedal.deckType === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.choiceBtn}${active ? ` ${styles.choiceBtnActive}` : ''}`}
                      onClick={() => updatePedalStructure({ deckType: id })}
                    >
                      <span className={styles.choiceTitle}>{title}</span>
                      <span className={styles.choiceDesc}>{sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <PartSliderRow
              label={
                state.structure.pedal.supportType === 'l-brackets'
                  ? '踏板托盘支撑高度（L 板孔位）'
                  : '踏板支架立柱高度'
              }
              value={design.pedalUprightHeightMm}
              unit="mm"
              min={design.bounds.pedalUprightHeightMm[0]}
              max={design.bounds.pedalUprightHeightMm[1]}
              step={5}
              isManual={state.overrides.pedalUprightHeightMm !== null}
              recommendedValue={design.recommended.pedalUprightHeightMm}
              onChange={(v) => setOverride('pedalUprightHeightMm', v)}
              onReset={() => setOverride('pedalUprightHeightMm', null)}
            />
            <PartSliderRow
              label="踏板前后位置（距底框尾部）"
              value={design.pedalOffsetZMm}
              unit="mm"
              min={design.bounds.pedalOffsetZMm[0]}
              max={design.bounds.pedalOffsetZMm[1]}
              step={10}
              isManual={state.overrides.pedalOffsetZMm !== null}
              recommendedValue={design.recommended.pedalOffsetZMm}
              onChange={(v) => setOverride('pedalOffsetZMm', v)}
              onReset={() => setOverride('pedalOffsetZMm', null)}
            />
            <PartSliderRow
              label="踏板托盘倾角"
              value={design.pedalTiltDeg}
              unit="°"
              min={design.bounds.pedalTiltDeg[0]}
              max={design.bounds.pedalTiltDeg[1]}
              step={1}
              isManual={state.overrides.pedalTiltDeg !== null}
              recommendedValue={design.recommended.pedalTiltDeg}
              recommendedText={`90°踝推荐 ${design.recommended.pedalTiltDeg}°`}
              onChange={(v) => setOverride('pedalTiltDeg', v)}
              onReset={() => setOverride('pedalTiltDeg', null)}
            />
          </div>
        </aside>
      </main>
    </div>
  );
};

export default RigDesignerApp;
