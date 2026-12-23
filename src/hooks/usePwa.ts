import {useCallback, useEffect, useState} from 'react';

export const F2L_INSTALL_GUIDE_EVENT = 'f2l-open-install-guide';
export const F2L_THEME_SHEET_EVENT = 'f2l-open-theme-sheet';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

type PlatformKind = 'ios-safari' | 'ios-other' | 'other';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const promptSubscribers = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', ev => {
    ev.preventDefault();
    deferredPrompt = ev as BeforeInstallPromptEvent;
    promptSubscribers.forEach(fn => fn(deferredPrompt));
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    promptSubscribers.forEach(fn => fn(null));
  });
}

export function useF2LPWA() {
  const [promptEv, setPromptEv] = useState<BeforeInstallPromptEvent | null>(() => deferredPrompt);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & {standalone?: boolean};
    return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  });
  const [platformKind] = useState<PlatformKind>(() => {
    if (typeof navigator === 'undefined') return 'other';
    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!isIOS) return 'other';
    const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|Line\/|TikTok|GSA\//i.test(ua);
    const isSafari = /Safari/i.test(ua) && !isOtherBrowser;
    return isSafari ? 'ios-safari' : 'ios-other';
  });

  useEffect(() => {
    const sub = (ev: BeforeInstallPromptEvent | null) => setPromptEv(ev);
    promptSubscribers.add(sub);
    if (deferredPrompt !== promptEv) setPromptEv(deferredPrompt);
    const mq = window.matchMedia('(display-mode: standalone)');
    const nav = window.navigator as Navigator & {standalone?: boolean};
    const onDisplayChange = () => setIsInstalled(mq.matches || nav.standalone === true);
    const onInstalled = () => {
      setIsInstalled(true);
      setPromptEv(null);
    };

    if (mq.addEventListener) mq.addEventListener('change', onDisplayChange);
    else mq.addListener(onDisplayChange);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      promptSubscribers.delete(sub);
      if (mq.removeEventListener) mq.removeEventListener('change', onDisplayChange);
      else mq.removeListener(onDisplayChange);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const isIOS = platformKind === 'ios-safari' || platformKind === 'ios-other';

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      try {
        const res = await deferredPrompt.userChoice;
        if (res && res.outcome === 'accepted') {
          deferredPrompt = null;
          promptSubscribers.forEach(fn => fn(null));
          setIsInstalled(true);
        }
      } catch {
        // ignore prompt errors
      }
      return;
    }
    if (isIOS) {
      window.dispatchEvent(new CustomEvent(F2L_INSTALL_GUIDE_EVENT));
    }
  }, [isIOS]);

  return {
    isInstalled,
    isInstallable: !!promptEv,
    isIOS,
    platformKind,
    triggerInstall,
  };
}
