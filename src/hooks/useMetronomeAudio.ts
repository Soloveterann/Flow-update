import {useCallback, useEffect, useRef, useState} from 'react';
import {clampBpm, MIN_BPM, STEP_BPM} from '../domain/lookahead';
import {
  readMetronomePrefs,
  saveMetronomePrefs,
  scheduleMetronomeOscillator,
  stopScheduledAudioNodes,
  type ActiveAudioNode,
  type MetronomePrefs,
  type MetronomeSound,
} from '../domain/metronomeAudio';

export type {MetronomeSound, MetronomePrefs};

export interface UseMetronomeAudioOptions {
  bpm: number;
  onChangePaceBpm: (bpm: number) => void;
  onNewScrambleRequested: () => void;
}

export function useMetronomeAudio({bpm: rawBpm, onChangePaceBpm, onNewScrambleRequested}: UseMetronomeAudioOptions) {
  const bpm = clampBpm(rawBpm);
  const [bpmDraft, setBpmDraft] = useState(() => String(bpm));
  const [isRunning, setIsRunning] = useState(false);
  const [prefs, setPrefs] = useState<MetronomePrefs>(readMetronomePrefs);
  const [audioError, setAudioError] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<{released?: boolean; release: () => Promise<void>} | null>(null);
  const isRunningRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const bpmRef = useRef(bpm);
  const soundRef = useRef<MetronomeSound>(prefs.sound);
  const mutedRef = useRef(prefs.muted);
  const isEditingBpmRef = useRef(false);
  const nextNoteTimeRef = useRef(0);
  const lastBeatTimeRef = useRef<number | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pulseClearTimerRef = useRef<number | null>(null);
  const beatQueueRef = useRef<number[]>([]);
  const activeNodesRef = useRef<Set<ActiveAudioNode>>(new Set());
  const indicatorRef = useRef<HTMLDivElement | null>(null);
  const repeatTimeoutRef = useRef<number | null>(null);
  const repeatIntervalRef = useRef<number | null>(null);
  const didPointerStepRef = useRef(false);
  const tapTimesRef = useRef<number[]>([]);

  bpmRef.current = bpm;
  soundRef.current = prefs.sound;
  mutedRef.current = prefs.muted;

  useEffect(() => {
    if (!isEditingBpmRef.current) setBpmDraft(String(bpm));
  }, [bpm]);

  const acquireWakeLock = useCallback(async () => {
    if (!isRunningRef.current) return;
    try {
      const nav = navigator as Navigator & {
        wakeLock?: {request: (type: 'screen') => Promise<{released?: boolean; release: () => Promise<void>}>};
      };
      if (typeof navigator !== 'undefined' && nav.wakeLock && typeof nav.wakeLock.request === 'function') {
        if (wakeLockRef.current && !wakeLockRef.current.released) return;
        const lock = await nav.wakeLock.request('screen');
        if (!isRunningRef.current) {
          lock.release().catch(() => {});
          return;
        }
        wakeLockRef.current = lock;
      }
    } catch {
      // ignore wakeLock errors
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (lock) {
      try {
        lock.release().catch(() => {});
      } catch {
        // ignore release errors
      }
    }
  }, []);

  const clearRepeat = useCallback(() => {
    if (repeatTimeoutRef.current !== null) {
      window.clearTimeout(repeatTimeoutRef.current);
      repeatTimeoutRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      window.clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
  }, []);

  const clearIndicator = useCallback(() => {
    if (pulseClearTimerRef.current !== null) {
      window.clearTimeout(pulseClearTimerRef.current);
      pulseClearTimerRef.current = null;
    }
    const el = indicatorRef.current;
    if (el) {
      el.classList.remove('is-pulsing');
      el.classList.remove('is-running');
    }
  }, []);

  const triggerPulse = useCallback(() => {
    const el = indicatorRef.current;
    if (!el || !isRunningRef.current) return;
    const dur = Math.max(55, Math.min(210, Math.round((60000 / bpmRef.current) * 0.65)));
    el.classList.remove('is-pulsing');
    void el.offsetWidth;
    el.classList.add('is-pulsing');
    if (pulseClearTimerRef.current !== null) window.clearTimeout(pulseClearTimerRef.current);
    pulseClearTimerRef.current = window.setTimeout(() => {
      if (indicatorRef.current) indicatorRef.current.classList.remove('is-pulsing');
      pulseClearTimerRef.current = null;
    }, dur);
  }, []);

  const stopActiveNodes = useCallback(() => {
    stopScheduledAudioNodes(audioCtxRef.current, activeNodesRef.current);
  }, []);

  const stopMetronome = useCallback(
    (closeContext = false) => {
      sessionTokenRef.current += 1;
      isRunningRef.current = false;
      if (schedulerTimerRef.current !== null) {
        window.clearInterval(schedulerTimerRef.current);
        schedulerTimerRef.current = null;
      }
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      beatQueueRef.current.length = 0;
      lastBeatTimeRef.current = null;
      stopActiveNodes();
      clearIndicator();
      releaseWakeLock();
      const ctx = audioCtxRef.current;
      if (ctx) {
        if (closeContext) {
          audioCtxRef.current = null;
          try {
            if (ctx.state !== 'closed') ctx.close().catch(() => {});
          } catch {
            // ignore context close errors
          }
        } else if (ctx.state === 'running') {
          try {
            ctx.suspend().catch(() => {});
          } catch {
            // ignore context suspend errors
          }
        }
      }
      setIsRunning(false);
    },
    [clearIndicator, releaseWakeLock, stopActiveNodes],
  );

  const runScheduler = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || !isRunningRef.current || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (nextNoteTimeRef.current < now - 0.25) {
      nextNoteTimeRef.current = now + 0.02;
      beatQueueRef.current.length = 0;
    }
    let guard = 0;
    while (nextNoteTimeRef.current < now + 0.1 && guard++ < 16) {
      const beatTime = nextNoteTimeRef.current;
      beatQueueRef.current.push(beatTime);
      if (!mutedRef.current) {
        scheduleMetronomeOscillator(ctx, beatTime, soundRef.current, activeNodesRef.current);
      }
      lastBeatTimeRef.current = beatTime;
      nextNoteTimeRef.current = beatTime + 60 / bpmRef.current;
    }
  }, []);

  const startVisualOnlyLoop = useCallback(
    (token: number) => {
      if (!isRunningRef.current || sessionTokenRef.current !== token) return;
      if (indicatorRef.current) indicatorRef.current.classList.add('is-running');
      let nextBeatMs = performance.now() + 30;
      const tick = (now: number) => {
        if (!isRunningRef.current || sessionTokenRef.current !== token) return;
        if (now >= nextBeatMs) {
          triggerPulse();
          nextBeatMs += 60000 / bpmRef.current;
          if (nextBeatMs < now) nextBeatMs = now + 60000 / bpmRef.current;
        }
        rafIdRef.current = window.requestAnimationFrame(tick);
      };
      rafIdRef.current = window.requestAnimationFrame(tick);
    },
    [triggerPulse],
  );

  const startLoops = useCallback(
    (ctx: AudioContext, token: number) => {
      if (!isRunningRef.current || sessionTokenRef.current !== token) return;
      if (indicatorRef.current) indicatorRef.current.classList.add('is-running');
      nextNoteTimeRef.current = ctx.currentTime + 0.03;
      lastBeatTimeRef.current = null;
      beatQueueRef.current.length = 0;
      runScheduler();
      schedulerTimerRef.current = window.setInterval(runScheduler, 25);
      const draw = () => {
        if (!isRunningRef.current || sessionTokenRef.current !== token) return;
        const now = ctx.currentTime;
        let hit = false;
        const q = beatQueueRef.current;
        while (q.length > 0 && q[0] <= now + 0.008) {
          q.shift();
          hit = true;
        }
        if (hit) triggerPulse();
        rafIdRef.current = window.requestAnimationFrame(draw);
      };
      rafIdRef.current = window.requestAnimationFrame(draw);
    },
    [runScheduler, triggerPulse],
  );

  const handleStart = useCallback(() => {
    if (isRunningRef.current) return;
    setAudioError(null);

    if (mutedRef.current) {
      const token = ++sessionTokenRef.current;
      isRunningRef.current = true;
      setIsRunning(true);
      void acquireWakeLock();
      startVisualOnlyLoop(token);
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) {
      setAudioError('Web Audio is unavailable in this browser. Switch to Visual Mute or use a modern browser.');
      return;
    }

    let ctx = audioCtxRef.current;
    try {
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioCtx();
        audioCtxRef.current = ctx;
      }
    } catch {
      setAudioError('Audio output failed to initialize. Retry or switch to Visual Mute.');
      return;
    }

    const token = ++sessionTokenRef.current;
    isRunningRef.current = true;
    setIsRunning(true);
    void acquireWakeLock();
    if (ctx.state === 'running') {
      startLoops(ctx, token);
    } else {
      ctx
        .resume()
        .then(() => startLoops(ctx!, token))
        .catch(() => {
          if (sessionTokenRef.current === token) {
            stopMetronome(false);
            setAudioError('Audio playback was blocked by your browser. Tap Retry Audio or use Visual Mute.');
          }
        });
    }
  }, [acquireWakeLock, startLoops, startVisualOnlyLoop, stopMetronome]);

  const handleStop = useCallback(() => stopMetronome(false), [stopMetronome]);

  const applyBpm = useCallback(
    (value: number) => {
      const next = clampBpm(value);
      if (next === bpmRef.current) return;
      bpmRef.current = next;
      if (!isEditingBpmRef.current) setBpmDraft(String(next));
      onChangePaceBpm(next);
      const ctx = audioCtxRef.current;
      if (isRunningRef.current && ctx && ctx.state === 'running' && lastBeatTimeRef.current !== null) {
        nextNoteTimeRef.current = Math.max(ctx.currentTime + 0.025, lastBeatTimeRef.current + 60 / next);
      }
    },
    [onChangePaceBpm],
  );

  const stepBpm = useCallback((delta: number) => applyBpm(bpmRef.current + delta), [applyBpm]);

  const startRepeat = useCallback(
    (delta: number) => (ev: React.PointerEvent<HTMLButtonElement>) => {
      if (ev.button !== undefined && ev.button !== 0) return;
      didPointerStepRef.current = true;
      clearRepeat();
      stepBpm(delta);
      repeatTimeoutRef.current = window.setTimeout(() => {
        repeatIntervalRef.current = window.setInterval(() => stepBpm(delta), 65);
      }, 360);
    },
    [clearRepeat, stepBpm],
  );

  const handleStepClick = useCallback(
    (delta: number) => () => {
      if (didPointerStepRef.current) {
        didPointerStepRef.current = false;
        return;
      }
      stepBpm(delta);
    },
    [stepBpm],
  );

  const handleBpmInputChange = useCallback(
    (ev: React.ChangeEvent<HTMLInputElement>) => {
      const raw = ev.target.value.replace(/[^0-9]/g, '').slice(0, 3);
      setBpmDraft(raw);
      if (raw !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= MIN_BPM) applyBpm(parsed);
      }
    },
    [applyBpm],
  );

  const commitBpmInput = useCallback(() => {
    isEditingBpmRef.current = false;
    const parsed = Number(bpmDraft);
    if (bpmDraft !== '' && Number.isFinite(parsed) && parsed >= MIN_BPM) {
      const clamped = clampBpm(parsed);
      applyBpm(clamped);
      setBpmDraft(String(clamped));
    } else {
      setBpmDraft(String(bpmRef.current));
    }
  }, [applyBpm, bpmDraft]);

  const handleSetSound = useCallback((sound: MetronomeSound) => {
    setPrefs(prev => {
      const next = {...prev, sound};
      saveMetronomePrefs(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setAudioError(null);
    setPrefs(prev => {
      const next = {...prev, muted: !prev.muted};
      mutedRef.current = next.muted;
      saveMetronomePrefs(next);
      if (next.muted) stopActiveNodes();
      return next;
    });
  }, [stopActiveNodes]);

  const enableVisualMute = useCallback(() => {
    setAudioError(null);
    setPrefs(prev => {
      const next = {...prev, muted: true};
      mutedRef.current = true;
      saveMetronomePrefs(next);
      stopActiveNodes();
      return next;
    });
  }, [stopActiveNodes]);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const list = tapTimesRef.current;
    if (list.length > 0 && now - list[list.length - 1] > 2500) list.length = 0;
    list.push(now);
    if (list.length > 7) list.shift();
    if (list.length >= 2) {
      let total = 0;
      for (let i = 1; i < list.length; i++) total += list[i] - list[i - 1];
      const avg = total / (list.length - 1);
      if (avg > 0) {
        isEditingBpmRef.current = false;
        const next = clampBpm(60000 / avg);
        applyBpm(next);
        setBpmDraft(String(next));
      }
    }
  }, [applyBpm]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && isRunningRef.current) void acquireWakeLock();
    };
    const onUp = () => clearRepeat();
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      const tag = target && target.tagName;
      const isRange = tag === 'INPUT' && (target as HTMLInputElement).type === 'range';
      if (!isRange && (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable)) return;
      const key = ev.key;
      if (ev.code === 'Space' || key === ' ') {
        ev.preventDefault();
        if (isRunningRef.current) stopMetronome(false);
        else handleStart();
      } else if (key === 'n' || key === 'N') {
        ev.preventDefault();
        stopMetronome(false);
        onNewScrambleRequested();
      } else if (key === 'm' || key === 'M') {
        ev.preventDefault();
        handleToggleMute();
      } else if (key === 't' || key === 'T') {
        ev.preventDefault();
        handleTapTempo();
      } else if (!isRange && (key === 'ArrowUp' || key === 'ArrowRight' || key === '+' || key === '=')) {
        ev.preventDefault();
        stepBpm(STEP_BPM);
      } else if (!isRange && (key === 'ArrowDown' || key === 'ArrowLeft' || key === '-' || key === '_')) {
        ev.preventDefault();
        stepBpm(-STEP_BPM);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
      clearRepeat();
      stopMetronome(true);
    };
  }, [acquireWakeLock, clearRepeat, handleStart, handleTapTempo, handleToggleMute, onNewScrambleRequested, stepBpm, stopMetronome]);

  return {
    bpm,
    bpmDraft,
    setBpmDraft,
    isEditingBpmRef,
    isRunning,
    prefs,
    audioError,
    clearAudioError: () => setAudioError(null),
    indicatorRef,
    handleStart,
    handleStop,
    stopMetronome,
    applyBpm,
    startRepeat,
    clearRepeat,
    handleStepClick,
    handleBpmInputChange,
    commitBpmInput,
    handleSetSound,
    handleToggleMute,
    enableVisualMute,
    handleTapTempo,
  };
}
