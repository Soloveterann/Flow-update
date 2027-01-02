import {parseMove, verifyF2LStatus, type F2LVerificationStatus} from './cube';

export type SmartCubeSupportStatus = 'supported' | 'ios-unsupported' | 'browser-unsupported' | 'insecure-context';

export interface SmartCubeCapability {
  status: SmartCubeSupportStatus;
  supported: boolean;
  isIos: boolean;
  hasWebBluetooth: boolean;
  isSecureContext: boolean;
  title: string;
  summary: string;
  guidance: string;
}

export const SMART_CUBE_MAC_STORAGE_KEY = 'f2lSmartCubeMac';

/**
 * Inspects real runtime APIs to determine whether Web Bluetooth Smart Cube
 * hardware communication can be attempted in this browser.
 * Never simulates a connection or reports fake support.
 */
export function detectSmartCubeSupport(
  nav: {bluetooth?: unknown; userAgent?: string; maxTouchPoints?: number; platform?: string} | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined,
  win: {isSecureContext?: boolean} | undefined = typeof window !== 'undefined' ? window : undefined,
): SmartCubeCapability {
  const ua = (nav?.userAgent || '').toLowerCase();
  const platform = (nav?.platform || '').toLowerCase();
  const maxTouchPoints = typeof nav?.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0;
  const isIos = /iphone|ipad|ipod/.test(ua) || (platform === 'macintel' && maxTouchPoints > 1);
  const hasWebBluetooth = Boolean(nav && 'bluetooth' in nav && nav.bluetooth);
  const isSecureContext = win ? Boolean(win.isSecureContext) : false;

  if (isIos && !hasWebBluetooth) {
    return {
      status: 'ios-unsupported',
      supported: false,
      isIos: true,
      hasWebBluetooth: false,
      isSecureContext,
      title: 'Web Bluetooth unavailable in this iOS browser',
      summary:
        'Apple restricts Web Bluetooth in Safari and standard iOS browsers, so direct Smart Cube pairing is not exposed here.',
      guidance:
        'Keep using Standard Mode on any physical cube, or open Flow in the Bluefy Web Bluetooth browser on iOS (or Chrome/Edge on desktop or Android) to pair a real Smart Cube.',
    };
  }

  if (!isSecureContext) {
    return {
      status: 'insecure-context',
      supported: false,
      isIos,
      hasWebBluetooth,
      isSecureContext: false,
      title: 'Secure HTTPS connection required',
      summary: 'Web Bluetooth can only run on HTTPS pages (or localhost during development).',
      guidance: 'Open Flow over HTTPS to pair a Smart Cube. Standard Mode works offline anytime.',
    };
  }

  if (!hasWebBluetooth) {
    return {
      status: 'browser-unsupported',
      supported: false,
      isIos,
      hasWebBluetooth: false,
      isSecureContext: true,
      title: 'Web Bluetooth not supported in this browser',
      summary:
        'This browser does not expose navigator.bluetooth, which is required to communicate directly with BLE Smart Cubes.',
      guidance:
        'Standard Mode includes every case, drill, timer, and coaching lesson without extra hardware. Smart Cube pairing requires Chrome, Edge, or another Web Bluetooth-capable browser on desktop or Android.',
    };
  }

  return {
    status: 'supported',
    supported: true,
    isIos,
    hasWebBluetooth: true,
    isSecureContext: true,
    title: 'Web Bluetooth ready for Smart Cube pairing',
    summary:
      'Your browser supports Web Bluetooth. Connect a compatible physical Smart Cube below to capture live moves, battery level, and real recognition/execution splits.',
    guidance:
      'All connections are real Bluetooth Low Energy sessions — Flow never simulates devices or invents move telemetry. Standard Mode stays available anytime.',
  };
}

export const SMART_CUBE_COMPATIBILITY: Array<{
  driver: 'gan' | 'other';
  title: string;
  models: string;
  note: string;
}> = [
  {
    driver: 'gan',
    title: 'GAN / Monster Go / MoYu AI',
    models:
      'GAN12 ui, GAN12 ui FreePlay, GAN12 ui Maglev, GAN14 ui FreePlay, GAN Mini ui FreePlay, GAN356 i Carry / Carry S / Carry 2, GAN356 i 3, Monster Go 3Ai, MoYu AI 2023',
    note: 'Uses GAN Gen2/Gen3/Gen4 encrypted BLE protocol. Some browsers hide the cube MAC address and will ask you to enter it once.',
  },
  {
    driver: 'other',
    title: 'GoCube / Giiker / Legacy GAN',
    models: "GoCube, Rubik's Connected, Giiker Supercube, Xiaomi Mi Smart Cube, legacy GAN 356i (Gen1)",
    note: 'Uses standard Web Bluetooth puzzle discovery.',
  },
];

