import * as THREE from 'three';

export type CarType = 'street' | 'gt3' | 'formula';

export interface CockpitInstance {
  group: THREE.Group;
  eyeHeightAboveTrack: number;
  update: (
    dt: number,
    steerRad: number,
    speedKmh: number,
    rpmNorm: number,
    gear: number,
    isPlaying: boolean,
  ) => void;
  dispose: () => void;
}

/**
 * Generates a subtle procedural woven carbon-fiber texture for GT3 & Formula interiors.
 */
function createCarbonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181b21';
  ctx.fillRect(0, 0, 64, 64);

  const cell = 8;
  for (let y = 0; y < 64; y += cell) {
    for (let x = 0; x < 64; x += cell) {
      const parity = ((x / cell) + (y / cell)) % 2 === 0;
      const grad = ctx.createLinearGradient(x, y, x + cell, y + cell);
      if (parity) {
        grad.addColorStop(0, '#2a2f3a');
        grad.addColorStop(0.5, '#1b1f27');
        grad.addColorStop(1, '#12151b');
      } else {
        grad.addColorStop(0, '#14171e');
        grad.addColorStop(0.5, '#252a34');
        grad.addColorStop(1, '#191d24');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cell, cell);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a translucent GT3 driver-side window safety net mesh texture.
 */
function createWindowNetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(20, 22, 28, 0.92)';
  ctx.lineWidth = 10;
  for (let i = 16; i < 256; i += 48) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }
  ctx.lineWidth = 16;
  ctx.strokeRect(4, 4, 248, 248);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a Formula tire sidewall texture with classic soft-compound red ring.
 */
function createFormulaTireSidewallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, 256, 256);

  // Outer rubber sidewall
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fillStyle = '#1f2228';
  ctx.fill();

  // Signature red racing compound stripe
  ctx.beginPath();
  ctx.arc(128, 128, 102, 0, Math.PI * 2);
  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = 9;
  ctx.stroke();

  // Rim hub & spokes
  ctx.beginPath();
  ctx.arc(128, 128, 66, 0, Math.PI * 2);
  ctx.fillStyle = '#2b303b';
  ctx.fill();

  ctx.strokeStyle = '#161920';
  ctx.lineWidth = 7;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 18, 128 + Math.sin(a) * 18);
    ctx.lineTo(128 + Math.cos(a) * 62, 128 + Math.sin(a) * 62);
    ctx.stroke();
  }

  // Center lock nut (red/gold)
  ctx.beginPath();
  ctx.arc(128, 128, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#ef4444';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Twin analog dial cluster + digital center display for the Street Sports Car.
 */
function createStreetGaugeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 224;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const drawDial = (cx: number, cy: number, r: number, frac: number, maxLabel: string, redlineStart: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#11151d';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.stroke();

    const startA = Math.PI * 0.78;
    const sweep = Math.PI * 1.44;
    const ticks = 9;
    for (let i = 0; i <= ticks; i++) {
      const t = i / ticks;
      const a = startA + t * sweep;
      const isRed = t >= redlineStart;
      ctx.strokeStyle = isRed ? '#ef4444' : '#cbd5e1';
      ctx.lineWidth = isRed ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
      ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
      ctx.stroke();
    }

    // Needle
    const needleA = startA + THREE.MathUtils.clamp(frac, 0, 1) * sweep;
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleA) * 12, cy - Math.sin(needleA) * 12);
    ctx.lineTo(cx + Math.cos(needleA) * (r - 14), cy + Math.sin(needleA) * (r - 14));
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(maxLabel, cx, cy + r * 0.52);
  };

  const draw = (speedKmh: number, rpmNorm: number, gear: number) => {
    ctx.fillStyle = '#0a0d13';
    ctx.fillRect(0, 0, 512, 224);

    // Left dial: Speedometer (0-280)
    drawDial(108, 114, 84, speedKmh / 280, 'KM/H', 1.1);
    // Right dial: Tachometer (0-8000 RPM)
    drawDial(404, 114, 84, rpmNorm, 'x1000 RPM', 0.82);

    // Center OLED multi-info screen
    ctx.fillStyle = '#131a26';
    ctx.fillRect(204, 34, 104, 156);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(204, 34, 104, 156);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SPORT', 256, 58);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 58px monospace';
    ctx.fillText(String(gear), 256, 118);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`${Math.round(speedKmh)}`, 256, 162);

    ctx.fillStyle = '#64748b';
    ctx.font = '13px sans-serif';
    ctx.fillText('km/h', 256, 180);

    texture.needsUpdate = true;
  };

  draw(165, 0.72, 4);
  return { texture, draw };
}

/**
 * Infotainment center display for the Street Sports Car (track minimap + telemetry).
 */
function createStreetInfotainmentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 156);

  // Subtle track map loop
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(60, 120);
  ctx.bezierCurveTo(45, 45, 130, 25, 175, 55);
  ctx.bezierCurveTo(215, 80, 200, 135, 130, 130);
  ctx.closePath();
  ctx.stroke();

  // Player dot
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(62, 86, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('TRACK MODE', 16, 26);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '13px monospace';
  ctx.fillText('OIL 98°C   TIRE 2.2 BAR', 16, 148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crisp motorsport DDU / F1 telemetry canvas texture.
 */
function createRaceDashCanvas(mode: 'gt3' | 'formula') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const draw = (speedKmh: number, rpmNorm: number, gear: number) => {
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = mode === 'formula' ? '#dc2626' : '#2b3446';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 248);

    // RPM LED shift lights
    const ledCount = 15;
    const ledW = 24;
    const gap = 6;
    const startX = (512 - (ledCount * ledW + (ledCount - 1) * gap)) / 2;
    for (let i = 0; i < ledCount; i++) {
      const thresh = (i + 1) / ledCount;
      const lit = rpmNorm >= thresh * 0.92;
      let color = mode === 'formula' ? '#22c55e' : '#22c55e';
      if (i >= 5 && i < 10) color = mode === 'formula' ? '#ef4444' : '#f59e0b';
      if (i >= 10) color = mode === 'formula' ? '#3b82f6' : '#ef4444';
      ctx.fillStyle = lit ? color : '#1c222e';
      ctx.fillRect(startX + i * (ledW + gap), 16, ledW, 18);
    }

    // RPM bar
    ctx.fillStyle = '#181e29';
    ctx.fillRect(22, 46, 468, 20);
    const barGrad = ctx.createLinearGradient(22, 0, 490, 0);
    barGrad.addColorStop(0, '#38bdf8');
    barGrad.addColorStop(0.62, '#22c55e');
    barGrad.addColorStop(0.84, '#f59e0b');
    barGrad.addColorStop(1, '#ef4444');
    ctx.fillStyle = barGrad;
    ctx.fillRect(22, 46, 468 * Math.min(1, Math.max(0.15, rpmNorm)), 20);

    // Center Gear box
    ctx.fillStyle = '#141a24';
    ctx.fillRect(198, 84, 116, 138);
    ctx.strokeStyle = mode === 'formula' ? '#f59e0b' : '#3b82f6';
    ctx.lineWidth = 3;
    ctx.strokeRect(198, 84, 116, 138);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 98px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(gear), 256, 156);

    // Speed left
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('KM/H', 28, 108);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 64px monospace';
    ctx.fillText(String(Math.round(speedKmh)).padStart(3, ' '), 24, 170);

    // Bottom-left status pill
    ctx.fillStyle = mode === 'formula' ? '#22c55e' : '#facc15';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(mode === 'formula' ? 'DRS  ERS 86%' : 'TC 3  ABS 2', 26, 224);

    // Right delta & lap
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('DELTA', 484, 108);
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 42px monospace';
    ctx.fillText(mode === 'formula' ? '-0.62' : '-0.34', 484, 166);
    ctx.fillStyle = '#64748b';
    ctx.font = '18px monospace';
    ctx.fillText(mode === 'formula' ? 'LAP 12  1:21.4' : 'LAP 04  1:42.8', 484, 224);

    texture.needsUpdate = true;
  };

  draw(mode === 'formula' ? 258 : 196, 0.8, mode === 'formula' ? 6 : 4);
  return { texture, draw };
}

function makeTube(points: THREE.Vector3[], radius: number, mat: THREE.Material, tubularSegments = 24): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, 12, false);
  return new THREE.Mesh(geo, mat);
}

function makePillar(start: THREE.Vector3, end: THREE.Vector3, radius: number, mat: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.12, len, 14), mat);
  cyl.position.copy(start).addScaledVector(dir, 0.5);
  cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  return cyl;
}

function disposeGroup(group: THREE.Group, extraTextures: THREE.Texture[] = []) {
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => mats.add(m));
      } else {
        mats.add(obj.material);
      }
    }
  });
  mats.forEach((m) => m.dispose());
  extraTextures.forEach((t) => t.dispose());
}

/**
 * 1. STREET SPORTS CAR COCKPIT (Refined road-going sports coupe)
 * - Higher upright driving position (1.12 m above tarmac)
 * - Stitched leather dash, twin analog dials, center infotainment screen, silver trim
 * - Slim road-car A-pillars, light headliner, sculpted blue metallic hood, painted side mirrors
 */
