import { createRoot } from 'react-dom/client';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { InstallPrompt } from './pwa/InstallPrompt';
import { registerServiceWorker } from './pwa/register';
import './styles.css';
createRoot(document.getElementById('root')!).render(<AuthProvider><App /><InstallPrompt /></AuthProvider>);
registerServiceWorker();
// Açılış introsunu (index.html #splash) kapat: ilk kare çizildikten sonra, en kısa süre dolunca.
requestAnimationFrame(() => (window as unknown as { __splashReady?: () => void }).__splashReady?.());
