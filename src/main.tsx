import { createRoot } from 'react-dom/client';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { JokerProvider } from './contexts/JokerContext';
import { EconomyProvider } from './contexts/EconomyContext';
import { InstallPrompt } from './pwa/InstallPrompt';
import { registerServiceWorker } from './pwa/register';
import './styles.css';
import { shouldShowOnboarding } from './lib/onboarding';
// Yeni kurulum mu? Sağlayıcılar (joker, ekonomi) kendi kayıtlarını yazmadan önce karar verilmeli.
shouldShowOnboarding();
createRoot(document.getElementById('root')!).render(<AuthProvider><JokerProvider><EconomyProvider><App /><InstallPrompt /></EconomyProvider></JokerProvider></AuthProvider>);
registerServiceWorker();
// Açılış introsunu (index.html #splash) kapat: ilk kare çizildikten sonra, en kısa süre dolunca.
requestAnimationFrame(() => (window as unknown as { __splashReady?: () => void }).__splashReady?.());
