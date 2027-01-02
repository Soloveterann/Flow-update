import {useEffect, useState} from 'react';
import {X} from 'lucide-react';
import type {DialogConfig, ToastState} from '../types';

export interface ConfirmPromptDialogProps {
  dialog: DialogConfig | null;
  onClose: () => void;
}

export function ConfirmPromptDialog({dialog, onClose}: ConfirmPromptDialogProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dialog?.kind === 'prompt') {
      setValue(dialog.initialValue);
      setError(null);
    }
  }, [dialog]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, onClose]);

  if (!dialog) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="f2l-dialog-title"
    >
      <form
        onSubmit={ev => {
          ev.preventDefault();
          if (dialog.kind === 'confirm') {
            dialog.onConfirm();
            onClose();
            return;
          }
          const trimmed = value.trim();
          if (dialog.validate) {
            const msg = dialog.validate(trimmed);
            if (msg) {
              setError(msg);
              return;
            }
          }
          dialog.onConfirm(trimmed);
          onClose();
        }}
        onClick={ev => ev.stopPropagation()}
        className="t-card-solid w-full max-w-md p-6 shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-4">
          <h3 id="f2l-dialog-title" className="text-base font-semibold t-text text-balance">
            {dialog.title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="t-well-btn w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {dialog.kind === 'confirm' ? (
          <p className="text-sm t-muted leading-relaxed">{dialog.message}</p>
        ) : (
          <div className="space-y-2">
            <label htmlFor="f2l-dialog-input" className="block text-xs font-medium t-muted">
              {dialog.label}
            </label>
            <input
              id="f2l-dialog-input"
              autoFocus
              type="text"
              value={value}
              onChange={ev => {
                setValue(ev.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              className="t-input w-full min-h-[44px] px-3 py-2 text-sm font-mono"
            />
            {error && (
              <p role="alert" className="text-xs t-text-danger font-medium">
                {error}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="t-btn-secondary min-h-[44px] px-4 py-2 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className={
              dialog.kind === 'confirm' && dialog.tone === 'danger'
                ? 't-btn-danger min-h-[44px] px-4 py-2 text-xs font-semibold cursor-pointer'
                : 't-btn-primary min-h-[44px] px-4 py-2 text-xs font-semibold cursor-pointer'
            }
          >
            {dialog.confirmLabel || 'Confirm'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ToastBanner({toast}: {toast: ToastState | null}) {
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="t-card-solid fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-40 px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-2"
      style={
        toast.tone === 'success'
          ? {borderColor: 'var(--t-accent)', color: 'var(--t-accent-text)'}
          : toast.tone === 'error'
            ? {borderColor: 'var(--t-danger)', color: 'var(--t-danger)'}
            : undefined
      }
    >
      {toast.text}
    </div>
  );
}
