import { createRoot } from 'react-dom/client';
import App from './App';
import { InstallPrompt } from './pwa/InstallPrompt';
import { registerServiceWorker } from './pwa/register';
import './styles.css';
createRoot(document.getElementById('root')!).render(<><App /><InstallPrompt /></>);
registerServiceWorker();
