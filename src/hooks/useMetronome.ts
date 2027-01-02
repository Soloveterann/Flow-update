import {useCallback, useEffect, useRef, useState} from 'react';
import {
  bpmToIntervalMs,
  clampBpm,
  computeTapTempoBpm,
  loadMetronomePrefs,
  saveMetronomePrefs,
  scheduleMetronomeTick,
  type MetronomePrefs,
  type MetronomePreviewMode,
  type MetronomeSound,
  type ScrambleLength,
} from '../domain/metronome';

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.12;

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export interface UseMetronomeResult {
  prefs: MetronomePrefs;
  isRunning: boolean;
  beatCount: number;
  tapCount: number;
  setBpm: (next: number) => void;
  nudgeBpm: (delta: number) => void;
  setSound: (sound: MetronomeSound) => void;
  setHaptic: (enabled: boolean) => void;
  setPreviewMode: (mode: MetronomePreviewMode) => void;
  setScrambleLength: (length: ScrambleLength) => void;
  tapTempo: () => void;
  start: () => void;
  stop: () => void;
  toggle: () => void;
}

/**
 * Precision Web Audio lookahead metronome hook with drift-free hardware-clock
 * scheduling and synchronized visual beat triggers.
 */
export function useMetronome(): UseMetronomeResult {
  const [prefs, setPrefs] = useState<MetronomePrefs>(() => loadMetronomePrefs());
  const [isRunning, setIsRunning] = useState(false);
  const [beatCount, setBeatCount] = useState(0);
  const [tapCount, setTapCount] = useState(0);

  const prefsRef = useRef<MetronomePrefs>(prefs);
  prefsRef.current = prefs;

  const isRunningRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const visualTimeoutsRef = useRef<Set<number>>(new Set());
  const nextNoteTimeRef = useRef<number>(0);
  const tapHistoryRef = useRef<number[]>([]);
  const tapResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveMetronomePrefs(prefs);
  }, [prefs]);

  const clearScheduledTimers = useCallback(() => {
    if (schedulerTimerRef.current !== null) {
      window.clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    for (const id of visualTimeoutsRef.current) {
      window.clearTimeout(id);
    }
    visualTimeoutsRef.current.clear();
  }, []);

  const triggerBeatFeedback = useCallback(() => {
    setBeatCount(prev => prev + 1);
    if (
      prefsRef.current.haptic &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(10);
      } catch {
        // Ignore blocked/unsupported vibration
      }
    }
  }, []);

  const runFallbackLoop = useCallback(() => {
    if (!isRunningRef.current) return;
    triggerBeatFeedback();
    const intervalMs = bpmToIntervalMs(prefsRef.current.bpm);
    fallbackTimerRef.current = window.setTimeout(runFallbackLoop, intervalMs);
  }, [triggerBeatFeedback]);

  const runScheduler = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || !isRunningRef.current) return;

    while (nextNoteTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const scheduledTime = Math.max(nextNoteTimeRef.current, ctx.currentTime);
      scheduleMetronomeTick(ctx, scheduledTime, prefsRef.current.sound);

      const delayMs = Math.max(0, (scheduledTime - ctx.currentTime) * 1000);
      const tid = window.setTimeout(() => {
        visualTimeoutsRef.current.delete(tid);
        if (isRunningRef.current) triggerBeatFeedback();
      }, delayMs);
      visualTimeoutsRef.current.add(tid);

      nextNoteTimeRef.current = scheduledTime + 60 / clampBpm(prefsRef.current.bpm);
    }
  }, [triggerBeatFeedback]);

  const stop = useCallback(() => {
    isRunningRef.current = false;
    clearScheduledTimers();
    setIsRunning(false);
  }, [clearScheduledTimers]);

  const start = useCallback(() => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    setIsRunning(true);

    if (!audioCtxRef.current) {
      audioCtxRef.current = createAudioContext();
    }
    const ctx = audioCtxRef.current;
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      nextNoteTimeRef.current = ctx.currentTime + 0.03;
      runScheduler();
      schedulerTimerRef.current = window.setInterval(runScheduler, LOOKAHEAD_MS);
    } else {
      runFallbackLoop();
    }
  }, [runScheduler, runFallbackLoop]);

  const toggle = useCallback(() => {
    if (isRunningRef.current) stop();
    else start();
  }, [start, stop]);

  const setBpm = useCallback((next: number) => {
    const clamped = clampBpm(next);
    setPrefs(prev => (prev.bpm === clamped ? prev : {...prev, bpm: clamped}));
  }, []);

  const nudgeBpm = useCallback((delta: number) => {
    setPrefs(prev => {
      const clamped = clampBpm(prev.bpm + delta);
      return prev.bpm === clamped ? prev : {...prev, bpm: clamped};
    });
  }, []);

  const setSound = useCallback((sound: MetronomeSound) => {
    setPrefs(prev => (prev.sound === sound ? prev : {...prev, sound}));
  }, []);

  const setHaptic = useCallback((haptic: boolean) => {
    setPrefs(prev => (prev.haptic === haptic ? prev : {...prev, haptic}));
  }, []);

  const setPreviewMode = useCallback((previewMode: MetronomePreviewMode) => {
    setPrefs(prev => (prev.previewMode === previewMode ? prev : {...prev, previewMode}));
  }, []);

  const setScrambleLength = useCallback((scrambleLength: ScrambleLength) => {
    setPrefs(prev => (prev.scrambleLength === scrambleLength ? prev : {...prev, scrambleLength}));
  }, []);

  const tapTempo = useCallback(() => {
    const now = performance.now();
    const {taps, bpm} = computeTapTempoBpm(tapHistoryRef.current, now);
    tapHistoryRef.current = taps;
    setTapCount(taps.length);
    if (bpm !== null) {
      setPrefs(prev => ({...prev, bpm}));
    }
    if (tapResetTimerRef.current !== null) {
      window.clearTimeout(tapResetTimerRef.current);
    }
    tapResetTimerRef.current = window.setTimeout(() => {
      tapHistoryRef.current = [];
      setTapCount(0);
      tapResetTimerRef.current = null;
    }, 2100);
  }, []);

  useEffect(() => {
    return () => {
      isRunningRef.current = false;
      clearScheduledTimers();
      if (tapResetTimerRef.current !== null) {
        window.clearTimeout(tapResetTimerRef.current);
        tapResetTimerRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [clearScheduledTimers]);

  return {
    prefs,
    isRunning,
    beatCount,
    tapCount,
    setBpm,
    nudgeBpm,
    setSound,
    setHaptic,
    setPreviewMode,
    setScrambleLength,
    tapTempo,
    start,
    stop,
    toggle,
  };
}
