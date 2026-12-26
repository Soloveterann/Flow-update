import {useEffect, useRef} from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
  removeEventListener: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Keeps the screen awake via the Screen Wake Lock API while `active` is true.
 * Automatically releases on deactivate/unmount, re-requests on visibilitychange
 * when the page returns to visible, and safely ignores unsupported browsers.
 */
export function useWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof document === 'undefined') return;
    const wakeLockApi = (navigator as unknown as NavigatorWithWakeLock).wakeLock;
    if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;

    let cancelled = false;

    const handleRelease = () => {
      sentinelRef.current = null;
    };

    const releaseCurrent = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (!current) return;
      try {
        current.removeEventListener('release', handleRelease);
        if (!current.released) {
          await current.release();
        }
      } catch {
        // Ignore release errors cleanly
      }
    };

    const requestLock = async () => {
      if (cancelled || !activeRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      try {
        const sentinel = await wakeLockApi.request('screen');
        if (cancelled || !activeRef.current || document.visibilityState !== 'visible') {
          try {
            if (!sentinel.released) await sentinel.release();
          } catch {
            // Ignore release errors
          }
          return;
        }
        sentinel.addEventListener('release', handleRelease);
        sentinelRef.current = sentinel;
      } catch {
        // Ignore permission/battery-saver/unsupported rejections silently
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && activeRef.current) {
        void requestLock();
      }
    };

    if (active) {
      void requestLock();
      document.addEventListener('visibilitychange', handleVisibilityChange);
    } else {
      void releaseCurrent();
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseCurrent();
    };
  }, [active]);
}
