import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

declare global {
  interface Window {
    __typeverseRecoveryUrl?: string;
    __typeverseFlushRecovery?: () => string;
  }
}

interface ErrorBoundaryState {
  failed: boolean;
}

/** Last-resort boundary: a render failure should leave a way
 * back, not a blank stage. App keeps an exact recovery URL in
 * on window, so reloading restores the words too. */
class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // No analytics or remote logging by design. Keep the failure
    // visible in the console for anyone debugging locally.
    console.error('Typeverse render failed', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="fatal-fallback" role="alert">
        <span aria-hidden="true">T</span>
        <h1>Typeverse hit a snag</h1>
        <p>Reload to regrow the stage. Your words come back with it.</p>
        <button
          type="button"
          onClick={() => {
            try {
              const recoveryUrl = window.__typeverseFlushRecovery?.() ?? window.__typeverseRecoveryUrl;
              if (recoveryUrl) {
                window.history.replaceState(
                  window.history.state, '', recoveryUrl,
                );
              }
            } catch {
              // Reload still recovers the stage without it.
            }
            window.location.reload();
          }}
        >
          Reload Typeverse
        </button>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Offline shell, registered only after load so it never competes
// with first paint or the preloader on low-end devices.
// Navigations stay network-first in the worker, so a new deploy
// is picked up immediately when online.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Offline support is an enhancement. A blocked worker
      // must never break the stage.
    });
  };
  if (document.readyState === 'complete') {
    window.setTimeout(register, 1500);
  } else {
    window.addEventListener('load', () => window.setTimeout(register, 1500), { once: true });
  }
}
