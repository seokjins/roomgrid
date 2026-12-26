import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ResetPasswordView } from './components/account/ResetPasswordView';
import { AppErrorBoundary } from './components/ErrorBoundary';
import { startTheme } from './lib/theme';
import './index.css';

/** 비밀번호 재설정 메일의 링크가 여는 /reset-password. 3D 를 받지 않는 가벼운 페이지 (reset-password.html) */
startTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <ResetPasswordView />
    </AppErrorBoundary>
  </StrictMode>,
);
