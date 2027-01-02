export type CueKind =
  | 'correct'
  | 'incorrect'
  | 'mastered'
  | 'timer_stop'
  | 'milestone'
  | 'new_best'
  | 'toggle';

let sharedCtx: AudioContext | null = null;
let unlockBound = false;
let iosSwitchLabel: HTMLLabelElement | null = null;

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

/**
 * Unlocks Web Audio on the first real user tap/keypress so mobile Safari and
 * Chrome play subsequent chimes immediately without getting blocked.
 */
export function bindAudioUnlock(): void {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    }
  };
  window.addEventListener('pointerdown', unlock, {capture: true, passive: true});
  window.addEventListener('keydown', unlock, {capture: true, passive: true});
}

export function supportsNativeVibration(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/**
 * Modern iOS Safari (17.4+/18+) ignores navigator.vibrate() but triggers the
 * Taptic Engine when toggling a native <input type="checkbox" switch /> via label click.
 */
function triggerIosSwitchHaptic(): void {
  if (typeof document === 'undefined') return;
  try {
    if (!iosSwitchLabel) {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.position = 'fixed';
      label.style.left = '-9999px';
      label.style.top = '-9999px';
      label.style.width = '1px';
      label.style.height = '1px';
      label.style.opacity = '0';
      label.style.pointerEvents = 'none';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      label.appendChild(input);
      document.body.appendChild(label);
      iosSwitchLabel = label;
    }
    iosSwitchLabel.click();
  } catch {
    // ignore unsupported environments
  }
}

function fireHaptic(pattern: number | number[]): void {
  if (supportsNativeVibration()) {
    try {
      navigator.vibrate(pattern);
      return;
    } catch {
      // fall through to iOS switch attempt
    }
  }
  triggerIosSwitchHaptic();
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
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.025);
}

/** Triggers crisp synthesized Web Audio cues and guarded mobile haptics. */
export function playFeedbackCue(
  kind: CueKind,
  prefs: {sound?: boolean; haptic?: boolean},
): void {
  if (prefs.haptic !== false) {
    if (kind === 'milestone' || kind === 'mastered' || kind === 'new_best') {
      fireHaptic([22, 36, 30]);
    } else if (kind === 'incorrect') {
      fireHaptic([28, 30, 22]);
    } else if (kind === 'toggle') {
      fireHaptic(14);
    } else {
      fireHaptic(18);
    }
  }

  if (prefs.sound === false) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'correct') {
      playTone(ctx, 587.33, 0.11, 0, 0.12, 'sine');
      playTone(ctx, 880, 0.14, 0.05, 0.11, 'sine');
    } else if (kind === 'incorrect') {
      playTone(ctx, 220, 0.13, 0, 0.11, 'triangle');
      playTone(ctx, 174.61, 0.16, 0.065, 0.095, 'triangle');
    } else if (kind === 'mastered') {
      playTone(ctx, 523.25, 0.12, 0, 0.12, 'sine');
      playTone(ctx, 659.25, 0.12, 0.06, 0.12, 'sine');
      playTone(ctx, 1046.5, 0.2, 0.12, 0.14, 'sine');
    } else if (kind === 'new_best') {
      playTone(ctx, 659.25, 0.11, 0, 0.12, 'sine');
      playTone(ctx, 880, 0.12, 0.055, 0.13, 'sine');
      playTone(ctx, 1174.66, 0.22, 0.115, 0.15, 'sine');
    } else if (kind === 'milestone') {
      playTone(ctx, 523.25, 0.13, 0, 0.12, 'sine');
      playTone(ctx, 659.25, 0.13, 0.06, 0.12, 'sine');
      playTone(ctx, 783.99, 0.13, 0.12, 0.12, 'sine');
      playTone(ctx, 1046.5, 0.26, 0.18, 0.15, 'sine');
    } else if (kind === 'timer_stop') {
      playTone(ctx, 740, 0.08, 0, 0.1, 'sine');
    } else if (kind === 'toggle') {
      playTone(ctx, 660, 0.065, 0, 0.09, 'sine');
      playTone(ctx, 880, 0.075, 0.032, 0.07, 'sine');
    }
  } catch {
    // ignore Web Audio playback restrictions
  }
}

/** Fires a brief guarded vibration tick for sliding controls and scroll-wheel detents. */
export function playHapticTick(enabled: boolean, durationMs = 14): void {
  if (!enabled) return;
  const clamped = Math.max(10, Math.round(durationMs));
  fireHaptic(clamped);
}