export const SMART_CUBE_FEATURES: Array<{title: string; detail: string}> = [
  {
    title: 'Real-time move capture',
    detail: 'Live turn stream and real move counts directly from your cube sensors.',
  },
  {
    title: 'Measured recognition & execution splits',
    detail: 'Pause-before-first-turn recognition time separated from turn execution time.',
  },
  {
    title: 'Live TPS & F2L solve detection',
    detail: 'Turns per second from real timestamps, plus automatic F2L completion detection in drills.',
  },
];

/**
 * Normalizes a Bluetooth MAC address into uppercase colon-separated form (XX:XX:XX:XX:XX:XX).
 * Accepts bare 12 hex digits or strings separated by ":" or "-".
 * Returns null if the input is not a valid 48-bit MAC address.
 */
export function normalizeMacAddress(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/[^0-9A-F]/g, '');
  if (cleaned.length !== 12) return null;
  if (!/^[0-9A-F]{12}$/.test(cleaned)) return null;
  const parts: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    parts.push(cleaned.slice(i, i + 2));
  }
  return parts.join(':');
}

export function getSavedMacAddress(storage?: Pick<Storage, 'getItem'> | null): string {
  const store = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  if (!store) return '';
  try {
    const raw = store.getItem(SMART_CUBE_MAC_STORAGE_KEY) || '';
    return normalizeMacAddress(raw) || '';
  } catch {
    return '';
  }
}

export function saveMacAddress(raw: string, storage?: Pick<Storage, 'setItem'> | null): string | null {
  const normalized = normalizeMacAddress(raw);
  if (!normalized) return null;
  const store = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  if (store) {
    try {
      store.setItem(SMART_CUBE_MAC_STORAGE_KEY, normalized);
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

export function clearSavedMacAddress(storage?: Pick<Storage, 'removeItem'> | null): void {
  const store = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage;
  if (!store) return;
  try {
    store.removeItem(SMART_CUBE_MAC_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Computes real turns per second (TPS) from actual move timestamps.
 * Returns null when fewer than 2 moves exist or elapsed duration is <= 0.
 */
export function computeLiveTps(timestampsMs: number[]): number | null {
  if (timestampsMs.length < 2) return null;
  const first = timestampsMs[0];
  const last = timestampsMs[timestampsMs.length - 1];
  const elapsedMs = last - first;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return null;
  const tps = (timestampsMs.length / elapsedMs) * 1000;
  return Number.isFinite(tps) && tps > 0 ? Math.round(tps * 10) / 10 : null;
}

/**
 * Computes real recognition and execution splits from attempt start time
 * and actual hardware move timestamps.
 */
export function computeSplitFromMoves(
  readyAtMs: number | null,
  moveTimestampsMs: number[],
  finishedAtMs?: number | null,
): {recognitionMs: number | null; executionMs: number | null; totalMs: number | null} {
  if (moveTimestampsMs.length === 0) {
    return {recognitionMs: null, executionMs: null, totalMs: null};
  }
  const firstMove = moveTimestampsMs[0];
  const lastMove = finishedAtMs && finishedAtMs >= firstMove ? finishedAtMs : moveTimestampsMs[moveTimestampsMs.length - 1];
  const recognitionMs =
    readyAtMs !== null && Number.isFinite(readyAtMs) && firstMove >= readyAtMs
      ? Math.round(firstMove - readyAtMs)
      : null;
  const executionMs = lastMove >= firstMove ? Math.round(lastMove - firstMove) : 0;
  const totalMs =
    recognitionMs !== null ? recognitionMs + executionMs : executionMs;
  return {recognitionMs, executionMs, totalMs};
}

export function formatBatteryLabel(pct: number | null): string | null {
  if (pct === null || !Number.isFinite(pct)) return null;
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  return `${clamped}%`;
}

export function normalizeMoveToken(raw: string): string | null {
  const token = raw.trim();
  if (!token) return null;
  return parseMove(token) ? token : null;
}

/**
 * Checks whether a sequence of real captured cube moves solves the target F2L state
 * from the active drill setup (invariant to whole-cube rotations).
 */
export function checkLiveMovesSolveF2L(setup: string, liveMoves: string[]): F2LVerificationStatus {
  if (liveMoves.length === 0) return 'invalid';
  return verifyF2LStatus(setup, liveMoves.join(' '));
}

export function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  return `${(ms / 1000).toFixed(2)}s`;
}
