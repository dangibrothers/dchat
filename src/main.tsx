import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { TapRippleLayer } from './components/TapRippleLayer';
import './index.css';
import { unlockAudio } from './utils/sounds';

// Register PWA Service Worker for phone home screen installability & offline shell
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration failed (e.g. non-HTTPS dev host)
    });
  });
}

// Unlock Web Audio API on first user tap/click so notification & call sounds play cleanly on mobile
const onFirstGesture = () => {
  unlockAudio();
  window.removeEventListener('pointerdown', onFirstGesture);
  window.removeEventListener('keydown', onFirstGesture);
};
window.addEventListener('pointerdown', onFirstGesture, { passive: true });
window.addEventListener('keydown', onFirstGesture, { passive: true });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <TapRippleLayer />
  </React.StrictMode>
);
