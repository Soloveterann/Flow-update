import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import './styles/fonts.css';
import './splash.css';
import './styles/index.css';
import {App} from './App';
import './styles/interface.css';
import {AppErrorBoundary} from './components/AppErrorBoundary';
import {SmartCubeProvider} from './state/SmartCubeContext';

const MINIMUM_SPLASH_MS = 700;
const SPLASH_EXIT_MS = 480;
const baseUrl = import.meta.env.BASE_URL;

if (typeof window !== 'undefined' && (window as unknown as {__F2L_SEED_STATE__?: unknown}).__F2L_SEED_STATE__ === undefined) {
  (window as unknown as {__F2L_SEED_STATE__: null}).__F2L_SEED_STATE__ = null;
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const appBase = new URL(baseUrl, window.location.href);
  const workerUrl = new URL('sw.js', appBase);
  void navigator.serviceWorker.register(workerUrl, {scope: appBase.pathname}).catch(error => {
    console.warn('F2L Flow could not enable offline support.', error);
  });
} else if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then(regs => {
    for (const reg of regs) void reg.unregister();
  });
}

const splash = document.getElementById('f2l-boot-splash');

function hideSplash(): void {
  if (!splash) return;
  splash.classList.add('is-leaving');
  splash.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => splash.remove(), SPLASH_EXIT_MS);
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <AppErrorBoundary>
        <SmartCubeProvider>
          <App />
        </SmartCubeProvider>
      </AppErrorBoundary>
    </StrictMode>,
  );
  rootElement.setAttribute('data-f2l-runtime-mounted', 'true');
  window.setTimeout(hideSplash, MINIMUM_SPLASH_MS);
}
