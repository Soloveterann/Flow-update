import {normalizeMoveToken} from './smartCube';

export type SmartCubeDriver = 'gan' | 'other';

export interface SmartCubeHardwareInfo {
  name?: string;
  firmware?: string;
  hardwareVersion?: string;
  gyroSupported?: boolean;
}

export interface SmartCubeMovePayload {
  move: string;
  hostTimestampMs: number;
  cubeTimestampMs: number | null;
}

export interface SmartCubeClientCallbacks {
  onMove: (payload: SmartCubeMovePayload) => void;
  onBattery?: (batteryPct: number) => void;
  onHardware?: (info: SmartCubeHardwareInfo) => void;
  onFacelets?: (facelets: string) => void;
  onDisconnect: (reason?: string) => void;
}

export interface SmartCubeSession {
  driver: SmartCubeDriver;
  deviceName: string;
  deviceMac: string | null;
  disconnect: () => Promise<void>;
  requestBattery?: () => Promise<void>;
  requestFacelets?: () => Promise<void>;
  resetState?: () => Promise<void>;
}

export type MacPromptHandler = (deviceName: string, isFallbackCall: boolean) => Promise<string | null>;

export function formatBluetoothError(err: unknown): string {
  if (!err) return 'Could not connect to the Smart Cube.';
  const message = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  const lower = `${name} ${message}`.toLowerCase();

  if (lower.includes('user cancelled') || lower.includes('user canceled') || name === 'NotFoundError') {
    return 'Pairing cancelled. Make sure your Smart Cube is awake (give it a turn) and try again.';
  }
  if (lower.includes('not supported') || lower.includes('bluetooth is not available') || lower.includes('globally disabled')) {
    return 'Web Bluetooth is unavailable in this browser. Try Chrome or Edge on desktop/Android, or Bluefy on iOS.';
  }
  if (lower.includes('securityerror') || lower.includes('permission')) {
    return 'Bluetooth permission was blocked by the browser. Allow Bluetooth access and retry.';
  }
  if (lower.includes('mac') && (lower.includes('cancel') || lower.includes('not provided') || lower.includes('required'))) {
    return 'Pairing stopped because no valid MAC address was entered for this GAN/MoYu cube.';
  }
  if (lower.includes('mac') || lower.includes('decrypt') || lower.includes('aes') || lower.includes('invalid key')) {
    return 'Could not decrypt cube data. Double-check the MAC address (format XX:XX:XX:XX:XX:XX) and reconnect.';
  }
  if (lower.includes('adapter') || lower.includes('powered off') || lower.includes('not available')) {
    return 'Bluetooth appears to be turned off on this device. Enable Bluetooth and try again.';
  }
  if (lower.includes('gatt') && lower.includes('disconnected')) {
    return 'The cube disconnected during setup. Wake the cube with a quick turn and try again.';
  }
  return message || 'Could not connect to the Smart Cube.';
}

/**
 * Connects to a real GAN Gen2/Gen3/Gen4, Monster Go 3Ai, or MoYu AI 2023 cube
 * via lazy-loaded `gan-web-bluetooth`.
 */
export async function connectGanSmartCube(
  callbacks: SmartCubeClientCallbacks,
  requestMac: MacPromptHandler,
): Promise<SmartCubeSession> {
  if (typeof navigator === 'undefined' || !('bluetooth' in navigator) || !navigator.bluetooth) {
    throw new Error('Web Bluetooth is not supported in this browser.');
  }

  const {connectGanCube} = await import('gan-web-bluetooth');

  let subscription: {unsubscribe: () => void} | null = null;
  let closed = false;

  const conn = await connectGanCube(async (device, isFallbackCall) => {
    return requestMac(device.name || 'GAN Smart Cube', Boolean(isFallbackCall));
  });

  const safeDisconnectCallback = (reason?: string) => {
    if (closed) return;
    closed = true;
    subscription?.unsubscribe();
    callbacks.onDisconnect(reason);
  };

  subscription = conn.events$.subscribe({
    next: event => {
      if (event.type === 'MOVE') {
        const move = normalizeMoveToken(event.move);
        if (move) {
          callbacks.onMove({
            move,
            hostTimestampMs: Date.now(),
            cubeTimestampMs: typeof event.cubeTimestamp === 'number' ? event.cubeTimestamp : null,
          });
        }
      } else if (event.type === 'BATTERY') {
        callbacks.onBattery?.(event.batteryLevel);
      } else if (event.type === 'HARDWARE') {
        callbacks.onHardware?.({
          name: event.hardwareName,
          firmware: event.softwareVersion,
          hardwareVersion: event.hardwareVersion,
          gyroSupported: event.gyroSupported,
        });
      } else if (event.type === 'FACELETS') {
        callbacks.onFacelets?.(event.facelets);
      } else if (event.type === 'DISCONNECT') {
        safeDisconnectCallback('Smart Cube disconnected.');
      }
    },
    error: err => {
      safeDisconnectCallback(formatBluetoothError(err));
    },
  });

  // Request initial real hardware details without failing pairing if a specific model omits a response.
  void conn.sendCubeCommand({type: 'REQUEST_HARDWARE'}).catch(() => {});
  void conn.sendCubeCommand({type: 'REQUEST_BATTERY'}).catch(() => {});
  void conn.sendCubeCommand({type: 'REQUEST_FACELETS'}).catch(() => {});

  return {
    driver: 'gan',
    deviceName: conn.deviceName || 'GAN Smart Cube',
    deviceMac: conn.deviceMAC || null,
    disconnect: async () => {
      if (closed) return;
      closed = true;
      subscription?.unsubscribe();
      await conn.disconnect().catch(() => {});
    },
    requestBattery: async () => {
      await conn.sendCubeCommand({type: 'REQUEST_BATTERY'}).catch(() => {});
    },
    requestFacelets: async () => {
      await conn.sendCubeCommand({type: 'REQUEST_FACELETS'}).catch(() => {});
    },
    resetState: async () => {
      await conn.sendCubeCommand({type: 'REQUEST_RESET'}).catch(() => {});
    },
  };
}

/**
 * Connects to GoCube, Rubik's Connected, Giiker, Xiaomi Mi, or legacy GAN 356i
 * via lazy-loaded `cubing/bluetooth`.
 */
export async function connectOtherSmartCube(
  callbacks: SmartCubeClientCallbacks,
): Promise<SmartCubeSession> {
  if (typeof navigator === 'undefined' || !('bluetooth' in navigator) || !navigator.bluetooth) {
    throw new Error('Web Bluetooth is not supported in this browser.');
  }

  const {connectSmartPuzzle} = await import('cubing/bluetooth');
  const puzzle = await connectSmartPuzzle();

  let closed = false;

  puzzle.addAlgLeafListener(event => {
    if (closed) return;
    const raw = event.latestAlgLeaf?.toString() || '';
    const move = normalizeMoveToken(raw);
    if (move) {
      callbacks.onMove({
        move,
        hostTimestampMs: Date.now(),
        cubeTimestampMs: typeof event.timeStamp === 'number' ? event.timeStamp : null,
      });
    }
  });

  return {
    driver: 'other',
    deviceName: puzzle.name() || 'Smart Cube',
    deviceMac: null,
    disconnect: async () => {
      if (closed) return;
      closed = true;
      try {
        puzzle.disconnect();
      } catch {
        // ignore disconnect errors
      }
    },
  };
}
