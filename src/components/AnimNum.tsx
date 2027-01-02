import {useEffect, useRef, useState} from 'react';

export interface AnimNumProps {
  value: number | null | undefined;
  decimals?: number;
  suffix?: string;
}

export function AnimNum({value, decimals = 0, suffix = ''}: AnimNumProps) {
  const valid = typeof value === 'number' && Number.isFinite(value);
  const [disp, setDisp] = useState(() => (valid ? value : 0));
  const prevRef = useRef(0);

  useEffect(() => {
    if (!valid || value === undefined || value === null) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      prevRef.current = value;
      setDisp(value);
      return;
    }
    const from = prevRef.current;
    const to = value;
    if (Math.abs(to - from) < 1e-4) {
      setDisp(to);
      return;
    }
    const dur = 460;
    let raf = 0;
    let start = 0;
    const tick = (ts: number) => {
      if (!start) start = ts;
      const t = Math.min(1, (ts - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = from + (to - from) * eased;
      prevRef.current = cur;
      setDisp(cur);
      if (t < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
        setDisp(to);
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [value, valid]);

  if (!valid) return <>—</>;
  return <>{(decimals > 0 ? disp.toFixed(decimals) : Math.round(disp)) + suffix}</>;
}
