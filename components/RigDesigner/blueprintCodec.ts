import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  DEFAULT_STEERING_WHEEL_CONFIG,
  DEFAULT_WHEELBASE_ID,
  WHEELBASE_SPECS,
  WheelbaseId,
  getWheelbaseSpec,
  sanitizeSteeringWheelConfig,
} from '../Fov3D/wheelbases';
import { estimateArmLengthCm, estimateLegLengthCm } from './solver';
import {
  DEFAULT_RIG_MONITOR_CONFIG,
  DEFAULT_RIG_STRUCTURE_CONFIG,
  DriverAnthropometrics,
  EMPTY_PART_OVERRIDES,
  PEDAL_MODEL_SPECS,
  PedalDeckType,
  PedalModelId,
  PedalSupportType,
  ProfileFinish,
  ProfileSeriesId,
  RigMonitorConfig,
  RigPartOverrides,
  RigPostureStyle,
  RigStructureConfig,
  SeatMountType,
  SeatRiserHeightMm,
  SolvedRigGeometry,
  UprightMountPosition,
  UprightSideFastener,
  UprightTopFastener,
} from './types';

export interface RigExportState {
  profileSeries: ProfileSeriesId;
  profileFinish: ProfileFinish;
  driver: DriverAnthropometrics;
  legManual: boolean;
  armManual: boolean;
  wheelbaseId: WheelbaseId;
  pedalModelId: PedalModelId;
  structure: RigStructureConfig;
  overrides: RigPartOverrides;
  monitor: RigMonitorConfig;
}

const CODE_PREFIX = 'SRIG1:';
const PACKET_VERSION = 1;
const CIPHER_DOMAIN_KEY = 'SIMRIG-BLUEPRINT-KEY-2026-V1';

// RFC 9285 Base45 alphabet — strictly within QR Code Alphanumeric Mode (5.5 bits/char!)
const BASE45_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const BASE45_DECODE_MAP = new Map<string, number>(
  Array.from(BASE45_ALPHABET).map((ch, idx) => [ch, idx]),
);

function base45Encode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const x = (bytes[i] << 8) | bytes[i + 1];
      const c = x % 45;
      const d = Math.floor(x / 45) % 45;
      const e = Math.floor(x / (45 * 45));
      out += BASE45_ALPHABET[c] + BASE45_ALPHABET[d] + BASE45_ALPHABET[e];
    } else {
      const x = bytes[i];
      const c = x % 45;
      const d = Math.floor(x / 45);
      out += BASE45_ALPHABET[c] + BASE45_ALPHABET[d];
    }
  }
  return out;
}

function base45Decode(str: string): Uint8Array {
  if (str.length % 3 === 1) {
    throw new Error('无效的配置码长度');
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i += 3) {
    const c = BASE45_DECODE_MAP.get(str[i]);
    const d = BASE45_DECODE_MAP.get(str[i + 1]);
    if (c === undefined || d === undefined) {
      throw new Error('配置码包含非法字符');
    }
    if (i + 2 < str.length) {
      const e = BASE45_DECODE_MAP.get(str[i + 2]);
      if (e === undefined) {
        throw new Error('配置码包含非法字符');
      }
      const x = c + d * 45 + e * 45 * 45;
      if (x > 0xffff) {
        throw new Error('配置码数据溢出');
      }
      out.push((x >> 8) & 0xff, x & 0xff);
    } else {
      const x = c + d * 45;
      if (x > 0xff) {
        throw new Error('配置码尾部数据溢出');
      }
      out.push(x & 0xff);
    }
  }
  return new Uint8Array(out);
}

