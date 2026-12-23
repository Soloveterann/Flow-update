import {useEffect, useRef} from 'react';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export interface UsePracticeKeyboardOptions {
  enabled: boolean;
  assisted: boolean;
  solutionLock?: boolean;
  onGrade: (correct: boolean) => void;
  onReveal: () => void;
  onRestart: () => void;
}

/** Handles Practice grading/reveal desktop shortcuts (1/Enter = Correct, 2 = Incorrect, 3 = Reveal/Next). */
export function usePracticeKeyboard({
  enabled,
  assisted,
  solutionLock = false,
  onGrade,
  onReveal,
  onRestart,
}: UsePracticeKeyboardOptions): void {
  const gradeRef = useRef(onGrade);
  const revealRef = useRef(onReveal);
  const restartRef = useRef(onRestart);
  const assistedRef = useRef(assisted);
  const lockRef = useRef(solutionLock);

  gradeRef.current = onGrade;
  revealRef.current = onReveal;
  restartRef.current = onRestart;
  assistedRef.current = assisted;
  lockRef.current = solutionLock;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (ev: KeyboardEvent) => {
      if (
        ev.ctrlKey ||
        ev.metaKey ||
        ev.altKey ||
        isEditableElement(ev.target) ||
        document.querySelector('[role="dialog"]')
      ) {
        return;
      }
      if (ev.key === '1' || ev.key === 'Enter') {
        if (assistedRef.current) {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            restartRef.current();
          }
        } else {
          ev.preventDefault();
          gradeRef.current(true);
        }
      } else if (ev.key === '2') {
        ev.preventDefault();
        gradeRef.current(false);
      } else if (ev.key === '3') {
        ev.preventDefault();
        if (assistedRef.current) restartRef.current();
        else if (!lockRef.current) revealRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