export function createStreetCockpit(): CockpitInstance {
  const group = new THREE.Group();
  const carCenterX = 0.35;
  const cabinShiftZ = -0.15;

  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1e2128, roughness: 0.72, metalness: 0.08 });
  const softDashMat = new THREE.MeshStandardMaterial({ color: 0x262a33, roughness: 0.8, metalness: 0.05 });
  const silverTrimMat = new THREE.MeshStandardMaterial({ color: 0xb8c2d0, roughness: 0.28, metalness: 0.78 });
  const stitchRedMat = new THREE.MeshStandardMaterial({ color: 0xd9383a, roughness: 0.5, metalness: 0.1 });
  const headlinerMat = new THREE.MeshStandardMaterial({ color: 0xd4d8df, roughness: 0.92, metalness: 0.0 });
  const bodyPaintMat = new THREE.MeshStandardMaterial({ color: 0x1c64d8, roughness: 0.2, metalness: 0.58 }); // Metallic sports blue
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.55, metalness: 0.2 });
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0x93bce0, roughness: 0.08, metalness: 0.92 });

  const gauge = createStreetGaugeCanvas();
  const infoTex = createStreetInfotainmentTexture();

  // === Sculpted Leather Dashboard ===
  const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.22, 0.56), leatherMat);
  dashUpper.position.set(carCenterX, -0.27, -0.82 + cabinShiftZ);
  group.add(dashUpper);

  const dashLower = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.24, 0.44), softDashMat);
  dashLower.position.set(carCenterX, -0.44, -0.74 + cabinShiftZ);
  group.add(dashLower);

  // Brushed aluminum horizontal dash trim & red stitching accent
  const dashTrim = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.024, 0.02), silverTrimMat);
  dashTrim.position.set(carCenterX, -0.28, -0.535 + cabinShiftZ);
  group.add(dashTrim);

  const dashStitch = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.008, 0.014), stitchRedMat);
  dashStitch.position.set(carCenterX, -0.165, -0.54 + cabinShiftZ);
  group.add(dashStitch);

  // Rounded instrument cluster cowl
  const clusterHood = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.26), leatherMat);
  clusterHood.position.set(0, -0.15, -0.71 + cabinShiftZ);
  group.add(clusterHood);

  const clusterFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.14),
    new THREE.MeshBasicMaterial({ map: gauge.texture }),
  );
  clusterFace.position.set(0, -0.14, -0.575 + cabinShiftZ);
  clusterFace.rotation.x = -0.1;
  group.add(clusterFace);

  // Circular chrome-ring AC vents
  for (const vx of [-0.30, 0.24, 0.48, 0.94]) {
    const ventRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.006, 10, 20), silverTrimMat);
    ventRing.position.set(vx, -0.24, -0.532 + cabinShiftZ);
    group.add(ventRing);
    const ventCore = new THREE.Mesh(new THREE.CircleGeometry(0.032, 16), darkTrimMat);
    ventCore.position.set(vx, -0.24, -0.534 + cabinShiftZ);
    group.add(ventCore);
  }

  // Center infotainment screen & console
  const infoBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.024), darkTrimMat);
  infoBezel.position.set(carCenterX, -0.19, -0.60 + cabinShiftZ);
  infoBezel.rotation.y = -0.14;
  group.add(infoBezel);

  const infoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.13),
    new THREE.MeshBasicMaterial({ map: infoTex }),
  );
  infoScreen.position.set(carCenterX - 0.002, -0.19, -0.586 + cabinShiftZ);
  infoScreen.rotation.y = -0.14;
  group.add(infoScreen);

  const centerConsole = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 1.3), leatherMat);
  centerConsole.position.set(carCenterX, -0.50, -0.22 + cabinShiftZ);
  group.add(centerConsole);

  // Manual gear shifter knob
  const shiftBoot = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 14), leatherMat);
  shiftBoot.position.set(carCenterX, -0.30, -0.45 + cabinShiftZ);
  group.add(shiftBoot);
  const shiftKnob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), silverTrimMat);
  shiftKnob.position.set(carCenterX, -0.245, -0.45 + cabinShiftZ);
  group.add(shiftKnob);

  // === 320 mm Round Sports Street Steering Wheel ===
  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(0, -0.187, -0.376);
  steeringWheelGroup.rotation.x = -0.18;
  group.add(steeringWheelGroup);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.44, 16), darkTrimMat);
  column.rotation.x = Math.PI / 2;
  column.position.set(0, 0, -0.24);
  steeringWheelGroup.add(column);

  // Exact 320 mm outer diameter round leather rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.144, 0.016, 16, 40), leatherMat);
  steeringWheelGroup.add(rim);

  const topStripe = new THREE.Mesh(new THREE.TorusGeometry(0.144, 0.017, 10, 8, 0.16), stitchRedMat);
  topStripe.rotation.z = Math.PI / 2 - 0.08;
  steeringWheelGroup.add(topStripe);

  const airbagHub = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.060, 0.036, 24), leatherMat);
  airbagHub.rotation.x = Math.PI / 2;
  steeringWheelGroup.add(airbagHub);

  const emblemRing = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.003, 10, 20), silverTrimMat);
  emblemRing.position.set(0, 0, 0.019);
  steeringWheelGroup.add(emblemRing);

  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.268, 0.030, 0.014), silverTrimMat);
  spokeH.position.set(0, -0.006, -0.004);
  steeringWheelGroup.add(spokeH);

  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.132, 0.014), silverTrimMat);
  spokeV.position.set(0, -0.068, -0.004);
  steeringWheelGroup.add(spokeV);

  // Aluminum shift paddles behind wheel
  for (const px of [-0.095, 0.095]) {
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.075, 0.006), silverTrimMat);
    paddle.position.set(px, 0.022, -0.028);
    steeringWheelGroup.add(paddle);
  }

  // === Sculpted Metallic Blue Hood & Fenders ===
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.07, 1.38), bodyPaintMat);
  hood.position.set(carCenterX, -0.255, -1.62 + cabinShiftZ);
  hood.rotation.x = 0.055;
  group.add(hood);

  // Twin sculpted fender arches
  for (const fx of [carCenterX - 0.67, carCenterX + 0.67]) {
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.115, 1.34), bodyPaintMat);
    fender.position.set(fx, -0.205, -1.62 + cabinShiftZ);
    fender.rotation.x = 0.05;
    group.add(fender);
  }

  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.015, 0.016), darkTrimMat);
  wiper.position.set(0.06, -0.17, -0.98 + cabinShiftZ);
  wiper.rotation.z = 0.05;
  group.add(wiper);

  // === Slim Street-Car A-Pillars & Light Headliner ===
  const leftDashCorner = new THREE.Vector3(-0.44, -0.22, -0.96 + cabinShiftZ);
  const leftRoofCorner = new THREE.Vector3(-0.37, 0.36, -0.38 + cabinShiftZ);
  const rightDashCorner = new THREE.Vector3(carCenterX + 0.78, -0.22, -0.96 + cabinShiftZ);
  const rightRoofCorner = new THREE.Vector3(carCenterX + 0.71, 0.36, -0.38 + cabinShiftZ);

  group.add(makePillar(leftDashCorner, leftRoofCorner, 0.036, headlinerMat));
  group.add(makePillar(rightDashCorner, rightRoofCorner, 0.036, headlinerMat));

  // Roof & light gray headliner + sun visors
  const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 1.48), headlinerMat);
  roofPanel.position.set(carCenterX, 0.39, 0.18 + cabinShiftZ);
  group.add(roofPanel);

  for (const vx of [0.02, carCenterX + 0.34]) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.13), headlinerMat);
    visor.position.set(vx, 0.345, -0.36 + cabinShiftZ);
    visor.rotation.x = 0.25;
    group.add(visor);
  }

  // Frameless interior rear-view mirror
  const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 10), darkTrimMat);
  mirrorStem.position.set(carCenterX, 0.28, -0.56 + cabinShiftZ);
  group.add(mirrorStem);

  const centerMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.062, 0.018), darkTrimMat);
  centerMirror.position.set(carCenterX, 0.23, -0.54 + cabinShiftZ);
  group.add(centerMirror);
  const centerMirrorFace = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.054), mirrorGlassMat);
  centerMirrorFace.position.set(carCenterX, 0.23, -0.53 + cabinShiftZ);
  group.add(centerMirrorFace);

  // === Street Doors & B-Pillars ===
  const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 1.65), leatherMat);
  leftDoor.position.set(-0.48, -0.44, -0.18 + cabinShiftZ);
  group.add(leftDoor);
  const leftDoorAccent = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.032, 1.38), silverTrimMat);
  leftDoorAccent.position.set(-0.415, -0.23, -0.18 + cabinShiftZ);
  group.add(leftDoorAccent);

  const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 1.65), leatherMat);
  rightDoor.position.set(carCenterX + 0.82, -0.44, -0.18 + cabinShiftZ);
  group.add(rightDoor);

  group.add(
    makePillar(
      new THREE.Vector3(-0.46, -0.20, 0.44 + cabinShiftZ),
      new THREE.Vector3(-0.37, 0.37, 0.40 + cabinShiftZ),
      0.044,
      headlinerMat,
    ),
  );
  group.add(
    makePillar(
      new THREE.Vector3(carCenterX + 0.80, -0.20, 0.44 + cabinShiftZ),
      new THREE.Vector3(carCenterX + 0.71, 0.37, 0.40 + cabinShiftZ),
      0.044,
      headlinerMat,
    ),
  );

  // === Painted Street Wing Mirrors (Left mirror >75% visible at 80° hFOV!) ===
  const addStreetMirror = (x: number, side: -1 | 1) => {
    const mg = new THREE.Group();
    mg.position.set(x, -0.12, -0.66 + cabinShiftZ);

    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.036, 0.055), darkTrimMat);
    stalk.position.set(side * 0.048, -0.022, 0);
    mg.add(stalk);

    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.11, 0.085), bodyPaintMat);
    shell.position.set(side * 0.12, 0.01, 0);
    mg.add(shell);

    const bezel = new THREE.Mesh(new THREE.PlaneGeometry(0.162, 0.098), darkTrimMat);
    bezel.position.set(side * 0.12, 0.01, 0.043);
    mg.add(bezel);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.148, 0.084), mirrorGlassMat);
    glass.position.set(side * 0.12, 0.01, 0.045);
    mg.add(glass);

    group.add(mg);
  };
  addStreetMirror(-0.50, -1);
  addStreetMirror(carCenterX + 0.84, 1);

  let dashTimer = 0;
  return {
    group,
    eyeHeightAboveTrack: 1.12,
    update: (dt, steerRad, speedKmh, rpmNorm, gear, isPlaying) => {
      steeringWheelGroup.rotation.z = steerRad;
      dashTimer += dt;
      if (isPlaying && dashTimer > 0.1) {
        dashTimer = 0;
        gauge.draw(speedKmh, rpmNorm, gear);
      }
    },
    dispose: () => disposeGroup(group, [gauge.texture, infoTex]),
  };
}

