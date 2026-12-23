export type CueKind = 'correct' | 'incorrect' | 'mastered' | 'timer_stop' | 'milestone';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedCtx) sharedCtx = new Ctor();
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  durationSec: number,
  delaySec: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
) {
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

/** Triggers subtle synthesized Web Audio cues and guarded navigator.vibrate haptics. */
export function playFeedbackCue(
  kind: CueKind,
  prefs: {sound?: boolean; haptic?: boolean},
): void {
  if (prefs.haptic !== false && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (kind === 'milestone' || kind === 'mastered') navigator.vibrate([18, 40, 28]);
      else if (kind === 'incorrect') navigator.vibrate([26, 30, 18]);
      else navigator.vibrate(14);
    } catch {
      // ignore unsupported or blocked vibration
    }
  }

  if (prefs.sound === false) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'correct') {
      playTone(ctx, 587.33, 0.09, 0, 0.06, 'sine');
      playTone(ctx, 880, 0.12, 0.045, 0.05, 'sine');
    } else if (kind === 'incorrect') {
      playTone(ctx, 220, 0.12, 0, 0.055, 'triangle');
      playTone(ctx, 174.61, 0.14, 0.06, 0.045, 'triangle');
    } else if (kind === 'mastered') {
      playTone(ctx, 523.25, 0.11, 0, 0.06, 'sine');
      playTone(ctx, 659.25, 0.11, 0.06, 0.06, 'sine');
      playTone(ctx, 1046.5, 0.18, 0.12, 0.07, 'sine');
    } else if (kind === 'milestone') {
      playTone(ctx, 523.25, 0.12, 0, 0.06, 'sine');
      playTone(ctx, 659.25, 0.12, 0.06, 0.06, 'sine');
      playTone(ctx, 783.99, 0.12, 0.12, 0.06, 'sine');
      playTone(ctx, 1046.5, 0.24, 0.18, 0.075, 'sine');
    } else if (kind === 'timer_stop') {
      playTone(ctx, 740, 0.06, 0, 0.045, 'sine');
    }
  } catch {
    // ignore Web Audio playback restrictions
  }
}
