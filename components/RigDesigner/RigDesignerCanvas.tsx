import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  FloorFootprintState,
  FootprintHullData,
  buildSingleFloorFootprintOverlay,
  computeFloorFootprintHull,
  disposeFloorFootprintGroup,
  evaluateFootprintAtAngle,
} from '../Fov3D/footprint';
import {
  GizmoDragDescriptor,
  GizmoTargetKey,
  MonitorGizmoContext,
  PART_DISPLAY_INFO,
  SelectablePartId,
  buildPartGizmoGroup,
  setGizmoHoverState,
} from './gizmo';
import {
  buildRigMonitorAssembly,
  createInterferenceWarningMaterial,
  detectAndHighlightMonitorInterference,
} from './monitorBuilder';
import { buildParametricRigSceneParts, disposeThreeGroup } from './rigBuilder';
import {
  InspectionFocusTarget,
  MonitorInterferenceReport,
  ProfileFinish,
  RigCameraPreset,
  RigMonitorConfig,
  RigMotionSim,
  RigPartOverrides,
  SolvedRigGeometry,
} from './types';
import styles from './RigDesignerCanvas.module.css';

export interface RigDesignerCanvasHandle {
  exportImage: () => string | null;
  focusIssue: (preset: RigCameraPreset, focusTarget: InspectionFocusTarget) => void;
}

interface RigDesignerCanvasProps {
  design: SolvedRigGeometry;
  profileFinish: ProfileFinish;
  monitorConfig: RigMonitorConfig;
  motionSim: RigMotionSim;
  onChangeProfileFinish: (finish: ProfileFinish) => void;
  onUpdateMonitor: (patch: Partial<RigMonitorConfig>) => void;
  onUpdateMotionSim: (patch: Partial<RigMotionSim>) => void;
  onInterferenceChange?: (report: MonitorInterferenceReport) => void;
  onUpdateOverride: <K extends keyof RigPartOverrides>(
    key: K,
    value: RigPartOverrides[K],
  ) => void;
}

function getTargetValue(
  design: SolvedRigGeometry,
  monitor: RigMonitorConfig,
  key: GizmoTargetKey,
): number {
  switch (key) {
    case 'monitorDistanceCm':
      return monitor.distanceToScreenCm;
    case 'monitorHeightOffsetCm':
      return monitor.heightOffsetCm;
    case 'frameLengthMm':
      return design.frameLengthMm;
    case 'frameInnerWidthMm':
      return design.frameInnerWidthMm;
    case 'wheelUprightHeightMm':
      return design.wheelUprightHeightMm;
    case 'wheelUprightZMm':
      return design.wheelUprightZMm;
    case 'wheelDeckHeightMm':
      return design.wheelDeckHeightMm;
    case 'wheelbaseTiltDeg':
      return design.wheelbaseTiltDeg;
    case 'pedalUprightHeightMm':
      return design.pedalUprightHeightMm;
    case 'pedalOffsetZMm':
      return design.pedalOffsetZMm;
    case 'pedalTiltDeg':
      return design.pedalTiltDeg;
    case 'seatRailHeightMm':
      return design.seatCushionSurfaceYMm;
    case 'seatOffsetZMm':
      return design.seatOffsetZMm;
  }
}

function getTargetBounds(
  design: SolvedRigGeometry,
  key: GizmoTargetKey,
): [number, number] {
  if (key === 'monitorDistanceCm') return [40, 120];
  if (key === 'monitorHeightOffsetCm') return [-20, 30];
  return design.bounds[key];
}

function isNonInteractive(obj: THREE.Object3D | null): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.nonInteractive) return true;
    cur = cur.parent;
  }
  return false;
}

function findPartIdFromHits(hits: THREE.Intersection[]): SelectablePartId | null {
  for (const hit of hits) {
    if (isNonInteractive(hit.object)) continue;
    let cur: THREE.Object3D | null = hit.object;
    while (cur) {
      if (cur.userData?.partId) {
        return cur.userData.partId as SelectablePartId;
      }
      cur = cur.parent;
    }
    return null;
  }
  return null;
}

function findGizmoDescriptor(obj: THREE.Object3D | null): GizmoDragDescriptor | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.gizmo) {
      return cur.userData.gizmo as GizmoDragDescriptor;
    }
    cur = cur.parent;
  }
  return null;
}

function buildStudioEnvironment(): THREE.Group {
  const env = new THREE.Group();

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.14,
    roughness: 0.9,
    metalness: 0,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  env.add(floor);

  const grid = new THREE.GridHelper(10, 40, 0xd8e0ea, 0xedf1f6);
  grid.position.y = 0.0015;
  env.add(grid);

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 0.3,
    roughness: 0.96,
    side: THREE.BackSide,
  });
  const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });
  const box = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.2, 8.5), [
    wallMat,
    wallMat,
    wallMat,
    hiddenMat,
    wallMat,
    wallMat,
  ]);
  box.position.set(0, 2.1, 0);
  env.add(box);

  return env;
}

interface ActiveGizmoDrag {
  desc: GizmoDragDescriptor;
  dragPlane: THREE.Plane;
  startHitPoint: THREE.Vector3;
  startValue: number;
  lastEmittedValue: number;
  pointerId: number;
}

