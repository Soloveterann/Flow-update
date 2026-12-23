import {useMemo, useState, type FormEvent} from 'react';
import {
  Battery,
  Bluetooth,
  BluetoothOff,
  Box,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Unplug,
  X,
} from 'lucide-react';
import {
  detectSmartCubeSupport,
  formatBatteryLabel,
  SMART_CUBE_COMPATIBILITY,
  SMART_CUBE_FEATURES,
} from '../../domain/smartCube';
import {useSmartCube} from '../../state/SmartCubeContext';
import type {OperatingMode} from '../../types';

export interface CubeModeCardProps {
  operatingMode: OperatingMode;
  onChangeMode: (mode: OperatingMode) => void;
}

export function CubeModeCard({operatingMode, onChangeMode}: CubeModeCardProps) {
  const capability = useMemo(() => detectSmartCubeSupport(), []);
  const smartCube = useSmartCube();

  const [macInput, setMacInput] = useState(smartCube.savedMac);
  const [macFeedback, setMacFeedback] = useState<{ok: boolean; text: string} | null>(null);

  const isConnected = smartCube.status === 'connected';
  const isConnecting = smartCube.status === 'connecting';
  const batteryText = formatBatteryLabel(smartCube.batteryPct);
  const recentMoves = smartCube.moves.slice(-16);

  const handleSaveMac = (ev: FormEvent) => {
    ev.preventDefault();
    const res = smartCube.setSavedMac(macInput);
    if (!res.ok) {
      setMacFeedback({ok: false, text: res.error || 'Enter a valid MAC address like AB:CD:EF:12:34:56.'});
      return;
    }
    setMacInput(res.normalized || '');
    setMacFeedback({
      ok: true,
      text: res.normalized ? `Saved ${res.normalized} locally.` : 'Cleared saved MAC address.',
    });
  };

  return (
    <section className="t-card p-5 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold t-text">Cube Mode &amp; Hardware</h2>
        <p className="text-xs t-muted leading-relaxed">
          Standard Mode gives you the complete F2L coaching experience on an ordinary cube. Smart Cube Mode adds optional real Web Bluetooth pairing.
        </p>
      </div>

      <div role="radiogroup" aria-label="Operating mode" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          role="radio"
          aria-checked={operatingMode === 'standard'}
          onClick={() => onChangeMode('standard')}
          className={`p-4 min-h-[76px] text-left transition-colors cursor-pointer space-y-1.5 ${
            operatingMode === 'standard' ? 't-btn-accent-soft' : 't-well-btn'
          }`}
          style={{borderRadius: 'var(--t-radius-well)'}}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold">
              <Box className="w-4 h-4 shrink-0" aria-hidden="true" />
              Standard Cube Mode
            </span>
            {operatingMode === 'standard' && (
              <span className="text-[11px] font-semibold">Active</span>
            )}
          </div>
          <p className="text-[11px] opacity-85 leading-relaxed">
            Default. Works offline with any ordinary Rubik&apos;s Cube — no Bluetooth, account, or extra hardware required.
          </p>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={operatingMode === 'smart'}
          onClick={() => onChangeMode('smart')}
          className={`p-4 min-h-[76px] text-left transition-colors cursor-pointer space-y-1.5 ${
            operatingMode === 'smart' ? 't-btn-accent-soft' : 't-well-btn'
          }`}
          style={{borderRadius: 'var(--t-radius-well)'}}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold">
              <Bluetooth className="w-4 h-4 shrink-0" aria-hidden="true" />
              Smart Cube Mode (Optional)
            </span>
            {isConnected ? (
              <span className="text-[11px] font-semibold text-emerald-500">Connected</span>
            ) : operatingMode === 'smart' ? (
              <span className="text-[11px] font-semibold">Selected</span>
            ) : null}
          </div>
          <p className="text-[11px] opacity-85 leading-relaxed">
            Pairs a real BLE Smart Cube (GAN, MoYu AI, GoCube, Giiker) for live moves, TPS, and split timing.
          </p>
        </button>
      </div>

      {isConnected && (
        <div className="t-well p-4 space-y-3" role="status" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold t-text">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                <span className="truncate">{smartCube.deviceName || 'Smart Cube'}</span>
                <span className="text-[11px] font-medium t-muted">
                  ({smartCube.driver === 'gan' ? 'GAN / MoYu BLE' : 'Web Bluetooth Puzzle'})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] t-muted font-mono">
                {smartCube.hardware?.name && <span>{smartCube.hardware.name}</span>}
                {batteryText && (
                  <span className="inline-flex items-center gap-1">
                    <Battery className="w-3.5 h-3.5" aria-hidden="true" />
                    Battery {batteryText}
                  </span>
                )}
                {smartCube.liveTps !== null && <span>{smartCube.liveTps.toFixed(1)} TPS</span>}
                <span>{smartCube.moves.length} moves</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {smartCube.driver === 'gan' && (
                <>
                  <button
                    type="button"
                    onClick={() => void smartCube.refreshBattery()}
                    className="t-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Refresh battery
                  </button>
                  <button
                    type="button"
                    onClick={() => void smartCube.resetCubeState()}
                    className="t-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Reset state
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void smartCube.disconnect()}
                className="t-btn-danger-outline inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold cursor-pointer"
              >
                <Unplug className="w-3.5 h-3.5" aria-hidden="true" />
                Disconnect
              </button>
            </div>
          </div>

          <div className="pt-2 border-t t-divider space-y-1">
            <div className="text-[11px] font-medium t-muted">Live moves (turn your cube to test)</div>
            <div className="font-mono text-xs t-text min-h-[20px] break-words">
              {recentMoves.length > 0 ? recentMoves.map(m => m.move).join(' ') : 'Waiting for first turn…'}
            </div>
          </div>
        </div>
      )}

      {operatingMode === 'standard' && !isConnected ? (
        <div className="t-well p-3.5 flex items-start gap-2.5 text-xs">
          <CheckCircle2 className="w-4 h-4 t-accent shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="font-semibold t-text">All training features ready offline</div>
            <p className="t-muted leading-relaxed">
              41 core cases, 54 advanced cases, 4 slot angles, timer with optional 15s inspection, metronome, coaching drills, and local progress analytics all work locally.
            </p>
          </div>
        </div>
      ) : null}

      {operatingMode === 'smart' && (
        <div className="space-y-3">
          {!isConnected && (
            <div className="t-well p-4 space-y-2 text-xs" role="status">
              <div className="flex items-center gap-2 font-semibold t-text">
                {capability.supported ? (
                  <Bluetooth className="w-4 h-4 t-accent shrink-0" aria-hidden="true" />
                ) : (
                  <BluetoothOff className="w-4 h-4 t-text-warn shrink-0" aria-hidden="true" />
                )}
                <span>{capability.title}</span>
              </div>
              <p className="t-muted leading-relaxed">{capability.summary}</p>
              <p className="t-muted leading-relaxed">{capability.guidance}</p>
            </div>
          )}

          {smartCube.error && (
            <div className="t-warn-banner p-3.5 flex items-start justify-between gap-2 text-xs" role="alert">
              <span className="t-text-warn leading-relaxed">{smartCube.error}</span>
              <button
                type="button"
                onClick={smartCube.clearError}
                aria-label="Dismiss Bluetooth error"
                className="shrink-0 t-text-warn hover:opacity-80 cursor-pointer p-0.5"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {!isConnected && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!capability.supported || isConnecting}
                onClick={() => void smartCube.connectGan()}
                className="t-btn-primary inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isConnecting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Bluetooth className="w-4 h-4" aria-hidden="true" />
                )}
                Connect GAN / MoYu AI Cube
              </button>

              <button
                type="button"
                disabled={!capability.supported || isConnecting}
                onClick={() => void smartCube.connectOther()}
                className="t-btn-secondary inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Bluetooth className="w-4 h-4" aria-hidden="true" />
                Connect GoCube / Giiker / Other
              </button>
            </div>
          )}

          <form onSubmit={handleSaveMac} className="t-well p-4 space-y-2">
            <label htmlFor="ganMacAddressInput" className="block text-xs font-semibold t-text">
              Optional GAN / MoYu MAC address (saved locally)
            </label>
            <p className="text-[11px] t-muted leading-relaxed">
              Most Chrome/Edge browsers hide the cube MAC address for privacy. You can pre-enter it here or wait until pairing asks. Tip: find it at <span className="font-mono">chrome://bluetooth-internals/#devices</span>.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <input
                id="ganMacAddressInput"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="AB:CD:EF:12:34:56"
                value={macInput}
                onChange={ev => {
                  setMacInput(ev.target.value);
                  if (macFeedback) setMacFeedback(null);
                }}
                className="t-input flex-1 min-w-[200px] min-h-[44px] px-3 py-2 font-mono text-xs"
              />
              <button
                type="submit"
                className="t-btn-secondary px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
              >
                Save MAC
              </button>
              {smartCube.savedMac && (
                <button
                  type="button"
                  onClick={() => {
                    smartCube.clearSavedMac();
                    setMacInput('');
                    setMacFeedback({ok: true, text: 'Cleared saved MAC address.'});
                  }}
                  className="t-well-btn px-3 min-h-[44px] text-xs font-medium cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            {macFeedback && (
              <p
                className={`text-[11px] ${macFeedback.ok ? 't-muted' : 't-text-warn'}`}
                role={macFeedback.ok ? 'status' : 'alert'}
              >
                {macFeedback.text}
              </p>
            )}
          </form>

          <div className="t-well p-4 space-y-3">
            <div className="text-xs font-semibold t-text">Supported Smart Cubes</div>
            <div className="space-y-2.5">
              {SMART_CUBE_COMPATIBILITY.map(group => (
                <div key={group.driver} className="space-y-0.5 text-xs">
                  <div className="font-semibold t-text">{group.title}</div>
                  <p className="t-muted leading-relaxed">{group.models}</p>
                  <p className="text-[11px] t-muted opacity-85">{group.note}</p>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t t-divider space-y-1.5">
              <div className="text-xs font-semibold t-text">What live pairing adds</div>
              <ul className="space-y-1 text-xs t-muted">
                {SMART_CUBE_FEATURES.map(item => (
                  <li key={item.title}>
                    <strong className="t-text font-medium">{item.title}:</strong> {item.detail}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {!isConnected && (
            <button
              type="button"
              onClick={() => onChangeMode('standard')}
              className="t-btn-secondary px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
            >
              Return to Standard Mode
            </button>
          )}
        </div>
      )}
    </section>
  );
}
