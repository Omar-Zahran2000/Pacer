import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ensureSeeded, reconcileAll } from './db/actions';
import './index.css';

declare const __PWA__: boolean;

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
