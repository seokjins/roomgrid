import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppErrorBoundary } from './components/ErrorBoundary';
import { resumeLayout, watchForUpdate } from './lib/appUpdate';
import { startAuth } from './lib/auth';
import { restoreAutosave, startAutosave } from './lib/autosave';
import { useBootStore } from './store/bootStore';
import { startTheme } from './lib/theme';
import { registerOffline } from './lib/offline';
import './index.css';

startTheme();
restoreAutosave();
if (resumeLayout()) useBootStore.setState({ resumed: true });
startAutosave();
startAuth();
watchForUpdate();
registerOffline();
// 브라우저가 화면 아래에 스스로 띄우는 설치 배너는 막음 (브라우저 메뉴의 설치는 그대로 쓸 수 있음)
window.addEventListener('beforeinstallprompt', (e) => e.preventDefault());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
