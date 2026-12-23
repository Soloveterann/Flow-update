import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {
  clearSavedMacAddress,
  computeLiveTps,
  getSavedMacAddress,
  normalizeMacAddress,
  saveMacAddress,
} from '../domain/smartCube';
import {
  connectGanSmartCube,
  connectOtherSmartCube,
  formatBluetoothError,
  type SmartCubeDriver,
  type SmartCubeHardwareInfo,
  type SmartCubeSession,
} from '../domain/smartCubeClient';

export type SmartCubeStatus = 'idle' | 'connecting' | 'connected' | 'error';

export interface SmartCubeMoveEntry {
  seq: number;
  move: string;
  hostTimestampMs: number;
  cubeTimestampMs: number | null;
}

export interface SmartCubeMacPromptState {
  open: boolean;
  deviceName: string;
  isRetry: boolean;
  initialValue: string;
}

export interface SmartCubeContextValue {
  status: SmartCubeStatus;
  driver: SmartCubeDriver | null;
  deviceName: string | null;
  deviceMac: string | null;
  hardware: SmartCubeHardwareInfo | null;
  batteryPct: number | null;
  error: string | null;
  savedMac: string;
  moves: SmartCubeMoveEntry[];
  attemptMoves: SmartCubeMoveEntry[];
  lastMove: SmartCubeMoveEntry | null;
  liveTps: number | null;
  macPrompt: SmartCubeMacPromptState;
  connectGan: () => Promise<boolean>;
  connectOther: () => Promise<boolean>;
  disconnect: () => Promise<void>;
  resetCubeState: () => Promise<void>;
  refreshBattery: () => Promise<void>;
  clearAttemptMoves: () => void;
  setSavedMac: (raw: string) => {ok: boolean; normalized?: string; error?: string};
  clearSavedMac: () => void;
  submitMacPrompt: (raw: string) => {ok: boolean; error?: string};
  cancelMacPrompt: () => void;
  clearError: () => void;
}

const MAX_MOVE_HISTORY = 160;
const INITIAL_MAC_PROMPT: SmartCubeMacPromptState = {
  open: false,
  deviceName: '',
  isRetry: false,
  initialValue: '',
};

const SmartCubeContext = createContext<SmartCubeContextValue | null>(null);

