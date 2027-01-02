import {useEffect, useState} from 'react';
import {F2L_INSTALL_GUIDE_EVENT, useF2LPWA} from '../hooks/usePwa';

const APPLE_TOUCH_ICON_SRC = './icons/apple-touch-icon.png';

export function PwaSettingsInstallCard() {
  const {isInstalled, isInstallable, isIOS, triggerInstall} = useF2LPWA();
  if (isInstalled || (!isInstallable && !isIOS)) return null;

  return (
    <section className="t-card pwa-install-card">
      <div className="pwa-install-meta">
        <img
          src={APPLE_TOUCH_ICON_SRC}
          alt="F2L Flow icon"
          className="pwa-install-thumb"
          width={48}
          height={48}
        />
        <div className="min-w-0">
          <div className="text-sm font-semibold t-text">
            {isIOS ? 'Add to iPhone Home Screen' : 'Install F2L Flow'}
          </div>
          <div className="text-xs t-muted mt-0.5">
            Launch full-screen like a native app and practice offline anywhere.
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={triggerInstall}
        className="t-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer shrink-0"
      >
        {isIOS ? 'How to Install' : 'Install App'}
      </button>
    </section>
  );
}

export function PwaOverlays() {
  const {platformKind} = useF2LPWA();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(F2L_INSTALL_GUIDE_EVENT, onOpen);
    return () => window.removeEventListener(F2L_INSTALL_GUIDE_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {open && (
        <div
          className="ios-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={ev => {
            if (ev.target === ev.currentTarget) setOpen(false);
          }}
        >
          <div className="ios-sheet">
            <div className="ios-sheet-handle" aria-hidden="true" />
            <div className="ios-sheet-head">
              <img
                src={APPLE_TOUCH_ICON_SRC}
                alt="F2L Flow icon"
                className="ios-sheet-icon"
                width={54}
                height={54}
              />
              <div>
                <h2 id="ios-install-title" className="ios-sheet-title">
                  Add F2L Flow to Home Screen
                </h2>
                <p className="ios-sheet-sub">
                  Full-screen launch with full offline support for all 41 cases and the metronome.
                </p>
              </div>
            </div>

            {platformKind === 'ios-other' && (
              <div className="ios-sheet-note">
                Apple requires <strong>Safari</strong> to install Home Screen apps. Copy this link and open it in Safari first.
              </div>
            )}

            <ol className="ios-sheet-steps">
              <li className="ios-sheet-step">
                <span className="ios-sheet-ico" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    width={18}
                    height={18}
                  >
                    <path d="M12 3v12" />
                    <path d="m8 7 4-4 4 4" />
                    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
                  </svg>
                </span>
                <span>
                  Tap the <strong>Share</strong> button in Safari’s toolbar.
                </span>
              </li>
              <li className="ios-sheet-step">
                <span className="ios-sheet-ico" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    width={18}
                    height={18}
                  >
                    <rect x={3.5} y={3.5} width={17} height={17} rx={4} />
                    <path d="M12 8v8" />
                    <path d="M8 12h8" />
                  </svg>
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="ios-sheet-step">
                <span className="ios-sheet-ico" aria-hidden="true">
                  3
                </span>
                <span>
                  Tap <strong>Add</strong> in the top-right corner to finish.
                </span>
              </li>
            </ol>

            <button type="button" onClick={() => setOpen(false)} className="ios-sheet-cta t-btn-primary">
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
