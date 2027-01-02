import {useEffect, useState, type FormEvent} from 'react';
import {Bluetooth, X} from 'lucide-react';
import {useSmartCube} from '../state/SmartCubeContext';

export function SmartCubeMacModal() {
  const {macPrompt, submitMacPrompt, cancelMacPrompt} = useSmartCube();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (macPrompt.open) {
      setValue(macPrompt.initialValue || '');
      setError(null);
    }
  }, [macPrompt.open, macPrompt.initialValue]);

  useEffect(() => {
    if (!macPrompt.open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') cancelMacPrompt();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [macPrompt.open, cancelMacPrompt]);

  if (!macPrompt.open) return null;

  const handleSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const res = submitMacPrompt(value);
    if (!res.ok) {
      setError(res.error || 'Enter a valid MAC address like AB:CD:EF:12:34:56.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-cube-mac-title"
    >
      <form
        onSubmit={handleSubmit}
        className="t-card w-full max-w-md p-5 sm:p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 id="smart-cube-mac-title" className="text-base font-bold t-text inline-flex items-center gap-2">
              <Bluetooth className="w-4 h-4 t-accent shrink-0" aria-hidden="true" />
              Enter Smart Cube MAC address
            </h2>
            <p className="text-xs t-muted leading-relaxed">
              Your browser hid the Bluetooth address for <strong className="t-text">{macPrompt.deviceName}</strong>, which is needed to decrypt moves from GAN Gen2/Gen3/Gen4 and MoYu AI cubes.
            </p>
          </div>
          <button
            type="button"
            onClick={cancelMacPrompt}
            aria-label="Cancel MAC address prompt"
            className="t-well-btn w-9 h-9 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="smartCubeMacModalInput" className="block text-xs font-semibold t-text">
            MAC Address
          </label>
          <input
            id="smartCubeMacModalInput"
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="AB:CD:EF:12:34:56"
            value={value}
            onChange={ev => {
              setValue(ev.target.value);
              if (error) setError(null);
            }}
            className="t-input w-full min-h-[44px] px-3 py-2 font-mono text-sm"
          />
          {error ? (
            <p className="text-xs t-text-warn" role="alert">
              {error}
            </p>
          ) : (
            <p className="text-[11px] t-muted leading-relaxed">
              {macPrompt.isRetry
                ? 'That MAC address did not decrypt the cube. Check the address in chrome://bluetooth-internals/#devices and try again.'
                : 'On Chrome or Edge, open chrome://bluetooth-internals/#devices, find your cube, and copy its Address (saved locally for next time).'}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={cancelMacPrompt}
            className="t-btn-secondary px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="t-btn-primary px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            Connect Cube
          </button>
        </div>
      </form>
    </div>
  );
}
