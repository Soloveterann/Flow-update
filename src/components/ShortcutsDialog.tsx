import {useEffect} from 'react';
import {Keyboard, X} from 'lucide-react';

export interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{keys: string[]; desc: string}>;
}> = [
  {
    title: '3D Stage Player',
    items: [
      {keys: ['Space'], desc: 'Play / Pause cube playback'},
      {keys: ['←', '→'], desc: 'Step backward / forward one move'},
      {keys: ['R'], desc: 'Replay active move sequence'},
    ],
  },
  {
    title: 'Global',
    items: [
      {keys: ['?'], desc: 'Open or close keyboard shortcuts'},
      {keys: ['Esc'], desc: 'Dismiss active dialog or theme menu'},
    ],
  },
];

export function ShortcutsDialog({open, onClose}: ShortcutsDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="f2l-shortcuts-title"
    >
      <div
        onClick={ev => ev.stopPropagation()}
        className="t-card-solid w-full max-w-2xl p-5 sm:p-6 shadow-2xl space-y-5 my-auto"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold t-accent">
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
              Desktop Controls
            </div>
            <h2 id="f2l-shortcuts-title" className="text-lg sm:text-xl font-extrabold tracking-tight t-text">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="t-well-btn w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SHORTCUT_GROUPS.map(group => (
            <section key={group.title} className="t-well p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider t-muted">{group.title}</h3>
              <ul className="space-y-2">
                {group.items.map(item => (
                  <li key={item.desc} className="flex items-center justify-between gap-2 text-xs">
                    <span className="t-text min-w-0">{item.desc}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {item.keys.map(k => (
                        <kbd
                          key={k}
                          className="t-card-solid px-2 py-0.5 text-[11px] font-mono font-semibold t-text"
                          style={{borderRadius: '6px'}}
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs t-muted">Shortcuts pause automatically when typing in search or notation fields.</span>
          <button
            type="button"
            onClick={onClose}
            className="t-btn-primary px-4 min-h-[44px] text-xs font-semibold cursor-pointer shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
