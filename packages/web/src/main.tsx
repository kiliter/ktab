import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { readPasskeyPopupQuery } from './auth/passkeyPopupBridge';

const LazyPasskeyPopupWindow = lazy(() => import('./components/auth/PasskeyPopupWindow'));

// Unregister any stale Service Worker on local dev port so HMR/CSS updates are never cached
if ('serviceWorker' in navigator && import.meta.env.DEV) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      for (const reg of regs) {
        void reg.unregister();
      }
    })
    .catch(() => {});
}

// Register Production PWA Service Worker (cache-first assets/brand-icons, network-first HTML)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // ignore SW registration failures on non-HTTPS dev/preview hosts
    });
  });
}

const passkeyPopupQuery = readPasskeyPopupQuery();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {passkeyPopupQuery ? (
      <Suspense fallback={null}>
        <LazyPasskeyPopupWindow query={passkeyPopupQuery} />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
);
