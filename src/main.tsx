import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/literata';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './styles.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { applyLook, storedLook } from './ui/looks';
import { UPDATES, momentOf, shouldTakeUpdate } from './app/updates';

// The look is painted before anything renders, so the app never flashes in another one (ADR-064).
applyLook(storedLook());

let applyUpdate: () => void = () => {};
const listeners = new Set<() => void>();
// Opened, or brought back into view: a version found soon after is taken at once (ADR-094).
let shownAt = Date.now();
const updateSW = registerSW({
  onNeedRefresh() {
    applyUpdate = () => void updateSW(true);
    if (shouldTakeUpdate(momentOf(document, Date.now(), shownAt))) applyUpdate();
    else listeners.forEach((l) => l());
  },
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => {
      if (navigator.onLine && !registration.installing) void registration.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      shownAt = Date.now();
      check();
    });
    setInterval(() => {
      if (document.visibilityState === 'visible') check();
    }, UPDATES.CHECK_EVERY_MS);
  },
});

function Root() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const l = () => setReady(true);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return <App updateReady={ready} applyUpdate={() => applyUpdate()} />;
}

// A page brought back whole from the browser's back/forward cache (Back from Google's sign-in
// page, in Safari) has promises that will never settle and buttons left disabled: start it again.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) window.location.reload();
});

// Ask once for durable storage; browsers grant it by their own heuristics (no prompt on iOS).
void navigator.storage?.persist?.();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