export function SmartCubeProvider({children}: {children: ReactNode}) {
  const [status, setStatus] = useState<SmartCubeStatus>('idle');
  const [driver, setDriver] = useState<SmartCubeDriver | null>(null);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [deviceMac, setDeviceMac] = useState<string | null>(null);
  const [hardware, setHardware] = useState<SmartCubeHardwareInfo | null>(null);
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedMac, setSavedMacState] = useState<string>(() => getSavedMacAddress());
  const [moves, setMoves] = useState<SmartCubeMoveEntry[]>([]);
  const [attemptMoves, setAttemptMoves] = useState<SmartCubeMoveEntry[]>([]);
  const [macPrompt, setMacPrompt] = useState<SmartCubeMacPromptState>(INITIAL_MAC_PROMPT);

  const sessionRef = useRef<SmartCubeSession | null>(null);
  const moveSeqRef = useRef(0);
  const savedMacRef = useRef(savedMac);
  savedMacRef.current = savedMac;
  const macResolverRef = useRef<((value: string | null) => void) | null>(null);
  const macAttemptsRef = useRef(0);

  const resetConnectedFields = useCallback(() => {
    setDriver(null);
    setDeviceName(null);
    setDeviceMac(null);
    setHardware(null);
    setBatteryPct(null);
  }, []);

  const closeMacPrompt = useCallback((resolvedValue: string | null) => {
    setMacPrompt(INITIAL_MAC_PROMPT);
    const resolve = macResolverRef.current;
    macResolverRef.current = null;
    resolve?.(resolvedValue);
  }, []);

  const handleMove = useCallback(
    (payload: {move: string; hostTimestampMs: number; cubeTimestampMs: number | null}) => {
      moveSeqRef.current += 1;
      const entry: SmartCubeMoveEntry = {
        seq: moveSeqRef.current,
        move: payload.move,
        hostTimestampMs: payload.hostTimestampMs,
        cubeTimestampMs: payload.cubeTimestampMs,
      };
      setMoves(prev => {
        const next = [...prev, entry];
        return next.length > MAX_MOVE_HISTORY ? next.slice(next.length - MAX_MOVE_HISTORY) : next;
      });
      setAttemptMoves(prev => {
        const next = [...prev, entry];
        return next.length > MAX_MOVE_HISTORY ? next.slice(next.length - MAX_MOVE_HISTORY) : next;
      });
    },
    [],
  );

  const handleDisconnectEvent = useCallback(
    (reason?: string) => {
      sessionRef.current = null;
      resetConnectedFields();
      setStatus(reason ? 'error' : 'idle');
      setError(reason || null);
    },
    [resetConnectedFields],
  );

  const disconnect = useCallback(async () => {
    closeMacPrompt(null);
    const current = sessionRef.current;
    sessionRef.current = null;
    if (current) {
      await current.disconnect();
    }
    resetConnectedFields();
    setMoves([]);
    setAttemptMoves([]);
    setStatus('idle');
    setError(null);
  }, [closeMacPrompt, resetConnectedFields]);

  const connectGan = useCallback(async (): Promise<boolean> => {
    if (sessionRef.current) {
      await sessionRef.current.disconnect();
      sessionRef.current = null;
    }
    setStatus('connecting');
    setError(null);
    setHardware(null);
    setBatteryPct(null);
    setMoves([]);
    setAttemptMoves([]);
    macAttemptsRef.current = 0;

    try {
      const session = await connectGanSmartCube(
        {
          onMove: handleMove,
          onBattery: pct => setBatteryPct(pct),
          onHardware: info => setHardware(info),
          onDisconnect: handleDisconnectEvent,
        },
        async (name, isFallbackCall) => {
          const stored = normalizeMacAddress(savedMacRef.current);
          if (!isFallbackCall) {
            // Let gan-web-bluetooth try reading MAC from BLE advertisements first;
            // only fall back to the saved MAC or user prompt if the browser hides it.
            return stored || null;
          }
          if (stored && macAttemptsRef.current === 0) {
            macAttemptsRef.current += 1;
            return stored;
          }
          return new Promise<string | null>(resolve => {
            macResolverRef.current = resolve;
            setMacPrompt({
              open: true,
              deviceName: name,
              isRetry: macAttemptsRef.current > 0,
              initialValue: stored || '',
            });
          });
        },
      );

      sessionRef.current = session;
      setDriver(session.driver);
      setDeviceName(session.deviceName);
      setDeviceMac(session.deviceMac);
      if (session.deviceMac && normalizeMacAddress(session.deviceMac)) {
        const saved = saveMacAddress(session.deviceMac);
        if (saved) setSavedMacState(saved);
      }
      setStatus('connected');
      return true;
    } catch (err) {
      closeMacPrompt(null);
      resetConnectedFields();
      setStatus('error');
      setError(formatBluetoothError(err));
      return false;
    }
  }, [closeMacPrompt, handleDisconnectEvent, handleMove, resetConnectedFields]);

  const connectOther = useCallback(async (): Promise<boolean> => {
    if (sessionRef.current) {
      await sessionRef.current.disconnect();
      sessionRef.current = null;
    }
    setStatus('connecting');
    setError(null);
    setHardware(null);
    setBatteryPct(null);
    setMoves([]);
    setAttemptMoves([]);

    try {
      const session = await connectOtherSmartCube({
        onMove: handleMove,
        onDisconnect: handleDisconnectEvent,
      });
      sessionRef.current = session;
      setDriver(session.driver);
      setDeviceName(session.deviceName);
      setDeviceMac(null);
      setStatus('connected');
      return true;
    } catch (err) {
      resetConnectedFields();
      setStatus('error');
      setError(formatBluetoothError(err));
      return false;
    }
  }, [handleDisconnectEvent, handleMove, resetConnectedFields]);

  const resetCubeState = useCallback(async () => {
    setAttemptMoves([]);
    if (sessionRef.current?.resetState) {
      await sessionRef.current.resetState();
    }
  }, []);

  const refreshBattery = useCallback(async () => {
    if (sessionRef.current?.requestBattery) {
      await sessionRef.current.requestBattery();
    }
  }, []);

  const clearAttemptMoves = useCallback(() => {
    setAttemptMoves([]);
  }, []);

  const setSavedMac = useCallback((raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      clearSavedMacAddress();
      setSavedMacState('');
      return {ok: true, normalized: ''};
    }
    const normalized = saveMacAddress(trimmed);
    if (!normalized) {
      return {ok: false, error: 'Enter a valid 12-hex-digit MAC address like AB:CD:EF:12:34:56.'};
    }
    setSavedMacState(normalized);
    return {ok: true, normalized};
  }, []);

  const clearSavedMac = useCallback(() => {
    clearSavedMacAddress();
    setSavedMacState('');
  }, []);

  const submitMacPrompt = useCallback(
    (raw: string) => {
      const normalized = normalizeMacAddress(raw);
      if (!normalized) {
        return {ok: false, error: 'Enter a valid MAC address like AB:CD:EF:12:34:56.'};
      }
      macAttemptsRef.current += 1;
      saveMacAddress(normalized);
      setSavedMacState(normalized);
      closeMacPrompt(normalized);
      return {ok: true};
    },
    [closeMacPrompt],
  );

  const cancelMacPrompt = useCallback(() => {
    closeMacPrompt(null);
  }, [closeMacPrompt]);

  const clearError = useCallback(() => {
    setError(null);
    setStatus(prev => (prev === 'error' ? 'idle' : prev));
  }, []);

  useEffect(() => {
    return () => {
      const current = sessionRef.current;
      sessionRef.current = null;
      if (current) {
        void current.disconnect();
      }
      macResolverRef.current?.(null);
      macResolverRef.current = null;
    };
  }, []);

  const lastMove = moves.length > 0 ? moves[moves.length - 1] : null;
  const liveTps = useMemo(() => {
    const source = attemptMoves.length >= 2 ? attemptMoves : moves.slice(-16);
    return computeLiveTps(source.map(m => m.hostTimestampMs));
  }, [attemptMoves, moves]);

  const value = useMemo<SmartCubeContextValue>(
    () => ({
      status,
      driver,
      deviceName,
      deviceMac,
      hardware,
      batteryPct,
      error,
      savedMac,
      moves,
      attemptMoves,
      lastMove,
      liveTps,
      macPrompt,
      connectGan,
      connectOther,
      disconnect,
      resetCubeState,
      refreshBattery,
      clearAttemptMoves,
      setSavedMac,
      clearSavedMac,
      submitMacPrompt,
      cancelMacPrompt,
      clearError,
    }),
    [
      status,
      driver,
      deviceName,
      deviceMac,
      hardware,
      batteryPct,
      error,
      savedMac,
      moves,
      attemptMoves,
      lastMove,
      liveTps,
      macPrompt,
      connectGan,
      connectOther,
      disconnect,
      resetCubeState,
      refreshBattery,
      clearAttemptMoves,
      setSavedMac,
      clearSavedMac,
      submitMacPrompt,
      cancelMacPrompt,
      clearError,
    ],
  );

  return <SmartCubeContext.Provider value={value}>{children}</SmartCubeContext.Provider>;
}

export function useSmartCube(): SmartCubeContextValue {
  const ctx = useContext(SmartCubeContext);
  if (!ctx) {
    throw new Error('useSmartCube must be used within a SmartCubeProvider.');
  }
  return ctx;
}
