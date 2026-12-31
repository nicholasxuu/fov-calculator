import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useTranslation } from 'react-i18next';
import type { FloorFootprintState } from './footprint';
import { Fov3DParams } from './geometry';
import { CarType, createRacingGameWorld, RacingGameWorld } from './racingScene';
import { RigPosture, getRigPostureSpec } from './rigs';
import { createRoomScene, RoomSceneController } from './roomScene';
import {
  DEFAULT_STEERING_WHEEL_CONFIG,
  DEFAULT_WHEELBASE_ID,
  STEERING_WHEEL_PRESETS,
  SteeringWheelConfig,
  WHEELBASE_SPECS,
  WHEEL_DISH_PRESETS,
  WHEEL_HUB_OFFSET_PRESETS,
  WheelbaseId,
  computeWheelbaseTailDistanceCm,
  getTotalWheelOffsetMm,
  getWheelbaseSpec,
  sanitizeSteeringWheelConfig,
} from './wheelbases';
import type { RigExportState } from '../RigDesigner/blueprintCodec';
import {
  FOV3D_WHEEL_CONFIG_KEY,
  RIG_DESIGNER_STORAGE_KEY,
  loadSavedRigFromStorage,
  readUseCustomRigPreference,
  syncFovWheelConfigToSavedRig,
  syncFovWheelbaseToSavedRig,
  writeUseCustomRigPreference,
} from '../RigDesigner/rigStorageSync';
import type { SolvedRigGeometry } from '../RigDesigner/types';
import styles from './Fov3DCanvas.module.css';

export type CameraPreset = 'orbit' | 'driver' | 'top' | 'side';

export interface Fov3DCanvasHandle {
  exportImage: () => string | null;
}

interface Fov3DCanvasProps {
  params: Fov3DParams;
  forceLandscapeAspect?: boolean;
}

const DEFAULT_DRIVER_HFOV = 110;
const MIN_DRIVER_HFOV = 50;
const MAX_DRIVER_HFOV = 155;

const STORAGE_KEY_CAMERA = 'fov3d_cameraPreset';
const STORAGE_KEY_CAR = 'fov3d_carType';
const STORAGE_KEY_WHEELBASE = 'fov3d_wheelbaseId';

function readStoredValue<T extends string>(
  key: string,
  fallback: T,
  isValid: (v: string) => v is T,
): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    // Support both raw strings and JSON-encoded strings
    const parsed = raw.startsWith('"') ? JSON.parse(raw) : raw;
    if (typeof parsed === 'string' && isValid(parsed)) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors in restricted browsing contexts
  }
  return fallback;
}

function writeStoredValue(key: string, value: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors
  }
}

function readStoredWheelConfig(): SteeringWheelConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_STEERING_WHEEL_CONFIG };
  try {
    const raw = window.localStorage.getItem(FOV3D_WHEEL_CONFIG_KEY);
    if (raw) {
      return sanitizeSteeringWheelConfig(JSON.parse(raw));
    }
    const savedRig = loadSavedRigFromStorage();
    if (savedRig?.structure?.wheel) {
      return sanitizeSteeringWheelConfig(savedRig.structure.wheel);
    }
  } catch {
    // Ignore storage read errors
  }
  return { ...DEFAULT_STEERING_WHEEL_CONFIG };
}

const isCameraPreset = (v: string): v is CameraPreset =>
  v === 'orbit' || v === 'driver' || v === 'top' || v === 'side';

const isCarType = (v: string): v is CarType =>
  v === 'street' || v === 'gt3' || v === 'formula';

const isWheelbaseId = (v: string): v is WheelbaseId =>
  WHEELBASE_SPECS.some((w) => w.id === v);

interface VrFovPreset {
  id: string;
  label: string;
  fullName: string;
  hFov: number;
}

const VR_FOV_PRESETS: VrFovPreset[] = [
  { id: 'cv1', label: 'CV1 88°', fullName: 'Oculus CV1', hFov: 88 },
  { id: 'quest2', label: 'Quest 2 96°', fullName: 'Oculus Quest 2', hFov: 96 },
  { id: 'pimax-air-se', label: 'Pimax Air SE 102°', fullName: 'Pimax Air SE', hFov: 102 },
  { id: 'super-57ppd', label: 'Super 57PPD 106°', fullName: 'Crystal Super 57PPD', hFov: 106 },
  { id: 'quest3-air', label: 'Quest 3 / Pimax Air 110°', fullName: 'Quest 3 / Pimax Air', hFov: 110 },
  { id: 'super-uw', label: 'Super UW 140°', fullName: 'Crystal Super UW', hFov: 140 },
];

/**
 * Converts desired horizontal FOV (degrees) to Three.js PerspectiveCamera vertical FOV (degrees)
 * for a given viewport aspect ratio (width / height).
 */
function hFovToVFov(hFovDeg: number, aspect: number): number {
  const safeAspect = Math.max(aspect, 0.25);
  const hRad = THREE.MathUtils.degToRad(
    THREE.MathUtils.clamp(hFovDeg, MIN_DRIVER_HFOV, MAX_DRIVER_HFOV),
  );
  const vRad = 2 * Math.atan(Math.tan(hRad / 2) / safeAspect);
  return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vRad), 20, 165);
}