/**
 * 2. GT3 RACE CAR COCKPIT (Low-slung carbon endurance racer)
 * - Noticeably lower race seating height (0.94 m above tarmac), narrower windshield aperture
 * - Carbon fiber dash, angled GT3 switch console, Motec DDU, full welded roll cage + side window net
 * - Sculpted GT3 butterfly wheel, vented red/carbon race hood, digital rear-view camera screen
 */
export function createGt3Cockpit(): CockpitInstance {
  const group = new THREE.Group();
  const carCenterX = 0.30; // Race seat closer to car centerline
  const cabinShiftZ = -0.15;

  const carbonTex = createCarbonTexture();
  const netTex = createWindowNetTexture();
  const dash = createRaceDashCanvas('gt3');

  const carbonMat = new THREE.MeshStandardMaterial({ map: carbonTex, roughness: 0.36, metalness: 0.25 });
  const alcantaraMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.94, metalness: 0.02 });
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.42, metalness: 0.65 });
  const raceRedMat = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.2, metalness: 0.52 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e222a, roughness: 0.45, metalness: 0.5 });
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0x8bb6de, roughness: 0.08, metalness: 0.92 });
  const netMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide });

  // === Alcantara / Carbon GT3 Race Dashboard ===
  const dashMain = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.34, 0.58), alcantaraMat);
  dashMain.position.set(carCenterX, -0.32, -0.84 + cabinShiftZ);
  group.add(dashMain);

  const dashCarbonTop = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.03, 0.42), carbonMat);
  dashCarbonTop.position.set(carCenterX, -0.145, -0.84 + cabinShiftZ);
  group.add(dashCarbonTop);

  // Motec-style floating carbon DDU mounted on steering column
  const dduHousing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.145, 0.032), carbonMat);
  dduHousing.position.set(0, -0.132, -0.585 + cabinShiftZ);
  dduHousing.rotation.x = -0.1;
  group.add(dduHousing);

  const dduScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.255, 0.125),
    new THREE.MeshBasicMaterial({ map: dash.texture }),
  );
  dduScreen.position.set(0, -0.132, -0.567 + cabinShiftZ);
  dduScreen.rotation.x = -0.1;
  group.add(dduScreen);

  // Angled GT3 Carbon Center Switch Console with glowing buttons & rotary dials
  const switchPanel = new THREE.Group();
  switchPanel.position.set(carCenterX + 0.02, -0.25, -0.54 + cabinShiftZ);
  switchPanel.rotation.y = -0.28;
  switchPanel.rotation.x = -0.35;
  group.add(switchPanel);

  const switchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.03), carbonMat);
  switchPanel.add(switchPlate);

  const switchColors = [0xef4444, 0xfacc15, 0x22c55e, 0x3b82f6, 0xf97316, 0xef4444, 0x38bdf8, 0xa855f7];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      const col = switchColors[r * 4 + c];
      const sw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.011, 0.016, 12),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45 }),
      );
      sw.rotation.x = Math.PI / 2;
      sw.position.set(-0.068 + c * 0.045, 0.065 - r * 0.055, 0.018);
      switchPanel.add(sw);
    }
  }
  // Ignition / kill switch toggle
  const masterSwitch = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.024, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.5 }),
  );
  masterSwitch.position.set(0.05, -0.08, 0.02);
  switchPanel.add(masterSwitch);

  // === GT3 Butterfly Steering Wheel (315 mm wide, aligned 1:1 with physical wheel!) ===
  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(0, -0.187, -0.376);
  steeringWheelGroup.rotation.x = -0.18;
  group.add(steeringWheelGroup);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.45, 16), carbonMat);
  column.rotation.x = Math.PI / 2;
  column.position.set(0, 0, -0.245);
  steeringWheelGroup.add(column);

  // Central carbon butterfly face plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.145, 0.018), carbonMat);
  steeringWheelGroup.add(plate);

  // Sculpted left & right alcantara racing grips (outer span ~316 mm)
  for (const side of [-1, 1]) {
    const gripArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.142, 0.018, 14, 18, Math.PI * 0.72),
      alcantaraMat,
    );
    gripArc.rotation.z = side > 0 ? -Math.PI * 0.36 : Math.PI - Math.PI * 0.36;
    steeringWheelGroup.add(gripArc);

    // Top/bottom carbon horn bridges
    const topBridge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.024, 0.016), carbonMat);
    topBridge.position.set(side * 0.105, 0.085, 0);
    topBridge.rotation.z = side * -0.42;
    steeringWheelGroup.add(topBridge);

    const botBridge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.024, 0.016), carbonMat);
    botBridge.position.set(side * 0.105, -0.085, 0);
    botBridge.rotation.z = side * 0.42;
    steeringWheelGroup.add(botBridge);
  }

  // Flat-top carbon bar with subtle yellow/red center marker
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.022, 0.018), carbonMat);
  topBar.position.set(0, 0.115, 0);
  steeringWheelGroup.add(topBar);
  const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.020), raceRedMat);
  topMarker.position.set(0, 0.115, 0.001);
  steeringWheelGroup.add(topMarker);

  // Rotary dials (TC / ABS / MAP) & illuminated race buttons on butterfly plate
  const gtBtns: [number, number, number][] = [
    [-0.082, 0.036, 0xef4444],
    [-0.082, 0.002, 0x3b82f6],
    [-0.082, -0.032, 0xfacc15],
    [0.082, 0.036, 0x22c55e],
    [0.082, 0.002, 0xf97316],
    [0.082, -0.032, 0xef4444],
    [-0.035, -0.035, 0x38bdf8],
    [0.0, -0.035, 0xfacc15],
    [0.035, -0.035, 0x22c55e],
  ];
  gtBtns.forEach(([bx, by, col]) => {
    const b = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.014, 12),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.4 }),
    );
    b.rotation.x = Math.PI / 2;
    b.position.set(bx, by, 0.012);
    steeringWheelGroup.add(b);
  });

  // === Vented GT3 Racing Red & Carbon Hood ===
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.075, 1.42), raceRedMat);
  hood.position.set(carCenterX, -0.235, -1.64 + cabinShiftZ);
  hood.rotation.x = 0.04;
  group.add(hood);

  // Center carbon hood aero extractor vent
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.02, 0.56), carbonMat);
  hoodVent.position.set(carCenterX, -0.195, -1.55 + cabinShiftZ);
  hoodVent.rotation.x = 0.04;
  group.add(hoodVent);

  // Wide flared GT3 carbon-trimmed front fenders
  for (const fx of [carCenterX - 0.72, carCenterX + 0.72]) {
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 1.38), raceRedMat);
    fender.position.set(fx, -0.18, -1.64 + cabinShiftZ);
    fender.rotation.x = 0.035;
    group.add(fender);

    // Carbon fender louver strip
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.34), carbonMat);
    louver.position.set(fx, -0.112, -1.52 + cabinShiftZ);
    group.add(louver);
  }

  // Single center endurance wiper parked angled upright
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.42, 0.016), darkMetalMat);
  wiper.position.set(carCenterX, 0.02, -0.96 + cabinShiftZ);
  wiper.rotation.z = -0.32;
  wiper.rotation.x = 0.55;
  group.add(wiper);

  // === Lower GT3 Roofline, Thick A-Pillars & Full Welded Roll Cage ===
  // Noticeably lower roof (y = 0.27 vs street's 0.39) -> authentic low-slung GT3 feel!
  const leftDashCorner = new THREE.Vector3(-0.43, -0.20, -0.98 + cabinShiftZ);
  const leftRoofCorner = new THREE.Vector3(-0.34, 0.27, -0.44 + cabinShiftZ);
  const rightDashCorner = new THREE.Vector3(carCenterX + 0.75, -0.20, -0.98 + cabinShiftZ);
  const rightRoofCorner = new THREE.Vector3(carCenterX + 0.66, 0.27, -0.44 + cabinShiftZ);

  group.add(makePillar(leftDashCorner, leftRoofCorner, 0.044, carbonMat));
  group.add(makePillar(rightDashCorner, rightRoofCorner, 0.044, carbonMat));

  // Full tubular steel roll cage (A-pillar bars + overhead header bar + gusset brace)
  group.add(
    makeTube(
      [
        new THREE.Vector3(-0.38, -0.20, -0.84 + cabinShiftZ),
        new THREE.Vector3(-0.31, 0.22, -0.40 + cabinShiftZ),
        new THREE.Vector3(-0.31, 0.24, 0.42 + cabinShiftZ),
      ],
      0.022,
      cageMat,
    ),
  );
  group.add(
    makeTube(
      [
        new THREE.Vector3(carCenterX + 0.70, -0.20, -0.84 + cabinShiftZ),
        new THREE.Vector3(carCenterX + 0.63, 0.22, -0.40 + cabinShiftZ),
        new THREE.Vector3(carCenterX + 0.63, 0.24, 0.42 + cabinShiftZ),
      ],
      0.022,
      cageMat,
    ),
  );
  // Roof front cage crossbar
  group.add(
    makePillar(
      new THREE.Vector3(-0.31, 0.225, -0.39 + cabinShiftZ),
      new THREE.Vector3(carCenterX + 0.63, 0.225, -0.39 + cabinShiftZ),
      0.021,
      cageMat,
    ),
  );

  // Low dark carbon roof & deep GT3 sunstrip banner
  const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.055, 1.48), carbonMat);
  roofPanel.position.set(carCenterX, 0.295, 0.16 + cabinShiftZ);
  group.add(roofPanel);

  const sunStrip = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.115, 0.018), carbonMat);
  sunStrip.position.set(carCenterX, 0.23, -0.48 + cabinShiftZ);
  sunStrip.rotation.x = 0.65;
  group.add(sunStrip);

  // Red GT3 banner accent line on sunstrip
  const sunStripAccent = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.018, 0.020), raceRedMat);
  sunStripAccent.position.set(carCenterX, 0.185, -0.52 + cabinShiftZ);
  sunStripAccent.rotation.x = 0.65;
  group.add(sunStripAccent);

  // Top-center digital rear-view camera monitor (classic modern GT3 feature!)
  const rearCamScreen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.068, 0.024), carbonMat);
  rearCamScreen.position.set(carCenterX, 0.145, -0.52 + cabinShiftZ);
  group.add(rearCamScreen);
  const rearCamDisplay = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.054), mirrorGlassMat);
  rearCamDisplay.position.set(carCenterX, 0.145, -0.506 + cabinShiftZ);
  group.add(rearCamDisplay);

  // === Carbon Side Doors & Driver Window Safety Net ===
  const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 1.65), carbonMat);
  leftDoor.position.set(-0.47, -0.42, -0.18 + cabinShiftZ);
  group.add(leftDoor);

  const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 1.65), carbonMat);
  rightDoor.position.set(carCenterX + 0.78, -0.42, -0.18 + cabinShiftZ);
  group.add(rightDoor);

  // Driver-side safety window net (behind the mirror sightline so mirror stays crystal clear!)
  const windowNet = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34), netMat);
  windowNet.rotation.y = Math.PI / 2;
  windowNet.position.set(-0.41, 0.02, -0.02 + cabinShiftZ);
  group.add(windowNet);

  // === Aero Carbon GT3 Wing Mirrors (Left mirror >75% visible at 80° hFOV!) ===
  const addGt3Mirror = (x: number, side: -1 | 1) => {
    const mg = new THREE.Group();
    mg.position.set(x, -0.11, -0.66 + cabinShiftZ);

    const stalk = makeTube(
      [
        new THREE.Vector3(0, -0.04, 0),
        new THREE.Vector3(side * 0.06, -0.015, 0),
        new THREE.Vector3(side * 0.11, 0.01, 0),
      ],
      0.014,
      carbonMat,
      10,
    );
    mg.add(stalk);

    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.095, 0.085), raceRedMat);
    shell.position.set(side * 0.125, 0.012, 0);
    mg.add(shell);

    const bezel = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.086), carbonMat);
    bezel.position.set(side * 0.125, 0.012, 0.044);
    mg.add(bezel);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.074), mirrorGlassMat);
    glass.position.set(side * 0.125, 0.012, 0.046);
    mg.add(glass);

    group.add(mg);
  };
  addGt3Mirror(-0.49, -1);
  addGt3Mirror(carCenterX + 0.80, 1);

  let dashTimer = 0;
  return {
    group,
    eyeHeightAboveTrack: 0.94,
    update: (dt, steerRad, speedKmh, rpmNorm, gear, isPlaying) => {
      steeringWheelGroup.rotation.z = steerRad;
      dashTimer += dt;
      if (isPlaying && dashTimer > 0.1) {
        dashTimer = 0;
        dash.draw(speedKmh, rpmNorm, gear);
      }
    },
    dispose: () => disposeGroup(group, [carbonTex, netTex, dash.texture]),
  };
}

