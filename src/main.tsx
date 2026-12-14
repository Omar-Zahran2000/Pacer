import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ensureSeeded, reconcileAll } from './db/actions';
import './index.css';

declare const __PWA__: boolean;

/**
 * Size the app to the real screen. In an installed iOS web app the browser can
 * under-report the viewport (iOS 26), so use the screen height there.
 * Also track the on-screen keyboard height (--kb) so sheets stay above it.
 */
function sizeToScreen() {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let h = window.innerHeight;
  if (standalone && ios) {
    const landscape = window.innerWidth > window.innerHeight;
    const screenH = landscape ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    h = Math.max(h, document.documentElement.clientHeight, screenH);
  }
  const root = document.documentElement.style;
  root.setProperty('--app-h', `${h}px`);
  const vv = window.visualViewport;
  const kb = vv ? Math.max(0, Math.round(h - vv.height - vv.offsetTop)) : 0;
  // ignore small differences (status bar / rounding); only a keyboard is this tall
  root.setProperty('--kb', `${kb > 120 ? kb : 0}px`);
}
sizeToScreen();
window.addEventListener('resize', sizeToScreen);
window.addEventListener('orientationchange', () => setTimeout(sizeToScreen, 300));
window.visualViewport?.addEventListener('resize', sizeToScreen);
// iOS sometimes leaves the page scrolled after the keyboard closes
document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) window.scrollTo(0, 0); sizeToScreen(); }, 50));

function Root() {
  const [ready, setReady] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateSW, setUpdateSW] = useState<(() => void) | null>(null);

  useEffect(() => {
    (async () => {
      try {
        await ensureSeeded();
        await reconcileAll();
        // the single-file preview build always shows sample data
        if (!__PWA__ || new URLSearchParams(location.search).has('demo') || location.hash === '#demo') {
          await (await import('./db/demo')).seedDemo();
        }
        // Ask the browser not to evict our data (honoured best on installed PWAs).
        navigator.storage?.persist?.().catch(() => undefined);
      } finally { setReady(true); }
    })();
    if (__PWA__ && 'serviceWorker' in navigator) {
      import('virtual:pwa-register').then(({ registerSW }) => {
        const update = registerSW({ onNeedRefresh: () => setNeedRefresh(true) });
        setUpdateSW(() => () => update(true));
      });
    }
  }, []);

  if (!ready) return null;
  return <App updateAvailable={needRefresh} onUpdate={() => updateSW?.()} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
