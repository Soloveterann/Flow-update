import {useEffect, useId, useRef, useState} from 'react';
import {HelpCircle} from 'lucide-react';

export type TermId = 'slot' | 'slot-angle' | 'lookahead' | 'streak' | 'learned' | 'mastered';

const TERM_COPY: Record<TermId, {title: string; body: string}> = {
  slot: {
    title: 'F2L slot',
    body: 'One of the four bottom-two-layer corners and edges surrounding the cross (FR, FL, BR, BL).',
  },
  'slot-angle': {
    title: 'Slot angle',
    body: 'The same F2L case solved into a different corner position—front right, front left, back right, or back left—without rotating the cube.',
  },
  lookahead: {
    title: 'Lookahead',
    body: 'Turning steadily at a controlled beat so your eyes can spot the next F2L pair before the current one finishes.',
  },
  streak: {
    title: 'Mastery streak',
    body: 'Three clean, unassisted solves in a row on a slot angle marks that slot mastered.',
  },
  learned: {
    title: 'Learned',
    body: 'You can execute the case from any slot without checking the algorithm reference. Tracked out of the 41 core cases.',
  },
  mastered: {
    title: 'Mastered',
    body: 'You hit a 3-in-a-row clean streak on all four slot angles (FR, FL, BR, and BL) for that case.',
  },
};

const STORAGE_KEY = 'f2lDismissedTooltips';

function readDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveDismissed(set: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

export interface TermTooltipProps {
  term: TermId;
  className?: string;
}

/** Lightweight one-tap "?" tooltip for F2L terms of art. Zero layout shift. */
export function TermTooltip({term, className = ''}: TermTooltipProps) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(() => readDismissed().has(term));
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const tipId = useId();
  const copy = TERM_COPY[term];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (wrapRef.current && ev.target instanceof Node && !wrapRef.current.contains(ev.target)) {
        setOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const dismiss = () => {
    const next = readDismissed();
    next.add(term);
    saveDismissed(next);
    setDismissed(true);
    setOpen(false);
  };

  return (
    <span ref={wrapRef} className={`relative inline-flex items-center align-middle ${className}`}>
      <button
        type="button"
        onClick={ev => {
          ev.stopPropagation();
          setOpen(v => !v);
        }}
        aria-label={`What is ${copy.title}?`}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        className={`inline-flex items-center justify-center w-5 h-5 rounded-full cursor-pointer transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 ${
          dismissed ? 't-muted opacity-65 hover:opacity-100' : 't-accent opacity-95 hover:opacity-100'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {open && (
        <span
          id={tipId}
          role="tooltip"
          onClick={ev => ev.stopPropagation()}
          className="t-card-solid fixed sm:absolute z-50 left-4 right-4 bottom-20 sm:left-1/2 sm:right-auto sm:bottom-auto sm:top-full sm:-translate-x-1/2 sm:mt-2 sm:w-64 p-3 shadow-xl text-left space-y-2"
          style={{borderRadius: 'var(--t-radius-well)'}}
        >
          <span className="block text-xs font-bold t-text">{copy.title}</span>
          <span className="block text-xs t-muted leading-relaxed">{copy.body}</span>
          <button
            type="button"
            onClick={dismiss}
            className="t-btn-accent-soft inline-flex items-center px-2.5 min-h-[28px] text-[11px] font-semibold cursor-pointer"
            style={{borderRadius: 'var(--t-radius-btn)'}}
          >
            Got it
          </button>
        </span>
      )}
    </span>
  );
}