/**
 * 3. FORMULA OPEN-WHEEL RACE CAR COCKPIT (F1 / Super Formula)
 * - Ultra-low center-seated driving position (0.72 m above tarmac, carCenterX = 0)
 * - Sleek curved carbon-fiber HALO with central pylon
 * - Tapered carbon + rosso racing nose cone & monocoque cockpit tub
 * - Exposed wide front slick tires (spinning & steering!) + carbon double-wishbone suspension
 * - Compact rectangular carbon F1 steering wheel with built-in telemetry LCD & LEDs
 * - Symmetric aero wing mirrors (BOTH visible at 80° hFOV!)
 */
export function createFormulaCockpit(): CockpitInstance {
  const group = new THREE.Group();

  const carbonTex = createCarbonTexture();
  const sidewallTex = createFormulaTireSidewallTexture();
  const dash = createRaceDashCanvas('formula');

  const carbonMat = new THREE.MeshStandardMaterial({ map: carbonTex, roughness: 0.34, metalness: 0.28 });
  const liveryRedMat = new THREE.MeshStandardMaterial({ color: 0xe11d2e, roughness: 0.18, metalness: 0.55 });
  const liveryWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.25 });
  const alcantaraMat = new THREE.MeshStandardMaterial({ color: 0x16181e, roughness: 0.92, metalness: 0.02 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1a1c21, roughness: 0.82, metalness: 0.05 });
  const sidewallMat = new THREE.MeshStandardMaterial({ map: sidewallTex, roughness: 0.65, metalness: 0.15 });
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0x90bce2, roughness: 0.08, metalness: 0.92 });
  const aeroScreenMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.28,
  });

  // === Sculpted Narrow Carbon Monocoque Survival Cell ===
  // Front bulkhead / coaming top crest sits at y = -0.055 m, z = -0.80 m (-3.9° pitch),
  // placing the front panel cleanly around 3/5 from top (~40% from bottom, just below 1/2)
  // while leaving the entire upper ~60% open to the track, horizon, and Halo Y-junction.
  const frontBulkhead = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.36), carbonMat);
  frontBulkhead.position.set(0, -0.17, -0.80);
  group.add(frontBulkhead);

  // Low sculpted red painted upper coaming deck flush on top of the front bulkhead
  const coamingCap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.032, 0.40), liveryRedMat);
  coamingCap.position.set(0, -0.068, -0.86);
  coamingCap.rotation.x = 0.08;
  group.add(coamingCap);

  // Subtle translucent polycarbonate F1 mini wind deflector lip along coaming crest
  const windDeflector = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.008), aeroScreenMat);
  windDeflector.position.set(0, -0.048, -0.68);
  windDeflector.rotation.x = -0.35;
  group.add(windDeflector);

  // Narrow sculpted cockpit side walls (tucked cleanly so front tires & wishbones are unobstructed!)
  for (const side of [-1, 1]) {
    const tubWall = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.30, 0.98), carbonMat);
    tubWall.position.set(side * 0.265, -0.22, -0.24);
    tubWall.rotation.y = side * 0.04;
    group.add(tubWall);

    // Slim red upper cockpit rim trim tapering forward into the bulkhead
    const rimTrim = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.040, 0.92), liveryRedMat);
    rimTrim.position.set(side * 0.275, -0.082, -0.26);
    rimTrim.rotation.y = side * 0.045;
    group.add(rimTrim);

    // Padded carbon headrest collar flanking the driver's helmet
    const headPad = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.36), alcantaraMat);
    headPad.position.set(side * 0.235, -0.03, 0.12);
    group.add(headPad);

    // Low sculpted sidepod inlets further outboard & lower (visible on triple screens)
    const sidepod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 0.92), liveryRedMat);
    sidepod.position.set(side * 0.44, -0.25, -0.18);
    sidepod.rotation.y = side * 0.08;
    group.add(sidepod);
  }

  // Sleek tapered F1 Nose Cone: narrow tip (0.075) points forward (-Z) via rotation.x = -PI/2 - 0.09
  // and slopes gently DOWNWARD from the -4° coaming crest toward the front wing!
  const noseUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.195, 1.48, 12), liveryRedMat);
  noseUpper.rotation.x = -Math.PI / 2 - 0.09;
  noseUpper.scale.set(1.05, 1.0, 0.48);
  noseUpper.position.set(0, -0.20, -1.68);
  group.add(noseUpper);

  // White racing centerline stripe sloping along top of nose cone
  const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.010, 1.36), liveryWhiteMat);
  noseStripe.position.set(0, -0.132, -1.64);
  noseStripe.rotation.x = 0.12;
  group.add(noseStripe);

  // Front wing endplates & upper mainplane tips visible ahead on left & right
  for (const side of [-1, 1]) {
    const fwPlate = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.24, 0.46), carbonMat);
    fwPlate.position.set(side * 0.88, -0.36, -2.32);
    group.add(fwPlate);
    const fwTip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.048, 0.44), liveryRedMat);
    fwTip.position.set(side * 0.88, -0.24, -2.32);
    group.add(fwTip);
  }

  // === Iconic Curved Carbon HALO Protection Structure ===
  // Central vertical pylon rises cleanly from the -4° front coaming crest up to +13.2°
  // so the curved Halo Y-junction and sweeping side hoops are visible right at the top of the screen!
  const haloPylon = makeTube(
    [
      new THREE.Vector3(0, -0.065, -0.78),
      new THREE.Vector3(0, 0.055, -0.74),
      new THREE.Vector3(0, 0.16, -0.68),
    ],
    0.015,
    carbonMat,
    18,
  );
  group.add(haloPylon);

  // Left & Right sweeping Halo upper hoops
  for (const side of [-1, 1]) {
    const haloHoop = makeTube(
      [
        new THREE.Vector3(0, 0.16, -0.68),
        new THREE.Vector3(side * 0.15, 0.175, -0.60),
        new THREE.Vector3(side * 0.28, 0.165, -0.32),
        new THREE.Vector3(side * 0.31, 0.11, 0.04),
        new THREE.Vector3(side * 0.29, -0.01, 0.30),
      ],
      0.021,
      carbonMat,
      28,
    );
    group.add(haloHoop);
  }

  // === Exposed Open Front Wheels & Carbon Double-Wishbone Suspension ===
  const frontWheelSteerPivots: THREE.Group[] = [];
  const frontWheelSpinMeshes: THREE.Mesh[] = [];

  for (const side of [-1, 1]) {
    const wheelHubX = side * 0.82;
    const wheelHubY = -0.34;
    const wheelHubZ = -1.62;

    // Double-wishbone carbon suspension arms (upper + lower A-arms + pushrod)
    group.add(
      makePillar(
        new THREE.Vector3(side * 0.19, -0.17, -1.42),
        new THREE.Vector3(wheelHubX - side * 0.17, wheelHubY + 0.11, wheelHubZ),
        0.011,
        carbonMat,
      ),
    );
    group.add(
      makePillar(
        new THREE.Vector3(side * 0.16, -0.20, -1.82),
        new THREE.Vector3(wheelHubX - side * 0.17, wheelHubY + 0.11, wheelHubZ),
        0.011,
        carbonMat,
      ),
    );
    group.add(
      makePillar(
        new THREE.Vector3(side * 0.18, -0.36, -1.46),
        new THREE.Vector3(wheelHubX - side * 0.17, wheelHubY - 0.11, wheelHubZ),
        0.011,
        carbonMat,
      ),
    );
    // Diagonal pushrod
    group.add(
      makePillar(
        new THREE.Vector3(side * 0.18, -0.14, -1.48),
        new THREE.Vector3(wheelHubX - side * 0.17, wheelHubY - 0.08, wheelHubZ),
        0.009,
        carbonMat,
      ),
    );

    // Steering pivot for exposed front tire
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wheelHubX, wheelHubY, wheelHubZ);
    group.add(steerPivot);
    frontWheelSteerPivots.push(steerPivot);

    // Wide F1 slick tire (315 mm radius = 630 mm diameter, 305 mm wide -> top at y = -0.025 m!)
    const tireGeo = new THREE.CylinderGeometry(0.315, 0.315, 0.305, 28);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMesh = new THREE.Mesh(tireGeo, [rubberMat, sidewallMat, sidewallMat]);
    steerPivot.add(tireMesh);
    frontWheelSpinMeshes.push(tireMesh);

    // Carbon wheel brow deflector above inner shoulder of front tire
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.34), carbonMat);
    brow.position.set(-side * 0.16, 0.17, 0.04);
    brow.rotation.z = side * 0.35;
    steerPivot.add(brow);
  }

  // === Formula Rectangular Carbon Steering Wheel with Built-In Telemetry Display ===
  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(0, -0.187, -0.376);
  steeringWheelGroup.rotation.x = -0.18;
  group.add(steeringWheelGroup);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.44, 16), carbonMat);
  column.rotation.x = Math.PI / 2;
  column.position.set(0, 0, -0.24);
  steeringWheelGroup.add(column);

  // Compact F1 carbon wheel main chassis (~300 mm wide × 175 mm tall)
  const f1Plate = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.165, 0.020), carbonMat);
  steeringWheelGroup.add(f1Plate);

  // Built-in F1 color LCD telemetry screen right inside the upper center of the wheel!
  const f1Lcd = new THREE.Mesh(
    new THREE.PlaneGeometry(0.145, 0.074),
    new THREE.MeshBasicMaterial({ map: dash.texture }),
  );
  f1Lcd.position.set(0, 0.032, 0.012);
  steeringWheelGroup.add(f1Lcd);

  // Ergonomic sculpted F1 grips on left & right
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.115, 8, 14), alcantaraMat);
    grip.position.set(side * 0.132, -0.005, 0.002);
    grip.rotation.z = side * -0.08;
    steeringWheelGroup.add(grip);

    // Top/bottom carbon grip horns
    const hornTop = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.022, 0.018), carbonMat);
    hornTop.position.set(side * 0.115, 0.072, 0);
    steeringWheelGroup.add(hornTop);
    const hornBot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.022, 0.018), carbonMat);
    hornBot.position.set(side * 0.115, -0.075, 0);
    steeringWheelGroup.add(hornBot);
  }

  // F1 rotary dials & strategy buttons beneath the LCD
  const f1Dials: [number, number, number][] = [
    [-0.068, -0.042, 0xef4444],
    [-0.024, -0.046, 0xfacc15],
    [0.024, -0.046, 0x22c55e],
    [0.068, -0.042, 0x3b82f6],
    [-0.092, 0.035, 0xf97316],
    [0.092, 0.035, 0x38bdf8],
    [-0.092, 0.002, 0x22c55e],
    [0.092, 0.002, 0xef4444],
  ];
  f1Dials.forEach(([dx, dy, col]) => {
    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.010, 0.010, 0.014, 12),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45 }),
    );
    dial.rotation.x = Math.PI / 2;
    dial.position.set(dx, dy, 0.013);
    steeringWheelGroup.add(dial);
  });

  // === Symmetric Aero Formula Wing Mirrors (BOTH visible at 80° hFOV!) ===
  // Placed at x = ±0.50 m, y = -0.06 m, z = -0.82 m -> horizontal angle = 31.4° (62.8° hFOV)
  for (const side of [-1, 1]) {
    const mg = new THREE.Group();
    mg.position.set(side * 0.34, -0.075, -0.82);

    const stalk = makeTube(
      [
        new THREE.Vector3(0, -0.055, 0.02),
        new THREE.Vector3(side * 0.08, -0.01, 0),
        new THREE.Vector3(side * 0.14, 0.018, 0),
      ],
      0.009,
      carbonMat,
      10,
    );
    mg.add(stalk);

    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.064, 0.072), liveryRedMat);
    shell.position.set(side * 0.155, 0.02, 0);
    mg.add(shell);

    const bezel = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.054), carbonMat);
    bezel.position.set(side * 0.155, 0.02, 0.037);
    mg.add(bezel);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.134, 0.044), mirrorGlassMat);
    glass.position.set(side * 0.155, 0.02, 0.039);
    mg.add(glass);

    group.add(mg);
  }

  let dashTimer = 0;
  let wheelSpinAngle = 0;
  return {
    group,
    eyeHeightAboveTrack: 0.72,
    update: (dt, steerRad, speedKmh, rpmNorm, gear, isPlaying) => {
      steeringWheelGroup.rotation.z = steerRad;
      // Visually steer & spin the exposed open-wheel front slick tires!
      const wheelSteer = THREE.MathUtils.clamp(steerRad * 0.28, -0.22, 0.22);
      frontWheelSteerPivots.forEach((p) => {
        p.rotation.y = wheelSteer;
      });
      if (isPlaying) {
        const speedMs = (speedKmh * 1.25) / 3.6; // F1 drives faster!
        wheelSpinAngle -= (speedMs / 0.315) * dt;
        frontWheelSpinMeshes.forEach((w) => {
          w.rotation.x = wheelSpinAngle;
        });
      }
      dashTimer += dt;
      if (isPlaying && dashTimer > 0.1) {
        dashTimer = 0;
        dash.draw(speedKmh * 1.28, rpmNorm, Math.min(8, gear + 2));
      }
    },
    dispose: () => disposeGroup(group, [carbonTex, sidewallTex, dash.texture]),
  };
}
