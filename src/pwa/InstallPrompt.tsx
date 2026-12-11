import { useEffect, useState } from 'react';

/** Chrome/Edge/Android event; not in the DOM typings yet. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const KEY = 'fsg.pwa.v1';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000; // dismissed banner stays hidden for 14 days

function snoozed(): boolean {
  try {
    const at = Number(JSON.parse(localStorage.getItem(KEY) || '{}').dismissedAt) || 0;
    return Date.now() - at < SNOOZE_MS;
  } catch { return false; }
}

function standalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** Bottom banner offering "add to home screen" when the browser fires beforeinstallprompt. */
export function InstallPrompt() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (!__PWA__ || standalone()) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      if (!snoozed()) setEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setEvt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!evt) return null;

  const dismiss = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ dismissedAt: Date.now() })); } catch { /* ignore */ }
    setEvt(null);
  };
  const install = async () => {
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === 'dismissed') dismiss(); else setEvt(null);
  };

  return (
    <div className="install-banner" role="dialog" aria-label="Uygulamayı yükle">
      <img src="/icons/icon-192.png" alt="" width={40} height={40} />
      <div className="install-text">
        <strong>Uygulamayı telefonuna ekle</strong>
        <span>Ana ekrandan aç, çevrimdışı oyna.</span>
      </div>
      <button className="btn primary install-go" onClick={install}>Yükle</button>
      <button className="install-x" onClick={dismiss} aria-label="Kapat">×</button>
    </div>
  );
}