export const RigDesignerCanvas = forwardRef<RigDesignerCanvasHandle, RigDesignerCanvasProps>(
  function RigDesignerCanvas(
    {
      design,
      profileFinish,
      monitorConfig,
      motionSim,
      onChangeProfileFinish,
      onUpdateMonitor,
      onUpdateMotionSim,
      onInterferenceChange,
      onUpdateOverride,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [cameraPreset, setCameraPreset] = useState<RigCameraPreset>('orbit');
    const [showDriver, setShowDriver] = useState<boolean>(true);
    const [showDimensions, setShowDimensions] = useState<boolean>(true);
    const [showFootprint, setShowFootprint] = useState<boolean>(true);
    const [footprintAngleDeg, setFootprintAngleDeg] = useState<number>(0);
    const [footprintState, setFootprintState] = useState<FloorFootprintState | null>(null);
    const [selectedPart, setSelectedPart] = useState<SelectablePartId | null>(null);
    const [interference, setInterference] = useState<MonitorInterferenceReport>({
      hasCollision: false,
      collidingZones: [],
      collidingLabels: [],
      collidingPanels: [],
      minClearanceMm: null,
    });
    const [dragReadout, setDragReadout] = useState<{
      label: string;
      value: number;
      unit: string;
    } | null>(null);

    const designRef = useRef(design);
    designRef.current = design;
    const monitorConfigRef = useRef(monitorConfig);
    monitorConfigRef.current = monitorConfig;
    const onUpdateOverrideRef = useRef(onUpdateOverride);
    onUpdateOverrideRef.current = onUpdateOverride;
    const onUpdateMonitorRef = useRef(onUpdateMonitor);
    onUpdateMonitorRef.current = onUpdateMonitor;
    const onInterferenceChangeRef = useRef(onInterferenceChange);
    onInterferenceChangeRef.current = onInterferenceChange;
    const cameraPresetRef = useRef(cameraPreset);
    cameraPresetRef.current = cameraPreset;
    const showDriverRef = useRef(showDriver);
    showDriverRef.current = showDriver;
    const showDimensionsRef = useRef(showDimensions);
    showDimensionsRef.current = showDimensions;
    const showFootprintRef = useRef(showFootprint);
    showFootprintRef.current = showFootprint;
    const footprintAngleRef = useRef(footprintAngleDeg);
    footprintAngleRef.current = footprintAngleDeg;
    const footprintHullRef = useRef<FootprintHullData | null>(null);

    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);

    const rigSlotRef = useRef<THREE.Group | null>(null);
    const driverSlotRef = useRef<THREE.Group | null>(null);
    const monitorSlotRef = useRef<THREE.Group | null>(null);
    const sideDimSlotRef = useRef<THREE.Group | null>(null);
    const topDimSlotRef = useRef<THREE.Group | null>(null);
    const footprintSlotRef = useRef<THREE.Group | null>(null);
    const gizmoSlotRef = useRef<THREE.Group | null>(null);
    const warningMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

    const activeDragRef = useRef<ActiveGizmoDrag | null>(null);
    const hoveredGizmoKeyRef = useRef<GizmoTargetKey | null>(null);
    const requestRenderRef = useRef<() => void>(() => {});
    const lastRebuildTimeRef = useRef<number>(0);
    const rebuildTimerRef = useRef<number | null>(null);

    const syncVisibility = () => {
      if (driverSlotRef.current) {
        driverSlotRef.current.visible = showDriverRef.current;
      }
      if (sideDimSlotRef.current) {
        sideDimSlotRef.current.visible =
          showDimensionsRef.current && cameraPresetRef.current === 'side';
      }
      if (topDimSlotRef.current) {
        topDimSlotRef.current.visible =
          showDimensionsRef.current && cameraPresetRef.current === 'top';
      }
      if (footprintSlotRef.current) {
        footprintSlotRef.current.visible =
          showFootprintRef.current && cameraPresetRef.current !== 'side';
      }
      requestRenderRef.current();
    };

    const applyCameraPreset = (preset: RigCameraPreset) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;

      const portraitZoom =
        camera.aspect < 1 ? Math.min(1.42, 1.06 / Math.max(camera.aspect, 0.5)) : 1;

      if (preset === 'orbit') {
        camera.position.set(1.55 * portraitZoom, 1.25, 1.48 * portraitZoom);
        controls.target.set(0, 0.48, 0);
      } else if (preset === 'front') {
        camera.position.set(1.38 * portraitZoom, 1.15, -1.52 * portraitZoom);
        controls.target.set(0, 0.46, 0);
      } else if (preset === 'side') {
        camera.position.set(2.55 * portraitZoom, 0.62, -0.02);
        controls.target.set(0, 0.52, -0.02);
      } else if (preset === 'top') {
        camera.position.set(0, 2.75 * portraitZoom, 0.04);
        controls.target.set(0, 0.35, -0.02);
      }
      controls.update();
      syncVisibility();
    };

    const customFocusPendingRef = useRef<InspectionFocusTarget | null>(null);

    const applyInspectionFocus = (focusTarget: InspectionFocusTarget) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      const d = designRef.current;
      const MM = 0.001;
      const halfLenM = (d.frameLengthMm * 0.5) * MM;
      const toWZ = (zMm: number) => halfLenM - zMm * MM;

      if (focusTarget === 'steering-belly') {
        const bellyY = d.joints.bellyCenter.y * MM;
        const bellyZ = toWZ(d.joints.bellyCenter.z);
        camera.position.set(1.05, bellyY + 0.34, bellyZ + 0.72);
        controls.target.set(0, bellyY + 0.04, bellyZ - 0.08);
      } else if (focusTarget === 'steering-reach') {
        const rimY = d.wheelRimCenterYMm * MM;
        const rimZ = toWZ(d.wheelRimCenterZMm);
        camera.position.set(1.68, rimY + 0.06, rimZ + 0.14);
        controls.target.set(0, rimY, rimZ + 0.12);
      } else if (focusTarget === 'thigh-seat') {
        const seatFrontZ = toWZ(d.seatCenterZMm + 250);
        const seatY = d.seatBaseYMm * MM + 0.22;
        camera.position.set(1.52, seatY + 0.18, seatFrontZ + 0.26);
        controls.target.set(0, seatY, seatFrontZ);
      } else if (focusTarget === 'pedal-ankle' || focusTarget === 'pedal-reach') {
        const pedalZ = toWZ(d.pedalOffsetZMm);
        const pedalY = d.pedalDeckYMm * MM + 0.18;
        camera.position.set(1.62, pedalY + 0.12, pedalZ + 0.24);
        controls.target.set(0, pedalY, pedalZ + 0.16);
      } else if (focusTarget === 'knee-deck') {
        const deckZ = toWZ(d.wheelUprightZMm);
        const deckY = d.wheelDeckHeightMm * MM - 0.06;
        camera.position.set(1.58, deckY + 0.06, deckZ + 0.12);
        controls.target.set(0, deckY, deckZ + 0.08);
      } else if (focusTarget === 'monitor') {
        const rimY = d.wheelRimCenterYMm * MM + 0.08;
        const rimZ = toWZ(d.wheelRimCenterZMm);
        camera.position.set(1.65, rimY + 0.16, rimZ + 0.55);
        controls.target.set(0, rimY, rimZ - 0.18);
      }
      controls.update();
      syncVisibility();
    };

    useImperativeHandle(ref, () => ({
      exportImage: () => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) return null;
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/jpeg', 0.92);
      },
      focusIssue: (preset: RigCameraPreset, focusTarget: InspectionFocusTarget) => {
        customFocusPendingRef.current = focusTarget;
        cameraPresetRef.current = preset;
        setCameraPreset(preset);
        applyInspectionFocus(focusTarget);
      },
    }));

    // Initialize Three.js studio scene + direct raycast selection & gizmo dragging
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const width = container.clientWidth || 640;
      const height = container.clientHeight || 480;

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
      renderer.toneMappingExposure = 1.06;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.className = styles.webglCanvas;
      renderer.domElement.id = 'rig-designer-3d';

      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xffffff);
      sceneRef.current = scene;

      const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf1f5f9, 1.45);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
      keyLight.position.set(2.8, 4.6, 2.6);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -3.2;
      keyLight.shadow.camera.right = 3.2;
      keyLight.shadow.camera.top = 3.2;
      keyLight.shadow.camera.bottom = -3.2;
      keyLight.shadow.bias = -0.0005;
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xf8fbff, 0.72);
      fillLight.position.set(-3.0, 2.5, -2.0);
      scene.add(fillLight);

      const envGroup = buildStudioEnvironment();
      scene.add(envGroup);

      const rigSlot = new THREE.Group();
      const driverSlot = new THREE.Group();
      const monitorSlot = new THREE.Group();
      const sideDimSlot = new THREE.Group();
      const topDimSlot = new THREE.Group();
      const footprintSlot = new THREE.Group();
      const gizmoSlot = new THREE.Group();
      scene.add(rigSlot, driverSlot, monitorSlot, sideDimSlot, topDimSlot, footprintSlot, gizmoSlot);

      const warningMat = createInterferenceWarningMaterial();
      warningMatRef.current = warningMat;

      rigSlotRef.current = rigSlot;
      driverSlotRef.current = driverSlot;
      monitorSlotRef.current = monitorSlot;
      sideDimSlotRef.current = sideDimSlot;
      topDimSlotRef.current = topDimSlot;
      footprintSlotRef.current = footprintSlot;
      gizmoSlotRef.current = gizmoSlot;

      const camera = new THREE.PerspectiveCamera(44, width / height, 0.05, 40);
      cameraRef.current = camera;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.07;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.minDistance = 0.6;
      controls.maxDistance = 8.0;
      controlsRef.current = controls;

      applyCameraPreset(cameraPresetRef.current);

      // === Raycasting for Click-to-Select & Translucent Gizmo Dragging ===
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const tmpHit = new THREE.Vector3();
      const viewDir = new THREE.Vector3();
      let downPos: { x: number; y: number } | null = null;
      let downWasGizmo = false;

      const setRayFromEvent = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        ndc.x = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
        ndc.y = -((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        downPos = { x: e.clientX, y: e.clientY };
        downWasGizmo = false;

        setRayFromEvent(e);
        if (gizmoSlot.children.length > 0) {
          const hits = raycaster.intersectObjects(gizmoSlot.children, true);
          const hitDesc = hits.length > 0 ? findGizmoDescriptor(hits[0].object) : null;
          if (hitDesc) {
            downWasGizmo = true;
            // Construct camera-facing plane containing the drag axis
            camera.getWorldDirection(viewDir);
            const tangent = new THREE.Vector3().crossVectors(viewDir, hitDesc.worldAxis);
            if (tangent.lengthSq() < 1e-4) {
              tangent.set(1, 0, 0).cross(hitDesc.worldAxis);
            }
            const planeNormal = new THREE.Vector3()
              .crossVectors(hitDesc.worldAxis, tangent)
              .normalize();
            const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
              planeNormal,
              hitDesc.originWorld,
            );
            const startHitPoint = new THREE.Vector3();
            if (raycaster.ray.intersectPlane(dragPlane, startHitPoint)) {
              const startValue = getTargetValue(
                designRef.current,
                monitorConfigRef.current,
                hitDesc.overrideKey,
              );
              activeDragRef.current = {
                desc: hitDesc,
                dragPlane,
                startHitPoint,
                startValue,
                lastEmittedValue: startValue,
                pointerId: e.pointerId,
              };
              hoveredGizmoKeyRef.current = hitDesc.overrideKey;
              setGizmoHoverState(gizmoSlot, hitDesc.overrideKey);
              setDragReadout({
                label: hitDesc.label,
                value: Math.round(startValue),
                unit: hitDesc.unit,
              });
              controls.enabled = false;
              renderer.domElement.style.cursor = 'grabbing';
              try {
                renderer.domElement.setPointerCapture(e.pointerId);
              } catch {
                // Ignore synthetic pointer events without active pointerId
              }
              e.stopPropagation();
            }
          }
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        setRayFromEvent(e);

        const drag = activeDragRef.current;
        if (drag) {
          if (raycaster.ray.intersectPlane(drag.dragPlane, tmpHit)) {
            const deltaM = tmpHit.sub(drag.startHitPoint).dot(drag.desc.worldAxis);
            const rawVal = drag.startValue + deltaM * drag.desc.scalePerMeter;
            const snapped = Math.round(rawVal / drag.desc.step) * drag.desc.step;
            const [minB, maxB] = getTargetBounds(designRef.current, drag.desc.overrideKey);
            const clamped = Math.min(Math.max(snapped, minB), maxB);

            if (clamped !== drag.lastEmittedValue) {
              drag.lastEmittedValue = clamped;
              if (drag.desc.overrideKey === 'monitorDistanceCm') {
                onUpdateMonitorRef.current({ distanceToScreenCm: clamped });
              } else if (drag.desc.overrideKey === 'monitorHeightOffsetCm') {
                onUpdateMonitorRef.current({ heightOffsetCm: clamped });
              } else {
                onUpdateOverrideRef.current(drag.desc.overrideKey, clamped);
              }
              setDragReadout({
                label: drag.desc.label,
                value: Math.round(clamped),
                unit: drag.desc.unit,
              });
            }
          }
          return;
        }

        // Hover feedback when not dragging
        if (gizmoSlot.children.length > 0) {
          const gHits = raycaster.intersectObjects(gizmoSlot.children, true);
          const hitDesc = gHits.length > 0 ? findGizmoDescriptor(gHits[0].object) : null;
          if (hitDesc) {
            if (hoveredGizmoKeyRef.current !== hitDesc.overrideKey) {
              hoveredGizmoKeyRef.current = hitDesc.overrideKey;
              setGizmoHoverState(gizmoSlot, hitDesc.overrideKey);
              requestRenderRef.current();
            }
            renderer.domElement.style.cursor = 'grab';
            return;
          }
        }

        if (hoveredGizmoKeyRef.current !== null) {
          hoveredGizmoKeyRef.current = null;
          setGizmoHoverState(gizmoSlot, null);
          requestRenderRef.current();
        }

        const pickTargets = [...rigSlot.children, ...monitorSlot.children];
        const rigHits = raycaster.intersectObjects(pickTargets, true);
        const hoveredPart = findPartIdFromHits(rigHits);
        renderer.domElement.style.cursor = hoveredPart ? 'pointer' : 'grab';
      };

      const endDrag = (e: PointerEvent) => {
        const drag = activeDragRef.current;
        if (drag) {
          try {
            renderer.domElement.releasePointerCapture(drag.pointerId);
          } catch {
            // Ignore
          }
          activeDragRef.current = null;
          controls.enabled = true;
          setDragReadout(null);
          renderer.domElement.style.cursor = 'grab';
          downPos = null;
          downWasGizmo = false;
          return;
        }

        // Treat clean short click (not orbit drag) as part selection / deselection
        // Translucent side monitors have nonInteractive=true so clicks pass straight to rig parts behind them!
        if (downPos && !downWasGizmo && e.type === 'pointerup') {
          const distPx = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
          if (distPx < 6) {
            setRayFromEvent(e);
            const pickTargets = [...rigSlot.children, ...monitorSlot.children];
            const rigHits = raycaster.intersectObjects(pickTargets, true);
            const hitPart = findPartIdFromHits(rigHits);
            setSelectedPart(hitPart);
          }
        }
        downPos = null;
        downWasGizmo = false;
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setSelectedPart(null);
        }
      };

      const dom = renderer.domElement;
      dom.addEventListener('pointerdown', onPointerDown, true);
      dom.addEventListener('pointermove', onPointerMove);
      dom.addEventListener('pointerup', endDrag);
      dom.addEventListener('pointercancel', endDrag);
      window.addEventListener('keydown', onKeyDown);

      let rafId = 0;
      let dirty = true;
      let dampingFrames = 0;

      const renderFrame = () => {
        rafId = 0;
        const moved = controls.update();
        if (moved) {
          dampingFrames = 12;
        }
        renderer.render(scene, camera);
        dirty = false;
        if (moved || dampingFrames > 0) {
          if (dampingFrames > 0) dampingFrames -= 1;
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };

      const scheduleRender = () => {
        dirty = true;
        if (!rafId) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };
      requestRenderRef.current = scheduleRender;

      const onControlsChange = () => {
        dampingFrames = 12;
        scheduleRender();
      };
      controls.addEventListener('change', onControlsChange);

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
            if (isPortrait !== wasPortrait) {
              wasPortrait = isPortrait;
              applyCameraPreset(cameraPresetRef.current);
            } else {
              camera.updateProjectionMatrix();
            }
            scheduleRender();
          }
        });
      });
      resizeObserver.observe(container);

      scheduleRender();

      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
        if (rebuildTimerRef.current !== null) {
          window.clearTimeout(rebuildTimerRef.current);
          rebuildTimerRef.current = null;
        }
        controls.removeEventListener('change', onControlsChange);
        requestRenderRef.current = () => {};
        dom.removeEventListener('pointerdown', onPointerDown, true);
        dom.removeEventListener('pointermove', onPointerMove);
        dom.removeEventListener('pointerup', endDrag);
        dom.removeEventListener('pointercancel', endDrag);
        window.removeEventListener('keydown', onKeyDown);
        resizeObserver.disconnect();
        controls.dispose();
        disposeThreeGroup(rigSlot, new Set([warningMat]));
        disposeThreeGroup(driverSlot);
        disposeThreeGroup(monitorSlot);
        disposeThreeGroup(sideDimSlot);
        disposeThreeGroup(topDimSlot);
        disposeFloorFootprintGroup(footprintSlot);
        disposeThreeGroup(gizmoSlot);
        disposeThreeGroup(envGroup);
        warningMat.dispose();
        warningMatRef.current = null;
        renderer.dispose();
        if (dom.parentNode === container) {
          container.removeChild(dom);
        }
        rendererRef.current = null;
        sceneRef.current = null;
        cameraRef.current = null;
        controlsRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Clear monitor selection if monitors are hidden
    useEffect(() => {
      if (!monitorConfig.visible && selectedPart === 'monitor') {
        setSelectedPart(null);
      }
    }, [monitorConfig.visible, selectedPart]);

    // Rebuild 3D rig, sculpted seat, driver mannequin, reference monitor(s), interference check & gizmo arrows
    // Coalesced at ~22 Hz (45 ms) during rapid slider drags with immediate leading + trailing flush
    // so sliders remain butter-smooth while 3D geometry updates cleanly.
    useEffect(() => {
      const performRebuild = () => {
        lastRebuildTimeRef.current = performance.now();
        const rigSlot = rigSlotRef.current;
        const driverSlot = driverSlotRef.current;
        const monitorSlot = monitorSlotRef.current;
        const sideDimSlot = sideDimSlotRef.current;
        const topDimSlot = topDimSlotRef.current;
        const footprintSlot = footprintSlotRef.current;
        const gizmoSlot = gizmoSlotRef.current;
        const warningMat = warningMatRef.current;
        const renderer = rendererRef.current;
        if (
          !rigSlot ||
          !driverSlot ||
          !monitorSlot ||
          !sideDimSlot ||
          !topDimSlot ||
          !footprintSlot ||
          !gizmoSlot ||
          !warningMat
        ) {
          return;
        }

        const keepWarning = new Set<THREE.Material>([warningMat]);
        disposeThreeGroup(rigSlot, keepWarning);
        disposeThreeGroup(driverSlot);
        disposeThreeGroup(monitorSlot);
        disposeThreeGroup(sideDimSlot);
        disposeThreeGroup(topDimSlot);
        disposeFloorFootprintGroup(footprintSlot);
        disposeThreeGroup(gizmoSlot);

        const built = buildParametricRigSceneParts(
          design,
          profileFinish,
          selectedPart === 'monitor' ? null : selectedPart,
        );
        rigSlot.add(built.rigGroup);
        driverSlot.add(built.driverGroup);
        sideDimSlot.add(built.sideDimGroup);
        topDimSlot.add(built.topDimGroup);

        let monitorCtx: MonitorGizmoContext | null = null;
        let report: MonitorInterferenceReport = {
          hasCollision: false,
          collidingZones: [],
          collidingLabels: [],
          collidingPanels: [],
          minClearanceMm: null,
        };

        if (monitorConfig.visible) {
          const builtMonitors = buildRigMonitorAssembly(design, monitorConfig);
          monitorSlot.add(builtMonitors.group);
          sideDimSlot.add(builtMonitors.sideDimGroup);
          monitorCtx = {
            centerWorld: builtMonitors.centerWorld,
            chordWidthM: builtMonitors.dims.chordWidth,
            heightM: builtMonitors.dims.height,
          };
          report = detectAndHighlightMonitorInterference(
            rigSlot,
            builtMonitors.panels,
            warningMat,
          );
        }

        setInterference(report);
        onInterferenceChangeRef.current?.(report);

        // Cache 2D XZ convex hull for instant live angle rotation (< 0.05 ms per slider tick)
        const hullData = computeFloorFootprintHull(
          monitorConfig.visible ? [rigSlot, monitorSlot] : [rigSlot],
        );
        footprintHullRef.current = hullData;
        if (hullData) {
          const nextState = evaluateFootprintAtAngle(hullData, footprintAngleRef.current);
          setFootprintState(nextState);
          footprintSlot.add(buildSingleFloorFootprintOverlay(nextState));
        } else {
          setFootprintState(null);
        }

        if (selectedPart) {
          const gizmo = buildPartGizmoGroup(selectedPart, design, monitorCtx);
          gizmoSlot.add(gizmo);
          if (hoveredGizmoKeyRef.current) {
            setGizmoHoverState(gizmoSlot, hoveredGizmoKeyRef.current);
          }
        }

        if (renderer) {
          renderer.shadowMap.needsUpdate = true;
        }
        syncVisibility();
      };

      const THROTTLE_MS = 45;
      const elapsed = performance.now() - lastRebuildTimeRef.current;
      if (rebuildTimerRef.current !== null) {
        window.clearTimeout(rebuildTimerRef.current);
        rebuildTimerRef.current = null;
      }

      if (elapsed >= THROTTLE_MS) {
        performRebuild();
      } else {
        rebuildTimerRef.current = window.setTimeout(() => {
          rebuildTimerRef.current = null;
          performRebuild();
        }, THROTTLE_MS - elapsed);
      }

      return () => {
        if (rebuildTimerRef.current !== null) {
          window.clearTimeout(rebuildTimerRef.current);
          rebuildTimerRef.current = null;
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [design, profileFinish, monitorConfig, selectedPart]);

    useEffect(() => {
      if (customFocusPendingRef.current) {
        const target = customFocusPendingRef.current;
        customFocusPendingRef.current = null;
        applyInspectionFocus(target);
        return;
      }
      applyCameraPreset(cameraPreset);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cameraPreset]);

    useEffect(() => {
      syncVisibility();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showDriver, showDimensions, showFootprint]);

    // Live-rotate floor footprint box using cached 2D hull (zero 3D rig rebuild!)
    useEffect(() => {
      const footprintSlot = footprintSlotRef.current;
      const hullData = footprintHullRef.current;
      if (!footprintSlot || !hullData) return;
      disposeFloorFootprintGroup(footprintSlot);
      const nextState = evaluateFootprintAtAngle(hullData, footprintAngleDeg);
      setFootprintState(nextState);
      footprintSlot.add(buildSingleFloorFootprintOverlay(nextState));
      requestRenderRef.current();
    }, [footprintAngleDeg]);

    const { ergonomics } = design;
    const statusClass = (s: 'optimal' | 'warning' | 'out') =>
      s === 'optimal' ? styles.statusOk : s === 'warning' ? styles.statusWarn : styles.statusBad;

    return (
      <div className={styles.wrapper}>
        <div ref={containerRef} className={styles.canvasHost} />

        {/* Top-left camera view presets + quick steering & pedal motion simulation triggers */}
        <div className={styles.topLeftStack}>
          <div className={styles.topLeftBar}>
            {(
              [
                ['orbit', '自由视角'],
                ['side', '侧视'],
                ['top', '俯视'],
                ['front', '斜前'],
              ] as [RigCameraPreset, string][]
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

          {/* Inline -360° ~ +360° Steering Slider + Quick Pedal Press Bar right inside the 3D viewport! */}
          <div
            className={styles.simQuickBar}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className={styles.steerSliderPill}>
              <span className={styles.steerSliderLabel}>转向</span>
              <input
                type="range"
                aria-label="方向盘转向角度"
                className={styles.steerRangeInput}
                min={-360}
                max={360}
                step={5}
                value={motionSim.steerAngleDeg}
                onChange={(e) =>
                  onUpdateMotionSim({ steerAngleDeg: Number(e.target.value) })
                }
              />
              <span className={styles.steerSliderVal}>
                {motionSim.steerAngleDeg > 0
                  ? `+${motionSim.steerAngleDeg}°`
                  : `${motionSim.steerAngleDeg}°`}
              </span>
              {motionSim.steerAngleDeg !== 0 && (
                <button
                  type="button"
                  className={styles.steerResetMini}
                  onClick={() => onUpdateMotionSim({ steerAngleDeg: 0 })}
                  title="方向盘回正 0°"
                >
                  回正
                </button>
              )}
            </div>
            <button
              type="button"
              className={`${styles.simPillBtn}${motionSim.leftPedalPressPct >= 95 ? ` ${styles.simPillBtnActive}` : ''}`}
              onClick={() =>
                onUpdateMotionSim({
                  leftFootTarget:
                    motionSim.leftFootTarget === 'rest' ? 'brake' : motionSim.leftFootTarget,
                  leftPedalPressPct: motionSim.leftPedalPressPct >= 95 ? 0 : 100,
                })
              }
            >
              左脚踩到底
            </button>
            <button
              type="button"
              className={`${styles.simPillBtn}${motionSim.rightPedalPressPct >= 95 ? ` ${styles.simPillBtnActive}` : ''}`}
              onClick={() =>
                onUpdateMotionSim({
                  rightFootTarget:
                    motionSim.rightFootTarget === 'rest' ? 'throttle' : motionSim.rightFootTarget,
                  rightPedalPressPct: motionSim.rightPedalPressPct >= 95 ? 0 : 100,
                })
              }
            >
              右脚踩到底
            </button>
          </div>
        </div>

        {/* Top-right toggles: monitor, footprint, dimensions, driver model, anodized silver/black finish */}
        <div className={styles.topRightBar}>
          <button
            type="button"
            className={`${styles.pillBtn}${monitorConfig.visible ? ` ${styles.pillBtnActive}` : ''}`}
            onClick={() => onUpdateMonitor({ visible: !monitorConfig.visible })}
            title="显示或隐藏参考显示器（用于检测支架与基座干涉）"
          >
            {monitorConfig.isTripleMonitor ? '三屏参考' : '单屏参考'}
          </button>
          <button
            type="button"
            className={`${styles.pillBtn}${showFootprint ? ` ${styles.pillBtnActive}` : ''}`}
            onClick={() => setShowFootprint((v) => !v)}
            title="在地面展示正放与最优斜放的矩形占地空间规划（含支架与显示器）"
          >
            占地面积
          </button>
          <button
            type="button"
            className={`${styles.pillBtn}${showDimensions ? ` ${styles.pillBtnActive}` : ''}`}
            onClick={() => setShowDimensions((v) => !v)}
          >
            尺寸标注
          </button>
          <button
            type="button"
            className={`${styles.pillBtn}${showDriver ? ` ${styles.pillBtnActive}` : ''}`}
            onClick={() => setShowDriver((v) => !v)}
          >
            人物
          </button>
          <button
            type="button"
            className={styles.pillBtn}
            onClick={() => onChangeProfileFinish(profileFinish === 'silver' ? 'black' : 'silver')}
            title="切换铝型材表面氧化颜色"
          >
            {profileFinish === 'silver' ? '银色型材' : '黑色型材'}
          </button>
        </div>

        {/* Live warning stack: monitor interference + arm belly/reach + leg reach + acute ankle */}
        <div className={styles.alertStack}>
          {monitorConfig.visible && interference.hasCollision && (
            <div className={styles.interferenceAlert}>
              ⚠ 屏幕干涉：{interference.collidingLabels.join('、')} 与显示器碰撞
            </div>
          )}
          {(ergonomics.leftArmColliding || ergonomics.rightArmColliding) && (
            <div className={styles.interferenceAlert}>
              ⚠ 手臂干涉：转向时手臂与躯干/肚腩碰撞（净空 {ergonomics.armBodyClearanceMm} mm）
            </div>
          )}
          {(ergonomics.leftArmTooFar || ergonomics.rightArmTooFar || ergonomics.wheelTooFar) && (
            <div className={styles.interferenceAlert}>
              ⚠ 手臂够不着：方向盘偏远（转 90° 上手肘角 {ergonomics.steer90TopHandElbowDeg}°）
            </div>
          )}
          {(ergonomics.leftLegTooShort || ergonomics.rightLegTooShort || !ergonomics.pedalFullPressReachable) && (
            <div className={styles.interferenceAlert}>
              ⚠ 腿长不够：踏板偏远够不着 / 过伸（膝角 {ergonomics.pressedKneeAngleDeg}°）
            </div>
          )}
          {(ergonomics.leftThighSeatInterference || ergonomics.rightThighSeatInterference) && (
            <div className={styles.interferenceAlert}>
              ⚠ 大腿挤压：大腿深压座椅前缘（超形变{' '}
              {Math.max(
                ergonomics.leftThighSeatCompressionMm,
                ergonomics.rightThighSeatCompressionMm,
              ) - 24}{' '}
              mm，踏板偏远/偏低易踩不满）
            </div>
          )}
          {(ergonomics.leftAnkleAcute || ergonomics.rightAnkleAcute) && (
            <div className={styles.interferenceAlert}>
              ⚠ 踝角呈锐角：脚底与小腿夹角{' '}
              {Math.min(
                ergonomics.leftAnkleAcute ? ergonomics.leftLegAnkleDeg : 999,
                ergonomics.rightAnkleAcute ? ergonomics.rightLegAnkleDeg : 999,
              )}
              ° &lt; 90°（建议减小或负倾踏板托盘）
            </div>
          )}
          {(ergonomics.leftAnkleOverExtended || ergonomics.rightAnkleOverExtended) && (
            <div className={styles.interferenceAlert}>
              ⚠ 脚踝过伸：脚跟固定踩到底时踝角过大 / 踮脚够不到（建议拉近踏板或微增托盘倾角）
            </div>
          )}
        </div>

        {/* Selected-part direct manipulation status pill */}
        {selectedPart && (
          <div className={styles.selectionBanner}>
            {dragReadout ? (
              <span className={styles.dragReadout}>
                {dragReadout.label}：<strong>{dragReadout.value} {dragReadout.unit}</strong>
              </span>
            ) : (
              <>
                <span className={styles.selectionName}>
                  已选中：{PART_DISPLAY_INFO[selectedPart].name}
                </span>
                <span className={styles.selectionHint}>
                  {PART_DISPLAY_INFO[selectedPart].hint}
                </span>
              </>
            )}
            <button
              type="button"
              className={styles.selectionCloseBtn}
              onClick={() => setSelectedPart(null)}
              title="取消选中 (Esc)"
            >
              ✕
            </button>
          </div>
        )}

        {/* Bottom-left live dimensions & ergonomic joint HUD */}
        <div className={styles.hudBadge}>
          <div className={styles.hudRow}>
            <span className={styles.hudTag}>{design.profileSeries} 型材</span>
            <span>
              {design.frameLengthMm} × {design.frameOuterWidthMm} mm
            </span>
            <span className={styles.hudSep}>·</span>
            <span>总用料 {design.bom.totalProfileMeters.toFixed(2)} m</span>
            <span className={styles.hudSep}>·</span>
            <span>约 {design.bom.totalProfileWeightKg.toFixed(1)} kg</span>
          </div>
          <div className={styles.hudSub}>
            <span className={statusClass(ergonomics.kneeStatus)}>膝 {ergonomics.kneeAngleDeg}°</span>
            <span className={styles.hudSep}>·</span>
            <span className={statusClass(ergonomics.elbowStatus)}>肘 {ergonomics.elbowAngleDeg}°</span>
            <span className={styles.hudSep}>·</span>
            <span className={statusClass(ergonomics.ankleStatus)}>踝 {ergonomics.ankleAngleDeg}°</span>
            <span className={styles.hudSep}>·</span>
            <span className={statusClass(ergonomics.kneeClearanceStatus)}>
              膝净空 {ergonomics.kneeClearanceMm} mm
            </span>
            {monitorConfig.visible && interference.minClearanceMm !== null && (
              <>
                <span className={styles.hudSep}>·</span>
                <span className={interference.hasCollision ? styles.statusBad : styles.statusOk}>
                  {interference.hasCollision
                    ? '屏幕干涉'
                    : `屏净空 ${interference.minClearanceMm} mm`}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Bottom-right: Live rotatable Floor Footprint panel OR default drag hint */}
        {showFootprint && footprintState && cameraPreset !== 'side' ? (
          <div
            className={styles.footprintPanel}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className={styles.footprintHeader}>
              <span>占地旋转 · {footprintAngleDeg}°</span>
              <span
                className={styles.footprintValue}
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
                    ? ` (省${Math.round(footprintState.savingVsStraightPct)}%)`
                    : ` (+${Math.abs(Math.round(footprintState.savingVsStraightPct))}%)`)}
              </span>
            </div>
            <input
              type="range"
              className={styles.footprintSlider}
              min={0}
              max={90}
              step={1}
              value={footprintAngleDeg}
              aria-label="占地矩形旋转角度"
              onChange={(e) => setFootprintAngleDeg(Number(e.target.value))}
            />
            <div className={styles.footprintPresetRow}>
              <button
                type="button"
                className={`${styles.footprintPresetBtn}${footprintAngleDeg === 0 ? ` ${styles.footprintPresetBtnActive}` : ''}`}
                onClick={() => setFootprintAngleDeg(0)}
              >
                0° 正放
              </button>
              <button
                type="button"
                className={`${styles.footprintPresetBtn}${footprintAngleDeg === 45 ? ` ${styles.footprintPresetBtnActive}` : ''}`}
                onClick={() => setFootprintAngleDeg(45)}
              >
                45°
              </button>
              <button
                type="button"
                className={`${styles.footprintPresetBtn}${
                  footprintAngleDeg === Math.round(footprintState.optimal.angleDeg)
                    ? ` ${styles.footprintPresetBtnActive}`
                    : ''
                }`}
                onClick={() =>
                  setFootprintAngleDeg(Math.round(footprintState.optimal.angleDeg))
                }
              >
                最小 {Math.round(footprintState.optimal.angleDeg)}° (
                {footprintState.optimal.areaSqM.toFixed(2)}㎡)
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.hintBadge}>点击零件选中并拖动箭头调整 · 空白处拖动旋转</div>
        )}
      </div>
    );
  },
);
