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
import { Fov3DParams } from './geometry';
import { CarType, createRacingGameWorld, RacingGameWorld } from './racingScene';
import { RigPosture, getRigPostureSpec } from './rigs';
import { createRoomScene, RoomSceneController } from './roomScene';
import {
  DEFAULT_WHEELBASE_ID,
  WHEELBASE_SPECS,
  WheelbaseId,
  computeWheelbaseTailDistanceCm,
  getWheelbaseSpec,
} from './wheelbases';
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
    const [wbMenuOpen, setWbMenuOpen] = useState<boolean>(false);
    const [showFovLines, setShowFovLines] = useState<boolean>(true);
    const [isPlaying, setIsPlaying] = useState<boolean>(true);
    const [driverHFov, setDriverHFov] = useState<number>(DEFAULT_DRIVER_HFOV);
    const [wheelbaseColliding, setWheelbaseColliding] = useState<boolean>(false);
    const wbDropdownRef = useRef<HTMLDivElement>(null);
    const wbMenuRef = useRef<HTMLDivElement>(null);
    const wbScrollTopRef = useRef<number>(0);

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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.className = styles.webglCanvas;
      renderer.domElement.id = 'fov-preview-3d';

      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      // Offscreen cubemap render target for sharp 1:1 racing cockpit projection
      const cubeRenderTarget = new THREE.WebGLCubeRenderTarget(768, {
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

      // Apply persisted car, rig posture, wheelbase, and monitors before the first frame
      gameWorld.setCarType(carType);
      roomCtrl.updateRigPosture(rigPosture);
      roomCtrl.updateWheelbase(wheelbaseId);
      const initialBounds = roomCtrl.updateMonitors(paramsRef.current);
      setWheelbaseColliding(initialBounds.wheelbaseColliding);
      boundsRef.current = {
        center: initialBounds.boundingCenter,
        radius: initialBounds.boundingRadius,
      };
      applyCameraPreset(cameraPresetRef.current);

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
          }
        });
      });
      resizeObserver.observe(container);

      // Render loop
      let rafId = 0;
      let lastTime = performance.now();
      cubeNeedsRefreshRef.current = true;

      const animate = (now: number) => {
        rafId = window.requestAnimationFrame(animate);
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        controls.update();

        // Update racing game world & render cubemap when playing or on car switch / initial frame
        if (isPlayingRef.current || cubeNeedsRefreshRef.current) {
          gameWorld.update(dt, isPlayingRef.current);
          const prevShadow = renderer.shadowMap.enabled;
          const prevTone = renderer.toneMapping;
          renderer.shadowMap.enabled = false;
          renderer.toneMapping = THREE.NoToneMapping;
          gameWorld.cubeCamera.update(renderer, gameWorld.scene);
          renderer.shadowMap.enabled = prevShadow;
          renderer.toneMapping = prevTone;
          cubeNeedsRefreshRef.current = false;
        }

        renderer.render(roomCtrl.scene, camera);
      };

      rafId = window.requestAnimationFrame(animate);

      return () => {
        window.cancelAnimationFrame(rafId);
        if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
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

    // Rebuild 3D monitors & FOV sightlines whenever calculator parameters change
    useEffect(() => {
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      const b = roomCtrl.updateMonitors(params);
      setWheelbaseColliding(b.wheelbaseColliding);
      boundsRef.current = {
        center: b.boundingCenter,
        radius: b.boundingRadius,
      };
      roomCtrl.fovLinesGroup.visible =
        cameraPresetRef.current !== 'driver' && showFovLinesRef.current;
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
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cameraPreset]);

    // Live-update Driver POV horizontal FOV when slider or wheel changes
    useEffect(() => {
      const camera = cameraRef.current;
      if (!camera || cameraPreset !== 'driver') return;
      camera.fov = hFovToVFov(driverHFov, camera.aspect);
      camera.updateProjectionMatrix();
    }, [driverHFov, cameraPreset]);

    // Sync car interior selection (Rally / GT3 / Formula) & persist locally (not in URL)
    useEffect(() => {
      writeStoredValue(STORAGE_KEY_CAR, carType);
      const gameWorld = gameWorldRef.current;
      if (!gameWorld) return;
      gameWorld.setCarType(carType);
      cubeNeedsRefreshRef.current = true;
    }, [carType]);

    // Sync selected physical wheelbase model & adaptive wheel deck & persist locally (not in URL)
    useEffect(() => {
      writeStoredValue(STORAGE_KEY_WHEELBASE, wheelbaseId);
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      setWheelbaseColliding(roomCtrl.updateWheelbase(wheelbaseId));
    }, [wheelbaseId]);

    // Sync selected rig seating posture (Rally / GT3 / Formula)
    useEffect(() => {
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      const b = roomCtrl.updateRigPosture(rigPosture);
      if (b) {
        setWheelbaseColliding(b.wheelbaseColliding);
        boundsRef.current = {
          center: b.boundingCenter,
          radius: b.boundingRadius,
        };
      }
      // Keep Driver POV camera locked to the new seated eye height
      if (cameraPresetRef.current === 'driver') {
        applyCameraPreset('driver');
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rigPosture]);

    // Close wheelbase dropdown when clicking outside
    useEffect(() => {
      if (!wbMenuOpen) return;
      const onPointerDown = (e: PointerEvent) => {
        if (wbDropdownRef.current && !wbDropdownRef.current.contains(e.target as Node)) {
          setWbMenuOpen(false);
        }
      };
      window.addEventListener('pointerdown', onPointerDown);
      return () => window.removeEventListener('pointerdown', onPointerDown);
    }, [wbMenuOpen]);

    // Preserve wheelbase dropdown scroll position across open/close cycles
    useLayoutEffect(() => {
      if (!wbMenuOpen || !wbMenuRef.current) return;
      wbMenuRef.current.scrollTop = wbScrollTopRef.current;
    }, [wbMenuOpen]);

    // Sync FOV sightlines toggle
    useEffect(() => {
      const roomCtrl = roomCtrlRef.current;
      if (!roomCtrl) return;
      roomCtrl.fovLinesGroup.visible =
        cameraPreset !== 'driver' && showFovLines;
    }, [showFovLines, cameraPreset]);

    const matchedVrPreset = VR_FOV_PRESETS.find((p) => p.hFov === driverHFov);
    const activeRigSpec = getRigPostureSpec(rigPosture);
    const activeWheelbase = getWheelbaseSpec(wheelbaseId);
    const activeWbTailCm = computeWheelbaseTailDistanceCm(
      activeWheelbase,
      activeRigSpec.wheelTiltRad,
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

          {/* Row 3: Wheelbase device dropdown */}
          <div className={styles.deviceBar}>
            <div
              ref={wbDropdownRef}
              className={styles.wbDropdown}
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className={`${styles.pillBtn} ${styles.wbTriggerBtn}${wbMenuOpen ? ` ${styles.wbTriggerBtnOpen}` : ''}${wheelbaseColliding ? ` ${styles.wbTriggerBtnWarn}` : ''}`}
                onClick={() => setWbMenuOpen((open) => !open)}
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
          </div>
        </div>

        {/* Top-right utility toggles */}
        <div className={styles.actionBar}>
          {cameraPreset !== 'driver' && (
            <button
              type="button"
              className={`${styles.pillBtn}${showFovLines ? ` ${styles.pillBtnActive}` : ''}`}
              onClick={() => setShowFovLines((v) => !v)}
            >
              {t('fovLines')}
            </button>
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
          </div>
        </div>

        {/* Bottom-right: Driver POV hFOV & VR headset slider OR Orbit hint */}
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
        ) : (
          <div className={styles.hintBadge}>{t('dragToOrbit')}</div>
        )}
      </div>
    );
  },
);
