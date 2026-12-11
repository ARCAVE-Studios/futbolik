import { createRoot } from 'react-dom/client';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { InstallPrompt } from './pwa/InstallPrompt';
import { registerServiceWorker } from './pwa/register';
import './styles.css';
createRoot(document.getElementById('root')!).render(<AuthProvider><App /><InstallPrompt /></AuthProvider>);
registerServiceWorker();
