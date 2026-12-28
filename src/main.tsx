import { StrictMode, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppErrorBoundary } from './components/ErrorBoundary';
import { useAndroidBackButton } from './hooks/useAndroidBackButton';
import { resumeLayout, watchForUpdate } from './lib/appUpdate';
import { startAuth } from './lib/auth';
import { restoreAutosave, startAutosave } from './lib/autosave';
import { useBootStore } from './store/bootStore';
import { startTheme } from './lib/theme';
import { watchErrors } from './lib/errorReport';
import { registerOffline } from './lib/offline';
import './index.css';

watchErrors();
startTheme();
// 안드로이드 앱에서만: 상태바·내비게이션 바를 테마에 맞추고, 바깥 링크는 브라우저로 엶 (웹에서는 받지도 않음)
if (Capacitor.isNativePlatform()) {
  import('./lib/nativeBars').then((m) => m.startNativeBars(), console.error);
  import('./lib/nativeLinks').then((m) => m.startNativeLinks(), console.error);
}
restoreAutosave();
if (resumeLayout()) useBootStore.setState({ resumed: true });
startAutosave();
startAuth();
watchForUpdate();
registerOffline();
// 브라우저가 화면 아래에 스스로 띄우는 설치 배너는 막음 (브라우저 메뉴의 설치는 그대로 쓸 수 있음)
window.addEventListener('beforeinstallprompt', (e) => e.preventDefault());

/** 오류 화면이 떠 있을 때도 뒤로 가기로 앱을 끝낼 수 있게 오류 경계 바깥에 둠 */
function NativeShell({ children }: { children: ReactNode }) {
  useAndroidBackButton();
  return children;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NativeShell>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </NativeShell>
  </StrictMode>,
);