// IEEE 802.3 CRC-32 table
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function fnv1a32(str: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Pure-JS synchronous stream keystream generator (works offline on HTTP, HTTPS, file:// & Toy preview).
 * Mixes the fixed domain key with a per-export 32-bit random salt through SplitMix32 avalanche rounds.
 */
function nextKeystreamByte(stateRef: { s: number }): number {
  stateRef.s = (stateRef.s + 0x9e3779b9) >>> 0;
  let z = stateRef.s;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  z = (z ^ (z >>> 16)) >>> 0;
  return z & 0xff;
}

function encryptBytes(plain: Uint8Array, salt: Uint8Array): Uint8Array {
  const saltU32 =
    ((salt[0] << 24) | (salt[1] << 16) | (salt[2] << 8) | salt[3]) >>> 0;
  const seed = (fnv1a32(CIPHER_DOMAIN_KEY) ^ Math.imul(saltU32, 0x9e3779b1)) >>> 0;
  const stateRef = { s: seed };
  const cipher = new Uint8Array(plain.length);
  let feedback = saltU32 & 0xff;
  for (let i = 0; i < plain.length; i++) {
    const k = nextKeystreamByte(stateRef) ^ feedback;
    const c = (plain[i] ^ k) & 0xff;
    cipher[i] = c;
    feedback = ((feedback * 31 + c + i) & 0xff) >>> 0;
  }
  return cipher;
}

function decryptBytes(cipher: Uint8Array, salt: Uint8Array): Uint8Array {
  const saltU32 =
    ((salt[0] << 24) | (salt[1] << 16) | (salt[2] << 8) | salt[3]) >>> 0;
  const seed = (fnv1a32(CIPHER_DOMAIN_KEY) ^ Math.imul(saltU32, 0x9e3779b1)) >>> 0;
  const stateRef = { s: seed };
  const plain = new Uint8Array(cipher.length);
  let feedback = saltU32 & 0xff;
  for (let i = 0; i < cipher.length; i++) {
    const c = cipher[i];
    const k = nextKeystreamByte(stateRef) ^ feedback;
    plain[i] = (c ^ k) & 0xff;
    feedback = ((feedback * 31 + c + i) & 0xff) >>> 0;
  }
  return plain;
}

function generateSalt4(): Uint8Array {
  const salt = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(salt);
  } else {
    const t = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
    salt[0] = (t >>> 24) & 0xff;
    salt[1] = (t >>> 16) & 0xff;
    salt[2] = (t >>> 8) & 0xff;
    salt[3] = t & 0xff;
  }
  return salt;
}

// Compact schema mapping for small, ultra-resilient QR payload size
const OVERRIDE_KEY_MAP: [keyof RigPartOverrides, string][] = [
  ['frameLengthMm', 'fl'],
  ['frameInnerWidthMm', 'fw'],
  ['wheelUprightHeightMm', 'uh'],
  ['wheelUprightZMm', 'uz'],
  ['wheelDeckHeightMm', 'wd'],
  ['wheelbaseTiltDeg', 'wt'],
  ['pedalUprightHeightMm', 'ph'],
  ['pedalOffsetZMm', 'pz'],
  ['pedalTiltDeg', 'pt'],
  ['seatRailHeightMm', 'sh'],
  ['seatOffsetZMm', 'sz'],
];

const POSTURE_ENCODE: Record<RigPostureStyle, string> = {
  rally: 'r',
  gt3: 'g',
  formula: 'f',
};
const POSTURE_DECODE: Record<string, RigPostureStyle> = {
  r: 'rally',
  g: 'gt3',
  f: 'formula',
};

const SEAT_MOUNT_ENCODE: Record<SeatMountType, string> = {
  direct: 'd',
  'longitudinal-riser': 'l',
  'transverse-riser': 't',
};
const SEAT_MOUNT_DECODE: Record<string, SeatMountType> = {
  d: 'direct',
  l: 'longitudinal-riser',
  t: 'transverse-riser',
};

interface CompactPayloadV1 {
  v: 1;
  ps: ProfileSeriesId;
  pf: ProfileFinish;
  d: [number, number, number, number, string, 0 | 1, 0 | 1];
  wb: string;
  wh?: [number, number, number];
  pm: string;
  st: (string | number | null)[];
  ov?: Record<string, number>;
  m: [0 | 1, 0 | 1, number, number, number, number, number, number, number, 0 | 1];
}

function packCompactJson(state: RigExportState): string {
  const ov: Record<string, number> = {};
  for (const [fullKey, shortKey] of OVERRIDE_KEY_MAP) {
    const val = state.overrides[fullKey];
    if (typeof val === 'number' && Number.isFinite(val)) {
      ov[shortKey] = val;
    }
  }

  const wheel = sanitizeSteeringWheelConfig(state.structure.wheel);
  const isCustomWheel =
    wheel.diameterMm !== DEFAULT_STEERING_WHEEL_CONFIG.diameterMm ||
    wheel.dishMm !== DEFAULT_STEERING_WHEEL_CONFIG.dishMm ||
    wheel.hubOffsetMm !== DEFAULT_STEERING_WHEEL_CONFIG.hubOffsetMm;

  const payload: CompactPayloadV1 = {
    v: 1,
    ps: state.profileSeries,
    pf: state.profileFinish,
    d: [
      state.driver.heightCm,
      state.driver.legLengthCm,
      state.driver.armLengthCm,
      state.driver.bellyDepthCm,
      POSTURE_ENCODE[state.driver.posture] ?? 'g',
      state.legManual ? 1 : 0,
      state.armManual ? 1 : 0,
    ],
    wb: state.wheelbaseId,
    ...(isCustomWheel
      ? { wh: [wheel.diameterMm, wheel.dishMm, wheel.hubOffsetMm] as [number, number, number] }
      : {}),
    pm: state.pedalModelId,
    st: [
      SEAT_MOUNT_ENCODE[state.structure.seat.mountType] ?? 'd',
      state.structure.seat.riserHeightMm,
      state.structure.seat.seatOwnHeightMm,
      state.structure.upright.mountPosition === 'side-outside' ? 's' : 't',
      state.structure.upright.topFastener === 'heavy-gusset' ? 'g' : 's',
      state.structure.upright.sideFastener === 'custom-plate' ? 'p' : 'g',
      state.structure.upright.sidePlateThicknessMm,
      state.structure.pedal.supportType === 'l-brackets' ? 'l' : '4',
      state.structure.pedal.deckType === 'premade-plate' ? 'p' : 'b',
      ...(state.structure.seat.seatBackReclineDeg !== null ||
      state.structure.seat.seatPanTiltDeg !== null ||
      (state.structure.pedal.faceAngleDeg !== null &&
        state.structure.pedal.faceAngleDeg !== undefined)
        ? [
            state.structure.seat.seatBackReclineDeg,
            state.structure.seat.seatPanTiltDeg,
            ...(state.structure.pedal.faceAngleDeg !== null &&
            state.structure.pedal.faceAngleDeg !== undefined
              ? [state.structure.pedal.faceAngleDeg]
              : []),
          ]
        : []),
    ],
    ...(Object.keys(ov).length > 0 ? { ov } : {}),
    m: [
      state.monitor.visible ? 1 : 0,
      state.monitor.isTripleMonitor ? 1 : 0,
      state.monitor.screenSize,
      state.monitor.aspectRatioA,
      state.monitor.aspectRatioB,
      state.monitor.curvature,
      state.monitor.tripleMonitorAngle,
      state.monitor.distanceToScreenCm,
      state.monitor.heightOffsetCm,
      state.monitor.applyTilt ? 1 : 0,
    ],
  };

  return JSON.stringify(payload);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function unpackCompactJson(jsonText: string): RigExportState {
  const raw = JSON.parse(jsonText) as Partial<CompactPayloadV1>;
  if (!raw || raw.v !== 1) {
    throw new Error('不支持的配置版本');
  }

  const profileSeries: ProfileSeriesId =
    raw.ps === '3090' || raw.ps === '4080' ? raw.ps : '4080';
  const profileFinish: ProfileFinish =
    raw.pf === 'black' || raw.pf === 'silver' ? raw.pf : 'silver';

  const d = Array.isArray(raw.d) ? raw.d : [];
  const heightCm = Math.round(clampNum(d[0], 150, 205, 175));
  const legManual = Boolean(d[5]);
  const armManual = Boolean(d[6]);
  const legLengthCm = Math.round(
    clampNum(d[1], 65, 110, estimateLegLengthCm(heightCm)),
  );
  const armLengthCm = Math.round(
    clampNum(d[2], 58, 98, estimateArmLengthCm(heightCm)),
  );
  const bellyDepthCm = Math.round(clampNum(d[3], 0, 12, 4));
  const posture: RigPostureStyle =
    typeof d[4] === 'string' && d[4] in POSTURE_DECODE ? POSTURE_DECODE[d[4]] : 'gt3';

  const wheelbaseId: WheelbaseId = WHEELBASE_SPECS.some((w) => w.id === raw.wb)
    ? (raw.wb as WheelbaseId)
    : DEFAULT_WHEELBASE_ID;
  const wh = Array.isArray(raw.wh) ? raw.wh : [];
  const wheel = sanitizeSteeringWheelConfig(
    wh.length > 0
      ? { diameterMm: wh[0], dishMm: wh[1], hubOffsetMm: wh[2] }
      : undefined,
  );
  const pedalModelId: PedalModelId =
    typeof raw.pm === 'string' && raw.pm in PEDAL_MODEL_SPECS
      ? (raw.pm as PedalModelId)
      : 'simagic-p2000';

  const st = Array.isArray(raw.st) ? raw.st : [];
  const mountType: SeatMountType =
    typeof st[0] === 'string' && st[0] in SEAT_MOUNT_DECODE
      ? SEAT_MOUNT_DECODE[st[0]]
      : DEFAULT_RIG_STRUCTURE_CONFIG.seat.mountType;
  const validRisers: SeatRiserHeightMm[] = [30, 40, 60, 80, 90];
  const riserHeightMm: SeatRiserHeightMm = validRisers.includes(
    Number(st[1]) as SeatRiserHeightMm,
  )
    ? (Number(st[1]) as SeatRiserHeightMm)
    : DEFAULT_RIG_STRUCTURE_CONFIG.seat.riserHeightMm;
  const seatOwnHeightMm =
    st[2] === null || st[2] === undefined
      ? null
      : Math.round(clampNum(st[2], 15, 240, 90));

  const uprightMount: UprightMountPosition = st[3] === 's' ? 'side-outside' : 'top-flush';
  const topFastener: UprightTopFastener =
    st[4] === 'g' ? 'heavy-gusset' : 'sandwich-plate';
  const sideFastener: UprightSideFastener =
    st[5] === 'p' ? 'custom-plate' : 'dual-gussets';
  const sidePlateThicknessMm = Math.round(clampNum(st[6], 4, 25, 10));

  const supportType: PedalSupportType = st[7] === 'l' ? 'l-brackets' : 'four-posts';
  const deckType: PedalDeckType = st[8] === 'p' ? 'premade-plate' : 'profile-box';

  const seatBackReclineDeg =
    st[9] === null || st[9] === undefined
      ? null
      : Math.round(clampNum(st[9], 5, 50, 16));
  const seatPanTiltDeg =
    st[10] === null || st[10] === undefined
      ? null
      : Math.round(clampNum(st[10], -6, 18, 0));
  const pedalFaceAngleDeg =
    st[11] === null || st[11] === undefined
      ? null
      : Math.round(clampNum(st[11], 55, 100, PEDAL_MODEL_SPECS[pedalModelId].faceAngleFromDeckDeg));

  const overrides: RigPartOverrides = { ...EMPTY_PART_OVERRIDES };
  if (raw.ov && typeof raw.ov === 'object') {
    for (const [fullKey, shortKey] of OVERRIDE_KEY_MAP) {
      const v = raw.ov[shortKey];
      if (typeof v === 'number' && Number.isFinite(v)) {
        overrides[fullKey] = v;
      }
    }
  }

  const m = Array.isArray(raw.m) ? raw.m : [];
  const monitor: RigMonitorConfig = {
    visible: m.length > 0 ? Boolean(m[0]) : DEFAULT_RIG_MONITOR_CONFIG.visible,
    isTripleMonitor:
      m.length > 1 ? Boolean(m[1]) : DEFAULT_RIG_MONITOR_CONFIG.isTripleMonitor,
    screenSize: Math.round(
      clampNum(m[2], 24, 65, DEFAULT_RIG_MONITOR_CONFIG.screenSize),
    ),
    aspectRatioA: clampNum(m[3], 1, 64, DEFAULT_RIG_MONITOR_CONFIG.aspectRatioA),
    aspectRatioB: clampNum(m[4], 1, 64, DEFAULT_RIG_MONITOR_CONFIG.aspectRatioB),
    curvature: clampNum(m[5], 0, 500, DEFAULT_RIG_MONITOR_CONFIG.curvature),
    tripleMonitorAngle: Math.round(
      clampNum(m[6], 15, 80, DEFAULT_RIG_MONITOR_CONFIG.tripleMonitorAngle),
    ),
    distanceToScreenCm: Math.round(
      clampNum(m[7], 40, 120, DEFAULT_RIG_MONITOR_CONFIG.distanceToScreenCm),
    ),
    heightOffsetCm: Math.round(
      clampNum(m[8], -20, 30, DEFAULT_RIG_MONITOR_CONFIG.heightOffsetCm),
    ),
    applyTilt: m.length > 9 ? Boolean(m[9]) : DEFAULT_RIG_MONITOR_CONFIG.applyTilt,
  };

  return {
    profileSeries,
    profileFinish,
    driver: {
      heightCm,
      legLengthCm,
      armLengthCm,
      bellyDepthCm,
      posture,
    },
    legManual,
    armManual,
    wheelbaseId,
    pedalModelId,
    structure: {
      seat: {
        mountType,
        riserHeightMm,
        seatOwnHeightMm,
        seatBackReclineDeg,
        seatPanTiltDeg,
      },
      upright: {
        mountPosition: uprightMount,
        topFastener,
        sideFastener,
        sidePlateThicknessMm,
      },
      pedal: { supportType, deckType, faceAngleDeg: pedalFaceAngleDeg },
      wheel,
    },
    overrides,
    monitor,
  };
}

/**
 * Serializes, encrypts (salted stream cipher + CRC32), and Base45-encodes the entire rig config
 * into a compact QR-Alphanumeric-friendly string prefixed with `SRIG1:`.
 */
export function encodeRigConfigToCode(state: RigExportState): string {
  const jsonText = packCompactJson(state);
  const plainBytes = new TextEncoder().encode(jsonText);
  const checksum = crc32(plainBytes);
  const salt = generateSalt4();
  const cipherBytes = encryptBytes(plainBytes, salt);

  const packet = new Uint8Array(1 + 4 + 4 + cipherBytes.length);
  packet[0] = PACKET_VERSION;
  packet.set(salt, 1);
  packet[5] = (checksum >>> 24) & 0xff;
  packet[6] = (checksum >>> 16) & 0xff;
  packet[7] = (checksum >>> 8) & 0xff;
  packet[8] = checksum & 0xff;
  packet.set(cipherBytes, 9);

  return CODE_PREFIX + base45Encode(packet);
}

/**
 * Decodes, decrypts, and verifies CRC32 integrity of a `SRIG1:` encrypted config string.
 */
export function decodeRigConfigFromCode(code: string): RigExportState {
  const trimmed = code.trim();
  if (!trimmed.startsWith(CODE_PREFIX)) {
    throw new Error('未识别到有效的 Sim Rig 配置码（需以 SRIG1: 开头）');
  }
  const packet = base45Decode(trimmed.slice(CODE_PREFIX.length));
  if (packet.length < 12) {
    throw new Error('配置码数据包不完整');
  }
  const version = packet[0];
  if (version !== PACKET_VERSION) {
    throw new Error(`不支持的配置码版本 v${version}`);
  }
  const salt = packet.subarray(1, 5);
  const expectedCrc =
    ((packet[5] << 24) | (packet[6] << 16) | (packet[7] << 8) | packet[8]) >>> 0;
  const cipherBytes = packet.subarray(9);
  const plainBytes = decryptBytes(cipherBytes, salt);
  const actualCrc = crc32(plainBytes);
  if (actualCrc !== expectedCrc) {
    throw new Error('配置码校验失败（可能损坏或非本工具导出）');
  }
  const jsonText = new TextDecoder().decode(plainBytes);
  return unpackCompactJson(jsonText);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法读取图片文件'));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const POSTURE_LABEL: Record<RigPostureStyle, string> = {
  rally: '拉力 / 街车',
  gt3: 'GT3 赛车',
  formula: '方程式躺姿',
};

const SEAT_MOUNT_LABEL: Record<SeatMountType, string> = {
  direct: '直装底盘',
  'longitudinal-riser': '纵向增高',
  'transverse-riser': '横向垫高',
};

/**
 * Generates a high-contrast, shareable Blueprint JPG containing:
 * - Crisp 3D render of the rig
 * - Human-readable spec sheet (driver, hardware, modular config, monitor, BOM totals)
 * - Pixel-aligned QR code (ECC Level Q = 25% damage tolerance, Alphanumeric Base45)
 *   carrying the encrypted full JSON config, engineered to survive JPEG compression & resizing.
 */
export async function renderBlueprintCardJpg(params: {
  rigSnapshotDataUrl: string;
  state: RigExportState;
  design: SolvedRigGeometry;
  jpegQuality?: number;
}): Promise<{ dataUrl: string; encryptedCode: string }> {
  const { rigSnapshotDataUrl, state, design, jpegQuality = 0.9 } = params;
  const encryptedCode = encodeRigConfigToCode(state);

  const W = 1440;
  const H = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器不支持 Canvas 2D 渲染');
  }

  // Background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);

  // Top Blueprint Header Bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, 78);

  const fontSans =
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 26px ${fontSans}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('SIM RIG 铝型材支架配置蓝图', 28, 30);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 14px ${fontSans}`;
  ctx.fillText(
    `${design.profile.label} · ${POSTURE_LABEL[design.posture]} · 外廓 ${design.frameLengthMm} × ${design.frameOuterWidthMm} mm · 总用料 ${design.bom.totalProfileMeters.toFixed(2)} m / 约 ${design.bom.totalProfileWeightKg.toFixed(1)} kg`,
    28,
    56,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#38bdf8';
  ctx.font = `600 14px ${fontSans}`;
  ctx.fillText('离线加密配置图 · 导入此图即可 100% 还原全部参数', W - 28, 32);
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 12px ${fontSans}`;
  const nowStr = new Date().toISOString().slice(0, 10);
  ctx.fillText(`导出日期 ${nowStr} · QR ECC-Q 25% 抗压缩`, W - 28, 54);
  ctx.textAlign = 'left';

  // Main 3D Snapshot Frame
  const imgBoxX = 24;
  const imgBoxY = 92;
  const imgBoxW = W - 48;
  const imgBoxH = 608;
  drawRoundedRect(ctx, imgBoxX, imgBoxY, imgBoxW, imgBoxH, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  const snapshotImg = await loadImageElement(rigSnapshotDataUrl);
  ctx.save();
  drawRoundedRect(ctx, imgBoxX + 1, imgBoxY + 1, imgBoxW - 2, imgBoxH - 2, 11);
  ctx.clip();
  const scale = Math.min(
    (imgBoxW - 12) / Math.max(snapshotImg.width, 1),
    (imgBoxH - 12) / Math.max(snapshotImg.height, 1),
  );
  const drawW = snapshotImg.width * scale;
  const drawH = snapshotImg.height * scale;
  const drawX = imgBoxX + (imgBoxW - drawW) / 2;
  const drawY = imgBoxY + (imgBoxH - drawH) / 2;
  ctx.drawImage(snapshotImg, drawX, drawY, drawW, drawH);
  ctx.restore();

  // Bottom Section: Left 3 Spec Columns + Right Pure-White Encrypted QR Box
  const botY = 716;
  const botH = 300;
  const qrBoxW = 304;
  const qrBoxX = W - 24 - qrBoxW;
  const specsTotalW = qrBoxX - 24 - 16;
  const colGap = 12;
  const colW = Math.floor((specsTotalW - colGap * 2) / 3);

  const wbSpec = getWheelbaseSpec(state.wheelbaseId);
  const pedalSpec = PEDAL_MODEL_SPECS[state.pedalModelId];
  const seatSummary =
    state.structure.seat.mountType === 'direct'
      ? `直装底盘 · 坐垫高 ${Math.round(design.seatCushionSurfaceYMm)} mm`
      : `${SEAT_MOUNT_LABEL[state.structure.seat.mountType]} ${state.structure.seat.riserHeightMm}mm · 坐垫 ${Math.round(design.seatCushionSurfaceYMm)} mm`;
  const uprightSummary =
    state.structure.upright.mountPosition === 'top-flush'
      ? `同宽顶装 · 平横梁 ${design.wheelCrossbeamLengthMm} mm`
      : `外侧齐底装 · 平横梁 ${design.wheelCrossbeamLengthMm} mm`;
  const pedalSupportSummary = `${
    state.structure.pedal.supportType === 'l-brackets' ? '4块L型多孔板' : '4根型材柱'
  } + ${state.structure.pedal.deckType === 'premade-plate' ? '自有底板' : '口字型材框'}`;

  const monitorTiltDeg =
    state.monitor.heightOffsetCm !== 0
      ? (Math.atan2(
          state.monitor.heightOffsetCm,
          Math.max(state.monitor.distanceToScreenCm, 10),
        ) *
          180) /
        Math.PI
      : 0;
  const monitorSummary = !state.monitor.visible
    ? '隐藏参考屏'
    : `${state.monitor.isTripleMonitor ? `三屏 ${state.monitor.tripleMonitorAngle}°` : '单屏'} · ${state.monitor.screenSize}" ${state.monitor.aspectRatioA}:${state.monitor.aspectRatioB} ${
        state.monitor.curvature > 0 ? `${state.monitor.curvature * 10}R` : '平面'
      }`;
  const monitorPosSummary = !state.monitor.visible
    ? '—'
    : `眼屏距 ${state.monitor.distanceToScreenCm} cm · 偏移 ${
        state.monitor.heightOffsetCm >= 0 ? '+' : ''
      }${state.monitor.heightOffsetCm} cm${
        state.monitor.heightOffsetCm !== 0
          ? ` (${state.monitor.applyTilt ? '倾角' : '建议'} ${monitorTiltDeg > 0 ? '+' : ''}${monitorTiltDeg.toFixed(1)}°)`
          : ''
      }`;

  const specCards: { title: string; rows: [string, string][] }[] = [
    {
      title: '1. 人体与坐姿指标',
      rows: [
        ['驾驶坐姿', POSTURE_LABEL[design.posture]],
        ['身高 / 腿 / 臂', `${state.driver.heightCm} / ${state.driver.legLengthCm} / ${state.driver.armLengthCm} cm`],
        ['肚腩厚度', `${state.driver.bellyDepthCm} cm`],
        ['膝 / 肘 / 踝角', `${design.ergonomics.kneeAngleDeg}° / ${design.ergonomics.elbowAngleDeg}° / ${design.ergonomics.ankleAngleDeg}°`],
        ['膝至横梁净空', `${design.ergonomics.kneeClearanceMm} mm`],
        ['坐垫离地 / 偏移', `${Math.round(design.seatCushionSurfaceYMm)} mm / ${design.seatOffsetZMm} mm`],
      ],
    },
    {
      title: '2. 模块化硬件结构',
      rows: [
        ['型材规格', `${design.profile.label} (${state.profileFinish === 'black' ? '黑' : '银'})`],
        ['直驱基座', wbSpec.name],
        [
          '方向盘 / 偏置',
          `Ø${design.wheelDiameterMm}mm · 凹 ${design.wheelDishMm} + Hub ${design.wheelHubOffsetMm}mm`,
        ],
        ['踏板型号', `${pedalSpec.shortName} (当前 ${design.pedalFaceAngleDeg}°)`],
        ['座椅模块', seatSummary],
        ['立柱 / 踏板架', `${uprightSummary} · ${pedalSupportSummary}`],
      ],
    },
    {
      title: '3. 尺寸 · 显示器 · BOM',
      rows: [
        ['日字底盘', `${design.frameLengthMm} × ${design.frameOuterWidthMm} mm (内宽 ${design.frameInnerWidthMm})`],
        ['立柱 / 横梁高', `${design.wheelUprightCutLengthMm} mm / ${design.wheelDeckHeightMm} mm (${design.wheelbaseTiltDeg}°)`],
        ['踏板高 / 倾角', `${Math.round(design.pedalDeckYMm)} mm / ${design.pedalTiltDeg}°`],
        ['显示器规格', monitorSummary],
        ['眼屏距 / 偏移', monitorPosSummary],
        ['型材总计', `${design.bom.totalPieceCount} 根 · ${design.bom.totalProfileMeters.toFixed(2)} m · 约 ${design.bom.totalProfileWeightKg.toFixed(1)} kg`],
      ],
    },
  ];

  specCards.forEach((card, idx) => {
    const cx = 24 + idx * (colW + colGap);
    drawRoundedRect(ctx, cx, botY, colW, botH, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 15px ${fontSans}`;
    ctx.fillText(card.title, cx + 14, botY + 24);

    ctx.strokeStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(cx + 12, botY + 40);
    ctx.lineTo(cx + colW - 12, botY + 40);
    ctx.stroke();

    card.rows.forEach(([k, v], rIdx) => {
      const ry = botY + 62 + rIdx * 38;
      ctx.fillStyle = '#64748b';
      ctx.font = `600 12px ${fontSans}`;
      ctx.fillText(k, cx + 14, ry);

      ctx.fillStyle = '#0f172a';
      ctx.font = `600 13px ${fontSans}`;
      // Truncate cleanly if a long wheelbase/summary exceeds column width
      const maxValW = colW - 28;
      let valText = v;
      while (ctx.measureText(valText).width > maxValW && valText.length > 4) {
        valText = `${valText.slice(0, -2)}…`;
      }
      ctx.fillText(valText, cx + 14, ry + 17);
    });
  });

  // Right Pure-White High-Contrast QR Box (Engineered for maximum JPEG survivability!)
  drawRoundedRect(ctx, qrBoxX, botY, qrBoxW, botH, 10);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#cbd5e1';
  ctx.stroke();

  // Render pixel-aligned QR code (ECC Level Q = 25% Reed-Solomon error correction!)
  const qr = QRCode.create(encryptedCode, { errorCorrectionLevel: 'Q' });
  const modCount = qr.modules.size;
  const quietModules = 4;
  const qrCanvasSize = 258;
  const totalMods = modCount + quietModules * 2;
  const cellPx = Math.max(2, Math.floor(qrCanvasSize / totalMods));
  const actualQrPx = cellPx * totalMods;
  const qrOriginX = Math.round(qrBoxX + (qrBoxW - actualQrPx) / 2);
  const qrOriginY = Math.round(botY + 8 + (qrCanvasSize - actualQrPx) / 2);

  // Pure white quiet zone
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrOriginX, qrOriginY, actualQrPx, actualQrPx);

  // Razor-sharp integer black modules
  ctx.fillStyle = '#000000';
  for (let row = 0; row < modCount; row++) {
    for (let col = 0; col < modCount; col++) {
      if (qr.modules.get(row, col)) {
        ctx.fillRect(
          qrOriginX + (col + quietModules) * cellPx,
          qrOriginY + (row + quietModules) * cellPx,
          cellPx,
          cellPx,
        );
      }
    }
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 12px ${fontSans}`;
  ctx.fillText('离线加密配置码（导入此 JPG 还原）', qrBoxX + qrBoxW / 2, botY + botH - 22);
  ctx.fillStyle = '#64748b';
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText(`SRIG v1 · ${modCount}×${modCount} ECC-Q · 抗压缩`, qrBoxX + qrBoxW / 2, botY + botH - 8);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
  return { dataUrl, encryptedCode };
}

function scanRegionWithJsQR(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  outW: number,
  outH: number,
  enhanceContrast = false,
): string | null {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(outW));
  c.height = Math.max(1, Math.round(outH));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = !enhanceContrast;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);

  const imageData = ctx.getImageData(0, 0, c.width, c.height);
  if (enhanceContrast) {
    // High-contrast grayscale stretch to rescue heavily compressed / blurry JPEG QR modules
    const data = imageData.data;
    let minL = 255;
    let maxL = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      if (lum < minL) minL = lum;
      if (lum > maxL) maxL = lum;
    }
    const span = Math.max(maxL - minL, 1);
    const mid = minL + span * 0.52;
    for (let i = 0; i < data.length; i += 4) {
      const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      const v = lum < mid ? 0 : 255;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }

  const found = jsQR(imageData.data, c.width, c.height, {
    inversionAttempts: 'dontInvert',
  });
  return found?.data ?? null;
}

/**
 * Offline multi-pass decoder: locates and decrypts the embedded `SRIG1:` QR code
 * from any exported JPG / PNG / WeChat-compressed image or cropped screenshot.
 */
export async function decodeBlueprintImage(
  fileOrDataUrl: File | Blob | string,
): Promise<RigExportState> {
  let objectUrl: string | null = null;
  try {
    const src =
      typeof fileOrDataUrl === 'string'
        ? fileOrDataUrl
        : (objectUrl = URL.createObjectURL(fileOrDataUrl));
    const img = await loadImageElement(src);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w < 32 || h < 32) {
      throw new Error('图片尺寸过小，无法识别配置码');
    }

    // Multi-pass scan order: fastest exact blueprint ROI first, then full image,
    // then upscaled & binarized fallbacks for heavily compressed / resized social-media JPGs.
    const roiX = Math.floor(w * 0.66);
    const roiY = Math.floor(h * 0.6);
    const roiW = w - roiX;
    const roiH = h - roiY;

    const passes: Array<() => string | null> = [
      // 1. Native bottom-right ROI (exact blueprint QR location)
      () => scanRegionWithJsQR(img, roiX, roiY, roiW, roiH, roiW, roiH, false),
      // 2. Full image native (or capped to 1600px max edge for fast jsQR decoding)
      () => {
        const scale = Math.min(1, 1600 / Math.max(w, h));
        return scanRegionWithJsQR(img, 0, 0, w, h, w * scale, h * scale, false);
      },
      // 3. Upscaled 1.6x bottom-right ROI (rescues WeChat/QQ downscaled thumbnails)
      () => scanRegionWithJsQR(img, roiX, roiY, roiW, roiH, roiW * 1.6, roiH * 1.6, false),
      // 4. Binarized bottom-right ROI at 1.6x (rescues heavy Q=35% JPEG ringing)
      () => scanRegionWithJsQR(img, roiX, roiY, roiW, roiH, roiW * 1.6, roiH * 1.6, true),
      // 5. Full image binarized at 1.25x (handles cropped QR screenshots with JPEG noise)
      () => {
        const scale = Math.min(1.5, 1400 / Math.max(w, h));
        return scanRegionWithJsQR(img, 0, 0, w, h, w * scale, h * scale, true);
      },
    ];

    for (const runPass of passes) {
      const code = runPass();
      if (code && code.trim().startsWith(CODE_PREFIX)) {
        return decodeRigConfigFromCode(code);
      }
    }

    throw new Error(
      '未在图片中识别到有效的支架加密配置码（请确认图片包含右下角完整二维码且未被过度裁切）',
    );
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