export const Fov3DCanvas = forwardRef<Fov3DCanvasHandle, Fov3DCanvasProps>(
  function Fov3DCanvas({ params, forceLandscapeAspect = false }, ref) {
    const { t } = useTranslation();
    const containerRef = useRef<HTMLDivElement>(null);

    const [cameraPreset, setCameraPreset] = useState<CameraPreset>(() =>
      readStoredValue(STORAGE_KEY_CAMERA, 'orbit', isCameraPreset),
    );
    const [carType, setCarType] = useState<CarType>(() =>
      readStoredValue(STORAGE_KEY_CAR, 'gt3', isCarType),
    );
    const [wheelbaseId, setWheelbaseId] = useState<WheelbaseId>(() =>
      readStoredValue(STORAGE_KEY_WHEELBASE, DEFAULT_WHEELBASE_ID, isWheelbaseId),
    );
    const [wheelConfig, setWheelConfig] = useState<SteeringWheelConfig>(() =>
      readStoredWheelConfig(),
    );
    const [savedCustomRig, setSavedCustomRig] = useState<RigExportState | null>(() =>
      loadSavedRigFromStorage(),
    );
    const [useCustomRig, setUseCustomRig] = useState<boolean>(() =>
      readUseCustomRigPreference(loadSavedRigFromStorage() !== null),
    );
    const [customRigDesign, setCustomRigDesign] = useState<SolvedRigGeometry | null>(null);
    const [wbMenuOpen, setWbMenuOpen] = useState<boolean>(false);
    const [wheelMenuOpen, setWheelMenuOpen] = useState<boolean>(false);
    const [showFovLines, setShowFovLines] = useState<boolean>(true);
    const [showFootprint, setShowFootprint] = useState<boolean>(true);
    const [footprintAngleDeg, setFootprintAngleDeg] = useState<number>(0);
    const [footprintState, setFootprintState] = useState<FloorFootprintState | null>(null);
    const [isPlaying, setIsPlaying] = useState<boolean>(true);
    const [driverHFov, setDriverHFov] = useState<number>(DEFAULT_DRIVER_HFOV);
    const [wheelbaseColliding, setWheelbaseColliding] = useState<boolean>(false);
    const wbDropdownRef = useRef<HTMLDivElement>(null);
    const wbMenuRef = useRef<HTMLDivElement>(null);
    const wheelDropdownRef = useRef<HTMLDivElement>(null);
    const wbScrollTopRef = useRef<number>(0);
    const lastSavedRigRawRef = useRef<string | null>(
      typeof window !== 'undefined' ? window.localStorage.getItem(RIG_DESIGNER_STORAGE_KEY) : null,
    );
    const lastMonitorUpdateTimeRef = useRef<number>(0);
    const monitorUpdateTimerRef = useRef<number | null>(null);
    const shadowDirtyRef = useRef<boolean>(true);
    const sceneDirtyRef = useRef<boolean>(true);

    const rigPosture: RigPosture =
      carType === 'street' ? 'rally' : carType === 'formula' ? 'formula' : 'gt3';

    // Keep live state refs for the animation loop & DOM listeners
    const isPlayingRef = useRef(isPlaying);
    isPlayingRef.current = isPlaying;

    const cubeNeedsRefreshRef = useRef(true);

    const cameraPresetRef = useRef<CameraPreset>(cameraPreset);
    cameraPresetRef.current = cameraPreset;

    const showFovLinesRef = useRef(showFovLines);
    showFovLinesRef.current = showFovLines;

    const showFootprintRef = useRef(showFootprint);
    showFootprintRef.current = showFootprint;

    const driverHFovRef = useRef(driverHFov);
    driverHFovRef.current = driverHFov;

    const paramsRef = useRef(params);
    paramsRef.current = params;

    // Three.js instance refs
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const roomCtrlRef = useRef<RoomSceneController | null>(null);
    const gameWorldRef = useRef<RacingGameWorld | null>(null);
    const boundsRef = useRef<{ center: THREE.Vector3; radius: number }>({
      center: new THREE.Vector3(0, 0.95, -0.4),
      radius: 1.4,
    });

    // Helper to apply a camera preset cleanly
    const applyCameraPreset = (preset: CameraPreset) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      const roomCtrl = roomCtrlRef.current;
      if (!camera || !controls || !roomCtrl) return;

      const distM = Math.max(paramsRef.current.distanceToScreen, 10) * 0.01;
      const { center, radius } = boundsRef.current;
      const portraitZoom =
        camera.aspect < 1 ? Math.min(1.42, 1.06 / Math.max(camera.aspect, 0.5)) : 1;
      const fitScale = Math.max(1, radius / 1.35) * portraitZoom;
      const eyeH = roomCtrl.getEyeHeight();

      if (preset === 'driver') {
        roomCtrl.setDimensionMode('none');
        // Sit right at the driver's physical eyes!
        // Three.js viewport camera uses the user's chosen horizontal FOV (default 110°),
        // while the racing game on the monitors stays strictly 1:1 locked to physical monitor FOV.
        camera.fov = hFovToVFov(driverHFovRef.current, camera.aspect);
        camera.near = 0.02;
        camera.updateProjectionMatrix();

        // Keep gaze perfectly horizontal (y = eyeH) so the center of the monitor
        // sits dead-center in Driver POV; dragging turns the head left/right around eye position.
        camera.position.set(0, eyeH, 0.01);
        controls.target.set(0, eyeH, -0.02);
        controls.enablePan = false;
        controls.enableZoom = false; // wheel zoom is handled via driverHFov instead of moving camera
        controls.rotateSpeed = -0.45; // natural "look around" drag direction
        controls.minDistance = 0.01;
        controls.maxDistance = 0.08;

        roomCtrl.headGroup.visible = false;
        roomCtrl.fovLinesGroup.visible = false;
        roomCtrl.footprintGroup.visible = false;
      } else {
        camera.fov = 44;
        camera.near = 0.05;
        camera.updateProjectionMatrix();

        controls.enablePan = true;
        controls.enableZoom = true;
        controls.rotateSpeed = 0.75;
        controls.minDistance = 0.45;
        controls.maxDistance = 9.0;

        roomCtrl.headGroup.visible = true;
        roomCtrl.fovLinesGroup.visible = showFovLinesRef.current;
        roomCtrl.footprintGroup.visible =
          showFootprintRef.current && (preset === 'orbit' || preset === 'top');
        roomCtrl.setDimensionMode(
          preset === 'top' ? 'top' : preset === 'side' ? 'side' : 'none',
        );

        if (preset === 'orbit') {
          camera.position.set(
            1.28 * fitScale,
            1.42 + 0.25 * (fitScale - 1),
            1.56 * fitScale,
          );
          controls.target.set(0, 0.66, -distM * 0.42);
        } else if (preset === 'top') {
          const topHeight = Math.max(2.9, radius * 2.65) * portraitZoom;
          camera.position.set(0, topHeight, -distM * 0.42 + 0.05);
          controls.target.set(0, 0.55, -distM * 0.45);
        } else if (preset === 'side') {
          const sideDist = Math.max(2.55, radius * 2.38) * portraitZoom;
          camera.position.set(sideDist, 0.78, center.z - 0.12);
          controls.target.set(0, 0.66, center.z - 0.12);
        }
      }

      controls.update();
    };

    // Expose exportImage for the header "Export Image" button
    useImperativeHandle(ref, () => ({
      exportImage: () => {
        const renderer = rendererRef.current;
        const camera = cameraRef.current;
        const roomCtrl = roomCtrlRef.current;
        const gameWorld = gameWorldRef.current;
        if (!renderer || !camera || !roomCtrl || !gameWorld) return null;

        // Render a fresh frame synchronously before capture
        gameWorld.cubeCamera.update(renderer, gameWorld.scene);
        renderer.render(roomCtrl.scene, camera);
        return renderer.domElement.toDataURL('image/jpeg', 0.92);
      },
    }));

    // Initialize WebGLRenderer, gameWorld, roomScene, and animation loop once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const width = container.clientWidth || 600;
      const height = container.clientHeight || 450;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.className = styles.webglCanvas;
      renderer.domElement.id = 'fov-preview-3d';

      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      // Offscreen cubemap render target (512px is crisp on 3D monitor panels while cutting fill-rate >2x)
      const cubeRenderTarget = new THREE.WebGLCubeRenderTarget(512, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        colorSpace: THREE.SRGBColorSpace,
      });

      const gameWorld = createRacingGameWorld(cubeRenderTarget);
      gameWorldRef.current = gameWorld;

      const roomCtrl = createRoomScene(
        cubeRenderTarget.texture,
        gameWorld.carBasisMatrix,
      );
      roomCtrlRef.current = roomCtrl;

      const camera = new THREE.PerspectiveCamera(44, width / height, 0.05, 50);
      cameraRef.current = camera;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.07;
      controls.maxPolarAngle = Math.PI * 0.495; // keep above floor
      controlsRef.current = controls;

      // Mouse wheel zoom in Driver POV adjusts viewport horizontal FOV (50° - 155°)
      const handleWheel = (e: WheelEvent) => {
        if (cameraPresetRef.current !== 'driver') return;
        e.preventDefault();
        const step = Math.sign(e.deltaY) * 3;
        if (step === 0) return;
        setDriverHFov((prev) =>
          THREE.MathUtils.clamp(Math.round(prev + step), MIN_DRIVER_HFOV, MAX_DRIVER_HFOV),
        );
      };
      renderer.domElement.addEventListener('wheel', handleWheel, { passive: false });

      // Apply persisted car, custom rig (or preset posture), wheelbase, and monitors once before first frame
      gameWorld.setCarType(carType);
      let initialBounds: {
        boundingCenter: THREE.Vector3;
        boundingRadius: number;
        wheelbaseColliding: boolean;
      };
      if (savedCustomRig && useCustomRig) {
        roomCtrl.setCustomRig({ ...savedCustomRig, wheelbaseId });
        initialBounds = roomCtrl.updateMonitors(paramsRef.current);
      } else {
        roomCtrl.updateRigPosture(rigPosture);
        roomCtrl.updateWheelbase(wheelbaseId);
        initialBounds = roomCtrl.updateMonitors(paramsRef.current);
      }
      shadowDirtyRef.current = true;
      sceneDirtyRef.current = true;
      setWheelbaseColliding(initialBounds.wheelbaseColliding);
      setFootprintState(roomCtrl.getFootprintState());
      boundsRef.current = {
        center: initialBounds.boundingCenter,
        radius: initialBounds.boundingRadius,
      };
      applyCameraPreset(cameraPresetRef.current);

      const onControlsChange = () => {
        sceneDirtyRef.current = true;
      };
      controls.addEventListener('change', onControlsChange);

      // Resize observer for responsive desktop/tablet/mobile split layouts
      let resizeRaf = 0;
      let wasPortrait = width < height;
      const resizeObserver = new ResizeObserver((entries) => {
        if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
        resizeRaf = window.requestAnimationFrame(() => {
          for (const entry of entries) {
            const w = Math.max(1, Math.floor(entry.contentRect.width));
            const h = Math.max(1, Math.floor(entry.contentRect.height));
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            const isPortrait = w < h;
            if (cameraPresetRef.current === 'driver') {
              camera.fov = hFovToVFov(driverHFovRef.current, camera.aspect);
              camera.updateProjectionMatrix();
            } else if (isPortrait !== wasPortrait) {
              wasPortrait = isPortrait;
              applyCameraPreset(cameraPresetRef.current);
            } else {
              camera.updateProjectionMatrix();
            }
            sceneDirtyRef.current = true;
          }
        });
      });
      resizeObserver.observe(container);

      // Render loop:
      // - Caps 6-face cubemap refresh to ~30 FPS (33 ms) instead of burning 120 Hz ProMotion GPU cycles
      // - Recomputes shadow map ONLY when static rig/monitor geometry changes (`shadowDirtyRef`)
      // - Skips redundant renders when paused and camera is stationary
      let rafId = 0;
      let lastTime = performance.now();
      let lastCubeUpdate = 0;
      cubeNeedsRefreshRef.current = true;

      const animate = (now: number) => {
        rafId = window.requestAnimationFrame(animate);
        const moved = controls.update();
        if (moved) {
          sceneDirtyRef.current = true;
        }

        const cubeIntervalMs = 33; // ~30 FPS cubemap update -> 2-4x lower GPU load, smooth track motion
        const shouldUpdateCube =
          cubeNeedsRefreshRef.current ||
          (isPlayingRef.current && now - lastCubeUpdate >= cubeIntervalMs);

        if (shouldUpdateCube) {
          const dt = Math.min((now - lastTime) / 1000, 0.05);
          lastTime = now;
          lastCubeUpdate = now;
          gameWorld.update(dt, isPlayingRef.current);
          const prevShadow = renderer.shadowMap.enabled;
          const prevTone = renderer.toneMapping;
          renderer.shadowMap.enabled = false;
          renderer.toneMapping = THREE.NoToneMapping;
          gameWorld.cubeCamera.update(renderer, gameWorld.scene);
          renderer.shadowMap.enabled = prevShadow;
          renderer.toneMapping = prevTone;
          cubeNeedsRefreshRef.current = false;
          sceneDirtyRef.current = true;
        }

        if (sceneDirtyRef.current || shadowDirtyRef.current) {
          if (shadowDirtyRef.current) {
            renderer.shadowMap.needsUpdate = true;
            shadowDirtyRef.current = false;
          }
          renderer.render(roomCtrl.scene, camera);
          sceneDirtyRef.current = false;
        }
      };

      rafId = window.requestAnimationFrame(animate);

      return () => {
        window.cancelAnimationFrame(rafId);
        if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
        if (monitorUpdateTimerRef.current !== null) {
          window.clearTimeout(monitorUpdateTimerRef.current);
          monitorUpdateTimerRef.current = null;
        }
        controls.removeEventListener('change', onControlsChange);
        renderer.domElement.removeEventListener('wheel', handleWheel);
        resizeObserver.disconnect();
        controls.dispose();
        roomCtrl.dispose();
        gameWorld.dispose();
        cubeRenderTarget.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        rendererRef.current = null;
        cameraRef.current = null;
        controlsRef.current = null;
        roomCtrlRef.current = null;
        gameWorldRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Rebuild 3D monitors & FOV sightlines (throttled ~28 Hz during rapid slider drags with trailing flush)
    useEffect(() => {
      const performMonitorUpdate = () => {
        lastMonitorUpdateTimeRef.current = performance.now();
        const roomCtrl = roomCtrlRef.current;
        if (!roomCtrl) return;
        const b = roomCtrl.updateMonitors(paramsRef.current);
        setWheelbaseColliding(b.wheelbaseColliding);
        setFootprintState(roomCtrl.getFootprintState());
        boundsRef.current = {
          center: b.boundingCenter,
          radius: b.boundingRadius,
        };
        roomCtrl.fovLinesGroup.visible =
          cameraPresetRef.current !== 'driver' && showFovLinesRef.current;
        shadowDirtyRef.current = true;
        sceneDirtyRef.current = true;
      };

      const THROTTLE_MS = 36;
      const elapsed = performance.now() - lastMonitorUpdateTimeRef.current;
      if (monitorUpdateTimerRef.current !== null) {
        window.clearTimeout(monitorUpdateTimerRef.current);
        monitorUpdateTimerRef.current = null;
      }
      if (elapsed >= THROTTLE_MS) {
        performMonitorUpdate();
      } else {
        monitorUpdateTimerRef.current = window.setTimeout(() => {
          monitorUpdateTimerRef.current = null;
          performMonitorUpdate();
        }, THROTTLE_MS - elapsed);
      }

      return () => {
        if (monitorUpdateTimerRef.current !== null) {
          window.clearTimeout(monitorUpdateTimerRef.current);
          monitorUpdateTimerRef.current = null;
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      params.distanceToScreen,
      params.screenSize,
      params.aspectRatioA,
      params.aspectRatioB,
      params.curvature,
      params.isTripleMonitor,
      params.tripleMonitorAngle,
      params.monitorHeightOffset,
      params.applyMonitorTilt,
      params.recommendedTiltDeg,
      params.resolutionW,
      params.resolutionH,
      params.vFovDeg,
      params.hFovDeg,
      params.singleHFovDeg,
      params.ppd,
    ]);

    // Sync camera preset changes & persist locally (not in URL)
    useEffect(() => {
      writeStoredValue(STORAGE_KEY_CAMERA, cameraPreset);
      applyCameraPreset(cameraPreset);
      sceneDirtyRef.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cameraPreset]);

    // Live-update Driver POV horizontal FOV when slider or wheel changes
    useEffect(() => {
      const camera = cameraRef.current;
      if (!camera || cameraPreset !== 'driver') return;
      camera.fov = hFovToVFov(driverHFov, camera.aspect);
      camera.updateProjectionMatrix();
      sceneDirtyRef.current = true;
    }, [driverHFov, cameraPreset]);

    // Sync car interior selection (Rally / GT3 / Formula) & persist locally (not in URL)
    useEffect(() => {
      writeStoredValue(STORAGE_KEY_CAR, carType);
      const gameWorld = gameWorldRef.current;
      if (!gameWorld) return;
      gameWorld.setCarType(carType);
      cubeNeedsRefreshRef.current = true;
      sceneDirtyRef.current = true;
    }, [carType]);

    // Sync selected physical wheelbase model & adaptive wheel deck & persist locally (not in URL)
    useEffect(() => {
      writeStoredValue(STORAGE_KEY_WHEELBASE, wheelbaseId);
      if (savedCustomRig && useCustomRig) {
        syncFovWheelbaseToSavedRig(wheelbaseId);
        lastSavedRigRawRef.current = window.localStorage.getItem(RIG_DESIGNER_STORAGE_KEY);
      }
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      setWheelbaseColliding(roomCtrl.updateWheelbase(wheelbaseId));
      setFootprintState(roomCtrl.getFootprintState());
      shadowDirtyRef.current = true;
      sceneDirtyRef.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wheelbaseId]);

    // Sync selected steering wheel diameter, dish, and brand hub offset & persist locally
    useEffect(() => {
      try {
        window.localStorage.setItem(FOV3D_WHEEL_CONFIG_KEY, JSON.stringify(wheelConfig));
      } catch {
        // Ignore storage errors
      }
      if (savedCustomRig && useCustomRig) {
        syncFovWheelConfigToSavedRig(wheelConfig);
        lastSavedRigRawRef.current = window.localStorage.getItem(RIG_DESIGNER_STORAGE_KEY);
      }
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      const res = roomCtrl.updateWheelConfig(wheelConfig);
      setWheelbaseColliding(res.wheelbaseColliding);
      if (res.design) {
        setCustomRigDesign(res.design);
      }
      setFootprintState(roomCtrl.getFootprintState());
      shadowDirtyRef.current = true;
      sceneDirtyRef.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wheelConfig]);

    // Sync custom rig from /rig-designer localStorage toggle
    useEffect(() => {
      if (savedCustomRig) {
        writeUseCustomRigPreference(useCustomRig);
      }
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      const activeRig =
        savedCustomRig && useCustomRig
          ? {
              ...savedCustomRig,
              wheelbaseId,
              structure: {
                ...savedCustomRig.structure,
                wheel: wheelConfig,
              },
            }
          : null;
      const b = roomCtrl.setCustomRig(activeRig);
      setCustomRigDesign(b?.design ?? null);
      setFootprintState(roomCtrl.getFootprintState());
      if (b) {
        setWheelbaseColliding(b.wheelbaseColliding);
        boundsRef.current = {
          center: b.boundingCenter,
          radius: b.boundingRadius,
        };
      }
      shadowDirtyRef.current = true;
      sceneDirtyRef.current = true;
      if (cameraPresetRef.current === 'driver') {
        applyCameraPreset('driver');
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [savedCustomRig, useCustomRig]);

    // Refresh custom rig ONLY if localStorage rigDesigner_state_v1 actually changed (e.g. edited in another tab)
    useEffect(() => {
      const refreshCustomRig = () => {
        const raw = window.localStorage.getItem(RIG_DESIGNER_STORAGE_KEY);
        if (raw === lastSavedRigRawRef.current) return;
        lastSavedRigRawRef.current = raw;
        const latest = loadSavedRigFromStorage();
        setSavedCustomRig(latest);
        if (latest) {
          setUseCustomRig(readUseCustomRigPreference(true));
          if (latest.structure?.wheel) {
            setWheelConfig(sanitizeSteeringWheelConfig(latest.structure.wheel));
          }
        }
      };
      window.addEventListener('storage', refreshCustomRig);
      window.addEventListener('focus', refreshCustomRig);
      return () => {
        window.removeEventListener('storage', refreshCustomRig);
        window.removeEventListener('focus', refreshCustomRig);
      };
    }, []);

    // Sync selected rig seating posture (Rally / GT3 / Formula)
    useEffect(() => {
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      const b = roomCtrl.updateRigPosture(rigPosture);
      setFootprintState(roomCtrl.getFootprintState());
      if (b) {
        setWheelbaseColliding(b.wheelbaseColliding);
        boundsRef.current = {
          center: b.boundingCenter,
          radius: b.boundingRadius,
        };
        shadowDirtyRef.current = true;
        sceneDirtyRef.current = true;
      }
      // Keep Driver POV camera locked to the new seated eye height
      if (cameraPresetRef.current === 'driver') {
        applyCameraPreset('driver');
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rigPosture]);

    // Close wheelbase & steering wheel dropdowns when clicking outside
    useEffect(() => {
      if (!wbMenuOpen && !wheelMenuOpen) return;
      const onPointerDown = (e: PointerEvent) => {
        if (
          wbMenuOpen &&
          wbDropdownRef.current &&
          !wbDropdownRef.current.contains(e.target as Node)
        ) {
          setWbMenuOpen(false);
        }
        if (
          wheelMenuOpen &&
          wheelDropdownRef.current &&
          !wheelDropdownRef.current.contains(e.target as Node)
        ) {
          setWheelMenuOpen(false);
        }
      };
      window.addEventListener('pointerdown', onPointerDown);
      return () => window.removeEventListener('pointerdown', onPointerDown);
    }, [wbMenuOpen, wheelMenuOpen]);

    // Preserve wheelbase dropdown scroll position across open/close cycles
    useLayoutEffect(() => {
      if (!wbMenuOpen || !wbMenuRef.current) return;
      wbMenuRef.current.scrollTop = wbScrollTopRef.current;
    }, [wbMenuOpen]);

    // Sync FOV sightlines & floor footprint toggle
    useEffect(() => {
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      roomCtrl.fovLinesGroup.visible =
        cameraPreset !== 'driver' && showFovLines;
      roomCtrl.footprintGroup.visible =
        showFootprint && (cameraPreset === 'orbit' || cameraPreset === 'top');
      sceneDirtyRef.current = true;
    }, [showFovLines, showFootprint, cameraPreset]);

    // Live-rotate floor footprint rectangle using cached 2D hull (< 0.05 ms, zero rig rebuild!)
    useEffect(() => {
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      const next = roomCtrl.setFootprintAngle(footprintAngleDeg);
      if (next) {
        setFootprintState(next);
      }
      sceneDirtyRef.current = true;
    }, [footprintAngleDeg]);

    const matchedVrPreset = VR_FOV_PRESETS.find((p) => p.hFov === driverHFov);
    const activeRigSpec = getRigPostureSpec(rigPosture);
    const activeWheelbase = getWheelbaseSpec(wheelbaseId);
    const totalWheelOffsetMm = getTotalWheelOffsetMm(wheelConfig);
    const activeWbTailCm =
      savedCustomRig && useCustomRig && customRigDesign
        ? customRigDesign.wheelbaseTailRelEyeMm / 10
        : computeWheelbaseTailDistanceCm(
            activeWheelbase,
            activeRigSpec.wheelTiltRad,
            wheelConfig,
          );
    const wheelbaseBrands = Array.from(new Set(WHEELBASE_SPECS.map((w) => w.brand)));

    return (
      <div
        className={`${styles.wrapper}${forceLandscapeAspect ? ` ${styles.wrapperLandscape}` : ''}`}
      >
        <div ref={containerRef} className={styles.canvasHost} />

        {/* Top-left camera presets + car selector */}
        <div className={styles.topLeftStack}>
          <div className={styles.cameraBar}>
            {(
              [
                ['orbit', t('cameraOrbit')],
                ['driver', t('cameraDriver')],
                ['top', t('cameraTop')],
                ['side', t('cameraSide')],
              ] as [CameraPreset, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`${styles.pillBtn}${cameraPreset === id ? ` ${styles.pillBtnActive}` : ''}`}
                onClick={() => setCameraPreset(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Row 2: Car cockpit selector (auto-syncs matching rig seating posture) */}
          <div className={styles.carBar}>
            {(
              [
                ['street', t('carStreet')],
                ['gt3', t('carGt3')],
                ['formula', t('carFormula')],
              ] as [CarType, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`${styles.pillBtn} ${styles.carPillBtn}${carType === id ? ` ${styles.carPillBtnActive}` : ''}`}
                onClick={() => setCarType(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Row 3: Wheelbase device dropdown + Custom /rig-designer rig toggle */}
          <div className={styles.deviceBar}>
            {savedCustomRig && (
              <button
                type="button"
                className={`${styles.pillBtn} ${styles.carPillBtn}${useCustomRig ? ` ${styles.pillBtnActive}` : ''}`}
                onClick={() => setUseCustomRig((v) => !v)}
                title={`${t('customRigBadge')} (${savedCustomRig.profileSeries} · ${savedCustomRig.driver.posture.toUpperCase()})`}
              >
                {useCustomRig ? '✓ ' : ''}
                {t('customRigBadge')} {savedCustomRig.profileSeries}
              </button>
            )}
            <div
              ref={wbDropdownRef}
              className={styles.wbDropdown}
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className={`${styles.pillBtn} ${styles.wbTriggerBtn}${wbMenuOpen ? ` ${styles.wbTriggerBtnOpen}` : ''}${wheelbaseColliding ? ` ${styles.wbTriggerBtnWarn}` : ''}`}
                onClick={() => {
                  setWbMenuOpen((open) => !open);
                  setWheelMenuOpen(false);
                }}
                aria-expanded={wbMenuOpen}
                aria-haspopup="listbox"
                title={`${activeWheelbase.name} (${activeWheelbase.totalLengthMm}×${activeWheelbase.widthMm}×${activeWheelbase.heightMm} mm · ${t('wheelbaseTail')} ${activeWbTailCm.toFixed(1)} cm)`}
              >
                <span>{activeWheelbase.name}</span>
                <span className={styles.wbTriggerMeta}>
                  {t('wheelbaseTail')} {activeWbTailCm.toFixed(0)}cm
                </span>
                {wheelbaseColliding && (
                  <span className={styles.wbCollisionTag}>⚠ {t('wheelbaseCollisionShort')}</span>
                )}
                <span className={styles.wbChevron}>{wbMenuOpen ? '▴' : '▾'}</span>
              </button>

              {wbMenuOpen && (
                <div
                  ref={wbMenuRef}
                  className={styles.wbMenu}
                  role="listbox"
                  aria-label={t('wheelbaseLabel')}
                  onScroll={(e) => {
                    wbScrollTopRef.current = e.currentTarget.scrollTop;
                  }}
                >
                  {wheelbaseBrands.map((brand) => (
                    <div key={brand} className={styles.wbGroup}>
                      <div className={styles.wbGroupLabel}>{brand}</div>
                      {WHEELBASE_SPECS.filter((w) => w.brand === brand).map((wb) => {
                        const tailCm = computeWheelbaseTailDistanceCm(
                          wb,
                          activeRigSpec.wheelTiltRad,
                          wheelConfig,
                        );
                        const isSelected = wb.id === wheelbaseId;
                        return (
                          <button
                            key={wb.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={`${styles.wbOption}${isSelected ? ` ${styles.wbOptionActive}` : ''}`}
                            onClick={() => {
                              if (wbMenuRef.current) {
                                wbScrollTopRef.current = wbMenuRef.current.scrollTop;
                              }
                              setWheelbaseId(wb.id);
                              setWbMenuOpen(false);
                            }}
                          >
                            <div className={styles.wbOptionTop}>
                              <span className={styles.wbOptionName}>{wb.name}</span>
                              <span className={styles.wbOptionTorque}>{wb.torqueNm}</span>
                            </div>
                            <div className={styles.wbOptionDims}>
                              <span>
                                {wb.totalLengthMm}×{wb.widthMm}×{wb.heightMm} mm
                              </span>
                              <span>
                                {t('wheelbaseTail')} {tailCm.toFixed(1)} cm
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Steering wheel diameter, dish & brand hub offset popover */}
            <div
              ref={wheelDropdownRef}
              className={styles.wbDropdown}
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className={`${styles.pillBtn} ${styles.wbTriggerBtn}${wheelMenuOpen ? ` ${styles.wbTriggerBtnOpen}` : ''}`}
                onClick={() => {
                  setWheelMenuOpen((open) => !open);
                  setWbMenuOpen(false);
                }}
                aria-expanded={wheelMenuOpen}
                title={`Wheel ${wheelConfig.diameterMm}mm · Dish ${wheelConfig.dishMm}mm + Hub ${wheelConfig.hubOffsetMm}mm`}
              >
                <span>Ø{wheelConfig.diameterMm}mm</span>
                <span className={styles.wbTriggerMeta}>
                  {wheelConfig.dishMm > 0 ? `凹${wheelConfig.dishMm}+` : ''}Hub {wheelConfig.hubOffsetMm}
                </span>
                <span className={styles.wbChevron}>{wheelMenuOpen ? '▴' : '▾'}</span>
              </button>

              {wheelMenuOpen && (
                <div className={styles.wheelMenu}>
                  <div className={styles.wheelMenuSection}>
                    <div className={styles.wbGroupLabel}>方向盘预设 / Rim Presets</div>
                    <div className={styles.wheelPresetGrid}>
                      {STEERING_WHEEL_PRESETS.map((p) => {
                        const active =
                          wheelConfig.diameterMm === p.diameterMm &&
                          wheelConfig.dishMm === p.dishMm &&
                          wheelConfig.hubOffsetMm === p.hubOffsetMm;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className={`${styles.wheelChip}${active ? ` ${styles.wheelChipActive}` : ''}`}
                            onClick={() =>
                              setWheelConfig({
                                diameterMm: p.diameterMm,
                                dishMm: p.dishMm,
                                hubOffsetMm: p.hubOffsetMm,
                              })
                            }
                            title={`${p.label} · ${p.note}`}
                          >
                            {p.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={styles.wheelMenuSection}>
                    <div className={styles.wheelSliderHead}>
                      <span>盘径 / Diameter</span>
                      <strong>{wheelConfig.diameterMm} mm</strong>
                    </div>
                    <input
                      type="range"
                      className={styles.wheelRange}
                      min={260}
                      max={360}
                      step={5}
                      value={wheelConfig.diameterMm}
                      onChange={(e) =>
                        setWheelConfig((prev) => ({
                          ...prev,
                          diameterMm: Number(e.target.value),
                        }))
                      }
                    />
                  </div>

                  <div className={styles.wheelMenuSection}>
                    <div className={styles.wheelSliderHead}>
                      <span>凹度 / Dish Offset</span>
                      <strong>{wheelConfig.dishMm} mm</strong>
                    </div>
                    <div className={styles.wheelChipRow}>
                      {WHEEL_DISH_PRESETS.map((dp) => (
                        <button
                          key={dp.id}
                          type="button"
                          className={`${styles.wheelChip}${wheelConfig.dishMm === dp.mm ? ` ${styles.wheelChipActive}` : ''}`}
                          onClick={() =>
                            setWheelConfig((prev) => ({ ...prev, dishMm: dp.mm }))
                          }
                        >
                          {dp.label} {dp.mm}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      className={styles.wheelRange}
                      min={0}
                      max={95}
                      step={5}
                      value={wheelConfig.dishMm}
                      onChange={(e) =>
                        setWheelConfig((prev) => ({
                          ...prev,
                          dishMm: Number(e.target.value),
                        }))
                      }
                    />
                  </div>

                  <div className={styles.wheelMenuSection}>
                    <div className={styles.wheelSliderHead}>
                      <span>品牌 Hub / Spacer</span>
                      <strong>{wheelConfig.hubOffsetMm} mm</strong>
                    </div>
                    <select
                      className={styles.wheelHubSelect}
                      value={
                        WHEEL_HUB_OFFSET_PRESETS.find((h) => h.mm === wheelConfig.hubOffsetMm)
                          ?.id ?? 'custom'
                      }
                      onChange={(e) => {
                        const hp = WHEEL_HUB_OFFSET_PRESETS.find(
                          (h) => h.id === e.target.value,
                        );
                        if (hp) {
                          setWheelConfig((prev) => ({ ...prev, hubOffsetMm: hp.mm }));
                        }
                      }}
                    >
                      {WHEEL_HUB_OFFSET_PRESETS.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.label}
                        </option>
                      ))}
                      {!WHEEL_HUB_OFFSET_PRESETS.some(
                        (h) => h.mm === wheelConfig.hubOffsetMm,
                      ) && <option value="custom">自定义 ({wheelConfig.hubOffsetMm}mm)</option>}
                    </select>
                    <input
                      type="range"
                      className={styles.wheelRange}
                      min={0}
                      max={120}
                      step={5}
                      value={wheelConfig.hubOffsetMm}
                      onChange={(e) =>
                        setWheelConfig((prev) => ({
                          ...prev,
                          hubOffsetMm: Number(e.target.value),
                        }))
                      }
                    />
                  </div>

                  <div className={styles.wheelSummaryFoot}>
                    总偏置 {totalWheelOffsetMm} mm · {t('wheelbaseTail')}{' '}
                    {activeWbTailCm.toFixed(1)} cm
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Top-right utility toggles */}
        <div className={styles.actionBar}>
          {cameraPreset !== 'driver' && (
            <>
              <button
                type="button"
                className={`${styles.pillBtn}${showFootprint ? ` ${styles.pillBtnActive}` : ''}`}
                onClick={() => setShowFootprint((v) => !v)}
              >
                {t('footprintBtn')}
              </button>
              <button
                type="button"
                className={`${styles.pillBtn}${showFovLines ? ` ${styles.pillBtnActive}` : ''}`}
                onClick={() => setShowFovLines((v) => !v)}
              >
                {t('fovLines')}
              </button>
            </>
          )}
          <button
            type="button"
            className={styles.pillBtn}
            onClick={() => setIsPlaying((v) => !v)}
            title={isPlaying ? t('pauseRace') : t('playRace')}
          >
            {isPlaying ? '⏸' : '▶'}
          </button>
        </div>

        {/* Bottom-left live monitor specs HUD */}
        <div className={styles.hudBadge}>
          <div className={styles.hudRow}>
            <span className={styles.hudAccentRed}>hFOV {Math.round(params.hFovDeg)}°</span>
            <span className={styles.hudSep}>·</span>
            <span className={styles.hudAccentBlue}>vFOV {Math.round(params.vFovDeg)}°</span>
            <span className={styles.hudSep}>·</span>
            <span>{params.distanceToScreen} cm</span>
          </div>
          <div className={styles.hudSub}>
            {params.screenSize}&quot; {params.aspectRatioA}:{params.aspectRatioB}{' '}
            {params.curvature > 0 ? `${params.curvature}0R` : t('flat')}
            {params.isTripleMonitor ? ` ×3 (${params.tripleMonitorAngle}°)` : ''}
            {' · '}
            {t('ppd')} {params.ppd.toFixed(1)}
            {params.monitorHeightOffset !== 0
              ? ` · ${params.monitorHeightOffset > 0 ? '+' : ''}${params.monitorHeightOffset}cm / ${t('tiltShort')} ${params.recommendedTiltDeg.toFixed(1)}°`
              : ''}
            {savedCustomRig && useCustomRig && customRigDesign
              ? ` · ${customRigDesign.profileSeries} ${customRigDesign.frameLengthMm}×${customRigDesign.frameOuterWidthMm}`
              : ''}
          </div>
        </div>

        {/* Bottom-right: Driver POV VR FOV panel OR live rotatable Floor Footprint panel OR Orbit hint */}
        {cameraPreset === 'driver' ? (
          <div
            className={styles.vrFovPanel}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className={styles.vrFovHeader}>
              <span>{t('driverViewHfov')}</span>
              <span className={styles.vrFovValue}>
                {driverHFov}°{matchedVrPreset ? ` · ${matchedVrPreset.fullName}` : ''}
              </span>
            </div>
            <input
              type="range"
              className={styles.vrFovSlider}
              min={MIN_DRIVER_HFOV}
              max={MAX_DRIVER_HFOV}
              step={1}
              value={driverHFov}
              aria-label={t('driverViewHfov')}
              onChange={(e) => setDriverHFov(Number(e.target.value))}
            />
            <div className={styles.vrPresetRow}>
              {VR_FOV_PRESETS.map((preset) => {
                const isActive = driverHFov === preset.hFov;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`${styles.vrPresetBtn}${isActive ? ` ${styles.vrPresetBtnActive}` : ''}`}
                    onClick={() => setDriverHFov(preset.hFov)}
                    title={`${preset.fullName} (${preset.hFov}° hFOV)`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : showFootprint && footprintState && (cameraPreset === 'orbit' || cameraPreset === 'top') ? (
          <div
            className={styles.vrFovPanel}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className={styles.vrFovHeader}>
              <span>
                {t('footprintBtn')} · {footprintAngleDeg}°
              </span>
              <span
                className={styles.vrFovValue}
                style={{
                  color:
                    footprintAngleDeg === 0 || footprintAngleDeg === 90
                      ? '#1d4ed8'
                      : footprintState.savingVsStraightPct >= 0.5
                        ? '#047857'
                        : '#b45309',
                }}
              >
                {Math.round(footprintState.current.widthM * 100)}×
                {Math.round(footprintState.current.depthM * 100)}cm ·{' '}
                {footprintState.current.areaSqM.toFixed(2)}㎡
                {footprintAngleDeg > 0 &&
                  footprintAngleDeg < 90 &&
                  Math.abs(Math.round(footprintState.savingVsStraightPct)) > 0 &&
                  (footprintState.savingVsStraightPct >= 0.5
                    ? ` (-${Math.round(footprintState.savingVsStraightPct)}%)`
                    : ` (+${Math.abs(Math.round(footprintState.savingVsStraightPct))}%)`)}
              </span>
            </div>
            <input
              type="range"
              className={styles.vrFovSlider}
              min={0}
              max={90}
              step={1}
              value={footprintAngleDeg}
              aria-label={t('footprintBtn')}
              onChange={(e) => setFootprintAngleDeg(Number(e.target.value))}
            />
            <div className={styles.vrPresetRow}>
              <button
                type="button"
                className={`${styles.vrPresetBtn}${footprintAngleDeg === 0 ? ` ${styles.vrPresetBtnActive}` : ''}`}
                onClick={() => setFootprintAngleDeg(0)}
              >
                0° {t('footprintStraight')}
              </button>
              <button
                type="button"
                className={`${styles.vrPresetBtn}${footprintAngleDeg === 45 ? ` ${styles.vrPresetBtnActive}` : ''}`}
                onClick={() => setFootprintAngleDeg(45)}
              >
                45°
              </button>
              <button
                type="button"
                className={`${styles.vrPresetBtn}${
                  footprintAngleDeg === Math.round(footprintState.optimal.angleDeg)
                    ? ` ${styles.vrPresetBtnActive}`
                    : ''
                }`}
                onClick={() =>
                  setFootprintAngleDeg(Math.round(footprintState.optimal.angleDeg))
                }
              >
                {t('footprintMin')} {Math.round(footprintState.optimal.angleDeg)}° (
                {footprintState.optimal.areaSqM.toFixed(2)}㎡)
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.hintBadge}>{t('dragToOrbit')}</div>
        )}
      </div>
    );
  },
);
