import {useEffect} from 'react';
import type {RefObject} from 'react';

export function useDockHeightVar(
  dockRef: RefObject<HTMLElement | null>,
  targetRef: RefObject<HTMLElement | null>,
  activeKey?: string | number,
): void {
  useEffect(() => {
    const dock = dockRef.current;
    const target = targetRef.current;
    if (!dock || !target) return;

    const sync = () => {
      const height = Math.round(dock.getBoundingClientRect().height);
      if (height > 0) {
        target.style.setProperty('--cd-dock-h', `${height}px`);
      }
    };

    sync();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', sync);
      return () => window.removeEventListener('resize', sync);
    }

    const observer = new ResizeObserver(sync);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [dockRef, targetRef, activeKey]);
}
