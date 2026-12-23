export type MetronomeSound = 'click' | 'wood' | 'beep';

export interface MetronomePrefs {
  sound: MetronomeSound;
  muted: boolean;
}

export interface ActiveAudioNode {
  osc: OscillatorNode;
  gain: GainNode;
}

const PREFS_KEY = 'f2lMetronomePrefs';

export function readMetronomePrefs(): MetronomePrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return {sound: 'click', muted: false};
    const p = JSON.parse(raw) as Partial<MetronomePrefs>;
    return {
      sound: p && (p.sound === 'click' || p.sound === 'wood' || p.sound === 'beep') ? p.sound : 'click',
      muted: !!(p && p.muted),
    };
  } catch {
    return {sound: 'click', muted: false};
  }
}

export function saveMetronomePrefs(prefs: MetronomePrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function stopScheduledAudioNodes(ctx: AudioContext | null, activeNodes: Set<ActiveAudioNode>): void {
  const now = ctx ? ctx.currentTime : 0;
  activeNodes.forEach(entry => {
    try {
      entry.gain.gain.cancelScheduledValues(now);
      entry.gain.gain.setValueAtTime(0.0001, now);
    } catch {
      // ignore gain cleanup error
    }
    try {
      entry.osc.stop(now + 0.001);
    } catch {
      // ignore osc stop error
    }
    try {
      entry.osc.disconnect();
    } catch {
      // ignore osc disconnect error
    }
    try {
      entry.gain.disconnect();
    } catch {
      // ignore gain disconnect error
    }
  });
  activeNodes.clear();
}

export function scheduleMetronomeOscillator(
  ctx: AudioContext,
  time: number,
  mode: MetronomeSound,
  activeNodes: Set<ActiveAudioNode>,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  let stopAt = time + 0.05;
  if (mode === 'wood') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, time);
    osc.frequency.exponentialRampToValueAtTime(510, time + 0.024);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.48, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.032);
    stopAt = time + 0.036;
  } else if (mode === 'beep') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.32, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    stopAt = time + 0.045;
  } else {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(840, time);
    osc.frequency.exponentialRampToValueAtTime(420, time + 0.032);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.42, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
  }
  osc.connect(gain);
  gain.connect(ctx.destination);
  const entry: ActiveAudioNode = {osc, gain};
  activeNodes.add(entry);
  osc.onended = () => {
    activeNodes.delete(entry);
    try {
      osc.disconnect();
    } catch {
      // ignore disconnect error
    }
    try {
      gain.disconnect();
    } catch {
      // ignore disconnect error
    }
  };
  osc.start(time);
  osc.stop(stopAt);
}
