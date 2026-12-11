/** Registers the service worker in the web (PWA) build only; the artifact build and dev server skip it. */
export function registerServiceWorker(): void {
  if (!__PWA__ || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker kaydı başarısız:', err));
  });
}
