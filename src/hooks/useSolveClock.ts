import {useCallback, useRef, useState} from 'react';

// Both practice and case drills measure elapsed time independently of frame rate.
export function useSolveClock() {
  const startTsRef = useRef(0);
  const [displayMs, setDisplayMs] = useState(0);
  const startClock = useCallback(() => {
    startTsRef.current = performance.now();
    setDisplayMs(0);
    return startTsRef.current;
  }, []);
  const elapsed = useCallback((now = performance.now()) =>
    Math.max(0, Math.round(now - startTsRef.current)), []);
  return {displayMs, setDisplayMs, startClock, elapsed};
}
