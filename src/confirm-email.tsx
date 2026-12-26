import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfirmEmailView } from './components/account/ConfirmEmailView';
import { AppErrorBoundary } from './components/ErrorBoundary';
import { startTheme } from './lib/theme';
import './index.css';

/** 가입 인증 메일의 링크가 여는 /confirm-email. 3D 를 받지 않는 가벼운 페이지 (confirm-email.html) */
startTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <ConfirmEmailView />
    </AppErrorBoundary>
  </StrictMode>,
);
