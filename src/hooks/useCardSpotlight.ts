import {useEffect} from 'react';

/**
 * Feeds the pointer position into interactive cards (--mx / --my) so CSS can
 * paint a soft accent glow that follows the cursor. Mouse/pen only.
 */
export function useCardSpotlight() {
  useEffect(() => {
    let frame = 0;
    let pending: {el: HTMLElement; x: number; y: number} | null = null;

    const flush = () => {
      frame = 0;
      if (!pending) return;
      const {el, x, y} = pending;
      el.style.setProperty('--mx', `${x}px`);
      el.style.setProperty('--my', `${y}px`);
      pending = null;
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch') return;
      const target = ev.target instanceof Element ? ev.target.closest<HTMLElement>('.t-card-interactive') : null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      pending = {el: target, x: ev.clientX - rect.left, y: ev.clientY - rect.top};
      if (!frame) frame = requestAnimationFrame(flush);
    };

    window.addEventListener('pointermove', onMove, {passive: true});
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
}
